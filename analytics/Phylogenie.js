// Arbre phylogénique : une « espèce » est une combinaison d'organes (chaque stade compris) et une gamme de taille,
// fixée autour de la taille de son fondateur (CONFIG.ARBRE_SEUIL_TAILLE).
// Aucun tirage aléatoire : le suivi ne change rien au déroulement d'une graine.
class Phylogenie {
    constructor() { this.vider(); }

    vider() {
        this.especes = [];          // { id, parent, sig, taille, debut, fin, pic, n } : un parent a toujours un id plus petit
        this._index = new Map();    // "idParent|signature" → [ids] (-1 pour les origines)
    }

    static signature(adn) {
        const traits = Object.keys(ORGANES).filter(nom => adn[ORGANES[nom].cleBool])
            .map(nom => nom === 'phagocytose' ? NOMS_STADES[stadePhagocytose(adn)] : nom === 'visionPorteeMax' ? NOMS_VUE[stadeVue(adn)] : nom === 'vitesseMax' ? NOMS_FLAGELLE[stadeFlagelle(adn)] : nom);   // chaque stade est un type
        return traits.join(',');
    }

    /** Même gamme de taille ? (vrai si l'une des tailles est inconnue : ancien snapshot) */
    static tailleProche(a, b) {
        return !(a > 0 && b > 0) || Math.max(a / b, b / a) <= 1 + CONFIG.ARBRE_SEUIL_TAILLE;
    }

    _indexer(e) {
        const cle = (e.parent === null ? -1 : e.parent) + '|' + e.sig;
        if (!this._index.has(cle)) this._index.set(cle, []);
        this._index.get(cle).push(e.id);
    }

    _espece(parent, sig, cycle, taille) {
        const ids = this._index.get((parent === null ? -1 : parent) + '|' + sig) || [];
        let id = ids.find(i => Phylogenie.tailleProche(taille, this.especes[i].taille));
        if (id === undefined) {
            id = this.especes.length;
            this.especes.push({ id, parent, sig, taille, debut: cycle, fin: null, pic: 0, n: 0 });
            this._indexer(this.especes[id]);
        }
        this.especes[id].fin = null;
        return id;
    }

    _fondatrice(c, cycle) { return this._espece(null, Phylogenie.signature(c.adn), cycle, c.adn.taille); }

    /** À chaque naissance : la fille garde l'espèce de sa mère, sauf si ses organes ou sa gamme de taille diffèrent. */
    naissance(fille, mere, cycle) {
        if (!this.especes[mere.espece]) mere.espece = this._fondatrice(mere, cycle);
        const m = this.especes[mere.espece], sig = Phylogenie.signature(fille.adn), taille = fille.adn.taille;
        const convient = e => e.sig === sig && Phylogenie.tailleProche(taille, e.taille);
        if (convient(m)) { fille.espece = m.id; return; }
        // Seule la taille a changé : un retour à la gamme d'un ancêtre rejoint sa branche (sinon l'arbre s'allonge sans fin)
        for (let a = this.especes[m.parent]; sig === m.sig && a && a.sig === sig; a = this.especes[a.parent]) {
            if (convient(a)) { a.fin = null; fille.espece = a.id; return; }
        }
        fille.espece = this._espece(m.id, sig, cycle, taille);
    }

    /** Compte les vivantes, note les pics et les extinctions. Une cellule sans espèce (fondatrice) en reçoit une. */
    recenser(cellules, cycle) {
        for (const e of this.especes) e.n = 0;
        for (const c of cellules) {
            if (!c.vivante) continue;
            if (!this.especes[c.espece]) c.espece = this._fondatrice(c, cycle);
            const e = this.especes[c.espece];
            if (!(e.taille > 0)) e.taille = c.adn.taille;   // ancien snapshot
            e.n++;
        }
        for (const e of this.especes) {
            if (e.n > e.pic) e.pic = e.n;
            if (e.n === 0 && e.fin === null) e.fin = cycle;
            else if (e.n > 0) e.fin = null;
        }
    }

    /** Depuis un snapshot (liste déjà validée ; absente dans les anciens fichiers). */
    charger(liste) {
        this.vider();
        this.especes = liste.map(e => ({ ...e }));
        for (const e of this.especes) this._indexer(e);
    }

    /**
     * Vue « types » : une ligne par type (mêmes organes, même gamme de taille), quelle que soit son ascendance.
     * `apparitions` compte les origines indépendantes. Le pic est celui de la plus grosse branche du type.
     */
    types(seuil, avecEteintes = false) {
        const groupes = [];
        for (const e of this.especes) {
            let g = groupes.find(g => g.sig === e.sig && Phylogenie.tailleProche(g.taille, e.taille));
            if (!g) groupes.push(g = { ref: e, sig: e.sig, taille: e.taille, ids: new Set(), debut: e.debut, fin: e.fin, pic: 0, n: 0, apparitions: 0 });
            if (!g.ids.has(e.parent)) g.apparitions++;   // un parent a toujours un id plus petit : déjà classé
            g.ids.add(e.id);
            g.debut = Math.min(g.debut, e.debut);
            g.fin = g.fin === null || e.fin === null ? null : Math.max(g.fin, e.fin);
            g.pic = Math.max(g.pic, e.pic, g.n + e.n);
            g.n += e.n;
        }
        return groupes.filter(g => g.pic >= seuil && (avecEteintes || g.fin === null))
            .map(g => ({ e: g, parent: null, depart: g.debut }));
    }

    /**
     * Lignes à dessiner, dans l'ordre de l'arbre : les espèces ayant atteint `seuil` individus (vivantes seulement, sauf
     * avecEteintes) et leurs ancêtres. Un ancêtre éteint qui n'a qu'une branche est sauté : `parent` est alors le dernier
     * ancêtre dessiné, et `depart` le cycle où la lignée l'a quitté.
     */
    lignes(seuil, avecEteintes = false) {
        const garde = new Set();
        for (const e of this.especes) {
            if (e.pic < seuil || !(avecEteintes || e.fin === null)) continue;
            for (let a = e; a && !garde.has(a.id); a = this.especes[a.parent]) garde.add(a.id);
        }
        const enfants = new Map();
        for (const e of this.especes) {
            if (!garde.has(e.id)) continue;
            if (!enfants.has(e.parent)) enfants.set(e.parent, []);
            enfants.get(e.parent).push(e);
        }
        const resultat = [];
        const visiter = (e, parent, depart) => {
            const suite = enfants.get(e.id) || [];
            if (e.fin !== null && suite.length === 1) return visiter(suite[0], parent, depart);
            resultat.push({ e, parent, depart });
            for (const f of suite) visiter(f, e, f.debut);
        };
        for (const racine of enfants.get(null) || []) visiter(racine, null, racine.debut);
        return resultat;
    }
}
