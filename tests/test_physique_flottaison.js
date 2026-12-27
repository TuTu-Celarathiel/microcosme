const { assert, test, neuf, vide, bilan } = require('./_outils');

test('sans gravité, ni chute ni poussée d’Archimède', () => {
    const ctx = neuf(); const env = vide(ctx); env.facteurGravite = 0;
    const c = new ctx.Cellule(400, 300, null, env.rng);
    c.adn.peutVacuoles = true; c.adn.vacuoles = 0.5;
    for (let i = 0; i < 200; i++) c.updatePhysique(env);
    assert.ok(Math.abs(c.y - 300) < 1e-9, String(c.y));
});

bilan();
