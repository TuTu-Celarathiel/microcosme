// ========================================
// ENREGISTREUR — RESTAURATION : rechargement d'un snapshot (format version 4), ATOMIQUE, et outils de validation.
// Extension de la classe Enregistreur (définie dans Enregistreur.js, à charger avant).
//
// restaurerSnapshot est le point d'entrée. Seul le format version 4 est accepté ; tout autre fichier est refusé avec un message explicite.
// Sauvegarde correspondante : EnregistreurSnapshot.js.
// ========================================

/**
 * Recharge un snapshot (voir creerSnapshot) dans l'environnement. Lève une exception si les données sont invalides.
 *
 * ATOMIQUE : le chargement se fait en deux temps.
 *   1. PRÉPARER : tout est lu, vérifié et reconstruit à part (cellules, grilles, listes d'affectations).
 *      Ni CONFIG, ni l'environnement, ni l'enregistreur ne sont touchés : si le fichier est invalide,
 *      l'exception part ici et le monde en cours reste exactement tel qu'il était.
 *   2. APPLIQUER : le résultat est installé par de simples affectations, sans aucune lecture du fichier
 *      (tout ce qui pouvait échouer l'a déjà fait à l'étape 1).
 * Toute nouvelle vérification va donc dans _preparer…, et _appliquer… ne doit rien faire qui puisse lever d'erreur.
 */
Enregistreur.prototype.restaurerSnapshot = function(donnees, environnement) {
    if (!this._estObjet(donnees)) this._erreur('le fichier ne contient pas un objet JSON');
    const version = donnees.metadata?.version;
    const attendue = Enregistreur.VERSION_SNAPSHOT;
    if (version === undefined) this._erreur(`numéro de version absent (seule la version ${attendue} est lue)`);
    if (version !== attendue) this._erreur(`version ${JSON.stringify(version)} non prise en charge (seule la version ${attendue} est lue)`);
    const prepare = this._preparerSnapshot(donnees, environnement);
    this._appliquerSnapshot(prepare, environnement);
};

// ----------------------------------------
// Petits outils de validation (lèvent une Error « Snapshot invalide : … »)
// ----------------------------------------
Enregistreur.prototype._erreur = function(message) { throw new Error('Snapshot invalide : ' + message); };
Enregistreur.prototype._estObjet = function(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); };
Enregistreur.prototype._genre = function(v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; };
Enregistreur.prototype._objet = function(v, nom) { if (!this._estObjet(v)) this._erreur(`${nom} est absent ou mal formé`); return v; };
Enregistreur.prototype._tableau = function(v, nom) { if (!Array.isArray(v)) this._erreur(`${nom} est absent ou n'est pas une liste`); return v; };

Enregistreur.prototype._nombre = function(v, nom) {
    if (typeof v !== 'number' || !Number.isFinite(v)) this._erreur(`${nom} doit être un nombre fini (reçu : ${JSON.stringify(v)})`);
    return v;
};

/** Chaque champ listé, S'IL est présent, doit être un nombre fini (un NaN ou un Infinity est enregistré « null » par JSON). */
Enregistreur.prototype._nombresSiPresents = function(objet, champs, nom) {
    for (const champ of champs) {
        if (objet[champ] !== undefined) this._nombre(objet[champ], `${nom}.${champ}`);
    }
};

/**
 * Valide le contenu d'une cellule au-delà de x, y et energie : sans cela un `adn.taille: null` ou un `structureMax: NaN` passerait
 * la validation et ne ferait planter la simulation que plus tard, dans la boucle. Les champs de santé et de structure sont
 * obligatoires (absents, ils donneraient des NaN) ; les autres champs absents sont tolérés.
 */
Enregistreur.prototype._validerCellule = function(c, nom) {
    const adn = c.adn;
    this._nombre(adn.taille, `${nom}.adn.taille`);
    if (adn.taille <= 0) this._erreur(`${nom}.adn.taille doit être positive (reçu : ${adn.taille})`);
    for (const [cle, v] of Object.entries(adn)) {
        if (cle === 'marqueur') {
            if (!Array.isArray(v)) this._erreur(`${nom}.adn.marqueur doit être une liste`);
            v.forEach((m, i) => this._nombre(m, `${nom}.adn.marqueur[${i}]`));
        } else if (typeof v === 'number') this._nombre(v, `${nom}.adn.${cle}`);
        else if (typeof v !== 'boolean') this._erreur(`${nom}.adn.${cle} doit être un nombre ou un booléen (reçu : ${JSON.stringify(v)})`);
    }
    for (const champ of ['seuilDivision', 'structure', 'structureMax', 'integrite']) this._nombre(c[champ], `${nom}.${champ}`);
    this._nombresSiPresents(c, ['age', 'tailleActuelle', 'dureeDigestion',
        'dureeAbsorption', 'energieEnDigestionProie', 'energieEnDigestionSediment', 'ageDerniereDivision',
        'framesSinceLastSearch', 'vitesseVerticaleCourante', 'capNage', 'signalRepere'], nom);
    if (c.tailleActuelle !== undefined && c.tailleActuelle <= 0) this._erreur(`${nom}.tailleActuelle doit être positive`);
    if (c.espece !== undefined && !(Number.isInteger(c.espece) && c.espece >= 0)) this._erreur(`${nom}.espece doit être un entier positif ou nul (reçu : ${JSON.stringify(c.espece)})`);
    if (c.stressLisse !== undefined) {
        this._objet(c.stressLisse, `${nom}.stressLisse`);
        this._nombresSiPresents(c.stressLisse, ['energie'], `${nom}.stressLisse`);
    }
};

Enregistreur.prototype._entier = function(v, nom, min, max) {
    if (!Number.isInteger(v) || v < min || v > max) this._erreur(`${nom} doit être un entier entre ${min} et ${max} (reçu : ${JSON.stringify(v)})`);
    return v;
};

/**
 * Compare les valeurs du fichier (source) à celles du modèle (cible : CONFIG ou l'environnement) et dresse la liste
 * des affectations [objet, clé, valeur] à faire, SANS rien modifier. Une valeur d'un autre type que celle du modèle
 * invalide le fichier. Sont ignorés : les clés que le modèle ne connaît pas (réglage supprimé depuis la sauvegarde),
 * les getters (valeurs calculées) et tout ce qui n'est pas une donnée simple (listes, fonctions, grilles, générateur...
 * restaurés ailleurs).
 */
Enregistreur.prototype._planifier = function(cible, source, chemin, plan) {
    for (const cle of Object.keys(source)) {
        const desc = Object.getOwnPropertyDescriptor(cible, cle);
        if (!desc || desc.get || desc.set) continue;
        const modele = desc.value, valeur = source[cle], nom = chemin + cle;
        if (modele !== null && typeof modele === 'object' && Object.getPrototypeOf(modele) === Object.prototype) {   // objet simple : on descend
            if (!this._estObjet(valeur)) this._erreur(`${nom} doit être un objet (reçu : ${this._genre(valeur)})`);
            this._planifier(modele, valeur, nom + '.', plan);
            continue;
        }
        const genre = this._genre(modele);
        if (genre !== 'number' && genre !== 'string' && genre !== 'boolean') continue;
        if (genre === 'number' && (valeur === 'Infinity' || valeur === '-Infinity')) {   // voir _configSerialisable
            plan.push([cible, cle, valeur === 'Infinity' ? Infinity : -Infinity]);
            continue;
        }
        if (this._genre(valeur) !== genre) this._erreur(`${nom} : type ${genre} attendu, ${this._genre(valeur)} reçu`);
        if (genre === 'number') this._nombre(valeur, nom);
        plan.push([cible, cle, valeur]);
    }
};

/** Étape 1 : lit, vérifie et reconstruit tout le snapshot (format version 4) à part. Ne modifie rien. */
Enregistreur.prototype._preparerSnapshot = function(donnees, env) {
    const d = JSON.parse(JSON.stringify(donnees));   // le monde ne doit pas partager d'objets avec le fichier lu
    const meta = this._objet(d.metadata, 'metadata');
    const graine = this._nombre(meta.graine, 'metadata.graine');
    const etatRng = this._nombre(meta.etatRng, 'metadata.etatRng');

    // --- Réglages : scénario (organes interdits, mode de mutation...) et constantes de la partie (CONFIG), puis champs du monde
    let config = meta.config;
    if (config !== undefined && config !== null) {
        this._objet(config, 'metadata.config');
    }
    const monde = this._objet(d.monde, 'monde');
    const affectations = [];
    if (config) this._planifier(CONFIG, config, 'metadata.config.', affectations);
    this._planifier(env, monde, 'monde.', affectations);
    // Snapshot écrit avant l'existence de env.evenements : ses compteurs repartent de zéro (au lieu de garder ceux du monde en cours)
    if (monde.evenements === undefined) affectations.push([env.evenements, 'fuites', 0]);

    // Les grilles ont la taille du monde en cours : un fichier d'un autre format de monde ne peut pas s'y installer
    for (const cle of ['mondeLargeur', 'mondeHauteur']) {
        if (monde[cle] !== undefined && monde[cle] !== env[cle]) {
            this._erreur(`monde.${cle} vaut ${monde[cle]}, la simulation en cours a ${env[cle]}`);
        }
    }
    if (monde.nombreSources !== undefined) {
        const maxSources = Math.max(CONFIG.SOURCES_HYDROTHERMALES.NOMBRE_MAX, config?.SOURCES_HYDROTHERMALES?.NOMBRE_MAX || 0);
        this._entier(monde.nombreSources, 'monde.nombreSources', 0, maxSources);
    }
    if (monde.intensiteSources !== undefined && monde.intensiteSources < 0) this._erreur('monde.intensiteSources ne peut pas être négatif');

    // Réglages du monde : des valeurs hors des plages des curseurs (ou un mode inconnu) ne feraient planter rien tout de suite,
    // mais fausseraient la simulation en silence (courant négatif, gravité inversée, mode de lumière « xyz »...).
    // Les bornes sont larges : elles écartent les valeurs absurdes, pas les réglages inhabituels.
    const borne = (cle, min, max) => {
        const v = monde[cle];
        if (v !== undefined && !(v >= min && v <= max)) this._erreur(`monde.${cle} doit être entre ${min} et ${max} (reçu : ${JSON.stringify(v)})`);
    };
    borne('courant', 0, 1);            // curseur 0 à 100 %
    borne('facteurGravite', 0, 5);     // curseur 0 à 200 %
    borne('lumierePic', 0, 10);        // curseur 0 à 200 % de ENVIRONNEMENT_FACTEUR_LUMIERE
    borne('facteurLumiere', 0, 10);
    borne('chanceSediment', 0, 10);
    borne('intensiteAzote', 0, 10);    // curseur 0 à 300 %
    borne('tempeteRestante', 0, 1e6);
    const choix = (cle, valides) => {
        if (monde[cle] !== undefined && !valides.includes(monde[cle])) this._erreur(`monde.${cle} doit valoir ${valides.map(v => `'${v}'`).join(' ou ')} (reçu : ${JSON.stringify(monde[cle])})`);
    };
    choix('modeLumiere', ['manuel', 'auto']);
    choix('modeSediment', ['manuel', 'auto']);

    // --- Ombres posées par le joueur (absentes des anciens fichiers)
    const ombresJoueur = this._tableau(monde.ombresJoueur ?? [], 'monde.ombresJoueur').map((o, i) => {
        this._objet(o, `monde.ombresJoueur[${i}]`);
        return { x: this._nombre(o.x, `monde.ombresJoueur[${i}].x`), rayon: this._nombre(o.rayon, `monde.ombresJoueur[${i}].rayon`) };
    });
    affectations.push([env, 'ombresJoueur', ombresJoueur], [env, 'ombreSouris', null]);

    // --- Sources hydrothermales et ombrage
    const sources = this._tableau(d.sources, 'sources');
    sources.forEach((s, i) => {
        this._objet(s, `sources[${i}]`);
        for (const champ of ['x', 'y', 'puissance']) this._nombre(s[champ], `sources[${i}].${champ}`);
    });
    const ombreFichier = this._tableau(d.ombre, 'ombre');
    if (ombreFichier.length !== env.ombreCumulee.length) {
        this._erreur(`ombre contient ${ombreFichier.length} valeurs, ${env.ombreCumulee.length} attendues`);
    }
    const ombre = Float32Array.from(ombreFichier, (v, i) => this._nombre(v, `ombre[${i}]`));

    // --- Azote
    const azoteFichier = this._tableau(d.azote, 'azote');
    if (azoteFichier.length !== env.azote.length) this._erreur(`azote contient ${azoteFichier.length} valeurs, ${env.azote.length} attendues`);
    const azote = Float32Array.from(azoteFichier, (v, i) => {
        this._nombre(v, `azote[${i}]`);
        if (v < 0) this._erreur(`azote[${i}] ne peut pas être négatif`);
        return v;
    });

    // --- Objets : ceux du monde, puis ceux qui n'y sont plus mais que des cibles désignent encore (horsMonde)
    const lister = (liste, nom, champs) => this._tableau(liste, nom).map((o, i) => {
        this._objet(o, `${nom}[${i}]`);
        for (const champ of champs) this._nombre(o[champ], `${nom}[${i}].${champ}`);
        return o;
    });
    const hors = this._objet(d.horsMonde, 'horsMonde');
    const champsCellule = ['x', 'y', 'energie'], champsSediment = ['x', 'y', 'valeur'], champsCadavre = ['x', 'y', 'biomasseRestante'];
    const nb = {
        cellules:  lister(d.cellules,  'cellules',  champsCellule).length,
        sediments: lister(d.sediments, 'sediments', champsSediment).length,
        cadavres:  lister(d.cadavres,  'cadavres',  champsCadavre).length
    };
    const champsCellules = d.cellules.concat(lister(hors.cellules, 'horsMonde.cellules', champsCellule));
    const sediments = d.sediments.concat(lister(hors.sediments, 'horsMonde.sediments', champsSediment));
    const cadavres  = d.cadavres.concat(lister(hors.cadavres,  'horsMonde.cadavres',  champsCadavre));
    sediments.forEach((o, i) => this._nombresSiPresents(o, ['rayon', 'vitesseX', 'vitesseY'], `sediments[${i}]`));
    cadavres.forEach((o, i) => this._nombresSiPresents(o, ['rayon', 'vitesseX', 'vitesseY', 'biomasseAccumulee', 'vitesseDecomposition', 'prochainEjection'], `cadavres[${i}]`));
    const tailles = { CELLULE: champsCellules.length, SEDIMENT: sediments.length, CHAROGNE: cadavres.length };
    const listeDe = { CELLULE: null, SEDIMENT: sediments, CHAROGNE: cadavres };   // CELLULE : renseignée plus bas

    // Cibles et engloutissements : un identifiant qui ne désigne aucun objet laisserait des références cassées
    champsCellules.forEach((c, i) => {
        const nom = `cellules[${i}]`;
        this._objet(c.adn, `${nom}.adn`);
        this._validerCellule(c, nom);
        if (c.cible != null) {
            this._objet(c.cible, `${nom}.cible`);
            const type = c.cible.type;
            if (typeof type !== 'string') this._erreur(`${nom}.cible.type doit être un texte`);
            if (Object.hasOwn(tailles, type)) this._entier(c.cible.id, `${nom}.cible.id`, 0, tailles[type] - 1);
            else {                                           // cible libre (source, lumière) : un simple point
                this._objet(c.cible.point, `${nom}.cible.point`);
                this._nombre(c.cible.point.x, `${nom}.cible.point.x`);
                this._nombre(c.cible.point.y, `${nom}.cible.point.y`);
            }
        }
        if (c.engloutissement != null) {
            this._objet(c.engloutissement, `${nom}.engloutissement`);
            this._entier(c.engloutissement.proie, `${nom}.engloutissement.proie`, 0, tailles.CELLULE - 1);
            this._nombre(c.engloutissement.restant, `${nom}.engloutissement.restant`);
        }
    });

    // --- Reconstruction des cellules (le générateur aléatoire de l'environnement leur est donné à l'étape 2)
    const cellules = champsCellules.map((champs) => {
        const c = Object.assign(Object.create(Cellule.prototype), champs, { rng: null });
        c.comportement = c._choisirComportement();
        return c;
    });
    listeDe.CELLULE = cellules;
    for (const c of cellules) {
        const cible = c.cible;
        c.cible = cible ? { type: cible.type, objet: Object.hasOwn(listeDe, cible.type) ? listeDe[cible.type][cible.id] : cible.point } : null;
        const e = c.engloutissement;
        c.engloutissement = e ? { proie: cellules[e.proie], restant: e.restant } : null;
    }

    // --- Grilles neuves (ordre des objets dans chaque case conservé : il influe sur les collisions, les égalités...)
    // Grille des cellules : dérivée des cellules, rangée à neuf (une grille éventuellement présente dans le fichier est ignorée)
    const grilles = this._objet(d.grilles, 'grilles');
    const grilleCellules = new SpatialGridCSR(env.gridCellules.width, env.gridCellules.height, env.gridCellules.cellSize);
    grilleCellules.reconstruire(cellules.slice(0, nb.cellules));
    const construireGrille = (modele, cases, objets, nom) => {
        const grille = new SpatialGridIncremental(modele.width, modele.height, modele.cellSize);
        this._tableau(cases, nom);
        if (cases.length !== grille.totalCells) this._erreur(`${nom} contient ${cases.length} cases, ${grille.totalCells} attendues`);
        cases.forEach((ids, index) => {
            this._tableau(ids, `${nom}[${index}]`);
            for (const id of ids) {
                this._entier(id, `${nom}[${index}]`, 0, objets.length - 1);
                grille.objectToSlot.set(objets[id], grille.grid[index].length);   // sinon chaque retrait retombe sur un indexOf lent
                grille.grid[index].push(objets[id]);
                grille.objectToIndex.set(objets[id], index);
                grille.stats.totalObjects++;
            }
        });
        return grille;
    };

    // --- Historique des statistiques (CSV et graphique)
    const historique = this._objet(d.historique, 'historique');
    const stats = this._tableau(historique.donnees, 'historique.donnees');
    stats.forEach((s, i) => this._objet(s, `historique.donnees[${i}]`));

    // --- Arbre phylogénique
    const especes = this._tableau(d.phylogenie, 'phylogenie');
    especes.forEach((e, i) => {
        this._objet(e, `phylogenie[${i}]`);
        const parentValide = e.parent === null || (Number.isInteger(e.parent) && e.parent >= 0 && e.parent < i);
        if (e.id !== i || !parentValide || typeof e.sig !== 'string' || !['debut', 'pic', 'n'].every(k => Number.isFinite(e[k]))
            || !(e.fin === null || Number.isFinite(e.fin))
            || !(e.taille === undefined || (Number.isFinite(e.taille) && e.taille > 0))) this._erreur(`phylogenie[${i}] est invalide`);
    });

    // --- Journal des premières fois (absent des anciens fichiers : repart vide)
    let journal = null;
    if (d.journal !== undefined) {
        journal = this._objet(d.journal, 'journal');
        this._entier(journal.prochainJalon, 'journal.prochainJalon', 1, Number.MAX_SAFE_INTEGER);
        for (const nom of ['connus', 'branches', 'eteintes', 'etablies', 'perdues']) {
            this._tableau(nom === 'connus' ? journal.connus : journal[nom] ?? [], `journal.${nom}`).forEach((cle, i) => {
                if (typeof cle !== 'string') this._erreur(`journal.${nom}[${i}] doit être un texte`);
            });
        }
        if (journal.pic !== undefined) this._nombre(journal.pic, 'journal.pic');
        this._tableau(journal.entrees, 'journal.entrees').forEach((e, i) => {
            this._objet(e, `journal.entrees[${i}]`);
            if (typeof e.cle !== 'string' || !Number.isFinite(e.cycle) || !(e.jalon === null || Number.isInteger(e.jalon))) {
                this._erreur(`journal.entrees[${i}] est invalide`);
            }
        });
    }

    return {
        journal, especes, affectations, graine, etatRng, sources, ombre, azote, nb,
        cellules, sediments, cadavres,
        grilles: {
            cellules:  grilleCellules,
            sediments: construireGrille(env.gridSediments, grilles.sediments, sediments, 'grilles.sediments'),
            cadavres:  construireGrille(env.gridCadavres,  grilles.cadavres,  cadavres,  'grilles.cadavres')
        },
        donnees: stats
    };
};

/** Étape 2 : installe ce que _preparerSnapshot a construit. Affectations seulement : rien ici ne doit pouvoir échouer. */
Enregistreur.prototype._appliquerSnapshot = function(p, env) {
    for (const [objet, cle, valeur] of p.affectations) objet[cle] = valeur;   // CONFIG puis champs du monde
    env.definirGraine(p.graine);
    env.rng.ecrireEtat(p.etatRng);
    env.sources = p.sources;
    env.ombreCumulee.set(p.ombre);
    env.ombreVersion++;                              // force le redessin du fond
    env.azote.set(p.azote);
    env.azoteVersion++;

    for (const c of p.cellules) c.rng = env.rng;
    env.cellules  = p.cellules.slice(0, p.nb.cellules);
    env.sediments = p.sediments.slice(0, p.nb.sediments);
    env.cadavres  = p.cadavres.slice(0, p.nb.cadavres);
    env.gridCellules  = p.grilles.cellules;
    env.gridSediments = p.grilles.sediments;
    env.gridCadavres  = p.grilles.cadavres;

    this.donnees = p.donnees;
    env.phylogenie.charger(p.especes);
    if (!p.especes.length) {   // sauvegardé sans l'arbre : il repart des cellules présentes (anciens numéros oubliés)
        for (const c of env.cellules) delete c.espece;
        env.phylogenie.recenser(env.cellules, env.cycle);
    }
    env.journal.vider();
    if (p.journal) env.journal.charger(p.journal);
    else env.journal.connaitre(env.cellules);
    // Sans l'arbre, les espèces ont été renumérotées : les anciens numéros désigneraient d'autres branches
    if (!p.especes.length) for (const e of env.journal.entrees) e.espece = null;
};
