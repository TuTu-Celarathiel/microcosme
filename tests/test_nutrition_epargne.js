const { assert, test, neuf, vide, bilan } = require('./_outils');

const chasse = (regle, ecart, proiePredatrice) => {
    const ctx = neuf(), env = vide(ctx);
    ctx.CONFIG.EPARGNE_PROCHES = regle;
    const p = new ctx.Cellule(0, 0, null, env.rng), autre = new ctx.Cellule(5, 0, null, env.rng);
    p.adn.peutPhagocyter = true; p.adn.phagocytose = 1; p.energie = p.seuilDivision; p.tailleActuelle = 8; autre.tailleActuelle = 4;
    p.adn.marqueur = [0.5, 0.5, 0.5]; autre.adn.marqueur = [0.5 + ecart, 0.5, 0.5];
    autre.adn.peutPhagocyter = proiePredatrice; autre.adn.phagocytose = proiePredatrice ? 1 : 0;
    return p.peutChasser(autre);
};

test('règle « tous » : un proche est épargné, prédateur ou non', () => {
    assert(!chasse('tous', 0.05, false) && !chasse('tous', 0.05, true));
});
test('règle « predateurs » : seuls les proches prédateurs sont épargnés', () => {
    assert(chasse('predateurs', 0.05, false) && !chasse('predateurs', 0.05, true));
});
test('règle « tres_proches » : le seuil d’épargne est plus serré', () => {
    const ctx = neuf(), C = ctx.CONFIG;
    const entre = (C.SEUIL_TRES_PROCHES + C.SEUIL_KIN_EFFECTIF) / 2 / Math.sqrt(1);
    const d = ctx.Cellule.distanceMarqueur({ adn: { marqueur: [0, 0, 0] } }, { adn: { marqueur: [1, 0, 0] } });
    assert(!chasse('tres_proches', 0.05, false) && chasse('tres_proches', entre / d, false) && !chasse('tous', entre / d, false));
});

bilan();
