const { assert, test, neuf, vide, bilan } = require('./_outils');

const monde = () => { const ctx = neuf(); return { ctx, env: vide(ctx) }; };

test('une ombre assombrit sa bande, pas le reste ; la gomme l’enlève', () => {
    const { ctx, env } = monde();
    const avant = env.getLuminosite(400, 100);
    env.ombresJoueur.push({ x: 400, rayon: 50 });
    assert.ok(Math.abs(env.getLuminosite(400, 100) - avant * ctx.CONFIG.OUTILS.OMBRE_TRANSMISSION) < 1e-9);
    assert.strictEqual(env.getLuminosite(600, 100), env.getLuminosite(100, 100));
    env.gommerOmbres(400, 10);
    assert.strictEqual(env.getLuminosite(400, 100), avant);
});
test('semer ajoute des sédiments, verser ajoute de l’azote jusqu’au plafond', () => {
    const { ctx, env } = monde();
    env.semerSediments(400, 300, 40);
    assert.strictEqual(env.sediments.length, ctx.CONFIG.OUTILS.SEDIMENTS_PAR_DOSE);
    const i = env._caseAzote(400, 300);
    for (let k = 0; k < 100; k++) env.verserAzote(400, 300, 40);
    assert.strictEqual(env.azote[i], ctx.CONFIG.OUTILS.AZOTE_MAX);
});
test('le snapshot garde les ombres fixées, pas celle de la souris', () => {
    const { ctx, env } = monde(), en = new ctx.Enregistreur();
    env.ombresJoueur.push({ x: 200, rayon: 30 });
    env.ombreSouris = { x: 500, rayon: 30 };
    const texte = en.snapshotEnTexte(env), autre = new ctx.Environnement(2);
    en.restaurerSnapshot(JSON.parse(texte), autre);
    assert.strictEqual(JSON.stringify(autre.ombresJoueur), '[{"x":200,"rayon":30}]');
    assert.strictEqual(autre.ombreSouris, null);
    autre.reinitialiser(3);
    assert.strictEqual(autre.ombresJoueur.length, 0);
});

bilan();
