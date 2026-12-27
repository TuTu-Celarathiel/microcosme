// Corrections diverses : vue au contact dans la pénombre, cibles périmées, classification unique, division.
const { assert, test, neuf, vide, bilan } = require('./_outils');

// Prédateur de taille 8 (contact = 20 px) à y = 450 (très peu de lumière) avec une proie collée à 14 px.
function scene(ctx, { vision }) {
    const env = vide(ctx, 7);
    env.facteurLumiere = env.lumierePic = ctx.CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE;
    const pred = new ctx.Cellule(300, 450, null, env.rng);
    pred.adn.peutPhagocyter = true; pred.adn.phagocytose = true ? 1 : 0; pred.adn.taille = 8; pred.tailleActuelle = 8;
    if (vision) { pred.adn.peutVoir = true; pred.adn.visionPorteeMax = 4; }
    pred.comportement = pred._choisirComportement();
    const proie = new ctx.Cellule(314, 450, null, env.rng);
    proie.adn.taille = 4; proie.tailleActuelle = 4;
    env.cellules.push(pred, proie);
    env.gridCellules.reconstruire(env.cellules);
    env.predateurs = [pred]; env.nbPredateurs = 1;
    return { env, pred, proie };
}

console.log('=== 1. VUE ET CONTACT ===');
test('un prédateur AVEC vision voit une proie au contact en profondeur, comme celui qui n\'en a pas', () => {
    for (const vision of [false, true]) {
        const ctx = neuf(); const { env, pred, proie } = scene(ctx, { vision });
        const cible = pred.comportement.chercherNourriture(pred, env);
        assert.ok(cible && cible.objet === proie, `vision=${vision} : proie au contact non ciblée`);
    }
});
test('la portée effective ne descend jamais sous le contact, mais reste ≤ portée max en pleine lumière', () => {
    const ctx = neuf(); const { env, pred } = scene(ctx, { vision: true });
    assert.ok(pred.porteeVisionEffective(env) >= pred.calculRayonContact());
    pred.y = 5;
    assert.ok(pred.porteeVisionEffective(env) <= pred.porteeVisionMax() + 1e-9);
});
test('une proie hors contact en pleine pénombre n\'est toujours pas vue (la vision garde son rôle)', () => {
    const ctx = neuf(); const { env, pred, proie } = scene(ctx, { vision: true });
    proie.x = pred.x + 60; env.gridCellules.reconstruire(env.cellules);
    assert.strictEqual(pred.comportement.chercherNourriture(pred, env), null);
});

console.log('\n=== 2. CIBLES PÉRIMÉES ===');
function filtreur() {
    const ctx = neuf(); const env = vide(ctx, 3);
    const c = new ctx.Cellule(200, 100, null, env.rng);
    Object.assign(c.adn, { peutBouger: true, vitesseMax: 1, peutAbsorber: true, absorption: 1, peutPhotosynthetiser: false, photosynthetise: 0 });
    c.comportement = c._choisirComportement();
    env.cellules.push(c); env.gridCellules.reconstruire(env.cellules);
    return { ctx, env, c };
}
test('cibleValide : sédiment épuisé, proie morte, cadavre épuisé = périmés ; points libres = valides', () => {
    const { c } = filtreur();
    c.cible = { type: 'SEDIMENT', objet: { x: 1, y: 1, valeur: 5 } };       assert.strictEqual(c.cibleValide(), true);
    c.cible = { type: 'SEDIMENT', objet: { x: 1, y: 1, valeur: 0 } };       assert.strictEqual(c.cibleValide(), false);
    c.cible = { type: 'CELLULE',  objet: { vivante: true } };               assert.strictEqual(c.cibleValide(), true);
    c.cible = { type: 'CELLULE',  objet: { vivante: false } };              assert.strictEqual(c.cibleValide(), false);
    c.cible = { type: 'CHAROGNE', objet: { biomasseRestante: 10 } };        assert.strictEqual(c.cibleValide(), true);
    c.cible = { type: 'CHAROGNE', objet: { biomasseRestante: 0 } };         assert.strictEqual(c.cibleValide(), false);
    c.cible = { type: 'LUMIERE',  objet: { x: 1, y: 1 } };                  assert.strictEqual(c.cibleValide(), true);
    c.cible = { type: 'SOURCE',   objet: { x: 1, y: 1 } };                  assert.strictEqual(c.cibleValide(), true);
    c.cible = null;                                                         assert.strictEqual(c.cibleValide(), false);
});
test('un sédiment absorbé par une autre cellule est oublié à la frame suivante, et la cellule en cherche un autre aussitôt', () => {
    const { env, c } = filtreur();
    const perdu = { x: 260, y: 100, valeur: 100, rayon: 1, vitesseX: 0, vitesseY: 0, auFond: false };
    const autre = { x: 185, y: 100, valeur: 100, rayon: 1, vitesseX: 0, vitesseY: 0, auFond: false };
    for (const n of [perdu, autre]) { env.sediments.push(n); env.gridSediments.insert(n, n.x, n.y); }
    c.cible = { type: 'SEDIMENT', objet: perdu }; c.framesSinceLastSearch = 0;
    perdu.valeur = 0; env.gridSediments.remove(perdu);                   // avalé par une voisine
    c.updateComportement(env);
    assert.ok(c.cible && c.cible.objet === autre, 'la cible périmée devait être remplacée par le sédiment encore présent');
});
test('sans autre cible, la cellule repart en déplacement par défaut (pas de poursuite d\'un point vide)', () => {
    const { env, c } = filtreur();
    const perdu = { x: 260, y: 100, valeur: 0, rayon: 1, vitesseX: 0, vitesseY: 0, auFond: false };
    c.cible = { type: 'SEDIMENT', objet: perdu }; c.framesSinceLastSearch = 0;
    c.updateComportement(env);
    assert.strictEqual(c.cible, null);
});
test('proie avalée par un autre : le prédateur n\'avance plus vers elle', () => {
    const ctx = neuf(); const env = vide(ctx, 3);
    const p = new ctx.Cellule(100, 100, null, env.rng); Object.assign(p.adn, { peutPhagocyter: true, phagocytose: 1, peutBouger: true, vitesseMax: 1 });
    p.comportement = p._choisirComportement();
    const proie = new ctx.Cellule(180, 100, null, env.rng); proie.vivante = false;
    env.cellules.push(p, proie); env.gridCellules.reconstruire(env.cellules);
    p.cible = { type: 'CELLULE', objet: proie }; p.framesSinceLastSearch = 0;
    p.updateComportement(env);
    assert.ok(!p.cible || p.cible.objet !== proie);
});

console.log('\n=== 3. CLASSIFICATION UNIQUE ===');
test('categorieCellule / combinaisonSources : toutes les combinaisons', () => {
    const adn = (p, f, c, pred = false) => ({ peutPhotosynthetiser: p, peutAbsorber: f, peutChimiosynthetiser: c, peutPhagocyter: pred, phagocytose: pred ? 1 : 0 });
    const ctx = neuf();
    const vm = require('vm');   // fonctions globales du contexte vm
    const f = (a) => vm.runInContext(`categorieCellule(${JSON.stringify(a)})`, ctx);
    const s = (a) => vm.runInContext(`combinaisonSources(${JSON.stringify(a)})`, ctx);
    assert.strictEqual(f(adn(1, 0, 0)), 'A'); assert.strictEqual(f(adn(0, 1, 0)), 'F'); assert.strictEqual(f(adn(0, 0, 1)), 'C');
    assert.strictEqual(f(adn(0, 0, 0)), 'X');
    for (const [p, fi, c] of [[1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]]) assert.strictEqual(f(adn(p, fi, c)), 'M');
    assert.strictEqual(f(adn(1, 1, 1, true)), 'P'); assert.strictEqual(f(adn(0, 0, 0, true)), 'P');
    assert.strictEqual(s(adn(1, 1, 1)), 'pfc'); assert.strictEqual(s(adn(0, 1, 1)), 'fc'); assert.strictEqual(s(adn(0, 0, 0)), '');
});
test('comportement, Statistiques.typeDe et comptage des statistiques s\'accordent sur chaque cellule', () => {
    const ctx = neuf(); const env = new ctx.Environnement(2); env.cellules.length = 0; env.gridCellules.clear();
    const base = new ctx.Cellule(0, 0, null, env.rng).adn;
    const attendu = { A: 'ComportementAlgue', F: 'ComportementFiltreur', M: 'ComportementMixotrophe', P: 'ComportementPredateur', C: 'ComportementBase', X: 'ComportementBase' };
    const comptes = { A: 0, F: 0, M: 0, P: 0, C: 0, X: 0 };
    let i = 0;
    for (const [p, f, c, pred] of [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,0],[1,1,0,0],[1,0,1,0],[0,1,1,0],[1,1,1,0],[1,0,0,1],[0,1,0,1],[0,0,1,1]]) {
        const adn = Object.assign({}, base, { peutPhotosynthetiser: !!p, photosynthetise: p ? 1 : 0, peutAbsorber: !!f, absorption: f ? 1 : 0,
            peutChimiosynthetiser: !!c, chimiosynthese: c ? 1 : 0, peutPhagocyter: !!pred, phagocytose: !!pred ? 1 : 0, marqueur: [0.1, 0.2, 0.3] });
        const cel = new ctx.Cellule(50 + 30 * i++, 100, adn, env.rng);
        env.cellules.push(cel);
        const t = ctx.Statistiques.typeDe(cel);
        assert.strictEqual(cel.comportement.constructor.name, attendu[t], `type ${t}`);
        comptes[t]++;
    }
    const s = ctx.Statistiques.calculer(env);
    assert.strictEqual(s.algues_total, comptes.A); assert.strictEqual(s.filtreurs_purs_total, comptes.F);
    assert.strictEqual(s.mixotrophes_total, comptes.M); assert.strictEqual(s.predateurs_total, comptes.P);
    assert.strictEqual(s.chimios_total, comptes.C); assert.strictEqual(s.autres_total, comptes.X);
    assert.strictEqual(s.population_totale, 11);
});

console.log('\n=== 4. DIVISION ===');
test('seDupliquer : la mère paie exactement le partage, la fille reçoit sa part ; échec = mère intacte', () => {
    const ctx = neuf(); const env = new ctx.Environnement(5); const m = env.cellules[0];
    m.energie = m.seuilDivision * 1.6; m.age = 100; m.ageDerniereDivision = 0;
    const avant = m.energie;
    const b = m.seDupliquer(env);
    assert.ok(b, 'division attendue');
    assert.ok(m.energie < avant && b.energie > 0);
    assert.strictEqual(m.ageDerniereDivision, 100);
    const m2 = env.cellules[1]; m2.energie = 1; m2.age = 100; m2.ageDerniereDivision = 0;   // trop pauvre : ne peut pas payer
    assert.strictEqual(m2.seDupliquer(env), null);
    assert.strictEqual(m2.energie, 1);
});
test('stressLisse ne contient que « energie »', () => {
    const ctx = neuf(); const c = new ctx.Environnement(5).cellules[0];
    assert.deepStrictEqual(Object.keys(c.stressLisse), ['energie']);
});

console.log('\n=== 7. VIEILLESSE, DÉPLACEMENT, SNAPSHOT ===');
test('cause de mort : vieillesse quand son coût dépasse le métabolisme, famine sinon', () => {
    const ctx = neuf(); const env = new ctx.Environnement(5); const c = env.cellules[0];
    c.age = 0; assert.strictEqual(c.causeMortParEpuisement(), 'famine');
    c.age = 1e5; assert.ok(c.coutVieillesse() > c.adn.metabolisme);
    assert.strictEqual(c.causeMortParEpuisement(), 'vieillesse');
});
test('une cellule épuisée très âgée est comptée dans env.morts.vieillesse', () => {
    const ctx = neuf(); const env = vide(ctx, 3);
    assert.strictEqual(env.morts.vieillesse, 0);
    const c = new ctx.Cellule(300, 300, null, env.rng);
    c.age = 1e5; c.energie = 0.0001;
    env.cellules.push(c); env.gridCellules.reconstruire(env.cellules);
    for (let i = 0; i < 5 && env.cellules.includes(c); i++) env.updateLogique();
    assert.ok(env.morts.vieillesse >= 1, JSON.stringify(env.morts));
    assert.strictEqual(env.morts.famine, 0);
});
test('l\'environnement expose predateurs et nbPredateurs dès sa construction', () => {
    const ctx = neuf(); const env = new ctx.Environnement(1);
    assert.ok(Array.isArray(env.predateurs)); assert.strictEqual(typeof env.nbPredateurs, 'number');
});
test('deplacementVersCible ne dépasse jamais la cible', () => {
    const ctx = neuf(); const env = vide(ctx, 4);
    const c = new ctx.Cellule(100, 100, null, env.rng); c.adn.vitesseMax = 50;
    c.cible = { objet: { x: 103, y: 104 } };
    c.deplacementVersCible(1, 1);
    assert.ok(Math.hypot(c.x - 103, c.y - 104) < 1e-6, `(${c.x}, ${c.y})`);
});
test('snapshotEnTexte est du JSON valide et l\'ombre se relit exactement', () => {
    const ctx = neuf(); const env = new ctx.Environnement(8), enr = new ctx.Enregistreur();
    for (let i = 0; i < 60; i++) env.updateLogique();
    const t = enr.snapshotEnTexte(env), o = JSON.parse(t);
    const o2 = JSON.parse(JSON.stringify(enr.creerSnapshot(env))); delete o.metadata.date; delete o2.metadata.date;
    assert.deepStrictEqual(o, o2);
    assert.strictEqual(o.ombre.length, env.ombreCumulee.length);
    for (let i = 0; i < o.ombre.length; i++) assert.strictEqual(Math.fround(o.ombre[i]), env.ombreCumulee[i]);
});
test('restaurerSnapshot refuse une cellule sans structureMax', () => {
    const ctx = neuf(); const env = new ctx.Environnement(8), enr = new ctx.Enregistreur();
    const s = JSON.parse(JSON.stringify(enr.creerSnapshot(env)));
    delete s.cellules[0].structureMax;
    assert.throws(() => enr.restaurerSnapshot(s, new ctx.Environnement(9)), /structureMax/);
});

// ---- Correctifs de l'audit (bugs 1 à 8) ----
test('une position NaN tue la cellule (cause invalide) au lieu de la laisser immortelle', () => {
    const ctx = neuf(), env = vide(ctx);
    const c = new ctx.Cellule(100, 100, null, env.rng);
    env.cellules.push(c); env.gridCellules.insert(c);
    c.x = NaN;
    c.update(env);
    assert.strictEqual(c.vivante, false); assert.strictEqual(c.causeMort, 'invalide');
});

test('changer le nombre de sources ne déplace pas celles qui existent déjà', () => {
    const ctx = neuf(), env = new ctx.Environnement(12345);
    env.definirNombreSources(3);
    const avant = env.sources.map(s => [s.x, s.puissance]);
    env.definirNombreSources(5);
    avant.forEach(([x, p], i) => { assert.strictEqual(env.sources[i].x, x); assert.strictEqual(env.sources[i].puissance, p); });
    env.definirNombreSources(2);
    for (let i = 0; i < 2; i++) assert.strictEqual(env.sources[i].x, avant[i][0]);
});

test('une proie contre le mur glisse le long du mur au lieu de rester collée', () => {
    const ctx = neuf(), env = vide(ctx);
    const proie = new ctx.Cellule(8, 300, null, env.rng);
    const chasseur = { x: 40, y: 280 };                       // à droite et au-dessus : fuir = vers le mur gauche et vers le bas
    proie.adn.vitesseMax = 1; proie.adn.peutBouger = true;
    const x0 = proie.x, y0 = proie.y;
    proie.fuirPredateur(chasseur, env);
    assert.strictEqual(proie.x, x0, 'aucune poussée vers le mur');
    assert.ok(proie.y > y0, 'elle glisse vers le bas, à l\'opposé du prédateur');
});

test('flairerPredateur ne scanne rien quand il n\'y a aucun prédateur', () => {
    const ctx = neuf(), env = vide(ctx);
    const c = new ctx.Cellule(100, 100, { ...new ctx.Cellule(0, 0, null, env.rng).adn, peutSentir: true, odorat: 6 }, env.rng);
    env.cellules.push(c); env.gridCellules.insert(c); env.gridCellules.reconstruire(env.cellules);
    env.predateurs = []; env.nbPredateurs = 0;
    let appels = 0; const orig = env.gridCellules.forEachNearbyObject.bind(env.gridCellules);
    env.gridCellules.forEachNearbyObject = (...a) => { appels++; return orig(...a); };
    assert.strictEqual(c.flairerPredateur(env), null); assert.strictEqual(appels, 0);
});

test('snapshot : réglages du monde absurdes refusés', () => {
    const ctx = neuf(), env = vide(ctx), rec = new ctx.Enregistreur();
    const base = JSON.parse(rec.snapshotEnTexte(env));
    for (const [cle, val] of [['courant', -1], ['facteurGravite', -3], ['modeLumiere', 'xyz'], ['modeSediment', 'zzz'], ['lumierePic', 999]]) {
        const d = JSON.parse(JSON.stringify(base)); d.monde[cle] = val;
        assert.throws(() => rec.restaurerSnapshot(d, env), /Snapshot invalide/, cle);
    }
    rec.restaurerSnapshot(JSON.parse(JSON.stringify(base)), env);   // le snapshot sain reste accepté
});

test('statistiques : moyennes sur les seules cellules mobiles / voyantes', () => {
    const ctx = neuf(), env = vide(ctx);
    const base = new ctx.Cellule(0, 0, null, env.rng).adn;
    const poser = (adn) => { const c = new ctx.Cellule(50, 50, { ...base, ...adn }, env.rng); env.cellules.push(c); };
    poser({ peutBouger: true, vitesseMax: 2 }); poser({}); 
    const st = ctx.Statistiques.calculer(env);
    assert.strictEqual(st.vitesse_moyenne, 1); assert.strictEqual(st.vitesse_moyenne_mobiles, 2);
    assert.strictEqual(st.mobiles_part, 0.5); assert.strictEqual(st.voyantes_part, 0);
});

bilan();
