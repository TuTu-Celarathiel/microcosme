// ========================================
// INTERFACE SIMULATION — fait le lien entre la simulation (Environnement) et la page :
//   - canvas et boucle d'animation (requestAnimationFrame)
//   - curseurs (vitesse, lumière, sédiments, gravité, courant, cascade)
//   - clic sur une cellule, cellule suivie, panneau d'informations
//   - pause, chargement d'un snapshot
//
// La classe est répartie sur plusieurs fichiers (même classe, mêmes champs) :
//   InterfaceSimulation.js : construction, boucle d'animation (step), rendu, nouveau monde, chargement de snapshot
//   InterfaceCamera.js     : déplacement et zoom
//   InterfaceControles.js  : curseurs, lumière, sources, graine, réglages (+ couleurLumiere, utilisée aussi par main.js)
//   InterfaceCellule.js    : clic, cellule suivie, panneau d'informations
// L'Environnement n'a aucune connaissance de ce fichier : on peut le retirer
// et faire tourner la simulation seule (voir batch.html).
// ========================================
const PAS_SIMULATION_MS = 1000 / 60;   // un pas de simulation (× curseur de vitesse) par 1/60 s
const FENETRE_MESURE_MS = 500;       // durée sur laquelle on mesure la vitesse réellement obtenue (tortue)
const BUDGET_CALCUL_MS = 12;           // temps maximal de calcul de simulation par image affichée
const VITESSE_MAX_AFFICHEE = 50;       // au-delà sur le curseur, le monde n'est plus dessiné
const BUDGET_SANS_AFFICHAGE_MS = 45;   // sans dessin, on calcule plus longtemps avant de rendre la main à la page

class InterfaceSimulation {
    constructor(env, canvasId) {
        this.env = env;
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');

        this.enPause = false;
        this.vitesseSimulation = 1;   // nombre de pas de simulation par image affichée
        this.celluleSuivie = null;

        // Données enregistrées (noyau) et leur affichage (interface)
        this.enregistreur = new Enregistreur();
        this.interfaceEnregistreur = new InterfaceEnregistreur(this.enregistreur, env);
        this.interfacePhylogenie = new InterfacePhylogenie(env);
        this.interfaceJournal = new InterfaceJournal(this);

        // Caméra : zoom (molette), déplacement (glisser), réinitialisation (double-clic).
        // x, y = coin haut-gauche de la zone visible, en coordonnées du monde.
        this.camera = { zoom: 1, x: 0, y: 0 };
        this._aGlisse = false;

        this.detailLumiereOuvert = false;   // état du détail « lumière perçue » (le panneau est reconstruit à chaque image)

        this.ecouterCamera();
        this.ecouterOutils();   // avant le clic : un outil actif prend la main sur la sélection
        this.ecouterClic();
        this.ecouterDetailLumiere();
        this.syncSliders();
        this.ecouterSliders();
        this.afficherGraine();
        this.afficherSources();
        this.pont = new PontWorker(this);   // simulation en arrière-plan quand c'est possible
        this.interfaceEnregistreur.pont = this.pont;
    }

    /** Lance la boucle d'animation. */
    demarrer() {
        this.step();
    }

    /** Lance un monde neuf. graine = null : graine aléatoire (affichée, donc rejouable). */
    nouveauMonde(graine = null) {
        // Réglages du monde remis à leur défaut : sans cela, deux mondes de même graine pourraient diverger.
        // La lumière, la pluie et les sources restent celles choisies (curseurs, écran de lancement).
        const env = this.env;
        env.facteurGravite = CONFIG.FACTEUR_GRAVITE_DEFAUT;
        env.courant = 0;
        env.intensiteAzote = 1;
        env.cascadeActive = false;
        env.modeLumiere = 'manuel';
        env.modeSediment = 'manuel';
        env.options.pasDeSedimentMort = false;
        env.reinitialiser(graine);
        this.afficherReglages();
        this.enregistreur.reinitialiser();
        this.pont.recharger();
        this.celluleSuivie = null;
        this.interfaceEnregistreur.reinitialiserGraphique();
        this.ecrireInfos('<p class="placeholder">Cliquez sur une cellule dans le monde pour l\'inspecter.</p>');
        this.afficherGraine();
        this.afficherSources();
        this.interfaceEnregistreur.mettreAJourInterfaceTexte(Statistiques.calculer(this.env), this.env);
    }

    /**
     * Recharge un snapshot (objet JSON déjà lu) dans la simulation et remet l'affichage à zéro.
     * Le chargement est atomique (voir Enregistreur.restaurerSnapshot) : si le fichier est refusé, le monde en cours n'a pas bougé.
     */
    chargerSnapshot(contenu) {
        try {
            this.enregistreur.restaurerSnapshot(contenu, this.env);
        } catch (e) {
            console.error("❌ Chargement du snapshot refusé :", e);
            alert(`Ce fichier n'a pas pu être chargé.\n\n${e.message}\n\nLe monde en cours n'a pas été modifié.`);
            return false;
        }

        this.pont.recharger();

        // Le nouveau monde est en place : il ne reste qu'à rafraîchir l'affichage (une erreur ici n'est pas un fichier refusé)
        try {
            this.celluleSuivie = null;
            this.interfaceEnregistreur.restaurerAffichage();
            this.afficherGraine();
            this.afficherReglages();
            this.afficherSources();
            this.render();
        } catch (e) {
            console.error("⚠️ Snapshot chargé, mais l'affichage n'a pas pu être entièrement mis à jour :", e);
        }
        return true;   // le monde a bien été remplacé
    }

    // ============================================================
    // BOUCLE D'ANIMATION
    // ============================================================
    /**
     * Une image d'affichage. La simulation avance à cadence FIXE (PAS_SIMULATION_MS × vitesseSimulation pas par pas
     * d'horloge), quelle que soit la fréquence de l'écran : à 144 Hz le monde ne tourne plus 2,4 fois plus vite.
     * Le calcul d'une image est plafonné (BUDGET_CALCUL_MS) : si la machine n'arrive pas à suivre, la simulation
     * ralentit au lieu de figer la page. Une exception dans la simulation met en pause et s'affiche, au lieu de
     * stopper la boucle en silence.
     */
    step(t = performance.now()) {
        const dt = this._dernierT === undefined ? 0 : Math.min(100, t - this._dernierT);
        this._dernierT = t;

        try {
            if (this.pont.actif) {
                this._imageWorker(dt);
            } else if (this.enPause) {
                this._reste = 0;
                this._mesurerVitesse(null);
                this.render();
            } else {
                this._reste = (this._reste || 0) + dt;
                this.interfaceEnregistreur.debutFrame();
                const sansAffichage = this.vitesseSimulation > VITESSE_MAX_AFFICHEE;
                const budget = sansAffichage ? BUDGET_SANS_AFFICHAGE_MS : BUDGET_CALCUL_MS;

                const debut = performance.now();
                let trop = false, pasFaits = 0;
                while (this._reste >= PAS_SIMULATION_MS && !trop) {
                    this._reste -= PAS_SIMULATION_MS;
                    for (let i = 0; i < this.vitesseSimulation; i++) {
                        this.env.updateLogique();
                        pasFaits++;
                        const stats = this.enregistreur.enregistrerFrame(this.env);
                        if (stats) this.interfaceEnregistreur.surNouvellesStats(stats, this.env);
                        if (performance.now() - debut > budget) { trop = true; break; }
                    }
                }
                if (trop) this._reste = 0;   // en retard : on ne rattrape pas, on ralentit
                this._mesurerVitesse(pasFaits, dt);

                this.mettreAJourCelluleSuivie();
                this.interfaceEnregistreur.rafraichirGraphique();
                if (!sansAffichage) this.render();
                this._erreurAffichee = false;   // une image complète sans erreur : une erreur ultérieure sera de nouveau signalée
            }
        } catch (e) {
            console.error("❌ Erreur dans la boucle de simulation — mise en pause :", e);
            if (typeof window !== 'undefined' && window.definirPause) window.definirPause(true); else this.enPause = true;
            if (!this._erreurAffichee) { this._erreurAffichee = true; alert("Erreur dans la simulation : " + e.message + "\n\nElle a été mise en pause (détails dans la console)."); }
        }
        this.majEcranSansAffichage(t);
        requestAnimationFrame((horloge) => this.step(horloge));
    }

    /** Même cadence qu'en direct, mais le calcul part au worker : ici on demande des pas et on dessine la dernière copie reçue. */
    _imageWorker(dt) {
        let pas = 0;
        if (this.enPause) this._reste = 0;
        else {
            this._reste = (this._reste || 0) + dt;
            while (this._reste >= PAS_SIMULATION_MS) { this._reste -= PAS_SIMULATION_MS; pas += this.vitesseSimulation; }
        }
        const sansAffichage = !this.enPause && this.vitesseSimulation > VITESSE_MAX_AFFICHEE;
        this.pont.image(pas, sansAffichage);
        if (this.enPause) this._mesurerVitesse(null);
        else this._mesurerVitesse(this.pont.pasFaits, dt);
        this.pont.pasFaits = 0;
        if (!sansAffichage) this.render();
    }

    /**
     * Vitesse réellement obtenue, mesurée par fenêtres de FENETRE_MESURE_MS : pas de simulation faits / pas demandés.
     * La tortue (afficherRalentissement) apparaît après deux fenêtres consécutives sous 85 % de la vitesse demandée et
     * disparaît après deux fenêtres au-dessus de 95 % : pas de clignotement. pas === null : en pause, on remet à zéro.
     */
    _mesurerVitesse(pas, dt) {
        const m = this._mesure || (this._mesure = { pas: 0, ms: 0, v: 0, lent: 0, rapide: 0 });
        if (pas === null || m.v !== this.vitesseSimulation) {
            m.pas = 0; m.ms = 0; m.lent = 0; m.rapide = 0; m.v = this.vitesseSimulation;
            if (pas === null) { this.afficherRalentissement(null); return; }
        }
        m.pas += pas; m.ms += dt;
        if (m.ms < FENETRE_MESURE_MS) return;

        const reel = m.pas * PAS_SIMULATION_MS / m.ms;   // en « x » : 1 = un pas par 1/60 s
        m.pas = 0; m.ms = 0;
        if (reel < m.v * 0.85) { m.lent++; m.rapide = 0; }
        else if (reel >= m.v * 0.95) { m.rapide++; m.lent = 0; }

        if (m.rapide >= 2) this.afficherRalentissement(null);
        else if (m.lent >= 2 || this._ralentiAffiche) this.afficherRalentissement(reel, m.v);   // affichée : on tient la valeur à jour
    }

    /** Écran affiché à la place du monde au-delà de VITESSE_MAX_AFFICHEE ; en pause, le monde réapparaît. */
    majEcranSansAffichage(t) {
        const ecran = document.getElementById('ecranSansAffichage');
        if (!ecran) return;
        const actif = !this.enPause && this.vitesseSimulation > VITESSE_MAX_AFFICHEE;
        if (ecran.hidden === actif) {
            ecran.hidden = !actif;
            this._resumeDepuis = null;
        }
        if (!actif) return;
        const depuis = this._resumeDepuis;
        if (depuis && t - depuis.t < 500) return;   // deux rafraîchissements par seconde suffisent
        const rythme = depuis ? ` · ${Math.round((this.env.cycle - depuis.cycle) * 1000 / (t - depuis.t))} cycles/s` : '';
        document.getElementById('resumeSansAffichage').textContent =
            `Cycle ${this.env.cycle} · ${this.env.cellules.length} cellules${rythme}`;
        this._resumeDepuis = { t, cycle: this.env.cycle };
    }

    render() {
        const cam = this.camera, ctx = this.ctx;
        ctx.save();
        ctx.scale(cam.zoom, cam.zoom);
        ctx.translate(-cam.x, -cam.y);
        const vue = {
            x0: cam.x, y0: cam.y,
            x1: cam.x + this.canvas.width / cam.zoom, y1: cam.y + this.canvas.height / cam.zoom,
            zoom: cam.zoom
        };
        RenduEnvironnement.dessiner(this.env, ctx, this.celluleSuivie, vue);
        this.interfacePhylogenie.surligner(ctx, vue);
        this.dessinerOutils(ctx, vue);
        ctx.restore();

        if (cam.zoom > 1.01) {
            ctx.fillStyle = "rgba(8, 15, 24, 0.7)";
            ctx.fillRect(8, this.canvas.height - 26, 190, 18);
            ctx.fillStyle = "#9fe";
            ctx.font = "11px sans-serif";
            ctx.fillText(`Zoom ×${cam.zoom.toFixed(1)} — double-clic : réinitialiser`, 13, this.canvas.height - 13);
        }
    }
}
