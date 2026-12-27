// LANCEMENT — « Nouveau monde » après un snapshot chargé :
//  - LANCEMENT.appliquer remet à zéro les réglages venus d'un snapshot
//  - un scénario sans réglage de sources est refusé proprement
const { assert, test, neuf, bilan } = require('./_outils');

console.log('=== 4. NOUVEAU MONDE APRÈS UN SNAPSHOT ===');
test("LANCEMENT.appliquer remet à zéro les réglages venus d'un snapshot", () => {
    const { LANCEMENT, CONFIG } = neuf();
    const sigma = CONFIG.MUTATION_SIGMA, sources = CONFIG.SOURCES_HYDROTHERMALES.PUISSANCE;
    CONFIG.MUTATION_SIGMA = 0.99; CONFIG.SOURCES_HYDROTHERMALES.PUISSANCE = 123;   // ce que ferait un snapshot chargé
    LANCEMENT.appliquer(LANCEMENT.scenarioParDefaut());
    assert.strictEqual(CONFIG.MUTATION_SIGMA, sigma);
    assert.strictEqual(CONFIG.SOURCES_HYDROTHERMALES.PUISSANCE, sources);
});
test('un scénario sans réglage de sources est refusé proprement (pas de TypeError)', () => {
    const { LANCEMENT } = neuf();
    const sc = LANCEMENT.scenarioParDefaut(); delete sc.sources;
    assert.ok(LANCEMENT.valider(sc).length > 0);
    assert.throws(() => LANCEMENT.appliquer(sc), /sources/);
});

bilan();
