// Les cellules mortes pendant la frame (retirées seulement à la frame suivante) ne comptent ni dans les statistiques ni dans l'ombre.
const { assert, test, neuf, vide, bilan } = require('./_outils');

test('Statistiques : une cellule morte non encore recyclée n\'est comptée nulle part', () => {
    const ctx = neuf(); const env = vide(ctx, 4);
    for (let i = 0; i < 4; i++) { const c = new ctx.Cellule(100 + 40 * i, 100, null, env.rng); env.cellules.push(c); }
    const avant = ctx.Statistiques.calculer(env);
    env.cellules[0].vivante = false; env.cellules[1].vivante = false;
    const apres = ctx.Statistiques.calculer(env);
    assert.strictEqual(avant.population_totale, 4);
    assert.strictEqual(apres.population_totale, 2);
    assert.strictEqual(apres.algues_total, 2);
    assert.ok(Math.abs(apres.energie_totale - (env.cellules[2].energie + env.cellules[3].energie)) < 0.01);
});
test('Statistiques : monde sans aucune cellule vivante = zéros, sans division par zéro', () => {
    const ctx = neuf(); const env = vide(ctx, 4);
    const c = new ctx.Cellule(100, 100, null, env.rng); c.vivante = false; env.cellules.push(c);
    const s = ctx.Statistiques.calculer(env);
    assert.strictEqual(s.population_totale, 0); assert.strictEqual(s.taille_moyenne, 0); assert.strictEqual(s.taille_min, 0);
});
test('ombrage : une cellule morte ne projette plus d\'ombre', () => {
    const ctx = neuf(); const env = vide(ctx, 4);
    const c = new ctx.Cellule(100, 100, null, env.rng); env.cellules.push(c);
    const g = env.gridCellules;
    const total = () => Array.from(g.calculerLargeurs(env.cellules)).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total() - 2 * c.tailleActuelle) < 1e-9);
    c.vivante = false;
    assert.strictEqual(total(), 0);
});
test('ombrage : des objets sans champ « vivante » (tests, outils) sont toujours comptés', () => {
    const ctx = neuf(); const env = vide(ctx, 4);
    const w = env.gridCellules.calculerLargeurs([{ x: 100, y: 100, tailleActuelle: 5 }]);
    assert.ok(Array.from(w).reduce((a, b) => a + b, 0) > 0);
});
bilan();
