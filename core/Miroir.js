// Miroir du monde pour le mode Web Worker : le worker détient la simulation, la page en garde une copie pour l'afficher.
//   extraireEtat(env, ids)    : côté worker, l'état visible sous forme d'objets clonables (postMessage)
//   appliquerEtat(env, etat, memoire) : côté page, met à jour EN PLACE un Environnement de même classe
// La copie ne sert qu'à l'affichage (pas de générateur aléatoire ni de cibles complètes) : un snapshot vient toujours du worker.

// Réglages modifiables depuis la page
const REGLAGES_MONDE = ['lumierePic', 'courant', 'cascadeActive', 'chanceSediment', 'facteurGravite', 'intensiteSources',
    'intensiteAzote', 'modeLumiere', 'modeSediment', 'options', 'ombreSouris', 'ombresJoueur'];

/** ids : { table: WeakMap(cellule -> numéro), suivant } conservé par le worker pour reconnaître une cellule d'une image à l'autre. */
function extraireEtat(env, ids) {
    const envoyes = ids.envoyes || (ids.envoyes = new WeakSet());   // le génome ne change jamais : envoyé une seule fois
    const numero = (c) => {
        let n = ids.table.get(c);
        if (n === undefined) { n = ids.suivant++; ids.table.set(c, n); }
        return n;
    };
    const { cellules, cadavres, sediments, rng, sources, gridCellules, gridSediments, gridCadavres, ombreCumulee, ombreVersion,
        azote, azoteVersion, _recepteursSource, phylogenie, journal, ombreSouris, predateurs, nbPredateurs, ...monde } = env;
    return {
        monde, sources, sediments, cadavres, ombreCumulee, ombreVersion, azote, azoteVersion,
        especes: phylogenie.especes,
        journal: journal.exporter(),
        cellules: cellules.map(c => {
            const { rng, comportement, cible, engloutissement, adn, ...champs } = c;
            if (!envoyes.has(c)) { champs.adn = adn; envoyes.add(c); }
            return {
                id: numero(c), champs,
                cible: cible && cible.objet ? { type: cible.type, objet: { x: cible.objet.x, y: cible.objet.y } } : null,
                engloutissement: engloutissement ? { proie: numero(engloutissement.proie), restant: engloutissement.restant } : null,
            };
        }),
    };
}

/** memoire : Map(numéro -> cellule miroir). Les cellules gardent leur identité (cellule suivie), les disparues deviennent mortes. */
function appliquerEtat(env, etat, memoire) {
    Object.assign(env, etat.monde);
    env.sources = etat.sources;
    env.sediments = etat.sediments;
    env.cadavres = etat.cadavres;

    const presentes = new Map();
    env.cellules = etat.cellules.map(({ id, champs, cible }) => {
        let c = memoire.get(id);
        const nouvelle = !c;
        if (nouvelle) { c = Object.create(Cellule.prototype); c.rng = env.rng; }
        Object.assign(c, champs);
        c.cible = cible;
        if (nouvelle) c.comportement = c._choisirComportement();
        presentes.set(id, c);
        return c;
    });
    for (const [id, c] of memoire) if (!presentes.has(id)) c.vivante = false;
    for (const { id, engloutissement } of etat.cellules) {
        const proie = engloutissement && presentes.get(engloutissement.proie);
        presentes.get(id).engloutissement = proie ? { proie, restant: engloutissement.restant } : null;
    }
    memoire.clear();
    for (const [id, c] of presentes) memoire.set(id, c);

    env.gridCellules.reconstruire(env.cellules);
    for (const [grille, objets, taille] of [['gridSediments', env.sediments, CONFIG.GRILLE.CASE_SEDIMENTS], ['gridCadavres', env.cadavres, CONFIG.GRILLE.CASE_CADAVRES]]) {
        env[grille] = new SpatialGridIncremental(env.mondeLargeur, env.mondeHauteur, taille);
        for (const o of objets) env[grille].update(o, o.x, o.y);
    }

    env.ombreCumulee.set(etat.ombreCumulee);
    env.azote.set(etat.azote);
    // Les compteurs de version ne doivent qu'avancer : le cache du fond s'en sert pour savoir quand redessiner
    if (env._ombreRecue !== etat.ombreVersion) { env._ombreRecue = etat.ombreVersion; env.ombreVersion++; }
    if (env._azoteRecu !== etat.azoteVersion) { env._azoteRecu = etat.azoteVersion; env.azoteVersion++; }

    // Les espèces gardent aussi leur identité (branche sélectionnée dans l'arbre)
    const especes = env.phylogenie.especes;
    especes.length = Math.min(especes.length, etat.especes.length);
    etat.especes.forEach((e, i) => { if (especes[i]) Object.assign(especes[i], e); else especes[i] = e; });
    env.journal.charger(etat.journal);
}
