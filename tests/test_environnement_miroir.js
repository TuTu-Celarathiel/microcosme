// Copie d'affichage du monde (mode Web Worker) : fidèle, clonable, et les cellules gardent leur identité.
const { assert, test, neuf, bilan } = require('./_outils');

test('la copie reflète le monde, garde les mêmes objets cellules et marque les disparues', () => {
    const a = neuf(), b = neuf();
    const source = new a.Environnement(4), copie = new b.Environnement(1), ids = { table: new WeakMap(), suivant: 1 }, memoire = new Map();
    source.chanceSediment = 0.3;
    const synchroniser = () => b.appliquerEtat(copie, structuredClone(a.extraireEtat(source, ids)), memoire);

    source.avancer(1500); synchroniser();
    const somme = (e) => e.cellules.reduce((s, c) => s + c.x + c.y + c.energie, 0);
    assert.strictEqual(copie.cycle, source.cycle);
    assert.strictEqual(copie.cellules.length, source.cellules.length);
    assert.ok(Math.abs(somme(copie) - somme(source)) < 1e-6);
    assert.strictEqual(copie.sediments.length, source.sediments.length);
    assert.strictEqual(copie.journal.entrees.length, source.journal.entrees.length);

    const suivie = copie.cellules[0], origine = source.cellules[0];
    source.avancer(1); synchroniser();
    if (origine.vivante) assert.ok(copie.cellules.includes(suivie));
    origine.vivante = false; source.cellules.splice(source.cellules.indexOf(origine), 1); synchroniser();
    assert.strictEqual(suivie.vivante, false);
});

bilan();
