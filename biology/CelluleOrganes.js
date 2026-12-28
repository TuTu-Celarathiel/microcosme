// ========================================
// CELLULE ORGANES — registre déclaratif
// Chaque organe décrit UNE FOIS tous ses effets de simulation (métabolisme,
// coût de division, physique, mutation). Le reste du noyau (Cellule,
// CellulePhysique, CelluleMutation, CelluleComportement) boucle sur ce
// registre au lieu d'avoir un `if (this.adn.xxx)` dédié à chaque organe
// dans chaque fichier.
//
// Ce fichier ne contient AUCUN code de dessin : l'apparence d'un organe se
// déclare dans RenduCellule.js (RenduCellule.dessinOrganes, même clé que ci-dessous).
//
// Champ optionnel d'une entrée : bonusUnlock(env, x, y) → multiplicateur (≥ 0) de la chance d'APPARITION de l'organe pour une
// mère qui se divise en (x, y) ; absent = 1. (Ex. : la chimiosynthèse apparaît plus volontiers près d'une source.)
//
// Pour ajouter un nouvel organe : ajouter une entrée ici (+ ses constantes dans
// CONFIG), et, si l'on veut le voir, une fonction de dessin du même nom dans
// RenduCellule.dessinOrganes.
// ========================================

// ----------------------------------------
// COÛT / GAIN / PERTE EN FONCTION DE LA VALEUR (voir CONFIG.ORGANES_EVOLUTION)
// ----------------------------------------

/** Coût d'entretien relatif d'un organe : ratio^EXPOSANT (ratio = valeur / valeur par défaut). 1 = linéaire. */
function coutSelonValeur(ratio) {
    return Math.pow(Math.max(0, ratio), CONFIG.ORGANES_EVOLUTION.EXPOSANT_COUT_ENTRETIEN);
}

/** Facteur appliqué au coût de CONSTRUCTION (COUT_ORGANE_*) : proportionnel à la valeur de l'organe, avec un plancher. */
function facteurConstructionOrgane(adn, organe) {
    const E = CONFIG.ORGANES_EVOLUTION;
    return Math.max(E.COUT_CONSTRUCTION_RATIO_MIN, adn[organe.cleValeur] / organe.valeurDefaut);
}

/** Valeur d'un organe qui apparaît par mutation (faible : la sélection le renforce ou l'élimine). */
function valeurApparitionOrgane(organe) {
    return organe.valeurDefaut * (organe.ratioApparition ?? CONFIG.ORGANES_EVOLUTION.RATIO_VALEUR_APPARITION);
}

/** Probabilité de PERTE d'un organe présent, par division (hors facteur de stress). */
function chancePerteOrgane(organe, nom) {
    const E = CONFIG.ORGANES_EVOLUTION;
    const fixe = E.PERTE_PAR_ORGANE[nom];
    return fixe !== undefined ? fixe : organe.chanceUnlock * E.RATIO_PERTE_GAIN;
}

const ORGANES = {

    photosynthetise: {
        cleBool: 'peutPhotosynthetiser',
        cleValeur: 'photosynthetise',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_photosynthese; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.photosynthetise; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_PHOTOSYNTHESE; },

        // Coût de maintenance : (valeur / valeur par défaut)^EXPOSANT_COUT_ENTRETIEN (voir CONFIG.ORGANES_EVOLUTION)
        metabolisme: (adn) => CONFIG.METABOLISME_ALGUE * coutSelonValeur(adn.photosynthetise / CONFIG.VALEURS_UNLOCK.default_photosynthese),
    },

    // Chimiosynthèse : énergie tirée des sources hydrothermales du fond (voir Environnement.mettreAJourSources),
    // totalement indépendante de la lumière. Seul le coût de maintenance est ici : le gain est distribué par la source.
    chimiosynthese: {
        cleBool: 'peutChimiosynthetiser',
        cleValeur: 'chimiosynthese',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_chimiosynthese; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.chimiosynthese; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_CHIMIOSYNTHESE; },

        // Bonus de lieu : BONUS_APPARITION_CHIMIO sur l'orifice d'une source, décroissant linéairement avec la proximité du
        // panache (Environnement.proximiteSource : 1 sur l'orifice, 0 hors du panache), 1 loin de toute source.
        bonusUnlock: (env, x, y) => 1 + (CONFIG.SOURCES_HYDROTHERMALES.BONUS_APPARITION_CHIMIO - 1) * (env && env.proximiteSource ? env.proximiteSource(x, y) : 0),

        metabolisme: (adn) => CONFIG.METABOLISME_CHIMIOSYNTHESE * coutSelonValeur(adn.chimiosynthese / CONFIG.VALEURS_UNLOCK.default_chimiosynthese),
    },

    absorption: {
        cleBool: 'peutAbsorber',
        cleValeur: 'absorption',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_absorption; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.absorption; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_ABSORPTION; },

        metabolisme: (adn) => CONFIG.METABOLISME_FILTREUR * coutSelonValeur(adn.absorption / CONFIG.VALEURS_UNLOCK.default_absorption) * CONFIG.ABSORPTION_COUT_BASE_RATIO,
    },

    vacuoles: {
        cleBool: 'peutVacuoles',
        cleValeur: 'vacuoles',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_vacuoles; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.vacuoles; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_VACUOLES; },

        metabolisme: (adn) => {
            const ratio = adn.vacuoles / CONFIG.VALEURS_UNLOCK.default_vacuoles;
            return CONFIG.METABOLISME_VACUOLES * coutSelonValeur(ratio);
        },
    },

    armure: {
        cleBool: 'aArmure',
        cleValeur: 'armure',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_armure; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.armure; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_ARMURE; },

        metabolisme: (adn) => {
            const ratio = adn.armure / CONFIG.VALEURS_UNLOCK.default_armure;
            return CONFIG.METABOLISME_ARMURE * coutSelonValeur(ratio);
        },

        // Effets physiques propres à l'armure
        facteurPoids:         (adn) => 1 + adn.armure * CONFIG.MALUS_ARMURE_FLOTTAISON,
        malusVitesse:         (adn) => Math.max(0.1, 1 - adn.armure * CONFIG.MALUS_ARMURE_VITESSE),
        // CHOIX DE CONCEPTION : l'armure ne « bloque » pas la fuite. Elle fait paraître la cible plus grosse (plus difficile
        // à avaler) et la ralentit (malusVitesse, ci-dessus) ; elle ne doit pas être comptée une seconde fois dans la fuite.
        bonusTailleApparente: (adn) => adn.armure * CONFIG.ARMURE_BONUS_TAILLE,
    },

    vitesseMax: {
        cleBool: 'peutBouger',
        cleValeur: 'vitesseMax',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_vitesseMax; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.movement; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_VITESSE; },
        ratioApparition: 0.4,   // naît au stade « cils »

        metabolisme: (adn) => coutFlagelle(adn) * CONFIG.PART_ENTRETIEN_FLAGELLE,
    },

    visionPorteeMax: {
        cleBool: 'peutVoir',
        cleValeur: 'visionPorteeMax',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_visionPorteeMax; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.visionPorteeMax; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_VISION; },
        ratioApparition: 0.4,   // naît au stade « tache sensible »

        metabolisme: (adn) => CONFIG.MULT_COUT_VISION
            * Math.pow(adn.visionPorteeMax / CONFIG.VALEURS_UNLOCK.default_visionPorteeMax, CONFIG.VUE.EXPOSANT_COUT),
    },

    odorat: {
        cleBool: 'peutSentir',
        cleValeur: 'odorat',
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_odorat; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.olfaction; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_OLFACTION; },

        metabolisme: (adn) => {
            const ratio = adn.odorat / CONFIG.VALEURS_UNLOCK.default_odorat;
            return CONFIG.MULT_COUT_OLFACTION * coutSelonValeur(ratio);
        },

        // Chimioréception : détecte les charognes (rechercherCharogne, CelluleComportement.js),
        // totalement indépendante de la lumière — utile aux prédateurs comme aux
        // filtreurs quand la vue devient inutile (obscurité totale, fond marin).
    },

    // Phagocytose : charognard → gobeur → chasseur selon la valeur (voir CONFIG.PHAGOCYTOSE)
    phagocytose: {
        cleBool: 'peutPhagocyter',
        cleValeur: 'phagocytose',
        ratioApparition: 0.4,    // naît au stade charognard, à une ou deux mutations du stade gobeur
        get valeurDefaut()  { return CONFIG.VALEURS_UNLOCK.default_phagocytose; },
        get chanceUnlock()  { return CONFIG.MUTATIONS_UNLOCK.phagocytose; },
        get coutDivision()  { return CONFIG.COUT_ORGANE_PHAGOCYTOSE; },

        metabolisme: (adn) => CONFIG.METABOLISME_PHAGOCYTOSE * Math.pow(Math.max(0, adn.phagocytose), CONFIG.PHAGOCYTOSE.EXPOSANT_COUT),
    },
};

// ----------------------------------------
// PHAGOCYTOSE — LA seule définition des stades et de ce qu'ils permettent
// ----------------------------------------
const NOMS_STADES = ['', 'charognard', 'gobeur', 'chasseur'];
const NOMS_VUE = ['', 'tache sensible', 'œil en coupe', 'œil véritable'];

/** 0 aveugle, 1 tache sensible, 2 œil en coupe, 3 œil véritable. */
function stadeVue(adn) {
    if (!adn.peutVoir || !(adn.visionPorteeMax > 0)) return 0;
    const ratio = adn.visionPorteeMax / CONFIG.VALEURS_UNLOCK.default_visionPorteeMax;
    if (ratio < CONFIG.VUE.SEUIL_COUPE) return 1;
    return ratio < CONFIG.VUE.SEUIL_OEIL ? 2 : 3;
}

const NOMS_FLAGELLE = ['', 'cils', 'nage au hasard', 'nage dirigée'];

/** 0 immobile, 1 cils, 2 nage au hasard, 3 nage dirigée. */
function stadeFlagelle(adn) {
    if (!adn.peutBouger || !(adn.vitesseMax > 0)) return 0;
    if (adn.vitesseMax < CONFIG.FLAGELLE.SEUIL_NAGE) return 1;
    return adn.vitesseMax < CONFIG.FLAGELLE.SEUIL_DIRIGE ? 2 : 3;
}

/** Coût d'une nage à plein régime (entretien + effort). */
function coutFlagelle(adn) {
    return CONFIG.MULT_COUT_VITESSE * Math.pow(adn.vitesseMax / CONFIG.VALEURS_UNLOCK.default_vitesseMax, CONFIG.FLAGELLE.EXPOSANT_COUT);
}

/** 0 aucun, 1 charognard, 2 gobeur, 3 chasseur. */
function stadePhagocytose(adn) {
    if (!adn.peutPhagocyter) return 0;
    if (adn.phagocytose < CONFIG.PHAGOCYTOSE.SEUIL_GOBEUR) return 1;
    return adn.phagocytose < CONFIG.PHAGOCYTOSE.SEUIL_CHASSEUR ? 2 : 3;
}

/** Mange-t-elle des proies VIVANTES (gobeur ou chasseur) ? */
function estChasseur(adn) { return stadePhagocytose(adn) >= 2; }

/** Rapport de taille (prédateur / proie apparente) nécessaire pour avaler une proie vivante. */
function ratioTailleRequis(adn) {
    const P = CONFIG.PHAGOCYTOSE;
    const t = Math.max(0, Math.min(1, (adn.phagocytose - P.SEUIL_GOBEUR) / (1 - P.SEUIL_GOBEUR)));
    return P.RATIO_TAILLE_GOBEUR + (P.RATIO_TAILLE_CHASSEUR - P.RATIO_TAILLE_GOBEUR) * t;
}

/** Part de la biomasse mangée qui devient de l'énergie (le reste retombe en sédiments). */
function efficaciteDigestion(adn) {
    const P = CONFIG.PHAGOCYTOSE;
    return P.EFFICACITE_MIN + (P.EFFICACITE_MAX - P.EFFICACITE_MIN) * Math.min(1, adn.phagocytose);
}

// ----------------------------------------
// CLASSIFICATION — LA seule définition du « type » d'une cellule (comportement, statistiques, panneau d'infos, batch.html)
// ----------------------------------------

/** Sources d'énergie d'une ADN, sous forme de lettres : p = photosynthèse, f = filtration (absorption), c = chimiosynthèse (ex. 'pf'). */
function combinaisonSources(adn) {
    return (adn.peutPhotosynthetiser ? 'p' : '') + (adn.peutAbsorber ? 'f' : '') + (adn.peutChimiosynthetiser ? 'c' : '');
}

/**
 * Catégorie d'une ADN : P prédateur (gobeur ou chasseur, quelles que soient ses autres sources ; un charognard garde la sienne), M mixotrophe (au moins deux sources
 * d'énergie), A algue, F filtreur, C chimiosynthétique seule, X sans source d'énergie.
 */
function categorieCellule(adn) {
    if (estChasseur(adn)) return 'P';
    const sources = combinaisonSources(adn);
    if (sources.length >= 2) return 'M';
    if (sources === 'p') return 'A';
    if (sources === 'f') return 'F';
    if (sources === 'c') return 'C';
    return 'X';
}

/**
 * Filet de sécurité : un organe dont le booléen est actif mais dont la valeur est quasi nulle est neutralisé dès la
 * naissance (il ne rapporterait rien et coûterait quand même). Générique via le registre. Modifie `adn` sur place.
 */
function neutraliserOrganesNuls(adn) {
    for (const organe of Object.values(ORGANES)) {
        if (adn[organe.cleBool] && adn[organe.cleValeur] <= 0.01) {
            adn[organe.cleBool] = false;
            adn[organe.cleValeur] = 0;
        }
    }
}

/**
 * Exécute callback(organe, nomOrgane) pour chaque organe actif dans cet ADN.
 * Remplace les séries de `if (adn.xxx) { ... }` dispersées dans le code.
 */
function pourChaqueOrganeActif(adn, callback) {
    for (const nom in ORGANES) {
        const organe = ORGANES[nom];
        if (adn[organe.cleBool]) callback(organe, nom);
    }
}
