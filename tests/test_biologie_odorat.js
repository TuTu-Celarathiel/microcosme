const { assert, test, neuf, vide, bilan } = require('./_outils');

const scene = (sens) => {
    const ctx = neuf(), env = vide(ctx);
    const base = new ctx.Cellule(0, 0, null, env.rng).adn;
    const poser = (x, adn) => {
        const c = new ctx.Cellule(x, 100, { ...base, ...adn }, env.rng);
        c.energie = c.seuilDivision * 0.9; c.calculerTailleActuelle();
        env.cellules.push(c); env.gridCellules.insert(c);
        return c;
    };
    const chasseur = poser(300, { peutPhagocyter: true, phagocytose: 1, taille: 8, peutBouger: true, vitesseMax: 1, ...sens });
    const etranger = chasseur.adn.marqueur.map(v => v < 0.5 ? v + 0.5 : v - 0.5);
    const proie = poser(321, { taille: 5, marqueur: etranger, ...sens, peutPhagocyter: false, phagocytose: 0 });
    env.gridCellules.reconstruire(env.cellules);
    // Normalement tenus à jour par mettreAJourCellules ; flairerPredateur et detecterPredateur sortent tout de suite s'il n'y a aucun prédateur
    env.predateurs = env.cellules.filter(c => c.adn.peutPhagocyter); env.nbPredateurs = env.predateurs.length;
    return { env, chasseur, proie };
};

test('à l’odeur, un prédateur aveugle trouve sa proie et la proie le repère', () => {
    const { env, chasseur, proie } = scene({ peutSentir: true, odorat: 6 });
    chasseur.rechercherCible(env);
    assert(chasseur.cible && chasseur.cible.objet === proie);
    assert.strictEqual(proie.flairerPredateur(env), chasseur);
});

test('sans odorat, rien à cette distance', () => {
    const { env, chasseur, proie } = scene({ peutSentir: false });
    chasseur.rechercherCible(env);
    assert.strictEqual(chasseur.cible, null);
    assert.strictEqual(proie.flairerPredateur(env), null);
});

bilan();
