// ========================================
// PRNG — générateur pseudo-aléatoire à graine (mulberry32)
//
// Aucune dépendance. Chargé avant tout le reste du noyau.
// Même graine => même suite de nombres => même simulation (à code et CONFIG identiques).
//
//   const rng = creerPRNG(42);
//   rng();              // nombre dans [0, 1[, comme Math.random()
//   rng.lireEtat();     // état interne (entier), à sauvegarder pour reprendre la suite
//   rng.ecrireEtat(e);  // restaure cet état
//
// La simulation (Environnement, Cellule*) n'utilise JAMAIS Math.random() : uniquement env.rng.
// L'affichage et l'interface peuvent continuer à utiliser Math.random() sans effet sur la simulation.
// ========================================
function creerPRNG(graine) {
    let a = graine >>> 0;
    const rng = function () {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rng.lireEtat = () => a >>> 0;
    rng.ecrireEtat = (etat) => { a = etat | 0; };
    return rng;
}

// Tire une graine imprévisible (utilisée quand aucune graine n'est demandée).
function graineAleatoire() {
    const c = (typeof globalThis !== 'undefined') ? globalThis.crypto : null;
    if (c && c.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0];
    return (Date.now() ^ Math.floor(Math.random() * 4294967296)) >>> 0;
}
