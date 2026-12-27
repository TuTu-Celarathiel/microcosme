// ========================================
// ENVIRONNEMENT — RESSOURCES — sédiments (pluie, tempêtes, cascade), cadavres et recyclage des cellules mortes
//
// Extension de la classe Environnement (Environnement.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS Environnement.js.
// ========================================

Environnement.prototype.ajouterSediments = function(x, y, energie, rayon) {
    // Plafond global (CONFIG.MAX_SEDIMENT_TOTAL) : au-delà, la valeur est ajoutée à un sédiment voisin au lieu d'en créer un
    // nouveau (rien ne se perd). MAX_SEDIMENT_ECRAN, lui, ne borne que la pluie et la cascade.
    if (this.sediments.length >= CONFIG.MAX_SEDIMENT_TOTAL) {
        let hote = null, d2min = Infinity;
        this.gridSediments.forEachNearbyObject(x, y, (n) => {
            if (n.valeur <= 0) return true;
            const dx = n.x - x, dy = n.y - y, d2 = dx * dx + dy * dy;
            if (d2 < d2min) { d2min = d2; hote = n; }
            return true;
        }, 60);
        if (!hote) hote = this._dernierSedimentVivant();
        if (hote) {
            // Le rayon suit la valeur (surface proportionnelle à la valeur, quelle que soit la convention de l'hôte)
            const apres = hote.valeur + energie;
            if (hote.rayon > 0) hote.rayon *= Math.sqrt(apres / hote.valeur);
            hote.valeur = apres;
            return;
        }
    }
    const n = {
        x: x,
        y: y,
        valeur: energie,
        rayon: rayon,
        vitesseX: (this.rng() - 0.5) * 0.5,
        vitesseY: this.rng() * 0.5 + 0.2,
        auFond: false
    };
    this.sediments.push(n);
    this.gridSediments.insert(n, n.x, n.y);
};

/** Dernier sédiment encore présent (valeur > 0), ou null : repli du plafond quand aucun voisin n'est à portée. */
Environnement.prototype._dernierSedimentVivant = function() {
    for (let i = this.sediments.length - 1; i >= 0; i--) if (this.sediments[i].valeur > 0) return this.sediments[i];
    return null;
};

Environnement.prototype.genererSediments = function() {
    // Régime de fond : manuel (crachin constant, réglé par le slider) ou
    // auto (pulses de tempêtes/pluies, le slider fixe alors l'intensité "hors tempête")
    const chanceEffective = this.modeSediment === 'auto'
        ? this.calculerChanceSedimentAuto()
        : this.chanceSediment;

    if (chanceEffective > 0 && this.sediments.length < CONFIG.MAX_SEDIMENT_ECRAN
        && this.rng() < chanceEffective) {
        this.ajouterSediments(this.rng() * this.mondeLargeur, 0, CONFIG.VALEUR_SEDIMENT, 1);
    }

    // Cascade : point chaud localisé et indépendant, se superpose au régime de fond
    if (this.cascadeActive) {
        this.genererCascade();
    }
};

/**
 * Mode auto : alterne entre calme (quasi rien ne tombe) et tempêtes (pulses
 * intenses et groupés dans le temps) — imite la sédimentation épisodique
 * réelle (crues, blooms qui sédimentent en masse) plutôt qu'un flux constant.
 */
Environnement.prototype.calculerChanceSedimentAuto = function() {
    const cfg = CONFIG.CYCLE_SEDIMENT_AUTO;

    if (this.tempeteRestante > 0) {
        this.tempeteRestante--;
        if (this.tempeteRestante <= 0) this.sedimentEnTempete = false;
        return this.chanceSediment * cfg.INTENSITE_TEMPETE_MULT;
    }

    if (this.rng() < cfg.CHANCE_TEMPETE_PAR_FRAME) {
        this.sedimentEnTempete = true;
        this.tempeteRestante = cfg.DUREE_TEMPETE_MIN
            + Math.floor(this.rng() * (cfg.DUREE_TEMPETE_MAX - cfg.DUREE_TEMPETE_MIN));
    }

    return this.chanceSediment * cfg.INTENSITE_CALME_MULT;
};

/**
 * Cascade : source ponctuelle (embouchure / upwelling) qui dérive lentement
 * en x sur une sinusoïde — jamais de téléportation, force les filtreurs à
 * suivre/migrer plutôt que de camper indéfiniment au même endroit.
 */
Environnement.prototype.genererCascade = function() {
    const cfg = CONFIG.CASCADE;

    this.cascadeX = this.mondeLargeur / 2
        + Math.sin(this.cycle * cfg.VITESSE_DERIVE) * this.mondeLargeur * cfg.AMPLITUDE_DERIVE;

    if (this.sediments.length >= CONFIG.MAX_SEDIMENT_ECRAN) return;

    if (this.rng() < cfg.CHANCE_PAR_FRAME) {
        const x = this.cascadeX + (this.rng() - 0.5) * cfg.LARGEUR;
        this.ajouterSediments(
            Math.max(0, Math.min(this.mondeLargeur, x)),
            0,
            CONFIG.VALEUR_SEDIMENT * cfg.VALEUR_MULT,
            1.3
        );
    }
};

Environnement.prototype.mettreAJourSediments = function() {
    const gravite = CONFIG.GRAVITE_PARTICULES * this.facteurGravite;
    const resistance = CONFIG.RESISTANCE_EAU_PARTICULES;
    const limiteY = this.mondeHauteur - 10;

    // Courant marin : orthogonal au mode de génération (manuel/auto/cascade), il agit sur tous les
    // sédiments. En suspension, l'eau les emporte ; posés au fond, ils décollent là où la vitesse
    // locale dépasse le seuil d'érosion (puis se redéposent plus loin, là où l'écoulement est faible).
    const courantActif = this.courant > 0;
    const cfgC = CONFIG.COURANT;
    const { VITESSE_EJECTION_MIN: vMin, VITESSE_EJECTION_MAX: vMax, SEUIL_EROSION: seuilErosion } = cfgC;
    const v = _courantTmp;

    // Compactage en place (écriture à l'indice `w`) : évite un splice O(n) par sédiment expiré
    const sed = this.sediments;
    let w = 0;
    for (let i = 0; i < sed.length; i++) {
        const n = sed[i];
        const oldX = n.x;
        const oldY = n.y;

        if (courantActif) {
            this.vitesseCourant(n.x, n.y, v);
            if (n.auFond) {
                // Érosion : la chance croît avec l'excès de vitesse sur le seuil (plafonnée à ×3)
                const excesRelatif = (Math.abs(v.x) - seuilErosion) / seuilErosion;
                if (excesRelatif > 0
                    && this.rng() < cfgC.CHANCE_EROSION * Math.min(3, excesRelatif)) {
                    n.auFond = false;
                    n.vitesseX = 0;
                    n.vitesseY = -(vMin + this.rng() * (vMax - vMin));
                }
            }
        }

        if (!n.auFond) {
            n.vitesseY += gravite;
            n.vitesseX *= resistance;
            n.vitesseY *= resistance;
            n.x += n.vitesseX;
            n.y += n.vitesseY;
            if (courantActif) {
                n.x += v.x * cfgC.COUPLAGE_SEDIMENT;
                n.y += v.y * cfgC.COUPLAGE_SEDIMENT;
                if (n.y < 0) n.y = 0;   // une remontée ne fait pas sortir le sédiment par la surface
            }

            if (n.x < 2) n.x = 2;
            if (n.x > this.mondeLargeur - 2) n.x = this.mondeLargeur - 2;
            
            if (n.y >= limiteY) {
                n.y = limiteY;
                n.auFond = true;
            }
        }
        
        // Même vitesse en chute et posé au fond. Si TAUX_DECOMPOSITION_SEDIMENT > 0 : loi proportionnelle (valeur × taux, comme une
        // dégradation microbienne) ; sinon perte constante VITESSE_DECOMPOSITION_SEDIMENT.
        const tauxProp = CONFIG.TAUX_DECOMPOSITION_SEDIMENT;
        const valeurAvant = n.valeur;
        if (tauxProp > 0) {
            n.valeur -= n.valeur * tauxProp;
            if (n.valeur < CONFIG.SEDIMENT_VALEUR_NEGLIGEABLE) n.valeur = 0;   // dissipé : sans seuil, la loi proportionnelle ne finit jamais
        } else {
            n.valeur -= CONFIG.VITESSE_DECOMPOSITION_SEDIMENT;
        }
        this.libererAzoteDecomposition(n.x, n.y, valeurAvant - Math.max(0, n.valeur));   // la matière dégradée libère de l'azote dans l'eau
        
        if (n.x !== oldX || n.y !== oldY) {
            this.gridSediments.update(n, n.x, n.y);
        }
    
        if (n.valeur <= 0) {
            this.gridSediments.remove(n);
        } else {
            sed[w++] = n;
        }
    }
    sed.length = w;
};

/** Retire les sédiments absorbés (valeur = 0) de this.sediments, en un seul passage. */
Environnement.prototype.compacterSediments = function() {
    if (!this.sedimentsAbsorbes) return;
    this.sedimentsAbsorbes = false;
    const sed = this.sediments;
    let w = 0;
    for (let i = 0; i < sed.length; i++) {
        if (sed[i].valeur > 0) sed[w++] = sed[i];
    }
    sed.length = w;
};

Environnement.prototype._prochainDelai = function() {
    const C = CONFIG.CADAVRE;
    return C.PREMIER_DELAI_MIN + Math.floor(this.rng() * C.PREMIER_DELAI_ALEA);
};

/**
 * Transforme `total` de biomasse en sédiments au point (x, y) ; rien n'est perdu : la somme des valeurs créées vaut exactement `total`.
 *   - total >= VALEUR_MINIMALE_CADAVRE : n sédiments d'au moins cette valeur chacun (n = `nombre` demandé, réduit si besoin) ;
 *   - total <  VALEUR_MINIMALE_CADAVRE : un seul sédiment (poussière), plutôt que de faire disparaître cette énergie.
 * `dispersionX/Y` : étalement aléatoire autour du point (0 = tous au même endroit, sans tirage dans le générateur).
 */
Environnement.prototype._creerSedimentsDepuisBiomasse = function(x, y, total, nombre, dispersionX, dispersionY) {
    if (!(total > 0)) return;
    const MIN = CONFIG.VALEUR_MINIMALE_CADAVRE;
    let n = Math.max(1, Math.floor(nombre));
    if (total / n < MIN) n = Math.max(1, Math.floor(total / MIN));   // jamais de sédiment sous le minimum (sauf si le total lui-même y est)
    const valeur = total / n;
    // Mêmes bornes que mettreAJourSediments (x dans [2, largeur − 2], y dans [0, hauteur − 10]) : sans recadrage, un cadavre posé
    // contre un mur éjectait des sédiments hors du monde pendant une frame. Le recadrage vient APRÈS les tirages : le nombre de
    // tirages dans le générateur ne change pas.
    const xMax = this.mondeLargeur - 2, yMax = this.mondeHauteur - 10;
    for (let j = 0; j < n; j++) {
        const sx = dispersionX ? x + (this.rng() - 0.5) * dispersionX : x;
        const sy = dispersionY ? y + (this.rng() - 0.5) * dispersionY : y;
        this.ajouterSediments(
            Math.max(2, Math.min(xMax, sx)),
            Math.max(0, Math.min(yMax, sy)),
            valeur,
            Math.sqrt(Math.max(1, valeur) / Math.PI)
        );
    }
};

Environnement.prototype.mettreAJourCadavres = function() {
    const gravite = CONFIG.GRAVITE_PARTICULES * this.facteurGravite;
    const resistance = CONFIG.RESISTANCE_EAU_PARTICULES;
    const limiteY = this.mondeHauteur - 10;
    const CAD = CONFIG.CADAVRE;
    
    const VALEUR_MIN_POUR_EXTRAIT = CONFIG.VALEUR_MINIMALE_CADAVRE;
    const courantActif = this.courant > 0;
    const couplageCadavre = CONFIG.COURANT.COUPLAGE_CADAVRE;
    const v = _courantTmp;

    // Compactage en place (écriture à l'indice `w`) : évite un splice par cadavre décomposé
    const cads = this.cadavres;
    let w = 0;
    for (let i = 0; i < cads.length; i++) {
        const cad = cads[i];

        if (!cad.auFond) {
            cad.vitesseY += gravite;
            cad.vitesseX *= resistance;
            cad.vitesseY *= resistance;
            cad.x += cad.vitesseX;
            cad.y += cad.vitesseY;
            if (courantActif) {
                this.vitesseCourant(cad.x, cad.y, v);
                cad.x += v.x * couplageCadavre;
                cad.y += v.y * couplageCadavre;
                if (cad.y < 0) cad.y = 0;
            }

            if (cad.x < 2) cad.x = 2;
            if (cad.x > this.mondeLargeur - 2) cad.x = this.mondeLargeur - 2;
            if (cad.y >= limiteY) { 
                cad.y = limiteY; 
                cad.auFond = true; 
            }
        } else {
            // Accélération plafonnée : sans plafond la vitesse dépasserait 1 et la biomasse deviendrait négative (énergie créée)
            cad.vitesseDecomposition = Math.min(CAD.VITESSE_MAX, cad.vitesseDecomposition * CAD.ACCELERATION_AU_FOND);
        }

        this.gridCadavres.update(cad, cad.x, cad.y);
        
        const perteCeTick = cad.biomasseRestante * cad.vitesseDecomposition;
        cad.biomasseRestante -= perteCeTick;
        cad.biomasseAccumulee += perteCeTick;
        this.libererAzoteDecomposition(cad.x, cad.y, perteCeTick);
        cad.rayon = Math.sqrt(Math.max(0, cad.biomasseRestante) / Math.PI);
        cad.prochainEjection--;

        if (cad.prochainEjection <= 0 && cad.biomasseAccumulee >= VALEUR_MIN_POUR_EXTRAIT) {
            // Facteur de concentration et part libérée : tirés dans cet ordre (reproductibilité)
            const facteurConcentration = CAD.CONCENTRATION_MIN + this.rng() * CAD.CONCENTRATION_ALEA;
            const pourcentageLibre = CAD.FRACTION_LIBEREE_MIN + this.rng() * (1 - CAD.FRACTION_LIBEREE_MIN);

            // Si la part tirée tombe sous la valeur minimale d'un sédiment, on libère tout l'accumulé (qui, lui, la dépasse)
            let biomasseALiberer = cad.biomasseAccumulee * pourcentageLibre;
            if (biomasseALiberer < VALEUR_MIN_POUR_EXTRAIT) biomasseALiberer = cad.biomasseAccumulee;

            // Nombre « standard » de sédiments (valeur sédiment normale), réduit par le facteur de concentration ;
            // _creerSedimentsDepuisBiomasse le réduit encore si chaque sédiment tombait sous la valeur minimale
            const nombreStandard = Math.max(1, Math.floor(biomasseALiberer / CONFIG.VALEUR_SEDIMENT));
            const nombre = Math.max(1, Math.floor(nombreStandard * facteurConcentration));
            this._creerSedimentsDepuisBiomasse(cad.x, cad.y, biomasseALiberer, nombre, CAD.DISPERSION_X, CAD.DISPERSION_Y);

            // Soustraire seulement ce qui a été libéré
            cad.biomasseAccumulee -= biomasseALiberer;

            cad.prochainEjection = CAD.DELAI_MIN + Math.floor(this.rng() * CAD.DELAI_ALEA);
        }

        if (cad.biomasseRestante <= VALEUR_MIN_POUR_EXTRAIT) {
            // Le cadavre est épuisé : tout ce qu'il reste (biomasse accumulée ET résidu de biomasse) est rendu au monde en sédiments.
            // Même le résidu (jusqu'à VALEUR_MINIMALE_CADAVRE) et un accumulé trop petit redeviennent sédiments : rien ne disparaît.
            const total = cad.biomasseAccumulee + Math.max(0, cad.biomasseRestante);
            if (total > 0) {
                const facteurFinal = CAD.CONCENTRATION_FINALE_MIN + this.rng() * CAD.CONCENTRATION_FINALE_ALEA;
                const nombre = Math.max(1, Math.floor((total / CONFIG.VALEUR_SEDIMENT) * facteurFinal));
                this._creerSedimentsDepuisBiomasse(cad.x, cad.y, total, nombre, 0, 0);
            }
            cad.biomasseAccumulee = 0;
            cad.biomasseRestante = 0;
            this.gridCadavres.remove(cad);
        } else {
            cads[w++] = cad;
        }
    }
    cads.length = w;
};

Environnement.prototype.recyclerCellulesMortes = function() {
    const empecherSediment = this.options && this.options.pasDeSedimentMort;

    // Compactage en place (écriture à l'indice `w`) : évite un splice O(n) par cellule morte
    const cells = this.cellules;
    let w = 0;
    for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (!c.vivante) {
            const cause = c.causeMort || 'invalide';
            this.morts[cause] = (this.morts[cause] || 0) + 1;
            // Une proie tuée et digérée par un prédateur (updatePredation, CelluleNutrition.js)
            // a déjà été intégralement consommée sur place, avec excrétion de la fraction non
            // digérée en sédiment — elle ne doit PAS en plus générer un cadavre complet, sous
            // peine de dupliquer sa biomasse (une part digérée par le prédateur, la totalité qui
            // réapparaît quand même comme cadavre).
            if (!empecherSediment && !c.mangeeParPredateur) {
                const biomasse = c.calculerBiomasseMort();
                if (biomasse >= CONFIG.VALEUR_MINIMALE_CADAVRE) {
                    
                    // UN SEUL CADAVRE avec TOUTE la biomasse (PAS de concentration ici)
                    const rayon = Math.sqrt(biomasse / Math.PI);
                    const cadavre = {
                        x: c.x,
                        y: c.y,
                        vitesseX: (this.rng() - 0.5) * 0.3,
                        vitesseY: 0,
                        auFond: false,
                        biomasseRestante: biomasse,
                        biomasseInitiale: biomasse,   // sert au rendu (fraîcheur du cadavre)
                        biomasseAccumulee: 0,
                        vitesseDecomposition: Math.min(CONFIG.CADAVRE.VITESSE_MAX, CONFIG.VITESSE_DECOMPOSITION_CADAVRE_BASE / c.adn.taille),
                        prochainEjection: this._prochainDelai(),
                        rayon: rayon,
                    };
                    this.cadavres.push(cadavre);
                    this.gridCadavres.insert(cadavre, cadavre.x, cadavre.y);
                } else if (biomasse > 0) {
                    // Trop petit pour un cadavre : la biomasse devient directement un sédiment (elle ne disparaît pas)
                    this._creerSedimentsDepuisBiomasse(c.x, c.y, biomasse, 1, 0, 0);
                }
            }

        } else {
            cells[w++] = c;
        }
    }
    cells.length = w;
};
