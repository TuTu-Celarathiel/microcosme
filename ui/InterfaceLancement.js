// ========================================
// INTERFACE DE LANCEMENT — l'écran « Nouveau monde »
//
// Affiche les scénarios, la graine, la cellule de départ, les mutations autorisées et les sources. La logique
// (validation, application à CONFIG) est dans Lancement.js ; ici il n'y a que la page.
//
//   const lancement = new InterfaceLancement(ui, { definirPause });
//   lancement.ouvrir(true);    // premier écran : pas de bouton « Annuler », le monde reste en pause derrière
//   lancement.ouvrir(false);   // depuis le bouton « Nouveau monde » : on peut annuler
// ========================================
class InterfaceLancement {
    constructor(ui, options = {}) {
        this.ui = ui;
        this.definirPause = options.definirPause || ((etat) => { ui.enPause = etat; });
        this.scenarioActif = null;
        this.etaitEnPause = false;

        const $ = (id) => document.getElementById(id);
        this.el = {
            ecran: $('ecranLancement'), scenarios: $('lancementScenarios'), description: $('lancementDescription'),
            graine: $('lancementGraine'), depart: $('lancementDepart'),
            chimioBloc: $('lancementChimioBloc'), chimioNb: $('lancementChimioNb'),
            organes: $('lancementOrganes'),
            sources: $('lancementSources'), valeurSources: $('lancementValeurSources'),
            intensite: $('lancementIntensite'), valeurIntensite: $('lancementValeurIntensite'),
            lumiere: $('lancementLumiere'), valeurLumiere: $('lancementValeurLumiere'),
            enregistrement: $('lancementEnregistrement'), erreur: $('lancementErreur'), btnLancer: $('btnLancer'), btnAnnuler: $('btnAnnulerLancement'),
        };
        this.construire();
    }

    construire() {
        const { el } = this;
        el.sources.max = CONFIG.SOURCES_HYDROTHERMALES.NOMBRE_MAX;
        el.enregistrement.checked = CONFIG.ENREGISTREMENT_ACTIF;

        // Scénarios prédéfinis
        LANCEMENT.SCENARIOS.forEach((sc) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'btn btn-ghost lancement-scenario'; b.dataset.id = sc.id; b.textContent = sc.nom;
            b.addEventListener('click', () => this.choisirScenario(sc.id));
            el.scenarios.appendChild(b);
        });

        // Types de cellule de départ
        Object.entries(LANCEMENT.DEPARTS).forEach(([cle, d]) => {
            const o = document.createElement('option'); o.value = cle; o.textContent = d.libelle; el.depart.appendChild(o);
        });

        // Une case par organe : cochée = peut apparaître par mutation
        LANCEMENT.ORGANES.forEach((org) => {
            const l = document.createElement('label'); l.className = 'checkbox-row lancement-organe';
            const c = document.createElement('input'); c.type = 'checkbox'; c.dataset.cle = org.cle; c.checked = true;
            const s = document.createElement('span'); s.textContent = org.libelle;
            l.appendChild(c); l.appendChild(s); el.organes.appendChild(l);
        });

        // Toute modification manuelle sort du scénario prédéfini
        const personnalise = () => { this.scenarioActif = null; this.marquerScenario(); this.majTextes(); };
        [el.graine, el.depart, el.chimioNb].forEach(e => e.addEventListener('input', personnalise));
        el.organes.addEventListener('change', personnalise);
        [el.sources, el.intensite, el.lumiere].forEach(e => e.addEventListener('input', personnalise));
        el.depart.addEventListener('change', () => this.majChimio());

        el.btnLancer.addEventListener('click', () => this.lancer());
        el.btnAnnuler.addEventListener('click', () => this.annuler());
        el.ecran.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.btnAnnuler.hidden) this.annuler(); });

        this.choisirScenario(LANCEMENT.SCENARIOS[0].id);
    }

    // ---------- formulaire <-> scénario ----------
    remplir(sc) {
        const { el } = this;
        el.graine.value = (sc.graine === null || sc.graine === undefined) ? '' : sc.graine;
        el.depart.value = sc.depart;
        el.chimioNb.value = sc.chimioParSource || 10;
        el.organes.querySelectorAll('input').forEach(c => { c.checked = !(sc.interdits || []).includes(c.dataset.cle); });
        el.sources.value = sc.sources.nombre;
        el.intensite.value = sc.sources.intensite;
        el.lumiere.value = sc.lumiere;
        this.majChimio(); this.majTextes();
    }

    lire() {
        const { el } = this;
        const g = el.graine.value.trim();
        const depart = el.depart.value;
        return {
            graine: g === '' ? null : Number(g),
            depart,
            chimioParSource: (LANCEMENT.DEPARTS[depart] && LANCEMENT.DEPARTS[depart].exclusif) ? Number(el.chimioNb.value) : 0,
            interdits: [...el.organes.querySelectorAll('input')].filter(c => !c.checked).map(c => c.dataset.cle),
            sources: { nombre: Number(el.sources.value), intensite: Number(el.intensite.value) },
            lumiere: Number(el.lumiere.value),
        };
    }

    choisirScenario(id) {
        const sc = LANCEMENT.SCENARIOS.find(s => s.id === id);
        if (!sc) return;
        this.scenarioActif = id;
        this.remplir(LANCEMENT.copie(sc));
        this.marquerScenario();
        this.majTextes();
    }

    marquerScenario() {
        this.el.scenarios.querySelectorAll('button').forEach(b => b.classList.toggle('actif', b.dataset.id === this.scenarioActif));
    }

    majChimio() {
        const d = LANCEMENT.DEPARTS[this.el.depart.value];
        this.el.chimioBloc.hidden = !(d && d.exclusif);
    }

    majTextes() {
        const { el } = this;
        el.valeurSources.textContent = el.sources.value;
        el.valeurIntensite.textContent = el.intensite.value + '%';
        el.valeurLumiere.textContent = el.lumiere.value + '%';
        const sc = LANCEMENT.SCENARIOS.find(s => s.id === this.scenarioActif);
        el.description.textContent = sc ? sc.description : 'Scénario personnalisé : réglages modifiés à la main.';
        this.majChimio();
    }

    // ---------- ouverture / fermeture ----------
    ouvrir(premier = false) {
        this.etaitEnPause = this.ui.enPause;
        this.definirPause(true);                      // le monde ne tourne pas derrière l'écran
        this.el.btnAnnuler.hidden = !!premier;        // au tout premier écran, il faut choisir un monde
        this.el.erreur.hidden = true;
        this.el.enregistrement.checked = this.ui.enregistreur.enregistrementActif;
        this.el.ecran.hidden = false;
        this.el.btnLancer.focus();
    }

    /** Applique le choix « enregistrement continu » (au lancement, ou après un snapshot chargé depuis cet écran). */
    appliquerEnregistrement() {
        this.ui.enregistreur.enregistrementActif = this.el.enregistrement.checked;
        this.ui.interfaceEnregistreur.majEtatEnregistrement();
    }

    fermer() { this.el.ecran.hidden = true; }

    annuler() {
        this.fermer();
        this.definirPause(this.etaitEnPause);         // on retrouve la partie comme on l'a laissée
    }

    // ---------- lancement ----------
    lancer() {
        const sc = this.lire();
        const erreurs = LANCEMENT.valider(sc);
        if (erreurs.length) {
            this.el.erreur.textContent = erreurs.join(' ');
            this.el.erreur.hidden = false;
            return;
        }
        const r = LANCEMENT.appliquer(sc);            // remet CONFIG à l'origine puis applique ce scénario
        const env = this.ui.env;
        env.nombreSources = r.nombreSources;
        env.intensiteSources = r.intensiteSources;

        // La lumière passe par le curseur existant, pour que l'étiquette et la logique restent cohérentes
        const curseurLumiere = document.getElementById('sliderLumiere');
        if (curseurLumiere) {
            curseurLumiere.value = r.lumierePct;
            curseurLumiere.dispatchEvent(new Event('input', { bubbles: true }));
        }

        const curseurPluie = document.getElementById('sliderSediment');
        if (curseurPluie) {
            curseurPluie.value = r.pluiePct;
            curseurPluie.dispatchEvent(new Event('input', { bubbles: true }));
        }

        this.ui.nouveauMonde(r.graine);               // env.reinitialiser(graine) : lit CONFIG, régénère les sources
        this.appliquerEnregistrement();
        this.fermer();
        this.definirPause(false);
    }
}
