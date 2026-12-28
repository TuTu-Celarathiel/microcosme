const { assert, test, neuf, vide, bilan } = require('./_outils');

/** Un prédateur et sa seule voisine, de même marqueur ou non. */
const scene = ({ proche, ratio, yeux = false, mobile = true }) => {
    const ctx = neuf(), env = vide(ctx);
    const base = new ctx.Cellule(0, 0, null, env.rng).adn;
    const poser = (x, adn, r) => {
        const c = new ctx.Cellule(x, 100, { ...base, ...adn }, env.rng);
        c.age = 1000;   // adulte : hors délai de grâce
        c.energie = c.seuilDivision * r; c.calculerTailleActuelle();
        env.cellules.push(c); env.gridCellules.insert(c);
        return c;
    };
    const p = poser(300, { peutPhagocyter: true, phagocytose: 1, taille: 8, peutBouger: mobile, vitesseMax: mobile ? 1 : 0,
        peutVoir: yeux, visionPorteeMax: yeux ? 20 : 0 }, ratio);
    const marqueur = proche ? [...p.adn.marqueur] : p.adn.marqueur.map(v => v < 0.5 ? v + 0.5 : v - 0.5);
    const voisine = poser(308, { taille: 4, marqueur }, 0.5);
    env.gridCellules.reconstruire(env.cellules);
    p.rechercherCible(env);
    return !!(p.cible && p.cible.objet === voisine);
};

for (const [nom, options] of [['sans yeux', {}], ['avec des yeux', { yeux: true }], ['immobile', { mobile: false }]]) {
    test(`prédateur ${nom} : épargne un proche s’il n’est pas affamé`, () => assert(!scene({ ...options, proche: true, ratio: 0.9 })));
    test(`prédateur ${nom} : mange un proche s’il est affamé`, () => assert(scene({ ...options, proche: true, ratio: 0.1 })));
    test(`prédateur ${nom} : chasse un étranger`, () => assert(scene({ ...options, proche: false, ratio: 0.9 })));
}

bilan();
