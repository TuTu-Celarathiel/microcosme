// Test de pages : charge la VRAIE page dans un navigateur simulé (jsdom) et vérifie qu'elle démarre sans erreur JavaScript.
// Attrape ce que les tests du noyau ne voient pas : ordre de chargement des fichiers (manifest.js), balises <script> oubliées
// ou en double, symbole manquant après un découpage de fichier.
//   npm install        (une fois : installe jsdom)
//   npm run test:pages
// ── batch.html : charge le noyau seul, lance un petit batch (2 graines × 600 frames) jusqu'au bout
const { JSDOM, VirtualConsole } = require('jsdom');
const erreurs = []; const vc = new VirtualConsole();
vc.on('jsdomError', e => { if (!/fonts\.googleapis|Could not load/i.test(e.message)) erreurs.push(e.message.split('\n')[0]); });
const attendre = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const dom = await JSDOM.fromFile(require('path').join(__dirname, '..', 'batch.html'), { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.MessageChannel = MessageChannel; w.structuredClone = structuredClone; w.alert = (m) => erreurs.push('alert: ' + m); w.URL.createObjectURL = () => 'blob:x'; } });
  const w = dom.window, d = w.document;
  w.addEventListener('error', e => erreurs.push('window.error: ' + e.message));
  await new Promise(r => w.addEventListener('load', r)); await attendre(500);
  const champs = [...d.querySelectorAll('input,select,textarea,button')].map(e => `${e.tagName.toLowerCase()}#${e.id}=${e.value ?? ''}`);
  console.log('');
  process.stdout.write('');
  w.__d = d;
  // réglages minimaux : 1 graine, peu de pas
  const set = (id, v) => { const e = d.getElementById(id); if (e) e.value = v; return !!e; };
  console.log('champs réglés :', ['nbGraines', 'nbFrames'].map(i => i + ':' + set(i, i === 'nbGraines' ? '2' : '600')).join(' '));
  const btn = d.getElementById('btnLancer') || d.getElementById('btnRun') || [...d.querySelectorAll('button')].find(b => /lancer|exécuter|run/i.test(b.textContent));
  console.log('bouton :', btn && (btn.id || btn.textContent.trim()));
  if (btn) { btn.click(); for (let i = 0; i < 120 && !/Terminé/.test(d.getElementById('statut').textContent); i++) await attendre(500); }
  for (const id of ['statut','resume','detail']) console.log(id + ' : ' + (d.getElementById(id).textContent.replace(/\s+/g,' ').trim().slice(0,260) || '(vide)'));
  if (!/Terminé/.test(d.getElementById('statut').textContent)) erreurs.push('le batch ne s\'est pas terminé');
  console.log(erreurs.length ? 'ERREURS: ' + erreurs.join(' | ') : 'aucune erreur JavaScript');
  process.exit(erreurs.length ? 1 : 0);
})();
