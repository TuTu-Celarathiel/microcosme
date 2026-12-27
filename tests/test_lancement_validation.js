// Validation d'un scénario de lancement : graine, sources, lumière, intensité.
const { assert, test, neuf, bilan } = require('./_outils');
const base = (L) => L.copie(L.scenarioParDefaut());
test('le scénario par défaut et tous les scénarios prédéfinis sont valides', () => {
    const { LANCEMENT: L } = neuf();
    for (const sc of L.SCENARIOS) assert.deepStrictEqual(Array.from(L.valider(sc)), [], sc.id);
});
for (const [nom, modif, motif] of [
    ['lumière négative', sc => { sc.lumiere = -5; }, /lumière/i],
    ['lumière > 200', sc => { sc.lumiere = 250; }, /lumière/i],
    ['lumière NaN (champ vide)', sc => { sc.lumiere = NaN; }, /lumière/i],
    ['lumière non numérique', sc => { sc.lumiere = '100'; }, /lumière/i],
    ['intensité négative', sc => { sc.sources.intensite = -1; }, /intensité/i],
    ['intensité NaN', sc => { sc.sources.intensite = NaN; }, /intensité/i],
    ['intensité énorme', sc => { sc.sources.intensite = 1e9; }, /intensité/i],
]) test(`${nom} : refusé`, () => {
    const { LANCEMENT: L } = neuf(); const sc = base(L); modif(sc);
    const e = L.valider(sc); assert.ok(e.some(m => motif.test(m)), e.join(' | '));
    assert.throws(() => L.appliquer(sc), motif);
});
test('bornes incluses : lumière 0 et 200, intensité 0 et 1000 acceptées', () => {
    const { LANCEMENT: L } = neuf();
    for (const [lum, int] of [[0, 0], [200, 1000]]) { const sc = base(L); sc.lumiere = lum; sc.sources.intensite = int; assert.strictEqual(L.valider(sc).length, 0); }
});
test('LANCEMENT.ORGANES : chaque organe autorisable correspond à une mutation réelle (CONFIG.MUTATIONS_UNLOCK)', () => {
    const { LANCEMENT: L, CONFIG } = neuf();
    assert.ok(Array.isArray(L.ORGANES) && L.ORGANES.length > 0);
    for (const o of L.ORGANES) assert.ok(o.cle in CONFIG.MUTATIONS_UNLOCK, `organe sans mutation : ${o.cle}`);
    const sc = base(L); sc.interdits = ['organe_inexistant'];
    assert.ok(L.valider(sc).some(e => /Organe inconnu/.test(e)), 'un organe inconnu est refusé');
});
bilan();
