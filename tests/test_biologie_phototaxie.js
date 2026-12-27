const { assert, test, neuf, vide, bilan } = require('./_outils');

const essai = (qualite) => {
    const ctx = neuf(); const env = vide(ctx);
    const c = new ctx.Cellule(400, 300, null, env.rng);
    c.adn.peutBouger = true; c.adn.vitesseMax = 0.45;
    env.qualitePhoto = (x, y) => qualite(y);
    c.phototaxie(env);
    return c.y;
};
test('descend quand l’eau est meilleure en dessous', () => assert.ok(essai(y => y) > 300));
test('monte quand elle est meilleure au-dessus', () => assert.ok(essai(y => -y) < 300));
test('ne bouge pas en hauteur si tout se vaut', () => assert.strictEqual(essai(() => 1), 300));

bilan();
