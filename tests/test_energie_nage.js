const { assert, test, neuf, vide, bilan } = require('./_outils');

test('la nage ne coûte que si la cellule se déplace', () => {
    const ctx = neuf(), env = vide(ctx);
    const c = new ctx.Cellule(300, 100, null, env.rng);
    c.adn.peutBouger = true; c.adn.vitesseMax = ctx.CONFIG.VALEURS_UNLOCK.default_vitesseMax;
    const depense = (dx) => { c.energie = 100; c.facturerNage(c.x - dx, c.y); return 100 - c.energie; };
    assert.strictEqual(depense(0), 0);
    const plein = depense(c.adn.vitesseMax);
    assert(plein > 0 && Math.abs(depense(c.adn.vitesseMax / 2) - plein / 2) < 1e-12);
});

bilan();
