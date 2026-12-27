// REPRODUCTIBILITÉ — graines invalides : '', ' ' et true donnent une graine aléatoire (et non 0 ou 1) ; les graines valides sont conservées
const { assert, test, neuf, bilan } = require('./_outils');
const ctx = neuf(); const { Environnement, Cellule, CONFIG } = ctx;   // monde partagé par les cas qui lisent directement ces noms

console.log('=== 4. GRAINE VIDE ===');
test("'', ' ' et true donnent une graine aléatoire (et non 0 ou 1)", () => {
  for (const g of ['', '   ', true]) {
    const tirees = new Set();
    for (let i = 0; i < 5; i++) tirees.add(new Environnement(g).graine);
    assert.ok(tirees.size > 1, `graine ${JSON.stringify(g)} : toujours la même valeur (${[...tirees]})`);
  }
});
test('graines valides conservées (0, 42, "42", "0")', () => {
  assert.strictEqual(new Environnement(0).graine, 0);
  assert.strictEqual(new Environnement(42).graine, 42);
  assert.strictEqual(new Environnement('42').graine, 42);
  assert.strictEqual(new Environnement('0').graine, 0);
});

bilan();
