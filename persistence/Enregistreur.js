// ========================================
// ENREGISTREUR — données de la simulation, sans aucun accès à la page.
//
// La classe est répartie sur plusieurs fichiers de persistence/ (même principe que Cellule et Environnement : le premier
// fichier définit la classe, les autres y ajoutent des méthodes avec Enregistreur.prototype.methode = function …) :
//
//   Enregistreur.js                 (ce fichier, à charger EN PREMIER) l'état et l'historique des statistiques :
//                                   enregistrerFrame(env) : toutes les `frequence` frames, calcule les statistiques, les ajoute
//                                   à l'historique et les renvoie (sinon null) ; reinitialiser()
//   EnregistreurCSV.js              genererCSV()          : l'historique au format CSV (texte)
//   EnregistreurSnapshot.js         creerSnapshot(env)    : état complet du monde sous forme d'objet JSON-compatible (format version 4)
//   EnregistreurRestauration.js     restaurerSnapshot(...) : recharge un tel objet dans un environnement (atomique), + outils de validation
//
// Téléchargement de fichiers, graphique, boutons : voir InterfaceEnregistreur.js
// ========================================

class Enregistreur {
    /** Numéro du format de snapshot : le seul que l'on écrit et que l'on accepte de relire. */
    static VERSION_SNAPSHOT = 4;

    constructor() {
        this.donnees = [];
        this.enregistrementActif = CONFIG.ENREGISTREMENT_ACTIF;
        this.frequence = CONFIG.FREQUENCE_ENREGISTREMENT;
    }

    /** Repart de zéro (historique CSV) — à appeler quand on lance un nouveau monde. */
    reinitialiser() {
        this.donnees = [];
    }

    /**
     * À appeler après chaque pas de simulation.
     * Renvoie les statistiques calculées si cette frame est une frame d'enregistrement, sinon null.
     */
    enregistrerFrame(environnement) {
        if (environnement.cycle % this.frequence !== 0) return null;

        // Calcul des statistiques seulement quand on enregistre (gain de performance)
        const { frame, ...reste } = Statistiques.calculer(environnement);
        const stats = { frame, timestamp: Date.now(), ...reste };
        if (this.enregistrementActif) {
            this.donnees.push(stats);
        }
        return stats;
    }
}
