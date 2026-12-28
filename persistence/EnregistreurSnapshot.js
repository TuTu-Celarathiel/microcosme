// ========================================
// ENREGISTREUR — SAUVEGARDE : état complet du monde sous forme d'objet JSON-compatible (snapshot, format version 4).
// Extension de la classe Enregistreur (définie dans Enregistreur.js, à charger avant).
//
// Le rechargement est dans EnregistreurRestauration.js : les deux fichiers doivent rester d'accord sur la forme du snapshot
// (metadata, monde, sources, ombre, cellules, sediments, cadavres, horsMonde, grilles, historique, azote, phylogenie).
// ========================================

/**
 * État COMPLET du monde : une partie rechargée continue exactement comme l'originale.
 * Tout champ ajouté plus tard à une cellule ou à l'environnement est sauvegardé automatiquement,
 * sauf s'il référence un autre objet de la simulation (à traiter comme cible / engloutissement).
 */
Enregistreur.prototype.creerSnapshot = function(environnement) {
    return JSON.parse(this.snapshotEnTexte(environnement));   // copie : le snapshot ne doit plus bouger quand la simulation continue
};

/** Le snapshot sérialisé en JSON, en une seule passe (c'est ce qu'on écrit dans le fichier). */
Enregistreur.prototype.snapshotEnTexte = function(environnement, { avecArbre = true } = {}) {
    const snapshot = this._construireSnapshot(environnement);
    if (!avecArbre) {
        snapshot.phylogenie = [];
        for (const c of snapshot.cellules) delete c.espece;   // `c` est la copie encodée, pas la cellule vivante
    }
    return JSON.stringify(snapshot);
};

/** Plus court nombre décimal qui redonne exactement ce flottant 32 bits (0.9 au lieu de 0.8999999761581421). */
const _decimalCourtFloat32 = (v) => {
    for (let p = 1; p <= 9; p++) { const x = +v.toPrecision(p); if (Math.fround(x) === v) return x; }
    return v;
};

/** Construit le snapshot : l'objet partage encore des références avec le monde vivant, à sérialiser tout de suite. */
Enregistreur.prototype._construireSnapshot = function(environnement) {
    const env = environnement;

    // Une cible peut désigner un objet déjà retiré du monde (sédiment absorbé, proie morte...) :
    // il est sauvegardé à part, dans horsMonde. Identifiant = rang dans [présents..., hors monde...].
    const registre = (presents) => {
        const ids = new Map(presents.map((o, i) => [o, i]));
        const hors = [];
        const id = (o) => {
            if (!ids.has(o)) { ids.set(o, ids.size); hors.push(o); }
            return ids.get(o);
        };
        return { ids, hors, id };
    };
    const cellules  = registre(env.cellules);
    const sediments = registre(env.sediments);
    const cadavres  = registre(env.cadavres);
    const registreDe = { CELLULE: cellules, SEDIMENT: sediments, CHAROGNE: cadavres };

    const champsCellule = (c) => {
        const { rng, comportement, cible, engloutissement, ...champs } = c;
        return champs;
    };
    const encoderCellule = (c) => {
        const champs = champsCellule(c);
        if (c.cible) {
            const reg = registreDe[c.cible.type];
            champs.cible = reg ? { type: c.cible.type, id: reg.id(c.cible.objet) }
                               : { type: c.cible.type, point: c.cible.objet };
        }
        if (c.engloutissement) {
            champs.engloutissement = { proie: cellules.id(c.engloutissement.proie), restant: c.engloutissement.restant };
        }
        return champs;
    };
    const cellulesPresentes = env.cellules.map(encoderCellule);

    // Ordre des objets dans chaque case : il influe sur les collisions, les choix à égalité, etc.
    const encoderGrille = (grille, reg) => grille.grid.map(cas => cas.filter(o => reg.ids.has(o)).map(o => reg.ids.get(o)));

    const { cellules: _c, cadavres: _d, sediments: _s, rng, sources, gridCellules, gridSediments, gridCadavres,
            ombreCumulee, ombreVersion, azote, azoteVersion, _recepteursSource, phylogenie, journal, ombreSouris,
            predateurs: _p, nbPredateurs: _n,   // transitoires, reconstruits à chaque frame (mettreAJourCellules) : inutiles à sauvegarder
            ...monde } = env;

    const snapshot = {
        metadata: {
            version: Enregistreur.VERSION_SNAPSHOT,
            frame: env.cycle,
            graine: env.graine,                 // graine d'origine du monde
            nombreSources: env.nombreSources,   // sources hydrothermales : nombre et intensité réglés
            intensiteSources: env.intensiteSources,
            etatRng: env.rng.lireEtat(),        // où en est le générateur (pour reprendre la suite)
            date: new Date().toISOString(),
            config: this._configSerialisable()  // réglages du scénario compris (restaurés au chargement)
        },
        monde,
        sources: env.sources,
        ombre: Array.from(env.ombreCumulee, _decimalCourtFloat32),
        azote: Array.from(env.azote, _decimalCourtFloat32),   // concentration par case (même grille que l'ombre)
        cellules: cellulesPresentes,
        sediments: env.sediments,
        cadavres: env.cadavres,
        horsMonde: {
            cellules: cellules.hors.map(champsCellule),   // lues seulement, jamais remises à jour
            sediments: sediments.hors,
            cadavres: cadavres.hors
        },
        grilles: {
            // (la grille des cellules n'est pas sauvegardée : elle est reconstruite à chaque frame à partir des cellules)
            sediments: encoderGrille(env.gridSediments, sediments),
            cadavres: encoderGrille(env.gridCadavres, cadavres)
        },
        historique: { donnees: this.donnees },
        phylogenie: phylogenie.especes,
        journal: journal.exporter()
    };

    return snapshot;
};

/**
 * Copie de CONFIG exportable en JSON. JSON écrit `null` pour Infinity/NaN, ce qui rendait le fichier illisible au
 * rechargement (ex. PHOTO_LUMIERE_SATURATION = Infinity) : les nombres non finis sont donc écrits en texte
 * ("Infinity", "-Infinity", "NaN"). _planifier relit les deux premiers ; un "NaN" fait refuser le fichier.
 */
Enregistreur.prototype._configSerialisable = function() {
    const copie = (o) => {
        const r = {};
        for (const cle of Object.keys(o)) {
            if (Object.getOwnPropertyDescriptor(o, cle).get) continue;   // valeur dérivée (ex. SEUIL_KIN_EFFECTIF) : jamais sauvegardée
            const v = o[cle];
            if (typeof v === 'number' && !Number.isFinite(v)) r[cle] = String(v);
            else if (v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) r[cle] = copie(v);
            else r[cle] = v;
        }
        return r;
    };
    return copie(CONFIG);
};
