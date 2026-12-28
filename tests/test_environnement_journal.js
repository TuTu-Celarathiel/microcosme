// Journal des premières fois : détection aux naissances, sauvegarde, et aucun effet sur la simulation.
const { assert, test, neuf, vide, bilan } = require('./_outils');

test('une capacité n’est notée qu’à sa première apparition, avec la cellule concernée', () => {
    const ctx = neuf(), env = vide(ctx);
    const c = new ctx.Cellule(100, 100, null, env.rng), d = new ctx.Cellule(100, 100, null, env.rng);
    Object.assign(c.adn, { peutVacuoles: true, vacuoles: 0.5 }); Object.assign(d.adn, { peutVacuoles: true, vacuoles: 0.5 });
    env.journal.naissance(c, 10); env.journal.naissance(d, 20);
    const notes = env.journal.entrees.filter(e => e.cle === 'vacuoles');
    assert.strictEqual(notes.length, 1);
    assert.strictEqual(notes[0].cycle, 10);
    assert.strictEqual(notes[0].jalon, c.jalon);
    assert.ok(!d.jalon);
});

test('ce qui est présent au départ n’est pas une première', () => {
    const ctx = neuf(), env = new ctx.Environnement(1);
    env.journal.naissance(env.cellules[0], 5);
    assert.strictEqual(env.journal.entrees.length, 0);
});

test('le journal survit à la sauvegarde et la reprise, et repart vide dans un nouveau monde', () => {
    const ctx = neuf(), env = new ctx.Environnement(2), enr = new ctx.Enregistreur();
    env.avancer(3000);
    assert.ok(env.journal.entrees.length > 0, 'aucune entrée après 3000 cycles');
    const texte = enr.snapshotEnTexte(env);
    const c2 = neuf(), e2 = new c2.Environnement(9), r2 = new c2.Enregistreur();
    r2.restaurerSnapshot(JSON.parse(texte), e2);
    assert.strictEqual(JSON.stringify(e2.journal.exporter()), JSON.stringify(env.journal.exporter()));
    env.avancer(500); e2.avancer(500);
    assert.strictEqual(JSON.stringify(e2.journal.exporter()), JSON.stringify(env.journal.exporter()));

    const ancien = JSON.parse(texte); delete ancien.journal;
    r2.restaurerSnapshot(ancien, e2);
    assert.strictEqual(e2.journal.entrees.length, 0);

    env.reinitialiser(2);
    assert.strictEqual(env.journal.entrees.length, 0);
});

const recenser = (env, ctx, cellules, cycle) => { env.phylogenie.recenser(cellules, cycle); env.journal.recensement(env.phylogenie, cellules, cycle); };
const groupe = (ctx, env, n, adn) => Array.from({ length: n }, () => {
    const c = new ctx.Cellule(100, 100, null, env.rng); Object.assign(c.adn, adn); return c;
});
const cles = (env) => env.journal.entrees.map(e => e.cle);

test('branche réussie, extinction, puis capacité perdue et retrouvée : une note chacune', () => {
    const ctx = neuf(), env = vide(ctx);
    const vac = groupe(ctx, env, 40, { peutVacuoles: true, vacuoles: 0.5 });
    recenser(env, ctx, vac, 60); recenser(env, ctx, vac, 120);
    assert.strictEqual(cles(env).filter(c => c === 'branche').length, 1);
    recenser(env, ctx, [], 180);
    for (const cle of ['extinction', 'perte', 'fin']) assert.ok(cles(env).includes(cle), cle + ' manque');
    recenser(env, ctx, vac, 240);
    assert.ok(cles(env).includes('brancheRetour') && cles(env).includes('retour'));
});

test('une capacité rare qui disparaît ne remplit pas le journal', () => {
    const ctx = neuf(), env = vide(ctx);
    const base = groupe(ctx, env, 40, {}), rare = groupe(ctx, env, 3, { peutVacuoles: true, vacuoles: 0.5 });
    recenser(env, ctx, base.concat(rare), 60); recenser(env, ctx, base, 120);
    assert.ok(!cles(env).includes('perte'));
});

test('effondrement noté une seule fois par crise', () => {
    const ctx = neuf(), env = vide(ctx);
    const tous = groupe(ctx, env, 200, {});
    recenser(env, ctx, tous, 60); recenser(env, ctx, tous.slice(0, 80), 120); recenser(env, ctx, tous.slice(0, 70), 180);
    assert.strictEqual(cles(env).filter(c => c === 'effondrement').length, 1);
});

bilan();
