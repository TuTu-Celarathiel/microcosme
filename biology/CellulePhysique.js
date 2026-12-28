// ========================================
// CELLULE PHYSIQUE — gravité, collisions, vortex, mouvement
// Ajouté sur le prototype de Cellule
// ========================================

Cellule.prototype.updatePhysique = function(environnement) {
    const masse = Math.pow(this.tailleActuelle / CONFIG.VALEURS_UNLOCK.default_taille, 3) * CONFIG.COEFF_MASSE_TAILLE;
    // `??` et non `||` : gravité 0 % (curseur à 0) = aucune gravité, pas 100 %
    const forceGravite = masse * CONFIG.FACTEUR_GRAVITE_BASE * (environnement.facteurGravite ?? 1);

    let forceFlottaison = CONFIG.FLOTTABILITE_BASE;

    if (this.adn.peutVacuoles && this.adn.vacuoles > 0) {
        const penaliteTaille = Math.pow(this.tailleActuelle / CONFIG.TAILLE_REFERENCE_FLOTTAISON, 0.8);
        forceFlottaison = (this.adn.vacuoles * masse * 0.08) / penaliteTaille;
    }


    // Poids ajouté par certains organes (l'armure) : agit sur la gravité, donc avec ou sans vacuoles
    // La poussée d'Archimède est proportionnelle à la gravité, comme le poids (inchangé à la gravité par défaut)
    forceFlottaison *= (environnement.facteurGravite ?? 1) / CONFIG.FACTEUR_GRAVITE_DEFAUT;
    const forceNetteVerticale = forceGravite * this._facteurOrgane('facteurPoids') - forceFlottaison;
    this.vitesseVerticaleCourante += forceNetteVerticale;
    this.vitesseVerticaleCourante *= CELLULE_CONSTANTS.VITESSE_VERTICALE_DAMPING;
    this.y += this.vitesseVerticaleCourante;

    // Courant marin : l'eau emporte la cellule (Environnement.mettreAJourCellules note son déplacement)
    environnement.appliquerCourantCellule(this);
};

Cellule.prototype.updateCollisions = function(environnement) {
    let collisionCount = 0;

    // Asymétrique par design : seule "this" est repoussée, "autre" sera traité à son propre tour de boucle.
    // La grille ne présente que les cellules dont le disque touche celui de "this" (distance < somme des tailles).
    environnement.gridCellules.forEachEnContact(this.x, this.y, this.tailleActuelle, (autre) => {
        if (autre !== this && autre.vivante) {
            const dxA = autre.x - this.x, dyA = autre.y - this.y;
            const distanceMin = this.tailleActuelle + autre.tailleActuelle;
            const d2 = dxA * dxA + dyA * dyA;
            // Rejet rapide sans racine carrée : la grande majorité des voisins de la grille ne se touchent pas
            if (d2 >= distanceMin * distanceMin) return true;
            const dist = Math.sqrt(d2);

            if (dist <= CELLULE_CONSTANTS.MIN_DISTANCE_CHECK) {
                // Cellules (quasi) confondues : l'angle de répulsion est indéfini, elles ne se sépareraient jamais.
                // Petit décalage aléatoire (via le rng de la simulation : reproductible), sauf si un prédateur
                // peut traverser sa proie.
                const peutTraverser = this.peutAvaler(autre);
                if (!peutTraverser) {
                    const a = this.rng() * Math.PI * 2;
                    this.x += Math.cos(a) * 0.5;
                    this.y += Math.sin(a) * 0.5;
                }
                return true;
            }

            // Taille APPARENTE (armure comprise), comme pour manger (updatePredation) et chasser (rechercherProie) :
            // un prédateur ne traverse que les proies qu'il peut réellement manger ; une proie armurée le repousse.
            if (this.peutAvaler(autre)) {
                return true;
            }

            // Repoussée le long de l'axe autre → this, d'une part du chevauchement proportionnelle à la taille de l'autre.
            // (cos/sin de l'angle = dxA/dist, dyA/dist : on évite atan2/cos/sin, et masseTotale == distanceMin)
            const facteur = (distanceMin - dist) * (autre.tailleActuelle / distanceMin) / dist;
            this.x -= dxA * facteur;
            this.y -= dyA * facteur;

            collisionCount++;
            if (collisionCount >= CELLULE_CONSTANTS.MAX_COLLISION_CHECKS) {
                return false;
            }
        }
        return true;
    });
};

Cellule.prototype.updateBordures = function(environnement) {
    if (this.y < CELLULE_CONSTANTS.MARGIN_TOP) {
        this.y = CELLULE_CONSTANTS.MARGIN_TOP;
        this.vitesseVerticaleCourante = Math.max(0, this.vitesseVerticaleCourante);
    }
    if (this.y > environnement.mondeHauteur - CELLULE_CONSTANTS.MARGIN_BOTTOM) {
        this.y = environnement.mondeHauteur - CELLULE_CONSTANTS.MARGIN_BOTTOM;
        this.vitesseVerticaleCourante = 0;
    }

    // Taille ACTUELLE (celle des collisions et du dessin), pas la taille génétique : une cellule amaigrie ne reste pas à distance du mur
    const r = this.tailleActuelle;
    if (this.x < r) {
        this.x = r;
    }
    if (this.x > environnement.mondeLargeur - r) {
        this.x = environnement.mondeLargeur - r;
    }
};

Cellule.prototype.updateComportement = function(environnement) {
    if (this.engloutissement) return; // immobile pendant l'engloutissement
    this.framesSinceLastSearch++;

    // D'abord, vérifier s'il y a un danger immédiat
    const stadeNage = stadeFlagelle(this.adn);
    // CHOIX DE CONCEPTION : fuir demande plusieurs conditions (nager assez bien ET percevoir le prédateur, par la vue ou
    // l'odorat). Une proie qui ne les réunit pas peut foncer sur son chasseur : des fuites rares sont donc normales.
    // La fuite agit surtout AVANT le contact ; un engloutissement commencé est très rarement rompu.
    // Fuir demande la nage dirigée, ou un œil au moins en coupe qui permet à un nageur au hasard de s'écarter
    const peutFuir = stadeNage === 3 || (stadeNage === 2 && stadeVue(this.adn) >= 2);
    const predateur = peutFuir ? this.detecterPredateur(environnement) || this.flairerPredateur(environnement) : null;   // inutile de scanner si la cellule ne peut pas bouger

    if (predateur) {
        // Mode FUITE - priorité absolue !
        const xFuite = this.x, yFuite = this.y;
        this.fuirPredateur(predateur, environnement);
        this.devierAuFlair(predateur, xFuite, yFuite, environnement);
        this.facturerNage(xFuite, yFuite);
        this.estEnFuite = true;
        this.cible = null;
        this.framesSinceLastSearch = 0;
        return;
    }
    
    this.estEnFuite = false;

    // Cible périmée (sédiment absorbé ou dissous, proie avalée, cadavre épuisé) : on l'oublie tout de suite et on en cherche
    // une autre à cette frame, au lieu de foncer vers un point vide jusqu'à la prochaine recherche périodique.
    if (this.cible && !this.cibleValide()) {
        this.cible = null;
        this.framesSinceLastSearch = CELLULE_CONSTANTS.SEARCH_INTERVAL_FRAMES;
    }

    // Comportement normal
    if (this.framesSinceLastSearch >= CELLULE_CONSTANTS.SEARCH_INTERVAL_FRAMES) {
        this.rechercherCible(environnement);
        this.framesSinceLastSearch = 0;
    }
    
    if (stadeNage > 0) {
        const x0 = this.x, y0 = this.y;
        // Longueur maximale du pas : cap, cils et phototaxie se combinent sans jamais s'additionner au-delà
        let allureMax = this.adn.vitesseMax * this._facteurOrgane('malusVitesse');
        if (stadeNage === 1) {
            allureMax = this.deplacementParDefaut();       // cils : légère agitation, jamais de cap vers une cible
        } else if (stadeNage === 2) {
            allureMax = this.nageAuHasard(environnement);
        } else if (this.cible) {
            this.deplacementVersCible();
            if (this.cible.type === 'CELLULE') this.devierAuFlair(this.cible.objet, x0, y0, environnement);
        } else if (this.adn.peutChimiosynthetiser && environnement.proximiteSource(this.x, this.y) >= 0.5) {
            allureMax = this.deplacementParDefaut();       // déjà bien placée dans un panache : elle y reste
        } else {
            // Rien en vue : elle explore en nageant, au ralenti si elle est affamée
            allureMax = this.nageAuHasard(environnement, this.estAffamee() ? CONFIG.VITESSE_REPOS : 1);
        }
        // Phototaxie : dès la tache sensible, cils et nage au hasard tirent vers le plus clair
        if ((stadeNage < 3 || !this.cible) && this.adn.peutPhotosynthetiser && stadeVue(this.adn) >= 1) this.phototaxie(environnement);
        this.limiterPas(x0, y0, allureMax);
        this.facturerNage(x0, y0);
    }
};

/** Ramène le déplacement depuis (x0, y0) à la longueur `max`, sans changer sa direction. */
Cellule.prototype.limiterPas = function(x0, y0, max) {
    const dx = this.x - x0, dy = this.y - y0, d = Math.hypot(dx, dy);
    if (d > max) { this.x = x0 + dx * max / d; this.y = y0 + dy * max / d; }
};

/** Compare la lumière et l'azote ici, au-dessus, au-dessous et sur les côtés, et dérive vers le plus clair. */
Cellule.prototype.phototaxie = function(environnement) {
    const pas = this.tailleActuelle * 2, v = this.adn.vitesseMax * this._facteurOrgane('malusVitesse') * 0.5;
    const ici = environnement.qualitePhoto(this.x, this.y);
    const h = environnement.qualitePhoto(this.x, this.y - pas), b = environnement.qualitePhoto(this.x, this.y + pas);
    if (Math.max(h, b) > ici) this.y += h >= b ? -v : v;   // descend seulement si c'est le meilleur (eau plus riche en azote, moins d'ombre)
    const g = environnement.qualitePhoto(this.x - pas, this.y), d = environnement.qualitePhoto(this.x + pas, this.y);
    if (Math.max(g, d) > ici) this.x += g > d ? -v : v;
};

/**
 * La cible mémorisée existe-t-elle encore ? Les points libres (LUMIERE, SOURCE) ne périment jamais ; un sédiment est périmé
 * quand il est absorbé ou dissous (valeur <= 0), une proie quand elle n'est plus vivante, un cadavre quand il est épuisé.
 */
Cellule.prototype.cibleValide = function() {
    const c = this.cible;
    if (!c) return false;
    switch (c.type) {
        case "SEDIMENT": return c.objet.valeur > 0;
        case "CELLULE":  return c.objet.vivante;
        case "CHAROGNE": return c.objet.biomasseRestante > 0;
        default:         return true;
    }
};

/** Effort de nage : proportionnel au chemin parcouru par la cellule elle-même (ni le courant, ni la gravité). */
Cellule.prototype.facturerNage = function(x0, y0) {
    const effort = Math.min(1, Math.hypot(this.x - x0, this.y - y0) / this.adn.vitesseMax);
    this.energie -= coutFlagelle(this.adn) * (1 - CONFIG.PART_ENTRETIEN_FLAGELLE) * effort;
};

/**
 * Nage en ligne et culbutes (comme beaucoup de bactéries) : la cellule ne perçoit aucune direction, mais elle garde son cap
 * plus longtemps tant que sa situation ne se dégrade pas. Elle change aussi de cap contre un bord.
 */
Cellule.prototype.nageAuHasard = function(environnement, allure = 1) {
    const F = CONFIG.FLAGELLE;
    if (this.age % F.INTERVALLE_MEMOIRE === 0) {
        // Ce qu'elle compare : la lumière reçue si elle photosynthétise, sinon ses réserves
        const signal = this.adn.peutPhotosynthetiser ? this.gainPhotoPotentiel(environnement.getLuminosite(this.x, this.y)) * environnement.facteurAzote(this.x, this.y) : this.energie;
        if (this.rng() < (signal >= this.signalRepere ? F.CULBUTE_SI_MIEUX : F.CULBUTE_SINON)) this.capNage = this.rng() * Math.PI * 2;
        this.signalRepere = signal;
    }
    const v = allure * this.adn.vitesseMax * this._facteurOrgane('malusVitesse') * (this.dureeDigestion > 0 ? CELLULE_CONSTANTS.DIGESTION_SPEED_FACTOR : 1);
    this.x += Math.cos(this.capNage) * v;
    this.y += Math.sin(this.capNage) * v;
    this.comportement.seDeplacer(this, v * 0.5);   // elle garde la tendance des cils (remonter, descendre)
    const r = this.tailleActuelle;
    if (this.x < r || this.x > environnement.mondeLargeur - r
        || this.y < CELLULE_CONSTANTS.MARGIN_TOP + r || this.y > environnement.mondeHauteur - CELLULE_CONSTANTS.MARGIN_BOTTOM - r) {
        this.capNage = this.rng() * Math.PI * 2;
    }
    return v;
};

Cellule.prototype.deplacementVersCible = function() {
    const facteurDigestion = this.dureeDigestion > 0 ? CELLULE_CONSTANTS.DIGESTION_SPEED_FACTOR : 1.0;
    const facteurOrganes = this._facteurOrgane('malusVitesse');
    const dx = this.cible.objet.x - this.x, dy = this.cible.objet.y - this.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < CELLULE_CONSTANTS.MIN_DISTANCE_CHECK) return;   // déjà sur la cible
    // Jamais plus loin que la cible : une cible plus proche que la vitesse ferait osciller la cellule autour d'elle
    const pas = Math.min(distance, this.adn.vitesseMax * facteurDigestion * facteurOrganes);
    this.x += dx / distance * pas;
    this.y += dy / distance * pas;
};

Cellule.prototype.deplacementParDefaut = function() {
    // Affamée et sans cible, la cellule se repose : elle dérive lentement et dépense peu
    const allure = this.estAffamee() ? CONFIG.VITESSE_REPOS : 1;
    const v = this.adn.vitesseMax * this._facteurOrgane('malusVitesse') * allure;
    this.comportement.seDeplacer(this, v);
    return v;
};

// ----------------------------------------
// Rayons d'interaction (voir CONFIG.RAYON_CONTACT_PAR_TAILLE : la hiérarchie contact < vortex < sens)
// ----------------------------------------

/** Rayon du vortex rapporté à la taille : ne dépend que de l'ADN (efficacité d'absorption). */
Cellule.vortexParTaille = function(adn) {
    const ratioEfficacite = adn.absorption / CONFIG.VALEURS_UNLOCK.default_absorption;
    return CELLULE_CONSTANTS.VORTEX_BASE_BONUS + Math.sqrt(ratioEfficacite) * CELLULE_CONSTANTS.VORTEX_GENE_MULTIPLIER;
};

// Vortex
Cellule.prototype.calculRayonVortex = function() {
    return this.tailleActuelle * Cellule.vortexParTaille(this.adn);
};

/** Rayon de contact : jusqu'où la cellule atteint une proie ou une charogne « au toucher ». */
Cellule.prototype.calculRayonContact = function() {
    return this.tailleActuelle * CONFIG.RAYON_CONTACT_PAR_TAILLE;
};

/**
 * Plus grand rayon auquel la cellule interagit physiquement : le contact, ou le vortex si elle absorbe.
 * C'est le plancher de tous les sens : percevoir ce qu'on atteint déjà n'apporte rien.
 */
Cellule.prototype.calculRayonInteraction = function() {
    const contact = this.calculRayonContact();
    return this.adn.peutAbsorber ? Math.max(contact, this.calculRayonVortex()) : contact;
};
