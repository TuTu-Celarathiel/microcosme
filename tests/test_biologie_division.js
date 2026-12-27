// BIOLOGIE — division cellulaire et mutations :
//  - une fille ne naît jamais hors du monde
//  - bonus d'apparition de la chimiosynthèse près d'une source hydrothermale
//  - réglages mis à 0 respectés (« ?? » et non « || ») : ratios de coût de division, intensité du marqueur
//  - taille génétique jamais sous le minimum viable
//  - division impossible (mère trop pauvre pour payer sa fille) : aucune cellule construite, mère intacte, nouvel essai plus tard
const { assert, test, neuf, monde, cellule, bilan } = require('./_outils');
const vm = require('vm');
const ctx = neuf(); const { Environnement, Cellule, CONFIG } = ctx;   // monde partagé par les cas qui lisent directement ces noms

// ------------------------------------------------------------
console.log('=== 1. NAISSANCES DANS LE MONDE ===');
test('les filles de mères collées aux bords et aux coins naissent dans les bornes de updateBordures', () => {
    const ctx = neuf(); const env = new ctx.Environnement(7);
    const K = vm.runInContext('CELLULE_CONSTANTS', ctx), L = env.mondeLargeur, H = env.mondeHauteur;
    const departs = [[3, 3], [L - 3, 3], [3, H - 3], [L - 3, H - 3], [400, 2], [400, H - 2], [2, 300], [L - 2, 300]];
    let naissances = 0;
    for (const [x, y] of departs) for (let k = 0; k < 40; k++) {
        const mere = new ctx.Cellule(x, y, null, env.rng);
        mere.energie = mere.seuilDivision * 3;
        const b = mere.seDupliquer(env);
        if (!b) continue;
        naissances++;
        const t = b.tailleActuelle;   // les bornes latérales de updateBordures suivent la taille ACTUELLE
        assert.ok(b.y >= K.MARGIN_TOP && b.y <= H - K.MARGIN_BOTTOM, `y = ${b.y} (mère en ${x}, ${y})`);
        assert.ok(b.x >= t && b.x <= L - t, `x = ${b.x} (mère en ${x}, ${y})`);
    }
    assert.ok(naissances > 200, `trop peu de naissances pour que le test prouve quelque chose (${naissances})`);
});

// ------------------------------------------------------------
console.log('=== 2. BONUS DE CHIMIOSYNTHÈSE PRÈS D\'UNE SOURCE ===');
test("bonusUnlock : BONUS sur l'orifice, décroissant dans le panache, 1 hors panache et sans source", () => {
    const ctx = neuf(); const env = new ctx.Environnement(3);
    const { CONFIG } = ctx, L = CONFIG.SOURCES_HYDROTHERMALES.LARGEUR_PANACHE, B = CONFIG.SOURCES_HYDROTHERMALES.BONUS_APPARITION_CHIMIO;
    const bonus = vm.runInContext('ORGANES.chimiosynthese.bonusUnlock', ctx);
    assert.strictEqual(B, 1.8);
    const s = env.sources[0];
    assert.ok(Math.abs(bonus(env, s.x, s.y) - B) < 1e-9, "sur l'orifice");
    assert.ok(Math.abs(bonus(env, s.x + L / 2, s.y) - (1 + (B - 1) * 0.5)) < 1e-9, 'à mi-largeur : proximité 0,5');
    assert.strictEqual(bonus(env, s.x, 0), 1, 'en haut du monde, hors panache');
    assert.strictEqual(bonus(null, s.x, s.y), 1, 'sans environnement');
    env.definirNombreSources(0);
    assert.strictEqual(bonus(env, 400, 590), 1, 'monde sans source');
    CONFIG.SOURCES_HYDROTHERMALES.BONUS_APPARITION_CHIMIO = 1;
    env.definirNombreSources(3);
    assert.strictEqual(bonus(env, env.sources[0].x, env.sources[0].y), 1, 'BONUS = 1 : aucun bonus');
});
test("une mère qui se divise sur l'orifice d'une source acquiert la chimiosynthèse bien plus souvent qu'ailleurs", () => {
    const ctx = neuf(); const env = new ctx.Environnement(11);
    ctx.CONFIG.MUTATIONS_UNLOCK.chimiosynthese = 0.2;   // chance de base relevée : l'écart se mesure sur peu d'essais (monde à graine : résultat reproductible)
    const s = env.sources[0];
    const taux = (x, y) => {
        let n = 0, avec = 0;
        for (let k = 0; k < 800; k++) {
            const mere = new ctx.Cellule(x, y, null, env.rng);
            assert.strictEqual(mere.adn.peutChimiosynthetiser, false);
            mere.energie = mere.seuilDivision * 3;
            const b = mere.seDupliquer(env);
            if (!b) continue;
            n++; if (b.adn.peutChimiosynthetiser) avec++;
        }
        return avec / n;
    };
    const pres = taux(s.x, s.y), loin = taux(s.x, 10);   // loin : en haut du monde, hors de tout panache
    assert.ok(pres > loin * 1.4, `près de la source ${pres.toFixed(3)}, loin ${loin.toFixed(3)} (attendu : rapport ≈ 1,8)`);
});

// ------------------------------------------------------------
console.log('=== 1. RÉGLAGES MIS À 0 (?? au lieu de ||) ===');
test('RATIO_COUT_VARIABLE = 0 est respecté (seuil = coût fixe seul)', () => {
    const { Cellule, CONFIG } = neuf();
    CONFIG.RATIO_COUT_VARIABLE = 0;
    const c = new Cellule(10, 10, null, () => 0.5);
    const attendu = (CONFIG.COUT_BASE_REPLICATION + CONFIG.COUT_ORGANE_PHOTOSYNTHESE) * CONFIG.RATIO_COUT_FIXE;
    assert.ok(Math.abs(c.seuilDivision - attendu) < 1e-9, `seuil ${c.seuilDivision}, attendu ${attendu}`);
});
test('RATIO_COUT_FIXE = 0 et RATIO_MINIMUM_REPLICATION = 0 sont respectés (seuil = coût des matériaux seul)', () => {
    const { Cellule, CONFIG } = neuf();
    CONFIG.RATIO_COUT_FIXE = 0; CONFIG.RATIO_MINIMUM_REPLICATION = 0;
    const c = new Cellule(10, 10, null, () => 0.5);
    const attendu = CONFIG.COUT_MATERIAUX_BASE * CONFIG.RATIO_COUT_VARIABLE;   // taille de référence : masse 1
    assert.ok(Math.abs(c.seuilDivision - attendu) < 1e-9, `seuil ${c.seuilDivision}, attendu ${attendu}`);
});
test('le plancher RATIO_MINIMUM_REPLICATION joue toujours quand il est non nul', () => {
    const { Cellule, CONFIG } = neuf();
    CONFIG.RATIO_COUT_FIXE = 0;
    const c = new Cellule(10, 10, null, () => 0.5);
    assert.ok(Math.abs(c.seuilDivision - CONFIG.COUT_BASE_REPLICATION * CONFIG.RATIO_MINIMUM_REPLICATION) < 1e-9);
});
test('réglages par défaut : seuil de division inchangé (142)', () => {
    const { Cellule } = neuf();
    assert.ok(Math.abs(new Cellule(10, 10, null, () => 0.5).seuilDivision - 142) < 1e-9);
});
test("MUTATION_MARQUEUR_INTENSITE = 0 est respectée (seuil de parenté = seuil de base)", () => {
    const { CONFIG } = neuf();
    CONFIG.MUTATION_MARQUEUR_INTENSITE = 0;
    assert.strictEqual(CONFIG.SEUIL_KIN_EFFECTIF, CONFIG.SEUIL_RECONNAISSANCE_KIN);
});

console.log('=== 2. TAILLE GÉNÉTIQUE MINIMALE ===');
test('aucune taille génétique sous le minimum viable après de nombreuses divisions', () => {
  const env = new Environnement(11); env.avancer(3000);
  const min = Math.min(...env.cellules.map(c => c.adn.taille));
  assert.ok(min >= CONFIG.TAILLE_CELLULE_MINIMUM_VIABLE, `taille génétique minimale : ${min}`);
});

// ------------------------------------------------------------
console.log('\n=== DIVISION IMPOSSIBLE : LA MÈRE NE PEUT PAS PAYER SA FILLE ===');
test('mère trop pauvre : retour null, énergie intacte, aucune Cellule construite, nouvel essai dans ~10 frames', () => {
  const c = neuf(); const env = monde(c, 5);
  c.CONFIG.COEF_STRUCTURE = 5;               // la structure de la fille coûte bien plus que ce que possède la mère
  const mere = new c.Cellule(300, 100, null, env.rng);
  mere.age = 500; mere.ageDerniereDivision = 0; mere.energie = mere.seuilDivision;
  const energie = mere.energie;
  const vraieCellule = c.Cellule; let construites = 0;
  // Compte les constructions de Cellule pendant la tentative (le constructeur passe par _choisirComportement)
  const orig = vraieCellule.prototype._choisirComportement;
  vraieCellule.prototype._choisirComportement = function () { construites++; return orig.call(this); };
  const fille = mere.seDupliquer(env);
  vraieCellule.prototype._choisirComportement = orig;
  assert.strictEqual(fille, null, 'une fille est née alors que la mère ne pouvait pas payer');
  assert.strictEqual(construites, 0, construites + ' Cellule(s) construite(s) pour rien');
  assert.strictEqual(mere.energie, energie, "l'énergie de la mère a changé");
  const attente = c.CONFIG.INTERVALLE_DIVISION_MIN - (mere.age - mere.ageDerniereDivision);
  assert.strictEqual(attente, 10, 'nouvel essai dans ' + attente + ' frames au lieu de 10');
});

test('mère assez riche : la fille naît avec le seuil prévu avant sa construction', () => {
  const c = neuf(); const env = monde(c, 5);
  const mere = new c.Cellule(300, 100, null, env.rng);
  mere.age = 500; mere.energie = mere.seuilDivision * 3;
  const fille = mere.seDupliquer(env);
  assert.ok(fille, 'pas de naissance avec une mère riche');
  assert.ok(Math.abs(fille.energie - (mere.energie)) < 1e-9, 'partage symétrique attendu entre mère et fille');
});

bilan();
