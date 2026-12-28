// Dessin de l'arbre phylogénique (temps de gauche à droite, une ligne par espèce), redessiné chaque seconde.
// Couleur d'une branche = type de l'espèce, avec les mêmes teintes que le graphique (InterfaceEnregistreur.js).
const TYPES_ARBRE = {
    A: ['algue', '#2ecc71'], M: ['mixotrophe', '#f1c40f'], F: ['filtreur', '#4facfe'],
    P: ['prédateur', '#e74c3c'], C: ['chimiosynthétique', '#ff8c32'], X: ['sans source d’énergie', '#8a8f98']
};
const NOMS_TRAITS = { photosynthetise: 'photosynthèse', chimiosynthese: 'chimiosynthèse', 'cils': 'cils', 'nage au hasard': 'nage au hasard', 'nage dirigée': 'nage dirigée',
    'tache sensible': 'tache sensible', 'œil en coupe': 'œil en coupe', 'œil véritable': 'œil véritable', charognard: 'charognard', gobeur: 'gobeur', chasseur: 'chasseur' };

class InterfacePhylogenie {
    constructor(env) {
        this.env = env;
        this.rangees = [];
        this.panneau = document.getElementById('panneau-arbre');
        this.canvas = document.getElementById('canvasArbre');
        this.eteintes = document.getElementById('arbreEteintes');
        this.vueTypes = document.getElementById('arbreTypes');
        this.zoneDetails = document.getElementById('arbreDetails');
        this.selection = null;   // ligne cliquée : espèce, ou type (son .ref est la première espèce du type)
        if (!this.panneau || !this.canvas) return;
        const onglets = [['ongletPopulation', 'vuePopulation'], ['ongletArbre', 'panneau-arbre'], ['ongletJournal', 'vueJournal']]
            .map(ids => ids.map(id => document.getElementById(id)));
        for (const [bouton] of onglets) {
            bouton.addEventListener('click', () => {
                for (const [b, vue] of onglets) { b.setAttribute('aria-selected', b === bouton); vue.hidden = b !== bouton; }
                this.dessiner();
            });
        }
        this.canvas.addEventListener('click', (ev) => {
            const r = this.rangees[Math.floor((ev.offsetY - 4) / 20)];
            if (!r) return;
            this.selection = this.selection && (this.selection.ref || this.selection) === (r.e.ref || r.e) ? null : r.e;
            this.dessiner();
        });
        this.eteintes.addEventListener('change', () => this.dessiner());
        this.vueTypes?.addEventListener('change', () => { this.selection = null; this.dessiner(); });
        this.canvas.addEventListener('mousemove', (ev) => {
            const r = this.rangees[Math.floor((ev.offsetY - 4) / 20)];
            this.canvas.title = r ? this.details(r.e) : '';
        });
        setInterval(() => this.dessiner(), 1000);
    }

    /** Ouvre l'onglet sur une espèce (ou, si elle est trop petite pour être dessinée, sur son plus proche ancêtre visible). */
    montrer(id) {
        const especes = this.env.phylogenie.especes;
        if (!especes[id] || !this.panneau) return;
        if (this.vueTypes) this.vueTypes.checked = false;
        if (especes[id].fin !== null) this.eteintes.checked = true;
        document.getElementById('ongletArbre').click();
        // La plus proche branche dessinée en remontant les ancêtres
        let e = especes[id];
        while (e && !this.rangees.some(r => r.e === e)) e = especes[e.parent];
        this.selection = e || null;
        this.dessiner();
        const rang = this.rangees.findIndex(r => r.e === e);
        if (rang >= 0) this.panneau.scrollTop = Math.max(0, this.canvas.offsetTop + rang * 20 - this.panneau.clientHeight / 2);
    }

    traits(e) { return e && e.sig ? e.sig.split(',') : []; }
    liste(traits) { return traits.map(t => NOMS_TRAITS[t] || t).join(', ') || 'aucun organe'; }

    type(e) {
        const adn = {};
        for (const t of this.traits(e)) {
            const vue = NOMS_VUE.indexOf(t);
            if (vue > 0) { adn.peutVoir = true; adn.visionPorteeMax = CONFIG.VALEURS_UNLOCK.default_visionPorteeMax * [0, 0.4, 0.44, 1][vue]; }
            const nage = NOMS_FLAGELLE.indexOf(t);
            if (nage > 0) { adn.peutBouger = true; adn.vitesseMax = [0, 0.4, 0.46, 1][nage]; }
            const stade = NOMS_STADES.indexOf(t);
            if (stade > 0) { adn.peutPhagocyter = true; adn.phagocytose = [0, 0.4, 0.5, 1][stade]; }
            else if (ORGANES[t]) adn[ORGANES[t].cleBool] = true;
        }
        return TYPES_ARBRE[categorieCellule(adn)] || TYPES_ARBRE.X;
    }

    /** Ce qui a changé depuis l'ancêtre dessiné (cumulé sur les ancêtres sautés). */
    nom(e, parent) {
        const ici = this.traits(e), avant = this.traits(parent);
        const taille = e.taille > 0 ? ` · taille ${e.taille.toFixed(1)}` : '';
        if (e.ref) return `${this.type(e)[0]} : ${this.liste(ici)}${taille}${e.apparitions > 1 ? ` · apparu ${e.apparitions} fois` : ''}`;
        if (!parent) return 'origine : ' + this.liste(ici) + taille;
        const ecart = !Phylogenie.tailleProche(e.taille, parent.taille) ? (e.taille > parent.taille ? 'plus grosse' : 'plus petite') + taille : '';
        const change = [...ici.filter(t => !avant.includes(t)).map(t => '+' + (NOMS_TRAITS[t] || t)),
                ...avant.filter(t => !ici.includes(t)).map(t => '−' + (NOMS_TRAITS[t] || t))].join(' ');
        return [change, ecart].filter(Boolean).join(' · ') || 'retour à : ' + this.liste(ici) + taille;
    }

    details(e) {
        return `${this.type(e)[0]} : ${this.liste(this.traits(e))}\nApparue au cycle ${e.debut}`
            + (e.fin === null ? `\nEffectif : ${e.n} (pic ${e.pic})` : `\nÉteinte au cycle ${e.fin} (pic ${e.pic})`)
            + this.moyennes(e);
    }

    /** Moyennes des cellules vivantes de la ligne : performances héritées, et profondeur où elles vivent. */
    moyennes(e) {
        const l = this.env.cellules.filter(c => c.vivante && (e.ids ? e.ids.has(c.espece) : c.espece === e.id));
        if (!l.length) return '';
        const moy = f => l.reduce((s, c) => s + (f(c) || 0), 0) / l.length;
        const lignes = [`taille ${moy(c => c.adn.taille).toFixed(1)}`, `profondeur ${Math.round(moy(c => c.y))}`];
        for (const [nom, libelle, cle] of [['peutPhotosynthetiser', 'photosynthèse', 'photosynthetise'], ['peutAbsorber', 'absorption', 'absorption'],
            ['peutChimiosynthetiser', 'chimiosynthèse', 'chimiosynthese']]) {
            if (l.some(c => c.adn[nom])) lignes.push(`${libelle} ${moy(c => c.adn[cle]).toFixed(2)}`);
        }
        return '\nMoyennes : ' + lignes.join(' · ');
    }

    /** Entoure dans le monde les cellules de l'espèce cliquée (elle seule, pas ses descendantes). */
    surligner(ctx, vue) {
        const e = this.selection;
        const ref = e && (e.ref || e);
        if (!ref || this.env.phylogenie.especes[ref.id] !== ref) return;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2 / vue.zoom;
        for (const c of this.env.cellules) {
            if (!c.vivante || !(e.ids ? e.ids.has(c.espece) : c.espece === e.id)) continue;
            ctx.beginPath(); ctx.arc(c.x, c.y, c.tailleActuelle + 4, 0, Math.PI * 2); ctx.stroke();
        }
    }

    dessiner() {
        const ctx = !this.panneau.hidden && this.canvas.getContext('2d');
        if (!ctx) return;
        const seuil = CONFIG_AFFICHAGE.ARBRE_SEUIL_INDIVIDUS;
        const ph = this.env.phylogenie;
        this.rangees = this.vueTypes?.checked ? ph.types(seuil, this.eteintes.checked) : ph.lignes(seuil, this.eteintes.checked);
        // Les lignes de type sont recalculées : la sélection suit leur nouveau contenu
        const choisie = this.selection && this.rangees.find(r => (r.e.ref || r.e) === (this.selection.ref || this.selection));
        if (choisie) this.selection = choisie.e;
        if (this.selection && ph.especes[(this.selection.ref || this.selection).id] !== (this.selection.ref || this.selection)) this.selection = null;
        if (this.zoneDetails) {
            this.zoneDetails.hidden = !this.selection;
            this.zoneDetails.textContent = this.selection ? this.details(this.selection) : '';
        }
        const L = this.canvas.clientWidth || 600;
        this.canvas.width = L; this.canvas.height = Math.max(1, this.rangees.length) * 20 + 8;
        ctx.font = '12px sans-serif';
        const fin = Math.max(1, this.env.cycle);
        // Les libellés sont mesurés d'abord : la marge de droite s'ajuste au plus long
        const textes = this.rangees.map(({ e, parent }) => this.nom(e, parent) + (e.fin === null ? ` (${e.n})` : ' †'));
        const marge = Math.max(0, ...textes.map(t => ctx.measureText(t).width)) + 16;
        const x = cycle => 6 + Math.max(100, L - 6 - marge) * cycle / fin;
        const hauteurs = new Map();
        const trait = (x1, y1, x2, y2, largeur) => {
            ctx.lineWidth = largeur; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        };
        this.rangees.forEach(({ e, parent, depart }, i) => {
            const y = 14 + i * 20, vivante = e.fin === null;
            if (e === this.selection) {
                ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(255, 255, 255, 0.14)'; ctx.fillRect(0, y - 10, L, 20);
            }
            if (!e.ref) hauteurs.set(e.id, y);
            ctx.strokeStyle = ctx.fillStyle = this.type(e)[1];
            ctx.globalAlpha = vivante ? 1 : 0.45;
            if (parent) trait(x(depart), hauteurs.get(parent.id), x(depart), y, 1);
            if (depart < e.debut) trait(x(depart), y, x(e.debut), y, 1);
            const x2 = Math.max(x(e.debut) + 3, x(vivante ? fin : e.fin));
            trait(x(e.debut), y, x2, y, Math.min(12, 2 + Math.sqrt(e.n || 1) / 2));
            ctx.fillText(textes[i], x2 + 6, y + 4);
        });
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#8a8f98';
        if (!this.rangees.length) ctx.fillText(`Aucune espèce vivante n’a atteint ${seuil} individus.`, 6, 18);
    }
}
