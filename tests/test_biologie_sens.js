// Échelle des sens (CONFIG.RAYON_CONTACT_PAR_TAILLE, « Échelle des sens » dans config.js) :
//  1. hiérarchie contact ≤ vortex ≤ vue / odorat, garantie par construction (quel que soit le gène)
//  2. la portée suit la taille ; sans organe, portée nulle ; la vue s'éteint dans le noir, pas l'odorat
//  3. sauvegarde / restauration : les gènes de vue et d'odorat se rechargent à l'identique
const assert = require('assert');
let echecs = 0;
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };
const neuf = () => require('./charger')();
const proche = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

const monde = (ctx, graine = 5) => { const env = new ctx.Environnement(graine); env.cellules.length = 0; env.gridCellules.clear(); return env; };
const cellule = (ctx, env, adn = {}, y = 50) => {
    const c = new ctx.Cellule(400, y, null, env.rng);
    Object.assign(c.adn, adn);
    return c;
};

console.log('=== 1. HIÉRARCHIE DES RAYONS ===');
test('cellule de taille 5 qui absorbe : contact 12,5 < vortex 22,5 < vue 42,5 < odorat 52,5 (valeurs par défaut)', () => {
    const ctx = neuf(); const env = monde(ctx); const V = ctx.CONFIG.VALEURS_UNLOCK;
    const c = cellule(ctx, env, { peutAbsorber: true, absorption: 1, peutVoir: true, visionPorteeMax: V.default_visionPorteeMax,
                                  peutSentir: true, odorat: V.default_odorat });
    c.tailleActuelle = 5;
    assert.ok(proche(c.calculRayonContact(), 12.5));
    assert.ok(proche(c.calculRayonVortex(), 22.5));
    assert.ok(proche(c.porteeVisionMax(), 42.5), String(c.porteeVisionMax()));
    assert.ok(proche(c.porteeOdorat(), 52.5), String(c.porteeOdorat()));
});
test('quel que soit le gène (même minuscule), odorat et œil ne passent jamais sous le rayon d\'interaction (la tache sensible ne localise rien)', () => {
    const ctx = neuf(); const env = monde(ctx);
    for (const taille of [2, 5, 9, 17]) for (const absorption of [0, 0.05, 1, 4]) for (const gene of [1e-6, 0.1, 1, 10]) {
        const c = cellule(ctx, env, { taille, peutAbsorber: absorption > 0, absorption, peutVoir: true, visionPorteeMax: gene,
                                      peutSentir: true, odorat: gene });
        c.tailleActuelle = taille;
        const base = c.calculRayonInteraction();
        assert.ok(base >= c.calculRayonContact() - 1e-9);
        if (absorption > 0) assert.ok(base >= c.calculRayonVortex() - 1e-9);
        assert.ok((ctx.stadeVue(c.adn) >= 2 ? c.porteeVisionMax() > base : c.porteeVisionMax() === 0) && c.porteeOdorat() > base, `taille ${taille}, absorption ${absorption}, gène ${gene}`);
    }
});
test('sans l\'organe (ou gène nul) : portée nulle', () => {
    const ctx = neuf(); const env = monde(ctx);
    const c = cellule(ctx, env, { peutAbsorber: true, absorption: 1 });
    assert.strictEqual(c.porteeVisionMax(), 0); assert.strictEqual(c.porteeOdorat(), 0);
    c.adn.peutVoir = true; c.adn.visionPorteeMax = 0; c.adn.peutSentir = true; c.adn.odorat = 0;
    assert.strictEqual(c.porteeVisionMax(), 0); assert.strictEqual(c.porteeOdorat(), 0);
    c.adn.peutVoir = false; c.adn.visionPorteeMax = 5; c.adn.peutSentir = false; c.adn.odorat = 5;
    assert.strictEqual(c.porteeVisionMax(), 0, 'gène sans organe actif'); assert.strictEqual(c.porteeOdorat(), 0);
});

console.log('\n=== 2. TAILLE ET LUMIÈRE ===');
test('la portée est proportionnelle à la taille (extension) : une cellule deux fois plus grande perçoit deux fois plus loin', () => {
    const ctx = neuf(); const env = monde(ctx);
    const petite = cellule(ctx, env, { peutVoir: true, visionPorteeMax: 4, peutSentir: true, odorat: 6 }); petite.tailleActuelle = 4;
    const grande = cellule(ctx, env, { peutVoir: true, visionPorteeMax: 4, peutSentir: true, odorat: 6 }); grande.tailleActuelle = 8;
    assert.ok(proche(grande.porteeVisionMax(), 2 * petite.porteeVisionMax()));
    assert.ok(proche(grande.porteeOdorat(), 2 * petite.porteeOdorat()));
});
test('vue : en pleine lumière = portée max ; dans le noir total = rayon de contact (jamais moins) ; l\'odorat ne dépend pas de la lumière', () => {
    const ctx = neuf(); const env = monde(ctx);
    const c = cellule(ctx, env, { peutVoir: true, visionPorteeMax: 4, peutSentir: true, odorat: 6 }, 5);
    c.tailleActuelle = 5;
    const clair = c.porteeVisionEffective(env); const odoratClair = c.porteeOdorat();
    assert.ok(clair > 0 && clair <= c.porteeVisionMax() + 1e-9);
    c.y = env.mondeHauteur - 1;
    env.getRatioLuminosite = () => 0;                    // noir total
    assert.strictEqual(c.porteeVisionEffective(env), c.calculRayonContact(), 'plancher = contact : on perçoit toujours ce qu\'on touche');
    assert.ok(c.porteeVisionEffective(env) < c.porteeVisionMax());
    assert.strictEqual(c.porteeOdorat(), odoratClair);
});

console.log('\n=== 2 bis. VISION ET CYCLE JOUR / NUIT ===');
test('cycle jour/nuit : la portée de vue baisse la nuit (lumière rapportée au PIC, pas à la lumière du moment)', () => {
    const ctx = neuf(); const env = monde(ctx);
    env.modeLumiere = 'auto';
    const c = cellule(ctx, env, { peutVoir: true, visionPorteeMax: 4 }, 5);
    c.tailleActuelle = 5;
    const D = ctx.CONFIG.CYCLE_JOUR_NUIT.DUREE_FRAMES;
    const a = (cycle) => { env.cycle = cycle; env.appliquerCycleLumiere(); return { ratio: env.getRatioLuminosite(c.x, c.y), portee: c.porteeVisionEffective(env) }; };
    const minuit = a(0), midi = a(D / 2), soir = a(D / 4);
    assert.ok(midi.ratio > soir.ratio && soir.ratio > minuit.ratio, `ratio : minuit ${minuit.ratio.toFixed(3)} < soir ${soir.ratio.toFixed(3)} < midi ${midi.ratio.toFixed(3)}`);
    assert.ok(midi.portee > minuit.portee, `portée : minuit ${minuit.portee.toFixed(1)} < midi ${midi.portee.toFixed(1)}`);
    assert.ok(minuit.portee >= c.calculRayonContact() - 1e-9, 'jamais sous le rayon de contact');
    assert.ok(Math.abs(minuit.ratio - ctx.CONFIG.CYCLE_JOUR_NUIT.LUMIERE_MIN_NUIT * midi.ratio) < 1e-9, 'à minuit : LUMIERE_MIN_NUIT du ratio de midi');
});
test('mode manuel : le ratio de lumière ne dépend que de la profondeur et de l\'ombre (comportement inchangé)', () => {
    const ctx = neuf(); const env = monde(ctx);
    env.lumierePic = 0.1; env.facteurLumiere = 0.1;
    const profond = Math.exp(-ctx.CONFIG.ABSORPTION_LUMIERE_PROFONDEUR * 100);
    assert.ok(proche(env.getRatioLuminosite(400, 100), profond), 'ratio = transmission de l\'eau');
    env.ombreCumulee.fill(0.5);
    assert.ok(proche(env.getRatioLuminosite(400, 100), profond * 0.5), 'ratio = transmission × ombre');
});
test('curseur de lumière à 0 : aucune lumière, donc ratio nul', () => {
    const ctx = neuf(); const env = monde(ctx);
    env.lumierePic = 0; env.appliquerCycleLumiere();
    assert.strictEqual(env.getRatioLuminosite(400, 10), 0);
});

console.log('\n=== 3. SAUVEGARDE ===');
const faire = () => {
    const ctx = neuf(); const env = new ctx.Environnement(7);
    const enr = new ctx.Enregistreur();
    for (let i = 0; i < 30; i++) { env.updateLogique(); enr.enregistrerFrame(env); }
    const c = env.cellules[0];
    Object.assign(c.adn, { peutVoir: true, visionPorteeMax: 4, peutSentir: true, odorat: 6 });
    return { ctx, env, enr, c };
};
test('un snapshot se recharge sans toucher aux gènes des sens', () => {
    const { ctx, env, enr, c } = faire();
    const snap = JSON.parse(JSON.stringify(enr.creerSnapshot(env)));
    const env2 = new ctx.Environnement(7);
    enr.restaurerSnapshot(snap, env2);
    const c2 = env2.cellules[0];
    assert.strictEqual(c2.adn.visionPorteeMax, 4); assert.strictEqual(c2.adn.odorat, 6);
    assert.strictEqual(ctx.CONFIG.VALEURS_UNLOCK.default_odorat, 6);
});
console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
