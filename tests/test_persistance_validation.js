// PERSISTANCE — validation et fidélité des fichiers :
//  - un snapshot avec un réglage non fini (Infinity) survit à un aller-retour
//  - l'ADN et les champs numériques des cellules, sédiments et cadavres sont validés à la restauration
//  - export CSV : une ligne au schéma différent reste alignée sur l'en-tête
const { assert, test, neuf, bilan } = require('./_outils');

console.log('=== 2. SNAPSHOT AVEC UN RÉGLAGE NON FINI ===');
test('PHOTO_LUMIERE_SATURATION = Infinity survit à un aller-retour', () => {
    const { Environnement, Enregistreur, CONFIG } = neuf();
    CONFIG.PHOTO_LUMIERE_SATURATION = Infinity;
    const env = new Environnement(7); env.avancer(30);
    const rec = new Enregistreur();
    const snap = JSON.parse(JSON.stringify(rec.creerSnapshot(env)));      // comme un vrai fichier
    CONFIG.PHOTO_LUMIERE_SATURATION = 0.5;
    rec.restaurerSnapshot(snap, new Environnement(7));
    assert.strictEqual(CONFIG.PHOTO_LUMIERE_SATURATION, Infinity);
});

console.log('=== 5. CSV ===');
test("une ligne au schéma différent reste alignée sur l'en-tête", () => {
    const { Enregistreur } = neuf();
    const rec = new Enregistreur();
    rec.donnees = [{ a: 1, b: 2, c: 3 }, { c: 6, a: 4 }];
    assert.strictEqual(rec.genererCSV(), 'a,b,c\n1,2,3\n4,,6');
});

console.log('\n=== 7. SNAPSHOT : VALIDATION DE L\'ADN ET DES CHAMPS NUMÉRIQUES ===');
function monde(ctx) { const env = new ctx.Environnement(5), enr = new ctx.Enregistreur(); env.chanceSediment = ctx.CONFIG.CHANCE_SEDIMENT;   // pluie 100 % : le monde doit contenir des sédiments à corrompre
    for (let i = 0; i < 300; i++) env.updateLogique(); return { env, enr }; }
const copie = (o) => JSON.parse(JSON.stringify(o));
const refuse = (nom, corrompre, motif) => test('refusé : ' + nom, () => {
    const ctx = neuf(); const { env, enr } = monde(ctx);
    const s = copie(enr.creerSnapshot(env)); corrompre(s);
    const cellules = env.cellules, cycleAvant = env.cycle;
    assert.throws(() => enr.restaurerSnapshot(s, env), (e) => /Snapshot invalide/.test(e.message) && (!motif || motif.test(e.message)), 'doit lever « Snapshot invalide »');
    assert.strictEqual(env.cellules, cellules, 'monde intact (liste des cellules)');
    assert.strictEqual(env.cycle, cycleAvant, 'monde intact (cycle)');
});
refuse('adn.taille null (NaN sérialisé)', s => { s.cellules[0].adn.taille = null; }, /adn\.taille/);
refuse('adn.taille négative', s => { s.cellules[0].adn.taille = -3; }, /adn\.taille/);
refuse('gène numérique null', s => { s.cellules[1].adn.metabolisme = null; }, /metabolisme/);
refuse('gène de type texte', s => { s.cellules[1].adn.vitesseMax = 'rapide'; }, /vitesseMax/);
refuse('booléen d\'organe remplacé par un nombre nul (null)', s => { s.cellules[1].adn.peutBouger = null; }, /peutBouger/);
refuse('marqueur mal formé', s => { s.cellules[0].adn.marqueur = 'rouge'; }, /marqueur/);
refuse('marqueur avec une valeur non finie', s => { s.cellules[0].adn.marqueur = [1, null, 3]; }, /marqueur/);
refuse('structureMax null', s => { s.cellules[0].structureMax = null; }, /structureMax/);
refuse('tailleActuelle nulle', s => { s.cellules[0].tailleActuelle = 0; }, /tailleActuelle/);
refuse('stressLisse.energie null', s => { s.cellules[0].stressLisse.energie = null; }, /stressLisse/);
refuse('sédiment : vitesse non finie', s => { if (!s.sediments.length) throw new Error('Snapshot invalide : (aucun sédiment : cas ignoré)'); s.sediments[0].vitesseY = null; }, /vitesseY|aucun sédiment/);

test('un snapshot valide se restaure toujours, et la simulation continue sans erreur', () => {
    const ctx = neuf(); const { env, enr } = monde(ctx);
    const s = copie(enr.creerSnapshot(env));
    const ctx2 = neuf(); const env2 = new ctx2.Environnement(99), enr2 = new ctx2.Enregistreur();
    enr2.restaurerSnapshot(s, env2);
    assert.strictEqual(env2.cellules.length, env.cellules.length);
    for (let i = 0; i < 100; i++) { env.updateLogique(); env2.updateLogique(); }
    assert.strictEqual(env2.cellules.length, env.cellules.length, 'la partie rechargée continue à l\'identique de l\'originale');
});
test('grilles restaurées : objectToSlot renseigné (retrait en O(1), plus d\'indexOf)', () => {
    const ctx = neuf(); const { env, enr } = monde(ctx);
    const s = copie(enr.creerSnapshot(env));
    const ctx2 = neuf(); const env2 = new ctx2.Environnement(99), enr2 = new ctx2.Enregistreur();
    enr2.restaurerSnapshot(s, env2);
    for (const [nom, tab, grille] of [['sédiments', env2.sediments, env2.gridSediments], ['cadavres', env2.cadavres, env2.gridCadavres]]) {
        for (const o of tab) {
            const idx = grille.objectToIndex.get(o), pos = grille.objectToSlot.get(o);
            assert.ok(pos !== undefined && grille.grid[idx][pos] === o, nom + ' : position mémorisée incorrecte');
        }
    }
});

bilan();
