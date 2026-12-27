// ========================================
// ENVIRONNEMENT — COURANT MARIN — champ de vitesse (gyres) qui emporte cellules, sédiments et cadavres
//
// Extension de la classe Environnement (Environnement.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS Environnement.js.
// ========================================

// Tampon réutilisé pour lire la vitesse du courant sans allouer (jamais conservé d'une frame à l'autre)
const _courantTmp = { x: 0, y: 0 };

/** Sens de rotation et phase du courant : ne dépendent que de la graine (flux aléatoire indépendant de this.rng). */
Environnement.prototype.genererCourant = function() {
    const rng = creerPRNG((this.graine ^ 0x7F4A7C15) >>> 0);
    this.courantSens = rng() < 0.5 ? -1 : 1;
    this.courantPhase = rng() * Math.PI * 2;
};

/**
 * Vitesse de l'eau (px/frame) au point (x, y), écrite dans `sortie` ({x, y}) sans rien allouer.
 * Champ sans divergence dérivé d'une fonction de courant (voir CONFIG.COURANT) ; nul si courant = 0.
 */
Environnement.prototype.vitesseCourant = function(x, y, sortie) {
    if (this.courant <= 0) { sortie.x = 0; sortie.y = 0; return; }
    const c = CONFIG.COURANT;
    const kx = Math.PI / this.mondeLargeur, ky = Math.PI / this.mondeHauteur;
    const m = this.courantMeandre;
    const k = this.courant * c.VITESSE_MAX / (1 + c.AMPLITUDE_MEANDRE);   // vitesse de pointe ≈ courant × VITESSE_MAX
    const S  = this.courantSens * Math.sin(kx * x) + m * Math.sin(2 * kx * x);
    const dS = this.courantSens * kx * Math.cos(kx * x) + 2 * m * kx * Math.cos(2 * kx * x);
    sortie.x =  k * S * Math.cos(ky * y);
    sortie.y = -(k / ky) * dS * Math.sin(ky * y);
};

/** Fait osciller le 2ᵉ mode du courant : les gyres méandrent lentement. */
Environnement.prototype.mettreAJourCourant = function() {
    const c = CONFIG.COURANT;
    this.courantMeandre = c.AMPLITUDE_MEANDRE * Math.sin(this.cycle * Math.PI * 2 / c.PERIODE_MEANDRE + this.courantPhase);
};

/**
 * Déplace une cellule avec l'eau. Appelé par Cellule.updatePhysique (avant collisions et bordures).
 * Couplage décroissant avec la taille ; près du fond, la couche limite freine le courant horizontal.
 */
Environnement.prototype.appliquerCourantCellule = function(cellule) {
    if (this.courant <= 0) return;
    const c = CONFIG.COURANT;
    const v = _courantTmp;
    this.vitesseCourant(cellule.x, cellule.y, v);
    const taille = Math.max(cellule.tailleActuelle, 0.5);
    const couplage = Math.min(1, c.COUPLAGE_CELLULE * CONFIG.VALEURS_UNLOCK.default_taille / taille);
    const hauteurSurFond = this.mondeHauteur - cellule.y;
    const couche = Math.max(c.COUCHE_LIMITE_FACTEUR_MIN, Math.min(1, hauteurSurFond / c.COUCHE_LIMITE_EPAISSEUR));
    cellule.x += v.x * couplage * couche;
    cellule.y += v.y * couplage;
};
