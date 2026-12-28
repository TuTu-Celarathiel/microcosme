// Non-régression : vitesse de nage bornée, rendement d'un sédiment, journal d'un snapshot sans arbre.
const { assert, test, neuf, vide, bilan } = require('./_outils');

test('aucun pas de nage ne dépasse la vitesse de la cellule (cap, cils et phototaxie combinés)', () => {
    const ctx = neuf(), P = ctx.Cellule.prototype, facturer = P.facturerNage;
    let max = 0;
    P.facturerNage = function(x0, y0) {
        max = Math.max(max, Math.hypot(this.x - x0, this.y - y0) / (this.adn.vitesseMax * this._facteurOrgane('malusVitesse')));
        return facturer.call(this, x0, y0);
    };
    const env = new ctx.Environnement(1);
    for (let i = 0; i < 4000; i++) env.updateLogique();
    assert.ok(max > 0 && max <= 1 + 1e-9, String(max));
});
test('phagocytose : le rendement estimé d’un sédiment tient compte du malus', () => {
    const ctx = neuf(), env = vide(ctx), c = new ctx.Cellule(400, 300, null, env.rng);
    const avant = c.rendementSediment();
    c.adn.peutPhagocyter = true; c.adn.phagocytose = 1;
    assert.ok(Math.abs(c.rendementSediment() / avant - ctx.CONFIG.MALUS_ABSORPTION_PHAGOCYTOSE) < 1e-9);
});
test('snapshot sans l’arbre : le journal ne désigne plus d’anciennes espèces', () => {
    const ctx = neuf(), env = new ctx.Environnement(2);
    env.journal.noter('test', 0, env.cellules[0], { espece: 3 });
    const texte = new ctx.Enregistreur().snapshotEnTexte(env, { avecArbre: false });
    const autre = new ctx.Environnement(9);
    new ctx.Enregistreur().restaurerSnapshot(JSON.parse(texte), autre);
    assert.ok(autre.journal.entrees.length > 0 && autre.journal.entrees.every(e => e.espece === null));
});

bilan();
