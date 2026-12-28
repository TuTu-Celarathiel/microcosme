// ========================================
// CELLULE NUTRITION — « comment je me nourris ? » puis « ai-je faim ? »
//
// Extension de la classe Cellule (définie dans Cellule.js) : digestion, métabolisme, photosynthèse, prédation
// (contact et engloutissement), absorption de sédiments, et stress de famine. À charger APRÈS Cellule.js.
// ========================================

// ----------------------------------------
// Métabolisme & énergie
// ----------------------------------------

Cellule.prototype.updateDigestion = function(environnement = null) {
    let assimile = 0;
    if (this.dureeDigestion > 0) {
        const e = this.energieEnDigestionProie / this.dureeDigestion;
        this.energie += e;
        this.energieEnDigestionProie = Math.max(0, this.energieEnDigestionProie - e);
        assimile += e;
        this.dureeDigestion--;
    }
    if (this.dureeAbsorption > 0) {
        // La durée peut être fractionnaire (petites miettes) : sous 1 frame, tout le reste est assimilé d'un coup
        const e = this.energieEnDigestionSediment / Math.max(1, this.dureeAbsorption);
        this.energie += e;
        this.energieEnDigestionSediment = Math.max(0, this.energieEnDigestionSediment - e);
        assimile += e;
        this.dureeAbsorption = Math.max(0, this.dureeAbsorption - 1);
    }
    // Excrétion : digérer rejette de l'azote dans l'eau, là où se trouve la cellule
    if (environnement && assimile > 0) environnement.ajouterAzote(this.x, this.y, assimile * CONFIG.AZOTE.EXCRETION_PAR_ENERGIE);
};

Cellule.prototype.updateMetabolisme = function() {
    this.energie -= this.coutVieillesse();
    this.energie -= this.adn.metabolisme;
};

// ----------------------------------------
// Photosynthèse : constantes mises en cache
//
// Deux niveaux de cache, pour ne plus refaire à chaque frame et pour chaque cellule des calculs qui ne changent pas :
//   1. _constantesPhoto()  : tout ce qui ne dépend que de CONFIG (diviseur de distribution, gain de référence de la saturation).
//                            Une « signature » des réglages lus est comparée à chaque appel (quelques nombres : bien moins cher
//                            que les calculs refaits) ; si un réglage change en cours de partie, tout est recalculé tout seul
//                            et `version` augmente.
//   2. cellule._photo      : ce qui ne dépend que de l'ADN de la cellule (rapport d'efficacité, malus des organes). Recalculé
//                            seulement quand `version` change. Propriété NON énumérable : absente des snapshots.
// Comme _facteurOrgane / _bonusApparent, ce cache suppose l'ADN figé une fois la cellule en jeu (il l'est : seule la
// division crée un nouvel ADN, pour la fille).
// ----------------------------------------
const _PHOTO = {
    version: 0,
    // signature : valeurs de CONFIG avec lesquelles les constantes ci-dessous ont été calculées
    tailleRef: NaN, defPhoto: NaN, eff: NaN, lumSat: NaN, malusPhago: NaN, malusAbs: NaN, malusArm: NaN, malusPlancher: NaN, defAbs: NaN,
    defChimio: NaN, mAbsParPhoto: NaN, mAbsParChimio: NaN, mPhotoParChimio: NaN, mChimioParPhoto: NaN, mChimioParAbs: NaN,
    // constantes dérivées
    diviseurDistribution: 0,   // 3 / taille de référence
    saturation: false,         // la saturation est-elle active ?
    gainParLumiereRef: 0       // gain par unité de lumière d'une cellule de référence (gène 1, taille de départ)
};

function _constantesPhoto() {
    const V = CONFIG.VALEURS_UNLOCK;
    const tailleRef = V.default_taille, defPhoto = V.default_photosynthese, eff = CONFIG.EFFICACITE_PHOTOSYNTHESE;
    const lumSat = CONFIG.PHOTO_LUMIERE_SATURATION;
    const malusPhago = CONFIG.MALUS_PHOTO_PHAGOCYTOSE, malusAbs = CONFIG.MALUS_PHOTO_ABSORPTION, malusArm = CONFIG.MALUS_ARMURE_PHOTOSYNTHESE;
    const M = CONFIG.MIXOTROPHIE;
    const malusPlancher = M.MALUS_PLANCHER, defAbs = V.default_absorption, defChimio = V.default_chimiosynthese;
    const mAbsParPhoto = M.MALUS_ABSORPTION_PAR_PHOTO, mAbsParChimio = M.MALUS_ABSORPTION_PAR_CHIMIO, mPhotoParChimio = M.MALUS_PHOTO_PAR_CHIMIO;
    const mChimioParPhoto = M.MALUS_CHIMIO_PAR_PHOTO, mChimioParAbs = M.MALUS_CHIMIO_PAR_ABSORPTION;
    const c = _PHOTO;
    if (c.malusPlancher === malusPlancher && c.defAbs === defAbs && c.tailleRef === tailleRef && c.defPhoto === defPhoto && c.eff === eff && c.lumSat === lumSat
        && c.malusPhago === malusPhago && c.malusAbs === malusAbs && c.malusArm === malusArm
        && c.defChimio === defChimio && c.mAbsParPhoto === mAbsParPhoto && c.mAbsParChimio === mAbsParChimio && c.mPhotoParChimio === mPhotoParChimio
        && c.mChimioParPhoto === mChimioParPhoto && c.mChimioParAbs === mChimioParAbs) return c;

    c.tailleRef = tailleRef; c.defPhoto = defPhoto; c.eff = eff; c.lumSat = lumSat;
    c.malusPhago = malusPhago; c.malusAbs = malusAbs; c.malusArm = malusArm;
    c.malusPlancher = malusPlancher; c.defAbs = defAbs;
    c.defChimio = defChimio; c.mAbsParPhoto = mAbsParPhoto; c.mAbsParChimio = mAbsParChimio; c.mPhotoParChimio = mPhotoParChimio;
    c.mChimioParPhoto = mChimioParPhoto; c.mChimioParAbs = mChimioParAbs;
    c.diviseurDistribution = 3.0 / tailleRef;
    c.saturation = lumSat > 0 && lumSat !== Infinity;
    c.gainParLumiereRef = Math.PI * tailleRef * tailleRef * ((0.75 / tailleRef) / (3.0 / tailleRef)) * eff;
    c.version++;
    return c;
}

// Part du calcul de photosynthèse qui ne dépend que de l'ADN (rapport d'efficacité, malus des organes) : refaite seulement
// si les réglages ont changé. Factorisée pour servir aussi à l'estimation d'un gain (gainPhotoPotentiel).
function _profilPhoto(cellule, K) {
    const adn = cellule.adn;
    let p = cellule._photo;
    if (p === undefined) {
        p = { v: -1, ratio: 0, malus: 1, facteurAbs: 1, facteurChimio: 1 };
        Object.defineProperty(cellule, '_photo', { value: p, enumerable: false, writable: true });
    }
    if (p.v !== K.version) {
        let malus = 1;
        if (adn.peutPhagocyter) malus *= 1 - (1 - K.malusPhago) * Math.min(1, adn.phagocytose);
        // Compromis SYMÉTRIQUE entre les trois sources d'énergie (voir CONFIG.MIXOTROPHIE) : l'efficacité de chaque source est réduite
        // proportionnellement à l'investissement dans chacune des deux autres (investissement = valeur de l'organe / valeur par défaut)
        const rPhoto = adn.peutPhotosynthetiser ? adn.photosynthetise / K.defPhoto : 0;
        const rAbs = adn.peutAbsorber ? adn.absorption / K.defAbs : 0;
        const rChimio = adn.peutChimiosynthetiser ? adn.chimiosynthese / K.defChimio : 0;
        const f = (m, r) => Math.max(K.malusPlancher, 1 - (1 - m) * Math.max(0, r));
        if (adn.peutAbsorber) malus *= f(K.malusAbs, rAbs);
        if (adn.peutChimiosynthetiser) malus *= f(K.mPhotoParChimio, rChimio);
        p.facteurAbs = f(K.mAbsParPhoto, rPhoto) * f(K.mAbsParChimio, rChimio);
        p.facteurChimio = f(K.mChimioParPhoto, rPhoto) * f(K.mChimioParAbs, rAbs);
        if (adn.aArmure && adn.armure > 0) {
            // L'armure bloque une partie de la lumière
            malus *= Math.max(0, 1 - adn.armure * K.malusArm);   // plancher : jamais de gain négatif
        }
        p.ratio = adn.photosynthetise / K.defPhoto;
        p.malus = malus;
        p.v = K.version;
    }

    return p;
}

/**
 * Gain d'énergie par frame de la photosynthèse dans une lumière donnée (sans l'ombre portée des voisines : elle est déjà
 * comprise dans la luminosité passée par l'appelant).
 *
 *   potentiel = lumière × gène (rapport à la valeur par défaut) × surface captrice (π·taille²) × efficacité de distribution × EFFICACITE
 *   efficacité de distribution = (0,75 / taille) / (3 / taille de référence) : elle décroît en 1/taille, donc le potentiel
 *   est proportionnel à la TAILLE (surface × 1/taille), et non à taille².
 *
 * Saturation : le plafond pMax est, lui, proportionnel à la SURFACE (taille²). Une grosse cellule, dont le potentiel croît
 * moins vite que son plafond, sature donc moins vite qu'une petite. Pente à faible lumière inchangée (tanh(x) ≈ x).
 *
 * Source unique : updatePhotosynthese (gain réel) et la quête des mixotrophes (estimation pour choisir où aller) l'utilisent
 * toutes les deux, pour ne jamais diverger.
 */
Cellule.prototype.gainPhotoPotentiel = function(luminosite) {
    if (!this.adn.peutPhotosynthetiser) return 0;
    const K = _constantesPhoto();
    const p = _profilPhoto(this, K);
    const taille = this.tailleActuelle;
    const potentiel = luminosite * p.ratio * (Math.PI * (taille * taille)) * ((0.75 / taille) / K.diviseurDistribution) * K.eff;
    let gain = potentiel;
    if (K.saturation) {
        const rapport = taille / K.tailleRef;
        const pMax = K.lumSat * K.gainParLumiereRef * (rapport * rapport);
        gain = pMax * Math.tanh(potentiel / pMax);
    }
    return gain * p.malus;
};

/** Facteur d'efficacité (≤ 1) de l'absorption de sédiments dû au compromis avec la photosynthèse et la chimiosynthèse. */
Cellule.prototype.facteurAbsorption = function() { return _profilPhoto(this, _constantesPhoto()).facteurAbs; };
/** Idem pour la chimiosynthèse (compromis avec la photosynthèse et l'absorption). */
Cellule.prototype.facteurChimio = function() { return _profilPhoto(this, _constantesPhoto()).facteurChimio; };

Cellule.prototype.updatePhotosynthese = function(environnement) {
    if (!this.adn.peutPhotosynthetiser) return;
    const gain = this.gainPhotoPotentiel(environnement.getLuminosite(this.x, this.y));
    this.energie += environnement.prendreAzote(this.x, this.y, gain);
};

/** La proie (cellule ou cadavre) est-elle assez près pour être mangée ? */
Cellule.prototype.estABouche = function(proie) {
    const dx = proie.x - this.x, dy = proie.y - this.y;
    const portee = (this.tailleActuelle + (proie.tailleActuelle || proie.rayon || 1)) * CELLULE_CONSTANTS.CONTACT_MULTIPLIER;
    return dx * dx + dy * dy <= portee * portee;
};

Cellule.prototype.updatePredation = function(environnement) {
    if (this.engloutissement) { this._avancerEngloutissement(environnement); return; }
    if (!this.adn.peutPhagocyter || this.dureeDigestion > 0 || !this.cible ||
        (this.cible.type !== "CELLULE" && this.cible.type !== "CHAROGNE")) return;

    const proie = this.cible.objet;
    // Proie déjà avalée par un autre prédateur (la cible est mémorisée jusqu'à SEARCH_INTERVAL_FRAMES frames) : rien à manger
    if (this.cible.type === "CELLULE" && !proie.vivante) { this.cible = null; return; }
    // La cible est mémorisée entre deux recherches : le cadavre a pu être avalé par un autre ou disparaître
    if (this.cible.type === "CHAROGNE" &&
        (proie.biomasseRestante <= 0 || !environnement.gridCadavres.objectToIndex.has(proie))) {
        this.cible = null;
        return;
    }
    if (!this.estABouche(proie)) return;

    if (this.cible.type === "CHAROGNE") {
        // Une bouchée à la mesure du prédateur : un petit ne peut pas engloutir un gros cadavre d'un coup
        const bouchee = CONFIG.BOUCHEE_PAR_TAILLE * this.tailleActuelle * this.tailleActuelle * Math.min(1, this.adn.phagocytose);
        const quantiteMangee = Math.min(proie.biomasseRestante, bouchee);
        const efficacite = efficaciteDigestion(this.adn);
        this.energieEnDigestionProie = quantiteMangee * efficacite;

        // Excrétion : la fraction non digérée redevient un sédiment au lieu de
        // disparaître purement et simplement — cohérent avec le cycle sédiment/cadavre
        // déjà en place, et biologiquement réaliste (pelotes fécales des charognards).
        // Rien ne se perd : même un petit déchet (sous VALEUR_MINIMALE_CADAVRE) devient un sédiment (poussière)
        const dechet = quantiteMangee * (1 - efficacite);
        environnement._creerSedimentsDepuisBiomasse(this.x, this.y, dechet, 1, 0, 0);

        proie.biomasseRestante -= quantiteMangee;
        proie.rayon = Math.sqrt(proie.biomasseRestante / Math.PI);
        // Durée proportionnelle à la taille du cadavre, comme pour une proie vivante :
        // on utilise son rayon équivalent (tiré de la biomasse avalée) comme "taille".
        const tailleEquivCadavre = Math.sqrt(quantiteMangee / Math.PI);
        this.dureeDigestion = Math.min(
            CONFIG.DUREE_DIGESTION_PREDATEUR_MAX,
            Math.floor(CONFIG.DUREE_DIGESTION_PREDATEUR_MIN * (1 + tailleEquivCadavre / this.tailleActuelle))
        );
        this.cible = null;
        return;
    }

    if (!this.peutAvaler(proie)) return;

    // Début du duel : le prédateur s'immobilise le temps d'engloutir
    this.engloutissement = {
        proie,
        restant: Math.ceil(CONFIG.DUREE_ENGLOUTISSEMENT_BASE * (1 + proie.tailleActuelle / this.tailleActuelle))
    };
};

Cellule.prototype._avancerEngloutissement = function(environnement) {
    const e = this.engloutissement;
    const proie = e.proie;
    const dxP = proie.x - this.x, dyP = proie.y - this.y;
    const dist = Math.sqrt(dxP * dxP + dyP * dyP);
    const distMax = (this.tailleActuelle + proie.tailleActuelle) * CELLULE_CONSTANTS.CONTACT_MULTIPLIER * 1.5;
    if (!proie.vivante || dist > distMax) { // proie déjà morte ou échappée
        this.engloutissement = null;
        this.cible = null;
        if (proie.vivante) environnement.evenements.fuites++;
        return;
    }
    e.restant--;
    if (e.restant > 0) return;
    // Pas de jet de dés : si la proie est restée à portée pendant toute la durée, elle est avalée.
    // C'est la fuite (vision + mobilité de la proie) qui peut faire échouer l'attaque.
    this.engloutissement = null;
    this._consommerProie(proie, environnement);
};

Cellule.prototype._consommerProie = function(proie, environnement) {
    // Énergie conservée : le prédateur ne gagne qu'une part (efficaciteDigestion) de la biomasse
    // de la proie (comme pour une charogne) ; le reste part en sédiment ci-dessous.
    // CHOIX DE CONCEPTION : seuls 40 % des réserves (COEF_RESERVES) passent dans la biomasse. Mesuré en V5.0, le chasseur
    // gagne environ 25 % du contenu total de la proie, proche des rendements de croissance du plancton (20 à 30 %,
    // Straile 1997) : réglage conservé.
    const biomasseTotale = proie.calculerBiomasseMort();
    const efficacite = efficaciteDigestion(this.adn);
    this.energieEnDigestionProie = biomasseTotale * efficacite;

    // Excrétion : même logique que pour la charogne — le prédateur digère le corps
    // ENTIER de la proie sur place (pas de cadavre séparé, voir recyclerCellulesMortes
    // dans Environnement.js, qui saute les proies marquées mangeeParPredateur),
    // et rejette la fraction non digérée de la biomasse (structure et part des réserves) sous forme de sédiment.
    const dechetProie    = Math.max(0, biomasseTotale * (1 - efficacite));
    // Rien ne se perd : même un petit déchet (sous VALEUR_MINIMALE_CADAVRE) devient un sédiment (poussière)
    environnement._creerSedimentsDepuisBiomasse(proie.x, proie.y, dechetProie, 1, 0, 0);

    proie.vivante           = false;
    proie.mangeeParPredateur = true; // empêche recyclerCellulesMortes de créer un cadavre en double
    this.dureeDigestion = Math.min(
        CONFIG.DUREE_DIGESTION_PREDATEUR_MAX,
        Math.floor(CONFIG.DUREE_DIGESTION_PREDATEUR_MIN * (1 + proie.tailleActuelle / this.tailleActuelle))
    );
    this.cible = null;
    proie.causeMort = 'predation';
};

// ----------------------------------------
// Absorption de sédiments : le vortex
//
// À CHAQUE frame, la cellule aspire les K meilleurs sédiments de son rayon de vortex (K = débit de filtration, voir
// CONFIG.ABSORPTION), indépendamment de sa cible de déplacement (this.cible : ce vers quoi elle nage, éventuellement
// repéré de loin à l'odorat). Elle n'attire que ce qu'elle peut traiter : les autres sédiments ne sont pas touchés. Quand
// son estomac est saturé, elle n'aspire plus rien jusqu'à avoir digéré.
// ----------------------------------------

/** Estomac saturé : trop d'énergie de sédiments en cours de digestion pour en avaler davantage (CONFIG.ABSORPTION.SATURATION_ESTOMAC). */
Cellule.prototype.estomacPlein = function() {
    return this.energieEnDigestionSediment >= CONFIG.ABSORPTION.SATURATION_ESTOMAC * this.seuilDivision;
};

/** Part de la valeur d'un sédiment que la cellule en tire (repas réel et estimation du mixotrophe). */
Cellule.prototype.rendementSediment = function() {
    const phago = this.adn.peutPhagocyter ? Math.min(1, this.adn.phagocytose) : 0;
    return CONFIG.EFFICACITE_ABSORPTION * (1 - (1 - CONFIG.MALUS_ABSORPTION_PHAGOCYTOSE) * phago) * this.facteurAbsorption();
};

/** Nombre maximal de sédiments aspirés par frame : croît comme √(gène d'absorption), au moins 1. */
Cellule.prototype.debitCapture = function() {
    const A = CONFIG.ABSORPTION;
    const ratio = this.adn.absorption / CONFIG.VALEURS_UNLOCK.default_absorption;
    return Math.max(1, Math.min(A.CAPTURE_PAR_FRAME_MAX, Math.round(A.CAPTURE_PAR_FRAME_BASE * Math.sqrt(Math.max(0, ratio)))));
};

// Sélection des K meilleurs sédiments sans rien allouer : état et tampons partagés (le noyau est mono-thread, l'appel n'est jamais imbriqué)
const _capture = { x: 0, y: 0, r2: 0, k: 1, n: 0, objets: [], scores: [] };

function _visiterSedimentCapture(s) {
    if (s.valeur <= 0) return true;
    const C = _capture;
    const dx = C.x - s.x, dy = C.y - s.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= C.r2) return true;
    const score = s.valeur / (Math.sqrt(d2) + 1);      // le plus gros et le plus proche d'abord (même critère que _meilleurSedimentDans)
    const { scores, objets, k } = C;
    const n = C.n;
    if (n === k && score <= scores[n - 1]) return true;   // tampon plein et pas meilleur que le dernier retenu
    let i = n < k ? n : n - 1;                            // insertion triée (ordre décroissant), le dernier est écrasé si le tampon est plein
    while (i > 0 && scores[i - 1] < score) { scores[i] = scores[i - 1]; objets[i] = objets[i - 1]; i--; }
    scores[i] = score; objets[i] = s;
    if (n < k) C.n = n + 1;
    return true;
}

Cellule.prototype.updateAbsorption = function(environnement) {
    if (!this.adn.peutAbsorber || this.adn.absorption <= 0) return;
    if (this.estomacPlein()) return;   // saturée : n'aspire rien, ne paie pas le flux

    const rayonAspiration = this.calculRayonVortex();
    const C = _capture;
    // Le scan garde les CONFIG.ABSORPTION.CAPTURE_PAR_FRAME_MAX meilleurs ; le débit de la cellule (debitCapture) n'est calculé
    // que s'il y en a au moins un, et en retient les premiers (les K premiers d'une liste triée sont les K meilleurs).
    C.x = this.x; C.y = this.y; C.r2 = rayonAspiration * rayonAspiration; C.k = CONFIG.ABSORPTION.CAPTURE_PAR_FRAME_MAX; C.n = 0;
    environnement.gridSediments.forEachNearbyObject(this.x, this.y, _visiterSedimentCapture, rayonAspiration);
    if (C.n === 0) return;
    const retenus = Math.min(C.n, this.debitCapture());
    for (let i = retenus; i < C.n; i++) C.objets[i] = null;   // les autres ne sont pas retenus

    const phago = this.adn.peutPhagocyter ? Math.min(1, this.adn.phagocytose) : 0;
    const rendement = this.rendementSediment();
    const ratioAbsorption = this.adn.absorption / CONFIG.VALEURS_UNLOCK.default_absorption;

    // Coût actif : le flux n'est entretenu (et payé) que lorsqu'un sédiment est dans le vortex, une seule fois par frame
    this.energie -= CONFIG.METABOLISME_FILTREUR * coutSelonValeur(ratioAbsorption) * (1 - CONFIG.ABSORPTION_COUT_BASE_RATIO);

    const forceMax = Math.min(CELLULE_CONSTANTS.VORTEX_MAX_INTENSITY, CELLULE_CONSTANTS.VORTEX_BASE_INTENSITY * ratioAbsorption);
    const distanceContact = this.tailleActuelle * CELLULE_CONSTANTS.CONTACT_MULTIPLIER;

    for (let i = 0; i < retenus; i++) {
        const n = C.objets[i];
        C.objets[i] = null;                          // ne retient pas un sédiment disparu
        if (this.estomacPlein()) continue;           // saturée en cours de frame : les suivants ne sont pas attirés

        const dx = this.x - n.x;
        const dy = this.y - n.y;
        const d  = Math.sqrt(dx * dx + dy * dy);

        const intensiteVortex = (1 - d / rayonAspiration) * forceMax;
        n.x += dx * intensiteVortex;
        n.y += dy * intensiteVortex;
        if (n.auFond) {
            n.auFond = false;
            n.vitesseX = 0;
            n.vitesseY = 0;
        }
        environnement.gridSediments.update(n, n.x, n.y);

        if (d >= distanceContact) continue;

        const facteurTaille = n.valeur / CONFIG.VALEUR_SEDIMENT; // ref. absolue, pas relative au filtreur

        this.energieEnDigestionSediment += Math.max(0, n.valeur * rendement);
        // Durée proportionnelle à la quantité avalée : 100 miettes de 1 coûtent autant qu'un sédiment de 100
        this.dureeAbsorption += Math.min(
            CONFIG.DUREE_DIGESTION_SEDIMENT_MAX,
            CONFIG.DUREE_DIGESTION_SEDIMENT_MIN * facteurTaille / (1 + this.adn.absorption * 0.3)
        );

        n.valeur = 0;
        environnement.gridSediments.remove(n);
        environnement.sedimentsAbsorbes = true;
    }
};


// ============================================================
// PARTIE 3 — STRESS DE FAMINE
// "Ai-je faim ?" — seul stress modélisé : il module la FRÉQUENCE des mutations
// à la division (CelluleMutation.js, facteurFrequenceMutation), jamais leur direction.
// ============================================================

/**
 * Famine instantanée, dans [0, 1] : 0 tant que l'énergie dépasse STRESS_FAMINE_SEUIL × seuil de
 * division, puis linéaire jusqu'à 1 à énergie nulle. Ne coûte presque rien (aucun scan de grille).
 */
/** LA définition de « affamée » (stress, ralentissement, chasse des proches) : sous le seuil, hors délai de grâce. */
Cellule.prototype.estAffamee = function() {
    return this.age - (this.ageDerniereDivision || 0) >= CONFIG.DELAI_GRACE_DIVISION
        && this.energie < CONFIG.STRESS_FAMINE_SEUIL * this.seuilDivision;
};

Cellule.prototype.calculerStressInstantane = function() {
    if (!this.estAffamee()) return 0;
    const ratio = this.energie / this.seuilDivision;
    const seuil = CONFIG.STRESS_FAMINE_SEUIL;
    return Math.min(1, 1 - ratio / seuil);
};

/**
 * Met à jour la jauge de famine (this.stressLisse.energie) : montée rapide, redescente lente.
 * C'est cette valeur que lit la mutation (facteurFrequenceMutation) : la famine est le seul stress modélisé.
 */
Cellule.prototype.updateStressLisse = function() {
    this.framesSinceLastStress++;
    if (this.framesSinceLastStress < CONFIG.STRESS_UPDATE_INTERVAL_FRAMES) return;
    this.framesSinceLastStress = 0;

    const s = this.stressLisse;
    const brut = this.calculerStressInstantane();
    if (brut >= s.energie) {
        s.energie += (brut - s.energie) * CONFIG.STRESS_LISSAGE;
    } else {
        // Redescente lente : l'écart au stress brut est divisé par 2 toutes les STRESS_DEMI_VIE_DESCENTE frames
        s.energie = brut + (s.energie - brut) * Math.pow(0.5, CONFIG.STRESS_UPDATE_INTERVAL_FRAMES / CONFIG.STRESS_DEMI_VIE_DESCENTE);
    }
};
