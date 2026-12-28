// Délai de grâce après division, et curseur d'azote limité aux apports neufs.
const { assert, test, neuf, vide, bilan } = require('./_outils');

test('une cellule qui vient de naître ou de se diviser n’est pas affamée ; elle le devient après le délai', () => {
    const ctx = neuf(), env = vide(ctx), c = new ctx.Cellule(400, 300, null, env.rng);
    c.energie = 0.2 * c.seuilDivision;
    c.age = 10;
    assert.strictEqual(c.estAffamee(), false);
    assert.strictEqual(c.calculerStressInstantane(), 0);
    c.age = ctx.CONFIG.DELAI_GRACE_DIVISION;
    assert.strictEqual(c.estAffamee(), true);
    assert.ok(c.calculerStressInstantane() > 0);
    c.ageDerniereDivision = c.age;           // elle vient de se diviser
    assert.strictEqual(c.estAffamee(), false);
});

test('le recyclage d’azote ne dépend pas du curseur, les apports neufs oui', () => {
    const ctx = neuf();
    const total = (intensite, action) => {
        const env = vide(ctx);
        env.intensiteAzote = intensite; env.intensiteSources = 1;
        env.azote.fill(0);
        action(env);
        return env.resumeAzote().total;
    };
    const recyclage = (env) => env.ajouterAzote(400, 300, 5);
    assert.ok(total(0, recyclage) > 0);
    assert.strictEqual(total(0, recyclage), total(2, recyclage));
    const apports = (env) => { env.cascadeActive = true; env.cycle = 1; env.mettreAJourAzote(); };
    assert.strictEqual(total(0, apports), 0);
    assert.ok(total(2, apports) > total(1, apports));
});

bilan();
