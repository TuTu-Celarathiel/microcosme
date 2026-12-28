// Journal des premières fois : quand une capacité apparaît-elle pour la première fois dans ce monde ?
// Aucun tirage aléatoire ni effet sur les cellules : le journal ne change rien au déroulement d'une graine.
// Les organes et les stades n'apparaissent que par mutation, donc il suffit d'observer les naissances.
const SEUIL_LIGNEE_JOURNAL = 100;
// Seuls les événements marquants sont notés : ces seuils évitent que le journal se remplisse à chaque petite variation.
const SEUIL_BRANCHE_JOURNAL = 30;     // une branche « réussit » quand elle atteint cet effectif
const SEUIL_CAPACITE_JOURNAL = 10;    // une capacité n'est « perdue » que si elle avait été portée par au moins autant de cellules
const SEUIL_EFFONDREMENT_JOURNAL = 100;   // pas d'effondrement signalé dans une toute petite population

class Journal {
    constructor() { this.vider(); }

    vider() {
        this.entrees = [];          // { cle, cycle, jalon } : jalon repère la cellule concernée (cellule.jalon)
        this.connus = new Set();    // capacités déjà vues (notées ou présentes dès le départ)
        this.prochainJalon = 1;
        // Suivi des événements suivants, mis à jour à chaque recensement
        this.branches = new Set();   // signatures (organes) des branches réussies et encore vivantes
        this.eteintes = new Set();   // branches réussies puis disparues
        this.etablies = new Set();   // capacités portées par assez de cellules
        this.perdues = new Set();    // capacités établies puis disparues
        this.pic = 0;                // effectif récent le plus haut (s'estompe avec le temps)
        this.crise = false;
    }

    /** Capacités d'un génome : un nom d'organe, plus 'vue3', 'flagelle3', 'phagocytose3' pour les stades avancés. */
    static capacites(adn) {
        const liste = Object.keys(ORGANES).filter(nom => adn[ORGANES[nom].cleBool]);
        if (stadeVue(adn) === 3) liste.push('vue3');
        if (stadeFlagelle(adn) === 3) liste.push('flagelle3');
        if (stadePhagocytose(adn) === 3) liste.push('phagocytose3');
        return liste;
    }

    /** Ce qui existe déjà (départ du monde, ancien snapshot) ne sera jamais annoncé comme une première. */
    connaitre(cellules) {
        const effectifs = new Map();
        for (const c of cellules) {
            for (const cle of Journal.capacites(c.adn)) this.connus.add(cle);
            const sig = Phylogenie.signature(c.adn);
            effectifs.set(sig, (effectifs.get(sig) || 0) + 1);
        }
        // Les branches déjà nombreuses ne sont pas annoncées, mais leur extinction le sera
        for (const [sig, n] of effectifs) if (n >= SEUIL_BRANCHE_JOURNAL) this.branches.add(sig);
    }

    noter(cle, cycle, cellule, details = {}) {
        if (cellule && !cellule.jalon) cellule.jalon = this.prochainJalon++;
        this.entrees.push({ cle, cycle, jalon: cellule ? cellule.jalon : null, espece: cellule?.espece ?? null, ...details });
    }

    naissance(cellule, cycle) {
        for (const cle of Journal.capacites(cellule.adn)) if (!this.connus.has(cle)) { this.connus.add(cle); this.noter(cle, cycle, cellule); }
    }

    /** Événements collectifs, à appeler juste après le recensement de l'arbre (effectifs à jour). */
    recensement(phylogenie, cellules, cycle) {
        this._lignee(phylogenie, cellules, cycle);
        this._branches(phylogenie, cycle);
        this._capacitesPerdues(cellules, cycle);
        this._effondrement(cellules.filter(c => c.vivante).length, cycle);
    }

    _lignee(phylogenie, cellules, cycle) {
        if (this.connus.has('lignee100')) return;
        const e = phylogenie.especes.find(x => x.n >= SEUIL_LIGNEE_JOURNAL);
        if (!e) return;
        this.connus.add('lignee100');
        this.noter('lignee100', cycle, cellules.find(c => c.vivante && c.espece === e.id), { espece: e.id });
    }

    /** Par combinaison d'organes (et non par espèce de l'arbre) : deux tailles d'un même type ne font qu'un événement. */
    _branches(phylogenie, cycle) {
        const types = new Map();
        for (const e of phylogenie.especes) {
            const t = types.get(e.sig) || { n: 0, principale: e };
            t.n += e.n;
            if (e.n > t.principale.n || (!t.n && e.pic > t.principale.pic)) t.principale = e;
            types.set(e.sig, t);
        }
        for (const [sig, t] of types) {
            const details = { espece: t.principale.id, sig };
            if (t.n >= SEUIL_BRANCHE_JOURNAL && !this.branches.has(sig)) {
                this.noter(this.eteintes.delete(sig) ? 'brancheRetour' : 'branche', cycle, null, details);
                this.branches.add(sig);
            } else if (t.n === 0 && this.branches.delete(sig)) {
                this.eteintes.add(sig);
                this.noter('extinction', cycle, null, details);
            }
        }
    }

    _capacitesPerdues(cellules, cycle) {
        const effectifs = {};
        for (const c of cellules) if (c.vivante) for (const cle of Journal.capacites(c.adn)) effectifs[cle] = (effectifs[cle] || 0) + 1;
        for (const [cle, n] of Object.entries(effectifs)) {
            if (n < SEUIL_CAPACITE_JOURNAL) continue;
            if (this.perdues.delete(cle)) this.noter('retour', cycle, null, { capacite: cle });
            this.etablies.add(cle);
        }
        for (const cle of this.etablies) {
            if (effectifs[cle]) continue;
            this.etablies.delete(cle);
            this.perdues.add(cle);
            this.noter('perte', cycle, null, { capacite: cle });
        }
    }

    _effondrement(population, cycle) {
        this.pic = Math.max(population, this.pic * 0.97);   // le pic s'estompe : seule une chute rapide compte
        if (population === 0) {
            if (this.pic > 0) this.noter('fin', cycle, null);
            this.pic = 0;
        } else if (!this.crise && this.pic >= SEUIL_EFFONDREMENT_JOURNAL && population < this.pic / 2) {
            this.crise = true;
            this.noter('effondrement', cycle, null, { avant: Math.round(this.pic), apres: population });
        } else if (this.crise && population > 0.8 * this.pic) this.crise = false;
    }

    exporter() {
        return { entrees: this.entrees, connus: [...this.connus], prochainJalon: this.prochainJalon, branches: [...this.branches],
            eteintes: [...this.eteintes], etablies: [...this.etablies], perdues: [...this.perdues], pic: this.pic, crise: this.crise };
    }

    /** Depuis un snapshot déjà validé (les champs de suivi sont absents des journaux de la première version). */
    charger(donnees) {
        this.vider();
        this.entrees = donnees.entrees.map(e => ({ ...e }));
        this.prochainJalon = donnees.prochainJalon;
        for (const nom of ['connus', 'branches', 'eteintes', 'etablies', 'perdues']) this[nom] = new Set(donnees[nom] || []);
        this.pic = donnees.pic || 0;
        this.crise = !!donnees.crise;
    }
}
