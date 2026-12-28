// ========================================
// ENVIRONNEMENT — AZOTE — champ de concentration dissoute (un nombre par case de 20 px, même grille que l'ombrage)
//
// Extension de la classe Environnement (Environnement.js). À charger APRÈS Environnement.js.
//
// La photosynthèse le consomme (prendreAzote) : là où il manque, les algues produisent moins.
// Aucun tirage aléatoire (ni this.rng) : les remontées ne dépendent que de la graine et du cycle.
//
// Origine :
//   - réserve profonde : la rangée du bas est rappelée vers CONCENTRATION_FOND (la surface démarre appauvrie) ;
//   - sources hydrothermales : injection à l'orifice ; cascade : injection en surface à son point d'arrivée ;
//   - remontées : colonnes d'eau profonde temporaires et mobiles ;
//   - décomposition : les sédiments (dont ceux issus des cadavres) qui se dégradent libèrent RATIO_AZOTE_BIOMASSE × la valeur perdue.
// Devenir : transporté par le courant (advection amont conservative), mélangé (diffusion), perdu lentement (dénitrification).
// Parois fermées : rien ne sort par les bords.
// ========================================

// Tampon réutilisé pour le transport (jamais conservé d'une frame à l'autre : hors snapshot)
const _azoteTampon = { champ: new Float32Array(0) };
const _azoteVitesse = { x: 0, y: 0 };

/** (Re)crée le champ à son profil de départ : eau de surface appauvrie, réserve profonde au fond. Appelé par init(). */
Environnement.prototype.initialiserAzote = function() {
    const nx = this.gridCellules.nbCasesX, ny = this.gridCellules.nbCasesY;
    if (!this.azote || this.azote.length !== nx * ny) this.azote = new Float32Array(nx * ny);
    const cfg = CONFIG.AZOTE;
    if (cfg.ACTIF) {
        const r = cfg.RATIO_SURFACE_INITIAL, fond = cfg.CONCENTRATION_FOND * this.intensiteAzote;
        for (let cy = 0; cy < ny; cy++) {
            const t = (cy + 0.5) / ny;
            const valeur = fond * (r + (1 - r) * t * t);
            for (let cx = 0; cx < nx; cx++) this.azote[cy * nx + cx] = valeur;
        }
    } else {
        this.azote.fill(0);
    }
    this.azoteVersion++;
};

/** Part (0 à 1) de la photosynthèse possible en (x, y), compte tenu de l'azote disponible. */
Environnement.prototype.facteurAzote = function(x, y) {
    if (!CONFIG.AZOTE.ACTIF) return 1;
    const n = this.azote[this._caseAzote(x, y)];
    return n / (n + CONFIG.AZOTE.DEMI_SATURATION);
};

Environnement.prototype._caseAzote = function(x, y) {
    const g = this.gridCellules;
    const cx = Math.max(0, Math.min(g.nbCasesX - 1, Math.floor(x / g.cellSize)));
    const cy = Math.max(0, Math.min(g.nbCasesY - 1, Math.floor(y / g.cellSize)));
    return cy * g.nbCasesX + cx;
};

/** Intérêt d'un lieu pour une algue : la lumière, réduite là où l'azote manque. */
Environnement.prototype.qualitePhoto = function(x, y) {
    return this.getLuminosite(x, y) * this.facteurAzote(x, y);
};

/** Une algue en (x, y) aurait produit `gain` sans limite : prélève l'azote et retourne l'énergie réellement produite. */
Environnement.prototype.prendreAzote = function(x, y, gain) {
    const cfg = CONFIG.AZOTE;
    if (!cfg.ACTIF || !(gain > 0)) return gain;
    const i = this._caseAzote(x, y), n = this.azote[i];
    let produit = gain * n / (n + cfg.DEMI_SATURATION);
    const besoin = produit * cfg.CONSOMMATION;
    if (besoin > n) produit *= n / besoin;
    this.azote[i] = Math.max(0, n - produit * cfg.CONSOMMATION);
    return produit;
};

/** Les remontées actives à ce cycle : position et force (0 à 1). Décalées pour ne pas naître ensemble. */
Environnement.prototype.remonteesAzote = function() {
    const cfg = CONFIG.AZOTE, liste = [];
    for (let k = 0; k < cfg.REMONTEES; k++) {
        const t = this.cycle + k * cfg.REMONTEE_DUREE / cfg.REMONTEES;
        const numero = Math.floor(t / cfg.REMONTEE_DUREE), age = t / cfg.REMONTEE_DUREE - numero;
        const h = creerPRNG((this.graine ^ Math.imul(numero * 16 + k + 1, 0x9E3779B1)) >>> 0);
        const depart = h() * this.mondeLargeur, sens = h() < 0.5 ? -1 : 1;
        const x = Math.max(0, Math.min(this.mondeLargeur - 1, depart + sens * age * cfg.REMONTEE_DERIVE));
        liste.push({ x, force: Math.sin(Math.PI * age) });
    }
    return liste;
};

/** Ajoute `quantite` d'azote dans la case qui contient (x, y). Sans effet si l'azote est désactivé. */
Environnement.prototype.ajouterAzote = function(x, y, quantite) {
    if (!CONFIG.AZOTE.ACTIF || !(quantite > 0)) return;
    const g = this.gridCellules;
    let cx = Math.floor(x / g.cellSize), cy = Math.floor(y / g.cellSize);
    cx = cx < 0 ? 0 : cx >= g.nbCasesX ? g.nbCasesX - 1 : cx;
    cy = cy < 0 ? 0 : cy >= g.nbCasesY ? g.nbCasesY - 1 : cy;
    this.azote[cy * g.nbCasesX + cx] += quantite;
};

/** Azote libéré par une décomposition de `perte` (biomasse ou valeur de sédiment) en (x, y). */
Environnement.prototype.libererAzoteDecomposition = function(x, y, perte) {
    this.ajouterAzote(x, y, perte * CONFIG.AZOTE.RATIO_AZOTE_BIOMASSE);
};

/** Total, moyenne par case et maximum du champ (statistiques et interface). */
Environnement.prototype.resumeAzote = function() {
    let total = 0, max = 0;
    for (let i = 0; i < this.azote.length; i++) { const v = this.azote[i]; total += v; if (v > max) max = v; }
    return { total, moyen: this.azote.length ? total / this.azote.length : 0, max };
};

/** Une étape par frame : apports (sources, cascade) chaque frame, transport et pertes toutes les INTERVALLE_FRAMES. */
Environnement.prototype.mettreAJourAzote = function() {
    const cfg = CONFIG.AZOTE;
    if (!cfg.ACTIF) return;
    const g = this.gridCellules;

    // Apports continus d'azote NEUF : les seuls réglés par le curseur (intensiteAzote), avec la réserve du fond.
    // Le recyclage (excrétion, décomposition) rend ce qui existe déjà et ne dépend pas du curseur.
    const neuf = this.intensiteAzote;
    const intensiteSrc = this.intensiteSources;
    if (intensiteSrc > 0 && cfg.EMISSION_SOURCE > 0) {
        const ref = CONFIG.SOURCES_HYDROTHERMALES.PUISSANCE || 1;
        for (const s of this.sources) this.ajouterAzote(s.x, s.y, cfg.EMISSION_SOURCE * (s.puissance / ref) * intensiteSrc * neuf);
    }
    if (this.cascadeActive) this.ajouterAzote(this.cascadeX, 0, cfg.APPORT_CASCADE * neuf);

    const ny0 = g.nbCasesY;
    for (const r of this.remonteesAzote()) {
        const parCase = cfg.REMONTEE_DEBIT * r.force * neuf / ny0;
        for (let cy = 0; cy < ny0; cy++) {   // colonne de trois cases de large, plus faible sur les côtés
            const y = (cy + 0.5) * g.cellSize;
            this.ajouterAzote(r.x, y, parCase * 0.5);
            this.ajouterAzote(r.x - g.cellSize, y, parCase * 0.25);
            this.ajouterAzote(r.x + g.cellSize, y, parCase * 0.25);
        }
    }

    const dt = Math.max(1, Math.floor(cfg.INTERVALLE_FRAMES));
    if (this.cycle % dt !== 0) return;

    const nx = g.nbCasesX, ny = g.nbCasesY, n = nx * ny, cs = g.cellSize;
    const c = this.azote;
    if (_azoteTampon.champ.length < n) _azoteTampon.champ = new Float32Array(n);
    const d = _azoteTampon.champ;

    // 1. Advection par le courant : flux amont aux faces entre cases, conservatif (ce qui part d'une case arrive dans l'autre)
    // Sous-pas : par fort courant, le flux d'une face dépasserait la limite de stabilité (0,25 case) et serait tronqué
    const fluxMax = this.courant * CONFIG.COURANT.VITESSE_MAX * cfg.VITESSE_TRANSPORT * dt / cs;
    const sousPas = Math.max(1, Math.ceil(fluxMax / 0.25)), h = dt / sousPas;
    for (let pas = 0; this.courant > 0 && pas < sousPas; pas++) {
        d.fill(0, 0, n);
        const v = _azoteVitesse;
        for (let cy = 0; cy < ny; cy++) {
            for (let cx = 0; cx < nx; cx++) {
                const i = cy * nx + cx;
                if (cx < nx - 1) {   // face à droite
                    this.vitesseCourant((cx + 1) * cs, (cy + 0.5) * cs, v);
                    let f = v.x * cfg.VITESSE_TRANSPORT * h / cs;
                    if (f > 0) { f = Math.min(f, 0.25); const q = c[i] * f; d[i] -= q; d[i + 1] += q; }
                    else if (f < 0) { f = Math.min(-f, 0.25); const q = c[i + 1] * f; d[i + 1] -= q; d[i] += q; }
                }
                if (cy < ny - 1) {   // face en dessous
                    this.vitesseCourant((cx + 0.5) * cs, (cy + 1) * cs, v);
                    let f = v.y * cfg.VITESSE_TRANSPORT * h / cs;
                    if (f > 0) { f = Math.min(f, 0.25); const q = c[i] * f; d[i] -= q; d[i + nx] += q; }
                    else if (f < 0) { f = Math.min(-f, 0.25); const q = c[i + nx] * f; d[i + nx] -= q; d[i] += q; }
                }
            }
        }
        for (let i = 0; i < n; i++) c[i] += d[i];
    }

    // 2. Diffusion (mélange), conservative : échange proportionnel à l'écart entre cases voisines
    const alpha = Math.min(0.2, cfg.DIFFUSION * dt / (cs * cs));
    if (alpha > 0) {
        d.fill(0, 0, n);
        for (let cy = 0; cy < ny; cy++) {
            for (let cx = 0; cx < nx; cx++) {
                const i = cy * nx + cx;
                if (cx < nx - 1) { const q = alpha * (c[i] - c[i + 1]); d[i] -= q; d[i + 1] += q; }
                if (cy < ny - 1) { const q = alpha * (c[i] - c[i + nx]); d[i] -= q; d[i + nx] += q; }
            }
        }
        for (let i = 0; i < n; i++) c[i] += d[i];
    }

    // 3. Pertes (dénitrification), proportionnelles à la concentration
    if (cfg.TAUX_PERTE > 0) {
        const k = Math.exp(-cfg.TAUX_PERTE * dt);
        for (let i = 0; i < n; i++) c[i] *= k;
    }

    // 4. Réserve profonde : la rangée du bas est rappelée vers la concentration du fond
    if (cfg.RAPPEL_FOND > 0) {
        const part = 1 - Math.pow(1 - Math.min(1, cfg.RAPPEL_FOND), dt);
        const fond = cfg.CONCENTRATION_FOND * this.intensiteAzote;
        for (let cx = 0, i = (ny - 1) * nx; cx < nx; cx++, i++) c[i] += (fond - c[i]) * part;
    }

    this.azoteVersion++;
};
