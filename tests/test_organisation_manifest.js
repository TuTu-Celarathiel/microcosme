// Garde-fous sur l'organisation du projet : manifest.js est la SEULE source de vérité des fichiers à charger.
//  - chaque fichier listé existe, une seule fois ; chaque .js du projet est listé (sinon il ne serait jamais chargé) ;
//  - aucun .js à la racine en dehors de manifest.js (tout est rangé dans un dossier) ;
//  - index.html et batch.html ne contiennent aucune balise <script> locale en dehors de manifest.js.
const fs = require('fs'), path = require('path'), assert = require('assert');
const racine = path.join(__dirname, '..');
const MANIFEST = require(path.join(racine, 'manifest.js'));
let echecs = 0;
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };

const listes = ['simulation', 'lancement', 'sauvegarde', 'rendu', 'interface', 'principal'];
const listes_fichiers = MANIFEST.fichiers(...listes);

function jsDuProjet(dir = racine, rel = '') {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        if (e.name === 'node_modules' || e.name === 'tests' || e.name.startsWith('.')) return [];
        const r = rel ? rel + '/' + e.name : e.name;
        if (e.isDirectory()) return jsDuProjet(path.join(dir, e.name), r);
        return e.name.endsWith('.js') ? [r.slice(0, -3)] : [];
    });
}

console.log('=== MANIFEST ===');
test('chaque fichier listé existe', () => {
    const absents = listes_fichiers.filter(f => !fs.existsSync(path.join(racine, f + '.js')));
    assert.deepStrictEqual(absents, []);
});
test('aucun fichier listé deux fois (ni deux fichiers de même nom)', () => {
    const doubles = listes_fichiers.filter((f, i) => listes_fichiers.indexOf(f) !== i);
    assert.deepStrictEqual(doubles, [], 'fichier listé deux fois');
    const noms = listes_fichiers.map(f => f.split('/').pop());
    assert.deepStrictEqual(noms.filter((n, i) => noms.indexOf(n) !== i), [], 'deux fichiers portent le même nom');
});
test("tout .js du projet est dans le manifest (sinon il ne serait jamais chargé)", () => {
    // worker/simulation.js est lancé par new Worker (ui/PontWorker.js), pas par une balise <script>
    const orphelins = jsDuProjet().filter(f => f !== 'manifest' && f !== 'worker/simulation' && !listes_fichiers.includes(f));
    assert.deepStrictEqual(orphelins, []);
});
test('aucun .js à la racine en dehors de manifest.js', () => {
    const vrac = jsDuProjet().filter(f => !f.includes('/') && f !== 'manifest');
    assert.deepStrictEqual(vrac, [], 'à ranger dans un dossier');
});
test('les groupes inconnus sont refusés', () => {
    assert.throws(() => MANIFEST.fichiers('nimportequoi'), /inconnu/);
});

console.log('=== PAGES HTML ===');
for (const page of ['index.html', 'batch.html']) {
    test(`${page} : une seule balise <script> locale (manifest.js)`, () => {
        const html = fs.readFileSync(path.join(racine, page), 'utf8');
        const locaux = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]).filter(s => !/^https?:/.test(s));
        assert.deepStrictEqual(locaux, ['manifest.js']);
        assert.ok(/MANIFEST\.charger\(/.test(html), 'MANIFEST.charger(...) absent');
    });
}

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
