// Mixotrophie (CONFIG.MIXOTROPHIE) :
//  1. malus de photosynthèse proportionnel à l'investissement dans l'absorption
//  2. estimation du gain photosynthétique (gainPhotoPotentiel) = gain réel
//  3. choix de la stratégie : mixotrophe = au moins deux sources d'énergie
//  4. perception : une cellule ne va que vers ce qu'elle perçoit (organe + capteur), et choisit le plus nourrissant
//  5. sans cible perçue : marche au hasard ; l'algue pure monte toujours
const assert = require('assert');
const vm = require('vm');
let echecs = 0;
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };
const neuf = () => { const ctx = require('./charger')(); ctx.ComportementMouvement = vm.runInContext('ComportementMouvement', ctx); return ctx; };
const proche = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

const monde = (ctx, graine = 5) => { const env = new ctx.Environnement(graine); env.cellules.length = 0; env.gridCellules.clear(); return env; };
// Cellule photosynthétique ; options : absorption (valeur), odorat et vue (gènes : extensions en rayons corporels), chimio (valeur), pred
const cellule = (ctx, env, { x = 400, y = 50, absorbe = 0, odorat = 0, vue = 0, chimio = 0, photo = true, pred = false } = {}) => {
    const c = new ctx.Cellule(x, y, null, env.rng);
    c.adn.peutPhotosynthetiser = photo; if (!photo) c.adn.photosynthetise = 0;
    if (absorbe > 0) { c.adn.peutAbsorber = true; c.adn.absorption = absorbe; }
    if (odorat > 0) { c.adn.peutSentir = true; c.adn.odorat = odorat; }
    if (vue > 0) { c.adn.peutVoir = true; c.adn.visionPorteeMax = vue; }
    if (chimio > 0) { c.adn.peutChimiosynthetiser = true; c.adn.chimiosynthese = chimio; }
    c.adn.peutPhagocyter = pred; c.adn.phagocytose = pred ? 1 : 0;
    c.adn.metabolisme = c.calculerCoutMaintenance(); c.seuilDivision = c.calculerCoutDivision();
    c.energie = c.seuilDivision * 0.5;
    c.comportement = c._choisirComportement();
    return c;
};
const malusPhoto = (env, c) => { c.updatePhotosynthese(env); return c._photo.malus; };
const cible = (env, c) => c.comportement.chercherNourriture(c, env);

console.log('=== 1. MALUS DE PHOTOSYNTHÈSE PROPORTIONNEL ===');
test('proportionnel : organe à 0,5 → 0,85 ; organe plein → 0,7 ; à peine ébauché → quasi aucun malus', () => {
    const ctx = neuf(); const env = monde(ctx);
    assert.ok(proche(malusPhoto(env, cellule(ctx, env, { absorbe: 0.5 })), 0.85));
    assert.ok(proche(malusPhoto(env, cellule(ctx, env, { absorbe: 1 })), 0.7));
    assert.ok(malusPhoto(env, cellule(ctx, env, { absorbe: 0.02 })) > 0.99);
});
test('sans organe d\'absorption : aucun malus ; organe très développé : plancher', () => {
    const ctx = neuf(); const env = monde(ctx);
    assert.strictEqual(malusPhoto(env, cellule(ctx, env)), 1);
    assert.ok(proche(malusPhoto(env, cellule(ctx, env, { absorbe: 10 })), ctx.CONFIG.MIXOTROPHIE.MALUS_PLANCHER));
});
test('le malus des prédateurs reste binaire', () => {
    const ctx = neuf(); const env = monde(ctx);
    assert.ok(proche(malusPhoto(env, cellule(ctx, env, { pred: true })), ctx.CONFIG.MALUS_PHOTO_PHAGOCYTOSE));
});

console.log('\n=== 2. ESTIMATION DU GAIN PHOTOSYNTHÉTIQUE ===');
test('gainPhotoPotentiel(lumière locale) = gain réellement obtenu par updatePhotosynthese', () => {
    const ctx = neuf(); const env = monde(ctx); ctx.CONFIG.AZOTE.ACTIF = false;   // sans limite d'azote
    for (const y of [10, 120, 300, 500]) for (const absorbe of [0, 0.6]) {
        const c = cellule(ctx, env, { y, absorbe }); const estime = c.gainPhotoPotentiel(env.getLuminosite(c.x, c.y));
        c.energie = 0; c.updatePhotosynthese(env);
        assert.ok(proche(c.energie, estime, 1e-12), `y=${y} absorbe=${absorbe} : ${c.energie} ≠ ${estime}`);
    }
});
test('0 pour une cellule non photosynthétique ; croît avec la lumière', () => {
    const ctx = neuf(); const env = monde(ctx);
    assert.strictEqual(cellule(ctx, env, { photo: false, absorbe: 1 }).gainPhotoPotentiel(0.5), 0);
    const c = cellule(ctx, env); assert.ok(c.gainPhotoPotentiel(0.4) > c.gainPhotoPotentiel(0.1));
});

console.log('\n=== 3. STRATÉGIE : mixotrophe = au moins deux sources ===');
test('photo+absorption, photo+chimio, absorption+chimio : mixotrophe ; une seule source : stratégie propre', () => {
    const ctx = neuf(); const env = monde(ctx); const nom = (c) => c.comportement.constructor.name;
    assert.strictEqual(nom(cellule(ctx, env, { absorbe: 1 })), 'ComportementMixotrophe');
    assert.strictEqual(nom(cellule(ctx, env, { chimio: 1 })), 'ComportementMixotrophe');
    assert.strictEqual(nom(cellule(ctx, env, { photo: false, absorbe: 1, chimio: 1 })), 'ComportementMixotrophe');
    assert.strictEqual(nom(cellule(ctx, env)), 'ComportementAlgue');
    assert.strictEqual(nom(cellule(ctx, env, { photo: false, absorbe: 1 })), 'ComportementFiltreur');
    assert.strictEqual(nom(cellule(ctx, env, { absorbe: 1, pred: true })), 'ComportementPredateur');
});

console.log('\n=== 4. PERCEPTION : seulement ce qu\'elle perçoit, la plus nourrissante ===');
const sediment = (env, c, dx, dy, valeur) => env.ajouterSediments(c.x + dx, c.y + dy, valeur, 3);
test('sans odorat, un sédiment hors du vortex n\'est pas perçu : aucune cible', () => {
    const ctx = neuf(); const env = monde(ctx);
    const c = cellule(ctx, env, { y: 520, absorbe: 1 }); sediment(env, c, 60, 0, 50);
    assert.strictEqual(c.rechercherSedimentPercu(env), null);
    assert.strictEqual(cible(env, c), null);
});
test('avec odorat, le même sédiment est perçu et la cellule (dans le noir) va vers lui', () => {
    const ctx = neuf(); const env = monde(ctx);
    const c = cellule(ctx, env, { y: 520, absorbe: 1, odorat: 12 }); sediment(env, c, 60, 0, 50);
    const t = cible(env, c); assert.ok(t && t.type === 'SEDIMENT');
});
test('l\'odorat ne réduit jamais la portée : même à l\'extension minimale, le vortex est compris', () => {
    const ctx = neuf(); const env = monde(ctx);
    const c = cellule(ctx, env, { y: 520, absorbe: 1, odorat: 0.01 }); sediment(env, c, 8, 0, 50);
    assert.ok(c.porteeOdorat() >= c.calculRayonVortex());
    assert.ok(c.rechercherSedimentPercu(env));
});
test('en pleine lumière, un petit repas ne la détourne pas ; un repas bien plus nourrissant, si', () => {
    const ctx = neuf(); const env = monde(ctx);
    const a = cellule(ctx, env, { y: 10, absorbe: 1, odorat: 12 }); sediment(env, a, 40, 0, 5);
    assert.strictEqual(cible(env, a), null, 'petit repas ignoré');
    const ctxB = neuf(), envB = monde(ctxB);
    const b = cellule(ctxB, envB, { y: 10, absorbe: 1, odorat: 12 }); sediment(envB, b, 40, 0, 2000);
    const t = cible(envB, b); assert.ok(t && t.type === 'SEDIMENT', 'gros repas visé');
});
test('lumière : sans la vue, elle ne la cherche pas ; avec la vue, elle va vers le plus clair', () => {
    const ctx = neuf(); const env = monde(ctx);
    assert.strictEqual(cible(env, cellule(ctx, env, { y: 300, absorbe: 1 })), null, 'sans vue');
    const t = cible(env, cellule(ctx, env, { y: 300, absorbe: 1, vue: 12 }));
    assert.ok(t && t.type === 'LUMIERE' && t.objet.y < 300, JSON.stringify(t));
});
test('chimio : dans le noir, près d\'une source, la cellule chimiosynthétique la rejoint', () => {
    const ctx = neuf(); const env = monde(ctx); const s = env.sources[0];
    const c = cellule(ctx, env, { x: s.x + 25, y: s.y - 70, chimio: 1, absorbe: 0 });
    const t = cible(env, c); assert.ok(t && t.type === 'SOURCE', JSON.stringify(t));
});
test('chimio : hors de portée de détection, aucune cible', () => {
    const ctx = neuf(); const env = monde(ctx); const s = env.sources[0];
    const c = cellule(ctx, env, { x: s.x < 400 ? 780 : 20, y: 300, chimio: 1 });   // à l'opposé du monde : bien au-delà de PORTEE_DETECTION
    assert.ok(Math.hypot(c.x - s.x, c.y - s.y) > ctx.CONFIG.SOURCES_HYDROTHERMALES.PORTEE_DETECTION);
    assert.strictEqual(cible(env, c), null);
});
test('gainChimioAttendu : cellule seule dans le panache = P × w / (w + DEMI_SATURATION) ; plus le panache est chargé, moins on gagne', () => {
    const ctx = neuf(); const env = monde(ctx); const s = env.sources[0]; const c = cellule(ctx, env, { chimio: 1 });
    const P = env.puissanceEffective(s), D = ctx.CONFIG.SOURCES_HYDROTHERMALES.DEMI_SATURATION;
    s.debit = 0; assert.ok(proche(env.gainChimioAttendu(s, c), P * 1 / (1 + D), 1e-9));
    s.debit = P * 0.8; assert.ok(env.gainChimioAttendu(s, c) < P / (1 + D));
});

console.log('\n=== 5. SANS CIBLE : MARCHE AU HASARD ===');
const derive = (ctx, strategie, n = 4000) => {
    const env = monde(ctx); const c = cellule(ctx, env, { absorbe: 1 }); const v = 1; let dy = 0;
    for (let i = 0; i < n; i++) { const y0 = c.y; strategie(c, v); dy += c.y - y0; c.x = 400; c.y = 300; }
    return dy / n;
};
test('mixotrophe : pas de direction privilégiée (dérive verticale moyenne ≈ 0)', () => {
    const ctx = neuf(); const c = (() => { const env = monde(ctx); return cellule(ctx, env, { absorbe: 1 }); })();
    const moy = derive(ctx, (cell, v) => c.comportement.seDeplacer.call(c.comportement, cell, v));
    assert.ok(Math.abs(moy) < 0.03, `dérive moyenne ${moy}`);
});
test('l\'algue pure remonte toujours (la lumière est vers le haut)', () => {
    const ctx = neuf(); const env = monde(ctx); const c = cellule(ctx, env);
    const moy = derive(ctx, (cell, v) => c.comportement.seDeplacer(cell, v));
    assert.ok(moy < -0.2, `dérive moyenne ${moy}`);
});

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
