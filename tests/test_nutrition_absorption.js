// NUTRITION — absorption de sédiments (filtreurs, mixotrophes) :
//  - le vortex aspire à CHAQUE frame les K meilleurs sédiments de son rayon (débit de filtration), indépendamment de la cible de déplacement
//  - il n'attire que ce qu'il peut traiter : les autres sédiments ne sont pas touchés
//  - estomac saturé : plus rien n'est aspiré ni cherché
//  - l'odorat guide aussi les filtreurs purs ; mixotrophes : pas de poursuite d'un sédiment qu'on ne sait pas absorber
const { assert, test, neuf, vide, somme, bilan } = require('./_outils');

console.log('\n=== 3. ABSORPTION : VORTEX À DÉBIT LIMITÉ ===');
const filtreur = (ctx, env, x = 400, y = 300) => {
    const c = new ctx.Cellule(x, y, null, env.rng);
    c.adn.peutPhotosynthetiser = false; c.adn.photosynthetise = 0;
    c.adn.peutAbsorber = true; c.adn.absorption = 1; c.cible = null;
    c.comportement = c._choisirComportement();
    return c;
};
const poser = (env, x, y, valeur = 100) => {
    const n = { x, y, valeur, rayon: 3, vitesseX: 0, vitesseY: 0, auFond: false };
    env.sediments.push(n); env.gridSediments.insert(n, n.x, n.y); return n;
};
const vivants = (env) => env.sediments.filter(n => n.valeur > 0).length;

test("le vortex agit à chaque frame, sans cible mémorisée ni frame de recherche", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    const n = poser(env, 402, 300);
    assert.strictEqual(c.cible, null);
    c.updateAbsorption(env);
    assert.strictEqual(n.valeur, 0, 'le sédiment au contact est avalé dès la première frame');
    assert.ok(c.energieEnDigestionSediment > 0);
});
test("le débit est de K sédiments par frame, pas plus : K = arrondi(BASE × √absorption), borné", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    assert.strictEqual(c.debitCapture(), ctx.CONFIG.ABSORPTION.CAPTURE_PAR_FRAME_BASE);   // gène par défaut : le débit de base
    for (let i = 0; i < 10; i++) poser(env, 400 + i * 0.3, 300, 10);
    c.updateAbsorption(env);
    assert.strictEqual(10 - vivants(env), ctx.CONFIG.ABSORPTION.CAPTURE_PAR_FRAME_BASE, 'avalés en une frame');
    c.adn.absorption = 1e6; assert.strictEqual(c.debitCapture(), ctx.CONFIG.ABSORPTION.CAPTURE_PAR_FRAME_MAX, 'plafonné');
    c.adn.absorption = 1e-6; assert.strictEqual(c.debitCapture(), 1, 'jamais moins de 1');
});
test("elle retient les MEILLEURS sédiments (valeur / distance) et n'attire QUE ceux-là", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    const gros = poser(env, 403, 300, 150), proche = poser(env, 401, 300, 100);   // les deux meilleurs scores (à eux deux : sous la saturation de l'estomac)
    const loin = poser(env, 412, 300, 30), moyen = poser(env, 400, 308, 20);       // dans le vortex, mais moins bons
    const avant = [loin.x, loin.y, moyen.x, moyen.y];
    c.updateAbsorption(env);
    assert.strictEqual(gros.valeur, 0); assert.strictEqual(proche.valeur, 0);
    assert.deepStrictEqual([loin.x, loin.y, moyen.x, moyen.y], avant, 'les sédiments non retenus ne sont pas attirés');
    assert.ok(loin.valeur > 0 && moyen.valeur > 0);
});
test("un sédiment hors du vortex n'est ni attiré ni avalé", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    const n = poser(env, 400 + c.calculRayonVortex() + 5, 300);
    const x0 = n.x; c.updateAbsorption(env);
    assert.strictEqual(n.x, x0); assert.ok(n.valeur > 0);
});
test("estomac saturé : plus rien n'est aspiré, ni attiré, et le flux n'est pas payé", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    c.energieEnDigestionSediment = ctx.CONFIG.ABSORPTION.SATURATION_ESTOMAC * c.seuilDivision;
    assert.ok(c.estomacPlein());
    const n = poser(env, 401, 300), e0 = c.energie, x0 = n.x;
    c.updateAbsorption(env);
    assert.strictEqual(n.valeur, 100); assert.strictEqual(n.x, x0); assert.strictEqual(c.energie, e0);
});
test("la saturation peut survenir en cours de frame : les sédiments suivants ne sont pas touchés", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    c.energieEnDigestionSediment = ctx.CONFIG.ABSORPTION.SATURATION_ESTOMAC * c.seuilDivision - 1;   // un seul repas passe
    const a = poser(env, 401, 300, 100), b = poser(env, 402, 300, 90), x0 = b.x;
    c.updateAbsorption(env);
    assert.strictEqual(a.valeur, 0); assert.strictEqual(b.valeur, 90); assert.strictEqual(b.x, x0);
});
test("le flux est payé une seule fois par frame, même avec plusieurs sédiments, et seulement s'il y en a dans le vortex", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    const C = ctx.CONFIG;
    const cout = C.METABOLISME_FILTREUR * (1 - C.ABSORPTION_COUT_BASE_RATIO);   // absorption = valeur par défaut : facteur 1
    let e0 = c.energie; c.updateAbsorption(env); assert.strictEqual(c.energie, e0, 'vortex vide : rien à payer');
    poser(env, 401, 300); poser(env, 402, 300);
    e0 = c.energie; c.updateAbsorption(env);
    assert.ok(Math.abs((e0 - c.energie) - cout) < 1e-9, 'coût payé : ' + (e0 - c.energie));
});
test("l'aspiration ne dépend pas de la cible de déplacement : un sédiment voisin est avalé même si la cible est ailleurs", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    c.cible = { type: 'LUMIERE', objet: { x: 100, y: 10 } };
    const n = poser(env, 402, 300); c.updateAbsorption(env);
    assert.strictEqual(n.valeur, 0); assert.strictEqual(c.cible.type, 'LUMIERE', 'la cible de déplacement n\'est pas touchée');
});
test("un sédiment avalé n'est plus une cible valide : la cellule en cherche un autre aussitôt", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    const n = poser(env, 402, 300); c.cible = { type: 'SEDIMENT', objet: n };
    c.updateAbsorption(env);
    assert.ok(!c.cibleValide());
    const loin = poser(env, 410, 300, 50);
    c.updateComportement(env);
    assert.ok(c.cible && c.cible.objet === loin, 'nouvelle cible trouvée dans la même frame');
});
test("débit : dans un nuage dense, un filtreur sessile avale bien plus d'un sédiment toutes les 5 frames", () => {
    const ctx = neuf(); const env = vide(ctx); env.facteurGravite = 0; const c = filtreur(ctx, env);
    c.seuilDivision = Infinity;   // pas de division : on mesure l'aspiration
    env.cellules.push(c); env.gridCellules.insert(c);
    for (let i = 0; i < 1000; i++) poser(env, 400 + (env.rng() - 0.5) * 40, 300 + (env.rng() - 0.5) * 40);
    c.energie = 1e5;
    for (let i = 0; i < 100; i++) { env.updateLogique(); c.energie = 1e5; c.integrite = 1; c.energieEnDigestionSediment = 0; }
    const avales = 1000 - vivants(env);
    assert.ok(avales >= 100, 'avalés en 100 frames : ' + avales);   // l'ancienne cadence de recherche (1/5) en laissait ~20
    assert.ok(avales <= 100 * ctx.CONFIG.ABSORPTION.CAPTURE_PAR_FRAME_MAX, 'jamais plus que le débit maximal');
});

console.log('\n=== 4. MIXOTROPHE ===');
test('photosynthèse + chimiosynthèse sans organe d\'absorption : ne vise pas un sédiment tout proche', () => {
    const ctx = neuf(); const env = vide(ctx);
    const c = new ctx.Cellule(400, 100, null, env.rng);
    c.adn.peutPhotosynthetiser = true; c.adn.peutChimiosynthetiser = true; c.adn.chimiosynthese = 1;
    c.adn.peutAbsorber = false; c.adn.peutVoir = false; c.adn.peutSentir = false;
    c.comportement = c._choisirComportement();
    const sed = { x: 405, y: 100, valeur: 100, rayon: 5, vitesseX: 0, vitesseY: 0 };
    env.sediments.push(sed); env.gridSediments.insert(sed, sed.x, sed.y);
    const cible = c.comportement.chercherNourriture(c, env);
    assert.ok(!cible || cible.type !== 'SEDIMENT', 'cible : ' + JSON.stringify(cible && cible.type));
});
test('avec l\'organe d\'absorption, le même mixotrophe vise bien le sédiment', () => {
    const ctx = neuf(); const env = vide(ctx);
    const c = new ctx.Cellule(400, 100, null, env.rng);
    c.adn.peutPhotosynthetiser = true; c.adn.peutChimiosynthetiser = true; c.adn.chimiosynthese = 1;
    c.adn.peutAbsorber = true; c.adn.absorption = 1;
    c.comportement = c._choisirComportement();
    const sed = { x: 405, y: 100, valeur: 100, rayon: 5, vitesseX: 0, vitesseY: 0 };
    env.sediments.push(sed); env.gridSediments.insert(sed, sed.x, sed.y);
    const cible = c.comportement.chercherNourriture(c, env);
    assert.ok(cible && cible.type === 'SEDIMENT');
});


console.log('\n=== ODORAT DES FILTREURS PURS ===');
test("un filtreur pur qui sent vise un sédiment au-delà de son vortex ; sans odorat, il ne le voit pas", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    const vortex = c.calculRayonVortex();
    const n = poser(env, 400 + vortex + 15, 300);
    assert.strictEqual(c.comportement.chercherNourriture(c, env), null, 'sans odorat : rien au-delà du vortex');
    c.adn.peutSentir = true; c.adn.odorat = 6; c.comportement = c._choisirComportement();
    const cible = c.comportement.chercherNourriture(c, env);
    assert.ok(cible && cible.type === 'SEDIMENT' && cible.objet === n, 'avec odorat : le sédiment lointain est repéré');
    assert.ok(c.porteeOdorat() > vortex + 15);
});
test("un sédiment au-delà de la portée d'odorat reste ignoré", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    c.adn.peutSentir = true; c.adn.odorat = 6; c.comportement = c._choisirComportement();
    poser(env, 400 + c.porteeOdorat() + 10, 300);
    assert.strictEqual(c.comportement.chercherNourriture(c, env), null);
});
test("estomac saturé : le filtreur ne cherche plus de sédiment (il se rabat sur une charogne, s'il sent)", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    c.adn.peutSentir = true; c.adn.odorat = 6; c.comportement = c._choisirComportement();
    poser(env, 405, 300);
    c.energieEnDigestionSediment = ctx.CONFIG.ABSORPTION.SATURATION_ESTOMAC * c.seuilDivision;
    assert.strictEqual(c.comportement.chercherNourriture(c, env), null);
});
test("un filtreur sessile (sans flagelle) avale quand même les sédiments repérés de loin qui passent dans son vortex", () => {
    const ctx = neuf(); const env = vide(ctx); const c = filtreur(ctx, env);
    c.adn.peutSentir = true; c.adn.odorat = 6; c.comportement = c._choisirComportement();
    const n = poser(env, 400 + c.calculRayonVortex() + 20, 300);
    c.framesSinceLastSearch = 1000;   // recherche périodique due
    c.updateComportement(env); assert.ok(c.cible && c.cible.objet === n, 'repéré à l\'odorat');
    n.x = 402;   // le courant l'amène dans le vortex
    c.updateAbsorption(env); assert.strictEqual(n.valeur, 0);
});

bilan();
