// Outils communs aux tests (un processus Node par fichier de test : les compteurs ne se mélangent pas).
//   const { assert, test, neuf, bilan } = require('./_outils');
const assert = require('assert');
let echecs = 0;

/** Un cas de test : affiche ✓ ou ✗ et compte les échecs. */
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };

/** Noyau de simulation neuf, chargé dans un contexte isolé (CONFIG compris : aucun test ne contamine les autres). */
const neuf = () => require('./charger')();

/** Égalité de deux nombres à une tolérance près. */
const proche = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

/** Variante sans exception : un message si la condition est vraie, un autre sinon. */
const OK = (m) => console.log('  ✓ ' + m);
const KO = (m) => { echecs++; console.log('  ✗ ' + m); };
const verifier = (condition, ok, ko) => condition ? OK(ok) : KO(ko || ok);

/** Monde sans cellule de départ. */
const monde = (ctx, graine = 5) => { const env = new ctx.Environnement(graine); env.cellules.length = 0; env.gridCellules.clear(); return env; };

/** Monde entièrement vide : ni cellules, ni sédiments, ni cadavres. */
const vide = (ctx, graine = 5) => { const env = monde(ctx, graine); env.sediments.length = 0; env.cadavres.length = 0; return env; };

const somme = (liste, champ) => liste.reduce((t, o) => t + o[champ], 0);

/** Cadavre posé au fond, ajouté au monde et à sa grille. */
const cadavre = (env, props) => {
    const c = Object.assign({ x: 300, y: env.mondeHauteur - 10, vitesseX: 0, vitesseY: 0, auFond: true, biomasseRestante: 100, biomasseInitiale: 100,
        biomasseAccumulee: 0, vitesseDecomposition: 0.02, prochainEjection: 1000, rayon: 5 }, props);
    env.cadavres.push(c); env.gridCadavres.insert(c, c.x, c.y);
    return c;
};

/** Cellule aux traits imposés (posés AVANT la première frame : tailleApparente et les caches se calculent à la demande). */
const cellule = (ctx, env, x, y, { taille = 5, pred = false, armure = 0, absorbe = false, gene } = {}) => {
    const c = new ctx.Cellule(x, y, null, env.rng);
    c.adn.taille = taille; c.tailleActuelle = taille;
    c.adn.peutPhagocyter = pred; c.adn.phagocytose = pred ? 1 : 0;
    if (armure > 0) { c.adn.aArmure = true; c.adn.armure = armure; }
    if (absorbe) { c.adn.peutAbsorber = true; c.adn.absorption = 1; }
    if (gene !== undefined) c.adn.photosynthetise = gene;
    return c;
};

/** À appeler en dernière ligne d'un fichier de test : résumé, et code de sortie non nul s'il y a des échecs. */
const bilan = () => { console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`); process.exit(echecs ? 1 : 0); };

module.exports = { assert, test, proche, OK, KO, verifier, neuf, monde, vide, somme, cadavre, cellule, bilan };
