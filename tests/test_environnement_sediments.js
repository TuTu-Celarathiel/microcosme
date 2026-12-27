// ENVIRONNEMENT — sédiments et cadavres :
//  - cadavres → sédiments : jamais sous VALEUR_MINIMALE_CADAVRE (sauf poussière finale), rien ne se perd, décomposition plafonnée
//  - plafond global des sédiments : au-delà de MAX_SEDIMENT_TOTAL, fusion dans un voisin (énergie conservée)
const { assert, test, neuf, vide, somme, cadavre, bilan } = require('./_outils');

console.log('=== 1. CADAVRES ET SÉDIMENTS ===');
test('_creerSedimentsDepuisBiomasse : somme exacte, aucun sédiment sous le minimum quand le total le permet', () => {
    const ctx = neuf(); const MIN = ctx.CONFIG.VALEUR_MINIMALE_CADAVRE;
    for (const [total, nombre] of [[7, 10], [23, 100], [1000, 3], [MIN, 1], [MIN * 3.7, 50]]) {
        const env = vide(ctx);
        env._creerSedimentsDepuisBiomasse(100, 100, total, nombre, 0, 0);
        assert.ok(Math.abs(somme(env.sediments, 'valeur') - total) < 1e-9, `somme ${somme(env.sediments, 'valeur')} ≠ ${total}`);
        assert.ok(env.sediments.every(s => s.valeur >= MIN - 1e-9), `sédiment sous ${MIN} pour total ${total}, nombre ${nombre}`);
    }
});
test('_creerSedimentsDepuisBiomasse : un total sous le minimum devient UN sédiment (poussière), rien ne disparaît', () => {
    const ctx = neuf(); const env = vide(ctx);
    env._creerSedimentsDepuisBiomasse(100, 100, 2.5, 4, 0, 0);
    assert.strictEqual(env.sediments.length, 1);
    assert.ok(Math.abs(env.sediments[0].valeur - 2.5) < 1e-12);
    env._creerSedimentsDepuisBiomasse(100, 100, 0, 3, 0, 0); env._creerSedimentsDepuisBiomasse(100, 100, -1, 3, 0, 0);
    assert.strictEqual(env.sediments.length, 1, 'total nul ou négatif : aucun sédiment');
});
test('simulation (graine 42, 3000 cycles) : tout sédiment issu d\'un cadavre atteint le minimum, sauf la poussière finale', () => {
    const ctx = neuf(); const MIN = ctx.CONFIG.VALEUR_MINIMALE_CADAVRE;
    const env = new ctx.Environnement(42);
    let enCadavres = false, totalCourant = Infinity, nbCadavreSed = 0, sousMin = 0;
    const creer = env._creerSedimentsDepuisBiomasse.bind(env);
    env._creerSedimentsDepuisBiomasse = (x, y, total, ...r) => { totalCourant = total; creer(x, y, total, ...r); totalCourant = Infinity; };
    const ajouter = env.ajouterSediments.bind(env);
    env.ajouterSediments = (x, y, e, r) => { if (enCadavres) { nbCadavreSed++; if (e < MIN - 1e-9 && totalCourant >= MIN) sousMin++; } return ajouter(x, y, e, r); };
    const maj = env.mettreAJourCadavres.bind(env);
    env.mettreAJourCadavres = () => { enCadavres = true; maj(); enCadavres = false; };
    for (let i = 0; i < 3000; i++) env.updateLogique();
    assert.ok(nbCadavreSed > 50, 'trop peu de sédiments de cadavres observés : ' + nbCadavreSed);
    assert.strictEqual(sousMin, 0, sousMin + ' sédiment(s) sous le minimum sur ' + nbCadavreSed);
});
test('un cadavre épuisé rend TOUT au monde : accumulé + résidu → sédiments, cadavre retiré', () => {
    const ctx = neuf(); const env = vide(ctx);
    // résidu sous le seuil (4 < 5) et accumulé trop petit pour une éjection (3 < 5) : avant, tout disparaissait
    const cad = cadavre(env, { biomasseRestante: 4, biomasseAccumulee: 3, vitesseDecomposition: 0 });
    env.mettreAJourCadavres();
    assert.strictEqual(env.cadavres.length, 0, 'cadavre retiré');
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - 7) < 1e-9, 'sédiments : ' + somme(env.sediments, 'valeur') + ' au lieu de 7');
    assert.strictEqual(env.gridCadavres.objectToIndex.has(cad), false, 'retiré de la grille');
});
test('un cadavre mangé (biomasse restante 0) rend son accumulé', () => {
    const ctx = neuf(); const env = vide(ctx);
    cadavre(env, { biomasseRestante: 0, biomasseAccumulee: 40, vitesseDecomposition: 0 });
    env.mettreAJourCadavres();
    assert.strictEqual(env.cadavres.length, 0);
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - 40) < 1e-9);
});
test('énergie conservée sur la vie entière d\'un cadavre (décomposition, éjections, fin)', () => {
    const ctx = neuf(); const env = vide(ctx, 11);
    cadavre(env, { biomasseRestante: 500, biomasseInitiale: 500, vitesseDecomposition: 0.004, prochainEjection: 30 });
    for (let i = 0; i < 4000 && env.cadavres.length; i++) env.mettreAJourCadavres();
    assert.strictEqual(env.cadavres.length, 0, 'le cadavre doit finir par disparaître');
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - 500) < 1e-6, 'sédiments : ' + somme(env.sediments, 'valeur') + ' au lieu de 500');
});
test('vitesse de décomposition plafonnée : jamais de biomasse négative ni d\'énergie créée', () => {
    const ctx = neuf(); const env = vide(ctx); const MAX = ctx.CONFIG.CADAVRE.VITESSE_MAX;
    const cad = cadavre(env, { biomasseRestante: 1000, biomasseInitiale: 1000, vitesseDecomposition: 0.9 });
    for (let i = 0; i < 200 && env.cadavres.length; i++) {
        env.mettreAJourCadavres();
        assert.ok(cad.vitesseDecomposition <= MAX + 1e-12, 'vitesse ' + cad.vitesseDecomposition);
        assert.ok(cad.biomasseRestante >= 0, 'biomasse négative');
    }
    assert.ok(Math.abs(somme(env.sediments, 'valeur') + cad.biomasseAccumulee + cad.biomasseRestante - 1000) < 1e-6, 'conservation');
});
test('cellule morte trop petite pour un cadavre : sa biomasse devient un sédiment', () => {
    const ctx = neuf(); const env = vide(ctx);
    const c = new ctx.Cellule(200, 100, null, env.rng);
    c.vivante = false; c.energie = 0; c.structure = 1; c.energieEnDigestionProie = 0; c.energieEnDigestionSediment = 0;
    const biomasse = c.calculerBiomasseMort();
    assert.ok(biomasse > 0 && biomasse < ctx.CONFIG.VALEUR_MINIMALE_CADAVRE, 'préparation : biomasse ' + biomasse);
    env.cellules.push(c); env.gridCellules.reconstruire(env.cellules);
    env.recyclerCellulesMortes();
    assert.strictEqual(env.cadavres.length, 0);
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - biomasse) < 1e-9, 'sédiments ' + somme(env.sediments, 'valeur') + ' ≠ ' + biomasse);
});


console.log('\n=== PLAFOND GLOBAL DES SÉDIMENTS (MAX_SEDIMENT_TOTAL) ===');
test("sous le plafond, chaque sédiment est créé normalement", () => {
    const ctx = neuf(); const env = vide(ctx); ctx.CONFIG.MAX_SEDIMENT_TOTAL = 50;
    for (let i = 0; i < 30; i++) env.ajouterSediments(10 + i * 20, 100, 10, 1);
    assert.strictEqual(env.sediments.length, 30);
});
test("au plafond, la valeur est fusionnée dans un voisin : le nombre n'augmente plus et l'énergie est conservée", () => {
    const ctx = neuf(); const env = vide(ctx); ctx.CONFIG.MAX_SEDIMENT_TOTAL = 50;
    for (let i = 0; i < 400; i++) env.ajouterSediments((i * 37) % 780 + 10, (i * 53) % 500 + 20, 10, 1);
    assert.strictEqual(env.sediments.length, 50, 'sédiments : ' + env.sediments.length);
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - 4000) < 1e-6, 'énergie totale ' + somme(env.sediments, 'valeur') + ' ≠ 4000');
    assert.strictEqual(env.gridSediments.stats.totalObjects, 50, 'la grille suit les sédiments');
});
test("le plafond s'applique aussi aux sédiments issus de cadavres (_creerSedimentsDepuisBiomasse)", () => {
    const ctx = neuf(); const env = vide(ctx); ctx.CONFIG.MAX_SEDIMENT_TOTAL = 20;
    for (let i = 0; i < 20; i++) env.ajouterSediments(10 + i * 30, 100, 10, 1);
    env._creerSedimentsDepuisBiomasse(300, 100, 500, 40, 20, 15);
    assert.strictEqual(env.sediments.length, 20);
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - 700) < 1e-6, 'énergie totale ' + somme(env.sediments, 'valeur'));
});
test("par défaut, le plafond est hors d'atteinte d'un monde ordinaire (la dynamique n'est pas modifiée)", () => {
    const ctx = neuf(); assert.ok(ctx.CONFIG.MAX_SEDIMENT_TOTAL >= 3 * ctx.CONFIG.MAX_SEDIMENT_ECRAN, 'plafond ' + ctx.CONFIG.MAX_SEDIMENT_TOTAL);
    const env = new ctx.Environnement(42); let max = 0;
    for (let i = 0; i < 1500; i++) { env.updateLogique(); max = Math.max(max, env.sediments.length); }
    assert.ok(max < ctx.CONFIG.MAX_SEDIMENT_TOTAL, 'maximum atteint : ' + max);
});

console.log('\n=== 3. PLUIE PAR DÉFAUT ET SÉDIMENTS FUSIONNÉS ===');
test('pluie par défaut : 0 % — le monde et CONFIG.FACTEUR_PLUIE_DEFAUT sont alignés, rien ne tombe sans réglage', () => {
    const ctx = neuf(); const C = ctx.CONFIG;
    assert.strictEqual(C.FACTEUR_PLUIE_DEFAUT, 0);
    const env = new ctx.Environnement(3);
    assert.strictEqual(env.chanceSediment, 0);
    env.cellules.length = 0; env.gridCellules.clear();   // aucune cellule, donc aucun cadavre : seule la pluie crée des sédiments
    for (let i = 0; i < 300; i++) env.updateLogique();
    assert.strictEqual(env.sediments.length, 0, 'aucun sédiment sans pluie');
    env.chanceSediment = C.CHANCE_SEDIMENT;
    for (let i = 0; i < 300; i++) env.updateLogique();
    assert.ok(env.sediments.length > 0, 'à 100 % de pluie, des sédiments tombent');
});
test('la pluie par défaut suit CONFIG.FACTEUR_PLUIE_DEFAUT (source unique : batch.html et index.html s\'y alignent)', () => {
    const ctx = neuf(); ctx.CONFIG.FACTEUR_PLUIE_DEFAUT = 0.4;
    const env = new ctx.Environnement(3);
    assert.ok(Math.abs(env.chanceSediment - 0.4 * ctx.CONFIG.CHANCE_SEDIMENT) < 1e-12);
});
test('sédiment fusionné au plafond : le rayon suit la valeur (surface proportionnelle), l\'énergie est conservée', () => {
    const ctx = neuf(); const env = vide(ctx); ctx.CONFIG.MAX_SEDIMENT_TOTAL = 1;
    env.ajouterSediments(100, 100, 100, 2);
    env.ajouterSediments(101, 100, 300, 1);   // plafond atteint : fusion dans le voisin
    assert.strictEqual(env.sediments.length, 1);
    const n = env.sediments[0];
    assert.strictEqual(n.valeur, 400);
    assert.ok(Math.abs(n.rayon - 2 * Math.sqrt(400 / 100)) < 1e-12, 'rayon : ' + n.rayon);   // ×2 pour une valeur ×4
});


bilan();
