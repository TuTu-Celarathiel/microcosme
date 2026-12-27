// ========================================
// ENVIRONNEMENT — SOURCES HYDROTHERMALES — positions, panache, distribution de l'énergie chimique
//
// Extension de la classe Environnement (Environnement.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS Environnement.js.
// ========================================

/**
 * Sources hydrothermales : la source n°i a une position et une puissance qui ne dépendent QUE de la graine et de i, jamais du
 * nombre de sources (flux aléatoires indépendants de this.rng). Ajouter ou retirer une source (curseur) laisse donc les autres
 * en place. Les positions suivent la suite de la section dorée (décalée par la graine) : bien réparties quel que soit n.
 */
Environnement.prototype.genererSources = function() {
    const c = CONFIG.SOURCES_HYDROTHERMALES;
    const n = this.nombreSources;
    this.sources = [];
    if (n <= 0) return;
    const decalage = creerPRNG((this.graine ^ 0x9E3779B9) >>> 0)();
    const largeurUtile = this.mondeLargeur - 2 * c.MARGE_BORDS;
    for (let i = 0; i < n; i++) {
        const rngI = creerPRNG((this.graine ^ 0x9E3779B9 ^ Math.imul(i + 1, 0x85EBCA6B)) >>> 0);
        const t = (decalage + i * 0.6180339887498949) % 1;
        this.sources.push({
            x: c.MARGE_BORDS + t * largeurUtile,
            y: this.mondeHauteur - c.PROFONDEUR,
            puissance: c.PUISSANCE * (0.7 + 0.6 * rngI()),
            debit: 0                       // énergie réellement distribuée à la dernière frame (pour l'affichage)
        });
    }
};

/** Change le nombre de sources (0 à NOMBRE_MAX). Les sources déjà présentes gardent leur position et leur puissance. */
Environnement.prototype.definirNombreSources = function(n) {
    const max = CONFIG.SOURCES_HYDROTHERMALES.NOMBRE_MAX;
    this.nombreSources = Math.max(0, Math.min(max, Math.floor(+n) || 0));
    this.genererSources();
};

/** Puissance maximale d'une source, intensité réglée par l'utilisateur comprise. */
Environnement.prototype.puissanceEffective = function(source) {
    return source.puissance * this.intensiteSources;
};

/**
 * Proximité d'un point à UNE source : 1 sur l'orifice (au sol), 0 au bord du panache.
 * Le panache est une ellipse étroite (LARGEUR_PANACHE) et haute (RAYON) qui monte de l'orifice ;
 * le sol est une limite : rien n'existe sous l'orifice, donc seule la partie au-dessus compte.
 */
Environnement.prototype.proximitePanache = function(s, x, y) {
    const c = CONFIG.SOURCES_HYDROTHERMALES;
    const nx = (x - s.x) / c.LARGEUR_PANACHE;
    const ny = Math.max(0, s.y - y) / c.RAYON;   // 0 au niveau de l'orifice, 1 en haut du panache
    const d2 = nx * nx + ny * ny;
    return d2 < 1 ? 1 - Math.sqrt(d2) : 0;
};

/** Proximité de la source la plus proche : 1 sur l'orifice, 0 hors du panache. */
Environnement.prototype.proximiteSource = function(x, y) {
    let meilleure = 0;
    for (const s of this.sources) meilleure = Math.max(meilleure, this.proximitePanache(s, x, y));
    return meilleure;
};

/** Source la plus proche dans un rayon donné, ou null. */
Environnement.prototype.sourceLaPlusProche = function(x, y, portee) {
    let meilleure = null, d2min = portee * portee;
    for (const s of this.sources) {
        const dx = x - s.x, dy = y - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < d2min) { d2min = d2; meilleure = s; }
    }
    return meilleure;
};

/**
 * Chaque source distribue son énergie aux cellules chimiosynthétiques à portée, au prorata de
 * (valeur de l'organe × proximité). La part distribuée sature : un seul récepteur n'obtient jamais toute
 * la puissance, et la somme distribuée ne dépasse jamais la puissance de la source.
 */
Environnement.prototype.mettreAJourSources = function() {
    const c = CONFIG.SOURCES_HYDROTHERMALES;
    const R = c.RAYON;
    const recepteurs = this._recepteursSource;
    for (const s of this.sources) {
        s.debit = 0;
        recepteurs.length = 0;
        let W = 0;
        this.gridCellules.forEachNearbyObject(s.x, s.y, (cell) => {
            if (cell.vivante && cell.adn.peutChimiosynthetiser) {
                const w = cell.adn.chimiosynthese * cell.facteurChimio() * this.proximitePanache(s, cell.x, cell.y);
                if (w > 0) { recepteurs.push(cell, w); W += w; }
            }
            return true;
        }, Math.max(R, c.LARGEUR_PANACHE));
        if (W <= 0 || this.intensiteSources <= 0) continue;
        const distribue = this.puissanceEffective(s) * W / (W + c.DEMI_SATURATION);
        for (let i = 0; i < recepteurs.length; i += 2) {
            recepteurs[i].energie += distribue * recepteurs[i + 1] / W;
        }
        s.debit = distribue;
    }
};

/**
 * Énergie par frame qu'une cellule gagnerait en rejoignant le cœur du panache d'une source. La puissance distribuée est
 * P × W / (W + DEMI_SATURATION), partagée au prorata des poids ; W (poids déjà présents) se déduit du débit de la dernière frame.
 */
Environnement.prototype.gainChimioAttendu = function(source, cellule) {
    const c = CONFIG.SOURCES_HYDROTHERMALES;
    const P = this.puissanceEffective(source);
    if (!(P > 0) || this.intensiteSources <= 0) return 0;
    const w = cellule.adn.chimiosynthese * cellule.facteurChimio();   // proximité maximale (cœur du panache) = 1
    const debit = Math.min(source.debit || 0, P * 0.999999);
    const W = c.DEMI_SATURATION * debit / (P - debit);
    return P * w / (W + w + c.DEMI_SATURATION);
};

/**
 * Pose quelques cellules chimiosynthétiques au pied de chaque source. Sans cela, la niche des sources
 * est presque jamais colonisée : les algues vivent près de la surface, loin du fond.
 */
Environnement.prototype.semerChimiosynthetiques = function() {
    const parSource = CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE;
    if (!parSource || parSource <= 0) return;
    const R = CONFIG.SOURCES_HYDROTHERMALES.RAYON;
    const L = CONFIG.SOURCES_HYDROTHERMALES.LARGEUR_PANACHE;
    for (const source of this.sources) {
        for (let k = 0; k < parSource; k++) {
            const modele = new Cellule(0, 0, null, this.rng).adn;
            const adn = Object.assign({}, modele, {
                peutPhotosynthetiser: false, photosynthetise: 0,
                peutChimiosynthetiser: true, chimiosynthese: CONFIG.VALEURS_UNLOCK.default_chimiosynthese,
            });
            const x = source.x + (this.rng() - 0.5) * L;
            const y = Math.min(this.mondeHauteur - 12, source.y - this.rng() * R * 0.3);
            const cellule = new Cellule(x, y, adn, this.rng);
            this.cellules.push(cellule);
            this.gridCellules.insert(cellule);
        }
    }
};
