// ========================================
// InterfaceSimulation — curseurs, indicateurs de lumière et de sources, graine, réglages
//
// Extension de la classe InterfaceSimulation (définie dans InterfaceSimulation.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS InterfaceSimulation.js.
// ========================================

// Couleur associée à un niveau de lumière (en % du curseur de luminosité : 0 à 200).
// Partagée par le curseur de gauche (main.js) et la barre « lumière perçue » de la cellule sélectionnée,
// pour qu'un même niveau de lumière ait la même couleur partout.
const PALIER_COULEUR_LUMIERE = [
    [0,   [34, 48, 104]],     // nuit : indigo
    [35,  [48, 120, 205]],    // bleu
    [70,  [95, 227, 211]],    // cyan
    [100, [245, 215, 90]],    // plein jour : jaune
    [150, [255, 235, 160]],   // très lumineux
    [200, [255, 252, 235]],   // éclatant : blanc chaud
];
// eclaircir : 0 à 1, mélange avec du blanc (utile pour du texte sur fond sombre, où l'indigo de la nuit serait illisible).
function couleurLumiere(pct, eclaircir = 0) {
    const p = Math.max(0, Math.min(200, Number.isFinite(pct) ? pct : 0));
    const paliers = PALIER_COULEUR_LUMIERE;
    for (let i = 1; i < paliers.length; i++) {
        if (p <= paliers[i][0]) {
            const [p0, c0] = paliers[i - 1], [p1, c1] = paliers[i];
            const t = (p - p0) / (p1 - p0);
            const m = (k) => Math.round((c0[k] + (c1[k] - c0[k]) * t) * (1 - eclaircir) + 255 * eclaircir);
            return `rgb(${m(0)}, ${m(1)}, ${m(2)})`;
        }
    }
    const [r, g, b] = paliers[paliers.length - 1].slice(1)[0].map(v => Math.round(v * (1 - eclaircir) + 255 * eclaircir));
    return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Le panneau de la cellule est reconstruit à chaque image : un <details> natif se refermerait aussitôt, et un
 * clic (appui puis relâchement) tomberait souvent sur un élément déjà remplacé. On mémorise donc l'état dans
 * this.detailLumiereOuvert et on bascule dès l'appui, sans attendre le clic.
 */
InterfaceSimulation.prototype.ecouterDetailLumiere = function() {
    const details = document.getElementById('info-details');
    if (!details) return;
    const resume = (e) => {
        const s = e.target.closest ? e.target.closest('summary') : null;
        return (s && s.parentElement && s.parentElement.id === 'detail-lumiere') ? s.parentElement : null;
    };
    const basculer = (d) => { this.detailLumiereOuvert = !this.detailLumiereOuvert; d.open = this.detailLumiereOuvert; };
    details.addEventListener('pointerdown', (e) => {
        const d = resume(e);
        if (d) { basculer(d); e.preventDefault(); }
    });
    details.addEventListener('click', (e) => {
        const d = resume(e);
        if (!d) return;
        e.preventDefault();                 // le basculement natif est remplacé par le nôtre
        if (e.detail === 0) basculer(d);    // clavier (Entrée / Espace) : pas d'appui souris avant
    });
};

/** Applique la position initiale des curseurs à la simulation. */
InterfaceSimulation.prototype.syncSliders = function() {
    const sliderVitesse = document.getElementById('sliderVitesse');
    const sliderLumiere = document.getElementById('sliderLumiere');
    const sliderSediment = document.getElementById('sliderSediment');
    const sliderGravite = document.getElementById('sliderGravite');
    const sliderCourant = document.getElementById('sliderCourant');
    const checkCascade = document.getElementById('checkCascade');
    
    if (sliderVitesse) this.vitesseSimulation = parseInt(sliderVitesse.value);
    if (sliderLumiere) this.env.lumierePic = (parseInt(sliderLumiere.value) / 100) * CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE;
    // Comme la gravité : la pluie par défaut vient de CONFIG (FACTEUR_PLUIE_DEFAUT) : c'est le curseur qui s'aligne sur le monde
    if (sliderSediment) {
        sliderSediment.value = Math.round(this.env.chanceSediment / CONFIG.CHANCE_SEDIMENT * 100);
        const labelSediment = document.getElementById('valeurSediment');
        if (labelSediment) labelSediment.textContent = sliderSediment.value + '%';
    }
    // La gravité par défaut vient de CONFIG (FACTEUR_GRAVITE_DEFAUT) : c'est le curseur qui s'aligne, pas l'inverse
    if (sliderGravite) {
        sliderGravite.value = Math.round(this.env.facteurGravite * 100);
        const labelGravite = document.getElementById('valeurGravite');
        if (labelGravite) labelGravite.textContent = sliderGravite.value + '%';
    }
    if (sliderCourant) this.env.courant = parseInt(sliderCourant.value) / 100;
    if (checkCascade) this.env.cascadeActive = checkCascade.checked;
};

InterfaceSimulation.prototype.ecouterSliders = function() {
    const sliderVitesse = document.getElementById('sliderVitesse');
    const labelVitesse = document.getElementById('valeurVitesse');
    if (sliderVitesse && labelVitesse) {
        sliderVitesse.addEventListener('input', (e) => {
            this.vitesseSimulation = parseInt(e.target.value);
            labelVitesse.textContent = this.vitesseSimulation + "x";
        });
        const revoir = document.getElementById('btnRevoirMonde');
        if (revoir) revoir.addEventListener('click', () => {
            sliderVitesse.value = VITESSE_MAX_AFFICHEE;
            sliderVitesse.dispatchEvent(new Event('input'));
        });
    }

    const sliderLumiere = document.getElementById('sliderLumiere');
    const labelLumiere = document.getElementById('valeurLumiere');
    if (sliderLumiere && labelLumiere) {
        sliderLumiere.addEventListener('input', (e) => {
            let pct = parseInt(e.target.value);
            this.env.lumierePic = (pct / 100) * CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE;
            labelLumiere.textContent = pct + "%";
        });
    }

    const sliderSediment = document.getElementById('sliderSediment');
    const labelSediment = document.getElementById('valeurSediment');
    if (sliderSediment && labelSediment) {
        sliderSediment.addEventListener('input', (e) => {
            let pct = parseInt(e.target.value);
            this.env.chanceSediment = (pct / 100) * CONFIG.CHANCE_SEDIMENT;
            labelSediment.textContent = pct + "%";
        });
    }

    const sliderGravite = document.getElementById('sliderGravite');
    const labelGravite = document.getElementById('valeurGravite');
    if (sliderGravite && labelGravite) {
        sliderGravite.addEventListener('input', (e) => {
            let pct = parseInt(e.target.value);
            this.env.facteurGravite = pct / 100;
            labelGravite.textContent = pct + "%";
        });
    }

    const sliderCourant = document.getElementById('sliderCourant');
    const labelCourant = document.getElementById('valeurCourant');
    if (sliderCourant && labelCourant) {
        sliderCourant.addEventListener('input', (e) => {
            let pct = parseInt(e.target.value);
            this.env.courant = pct / 100;
            labelCourant.textContent = pct + "%";
        });
    }

    // Sources hydrothermales : nombre et intensité (le nombre régénère les positions, qui ne dépendent que de la graine)
    const sliderSources = document.getElementById('sliderSources');
    if (sliderSources) {
        sliderSources.max = CONFIG.SOURCES_HYDROTHERMALES.NOMBRE_MAX;
        sliderSources.addEventListener('input', (e) => {
            this.env.definirNombreSources(parseInt(e.target.value));
            this.afficherSources();
        });
    }
    const sliderIntensite = document.getElementById('sliderSourcesIntensite');
    if (sliderIntensite) {
        sliderIntensite.addEventListener('input', (e) => {
            this.env.intensiteSources = parseInt(e.target.value) / 100;
            this.afficherSources();
        });
    }

    // Azote : curseur d'apport (multiplie les apports et la réserve profonde) et bascule d'affichage du fond lumière / azote
    const sliderAzote = document.getElementById('sliderAzote');
    if (sliderAzote) {
        sliderAzote.addEventListener('input', (e) => {
            this.env.intensiteAzote = parseInt(e.target.value) / 100;
            this.afficherAzote();
        });
    }
    const btnCalqueLumiere = document.getElementById('btnCalqueLumiere');
    const btnCalqueAzote = document.getElementById('btnCalqueAzote');
    const btnCalqueChimie = document.getElementById('btnCalqueChimie');
    if (btnCalqueLumiere && btnCalqueAzote && btnCalqueChimie) {
        const boutons = { lumiere: btnCalqueLumiere, azote: btnCalqueAzote, chimie: btnCalqueChimie };
        const choisir = (calque) => {
            RenduEnvironnement.calque = calque;   // affichage seulement : rien dans la simulation, rien dans le snapshot
            for (const [nom, bouton] of Object.entries(boutons)) bouton.classList.toggle('actif', nom === calque);
        };
        for (const [nom, bouton] of Object.entries(boutons)) bouton.addEventListener('click', () => choisir(nom));
    }
    setInterval(() => this.afficherAzote(), 500);   // le total et le maximum évoluent en continu

    const checkCascade = document.getElementById('checkCascade');
    if (checkCascade) {
        checkCascade.addEventListener('change', (e) => {
            this.env.cascadeActive = e.target.checked;
        });
    }
};

/** Synchronise les curseurs et le bandeau avec le nombre et l'intensité des sources (après un chargement de snapshot, par exemple). */
InterfaceSimulation.prototype.afficherSources = function() {
    const nb = this.env.sources.length;
    const pct = Math.round(this.env.intensiteSources * 100);
    const set = (id, valeur, texte) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (valeur !== null && el.value !== undefined && document.activeElement !== el) el.value = valeur;
        else if (valeur === null) el.textContent = texte;
    };
    set('sliderSources', nb); set('valeurSources', null, String(nb));
    set('sliderSourcesIntensite', pct); set('valeurSourcesIntensite', null, pct + '%');
    this.afficherAzote();
};

/** Synchronise le curseur d'azote et le résumé (total, maximum) avec le monde courant. */
InterfaceSimulation.prototype.afficherAzote = function() {
    const pct = Math.round(this.env.intensiteAzote * 100);
    const curseur = document.getElementById('sliderAzote');
    if (curseur && document.activeElement !== curseur) curseur.value = pct;
    const valeur = document.getElementById('valeurAzote');
    if (valeur) valeur.textContent = pct + '%';
    const resume = document.getElementById('resumeAzote');
    if (resume && this.env.azote) {
        const r = this.env.resumeAzote();
        resume.textContent = `Total ${Math.round(r.total)} · max ${r.max.toFixed(1)} par case`;
    }
};

/** Affiche la graine du monde courant (bandeau du haut + champ des options). */
InterfaceSimulation.prototype.afficherGraine = function() {
    const hud = document.getElementById('hudGraine');
    if (hud) hud.textContent = this.env.graine;
    const champ = document.getElementById('champGraine');
    if (champ && document.activeElement !== champ) champ.value = this.env.graine;
};

/** Met curseurs, boutons et cases en accord avec le monde chargé, sans rien modifier dans la simulation. */
InterfaceSimulation.prototype.afficherReglages = function() {
    const env = this.env;
    const el = (id) => document.getElementById(id);

    el(env.modeLumiere === 'auto' ? 'btnLumiereAuto' : 'btnLumiereManuel')?.click();
    el(env.modeSediment === 'auto' ? 'btnSedimentAuto' : 'btnSedimentManuel')?.click();

    const curseur = (id, idTexte, fraction) => {
        const pct = Math.round(fraction * 100);
        if (el(id)) el(id).value = pct;
        if (el(idTexte)) el(idTexte).textContent = pct + '%';
    };
    curseur('sliderLumiere', 'valeurLumiere', env.lumierePic / CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE);
    curseur('sliderSediment', 'valeurSediment', env.chanceSediment / CONFIG.CHANCE_SEDIMENT);
    curseur('sliderGravite', 'valeurGravite', env.facteurGravite);
    curseur('sliderCourant', 'valeurCourant', env.courant);

    this.afficherAzote();
    if (el('checkCascade')) el('checkCascade').checked = env.cascadeActive;
    if (el('checkPasDeSedimentMort')) el('checkPasDeSedimentMort').checked = !!env.options.pasDeSedimentMort;
};

/**
 * Tortue de ralentissement : « 10x 🐢 (4,2x) » = vitesse demandée 10x, réellement obtenue 4,2x.
 * reel === null : on la masque (vitesse tenue, ou simulation en pause).
 */
InterfaceSimulation.prototype.afficherRalentissement = function(reel, demande) {
    const el = document.getElementById('indicateurRalenti');
    if (!el) return;
    if (reel === null || reel === undefined) {
        this._ralentiAffiche = false;
        if (!el.hidden) el.hidden = true;
        return;
    }
    const texte = reel >= 10 ? String(Math.round(reel)) : reel.toFixed(1).replace('.', ',');
    const cible = document.getElementById('valeurVitesseReelle');
    if (cible && cible.textContent !== texte) cible.textContent = texte;
    el.title = `La machine n'arrive pas à suivre : vitesse demandée ${demande}x, réellement obtenue ≈ ${texte}x. Baisser la vitesse ou la population allège le calcul.`;
    this._ralentiAffiche = true;
    if (el.hidden) el.hidden = false;
};
