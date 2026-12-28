// Pont entre la page et le Web Worker. Tant que le worker n'a pas répondu « pret » (ou s'il ne peut pas démarrer, par
// exemple en ouvrant index.html par double-clic), `actif` reste faux et la simulation tourne dans la page comme avant.
const BUDGET_WORKER_MS = 30;                  // temps de calcul par échange quand le monde est dessiné
const BUDGET_WORKER_SANS_AFFICHAGE_MS = 100;
const ETAT_SANS_AFFICHAGE_MS = 500;           // sans dessin, la copie du monde n'est rafraîchie que deux fois par seconde

class PontWorker {
    constructor(ui) {
        this.ui = ui;
        this.actif = false;
        this.generation = 0;        // change à chaque nouveau monde : les réponses de l'ancien sont ignorées
        this.aRecharger = false;
        this.occupe = false;        // un seul échange à la fois
        this.actions = [];
        this.memoire = new Map();
        this.pasDus = 0;
        this.pasFaits = 0;
        this.demandes = new Map();
        // « index.html?worker=0 » force l'ancien mode, pour comparer les deux sur la même machine
        if (typeof Worker === 'undefined' || location.protocol === 'file:' || /[?&]worker=0\b/.test(location.search)) return;
        try {
            this.worker = new Worker('worker/simulation.js');
            this.worker.onmessage = (e) => this.recevoir(e.data);
            this.worker.onerror = (e) => this.panne(e.message || 'le worker n’a pas pu démarrer');
        } catch (e) { console.warn('Web Worker indisponible, simulation dans la page :', e.message); }
    }

    demarrer() {
        this.actif = true;
        this.recharger();
        // Les outils agissent sur le monde du worker
        const env = this.ui.env;
        for (const methode of ['semerSediments', 'verserAzote', 'gommerOmbres', 'definirNombreSources']) {
            env[methode] = (...args) => this.actions.push([methode, args]);
        }
        const info = document.getElementById('info-enregistrement');
        if (info) info.title = 'Simulation calculée en arrière-plan (Web Worker)';
        document.body.dataset.calcul = 'worker';
    }

    /** À appeler après un nouveau monde ou un snapshot : le monde de la page repart vers le worker au prochain échange. */
    recharger() {
        this.enPanne = false;       // nouveau monde ou snapshot : la page repart d'un état complet
        if (!this.actif) return;
        this.generation++;
        this.aRecharger = true;
        this.actions = [];
        this.pasDus = 0;
        this.memoire.clear();
    }

    lireReglages() {
        const env = this.ui.env;
        return Object.fromEntries(REGLAGES_MONDE.map(k => [k, env[k]]));
    }

    _envoyerMonde() {
        const env = this.ui.env;
        this.worker.postMessage({ type: 'charger', snapshot: this.ui.enregistreur.snapshotEnTexte(env) });
        this.base = JSON.stringify(this.lireReglages());
        // Mêmes numéros que le worker (ordre du snapshot) : les cellules de la page gardent leur identité (cellule suivie)
        this.memoire = new Map(env.cellules.map((c, i) => [i + 1, c]));
        this.aRecharger = false;
        this.occupe = false;
    }

    /** Une image d'affichage : pas = nombre de pas de simulation devenus dus depuis la précédente. */
    image(pas, sansAffichage) {
        if (this.aRecharger) this._envoyerMonde();
        const vitesse = this.ui.vitesseSimulation;
        this.pasDus = Math.min(this.pasDus + pas, vitesse * 3);   // en retard : on ralentit plutôt que d'accumuler
        if (this.occupe) return;

        // Seuls les réglages modifiés depuis le dernier échange sont envoyés
        const actuels = this.lireReglages(), avant = JSON.parse(this.base), reglages = {};
        for (const k of REGLAGES_MONDE) if (JSON.stringify(actuels[k]) !== JSON.stringify(avant[k])) reglages[k] = actuels[k];
        const change = Object.keys(reglages).length > 0 || this.actions.length > 0;
        const aRafraichir = this.etatPerime && !sansAffichage;   // retour du mode sans affichage, même en pause
        if (!this.pasDus && !change && !aRafraichir) return;

        const t = performance.now();
        const avecEtat = !sansAffichage || t - (this._dernierEtat || 0) > ETAT_SANS_AFFICHAGE_MS;
        if (avecEtat) this._dernierEtat = t;
        this.worker.postMessage({
            type: 'avancer', generation: this.generation, pas: this.pasDus, reglages, actions: this.actions, avecEtat,
            budget: sansAffichage ? BUDGET_WORKER_SANS_AFFICHAGE_MS : BUDGET_WORKER_MS,
            enregistrement: this.ui.enregistreur.enregistrementActif,
        });
        this.base = JSON.stringify(actuels);
        this.actions = [];
        this.pasDus = 0;
        this.occupe = true;
    }

    recevoir(m) {
        if (m.type === 'pret') return this.demarrer();
        if (m.type === 'erreur') return this.panne(m.message);
        if (m.type === 'snapshot') {
            this.demandes.get(m.demande)?.(m.texte);
            this.demandes.delete(m.demande);
            return;
        }
        if (m.generation !== this.generation) return;
        this.occupe = false;
        this.pasFaits += m.faits;
        this.etatPerime = !m.etat;

        const ui = this.ui, env = ui.env;
        if (m.etat) {
            // Un réglage touché pendant le calcul (pas encore envoyé) ne doit pas être écrasé par l'ancienne valeur
            const avant = JSON.parse(this.base), actuels = this.lireReglages();
            const enAttente = REGLAGES_MONDE.filter(k => JSON.stringify(actuels[k]) !== JSON.stringify(avant[k]));
            delete m.etat.monde.ombreSouris;
            appliquerEtat(env, m.etat, this.memoire);
            const recus = this.lireReglages();
            this.base = JSON.stringify(recus);
            for (const k of enAttente) env[k] = actuels[k];
            ui.afficherSources();   // le nombre de sources n'est connu qu'au retour du worker
        } else {
            env.cycle = m.cycle;
        }
        for (const stats of m.stats) {
            if (ui.enregistreur.enregistrementActif) ui.enregistreur.donnees.push(stats);
            ui.interfaceEnregistreur.surNouvellesStats(stats, env);
        }
        ui.interfaceEnregistreur.rafraichirGraphique();
        ui.interfaceEnregistreur.debutFrame();
        ui.mettreAJourCelluleSuivie();
    }

    snapshot(avecArbre) {
        if (this.aRecharger) this._envoyerMonde();
        const demande = this._numero = (this._numero || 0) + 1;
        return new Promise((resolve) => {
            this.demandes.set(demande, resolve);
            this.worker.postMessage({ type: 'snapshot', demande, avecArbre });
        });
    }

    panne(message) {
        console.error('❌ Web Worker :', message);
        if (!this.actif) return;          // jamais démarré : la page continue seule, sans rien signaler
        this.actif = false;
        this.enPanne = true;        // la copie d'affichage est incomplète : ni reprise ni sauvegarde
        this.worker.terminate();
        window.definirPause?.(true);
        alert('La simulation en arrière-plan s’est arrêtée : ' + message + '\n\nRechargez la page.');
    }
}
