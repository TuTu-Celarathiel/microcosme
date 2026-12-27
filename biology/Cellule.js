// ========================================
// CONSTANTES
// ========================================
const CELLULE_CONSTANTS = {
    CONTACT_MULTIPLIER: 1.8,
    SEUIL_LISTE_PREDATEURS: 32,   // en dessous : on parcourt la liste des prédateurs au lieu de scanner la grille
    DIGESTION_SPEED_FACTOR: 0.7,
    MOVEMENT_RANDOM_FACTOR: 0.3,
    MOVEMENT_VERTICAL_FACTOR: 0.8,
    VITESSE_VERTICALE_DAMPING: 0.95,
    MARGIN_TOP: 5,
    MARGIN_BOTTOM: 10,
    VORTEX_BASE_BONUS: 1.5,
    VORTEX_GENE_MULTIPLIER: 3,
    MAX_COLLISION_CHECKS: 20,
    SEARCH_INTERVAL_FRAMES: 5,
    VORTEX_MAX_INTENSITY: 0.8,
    VORTEX_BASE_INTENSITY: 0.4,
    MIN_DISTANCE_CHECK: 0.1,
};

// ========================================
// STRATÉGIES DE MOUVEMENT
// ========================================
class ComportementMouvement {
    // v = vitesse effective (vitesseMax de l'ADN, éventuellement ralentie par les organes)
    static PREDATEUR(cell, v = cell.adn.vitesseMax) {
        cell.x += (cell.rng() - 0.5) * v * CELLULE_CONSTANTS.MOVEMENT_RANDOM_FACTOR;
        cell.y -= v * CELLULE_CONSTANTS.MOVEMENT_VERTICAL_FACTOR;
    }
    static ALGUE(cell, v = cell.adn.vitesseMax) {
        cell.x += (cell.rng() - 0.5) * v;
        cell.y -= cell.rng() * v * 0.5;
    }
    static FILTREUR(cell, v = cell.adn.vitesseMax) {
        cell.x += (cell.rng() - 0.5) * v * CELLULE_CONSTANTS.MOVEMENT_RANDOM_FACTOR;
        cell.y += v * 0.6;
    }
    static PASSIF(cell, v = cell.adn.vitesseMax) {
        cell.x += (cell.rng() - 0.5) * v;
        cell.y += (cell.rng() - 0.5) * v;
    }
}

// ========================================
// CLASSE CELLULE — noyau
// ========================================
class Cellule {
    constructor(x, y, adn = null, rng = null) {
        // Générateur aléatoire de la simulation (env.rng) : obligatoire, pour que tout soit reproductible.
        if (typeof rng !== 'function') throw new Error('Cellule : générateur aléatoire (rng) manquant');
        this.rng = rng;
        this.x = x;
        this.y = y;
        this.vivante = true;
        this.age = 0;
        this.energie = CONFIG.COUT_CELLULE_DE_BASE;

        this.vitesseVerticaleCourante = 0;
        this.dureeDigestion = 0;
        this.ageDerniereDivision = 0;  // une cellule naît 'juste divisée' : elle doit attendre un cycle
        this.integrite = 1;            // 1 = pleine santé, 0 = mort
        this.engloutissement = null;   // { proie, restant } pendant un duel de prédation
        this.causeMort = null;
        this.dureeAbsorption = 0;
        this.energieEnDigestionProie = 0;
        this.energieEnDigestionSediment = 0;
        this.framesSinceLastSearch = 0;
        this.capNage = 0;        // nage au hasard : cap courant...
        this.signalRepere = 0;  // ... et signal lors de la dernière comparaison
        this.cible = null;
        this.estEnFuite = false;
        // Moyenne mobile du stress de famine (la famine est le seul stress modélisé) — mémoire physiologique,
        // pas génétique : ne se transmet pas aux enfants, réinitialisée à 0 à chaque nouvelle cellule.
        this.stressLisse = { energie: 0 };
        this.framesSinceLastStress = 0;

        if (adn) {
            this.adn = { ...adn, marqueur: adn.marqueur ? [...adn.marqueur] : [this.rng(), this.rng(), this.rng()] };
        } else {
            this.adn = {
                peutPhotosynthetiser: CONFIG.CAPACITES_DEPART.peutPhotosynthetiser,
                peutAbsorber: CONFIG.CAPACITES_DEPART.peutAbsorber,
                peutVacuoles: CONFIG.CAPACITES_DEPART.peutVacuoles,
                aArmure: CONFIG.CAPACITES_DEPART.aArmure,
                peutBouger: CONFIG.CAPACITES_DEPART.peutBouger,
                peutSentir: CONFIG.CAPACITES_DEPART.peutSentir,
                peutVoir: CONFIG.CAPACITES_DEPART.peutVoir,
                peutPhagocyter: CONFIG.CAPACITES_DEPART.peutPhagocyter,
                phagocytose: CONFIG.CAPACITES_DEPART.peutPhagocyter ? CONFIG.VALEURS_UNLOCK.default_phagocytose : 0,
                photosynthetise: CONFIG.CAPACITES_DEPART.peutPhotosynthetiser ? CONFIG.VALEURS_UNLOCK.default_photosynthese : 0,
                peutChimiosynthetiser: CONFIG.CAPACITES_DEPART.peutChimiosynthetiser,
                chimiosynthese: CONFIG.CAPACITES_DEPART.peutChimiosynthetiser ? CONFIG.VALEURS_UNLOCK.default_chimiosynthese : 0,
                absorption: 0,
                vacuoles: 0,
                armure:   0,
                vitesseMax: 0,
                visionPorteeMax: 0,
                odorat: 0,
                taille: CONFIG.VALEURS_UNLOCK.default_taille,
                metabolisme: CONFIG.METABOLISME_ALGUE,
                marqueur: [this.rng(), this.rng(), this.rng()]
            };

            // Une capacité de départ (CONFIG.CAPACITES_DEPART) reçoit la valeur par défaut de son organe : à 0, le filet
            // de sécurité ci-dessous la désactiverait aussitôt.
            for (const organe of Object.values(ORGANES)) {
                if (this.adn[organe.cleBool] && !(this.adn[organe.cleValeur] > 0)) {
                    this.adn[organe.cleValeur] = organe.valeurDefaut;
                }
            }
        }

        // Filet de sécurité (voir neutraliserOrganesNuls) : appliqué aussi à l'ADN d'une fille avant sa construction (seDupliquer).
        neutraliserOrganesNuls(this.adn);

        this.tailleActuelle = this.adn.taille;

        this.adn.metabolisme = this.calculerCoutMaintenance();
        this.seuilDivision = this.calculerCoutDivision();

        // Structure = la matière dont la cellule est faite (payée par la mère à la naissance, rendue au monde à la mort).
        // Elle se consume si la cellule n'arrive plus à payer son métabolisme (voir updateIntegrite).
        this.structureMax = CONFIG.COEF_STRUCTURE * this.seuilDivision;
        this.structure    = this.structureMax;

        this.calculerTailleActuelle();

        // Étale les calculs périodiques : sans décalage, toutes les cellules nées ensemble recalculent à la même frame (à-coups)
        this.framesSinceLastStress = Math.floor(this.adn.marqueur[0] * CONFIG.STRESS_UPDATE_INTERVAL_FRAMES) % CONFIG.STRESS_UPDATE_INTERVAL_FRAMES;
        this.framesSinceLastSearch = Math.floor(this.adn.marqueur[1] * CELLULE_CONSTANTS.SEARCH_INTERVAL_FRAMES) % CELLULE_CONSTANTS.SEARCH_INTERVAL_FRAMES;
        this.comportement = this._choisirComportement();
    }

    _choisirComportement() {
        // Catégorie unique (voir categorieCellule, CelluleOrganes.js). Un mixotrophe (au moins deux sources d'énergie) choisit
        // la plus nourrissante parmi celles qu'il perçoit (voir CONFIG.MIXOTROPHIE) ; chimiosynthétique seul ou sans source : base.
        switch (categorieCellule(this.adn)) {
            case 'P': return new ComportementPredateur();
            case 'M': return new ComportementMixotrophe();
            case 'A': return new ComportementAlgue();
            case 'F': return new ComportementFiltreur();
            default:  return new ComportementBase();
        }
    }

    // ----------------------------------------
    // CALCULS BIOLOGIQUES
    // ----------------------------------------
    calculerCoutMaintenance() {
        let coutOrganes = 0;

        // Chaque organe actif contribue son propre coût métabolique (registre CelluleOrganes.js)
        pourChaqueOrganeActif(this.adn, (organe) => {
            coutOrganes += organe.metabolisme(this.adn);
        });

        const tailleReference = CONFIG.VALEURS_UNLOCK.default_taille;
        const coutBase = CONFIG.COUT_BASE_VIVRE * Math.pow(this.adn.taille / tailleReference, CONFIG.EXPOSANT_ALLOMETRIQUE);

        return coutBase + coutOrganes;
    }

    calculerTailleActuelle() {
        // La taille suit la biomasse totale (structure + réserves), pas seulement l'énergie : une cellule affamée
        // continue de maigrir pendant qu'elle consume sa structure. Taille minimale = biomasse au seuil de mort de famine ;
        // taille maximale = structure pleine + réserves pleines. Le cadavre garde ainsi la taille de la cellule qui meurt.
        const biomasse    = this.structure + CONFIG.COEF_RESERVES * this.energie;
        const biomasseMin = this.structureMax * CONFIG.STRUCTURE_SEUIL_MORT;
        const biomasseMax = this.structureMax + CONFIG.COEF_RESERVES * this.seuilDivision * CONFIG.ENERGIE_TAILLE_MAX_RATIO;
        const ratioEnergie = Math.max(0, Math.min(1, (biomasse - biomasseMin) / Math.max(1e-9, biomasseMax - biomasseMin)));
        const sigmoid = ratioEnergie * ratioEnergie * (3 - 2 * ratioEnergie);
        const plageVariation = 1 - CONFIG.TAILLE_MIN_RATIO;
        const taille = this.adn.taille * (CONFIG.TAILLE_MIN_RATIO + plageVariation * sigmoid);
        this.tailleActuelle = Math.max(CONFIG.TAILLE_CELLULE_MINIMUM_VIABLE, taille);
    }

    calculerCoutDivision() {
        let coutFixe = CONFIG.COUT_BASE_REPLICATION;

        let coutOrganes = 0;
        pourChaqueOrganeActif(this.adn, (organe) => {
            coutOrganes += organe.coutDivision * facteurConstructionOrgane(this.adn, organe);
        });

        const tailleRef = CONFIG.VALEURS_UNLOCK.default_taille;
        const masse = Math.pow(this.adn.taille / tailleRef, 3);
        const coutMateriaux = CONFIG.COUT_MATERIAUX_BASE *
                             Math.pow(masse, CONFIG.EXPOSANT_ALLOMETRIQUE_DIVISION);

        // Une cellule plus grosse a plus de matière à construire : son coût de division croît avec la taille
        // (facteur 1 à la taille de référence).
        const facteurTaille = Math.pow(this.adn.taille / tailleRef, CONFIG.EXPOSANT_COUT_DIVISION_TAILLE);
        const coutTotal = ((coutFixe + coutOrganes) * CONFIG.RATIO_COUT_FIXE +
                          coutMateriaux * CONFIG.RATIO_COUT_VARIABLE) * facteurTaille;

        const coutMinimumViable = CONFIG.COUT_BASE_REPLICATION * CONFIG.RATIO_MINIMUM_REPLICATION;

        return Math.max(coutMinimumViable, coutTotal);
    }

    // Durée (en frames) pendant laquelle la cellule survit à énergie nulle
    dureeGraceFamine() {
        const ratio = this.adn.taille / CONFIG.VALEURS_UNLOCK.default_taille;
        return CONFIG.GRACE_FAMINE_BASE * Math.pow(ratio, CONFIG.GRACE_FAMINE_EXPOSANT);
    }

    updateIntegrite() {
        if (this.energie <= 0) {
            // Métabolisme impayé : la cellule consume sa propre structure pour le couvrir (conservation de
            // l'énergie : le déficit n'est pas effacé). La santé (intégrité) fond au rythme
            // de la durée de grâce, indépendamment de la structure consommée.
            const deficit = -this.energie;
            this.energie = 0;
            this.structure -= Math.min(deficit, this.structure);
            this.integrite -= 1 / this.dureeGraceFamine();
            // Seuil de mort de famine : la cellule meurt avant d'avoir tout consumé (une vieille cellule, dont l'usure
            // grandit avec l'âge, peut y arriver avant la fin de sa durée de grâce). Son dernier tick de métabolisme n'a pas lieu,
            // et le corps restant (>= STRUCTURE_SEUIL_MORT × structureMax) est rendu au monde sous forme de cadavre.
            if (this.structure <= this.structureMax * CONFIG.STRUCTURE_SEUIL_MORT) this.integrite = 0;
        } else if (this.energie > this.seuilDivision * CONFIG.INTEGRITE_REGEN_SEUIL) {
            if (this.integrite < 1) {
                this.integrite = Math.min(1, this.integrite + CONFIG.INTEGRITE_REGEN);
            }
            // Reconstruction de la structure consumée, payée en énergie (avec l'efficacité de construction)
            if (this.structure < this.structureMax) {
                const voulu = Math.min(this.structureMax - this.structure, CONFIG.INTEGRITE_REGEN * this.structureMax);
                const reconstruit = Math.min(voulu, this.energie * CONFIG.EFFICACITE_CONSTRUCTION);
                this.structure += reconstruit;
                this.energie   -= reconstruit / CONFIG.EFFICACITE_CONSTRUCTION;
            }
        }
    }

    /** Coût d'énergie par frame dû à l'âge : exp(age / ECHELLE_AGE_VIEILLESSE) × FACTEUR_VIEILLESSE. */
    coutVieillesse() {
        return CONFIG.FACTEUR_VIEILLESSE * Math.exp(this.age / CONFIG.ECHELLE_AGE_VIEILLESSE);
    }

    /**
     * Cause d'une mort par épuisement (intégrité à zéro) : « vieillesse » si le coût de l'âge dépasse le métabolisme de
     * base de la cellule (c'est lui qui l'a vidée), « famine » sinon.
     */
    causeMortParEpuisement() {
        return this.coutVieillesse() > this.adn.metabolisme ? 'vieillesse' : 'famine';
    }

    calculerBiomasseMort() {
        const structure = this.structure;
        // Les réserves comprennent l'énergie en cours de digestion (proie, sédiments) : déjà acquise, pas encore versée.
        // Une cellule qui meurt (ou qui est avalée) en pleine digestion la rend ainsi au monde, convertie comme le reste
        // des réserves (COEF_RESERVES).
        const reserves  = (this.energie + this.energieEnDigestionProie + this.energieEnDigestionSediment) * CONFIG.COEF_RESERVES;
        return structure + reserves;
    }

    // ----------------------------------------
    // UPDATE PRINCIPAL
    // ----------------------------------------
    update(environnement) {
        // Une cellule tuée plus tôt dans cette même frame (avalée par un prédateur) ne fait plus rien :
        // sa biomasse a déjà été digérée, elle ne doit ni photosynthétiser, ni absorber, ni se diviser.
        if (!this.vivante) return null;

        this.age += 1;

        this.updateDigestion(environnement);
        this.updatePhysique(environnement);
        this.updateComportement(environnement);
        this.updatePhotosynthese(environnement);
        this.updatePredation(environnement);
        this.updateAbsorption(environnement);
        this.updateCollisions(environnement);
        this.updateBordures(environnement);
        this.updateMetabolisme();
        this.updateStressLisse();

        // Une position NaN / infinie rendrait la cellule invisible pour les grilles mais immortelle : on la tue comme une énergie invalide
        if (!Number.isFinite(this.energie) || !Number.isFinite(this.x) || !Number.isFinite(this.y) || !(this.tailleActuelle > 0)) {
            this.vivante = false;
            this.causeMort = 'invalide';
            return null;
        }
        this.updateIntegrite();
        if (this.integrite <= 0) {
            this.vivante = false;
            this.causeMort = this.causeMort || this.causeMortParEpuisement();
            return null;
        }

        // Une cellule blessée se soigne avant de se diviser
        if (this.energie >= this.seuilDivision && this.integrite >= CONFIG.INTEGRITE_MIN_DIVISION &&
            this.age - this.ageDerniereDivision >= CONFIG.INTERVALLE_DIVISION_MIN) {
            return this.seDupliquer(environnement);
        }

        this.calculerTailleActuelle();
        return null;
    }

    // ----------------------------------------
    // UTILITAIRE STATIQUE
    // ----------------------------------------
    static distanceMarqueur(a, b) {
        const m1 = a.adn.marqueur;
        const m2 = b.adn.marqueur;
        return Math.sqrt(
            Math.pow(m1[0] - m2[0], 2) +
            Math.pow(m1[1] - m2[1], 2) +
            Math.pow(m1[2] - m2[2], 2)
        );
    }
}

// Taille vue par les prédateurs — inclut le bluff de tout organe qui définit
// bonusTailleApparente (aujourd'hui seulement l'armure, mais générique par nature)
Object.defineProperty(Cellule.prototype, 'tailleApparente', {
    get: function() {
        let bonus = this._bonusApparent;
        if (bonus === undefined) {
            bonus = 0;
            pourChaqueOrganeActif(this.adn, (organe) => {
                if (organe.bonusTailleApparente) bonus += organe.bonusTailleApparente(this.adn);
            });
            Object.defineProperty(this, '_bonusApparent', { value: bonus, enumerable: false, writable: true });
        }
        return bonus > 0 ? this.tailleActuelle * (1 + bonus) : this.tailleActuelle;
    }
});
// Facteurs d'organes qui ne dépendent que de l'ADN : calculés une fois, non énumérables (donc absents des snapshots)
Cellule.prototype._facteurOrgane = function(cle) {
    const k = '_f_' + cle;
    let f = this[k];
    if (f === undefined) {
        f = 1.0;
        const adn = this.adn;
        pourChaqueOrganeActif(adn, (organe) => { if (organe[cle]) f *= organe[cle](adn); });
        Object.defineProperty(this, k, { value: f, enumerable: false, writable: true });
    }
    return f;
};