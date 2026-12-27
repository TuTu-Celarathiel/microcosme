const { assert, test, neuf, bilan } = require('./_outils');

test('une mutation d’organe crée une branche, sinon la fille garde l’espèce', () => {
    const ctx = neuf(), env = new ctx.Environnement(1), ph = env.phylogenie;
    const mere = env.cellules[0];
    const fille = (adn) => { const f = { adn: { ...mere.adn, ...adn } }; ph.naissance(f, mere, 5); return f.espece; };
    assert.strictEqual(fille({}), mere.espece);
    const mutante = fille({ peutVoir: true });
    assert.strictEqual(ph.especes[mutante].parent, mere.espece);
    assert.strictEqual(fille({ peutVoir: true }), mutante, 'même mutation : même branche');
});

test('chaque vivante a une espèce cohérente avec ses organes', () => {
    const ctx = neuf(), env = new ctx.Environnement(6);
    env.avancer(2400);
    for (const c of env.cellules) assert.strictEqual(env.phylogenie.especes[c.espece].sig, ctx.Phylogenie.signature(c.adn));
    assert(env.phylogenie.lignes(10).length > 0);
});

test('le snapshot conserve l’arbre', () => {
    const ctx = neuf(), env = new ctx.Environnement(6), en = new ctx.Enregistreur();
    env.avancer(1200);
    const texte = en.snapshotEnTexte(env);
    const autre = new ctx.Environnement(2);
    en.restaurerSnapshot(JSON.parse(texte), autre);
    assert.strictEqual(JSON.stringify(autre.phylogenie.especes), JSON.stringify(env.phylogenie.especes));
    assert.deepStrictEqual([...autre.cellules.map(c => c.espece)], [...env.cellules.map(c => c.espece)]);
    env.avancer(300); autre.avancer(300);
    assert.strictEqual(JSON.stringify(autre.phylogenie.especes), JSON.stringify(env.phylogenie.especes));

});

test('un ancêtre éteint à une seule branche est sauté, les éteintes sont masquées', () => {
    const ph = new (neuf().Phylogenie)();
    const e = (id, parent, fin) => ({ id, parent, sig: '', debut: id * 10, fin, pic: 50, n: fin === null ? 50 : 0 });
    ph.especes = [e(0, null, null), e(1, 0, 90), e(2, 1, null), e(3, 0, 90)];
    const lignes = ph.lignes(30);
    assert.strictEqual(lignes.map(l => l.e.id).join(), '0,2');
    assert.strictEqual(lignes[1].parent.id, 0);
    assert.strictEqual(lignes[1].depart, 10);
    assert.strictEqual(ph.lignes(30, true).map(l => l.e.id).join(), '0,2,3');
});

test('un écart de taille de plus de 40 % crée une branche, et le retour rejoint l’ancêtre', () => {
    const ctx = neuf(), env = new ctx.Environnement(1), ph = env.phylogenie;
    const mere = env.cellules[0], t = mere.adn.taille;
    const fille = (de, facteur) => { const f = { adn: { ...mere.adn, taille: t * facteur } }; ph.naissance(f, de, 5); return f; };
    assert.strictEqual(fille(mere, 1.3).espece, mere.espece);
    const grosse = fille(mere, 1.5);
    assert.strictEqual(ph.especes[grosse.espece].parent, mere.espece);
    assert.strictEqual(fille(mere, 1.55).espece, grosse.espece);
    assert.strictEqual(fille(grosse, 1).espece, mere.espece);
});

test('la vue par types regroupe les convergences et compte les origines', () => {
    const ph = new (neuf().Phylogenie)();
    const e = (id, parent, sig) => ({ id, parent, sig, taille: 5, debut: id, fin: null, pic: 40, n: 40 });
    ph.especes = [e(0, null, 'a'), e(1, 0, 'b'), e(2, 0, 'c'), e(3, 2, 'b')];
    const b = ph.types(30).map(l => l.e).find(g => g.sig === 'b');
    assert.strictEqual(b.apparitions, 2);
    assert.strictEqual(b.n, 80);
});

test('snapshot sans l’arbre : il repart des cellules présentes', () => {
    const ctx = neuf(), env = new ctx.Environnement(6), en = new ctx.Enregistreur();
    env.avancer(1200);
    const texte = en.snapshotEnTexte(env, { avecArbre: false });
    assert.strictEqual(JSON.parse(texte).phylogenie.length, 0);
    assert(env.cellules.every(c => c.espece !== undefined), 'le monde en cours garde son arbre');
    const autre = new ctx.Environnement(2);
    en.restaurerSnapshot(JSON.parse(texte), autre);
    assert(autre.phylogenie.especes.every(x => x.parent === null && x.debut === env.cycle));
    for (const c of autre.cellules) assert(autre.phylogenie.especes[c.espece]);
});

bilan();
