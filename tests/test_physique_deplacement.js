// PHYSIQUE — gravité, collisions, déplacement et fuite :
//  - gravité à 0 % : plus de chute ; à 100 % : la cellule coule
//  - deux cellules confondues finissent par se séparer
//  - le déplacement ne modifie jamais l'ADN ; une cellule immobile ne scanne pas les prédateurs
const { assert, test, neuf, monde, cellule, bilan } = require('./_outils');
const ctx = neuf(); const { Environnement, Cellule, CONFIG } = ctx;   // monde partagé par les cas qui lisent directement ces noms

console.log('\n=== GRAVITÉ ===');
test('gravité à 0 % : la cellule ne coule plus (elle remonte légèrement, poussée par sa flottabilité)', () => {
    const ctx = neuf(); const env = monde(ctx);
    env.facteurGravite = 0;
    const c = cellule(ctx, env, 400, 300);
    for (let i = 0; i < 30; i++) c.updatePhysique(env);
    assert.ok(c.y <= 300, `la cellule a coulé jusqu'à y = ${c.y}`);
    assert.ok(c.vitesseVerticaleCourante <= 0);
});
test('gravité à 100 % : la cellule coule toujours (garde-fou)', () => {
    const ctx = neuf(); const env = monde(ctx);
    env.facteurGravite = 1;
    const c = cellule(ctx, env, 400, 300);
    for (let i = 0; i < 30; i++) c.updatePhysique(env);
    assert.ok(c.y > 300, `y = ${c.y}`);
});

console.log('\n=== COLLISIONS ===');
test('deux cellules confondues finissent par se séparer', () => {
  const env = new Environnement(3); env.cellules.length = 0; env.gridCellules.clear();
  env.chanceSediment = 0; env.facteurLumiere = 0; env.lumierePic = 0;
  const mk = () => { const c = new Cellule(300, 300, null, env.rng); env.cellules.push(c); env.gridCellules.insert(c, c.x, c.y); return c; };
  const a = mk(), b = mk();
  for (let i = 0; i < 20; i++) { a.updateCollisions(env); b.updateCollisions(env); }
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.5, 'les cellules sont restées superposées');
});

console.log('=== 6. DÉPLACEMENT ET FUITE ===');
test("deplacementParDefaut ne modifie pas l'ADN, même avec une armure", () => {
    const { Environnement, Cellule } = neuf();
    const env = new Environnement(9);
    const c = new Cellule(300, 300, null, env.rng);
    Object.assign(c.adn, { peutBouger: true, vitesseMax: 2, aArmure: true, armure: 1 });
    c.comportement = c._choisirComportement();
    let vu = null; c.comportement.seDeplacer = (cell, v) => { vu = v; };
    c.deplacementParDefaut();
    assert.strictEqual(c.adn.vitesseMax, 2);
    assert.ok(vu < 2 && vu > 0, `vitesse effective attendue < 2, reçue ${vu}`);
});
test("une cellule immobile ne scanne pas les prédateurs", () => {
    const { Environnement, Cellule } = neuf();
    const env = new Environnement(9);
    const c = new Cellule(300, 300, null, env.rng);
    let appels = 0; c.detecterPredateur = () => { appels++; return null; };
    c.updateComportement(env);
    assert.strictEqual(appels, 0);
});
test("l'ADN de départ contient l'odorat (peutSentir / odorat)", () => {
    const { Environnement, Cellule } = neuf();
    const c = new Cellule(1, 1, null, new Environnement(1).rng);
    assert.strictEqual(c.adn.peutSentir, false); assert.strictEqual(c.adn.odorat, 0);
});

bilan();
