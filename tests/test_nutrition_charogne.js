const { assert, test, neuf, vide, cadavre, bilan } = require('./_outils');

/** Prédateur aux traits imposés, à 90 % de son seuil de division par défaut. */
const poser = (ctx, env, x, adn, ratio = 0.9) => {
    const base = new ctx.Cellule(0, 0, null, env.rng).adn;
    const c = new ctx.Cellule(x, 100, { ...base, ...adn }, env.rng);
    c.energie = c.seuilDivision * ratio; c.calculerTailleActuelle();
    env.cellules.push(c); env.gridCellules.insert(c);
    return c;
};
const predateur = { peutPhagocyter: true, phagocytose: 1, peutPhotosynthetiser: false, photosynthetise: 0 };

test('un petit prédateur ne prend qu’une bouchée d’un gros cadavre', () => {
    const ctx = neuf(), env = vide(ctx);
    const p = poser(ctx, env, 300, { ...predateur, taille: 2 });
    const k = cadavre(env, { x: 301, y: 100, biomasseRestante: 5000, biomasseInitiale: 5000 });
    const bouchee = ctx.CONFIG.BOUCHEE_PAR_TAILLE * p.tailleActuelle ** 2;
    p.cible = { type: 'CHAROGNE', objet: k };
    p.updatePredation(env);
    assert(Math.abs(k.biomasseRestante - (5000 - bouchee)) < 1e-9, 'reste : ' + k.biomasseRestante);
    assert(Math.abs(p.energieEnDigestionProie - bouchee * ctx.CONFIG.PHAGOCYTOSE.EFFICACITE_MAX) < 1e-9);
});

test('un petit cadavre est avalé en entier', () => {
    const ctx = neuf(), env = vide(ctx);
    const p = poser(ctx, env, 300, { ...predateur, taille: 5 });
    const k = cadavre(env, { x: 301, y: 100, biomasseRestante: 20 });
    p.cible = { type: 'CHAROGNE', objet: k };
    p.updatePredation(env);
    assert.strictEqual(k.biomasseRestante, 0);
});

test('un prédateur immobile ignore les proies et cadavres hors d’atteinte', () => {
    const ctx = neuf(), env = vide(ctx);
    const p = poser(ctx, env, 300, { ...predateur, taille: 8, peutVoir: true, visionPorteeMax: 20 });
    // marqueurs éloignés de celui du prédateur : ce ne sont pas des proches
    const etranger = p.adn.marqueur.map(v => v < 0.5 ? v + 0.5 : v - 0.5);
    const voisine = poser(ctx, env, 314, { taille: 4, marqueur: etranger }, 0.2);
    poser(ctx, env, 380, { taille: 6, marqueur: etranger }, 0.95);
    cadavre(env, { x: 370, y: 100 });
    env.gridCellules.reconstruire(env.cellules);
    p.rechercherCible(env);
    assert(p.cible && p.cible.objet === voisine, 'la cible doit être la voisine');
});

bilan();
