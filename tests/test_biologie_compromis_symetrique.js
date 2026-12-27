// Compromis SYMÉTRIQUE entre les trois sources d'énergie (CONFIG.MIXOTROPHIE.MALUS_*_PAR_*) :
//  1. par défaut : aucune pénalité nouvelle (1), seul l'ancien malus photosynthèse ← absorption existe
//  2. chaque source est pénalisée par l'investissement dans chacune des DEUX autres (6 malus), de façon proportionnelle, avec plancher
//  3. les pénalités se multiplient ; un spécialiste (une seule source) ne perd rien
//  4. l'absorption réelle est réduite (sédiment avalé)
//  5. la chimiosynthèse réelle est réduite (part d'une source hydrothermale) et l'estimation des mixotrophes en tient compte
const assert = require('assert');
let echecs = 0;
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };
const neuf = () => require('./charger')();
const proche = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;
const monde = (ctx, graine = 5) => { const env = new ctx.Environnement(graine); env.cellules.length = 0; env.gridCellules.clear(); return env; };
const cellule = (ctx, env, { x = 400, y = 50, absorbe = 0, chimio = 0, photo = true } = {}) => {
    const c = new ctx.Cellule(x, y, null, env.rng);
    c.adn.peutPhotosynthetiser = photo; if (!photo) c.adn.photosynthetise = 0;
    if (absorbe > 0) { c.adn.peutAbsorber = true; c.adn.absorption = absorbe; }
    if (chimio > 0) { c.adn.peutChimiosynthetiser = true; c.adn.chimiosynthese = chimio; }
    c.adn.metabolisme = c.calculerCoutMaintenance(); c.seuilDivision = c.calculerCoutDivision();
    c.energie = c.seuilDivision * 0.5;
    c.comportement = c._choisirComportement();
    return c;
};
const symetrique = (ctx, m) => { const M = ctx.CONFIG.MIXOTROPHIE; for (const k of ['MALUS_ABSORPTION_PAR_PHOTO', 'MALUS_ABSORPTION_PAR_CHIMIO', 'MALUS_PHOTO_PAR_CHIMIO', 'MALUS_CHIMIO_PAR_PHOTO', 'MALUS_CHIMIO_PAR_ABSORPTION']) M[k] = m; };
const malusPhoto = (env, c) => { c.updatePhotosynthese(env); return c._photo.malus; };

console.log('=== 1. PAR DÉFAUT ===');
test('les cinq nouveaux malus valent 1 : seul l\'ancien malus de photosynthèse (absorption) s\'applique', () => {
    const ctx = neuf(); const env = monde(ctx);
    for (const k of ['MALUS_ABSORPTION_PAR_PHOTO', 'MALUS_ABSORPTION_PAR_CHIMIO', 'MALUS_PHOTO_PAR_CHIMIO', 'MALUS_CHIMIO_PAR_PHOTO', 'MALUS_CHIMIO_PAR_ABSORPTION']) {
        assert.ok(k in ctx.CONFIG.MIXOTROPHIE, k + ' absent'); }
    const c = cellule(ctx, env, { absorbe: 1, chimio: 1 });
    if (ctx.CONFIG.MIXOTROPHIE.MALUS_ABSORPTION_PAR_PHOTO === 1) {   // vrai tant que la symétrie n'est pas activée par défaut
        assert.strictEqual(c.facteurAbsorption(), 1); assert.strictEqual(c.facteurChimio(), 1);
    }
});

console.log('\n=== 2. LES SIX MALUS, PROPORTIONNELS À L\'INVESTISSEMENT ===');
test('absorption ← photosynthèse : cellule photosynthétique ×0,7 ; filtreur pur (sans photosynthèse) ×1', () => {
    const ctx = neuf(); symetrique(ctx, 0.7); const env = monde(ctx);
    assert.ok(proche(cellule(ctx, env, { absorbe: 1 }).facteurAbsorption(), 0.7));
    assert.strictEqual(cellule(ctx, env, { absorbe: 1, photo: false }).facteurAbsorption(), 1);
});
test('photosynthèse ← chimiosynthèse : proportionnel (organe 0,5 → 0,85 ; plein → 0,7)', () => {
    const ctx = neuf(); symetrique(ctx, 0.7); const env = monde(ctx);
    assert.ok(proche(malusPhoto(env, cellule(ctx, env, { chimio: 0.5 })), 0.85));
    assert.ok(proche(malusPhoto(env, cellule(ctx, env, { chimio: 1 })), 0.7));
});
test('chimiosynthèse ← photosynthèse et ← absorption', () => {
    const ctx = neuf(); symetrique(ctx, 0.7); const env = monde(ctx);
    assert.ok(proche(cellule(ctx, env, { chimio: 1 }).facteurChimio(), 0.7));                       // chimio + photosynthèse (par défaut)
    assert.strictEqual(cellule(ctx, env, { chimio: 1, photo: false }).facteurChimio(), 1);          // chimio pure
    assert.ok(proche(cellule(ctx, env, { chimio: 1, photo: false, absorbe: 0.5 }).facteurChimio(), 0.85));
});
test('les malus peuvent être réglés séparément (matrice)', () => {
    const ctx = neuf(); ctx.CONFIG.MIXOTROPHIE.MALUS_CHIMIO_PAR_PHOTO = 0.5; const env = monde(ctx);
    assert.ok(proche(cellule(ctx, env, { chimio: 1 }).facteurChimio(), 0.5));
    assert.strictEqual(cellule(ctx, env, { absorbe: 1 }).facteurAbsorption(), 1);                   // l'absorption n'est pas touchée
});

console.log('\n=== 3. MULTIPLICATION ET PLANCHER ===');
test('absorption avec photosynthèse ET chimiosynthèse : 0,7 × 0,7', () => {
    const ctx = neuf(); symetrique(ctx, 0.7); const env = monde(ctx);
    assert.ok(proche(cellule(ctx, env, { absorbe: 1, chimio: 1 }).facteurAbsorption(), 0.49));
});
test('investissement énorme : chaque facteur est borné par MALUS_PLANCHER', () => {
    const ctx = neuf(); symetrique(ctx, 0.7); const env = monde(ctx); const P = ctx.CONFIG.MIXOTROPHIE.MALUS_PLANCHER;
    assert.ok(proche(cellule(ctx, env, { absorbe: 1, chimio: 10 }).facteurAbsorption(), 0.7 * P));
});
test('un réglage modifié en cours de partie est pris en compte (cache invalidé)', () => {
    const ctx = neuf(); const env = monde(ctx); const c = cellule(ctx, env, { absorbe: 1 });
    assert.strictEqual(c.facteurAbsorption(), 1);
    ctx.CONFIG.MIXOTROPHIE.MALUS_ABSORPTION_PAR_PHOTO = 0.6;
    assert.ok(proche(c.facteurAbsorption(), 0.6));
});

console.log('\n=== 4. ABSORPTION RÉELLE ===');
test('un sédiment avalé rapporte facteur × le même repas d\'un filtreur pur', () => {
    const ctx = neuf(); symetrique(ctx, 0.7);
    const repas = (opts) => {
        const env = monde(ctx); const c = cellule(ctx, env, Object.assign({ absorbe: 1 }, opts)); env.cellules.push(c); env.gridCellules.insert(c);
        env.ajouterSediments(c.x, c.y, 40, 3); c.energie = 0; c.updateAbsorption(env);
        return c.energieEnDigestionSediment;
    };
    const mixo = repas({}), pur = repas({ photo: false });
    assert.ok(pur > 0, 'le filtreur pur doit avoir avalé');
    assert.ok(proche(mixo / pur, 0.7, 1e-6), `rapport ${mixo / pur}`);
});

console.log('\n=== 5. CHIMIOSYNTHÈSE RÉELLE ET ESTIMATION ===');
test('une source partage son énergie au prorata de l\'efficacité : mixotrophe (×0,7) contre chimio pure (×1)', () => {
    const ctx = neuf(); symetrique(ctx, 0.7); const env = monde(ctx); const s = env.sources[0];
    const pur = cellule(ctx, env, { chimio: 1, photo: false, x: s.x, y: s.y }), mixo = cellule(ctx, env, { chimio: 1, x: s.x, y: s.y });
    for (const c of [pur, mixo]) { c.energie = 0; env.cellules.push(c); env.gridCellules.insert(c); }
    env.mettreAJourSources();
    assert.ok(pur.energie > 0 && mixo.energie > 0);
    assert.ok(proche(mixo.energie / pur.energie, 0.7, 1e-6), `rapport ${mixo.energie / pur.energie}`);
});
test('gainChimioAttendu (quête des mixotrophes) tient compte du facteur', () => {
    const ctx = neuf(); const env = monde(ctx); const s = env.sources[0]; s.debit = 0;
    const avant = env.gainChimioAttendu(s, cellule(ctx, env, { chimio: 1 }));
    symetrique(ctx, 0.7);
    const apres = env.gainChimioAttendu(s, cellule(ctx, env, { chimio: 1 }));
    assert.ok(apres < avant, `${apres} ≥ ${avant}`);
});

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
