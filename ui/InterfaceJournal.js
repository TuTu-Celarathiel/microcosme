// Onglet « Journal » : les premières fois du monde, la plus récente en haut. Un clic sélectionne la cellule concernée.
const LIBELLES_JOURNAL = {
    photosynthetise: '🌿 Première photosynthèse', chimiosynthese: '🌋 Première chimiosynthèse', absorption: '🕸 Premier filtre',
    vacuoles: '🫧 Première vacuole', armure: '🛡 Première armure', visionPorteeMax: '👁 Première tache sensible',
    odorat: '👃 Premier odorat', phagocytose: '🍽 Première phagocytose', vitesseMax: '➰ Premier flagelle',
    vue3: '👁 Premier œil véritable', flagelle3: '🧭 Première nage dirigée', phagocytose3: '🏹 Premier chasseur',
    lignee100: '👑 Première lignée de 100 cellules',
};
const NOMS_CAPACITES = {
    photosynthetise: 'photosynthèse', chimiosynthese: 'chimiosynthèse', absorption: 'filtre', vacuoles: 'vacuole', armure: 'armure',
    vitesseMax: 'flagelle', visionPorteeMax: 'vision', odorat: 'odorat', phagocytose: 'phagocytose',
    vue3: 'œil véritable', flagelle3: 'nage dirigée', phagocytose3: 'chasse',
};

class InterfaceJournal {
    constructor(ui) {
        this.ui = ui;
        this.liste = document.getElementById('journalListe');
        this.onglet = document.getElementById('ongletJournal');
        this.vue = document.getElementById('vueJournal');
        this.vus = 0;            // nombre d'entrées déjà consultées (le point signale les nouvelles)
        this._affiche = null;
        if (!this.liste || !this.onglet) return;
        this.onglet.addEventListener('click', () => this.actualiser());
        setInterval(() => this.actualiser(), 1000);
        this.actualiser();
    }

    cellule(jalon) {
        return jalon === null ? null : this.ui.env.cellules.find(c => c.jalon === jalon && c.vivante) || null;
    }

    libelle(e) {
        const organes = () => this.ui.interfacePhylogenie.liste(e.sig ? e.sig.split(',') : []);
        const capacite = () => NOMS_CAPACITES[e.capacite] || e.capacite;
        if (e.cle === 'branche') return '🌳 Branche réussie : ' + organes();
        if (e.cle === 'brancheRetour') return '🌱 Retour d’une branche : ' + organes();
        if (e.cle === 'extinction') return '💀 Extinction : ' + organes();
        if (e.cle === 'perte') return '🕳 Capacité disparue : ' + capacite();
        if (e.cle === 'retour') return '🔁 Capacité retrouvée : ' + capacite();
        if (e.cle === 'effondrement') return `📉 Effondrement : de ${e.avant} à ${e.apres} cellules`;
        if (e.cle === 'fin') return '⚰️ Plus aucune cellule vivante';
        return LIBELLES_JOURNAL[e.cle] || e.cle;
    }

    /** La cellule si elle vit encore, sinon sa branche dans l'arbre. */
    selectionner(e) {
        const c = this.cellule(e.jalon);
        if (!c) { this.ui.interfacePhylogenie.montrer(e.espece); return; }
        this.ui.celluleSuivie = c;
        this.ui.afficherInfos(c);
    }

    actualiser() {
        const entrees = this.ui.env.journal.entrees;
        if (!this.vue.hidden || entrees.length < this.vus) this.vus = entrees.length;
        this.onglet.textContent = entrees.length > this.vus ? '📜 Journal •' : '📜 Journal';
        if (this.vue.hidden) return;

        const lignes = entrees.map(e => ({ ...e, vivante: !!this.cellule(e.jalon) })).reverse();
        const etat = JSON.stringify(lignes);
        if (etat === this._affiche) return;   // rien de neuf : on ne reconstruit pas la liste
        this._affiche = etat;

        this.liste.textContent = lignes.length ? '' : 'Rien de nouveau pour le moment.';
        for (const e of lignes) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-ghost btn-block';
            b.style.textAlign = 'left';
            b.disabled = !e.vivante && !Number.isInteger(e.espece);
            b.style.whiteSpace = 'normal';
            b.textContent = `Cycle ${e.cycle.toLocaleString('fr-FR')} · ${this.libelle(e)}${e.vivante ? '' : Number.isInteger(e.espece) ? ' → arbre' : ''}`;
            b.addEventListener('click', () => this.selectionner(e));
            this.liste.appendChild(b);
        }
    }
}
