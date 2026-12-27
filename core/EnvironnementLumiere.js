// ========================================
// ENVIRONNEMENT — LUMIÈRE — absorption par l'eau, ombrage des cellules, cycle jour/nuit
//
// Extension de la classe Environnement (Environnement.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS Environnement.js.
// ========================================

// Absorption de la lumière par l'eau : transmission = exp(−CONFIG.ABSORPTION_LUMIERE_PROFONDEUR × profondeur en px)

Environnement.prototype.getLuminosite = function(x, y) {
    // Profondeur bornée à 0 : au-dessus de la surface (y < 0, point visé par un capteur) la lumière vaut celle de la surface.
    // (exp(−k·y) dépasserait 1 pour y < 0 et attirerait artificiellement les cellules vers le haut.)
    const lumNaturelle = Math.exp(-CONFIG.ABSORPTION_LUMIERE_PROFONDEUR * Math.max(0, y)) * this.facteurLumiere;
    // Position clampée dans la grille (les capteurs peuvent viser hors du monde : x < 0, y < 0, x > largeur...).
    // La borne basse évite un index négatif (NaN pour y < -50, ou lecture de la ligne précédente pour x < 0).
    const cx = Math.max(0, Math.min((x / this.gridCellules.cellSize) | 0, this.gridCellules.nbCasesX - 1));
    const cy = Math.max(0, Math.min((y / this.gridCellules.cellSize) | 0, this.gridCellules.nbCasesY - 1));
    const idx = cy * this.gridCellules.nbCasesX + cx;
    return lumNaturelle * this.ombreCumulee[idx] * this.ombreDuJoueur(x);
};

/**
 * Décompose la lumière reçue en un point (pour l'affichage) :
 *   reelle = surface × profondeur × ombre, soit exactement getLuminosite(x, y).
 *   - surface    : lumière à la surface (curseur × jour/nuit) ;
 *   - profondeur : part transmise par l'eau jusqu'à y (0 à 1) ;
 *   - ombre      : part transmise à travers les cellules des cases situées au-dessus de la case du point (0 à 1).
 * Même clamp de case que getLuminosite : garder les deux synchronisés.
 */
Environnement.prototype.decomposerLumiere = function(x, y) {
    const cx = Math.max(0, Math.min((x / this.gridCellules.cellSize) | 0, this.gridCellules.nbCasesX - 1));
    const cy = Math.max(0, Math.min((y / this.gridCellules.cellSize) | 0, this.gridCellules.nbCasesY - 1));
    const profondeur = Math.exp(-CONFIG.ABSORPTION_LUMIERE_PROFONDEUR * Math.max(0, y));   // même borne que getLuminosite
    const ombre = this.ombreCumulee[cy * this.gridCellules.nbCasesX + cx] * this.ombreDuJoueur(x);
    const surface = this.facteurLumiere;
    return { surface, profondeur, ombre, reelle: surface * profondeur * ombre };
};

/**
 * Lumière en (x, y) rapportée à la lumière de PIC réglée (plein midi, curseur de luminosité), entre 0 et 1.
 * Elle baisse avec la profondeur, l'ombre des cellules ET la nuit (cycle jour/nuit). Rapportée à la lumière du moment
 * (facteurLumiere), elle n'aurait jamais varié avec l'heure : la vision restait la même en pleine nuit.
 */
Environnement.prototype.getRatioLuminosite = function(x, y) {
    if (this.lumierePic <= 0) return 0;
    return Math.min(1, this.getLuminosite(x, y) / this.lumierePic);
};

// ============================================================
// CYCLE JOUR / NUIT
// ============================================================
/**
 * Calcule facteurLumiere pour la frame courante.
 * - Mode 'manuel' : facteurLumiere = lumierePic, valeur figée pilotée par le slider (comportement d'origine).
 * - Mode 'auto'   : facteurLumiere oscille entre lumierePic (plein midi) et
 *   lumierePic * LUMIERE_MIN_NUIT (pleine nuit), sur une sinusoïde lissée —
 *   jamais de coupure brutale, comme un vrai lever/coucher de soleil.
 * Le slider reste actif dans les deux modes : il pilote toujours l'intensité
 * de "plein midi", même quand le cycle auto est actif.
 */
Environnement.prototype.appliquerCycleLumiere = function() {
    if (this.modeLumiere === 'auto') {
        const duree    = CONFIG.CYCLE_JOUR_NUIT.DUREE_FRAMES;
        const ratioMin = CONFIG.CYCLE_JOUR_NUIT.LUMIERE_MIN_NUIT;
        const phase    = (this.cycle % duree) / duree;            // 0 → 1 sur un cycle complet
        const sinus    = (1 - Math.cos(phase * Math.PI * 2)) / 2; // 0 à minuit, 1 à midi, transitions douces
        this.ratioJourNuitActuel = ratioMin + (1 - ratioMin) * sinus;
    } else {
        this.ratioJourNuitActuel = 1;
    }
    this.facteurLumiere = this.lumierePic * this.ratioJourNuitActuel;
};

Environnement.prototype.preCalculerOmbrage = function() {
    const nx = this.gridCellules.nbCasesX;
    const ny = this.gridCellules.nbCasesY;
    const largeurs = this.gridCellules.calculerLargeurs(this.cellules);
    // Le monde est une coupe 2D : une cellule (disque de rayon r) masque une largeur 2r de la case, donc une
    // fraction 2r / tailleCase de la lumière verticale. Beer-Lambert : transmission = exp(−opacité × Σ2r / tailleCase).
    // Indépendant de la taille de case (largeur masquée / largeur de case), sans plancher artificiel.
    const coef = CONFIG.OMBRE_OPACITE / this.gridCellules.cellSize;

    for (let cx = 0; cx < nx; cx++) {
        let ombreCumulee = 1.0;

        for (let cy = 0; cy < ny; cy++) {
            const idx = cy * nx + cx;

            // La case reçoit la lumière filtrée par les cases AU-DESSUS d'elle seulement : on enregistre la transmission
            // AVANT d'y ajouter l'ombre de ses propres cellules : une cellule ne s'ombre pas elle-même.
            this.ombreCumulee[idx] = ombreCumulee;

            const largeur = largeurs[idx];
            if (largeur > 0) ombreCumulee *= Math.exp(-largeur * coef);
        }
    }
};
