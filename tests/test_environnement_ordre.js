// ENVIRONNEMENT — boucle de mise à jour et réglages :
//  - ordre de mise à jour mélangé à chaque frame, reproductible
//  - constantes exposées dans CONFIG (gravité et résistance des particules, absorption de la lumière, bloc CADAVRE)
//  - naissances massives dans une même frame
const { assert, test, neuf, vide, somme, bilan } = require('./_outils');

console.log('\n=== 5. ORDRE DE MISE À JOUR ===');
function ordres(ctx, graine, frames) {
    const env = new ctx.Environnement(graine); const seq = [];
    for (let i = 0; i < 50; i++) env.updateLogique();   // laisse la population se former
    const ids = new Map(); let nb = 0;
    for (const c of env.cellules) ids.set(c, nb++);   // identifiant = indice dans le tableau au départ (les nouveau-nés suivent)
    const orig = ctx.Cellule.prototype.update;
    ctx.Cellule.prototype.update = function(e) { if (!ids.has(this)) ids.set(this, nb++); seq.push(ids.get(this)); return orig.call(this, e); };
    for (let i = 0; i < frames; i++) { seq.push('|'); env.updateLogique(); }
    ctx.Cellule.prototype.update = orig;
    return { seq, env };
}
test('ordre mélangé : chaque cellule vivante passe une fois par frame, dans un ordre qui change', () => {
    const ctx = neuf(); const { seq } = ordres(ctx, 42, 3);
    const frames = seq.join(',').split('|').slice(1).map(f => f.split(',').filter(x => x !== '').map(Number));
    for (const f of frames) assert.strictEqual(new Set(f).size, f.length, 'cellule passée deux fois dans une frame');
    assert.ok(frames[0].length > 20, 'population trop petite : ' + frames[0].length);
    assert.notDeepStrictEqual(frames[0], frames[1], 'même ordre deux frames de suite');
    assert.notDeepStrictEqual(frames[0], [...frames[0]].sort((a, b) => a - b), 'ordre identique à celui du tableau');
});
test('ordre mélangé : reproductible (même graine → même déroulement), différent avec une autre graine', () => {
    const a = ordres(neuf(), 42, 120), b = ordres(neuf(), 42, 120), c = ordres(neuf(), 43, 120);
    assert.deepStrictEqual(a.seq, b.seq, 'deux exécutions identiques doivent suivre le même ordre');
    assert.strictEqual(a.env.cellules.length, b.env.cellules.length);
    assert.notDeepStrictEqual(a.seq, c.seq, 'une autre graine doit donner un autre ordre');
});
test('grilles cohérentes après beaucoup de frames en ordre mélangé', () => {
    const ctx = neuf(); const env = new ctx.Environnement(7);
    for (let i = 0; i < 800; i++) env.updateLogique();
    assert.ok(env.cellules.every(c => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.energie)));
});

console.log('\n=== 6. CONSTANTES DANS CONFIG ===');
test('les constantes exposées existent avec leurs valeurs d\'origine', () => {
    const { CONFIG } = neuf();
    assert.strictEqual(CONFIG.GRAVITE_PARTICULES, 0.05);
    assert.strictEqual(CONFIG.RESISTANCE_EAU_PARTICULES, 0.95);
    assert.strictEqual(CONFIG.ABSORPTION_LUMIERE_PROFONDEUR, 0.008);
    const C = CONFIG.CADAVRE;
    assert.deepStrictEqual([C.ACCELERATION_AU_FOND, C.PREMIER_DELAI_MIN, C.PREMIER_DELAI_ALEA, C.DELAI_MIN, C.DELAI_ALEA], [1.01, 30, 90, 20, 180]);
    assert.ok(C.VITESSE_MAX > 0 && C.VITESSE_MAX <= 1);
});
test('la lumière suit CONFIG.ABSORPTION_LUMIERE_PROFONDEUR (0 = aucune absorption par l\'eau)', () => {
    const ctx = neuf(); const env = vide(ctx); env.modeLumiere = 'manuel'; env.facteurLumiere = 1;
    ctx.CONFIG.ABSORPTION_LUMIERE_PROFONDEUR = 0;
    assert.strictEqual(env.decomposerLumiere(100, 700).profondeur, 1);
    ctx.CONFIG.ABSORPTION_LUMIERE_PROFONDEUR = 0.008;
    assert.ok(env.decomposerLumiere(100, 700).profondeur < 0.01);
});
test('la gravité des particules suit CONFIG.GRAVITE_PARTICULES', () => {
    const ctx = neuf(); const env = vide(ctx);
    const s = { x: 300, y: 100, valeur: 50, rayon: 3, vitesseX: 0, vitesseY: 0 };
    env.sediments.push(s); env.gridSediments.insert(s, s.x, s.y);
    ctx.CONFIG.GRAVITE_PARTICULES = 0;
    for (let i = 0; i < 20; i++) env.mettreAJourSediments();
    assert.ok(Math.abs(s.y - 100) < 1e-6 || s.vitesseY === 0, 'sans gravité le sédiment ne tombe pas (y = ' + s.y + ')');
});


console.log('\n=== NAISSANCES MASSIVES EN UNE FRAME ===');
test("un très grand nombre de naissances dans la même frame ne fait pas dépasser la pile d'appels (pas de push(...tableau))", () => {
    const ctx = neuf(); const env = vide(ctx);
    const N = 250000;                                     // push(...N éléments) lève RangeError au-delà de ~120 000 sous V8
    const faux = () => ({ x: 400, y: 300, tailleActuelle: 1, adn: { taille: 1, peutPhagocyter: false, phagocytose: 0 } });
    const mere = () => Object.assign(faux(), { vivante: true, update: () => faux() });
    for (let i = 0; i < N; i++) env.cellules.push(mere());
    env.gridCellules.reconstruire(env.cellules);
    env.mettreAJourCellules();
    assert.strictEqual(env.cellules.length, 2 * N, 'cellules après les naissances : ' + env.cellules.length);
});

bilan();
