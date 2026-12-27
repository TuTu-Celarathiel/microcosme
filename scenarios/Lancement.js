// ========================================
// LANCEMENT — scénarios de départ d'un monde
//
// Logique pure, sans aucun accès à la page : testable sous Node. L'écran lui-même est dans InterfaceLancement.js.
//
// Un scénario est un petit objet (facile à exporter, partager, rejouer, ou utiliser dans batch.html) :
//   {
//     id, nom, description,
//     graine: null | entier,             // null = graine aléatoire (elle est affichée, donc rejouable)
//     depart: 'algue' | 'filtreur' | 'mixotrophe' | 'chimio',
//     chimioParSource: entier,           // cellules chimiosynthétiques au pied de chaque source au départ
//     interdits: ['phagocytose', ...],     // organes qui NE PEUVENT PAS apparaître par mutation
//     sources: { nombre, intensite },    // intensité en % (100 = normal)
//     lumiere: 0..200                    // luminosité de pic en % (100 = normal)
//   }
//
// Interdire un organe met sa chance d'apparition à 0 : les cellules de départ gardent les leurs, mais aucune
// mutation n'en ajoute à leurs descendantes.
//
// appliquer() repart TOUJOURS des réglages d'origine de config.js (mémorisés au chargement) avant d'appliquer
// le scénario : enchaîner plusieurs lancements ne laisse aucune trace du précédent.
// ========================================
const LANCEMENT = (() => {

    // Copie profonde des valeurs simples d'un objet de réglages (les getters et les fonctions sont ignorés)
    const estObjetSimple = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
    function copierReglages(o) {
        const r = {};
        for (const cle of Object.keys(o)) {
            const d = Object.getOwnPropertyDescriptor(o, cle);
            if (d.get || d.set || typeof d.value === 'function') continue;
            r[cle] = estObjetSimple(d.value) ? copierReglages(d.value) : d.value;
        }
        return r;
    }
    function rechargerReglages(cible, source) {
        for (const cle of Object.keys(source)) {
            if (estObjetSimple(source[cle]) && estObjetSimple(cible[cle])) rechargerReglages(cible[cle], source[cle]);
            else cible[cle] = source[cle];
        }
    }

    // Réglages d'origine de config.js : TOUT CONFIG est mémorisé une seule fois au chargement, pour que « Nouveau monde »
    // efface aussi les réglages venus d'un snapshot chargé entre-temps (le snapshot réécrit CONFIG avec les valeurs du fichier).
    const CONFIG_ORIGINE = copierReglages(CONFIG);
    const DEFAUTS = {
        capacites: Object.assign({}, CONFIG.CAPACITES_DEPART),
        mutations: Object.assign({}, CONFIG.MUTATIONS_UNLOCK),
    };

    // Organes dont l'apparition par mutation peut être autorisée ou interdite (cle = clé de CONFIG.MUTATIONS_UNLOCK)
    // (nommé ORGANES_AUTORISABLES et non ORGANES : ce nom est celui du registre global des organes, CelluleOrganes.js)
    const ORGANES_AUTORISABLES = [
        { cle: 'photosynthetise',  libelle: 'Photosynthèse' },
        { cle: 'chimiosynthese',   libelle: 'Chimiosynthèse' },
        { cle: 'absorption',       libelle: 'Absorption (filtreurs)' },
        { cle: 'movement',         libelle: 'Mobilité (flagelle)' },
        { cle: 'visionPorteeMax',  libelle: 'Vision' },
        { cle: 'olfaction',        libelle: 'Odorat' },
        { cle: 'vacuoles',         libelle: 'Vacuoles (flottaison)' },
        { cle: 'armure',           libelle: 'Armure' },
        { cle: 'phagocytose',      libelle: 'Phagocytose (prédation)' },
    ];

    const DEPARTS = {
        algue:      { libelle: 'Algue (photosynthèse)',
                      capacites: { peutPhotosynthetiser: true,  peutAbsorber: false } },
        filtreur:   { libelle: 'Filtreur (absorbe les sédiments)',
                      capacites: { peutPhotosynthetiser: false, peutAbsorber: true },
                      pluie: 30 },   // % de pluie de sédiments : sans elle, un monde de filtreurs n'a rien à manger
        mixotrophe: { libelle: 'Mixotrophe (photosynthèse + absorption)',
                      capacites: { peutPhotosynthetiser: true,  peutAbsorber: true } },
        chimio:     { libelle: 'Chimiosynthétique (au fond, autour des sources)',
                      capacites: {}, exclusif: true },
    };

    const SCENARIOS = [
        { id: 'surface', nom: 'Surface paisible',
          description: "Des algues près de la lumière, toutes les mutations autorisées : le monde par défaut.",
          graine: null, depart: 'algue', chimioParSource: 0, interdits: [],
          sources: { nombre: 3, intensite: 100 }, lumiere: 100 },
        { id: 'abysse', nom: 'Abysse sans lumière',
          description: "Aucune lumière : on démarre au fond, avec des cellules chimiosynthétiques autour des sources hydrothermales.",
          graine: null, depart: 'chimio', chimioParSource: 10, interdits: [],
          sources: { nombre: 3, intensite: 150 }, lumiere: 0 },
        { id: 'filtreurs', nom: 'Filtreurs seuls',
          description: "On démarre avec des filtreurs. Ni photosynthèse ni chimiosynthèse ne peuvent apparaître : tout dépend des sédiments.",
          graine: null, depart: 'filtreur', chimioParSource: 0, interdits: ['photosynthetise', 'chimiosynthese'],
          sources: { nombre: 3, intensite: 100 }, lumiere: 100 },
        { id: 'sans_predateurs', nom: 'Sans prédateurs',
          description: "Comme la surface paisible, mais la prédation ne peut pas apparaître : un monde pacifique.",
          graine: null, depart: 'algue', chimioParSource: 0, interdits: ['phagocytose'],
          sources: { nombre: 3, intensite: 100 }, lumiere: 100 },
    ];

    const copie = (o) => JSON.parse(JSON.stringify(o));

    /** Remet CONFIG entièrement dans l'état d'origine (scénarios ET réglages d'un snapshot chargé). */
    function restaurer() {
        rechargerReglages(CONFIG, CONFIG_ORIGINE);
    }

    /**
     * Vérifie un scénario. Retourne la liste des erreurs bloquantes (vide = lançable).
     */
    function valider(sc) {
        const erreurs = [];
        const max = CONFIG.SOURCES_HYDROTHERMALES.NOMBRE_MAX;
        if (sc.graine !== null && sc.graine !== undefined) {
            if (!Number.isInteger(sc.graine) || sc.graine < 0 || sc.graine > 4294967295)
                erreurs.push("La graine doit être un entier entre 0 et 4 294 967 295 (ou vide pour une graine aléatoire).");
        }
        if (!DEPARTS[sc.depart]) erreurs.push("Type de cellule de départ inconnu.");
        if (!sc.sources || typeof sc.sources !== 'object') erreurs.push("Les réglages des sources hydrothermales sont manquants.");
        const n = sc.sources ? sc.sources.nombre : 0;
        if (!Number.isInteger(n) || n < 0 || n > max) erreurs.push(`Le nombre de sources doit être un entier entre 0 et ${max}.`);
        if (DEPARTS[sc.depart] && DEPARTS[sc.depart].exclusif) {
            if (n < 1) erreurs.push("Un départ au fond a besoin d'au moins une source hydrothermale.");
            if (!Number.isInteger(sc.chimioParSource) || sc.chimioParSource < 1) erreurs.push("Il faut au moins une cellule de départ par source.");
        }
        const lum = sc.lumiere;
        if (typeof lum !== 'number' || !Number.isFinite(lum) || lum < 0 || lum > 200) erreurs.push("La lumière doit être un nombre entre 0 et 200 (%).");
        const intensite = sc.sources ? sc.sources.intensite : undefined;
        if (typeof intensite !== 'number' || !Number.isFinite(intensite) || intensite < 0 || intensite > 1000) erreurs.push("L'intensité des sources doit être un nombre entre 0 et 1000 (%).");
        for (const cle of (sc.interdits || [])) {
            if (!ORGANES_AUTORISABLES.some(o => o.cle === cle)) erreurs.push(`Organe inconnu : ${cle}.`);
        }
        return erreurs;
    }

    /**
     * Applique un scénario à CONFIG (après l'avoir remis à l'état d'origine) et retourne les réglages du monde
     * à poser sur l'environnement : { graine, nombreSources, intensiteSources (fraction), lumierePct }.
     * Ne crée aucun monde : l'appelant doit ensuite appeler env.reinitialiser(graine).
     */
    function appliquer(sc) {
        const erreurs = valider(sc);
        if (erreurs.length) throw new Error(erreurs.join(' '));
        restaurer();
        const depart = DEPARTS[sc.depart];
        Object.assign(CONFIG.CAPACITES_DEPART, depart.capacites);
        for (const cle of (sc.interdits || [])) CONFIG.MUTATIONS_UNLOCK[cle] = 0;
        const S = CONFIG.SOURCES_HYDROTHERMALES;
        S.CHIMIO_DEPART_EXCLUSIF = !!depart.exclusif;
        S.CHIMIO_DEPART_PAR_SOURCE = depart.exclusif ? sc.chimioParSource : (sc.chimioParSource || 0);
        return {
            graine: (sc.graine === null || sc.graine === undefined) ? null : sc.graine,
            nombreSources: sc.sources.nombre,
            intensiteSources: sc.sources.intensite / 100,
            lumierePct: sc.lumiere,
            pluiePct: depart.pluie || 0,
        };
    }

    return { ORGANES: ORGANES_AUTORISABLES, DEPARTS, SCENARIOS, DEFAUTS, valider, appliquer, restaurer, copie,
             scenarioParDefaut: () => copie(SCENARIOS[0]) };
})();
