// ENVIRONNEMENT — lumière et ombrage :
//  - luminosité sans NaN hors du monde, case lue correctement pour x < 0
//  - au-dessus de la surface (y < 0) la lumière est celle de la surface, jamais plus ; decomposerLumiere reste synchronisée
//  - ombrage : une case n'est ombrée que par les cases au-dessus (plus d'auto-ombrage)
const { assert, test, neuf, vide, somme, bilan } = require('./_outils');
const ctx = neuf(); const { Environnement, Cellule, CONFIG } = ctx;   // monde partagé par les cas qui lisent directement ces noms

console.log('=== 1. LUMINOSITÉ HORS BORNES ===');
test('aucun NaN, même très loin hors du monde', () => {
  const env = new Environnement(1);
  for (const [x, y] of [[100, -60], [-60, 100], [-500, -500], [5000, 5000], [-1, -1], [0, 0], [799, 599]])
    assert.ok(Number.isFinite(env.getLuminosite(x, y)), `getLuminosite(${x}, ${y}) = ${env.getLuminosite(x, y)}`);
});
test('x < 0 lit la colonne 0 de la même ligne (pas la fin de la ligne précédente)', () => {
  const env = new Environnement(1);
  env.ombreCumulee.fill(1);
  env.ombreCumulee[env.gridCellules.nbCasesX * 3 - 1] = 0.1;   // dernière case de la ligne 2
  assert.strictEqual(env.getLuminosite(-60, 160), env.getLuminosite(0, 160));
});

// ------------------------------------------------------------
console.log('=== 5. LUMIÈRE AU-DESSUS DE LA SURFACE ===');
test("au-dessus de l'eau (y < 0) la lumière est celle de la surface, jamais plus", () => {
    const ctx = neuf(); const env = new ctx.Environnement(3);
    env.facteurLumiere = 0.55;
    const surface = env.getLuminosite(400, 0);
    assert.ok(surface <= 0.55 + 1e-12);
    for (const y of [-1, -50, -200, -5000]) {
        assert.strictEqual(env.getLuminosite(400, y), surface, `y = ${y}`);
        assert.ok(env.getLuminosite(400, y) <= env.facteurLumiere + 1e-12);
    }
});
test('decomposerLumiere reste synchronisée avec getLuminosite au-dessus de la surface', () => {
    const ctx = neuf(); const env = new ctx.Environnement(3);
    env.facteurLumiere = 0.55;
    for (const y of [-300, -1, 0, 40, 300]) {
        const d = env.decomposerLumiere(400, y);
        assert.ok(d.profondeur <= 1, `profondeur ${d.profondeur} à y = ${y}`);
        assert.ok(Math.abs(d.reelle - env.getLuminosite(400, y)) < 1e-12, `y = ${y}`);
    }
});

console.log('\n=== 2. OMBRAGE ===');
test('une cellule seule ne s\'ombre pas elle-même (ombre = 1)', () => {
    const ctx = neuf(); const env = vide(ctx);
    const c = new ctx.Cellule(400, 100, null, env.rng);
    env.cellules.push(c); env.gridCellules.reconstruire(env.cellules);
    env.preCalculerOmbrage();
    assert.strictEqual(env.decomposerLumiere(c.x, c.y).ombre, 1);
});
test('une cellule dans l\'ombre d\'une autre située au-dessus reçoit moins de lumière ; celle du dessus non', () => {
    const ctx = neuf(); const env = vide(ctx);
    const haut = new ctx.Cellule(400, 100, null, env.rng), bas = new ctx.Cellule(400, 400, null, env.rng);
    env.cellules.push(haut, bas); env.gridCellules.reconstruire(env.cellules);
    env.preCalculerOmbrage();
    assert.strictEqual(env.decomposerLumiere(haut.x, haut.y).ombre, 1);
    const o = env.decomposerLumiere(bas.x, bas.y).ombre;
    assert.ok(o < 1 && o > 0, 'ombre du dessous : ' + o);
});

bilan();
