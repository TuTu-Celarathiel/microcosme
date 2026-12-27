const { assert, test, neuf, vide, bilan } = require('./_outils');

test('digérer rejette de l’azote à l’endroit de la cellule', () => {
    const ctx = neuf(); const env = vide(ctx);
    const c = new ctx.Cellule(400, 300, null, env.rng);
    c.energieEnDigestionProie = 100; c.dureeDigestion = 10;
    const i = env._caseAzote(400, 300), avant = env.azote[i];
    for (let k = 0; k < 10; k++) c.updateDigestion(env);
    const attendu = 100 * ctx.CONFIG.AZOTE.EXCRETION_PAR_ENERGIE;
    assert.ok(Math.abs(env.azote[i] - avant - attendu) < 1e-4, String(env.azote[i] - avant));
});

bilan();
