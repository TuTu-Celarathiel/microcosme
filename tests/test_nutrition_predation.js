// NUTRITION — prédation et digestion :
//  - une proie déjà morte (avalée par un autre prédateur) n'est ni consommée ni engloutie une 2e fois
//  - armure : les prédateurs et les proies jugent la menace et le contact d'après la taille APPARENTE
//  - l'énergie en cours de digestion n'est plus perdue quand la cellule meurt ou est avalée
//  - les déchets de prédation (même minuscules) redeviennent des sédiments
const { assert, test, neuf, monde, vide, somme, cadavre, cellule, bilan } = require('./_outils');
const ctx = neuf(); const { Environnement, Cellule, CONFIG } = ctx;   // monde partagé par les cas qui lisent directement ces noms

console.log('=== 1. PROIE DÉJÀ MORTE ===');
test("une proie morte n'est ni consommée ni engloutie", () => {
    const { Environnement, Cellule } = neuf();
    const env = new Environnement(5); env.cellules.length = 0; env.gridCellules.clear();
    const mk = (x, pred, taille) => {
        const c = new Cellule(x, 300, null, env.rng); c.adn.peutPhagocyter = pred; c.adn.phagocytose = pred ? 1 : 0; c.adn.taille = taille; c.tailleActuelle = taille;
        c.comportement = c._choisirComportement(); env.cellules.push(c); env.gridCellules.insert(c); return c;
    };
    const proie = mk(400, false, 3), pred = mk(402, true, 8);
    proie.vivante = false;
    pred.cible = { type: 'CELLULE', objet: proie };
    pred.updatePredation(env);
    assert.strictEqual(pred.engloutissement, null, 'engloutissement commencé sur un cadavre fantôme');
    assert.strictEqual(pred.cible, null, 'la cible morte devrait être oubliée');
    env.recyclerCellulesMortes();
    assert.strictEqual(env.morts.predation, 0, 'aucune prédation ne doit être comptée sur un cadavre fantôme');
});

console.log('=== 2. UNE PROIE NE RAPPORTE QU\'UNE FOIS ===');
test("deux prédateurs sur la même proie : elle ne rapporte qu'une fois", () => {
    const env = new Environnement(5); env.cellules.length = 0; env.gridCellules.clear(); env.sediments.length = 0;
    const mk = (x, pred, taille) => {
      const c = new Cellule(x, 300, null, env.rng); c.adn.peutPhagocyter = pred; c.adn.phagocytose = pred ? 1 : 0; c.adn.taille = taille;
      c.adn.peutPhotosynthetiser = false; c.adn.photosynthetise = 0; c.energie = 100; c.structure = c.structureMax;
      c.comportement = c._choisirComportement(); c.tailleActuelle = taille;
      env.cellules.push(c); env.gridCellules.insert(c, c.x, c.y); return c;
    };
    const proie = mk(400, false, 3), A = mk(402, true, 8), B = mk(398, true, 8);
    A.cible = B.cible = { type: 'CELLULE', objet: proie };
    for (let i = 0; i < 30; i++) { A.updatePredation(env); B.updatePredation(env); }
    assert.strictEqual(proie.causeMort, 'predation');
    env.recyclerCellulesMortes();
    assert.strictEqual(env.morts.predation, 1, `morts par prédation comptées : ${env.morts.predation} (attendu : 1, une seule fois)`);
    const gain = A.energieEnDigestionProie + B.energieEnDigestionProie;
    assert.ok(env.sediments.length <= 1, `${env.sediments.length} dépôts de sédiments pour une seule proie`);
    assert.ok(gain <= proie.calculerBiomasseMort() * CONFIG.PHAGOCYTOSE.EFFICACITE_MAX + 1e-9, `énergie gagnée ${gain} > biomasse de la proie`);
});

// ------------------------------------------------------------
console.log('=== 3. ARMURE : TAILLE APPARENTE PARTOUT ===');
test("une proie armurée n'est pas menacée par un prédateur qui ne peut pas la manger", () => {
    const ctx = neuf(); const env = monde(ctx);
    const pred = cellule(ctx, env, 400, 300, { taille: 6, pred: true });
    const armuree = cellule(ctx, env, 420, 300, { taille: 5, armure: 1 });   // taille apparente 5 × 2,5 = 12,5
    assert.ok(pred.tailleActuelle / armuree.tailleApparente < ctx.CONFIG.PHAGOCYTOSE.RATIO_TAILLE_CHASSEUR, 'le prédateur ne devrait pas pouvoir la manger');
    assert.strictEqual(armuree.estUneMenace(pred), false);
});
test('une proie sans armure de même taille reste menacée (garde-fou)', () => {
    const ctx = neuf(); const env = monde(ctx);
    const pred = cellule(ctx, env, 400, 300, { taille: 6, pred: true });
    const nue = cellule(ctx, env, 420, 300, { taille: 5 });
    assert.strictEqual(nue.estUneMenace(pred), true);
});
test("la règle de menace est la même que celle qui autorise à manger (taille de 4 à 9, armure de 0 à 1)", () => {
    const ctx = neuf(); const env = monde(ctx); const R = ctx.CONFIG.PHAGOCYTOSE.RATIO_TAILLE_CHASSEUR;
    for (const tp of [4, 5.5, 7, 9]) for (const tpr of [3, 4.5, 6]) for (const armure of [0, 0.2, 0.5, 1]) {
        const pred = cellule(ctx, env, 400, 300, { taille: tp, pred: true });
        const proie = cellule(ctx, env, 420, 300, { taille: tpr, armure });
        const peutManger = pred.tailleActuelle / proie.tailleApparente >= R;   // règle de updatePredation
        assert.strictEqual(proie.estUneMenace(pred), peutManger, `prédateur ${tp}, proie ${tpr}, armure ${armure}`);
    }
});
test("un prédateur traverse une proie qu'il peut manger, mais est repoussé par une proie armurée", () => {
    const traverse = (armure) => {
        const ctx = neuf(); const env = monde(ctx);
        const pred = cellule(ctx, env, 400, 300, { taille: 6, pred: true });
        const proie = cellule(ctx, env, 403, 300, { taille: 5, armure });   // chevauchement net
        env.cellules.push(pred, proie);
        env.gridCellules.reconstruire(env.cellules);
        pred.updateCollisions(env);
        return pred.x;
    };
    assert.strictEqual(traverse(0), 400, 'sans armure : le prédateur doit traverser sa proie');
    assert.ok(traverse(1) < 400, "avec armure : le prédateur doit être repoussé (éloigné de la proie, située à sa droite)");
});

// ------------------------------------------------------------
console.log("=== 3. ÉNERGIE EN DIGESTION À LA MORT ===");
test('calculerBiomasseMort compte les réserves de digestion (proie et sédiments), comme les autres réserves', () => {
    const ctx = neuf(); const env = new ctx.Environnement(5); const { CONFIG } = ctx;
    const c = env.cellules[0];
    c.energie = 80; c.energieEnDigestionProie = 30; c.energieEnDigestionSediment = 50;
    assert.ok(Math.abs(c.calculerBiomasseMort() - (c.structure + CONFIG.COEF_RESERVES * 160)) < 1e-9);
});
test("sans digestion en cours, la biomasse de mort est strictement celle d'avant (structure + COEF_RESERVES × énergie)", () => {
    const ctx = neuf(); const env = new ctx.Environnement(5);
    const c = env.cellules[0]; c.energie = 123.456;
    assert.strictEqual(c.energieEnDigestionProie, 0); assert.strictEqual(c.energieEnDigestionSediment, 0);
    assert.strictEqual(c.calculerBiomasseMort(), c.structure + 123.456 * ctx.CONFIG.COEF_RESERVES);
});
test("une cellule qui meurt en pleine digestion laisse un cadavre plus riche, sans jamais créer d'énergie", () => {
    const biomasseCadavre = (digestion) => {
        const ctx = neuf(); const env = new ctx.Environnement(5);
        env.cellules.length = 0;
        const c = new ctx.Cellule(300, 300, null, env.rng);
        c.energie = 40; c.energieEnDigestionProie = digestion.proie; c.energieEnDigestionSediment = digestion.sediment;
        c.vivante = false; c.causeMort = 'famine';
        env.cellules.push(c);
        const stock = c.energie + c.energieEnDigestionProie + c.energieEnDigestionSediment + c.structure;
        env.recyclerCellulesMortes();
        assert.strictEqual(env.cadavres.length, 1);
        const b = env.cadavres[0].biomasseRestante;
        assert.ok(b <= stock + 1e-9, `énergie créée : cadavre ${b} > stock de la cellule ${stock}`);
        return { b, structure: c.structure, coef: ctx.CONFIG.COEF_RESERVES };
    };
    const sans = biomasseCadavre({ proie: 0, sediment: 0 }), avec = biomasseCadavre({ proie: 60, sediment: 40 });
    assert.ok(Math.abs(sans.b - (sans.structure + sans.coef * 40)) < 1e-9);
    assert.ok(Math.abs(avec.b - sans.b - sans.coef * 100) < 1e-9, `le cadavre devrait gagner ${sans.coef * 100}, il a gagné ${avec.b - sans.b}`);
});
test("un prédateur qui avale une proie en pleine digestion en tire aussi cette énergie (au rendement de la prédation)", () => {
    const ctx = neuf(); const env = new ctx.Environnement(5); const { CONFIG } = ctx;
    env.cellules.length = 0;
    const pred = new ctx.Cellule(300, 300, null, env.rng), proie = new ctx.Cellule(305, 300, null, env.rng);
    pred.adn.peutPhagocyter = true; pred.adn.phagocytose = 1;
    proie.energie = 50; proie.energieEnDigestionSediment = 70;
    const attendu = (proie.structure + CONFIG.COEF_RESERVES * 120) * CONFIG.PHAGOCYTOSE.EFFICACITE_MAX;
    pred._consommerProie(proie, env);
    assert.ok(Math.abs(pred.energieEnDigestionProie - attendu) < 1e-9, `${pred.energieEnDigestionProie} au lieu de ${attendu}`);
});


console.log('\n=== DÉCHETS DE PRÉDATION : RIEN NE SE PERD, MÊME LES PETITS ===');
test("un petit cadavre mangé (déchet sous VALEUR_MINIMALE_CADAVRE) redevient un sédiment : énergie conservée", () => {
    const ctx = neuf(); const env = vide(ctx); const { CONFIG } = ctx;
    const proie = cadavre(env, { x: 300, y: 300, auFond: false, biomasseRestante: 6, biomasseInitiale: 6 });   // 6 > minimum, mais 6 × 0,55 < 5
    const dechetAttendu = 6 * (1 - CONFIG.PHAGOCYTOSE.EFFICACITE_MAX);
    assert.ok(dechetAttendu < CONFIG.VALEUR_MINIMALE_CADAVRE, 'le cas de test doit produire un petit déchet');
    const p = cellule(ctx, env, 300, 300, { taille: 8, pred: true });
    p.cible = { type: 'CHAROGNE', objet: proie };
    p.updatePredation(env);
    assert.strictEqual(proie.biomasseRestante, 0, 'le cadavre est avalé');
    assert.ok(Math.abs(p.energieEnDigestionProie - 6 * CONFIG.PHAGOCYTOSE.EFFICACITE_MAX) < 1e-9, 'énergie à digérer');
    assert.ok(Math.abs(somme(env.sediments, 'valeur') - dechetAttendu) < 1e-9, `sédiments ${somme(env.sediments, 'valeur')} ≠ déchet ${dechetAttendu}`);
});
test("une petite proie avalée (déchet sous VALEUR_MINIMALE_CADAVRE) redevient un sédiment : énergie conservée", () => {
    const ctx = neuf(); const env = vide(ctx); const { CONFIG } = ctx;
    const proie = cellule(ctx, env, 300, 300, { taille: 3 });
    proie.structure = 3; proie.energie = 1; proie.energieEnDigestionProie = 0; proie.energieEnDigestionSediment = 0;
    const biomasse = proie.calculerBiomasseMort();
    const dechetAttendu = biomasse * (1 - CONFIG.PHAGOCYTOSE.EFFICACITE_MAX);
    assert.ok(dechetAttendu > 0 && dechetAttendu < CONFIG.VALEUR_MINIMALE_CADAVRE, 'le cas de test doit produire un petit déchet : ' + dechetAttendu);
    const p = cellule(ctx, env, 300, 300, { taille: 8, pred: true });
    p._consommerProie(proie, env);
    assert.ok(Math.abs(p.energieEnDigestionProie + somme(env.sediments, 'valeur') - biomasse) < 1e-9, 'digestion + sédiments = biomasse de la proie');
});

bilan();
