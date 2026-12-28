// ========================================
// MANIFEST — LA liste des fichiers du projet et leur ordre de chargement.
//
// Lue par : index.html, batch.html (dans le navigateur) et tests/*.js (sous Node).
// Ajouter, renommer ou déplacer un fichier = modifier uniquement CE fichier.
//
// L'ordre compte (scripts classiques, pas de modules) : une classe doit être définie avant les fichiers qui
// l'étendent (Cellule.js avant CellulePhysique.js…), et config.js avant tout ce qui lit CONFIG au chargement.
//
// Dossiers :
//   config/       réglages (config.js) et générateur aléatoire à graine (Prng.js)
//   spatial/      grilles spatiales (voisinage rapide)
//   biology/      la classe Cellule, répartie sur plusieurs fichiers (organes, physique, capteurs, nutrition, mutation…)
//   analytics/    calcul des statistiques d'un monde
//   core/         l'Environnement : le monde (lumière, courant, sources hydrothermales, sédiments, cadavres)
//   scenarios/    scénarios de départ (« Nouveau monde »)
//   persistence/  historique, CSV, snapshots
//   rendering/    dessin sur canvas
//   ui/           page : caméra, curseurs, panneaux, boucle d'animation, main
// ========================================
const MANIFEST = {
    // Le noyau : tout ce qu'il faut pour faire tourner un monde, sans page (batch.html, Worker, Node)
    simulation: [
        'config/Prng', 'spatial/SpatialGridIncremental', 'spatial/SpatialGridCSR', 'config/config',
        'biology/CelluleOrganes', 'analytics/Statistiques', 'analytics/Phylogenie',
        'biology/Cellule', 'biology/CellulePhysique', 'biology/CelluleComportement', 'biology/CelluleCapteurs', 'biology/CelluleNutrition', 'biology/CelluleMutation',
        'core/Journal', 'core/Environnement', 'core/EnvironnementLumiere', 'core/EnvironnementCourant', 'core/EnvironnementSources', 'core/EnvironnementRessources', 'core/EnvironnementAzote', 'core/EnvironnementOutils', 'core/Miroir',
    ],
    lancement:  ['scenarios/Lancement'],                  // scénarios de départ (« Nouveau monde »)
    sauvegarde: ['persistence/Enregistreur',                // la classe + l'historique des statistiques (à charger EN PREMIER : les suivants l'étendent)
                 'persistence/EnregistreurCSV',             // export CSV
                 'persistence/EnregistreurSnapshot',        // sauvegarde de l'état du monde (snapshot, format version 4)
                 'persistence/EnregistreurRestauration'],   // rechargement atomique d'un snapshot + outils de validation
    rendu:      ['rendering/RenduCellule', 'rendering/RenduEnvironnement'],
    interface:  ['ui/InterfaceSimulation', 'ui/InterfaceCamera', 'ui/InterfaceControles', 'ui/InterfaceCellule',
                 'ui/InterfaceEnregistreur', 'ui/InterfaceStatistiques', 'ui/InterfaceLancement', 'ui/InterfacePhylogenie', 'ui/InterfaceOutils', 'ui/InterfaceJournal', 'ui/PontWorker'],
    principal:  ['ui/main'],

    /** Chemins (sans .js, relatifs à la racine du projet) des groupes demandés, dans l'ordre de chargement. */
    fichiers(...groupes) {
        return groupes.flatMap(g => {
            if (!Array.isArray(MANIFEST[g])) throw new Error('Groupe inconnu dans MANIFEST : ' + g);
            return MANIFEST[g];
        });
    },

    /** Navigateur : insère les <script> des groupes demandés, dans l'ordre, avant la suite de la page. */
    charger(...groupes) {
        for (const f of MANIFEST.fichiers(...groupes)) document.write('<script src="' + f + '.js"><\/script>');
    },
};
if (typeof module !== 'undefined' && module.exports) module.exports = MANIFEST;
