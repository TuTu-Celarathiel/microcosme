// ========================================
// ENVIRONNEMENT — OUTILS DU JOUEUR — semer des sédiments, verser de l'azote, poser de l'ombre
//
// Extension de la classe Environnement. À charger APRÈS Environnement.js.
// L'ombre est une bande verticale (la lumière vient d'en haut) ; les autres outils agissent dans un disque.
// ========================================

Environnement.prototype.ombreDuJoueur = function(x) {
    const sous = o => o && Math.abs(x - o.x) <= o.rayon;
    return sous(this.ombreSouris) || this.ombresJoueur.some(sous) ? CONFIG.OUTILS.OMBRE_TRANSMISSION : 1;
};

Environnement.prototype.semerSediments = function(x, y, rayon) {
    for (let i = 0; i < CONFIG.OUTILS.SEDIMENTS_PAR_DOSE; i++) {
        const angle = this.rng() * Math.PI * 2, d = Math.sqrt(this.rng()) * rayon;
        const px = Math.max(0, Math.min(this.mondeLargeur, x + Math.cos(angle) * d));
        const py = Math.max(0, Math.min(this.mondeHauteur, y + Math.sin(angle) * d));
        this.ajouterSediments(px, py, CONFIG.VALEUR_SEDIMENT, 1);
    }
};

/** Ajoute de l'azote à toutes les cases dont le centre est dans le disque (au moins la case visée). */
Environnement.prototype.verserAzote = function(x, y, rayon) {
    if (!CONFIG.AZOTE.ACTIF) return;
    const g = this.gridCellules, t = g.cellSize, visee = this._caseAzote(x, y);
    for (let cy = 0; cy < g.nbCasesY; cy++) {
        for (let cx = 0; cx < g.nbCasesX; cx++) {
            const i = cy * g.nbCasesX + cx;
            if (i !== visee && Math.hypot((cx + 0.5) * t - x, (cy + 0.5) * t - y) > rayon) continue;
            const n = this.azote[i];
            if (n < CONFIG.OUTILS.AZOTE_MAX) this.azote[i] = Math.min(CONFIG.OUTILS.AZOTE_MAX, n + CONFIG.OUTILS.AZOTE_PAR_DOSE);
        }
    }
    this.azoteVersion++;
};

Environnement.prototype.gommerOmbres = function(x, rayon) {
    this.ombresJoueur = this.ombresJoueur.filter(o => Math.abs(o.x - x) > o.rayon + rayon);
};
