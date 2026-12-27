// L'Enregistreur est réparti sur plusieurs fichiers (persistence/Enregistreur*.js : la classe + des méthodes ajoutées au prototype).
//  1. ORGANISATION : la classe est chargée en premier, toute l'API est présente, les méthodes ne fuient pas dans les instances
//  2. HISTORIQUE ET CSV : enregistrerFrame, reinitialiser, genererCSV
//  3. ANCIENS FORMATS : refusés avec un message clair, sans toucher au monde en cours
const assert = require('assert');
let echecs = 0;
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };
const neuf = () => require('./charger')();
const MANIFEST = require('../manifest.js');

// ------------------------------------------------------------
console.log('=== 1. ORGANISATION ===');
const PUBLIQUES = ['enregistrerFrame', 'reinitialiser', 'genererCSV', 'creerSnapshot', 'restaurerSnapshot'];
const INTERNES  = ['_configSerialisable', '_erreur', '_estObjet', '_genre', '_objet', '_tableau', '_nombre', '_entier', '_planifier',
                   '_preparerSnapshot', '_appliquerSnapshot'];
test("la classe est le premier fichier du groupe « sauvegarde » (les autres l'étendent)", () => {
    assert.strictEqual(MANIFEST.sauvegarde[0], 'persistence/Enregistreur');
    assert.ok(MANIFEST.sauvegarde.length > 1, 'les extensions de la classe ne sont plus listées');
});
test("toute l'API publique de l'Enregistreur est présente", () => {
    const { Enregistreur } = neuf();
    for (const m of PUBLIQUES) assert.strictEqual(typeof Enregistreur.prototype[m], 'function', `méthode publique absente : ${m}`);
});
test('toutes les méthodes internes sont présentes (aucune perdue en déplaçant du code d\'un fichier à l\'autre)', () => {
    const { Enregistreur } = neuf();
    for (const m of INTERNES) assert.strictEqual(typeof Enregistreur.prototype[m], 'function', `méthode interne absente : ${m}`);
});
test("une instance ne contient que son état (les méthodes restent sur le prototype)", () => {
    const { Enregistreur } = neuf();
    assert.deepStrictEqual(Object.keys(new Enregistreur()).sort(), ['donnees', 'enregistrementActif', 'frequence']);
});

// ------------------------------------------------------------
console.log('=== 2. HISTORIQUE ET CSV ===');
test("enregistrerFrame : rien hors fréquence, des statistiques sur une frame d'enregistrement", () => {
    const { Environnement, Enregistreur } = neuf();
    const env = new Environnement(2), rec = new Enregistreur(); rec.frequence = 10;
    let renvoyees = 0;
    for (let i = 0; i < 25; i++) { env.updateLogique(); const s = rec.enregistrerFrame(env); if (s) { renvoyees++; assert.ok('frame' in s && 'timestamp' in s); } }
    assert.strictEqual(renvoyees, 2);                 // cycles 10 et 20
    assert.strictEqual(rec.donnees.length, 2);
});
test("enregistrement désactivé : les statistiques sont renvoyées mais pas gardées", () => {
    const { Environnement, Enregistreur } = neuf();
    const env = new Environnement(2), rec = new Enregistreur(); rec.frequence = 5; rec.enregistrementActif = false;
    let renvoyees = 0;
    for (let i = 0; i < 12; i++) { env.updateLogique(); if (rec.enregistrerFrame(env)) renvoyees++; }
    assert.strictEqual(renvoyees, 2); assert.strictEqual(rec.donnees.length, 0);
});
test('reinitialiser vide l\'historique', () => {
    const { Enregistreur } = neuf();
    const rec = new Enregistreur(); rec.donnees = [{ a: 1 }];
    rec.reinitialiser(); assert.strictEqual(rec.donnees.length, 0);
});
test('genererCSV : null si vide, échappements (virgule, guillemet, retour à la ligne), valeurs absentes vides', () => {
    const { Enregistreur } = neuf();
    const rec = new Enregistreur();
    assert.strictEqual(rec.genererCSV(), null);
    rec.donnees = [{ a: 1, b: 'x,y', c: 'q"r' }, { a: null, b: 'l1\nl2' }];
    assert.strictEqual(rec.genererCSV(), 'a,b,c\n1,"x,y","q""r"\n,"l1\nl2",');
});

// ------------------------------------------------------------
console.log('=== 3. ANCIENS FORMATS DE SNAPSHOT : REFUSÉS ===');
const copie = (o) => JSON.parse(JSON.stringify(o));
const empreinte = (env, rec) => JSON.stringify([env.cycle, env.cellules.length, env.sediments.length, env.cadavres.length, env.rng.lireEtat(), env.graine, rec.donnees]);
const refus = (nom, abime, motif) => test(`${nom} : refusé avec un message clair, et le monde en cours reste intact`, () => {
    const ctx = neuf();
    const src = new ctx.Environnement(5); src.avancer(40);
    const f = copie(new ctx.Enregistreur().creerSnapshot(src)); abime(f);
    const env = new ctx.Environnement(3), rec = new ctx.Enregistreur(); env.avancer(20); rec.donnees = [{ garde: 1 }];
    const avant = empreinte(env, rec), liste = env.cellules;
    assert.throws(() => rec.restaurerSnapshot(f, env), (e) => /Snapshot invalide/.test(e.message) && motif.test(e.message), 'message attendu : ' + motif);
    assert.strictEqual(empreinte(env, rec), avant);
    assert.strictEqual(env.cellules, liste);
});
refus('fichier sans metadata', (f) => { delete f.metadata; }, /numéro de version absent/);
refus('fichier sans numéro de version', (f) => { delete f.metadata.version; }, /numéro de version absent/);
refus('version 3 (ancien format)', (f) => { f.metadata.version = 3; }, /version 3 non prise en charge/);
refus('version 0', (f) => { f.metadata.version = 0; }, /version 0 non prise en charge/);
test('un snapshot (version 4) se recharge', () => {
    const ctx = neuf(); const src = new ctx.Environnement(5); src.avancer(40);
    const f = copie(new ctx.Enregistreur().creerSnapshot(src));
    const env = new ctx.Environnement(3), rec = new ctx.Enregistreur();
    assert.doesNotThrow(() => rec.restaurerSnapshot(f, env));
    assert.strictEqual(env.cellules.length, src.cellules.length);
});

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
