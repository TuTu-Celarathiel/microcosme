// BIOLOGIE — phagocytose progressive : charognard → gobeur → chasseur
const { assert, test, neuf, vide, cellule, cadavre, bilan } = require('./_outils');
const ctx = neuf();
const { CONFIG } = ctx;

const poser = (env, x, p, taille, extra) => {
    const c = cellule(ctx, env, x, 300, { taille });
    Object.assign(c.adn, { peutPhagocyter: p > 0, phagocytose: p }, extra);
    c.comportement = c._choisirComportement();
    return c;
};

test('les stades suivent la valeur du gène', () => {
    const stade = (p) => ctx.stadePhagocytose({ peutPhagocyter: p > 0, phagocytose: p });
    assert.deepStrictEqual([0, 0.25, 0.44, 0.45, 0.59, 0.6, 2].map(stade), [0, 1, 1, 2, 2, 3, 3]);
});

test('un charognard n\'avale aucune proie vivante, un gobeur seulement les immobiles bien plus petites', () => {
    const env = vide(ctx);
    const petite = poser(env, 400, 0, 3), mobile = poser(env, 420, 0, 3, { peutBouger: true, vitesseMax: 1 }), moyenne = poser(env, 440, 0, 7);
    const [charognard, gobeur, chasseur] = [0.4, 0.5, 1].map((p) => poser(env, 300, p, 8));
    assert.deepStrictEqual([petite, mobile, moyenne].map((q) => charognard.peutAvaler(q)), [false, false, false]);
    assert.deepStrictEqual([petite, mobile, moyenne].map((q) => gobeur.peutAvaler(q)), [true, false, false]);
    assert.deepStrictEqual([petite, mobile, moyenne].map((q) => chasseur.peutAvaler(q)), [true, true, true]);
});

test('un charognard mange un cadavre au contact, avec un rendement réduit', () => {
    const env = vide(ctx);
    const c = poser(env, 300, 0.25, 6);
    const mort = cadavre(env, { x: 302, y: 300, auFond: false, biomasseRestante: 500 });
    c.rechercherCible(env);
    assert.strictEqual(c.cible && c.cible.type, 'CHAROGNE');
    c.updatePredation(env);
    assert.ok(mort.biomasseRestante < 500);
    assert.ok(ctx.efficaciteDigestion(c.adn) < CONFIG.PHAGOCYTOSE.EFFICACITE_MAX);
    assert.ok(Math.abs(c.energieEnDigestionProie - (500 - mort.biomasseRestante) * ctx.efficaciteDigestion(c.adn)) < 1e-9);
});

test('la phagocytose naît par mutation au stade charognard', () => {
    const c2 = neuf(); c2.CONFIG.MUTATIONS_UNLOCK.phagocytose = 1;
    const env = vide(c2);
    const mere = cellule(c2, env, 300, 300);
    mere.energie = mere.seuilDivision * 2;
    const fille = mere.seDupliquer(env);
    assert.strictEqual(c2.stadePhagocytose(fille.adn), 1);
});

bilan();
