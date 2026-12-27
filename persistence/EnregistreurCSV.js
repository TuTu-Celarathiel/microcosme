// ========================================
// ENREGISTREUR — export CSV de l'historique des statistiques (enregistreur.donnees).
// Extension de la classe Enregistreur (définie dans Enregistreur.js, à charger avant).
// ========================================

/** Historique au format CSV, ou null s'il n'y a rien à exporter. */
Enregistreur.prototype.genererCSV = function() {
    if (this.donnees.length === 0) return null;

    // Échappement CSV : entoure de guillemets si la valeur contient
    // une virgule, un guillemet ou un retour à la ligne ; double les guillemets internes.
    const echapperCSV = (valeur) => {
        const str = String(valeur ?? '');
        if (/[",\n\r]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    };

    // Colonnes figées sur la 1re ligne : une ligne au schéma différent reste alignée au lieu de décaler toutes les colonnes.
    const cles = Object.keys(this.donnees[0]);
    const entete = cles.map(echapperCSV).join(',');
    const lignes = this.donnees.map(entree => cles.map(k => echapperCSV(entree[k])).join(','));
    return [entete, ...lignes].join('\n');
};
