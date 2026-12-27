// Évolution des organes (CONFIG.ORGANES_EVOLUTION) et gravité par défaut :
//  1. gravité par défaut du monde
//  2. coût d'entretien linéaire en valeur (exposant réglable)
//  3. coût de construction proportionnel à la valeur ; cellule de départ inchangée
//  4. un organe qui apparaît naît faible
//  5. perte constante par division (taux, indépendance de la valeur, organe fondateur protégé)
//  6. organes fantômes
const assert = require('assert');
const vm = require('vm');
let echecs = 0;
const test = (nom, f) => { try { f(); console.log('  ✓ ' + nom); } catch (e) { echecs++; console.log('  ✗ ' + nom + '\n      ' + e.message); } };
const neuf = () => { const ctx = require('./charger')(); ctx.ORGANES = vm.runInContext('ORGANES', ctx); ctx.chancePerteOrgane = vm.runInContext('chancePerteOrgane', ctx); return ctx; };
const proche = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

// Monde vide et mère prête à se diviser (énergie très large), sans autre mutation que celle qu'on teste
const monde = (ctx, graine = 7) => { const env = new ctx.Environnement(graine); env.cellules.length = 0; env.gridCellules.clear(); return env; };
const isoler = (CONFIG, organeActif) => {
    for (const k of Object.keys(CONFIG.MUTATIONS_UNLOCK)) CONFIG.MUTATIONS_UNLOCK[k] = 0;
    if (organeActif) CONFIG.MUTATIONS_UNLOCK[organeActif] = 1;
    CONFIG.CHANCE_TWEAK_PAR_GENE = 0;
};
const mere = (ctx, env, adn = {}) => {
    const c = new ctx.Cellule(300, 100, null, env.rng);
    Object.assign(c.adn, adn);
    c.adn.metabolisme = c.calculerCoutMaintenance(); c.seuilDivision = c.calculerCoutDivision();
    c.energie = 1e5;
    return c;
};

console.log('=== 1. GRAVITÉ PAR DÉFAUT ===');
test('le monde démarre à gravité 0,5 (= CONFIG.FACTEUR_GRAVITE_DEFAUT)', () => {
    const { Environnement, CONFIG } = neuf();
    assert.strictEqual(CONFIG.FACTEUR_GRAVITE_DEFAUT, 0.5);
    assert.strictEqual(new Environnement(1).facteurGravite, 0.5);
});
test('la page et le banc d\'essai proposent 50 % au démarrage', () => {
    const fs = require('fs'), path = require('path');
    assert.ok(/id="sliderGravite"[^>]*value="50"/.test(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')));
    assert.ok(/id="envGravite"[^>]*value="50"/.test(fs.readFileSync(path.join(__dirname, '..', 'batch.html'), 'utf8')));
});

console.log('\n=== 2. COÛT D\'ENTRETIEN LINÉAIRE EN VALEUR ===');
const coutAbsorption = (ctx, valeur) => {
    const { Cellule, CONFIG } = ctx;
    const base = new Cellule(10, 10, null, () => 0.5);
    const c = new Cellule(10, 10, null, () => 0.5);
    c.adn.peutAbsorber = true; c.adn.absorption = valeur;
    return (c.calculerCoutMaintenance() - base.calculerCoutMaintenance()) / (CONFIG.METABOLISME_FILTREUR * CONFIG.ABSORPTION_COUT_BASE_RATIO);
};
test('exposant 1 : un organe à moitié de sa valeur coûte la moitié', () => {
    const ctx = neuf();
    assert.strictEqual(ctx.CONFIG.ORGANES_EVOLUTION.EXPOSANT_COUT_ENTRETIEN, 1);
    assert.ok(proche(coutAbsorption(ctx, 0.5), 0.5), `ratio ${coutAbsorption(ctx, 0.5)}`);
    assert.ok(proche(coutAbsorption(ctx, 2), 2));
});
test('exposant 2 : coût quadratique', () => {
    const ctx = neuf(); ctx.CONFIG.ORGANES_EVOLUTION.EXPOSANT_COUT_ENTRETIEN = 2;
    assert.ok(proche(coutAbsorption(ctx, 0.5), 0.25));
});

console.log('\n=== 3. COÛT DE CONSTRUCTION PROPORTIONNEL ===');
test('cellule de départ (photosynthèse pleine) : seuil de division inchangé (142)', () => {
    const { Cellule } = neuf();
    assert.ok(proche(new Cellule(10, 10, null, () => 0.5).seuilDivision, 142));
});
test('chimiosynthèse à 0,5 : le seuil monte de COUT_ORGANE × 0,5 × RATIO_COUT_FIXE', () => {
    const { Cellule, CONFIG } = neuf();
    const base = new Cellule(10, 10, null, () => 0.5);
    const c = new Cellule(10, 10, null, () => 0.5);
    c.adn.peutChimiosynthetiser = true; c.adn.chimiosynthese = 0.5;
    const attendu = CONFIG.COUT_ORGANE_CHIMIOSYNTHESE * 0.5 * CONFIG.RATIO_COUT_FIXE;
    assert.ok(proche(c.calculerCoutDivision() - base.seuilDivision, attendu), `${c.calculerCoutDivision() - base.seuilDivision} ≠ ${attendu}`);
});
test('le facteur ne tombe pas sous COUT_CONSTRUCTION_RATIO_MIN', () => {
    const { Cellule, CONFIG } = neuf();
    const base = new Cellule(10, 10, null, () => 0.5);
    const c = new Cellule(10, 10, null, () => 0.5);
    c.adn.peutChimiosynthetiser = true; c.adn.chimiosynthese = 0.02;
    const attendu = CONFIG.COUT_ORGANE_CHIMIOSYNTHESE * CONFIG.ORGANES_EVOLUTION.COUT_CONSTRUCTION_RATIO_MIN * CONFIG.RATIO_COUT_FIXE;
    assert.ok(proche(c.calculerCoutDivision() - base.seuilDivision, attendu));
});

console.log('\n=== 4. UN ORGANE NOUVEAU NAÎT FAIBLE ===');
test('apparition par mutation : valeur = RATIO_VALEUR_APPARITION × valeur par défaut', () => {
    const ctx = neuf(); const { CONFIG } = ctx; isoler(CONFIG, 'absorption');
    const env = monde(ctx), m = mere(ctx, env);
    const fille = m.seDupliquer(env);
    assert.ok(fille && fille.adn.peutAbsorber, 'la fille aurait dû acquérir l\'absorption');
    assert.ok(proche(fille.adn.absorption, CONFIG.VALEURS_UNLOCK.default_absorption * CONFIG.ORGANES_EVOLUTION.RATIO_VALEUR_APPARITION));
});
test('ratio 1 : l\'organe naît à pleine valeur', () => {
    const ctx = neuf(); const { CONFIG } = ctx; isoler(CONFIG, 'absorption'); CONFIG.ORGANES_EVOLUTION.RATIO_VALEUR_APPARITION = 1;
    const env = monde(ctx), fille = mere(ctx, env).seDupliquer(env);
    assert.ok(proche(fille.adn.absorption, CONFIG.VALEURS_UNLOCK.default_absorption));
});
test('les cellules de DÉPART gardent la valeur pleine (pas de ratio)', () => {
    const { Cellule, CONFIG } = neuf();
    assert.strictEqual(new Cellule(10, 10, null, () => 0.5).adn.photosynthetise, CONFIG.VALEURS_UNLOCK.default_photosynthese);
});

console.log('\n=== 5. PERTE CONSTANTE PAR DIVISION ===');
const compterPertes = (ctx, nom, valeurOrgane, n = 600) => {
    const env = monde(ctx);
    let perdus = 0;
    for (let i = 0; i < n; i++) {
        const m = mere(ctx, env, { peutAbsorber: true, absorption: valeurOrgane });
        const f = m.seDupliquer(env);
        if (f && !f.adn.peutAbsorber) perdus++;
    }
    return perdus / n;
};
test('taux de perte par défaut = RATIO_PERTE_GAIN × taux d\'apparition', () => {
    const ctx = neuf(); const { CONFIG, ORGANES, chancePerteOrgane } = ctx;
    assert.ok(proche(chancePerteOrgane(ORGANES.absorption, 'absorption'), CONFIG.MUTATIONS_UNLOCK.absorption * CONFIG.ORGANES_EVOLUTION.RATIO_PERTE_GAIN));
    assert.ok(chancePerteOrgane(ORGANES.absorption, 'absorption') > CONFIG.MUTATIONS_UNLOCK.absorption, 'la perte doit dépasser le gain (biais de délétion)');
});
test('photosynthèse (organe fondateur) : taux explicite PERTE_PAR_ORGANE', () => {
    const { ORGANES, chancePerteOrgane, CONFIG } = neuf();
    assert.strictEqual(chancePerteOrgane(ORGANES.photosynthetise, 'photosynthetise'), CONFIG.ORGANES_EVOLUTION.PERTE_PAR_ORGANE.photosynthetise);
});
test('fréquence mesurée ≈ taux réglé (taux 0,3 sur 600 divisions : 0,3 ± 0,06)', () => {
    const ctx = neuf(); isoler(ctx.CONFIG, null);
    ctx.CONFIG.ORGANES_EVOLUTION.PERTE_PAR_ORGANE.absorption = 0.3;
    const p = compterPertes(ctx, 'absorption', 1);
    assert.ok(Math.abs(p - 0.3) < 0.06, `fréquence ${p}`);
});
test('la perte ne dépend pas de la valeur de l\'organe (faible ou forte : même taux)', () => {
    const ctx = neuf(); isoler(ctx.CONFIG, null);
    ctx.CONFIG.ORGANES_EVOLUTION.PERTE_PAR_ORGANE.absorption = 0.3;
    const faible = compterPertes(ctx, 'absorption', 0.5), forte = compterPertes(ctx, 'absorption', 3);
    assert.ok(Math.abs(faible - forte) < 0.1, `faible ${faible}, forte ${forte}`);
});
test('la perte n\'empêche pas l\'apparition : le taux d\'apparition reste celui de MUTATIONS_UNLOCK', () => {
    const ctx = neuf(); const { CONFIG } = ctx; isoler(CONFIG, null);
    CONFIG.MUTATIONS_UNLOCK.absorption = 0.3;
    const env = monde(ctx); let gagnes = 0; const n = 600;
    for (let i = 0; i < n; i++) { const f = mere(ctx, env).seDupliquer(env); if (f && f.adn.peutAbsorber) gagnes++; }
    assert.ok(Math.abs(gagnes / n - 0.3) < 0.06, `fréquence ${gagnes / n}`);
});

console.log('\n=== 6. ORGANES FANTÔMES ===');
test('un organe dont la valeur tombe sous le seuil fantôme est retiré', () => {
    const ctx = neuf(); const env = monde(ctx), m = mere(ctx, env);
    const adn = { peutAbsorber: true, absorption: 1e-6 };
    m.muterOrgane(adn, 'absorption', 'peutAbsorber', ctx.CONFIG.VALEURS_UNLOCK.default_absorption);
    assert.strictEqual(adn.peutAbsorber, false);
    assert.strictEqual(adn.absorption, 0);
});
test('un organe de valeur normale n\'est pas retiré par la dérive', () => {
    const ctx = neuf(); const env = monde(ctx), m = mere(ctx, env);
    const adn = { peutAbsorber: true, absorption: 0.6 };
    m.muterOrgane(adn, 'absorption', 'peutAbsorber', ctx.CONFIG.VALEURS_UNLOCK.default_absorption);
    assert.strictEqual(adn.peutAbsorber, true);
});

console.log('\n=== 7. REPRODUCTIBILITÉ ===');
test('même graine → même monde après 300 cycles (la perte tire dans le générateur à graine)', () => {
    const a = new (neuf().Environnement)(11), b = new (neuf().Environnement)(11);
    a.avancer(300); b.avancer(300);
    assert.strictEqual(a.cellules.length, b.cellules.length);
    for (let i = 0; i < a.cellules.length; i++) assert.strictEqual(a.cellules[i].energie, b.cellules[i].energie);
});

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
