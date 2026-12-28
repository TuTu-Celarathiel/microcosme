const { assert, test, neuf, vide, bilan } = require('./_outils');

const preparer = () => { const ctx = neuf(); const env = vide(ctx); const c = new ctx.Cellule(400, 100, null, env.rng); c.age = 1000;   // adulte : hors délai de grâce
    return { ctx, c }; };
const avancer = (c, frames, ratio) => { for (let i = 0; i < frames; i++) { c.energie = c.seuilDivision * ratio; c.updateStressLisse(); } };

test('la jauge monte vite pendant une famine et déclenche la réponse', () => {
    const { c } = preparer();
    avancer(c, 200, 0);
    assert.ok(c.stressLisse.energie > 0.9);
    assert.ok(c.facteurFrequenceMutation() > 1);
});
test('elle redescend lentement : moitié après la demi-vie', () => {
    const { ctx, c } = preparer();
    avancer(c, 200, 0);
    const haut = c.stressLisse.energie;
    avancer(c, ctx.CONFIG.STRESS_DEMI_VIE_DESCENTE, 1);
    assert.ok(Math.abs(c.stressLisse.energie / haut - 0.5) < 0.02, String(c.stressLisse.energie / haut));
});

bilan();
