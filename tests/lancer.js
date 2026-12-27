// Lance les tests du noyau, regroupés par THÈME (le thème est le 2e mot du nom de fichier : test_<thème>_<sujet>.js).
//
//   node tests/lancer.js                      tous les thèmes
//   node tests/lancer.js biologie nutrition   seulement ces thèmes
//   node tests/lancer.js --liste              liste les thèmes et leurs fichiers
//
// Un processus Node par fichier (aucune contamination de CONFIG entre fichiers). Code de sortie non nul au moindre échec.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');

const THEMES = {   // ordre d'exécution et description
    organisation:     "organisation du projet (manifest, fichiers chargés)",
    reproductibilite: "graine et déterminisme",
    lancement:        "scénarios de départ, « Nouveau monde »",
    biologie:         "organes, division, mutations, sens, photosynthèse, mixotrophie",
    nutrition:        "prédation, digestion, absorption de sédiments",
    physique:         "gravité, collisions, déplacement, fuite",
    environnement:    "lumière, ombrage, sédiments, cadavres, boucle de mise à jour",
    persistance:      "snapshots (atomicité, validation, refus des versions non prises en charge), historique, CSV",
    energie:          "invariants et bilan d'énergie",
};

const args = process.argv.slice(2);
const fichiers = fs.readdirSync(__dirname).filter(f => /^test_.+\.js$/.test(f)).sort();
const parTheme = {};
for (const f of fichiers) (parTheme[f.split('_')[1]] = parTheme[f.split('_')[1]] || []).push(f);

const inconnus = Object.keys(parTheme).filter(t => !(t in THEMES));
if (inconnus.length) { console.error('Thème absent de tests/lancer.js : ' + inconnus.join(', ')); process.exit(2); }

if (args.includes('--liste')) {
    for (const t of Object.keys(THEMES)) console.log(`${t.padEnd(17)} ${THEMES[t]}\n${(parTheme[t] || []).map(f => '    ' + f).join('\n')}`);
    process.exit(0);
}
const demandes = args.filter(a => !a.startsWith('--'));
for (const d of demandes) if (!(d in THEMES)) { console.error(`Thème inconnu : ${d} (thèmes : ${Object.keys(THEMES).join(', ')})`); process.exit(2); }
const themes = (demandes.length ? demandes : Object.keys(THEMES)).filter(t => parTheme[t]);

const bilan = [];
for (const t of themes) {
    console.log(`\n████ ${t.toUpperCase()} — ${THEMES[t]}`);
    for (const f of parTheme[t]) {
        console.log(`\n▶ ${f}`);
        const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' });
        bilan.push({ theme: t, fichier: f, ok: r.status === 0 });
    }
}
console.log('\n════════ BILAN PAR THÈME ════════');
let echecs = 0;
for (const t of themes) {
    const l = bilan.filter(b => b.theme === t), ko = l.filter(b => !b.ok);
    echecs += ko.length;
    console.log(`${ko.length ? '✗' : '✓'} ${t.padEnd(17)} ${l.length - ko.length}/${l.length} fichiers${ko.length ? '  → échec : ' + ko.map(b => b.fichier).join(', ') : ''}`);
}
process.exit(echecs ? 1 : 0);
