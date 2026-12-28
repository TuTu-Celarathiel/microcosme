// Azote : champ de concentration dissoute (apparition, transport, sauvegarde). La photosynthèse le consomme.
const { assert, test, neuf, vide, cadavre, bilan } = require('./_outils');

const somme = (env) => env.azote.reduce((t, v) => t + v, 0);
const copie = (o) => JSON.parse(JSON.stringify(o));
const sansApports = (ctx, env) => { const a = ctx.CONFIG.AZOTE; a.EMISSION_SOURCE = 0; a.APPORT_CASCADE = 0; a.RATIO_AZOTE_BIOMASSE = 0; a.TAUX_PERTE = 0; a.RAPPEL_FOND = 0; a.REMONTEE_DEBIT = 0; };

console.log('=== AZOTE ===');
test('au départ : champ de la taille de la grille, fini, positif, plus riche au fond qu\'en surface', () => {
    const ctx = neuf(); const env = new ctx.Environnement(3);
    const g = env.gridCellules;
    assert.strictEqual(env.azote.length, g.nbCasesX * g.nbCasesY);
    assert.ok(env.azote.every(v => Number.isFinite(v) && v > 0));
    assert.ok(env.azote[env.azote.length - 1] > env.azote[0]);
});
test('transport sans apport ni perte : la quantité totale est conservée (courant, diffusion, parois fermées)', () => {
    const ctx = neuf(); const env = vide(ctx); sansApports(ctx, env); env.courant = 1;
    env.azote.fill(0); env.azote[5 * 40 + 10] = 1000; env.azote[20 * 40 + 30] = 500;
    const avant = somme(env);
    for (let i = 0; i < 3000; i++) env.mettreAJourAzote(env.cycle = i + 1);
    assert.ok(Math.abs(somme(env) - avant) < 1e-2 * avant * 1e-2 + 0.05, `${avant} -> ${somme(env)}`);
    assert.ok(env.azote.every(v => v >= 0 && Number.isFinite(v)));
});
test('le courant déplace réellement l\'azote (le panache dérive)', () => {
    const ctx = neuf(); const env = vide(ctx); sansApports(ctx, env); ctx.CONFIG.AZOTE.DIFFUSION = 0;
    env.courant = 1; env.azote.fill(0); env.azote[2 * 40 + 20] = 1000;   // près de la surface, au centre
    const centre = () => { let sx = 0, t = 0; env.azote.forEach((v, i) => { sx += v * (i % 40); t += v; }); return sx / t; };
    const x0 = centre(); for (let i = 1; i <= 600; i++) { env.cycle = i; env.mettreAJourAzote(); }
    assert.ok(Math.abs(centre() - x0) > 0.5, 'le centre de masse n\'a pas bougé');
});
test('sources hydrothermales : elles injectent de l\'azote ; éteintes (intensité 0), rien', () => {
    const ctx = neuf(); const env = vide(ctx); ctx.CONFIG.AZOTE.RAPPEL_FOND = 0; ctx.CONFIG.AZOTE.TAUX_PERTE = 0; ctx.CONFIG.AZOTE.REMONTEE_DEBIT = 0;
    env.azote.fill(0); env.intensiteSources = 0; env.cycle = 1; env.mettreAJourAzote();
    assert.strictEqual(somme(env), 0);
    env.intensiteSources = 1; env.mettreAJourAzote();
    assert.ok(somme(env) > 0);
});
test('cascade : injecte en surface au point d\'arrivée', () => {
    const ctx = neuf(); const env = vide(ctx); env.azote.fill(0); env.intensiteSources = 0; ctx.CONFIG.AZOTE.REMONTEE_DEBIT = 0;
    env.cascadeActive = true; env.cascadeX = 300; env.cycle = 1; env.mettreAJourAzote();   // cycle 1 : pas de transport, seulement l'apport
    assert.ok(env.azote[Math.floor(300 / 20)] > 0);
    assert.strictEqual(env.azote.slice(40).reduce((t, v) => t + v, 0), 0);
});
test('recyclage : un cadavre suivi jusqu\'à disparition libère l\'azote une seule fois', () => {
    const ctx = neuf(); const env = vide(ctx); env.azote.fill(0);
    cadavre(env, { biomasseRestante: 1000, biomasseInitiale: 1000 });
    for (let i = 0; i < 300000 && (env.cadavres.length || env.sediments.length); i++) { env.mettreAJourCadavres(); env.mettreAJourSediments(); }
    assert.strictEqual(env.cadavres.length + env.sediments.length, 0);
    const attendu = 1000 * ctx.CONFIG.AZOTE.RATIO_AZOTE_BIOMASSE;
    assert.ok(Math.abs(somme(env) - attendu) < 0.01 * attendu, `${somme(env)} au lieu de ${attendu}`);
});
test('ACTIF = false : champ nul, aucun calcul', () => {
    const ctx = neuf(); ctx.CONFIG.AZOTE.ACTIF = false; const env = new ctx.Environnement(3);
    for (let i = 0; i < 50; i++) env.updateLogique();
    assert.strictEqual(somme(env), 0);
});
test('la photosynthèse consomme l\'azote, et s\'arrête là où il n\'y en a plus', () => {
    const c = neuf(); const env = new c.Environnement(1);
    env.azote.fill(5);
    const produit = env.prendreAzote(100, 100, 2);
    assert.ok(produit > 0 && produit < 2);
    assert.ok(env.resumeAzote().total < 5 * env.azote.length);
    env.azote.fill(0);
    assert.strictEqual(env.prendreAzote(100, 100, 2), 0);
});
test('reproductible : même graine, même champ', () => {
    const lancer = () => { const ctx = neuf(); const env = new ctx.Environnement(4); env.courant = 0.5; for (let i = 0; i < 800; i++) env.updateLogique(); return Array.from(env.azote); };
    assert.deepStrictEqual(lancer(), lancer());
});
test('snapshot : le champ est sauvegardé et rechargé à l\'identique (réglage d\'apport compris), sans fuite dans « monde »', () => {
    const ctx = neuf(); const env = new ctx.Environnement(6); env.courant = 0.5; env.intensiteAzote = 1.7;
    for (let i = 0; i < 600; i++) env.updateLogique();
    const enr = new ctx.Enregistreur(); const snap = copie(enr.creerSnapshot(env));
    assert.ok(Array.isArray(snap.azote) && snap.azote.length === env.azote.length);
    assert.ok(!('azote' in snap.monde) && !('azoteVersion' in snap.monde));
    assert.strictEqual(snap.monde.intensiteAzote, 1.7);
    const autre = new ctx.Environnement(99);
    new ctx.Enregistreur().restaurerSnapshot(snap, autre);
    assert.deepStrictEqual(Array.from(autre.azote), Array.from(env.azote));
    assert.strictEqual(autre.intensiteAzote, 1.7);
    for (let i = 0; i < 200; i++) { env.updateLogique(); autre.updateLogique(); }
    assert.deepStrictEqual(Array.from(autre.azote), Array.from(env.azote));
});
test('snapshot : azote de mauvaise taille, non numérique, négatif ou apport absurde → refusé, monde intact', () => {
    const ctx = neuf(); const env = new ctx.Environnement(6);
    const bon = copie(new ctx.Enregistreur().creerSnapshot(env));
    const cas = [s => s.azote.pop(), s => { s.azote[3] = 'x'; }, s => { s.azote[3] = -1; }, s => { s.monde.intensiteAzote = 1e9; }];
    for (const abime of cas) {
        const s = copie(bon); abime(s);
        const cible = new ctx.Environnement(8); const avant = Array.from(cible.azote);
        assert.throws(() => new ctx.Enregistreur().restaurerSnapshot(s, cible));
        assert.deepStrictEqual(Array.from(cible.azote), avant);
    }
});
test('statistiques : azote_total, azote_moyen, azote_max', () => {
    const ctx = neuf(); const env = new ctx.Environnement(2); const s = ctx.Statistiques.calculer(env);
    assert.ok(s.azote_total > 0 && s.azote_moyen > 0 && s.azote_max >= s.azote_moyen);
});
bilan();
