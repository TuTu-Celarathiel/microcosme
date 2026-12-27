// ========================================
// CELLULE COMPORTEMENT — les stratégies : « que fait la cellule quand elle cherche et se déplace ? »
//
// La classe Cellule est répartie sur plusieurs fichiers (mêmes champs, mêmes méthodes) :
//   Cellule.js              : ADN, construction, taille, intégrité, boucle update, ComportementMouvement
//   CellulePhysique.js      : flottaison, collisions, bordures, déplacement, validité de la cible, rayons d'interaction
//   CelluleOrganes.js       : registre des organes (photosynthèse, armure, vacuoles…)
//   CelluleMutation.js      : mutations et division
//   CelluleComportement.js  : CE FICHIER — classes de stratégie (algue, filtreur, mixotrophe, prédateur)
//   CelluleCapteurs.js      : perception (vision, odorat, recherche de cibles) et fuite
//   CelluleNutrition.js     : énergie (photosynthèse, absorption, prédation, digestion) et stress de famine
// ========================================

// ============================================================
// PARTIE 1 — CLASSES DE STRATÉGIE
// "Que fait la cellule quand elle cherche et se déplace ?"
// ============================================================

class ComportementBase {
    chercherNourriture(cellule, environnement) {
        return null;
    }
    seDeplacer(cellule, v = cellule.adn.vitesseMax) {
        ComportementMouvement.PASSIF(cellule, v);
    }
}

class ComportementAlgue extends ComportementBase {
    chercherNourriture(cellule, environnement) {
        if (cellule.adn.peutVoir) return cellule.rechercherLumiere(environnement);
        return null;
    }
    seDeplacer(cellule, v = cellule.adn.vitesseMax) {
        ComportementMouvement.ALGUE(cellule, v);
    }
}

class ComportementFiltreur extends ComportementBase {
    chercherNourriture(cellule, environnement) {
        // Priorité au sédiment PERÇU : à portée d'odorat si le filtreur sent (il va alors vers un sédiment qu'il ne touche pas
        // encore), sinon dans le rayon du vortex. L'aspiration elle-même ne dépend pas de cette cible (voir updateAbsorption).
        // Estomac saturé : inutile de chercher des sédiments tant qu'il n'a pas digéré.
        // En repli, se positionner près d'une charogne repérée à l'odorat — elle éjectera des sédiments par vagues
        // (voir Environnement.js/decomposerCadavres), donc "camper" à côté est
        // rentable même si le filtreur ne consomme jamais la charogne elle-même
        // (ça reste réservé aux prédateurs dans updatePredation).
        return (cellule.estomacPlein() ? null : cellule.rechercherSedimentPercu(environnement))
            || (cellule.adn.peutSentir ? cellule.rechercherCharogne(environnement) : null);
    }
    seDeplacer(cellule, v = cellule.adn.vitesseMax) {
        ComportementMouvement.FILTREUR(cellule, v);
    }
}

/**
 * Mixotrophe : au moins deux sources d'énergie. La cellule ne va que vers ce qu'elle PERÇOIT (organe d'exploitation + capteur) et
 * choisit la plus nourrissante : énergie espérée sur CONFIG.MIXOTROPHIE.HORIZON_COMPARAISON frames. Elle la compare à ce que lui
 * rapporte déjà la lumière là où elle est. Sans cible perçue, elle se déplace au hasard (elle ne sait pas où est sa nourriture).
 * Sans état ni mémoire : tout est recalculé à chaque recherche à partir de ce qu'elle perçoit.
 */
class ComportementMixotrophe extends ComportementBase {
    constructor() {
        super();
        this.gereLesSources = true;   // la chimiosynthèse est comparée ici, pas par le repli de rechercherCible
    }
    chercherNourriture(cellule, environnement) {
        const M = CONFIG.MIXOTROPHIE;
        const adn = cellule.adn, H = M.HORIZON_COMPARAISON;
        // Valeur de « rester » : ce que lui rapporte la lumière à sa position actuelle
        let meilleureValeur = adn.peutPhotosynthetiser ? cellule.gainPhotoPotentiel(environnement.getLuminosite(cellule.x, cellule.y)) * H : 0;
        let meilleure = null;

        // Lumière : organe de photosynthèse + vue
        if (adn.peutPhotosynthetiser && adn.peutVoir) {
            const cible = cellule.rechercherLumiere(environnement);
            if (cible) {
                const v = cellule.gainPhotoPotentiel(environnement.getLuminosite(cible.objet.x, cible.objet.y)) * H;
                if (v > meilleureValeur) { meilleureValeur = v; meilleure = cible; }
            }
        }
        // Sédiment : organe d'absorption + odorat (ou contact) ; valeur du repas (une fois)
        if (adn.peutAbsorber && !cellule.estomacPlein()) {
            const cible = cellule.rechercherSedimentPercu(environnement);
            if (cible) {
                const v = cible.objet.valeur * CONFIG.EFFICACITE_ABSORPTION * cellule.facteurAbsorption();
                if (v > meilleureValeur) { meilleureValeur = v; meilleure = cible; }
            }
        }
        // Source hydrothermale : organe de chimiosynthèse ; seulement si la cellule n'est pas déjà au cœur du panache
        if (adn.peutChimiosynthetiser) {
            const source = environnement.sourceLaPlusProche(cellule.x, cellule.y, CONFIG.SOURCES_HYDROTHERMALES.PORTEE_DETECTION);
            if (source && environnement.proximitePanache(source, cellule.x, cellule.y) < 0.5) {
                const v = environnement.gainChimioAttendu(source, cellule) * H;
                if (v > meilleureValeur) { meilleureValeur = v; meilleure = { type: 'SOURCE', objet: { x: source.x, y: source.y } }; }
            }
        }
        return meilleure;
    }
    seDeplacer(cellule, v = cellule.adn.vitesseMax) {
        // Sans cible perçue : marche au hasard (ses sources d'énergie sont en haut ET en bas, aucune direction n'est privilégiée)
        ComportementMouvement.PASSIF(cellule, v);
    }
}

class ComportementPredateur extends ComportementBase {
    chercherNourriture(cellule, environnement) {
        return cellule.rechercherCharogne(environnement)
            || (!cellule.peutSeDeplacer() ? cellule.rechercherProieABouche(environnement)
                : stadeVue(cellule.adn) === 3 ? cellule.rechercherProie(environnement) || cellule.rechercherProieAuContact(environnement)
                : cellule.rechercherProieAuContact(environnement))
            || (cellule.adn.peutAbsorber && !cellule.estomacPlein() ? cellule.rechercherSediment(environnement) : null);
    }
    seDeplacer(cellule, v = cellule.adn.vitesseMax) {
        ComportementMouvement.PREDATEUR(cellule, v);
    }
}
