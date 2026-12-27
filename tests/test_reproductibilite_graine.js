const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const dir = process.argv[2] || path.join(__dirname, '..');  // par défaut : dossier parent du test, d'où qu'on le lance
function charger() {
  const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, structuredClone });
  // Math.random est PIÉGÉ : si le noyau l'appelle, le test échoue.
  const M = Object.create(Math); M.random = () => { throw new Error('Math.random appelé dans le noyau !'); };
  ctx.Math = M;
  const files = require(path.join(dir, 'manifest.js')).fichiers('simulation', 'lancement', 'sauvegarde');
  vm.runInContext(files.map(f => fs.readFileSync(`${dir}/${f}.js`, 'utf8')).join('\n;\n') + '\n;this.Environnement=Environnement;this.Enregistreur=Enregistreur;this.creerPRNG=creerPRNG;this.Cellule=Cellule;this.CONFIG=CONFIG;', ctx);
  return ctx;
}
const ctx = charger();
const empreinte = (env) => {
  let h = 0; const add = (v) => { h = (Math.imul(h ^ Math.round(v * 1e6), 16777619) + 12345) | 0; };
  for (const c of env.cellules) { add(c.x); add(c.y); add(c.energie); add(c.adn.taille); }
  for (const n of env.sediments) { add(n.x); add(n.y); add(n.valeur); }
  for (const c of env.cadavres) { add(c.x); add(c.y); add(c.biomasseRestante); }
  return h + '|' + env.cellules.length + '|' + env.sediments.length + '|' + env.cadavres.length;
};
const regler = (env) => { env.cascadeActive = true; env.modeSediment = 'auto'; env.modeLumiere = 'auto'; env.courant = 0.3; };
const jouer = (env, n) => { for (let i = 0; i < n; i++) env.updateLogique(); return env; };
const N = 1500;

// 1. Même graine => même monde ; graines différentes => mondes différents (Math.random piégé : prouve que le noyau n'y touche plus)
const a = new ctx.Environnement(42); regler(a); jouer(a, N);
const b = new ctx.Environnement(42); regler(b); jouer(b, N);
const c = new ctx.Environnement(43); regler(c); jouer(c, N);
assert.strictEqual(empreinte(a), empreinte(b), 'même graine => même monde');
assert.notStrictEqual(empreinte(a), empreinte(c), 'graines différentes => mondes différents');
console.log('1. reproductibilité OK  (graine 42 x2 identiques, graine 43 différente)  ', empreinte(a));

// 2. reinitialiser(graine) sur un monde déjà vécu == monde neuf
const d = new ctx.Environnement(7); regler(d); jouer(d, 600);
d.reinitialiser(42); jouer(d, N);
assert.strictEqual(empreinte(d), empreinte(a), 'reinitialiser(42) == neuf(42)');
assert.strictEqual(d.graine, 42);
console.log('2. reinitialiser(42) après 600 cycles == monde neuf 42 : OK');

// 3. Sans graine : tirage aléatoire, différent d'un monde à l'autre, et rejouable via env.graine
const e1 = new ctx.Environnement(), e2 = new ctx.Environnement();
assert.notStrictEqual(e1.graine, e2.graine);
regler(e1); jouer(e1, 500);
const e3 = new ctx.Environnement(e1.graine); regler(e3); jouer(e3, 500);
assert.strictEqual(empreinte(e1), empreinte(e3));
console.log('3. graine aléatoire', e1.graine, 'puis rejouée à l\'identique : OK');

// 4. Snapshot : graine + état du générateur sauvegardés puis restaurés
const enr = new ctx.Enregistreur();
const f = new ctx.Environnement(99); regler(f); jouer(f, 800);
const snap = JSON.parse(JSON.stringify(enr.creerSnapshot(f)));
assert.strictEqual(snap.metadata.graine, 99);
const g = new ctx.Environnement(5);
enr.restaurerSnapshot(snap, g);
assert.strictEqual(g.graine, 99);
assert.strictEqual(g.rng.lireEtat(), f.rng.lireEtat());
assert.strictEqual(g.rng(), f.rng());
console.log('4. snapshot : graine et état du générateur restaurés : OK');

// 5. Invariants d'intégrité des grilles
for (const env of [a, d, e1, g]) {
  assert.strictEqual(env.gridCellules.stats.totalObjects, env.cellules.length);
  assert.strictEqual(env.gridSediments.stats.totalObjects, env.sediments.length);
  assert.strictEqual(env.gridCadavres.stats.totalObjects, env.cadavres.length);
  assert.ok(env.sediments.every(n => n.valeur > 0));
}
console.log('5. grilles cohérentes avec les tableaux : OK');

// 6. Cellule sans rng => erreur explicite
assert.throws(() => new ctx.Cellule(0, 0, null, null), /rng/);
console.log('6. Cellule sans rng refusée : OK');
