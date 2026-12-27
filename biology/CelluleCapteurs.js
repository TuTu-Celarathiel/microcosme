// ========================================
// CELLULE CAPTEURS — « qu'est-ce que je perçois dans l'environnement ? »
//
// Extension de la classe Cellule (définie dans Cellule.js) : perception, recherche de cibles (sédiments, proies,
// charognes, lumière), détection des menaces et fuite. À charger APRÈS Cellule.js.
// ========================================

// ----------------------------------------
// Recherche de cibles — délègue à this.comportement
// ----------------------------------------

// Portées des sens : rayon d'interaction (contact ou vortex) + extension génétique × taille. Voir CONFIG, « Échelle des sens ».

/** Portée maximale de la vue (pleine lumière), en px ; 0 sans l'organe. */
Cellule.prototype.porteeVisionMax = function() {
    const stade = stadeVue(this.adn);
    if (stade < 2) return 0;   // une tache sensible ne localise aucun objet (voir phototaxie)
    const part = stade === 2 ? CONFIG.VUE.PORTEE_COUPE : 1;
    return this.calculRayonInteraction() + this.adn.visionPorteeMax * this.tailleActuelle * part;
};

/** Portée de l'odorat (chimioréception, indépendante de la lumière), en px ; 0 sans l'organe. */
Cellule.prototype.porteeOdorat = function() {
    if (!this.adn.peutSentir || this.adn.odorat <= 0) return 0;
    return this.calculRayonInteraction() + this.adn.odorat * this.tailleActuelle;
};

/** Portée de l'odorat sur le vivant (proies, prédateurs) : plus courte que sur la matière, et indépendante de la lumière. */
Cellule.prototype.porteeOdoratVivant = function() {
    return this.porteeOdorat() * CONFIG.ODORAT_VIVANT_PORTEE;
};

/** Prédateur le plus proche perçu à l'odeur, ou null. */
Cellule.prototype.flairerPredateur = function(environnement) {
    if (environnement.nbPredateurs === 0) return null;   // aucun prédateur dans le monde : pas de scan (comme detecterPredateur)
    const portee = this.porteeOdoratVivant();
    if (portee <= 0) return null;
    let menace = null, d2min = portee * portee;
    environnement.gridCellules.forEachNearbyObject(this.x, this.y, (autre) => {
        if (autre === this || !autre.vivante || !this.estUneMenace(autre)) return true;
        const dx = autre.x - this.x, dy = autre.y - this.y, d2 = dx * dx + dy * dy;
        if (d2 < d2min) { d2min = d2; menace = autre; }
        return true;
    }, portee);
    return menace;
};

/** Sans voir ce qu'on sent, le cap est approximatif : le déplacement depuis (x0, y0) oscille autour de la bonne direction. */
Cellule.prototype.devierAuFlair = function(objet, x0, y0, environnement) {
    const vue = this.porteeVisionEffective(environnement);
    if ((objet.x - x0) ** 2 + (objet.y - y0) ** 2 <= Math.max(vue, this.calculRayonContact()) ** 2) return;
    const angle = CONFIG.ODORAT_VIVANT_IMPRECISION * Math.sin(this.age * 0.15);   // sans tirage aléatoire
    const dx = this.x - x0, dy = this.y - y0, cos = Math.cos(angle), sin = Math.sin(angle);
    this.x = x0 + dx * cos - dy * sin;
    this.y = y0 + dx * sin + dy * cos;
};

/**
 * Portée de la vue à la luminosité où se trouve la cellule : elle diminue avec la lumière, mais ne tombe jamais sous le
 * rayon de contact (percevoir ce qu'on touche ne dépend pas de la lumière : sans ce plancher, un organe de vision
 * rendait un prédateur aveugle à une proie collée à lui, alors qu'une cellule SANS vision la voyait au contact).
 * 0 sans l'organe de vision.
 */
Cellule.prototype.porteeVisionEffective = function(environnement) {
    const max = this.porteeVisionMax();
    if (max <= 0) return 0;
    const ratioLum = environnement.getRatioLuminosite(this.x, this.y);
    const facteur = CONFIG.VISION_LUMIERE_MIN +
        (1 - CONFIG.VISION_LUMIERE_MIN) * Math.pow(ratioLum, CONFIG.VISION_LUMIERE_EXPOSANT);
    return Math.max(this.calculRayonContact(), max * facteur);
};

Cellule.prototype.rechercherCible = function(environnement) {
    // Un charognard (stade 1) va d'abord vers un cadavre perçu ; sinon il vit comme ses ancêtres
    const charogne = stadePhagocytose(this.adn) === 1 && this.dureeDigestion <= 0 ? this.rechercherCharogne(environnement) : null;
    this.cible = charogne || this.comportement.chercherNourriture(this, environnement);

    // Chimiosynthèse : si rien d'autre n'attire la cellule, elle remonte le panache de la source la plus proche,
    // puis s'arrête une fois à bonne portée (elle y reçoit déjà son énergie).
    // (Le mixotrophe à quête par perception compare lui-même cette source aux autres : il ne passe pas par ce repli.)
    if (!this.cible && this.adn.peutChimiosynthetiser && !estChasseur(this.adn) && !this.comportement.gereLesSources) {
        const c = CONFIG.SOURCES_HYDROTHERMALES;
        const source = environnement.sourceLaPlusProche(this.x, this.y, c.PORTEE_DETECTION);
        if (source) {
            if (environnement.proximitePanache(source, this.x, this.y) < 0.5) {
                this.cible = { type: 'SOURCE', objet: { x: source.x, y: source.y } };
            }
        }
    }
};

/**
 * Meilleur sédiment à moins de `portee` px : valeur / (distance + 1) le plus haut (le plus gros, le plus proche).
 * Détection chimique : indépendante de la vue et de la lumière.
 */
Cellule.prototype._meilleurSedimentDans = function(environnement, portee) {
    const portee2 = portee * portee;
    let meilleureCible = null;
    let meilleurScore  = -1;

    environnement.gridSediments.forEachNearbyObject(this.x, this.y, (n) => {
        if (n.valeur <= 0) return true;
        const dx = this.x - n.x;
        const dy = this.y - n.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < portee2) {
            const score = n.valeur / (Math.sqrt(d2) + 1);
            if (score > meilleurScore) { meilleurScore = score; meilleureCible = n; }
        }
        return true;
    }, portee);

    return meilleureCible ? { type: "SEDIMENT", objet: meilleureCible } : null;
};

/** Sédiment à portée du vortex d'absorption (le seul que la cellule peut avaler). */
Cellule.prototype.rechercherSediment = function(environnement) {
    return this._meilleurSedimentDans(environnement, this.calculRayonVortex());
};

/**
 * Sédiment PERÇU : à portée d'odorat si la cellule a l'odorat (chimioréception, comme pour les charognes), sinon seulement
 * dans le rayon du vortex (contact). L'odorat inclut déjà le vortex (rayon d'interaction) : la portée est la plus grande des deux.
 */
Cellule.prototype.rechercherSedimentPercu = function(environnement) {
    return this._meilleurSedimentDans(environnement, Math.max(this.calculRayonVortex(), this.porteeOdorat()));
};

/**
 * Règle commune aux trois recherches de proie (vue, contact, prédateur immobile) : la proie doit être assez petite, et un
 * proche (marqueur voisin) est épargné tant que le prédateur n'est pas affamé (sous STRESS_FAMINE_SEUIL × seuil de division).
 */
Cellule.prototype.peutAvaler = function(autre) {
    const stade = stadePhagocytose(this.adn);
    if (stade < 2 || (stade === 2 && stadeFlagelle(autre.adn) >= 2)) return false;   // le gobeur ne prend que des proies qui ne nagent pas (rien ou des cils)
    return this.tailleActuelle / autre.tailleApparente >= ratioTailleRequis(this.adn);   // taille APPARENTE : armure comprise
};

Cellule.prototype.peutChasser = function(autre) {
    if (!this.peutAvaler(autre)) return false;
    const affame = this.energie < CONFIG.STRESS_FAMINE_SEUIL * this.seuilDivision;
    if (affame || (CONFIG.EPARGNE_PROCHES === 'predateurs' && !estChasseur(autre.adn))) return true;
    const seuil = CONFIG.EPARGNE_PROCHES === 'tres_proches' ? CONFIG.SEUIL_TRES_PROCHES : CONFIG.SEUIL_KIN_EFFECTIF;
    return Cellule.distanceMarqueur(this, autre) >= seuil;
};

Cellule.prototype.rechercherProie = function(environnement) {
    const porteeEffective = this.porteeVisionEffective(environnement);
    const visionPortee2 = porteeEffective * porteeEffective;
    let meilleureCible  = null;
    let meilleurScore   = -Infinity;

    environnement.gridCellules.forEachNearbyObject(this.x, this.y, (autre) => {
        if (autre === this || !autre.vivante) return true;
        
        const dx = autre.x - this.x;
        const dy = autre.y - this.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= visionPortee2) return true;

        if (!this.peutChasser(autre)) return true;

        let score = (1 - d2 / visionPortee2) * CONFIG.SCORE_PROXIMITE_MAX;

        // Parenté (Kin Selection) avec seuil adaptatif
        const distanceMarqueur = Cellule.distanceMarqueur(this, autre);
        const parente = 1 / (1 + Math.exp(CONFIG.KIN_SLOPE * (distanceMarqueur - CONFIG.SEUIL_KIN_EFFECTIF)));
        const penaliteParente = 1 - parente;
        score *= Math.max(CONFIG.KIN_MIN_MULTIPLIER, penaliteParente);

        // Valeur nutritive
        score += (autre.energie / autre.seuilDivision) * CONFIG.SCORE_ENERGIE_MULTIPLIER;
        score += (autre.tailleActuelle / this.tailleActuelle) * CONFIG.SCORE_TAILLE_MULTIPLIER;

        if (score > meilleurScore) {
            meilleurScore = score;
            meilleureCible = autre;
        }
        return true;
    }, porteeEffective);

    return meilleureCible ? { type: "CELLULE", objet: meilleureCible } : null;
};

Cellule.prototype.rechercherProieAuContact = function(environnement) {
    const rayonContact  = Math.max(this.calculRayonContact(), this.porteeOdoratVivant());   // contact, ou plus loin à l'odeur
    const rayonContact2 = rayonContact * rayonContact; // précalculé une fois
    let meilleureCible  = null;
    let distMin2        = Infinity;                    // on compare d² à d² directement

    environnement.gridCellules.forEachNearbyObject(this.x, this.y, (autre) => {
        if (autre !== this && autre.vivante) {
            const dx = autre.x - this.x;
            const dy = autre.y - this.y;
            const d2 = dx * dx + dy * dy;             // pas de sqrt du tout
            if (d2 < rayonContact2 && d2 < distMin2 && this.peutChasser(autre)) {
                distMin2 = d2; meilleureCible = autre; // distMin2 reste en d²
            }
        }
        return true;
    }, rayonContact);

    return meilleureCible ? { type: "CELLULE", objet: meilleureCible } : null;
};

Cellule.prototype.peutSeDeplacer = function() {
    return stadeFlagelle(this.adn) === 3;   // peut rejoindre une cible perçue
};

/** Proie la plus proche parmi celles qu'un prédateur immobile peut manger sans bouger. */
Cellule.prototype.rechercherProieABouche = function(environnement) {
    const grille = environnement.gridCellules;
    const rayon = (this.tailleActuelle + Math.max(grille.srMax, this.tailleActuelle)) * CELLULE_CONSTANTS.CONTACT_MULTIPLIER;
    let meilleure = null, d2min = Infinity;
    grille.forEachNearbyObject(this.x, this.y, (autre) => {
        if (autre === this || !autre.vivante || !this.estABouche(autre)) return true;
        if (!this.peutChasser(autre)) return true;
        const dx = autre.x - this.x, dy = autre.y - this.y, d2 = dx * dx + dy * dy;
        if (d2 < d2min) { d2min = d2; meilleure = autre; }
        return true;
    }, rayon);
    return meilleure ? { type: "CELLULE", objet: meilleure } : null;
};

Cellule.prototype.rechercherCharogne = function(environnement) {
    // Portée de détection d'une charogne :
    //  - odorat (chimioréception) : indépendant de la lumière, pour tout organisme qui l'a débloqué ;
    //  - PHAGOCYTES uniquement : la vue (selon la luminosité) et, en dernier recours, le contact.
    //    Un phagocyte sans odorat peut ainsi cibler un cadavre, que l'on peut manger au contact (voir updatePredation).
    let portee = this.porteeOdorat();
    if (this.adn.peutPhagocyter) {
        portee = Math.max(portee, this.porteeVisionEffective(environnement), this.calculRayonContact());
    }
    if (portee <= 0) return null;
    // Un prédateur immobile ne peut pas rejoindre un cadavre : seul compte celui qu'il peut manger d'où il est
    const aBoucheSeulement = this.adn.peutPhagocyter && !this.peutSeDeplacer();

    const porteeOdorat2   = portee * portee;
    let meilleureCharogne = null;
    let meilleurScore     = -Infinity;

    environnement.gridCadavres.forEachNearbyObject(this.x, this.y, (cadavre) => {
        if (cadavre.biomasseRestante <= 0) return true; // déjà avalé, pas encore retiré du monde
        if (aBoucheSeulement && !this.estABouche(cadavre)) return true;
        const dx = cadavre.x - this.x;
        const dy = cadavre.y - this.y;
        const d2 = dx * dx + dy * dy;                  // pas de sqrt pour le filtre
        if (d2 < porteeOdorat2) {
            const dist  = Math.sqrt(d2);               // sqrt seulement pour le score
            const score = cadavre.biomasseRestante / (dist + 1);
            if (score > meilleurScore) { meilleurScore = score; meilleureCharogne = cadavre; }
        }
        return true;
    }, portee);

    return meilleureCharogne ? { type: "CHAROGNE", objet: meilleureCharogne } : null;
};

Cellule.prototype.rechercherLumiere = function(environnement) {
    const portee     = this.porteeVisionMax();   // distance des points sondés (sans le facteur de lumière : on cherche justement le plus clair)
    const testPoints = [
        { x: this.x,          y: this.y - portee        },  // haut
        { x: this.x - portee, y: this.y                 },  // gauche
        { x: this.x + portee, y: this.y                 },  // droite
        { x: this.x,          y: this.y + portee        },  // bas
        { x: this.x - portee, y: this.y - portee * 0.7 },  // haut-gauche
        { x: this.x + portee, y: this.y - portee * 0.7 },  // haut-droite
        { x: this.x - portee, y: this.y + portee * 0.7 },  // bas-gauche
        { x: this.x + portee, y: this.y + portee * 0.7 },  // bas-droite
    ];

    let meilleureLumiere = environnement.qualitePhoto(this.x, this.y);
    let meilleurPoint    = null;

    for (const p of testPoints) {
        const L = environnement.qualitePhoto(p.x, p.y);
        if (L > meilleureLumiere) { meilleureLumiere = L; meilleurPoint = p; }
    }

    return meilleurPoint
        ? { type: "LUMIERE", objet: { x: meilleurPoint.x, y: meilleurPoint.y } }
        : null;
};

Cellule.prototype.detecterPredateur = function(environnement) {
    if (this.porteeVisionMax() <= 0) return null;
    if (environnement.nbPredateurs === 0) return null;   // aucun prédateur dans le monde : pas de scan

    const porteeEffective = this.porteeVisionEffective(environnement);
    const visionPortee2 = porteeEffective * porteeEffective;
    let menaceLaPlusProche = null;
    let distanceMin2 = Infinity;

    const preds = environnement.predateurs;
    if (preds.length <= CELLULE_CONSTANTS.SEUIL_LISTE_PREDATEURS) {
        // Peu de prédateurs : on les parcourt directement au lieu de scanner tout le voisinage de la grille
        for (let i = 0; i < preds.length; i++) {
            const autre = preds[i];
            if (autre === this || !autre.vivante || !this.estUneMenace(autre)) continue;
            const dx = autre.x - this.x, dy = autre.y - this.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= visionPortee2) continue;
            if (d2 < distanceMin2) { distanceMin2 = d2; menaceLaPlusProche = autre; }
        }
        return menaceLaPlusProche;
    }
    
    environnement.gridCellules.forEachNearbyObject(this.x, this.y, (autre) => {
        if (autre !== this && autre.vivante && this.estUneMenace(autre)) {
            const dx = autre.x - this.x;
            const dy = autre.y - this.y;
            const d2 = dx * dx + dy * dy;
            
            if (d2 >= visionPortee2) return true;
            
            if (d2 < distanceMin2) {
                distanceMin2 = d2;
                menaceLaPlusProche = autre;
            }
        }
        return true;
    }, porteeEffective);
    
    return menaceLaPlusProche;
};

Cellule.prototype.fuirPredateur = function(predateur, environnement = null) {
    if (!predateur) return false;
    
    // Direction opposée au prédateur
    const dx = this.x - predateur.x;
    const dy = this.y - predateur.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    if (distance < 0.1) return false; // Évite la division par zéro

    let ux = dx / distance, uy = dy / distance;

    // Près d'un mur (côtés, surface, fond) : fuir CONTRE le mur ne mène nulle part, la position est recadrée et la proie reste
    // collée. On retire alors la composante qui pousse vers le mur et on glisse le long, du côté opposé au prédateur.
    // Dans un coin (deux murs), il n'y a pas mieux à faire : on garde la direction d'origine. Sans tirage aléatoire.
    if (environnement) {
        const m = this.tailleActuelle * 2;   // distance d'approche du mur à partir de laquelle on glisse
        const L = environnement.mondeLargeur, H = environnement.mondeHauteur;
        const bloqueX = (this.x < this.tailleActuelle + m && ux < 0) || (this.x > L - this.tailleActuelle - m && ux > 0);
        const bloqueY = (this.y < CELLULE_CONSTANTS.MARGIN_TOP + m && uy < 0) || (this.y > H - CELLULE_CONSTANTS.MARGIN_BOTTOM - m && uy > 0);
        if (bloqueX && !bloqueY) { uy = uy !== 0 ? Math.sign(uy) : (this.y < H / 2 ? 1 : -1); ux = 0; }
        else if (bloqueY && !bloqueX) { ux = ux !== 0 ? Math.sign(ux) : (this.x < L / 2 ? 1 : -1); uy = 0; }
    }
    
    // L'armure et la digestion ralentissent la fuite comme tout autre déplacement
    const vitesseFuite = this.adn.vitesseMax * this._facteurOrgane('malusVitesse')
                       * (this.dureeDigestion > 0 ? CELLULE_CONSTANTS.DIGESTION_SPEED_FACTOR : 1);
    
    this.x += ux * vitesseFuite;
    this.y += uy * vitesseFuite;
    
    return true;
};

Cellule.prototype.estUneMenace = function(autre) {
    return autre.peutAvaler(this);   // règle de taille et de stade du prédateur (sans son épargne des proches)
};
