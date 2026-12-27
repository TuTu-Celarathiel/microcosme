// BIOLOGIE — photosynthèse :
//  - le gain ne devient jamais négatif avec une armure élevée
//  - cache de photosynthèse : même résultat que le calcul direct de référence (au dernier bit), invalidé si CONFIG change, absent des snapshots
const { assert, test, neuf, monde, cellule, bilan } = require('./_outils');

console.log('=== 3. ARMURE ET PHOTOSYNTHÈSE ===');
test('le gain de photosynthèse ne devient jamais négatif', () => {
    const { Environnement, Cellule } = neuf();
    const env = new Environnement(3);
    for (const armure of [1, 5, 6, 10, 50]) {
        const c = new Cellule(400, 20, null, env.rng);
        c.adn.aArmure = true; c.adn.armure = armure; c.energie = 50;
        c.updatePhotosynthese(env);
        assert.ok(c.energie >= 50, `armure ${armure} : énergie ${c.energie} < 50`);
    }
});

// ------------------------------------------------------------
console.log('=== 3. CACHE DE PHOTOSYNTHÈSE ===');
// Calcul direct, sans cache : sert de référence
function gainDeReference(c, lum, CONFIG) {
    const ratioEfficacitePhoto   = c.adn.photosynthetise / CONFIG.VALEURS_UNLOCK.default_photosynthese;
    const surfaceCaptrice        = Math.PI * Math.pow(c.tailleActuelle, 2);
    const efficaciteDistribution = (0.75 / c.tailleActuelle) / (3.0 / CONFIG.VALEURS_UNLOCK.default_taille);
    let malus = 1;
    if (c.adn.peutPhagocyter) malus *= CONFIG.MALUS_PHOTO_PHAGOCYTOSE;
    if (c.adn.peutAbsorber) {   // proportionnelle à l'investissement dans l'organe (CONFIG.MIXOTROPHIE)
        const M = CONFIG.MIXOTROPHIE;
        malus *= Math.max(M.MALUS_PLANCHER, 1 - (1 - CONFIG.MALUS_PHOTO_ABSORPTION) * Math.max(0, c.adn.absorption / CONFIG.VALEURS_UNLOCK.default_absorption));
    }
    if (c.adn.aArmure && c.adn.armure > 0) malus *= Math.max(0, 1 - c.adn.armure * CONFIG.MALUS_ARMURE_PHOTOSYNTHESE);
    const potentiel = lum * ratioEfficacitePhoto * surfaceCaptrice * efficaciteDistribution * CONFIG.EFFICACITE_PHOTOSYNTHESE;
    const lumSat = CONFIG.PHOTO_LUMIERE_SATURATION;
    let gain = potentiel;
    if (lumSat > 0 && lumSat !== Infinity) {
        const tailleRef = CONFIG.VALEURS_UNLOCK.default_taille;
        const gainParLumiereRef = Math.PI * tailleRef * tailleRef * ((0.75 / tailleRef) / (3.0 / tailleRef)) * CONFIG.EFFICACITE_PHOTOSYNTHESE;
        const pMax = lumSat * gainParLumiereRef * Math.pow(c.tailleActuelle / tailleRef, 2);
        gain = pMax * Math.tanh(potentiel / pMax);
    }
    return gain * malus;
}
// Énergie remise à 0 avant la mesure : sinon (énergie + gain) - énergie introduit un arrondi sans rapport avec le calcul testé
const gainMesure = (c, lum) => { c.energie = 0; c.updatePhotosynthese({ getLuminosite: () => lum, prendreAzote: (x, y, g) => g }); return c.energie; };

test("même gain que le calcul de référence, au dernier bit (tailles, gènes, malus, lumières, saturation)", () => {
    for (const sat of [0.5, 0.2, Infinity, 0]) {
        const ctx = neuf(); const env = monde(ctx); ctx.CONFIG.PHOTO_LUMIERE_SATURATION = sat;
        let n = 0;
        for (const taille of [1.2, 3, 4.27, 5, 8]) for (const gene of [0.3, 1, 1.7])
        for (const [pred, absorbe, armure] of [[false, false, 0], [true, false, 0], [false, true, 0], [true, true, 0.5], [false, false, 1], [false, true, 6]])
        for (const lum of [0, 0.05, 0.3, 0.55]) {
            const c = cellule(ctx, env, 400, 50, { taille, pred, absorbe, armure, gene });
            c.energie = 0;
            const attendu = gainDeReference(c, lum, ctx.CONFIG);
            assert.strictEqual(gainMesure(c, lum), attendu, `saturation ${sat}, taille ${taille}, gène ${gene}, pred ${pred}, absorbe ${absorbe}, armure ${armure}, lumière ${lum}`);
            n++;
        }
        assert.ok(n > 300);
    }
});
test('le cache suit un changement de CONFIG en cours de partie (efficacité, saturation, malus)', () => {
    const ctx = neuf(); const env = monde(ctx); const { CONFIG } = ctx;
    const c = cellule(ctx, env, 400, 50, { taille: 5, absorbe: true, armure: 1 });
    const mesures = [];
    const verifier = (nom) => {
        const attendu = gainDeReference(c, 0.4, CONFIG);
        assert.strictEqual(gainMesure(c, 0.4), attendu, nom);
        mesures.push(attendu);
    };
    verifier('départ');
    CONFIG.EFFICACITE_PHOTOSYNTHESE = 0.05;     verifier('efficacité modifiée');
    CONFIG.PHOTO_LUMIERE_SATURATION = 0.3;      verifier('saturation modifiée');
    CONFIG.MALUS_PHOTO_ABSORPTION = 0.2;        verifier('malus des filtreurs modifié');
    CONFIG.MALUS_ARMURE_PHOTOSYNTHESE = 0.05;   verifier('malus de l\'armure modifié');
    CONFIG.PHOTO_LUMIERE_SATURATION = Infinity; verifier('saturation désactivée');
    CONFIG.VALEURS_UNLOCK.default_taille = 6;   verifier('taille de référence modifiée');
    assert.strictEqual(new Set(mesures).size, mesures.length, 'chaque réglage modifié doit changer le gain (sinon le test ne prouve rien)');
});
test('plusieurs cellules de profils différents ne se contaminent pas', () => {
    const ctx = neuf(); const env = monde(ctx);
    const a = cellule(ctx, env, 400, 50, { taille: 5 });
    const b = cellule(ctx, env, 400, 50, { taille: 5, pred: true });
    const ga1 = gainMesure(a, 0.4), gb = gainMesure(b, 0.4), ga2 = gainMesure(a, 0.4);
    assert.strictEqual(ga1, ga2);
    assert.strictEqual(gb, ga1 * ctx.CONFIG.MALUS_PHOTO_PHAGOCYTOSE);
});
test("le cache n'apparaît pas dans les champs énumérables d'une cellule ni dans un snapshot", () => {
    const ctx = neuf();
    const env = new ctx.Environnement(11); env.avancer(60);
    const c = env.cellules.find(x => x.adn.peutPhotosynthetiser);
    assert.ok(c._photo, 'le cache devrait exister après quelques frames');
    assert.ok(!Object.keys(c).includes('_photo'));
    assert.strictEqual(JSON.parse(JSON.stringify(c))._photo, undefined);
    const snap = new ctx.Enregistreur().creerSnapshot(env);
    assert.ok(snap.cellules.every(x => !('_photo' in x)), 'snapshot pollué par le cache');
});
test('snapshot rechargé : la simulation continue comme l\'original (cache reconstruit à la demande)', () => {
    const ctx = neuf();
    const a = new ctx.Environnement(21); a.avancer(120);
    const rec = new ctx.Enregistreur();
    const snap = JSON.parse(JSON.stringify(rec.creerSnapshot(a)));
    const b = new ctx.Environnement(21); rec.restaurerSnapshot(snap, b);
    a.avancer(80); b.avancer(80);
    assert.strictEqual(b.cellules.length, a.cellules.length);
    for (let i = 0; i < a.cellules.length; i++) {
        assert.strictEqual(b.cellules[i].energie, a.cellules[i].energie, `cellule ${i}`);
        assert.strictEqual(b.cellules[i].x, a.cellules[i].x);
    }
});

bilan();
