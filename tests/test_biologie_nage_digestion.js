// Non-régression : phototaxie et exploration au stade 3 du flagelle, digestion proportionnelle à la quantité.
const { assert, test, neuf, vide, bilan } = require('./_outils');

const nageuse = (ctx, env, vitesse, vue) => {
    const c = new ctx.Cellule(400, 300, null, env.rng);
    Object.assign(c.adn, { peutBouger: true, vitesseMax: vitesse, peutVoir: vue > 0, visionPorteeMax: vue });
    c.comportement = c._choisirComportement();
    return c;
};

test('flagelle au stade 3 : la tache sensible guide toujours vers la lumière', () => {
    const ctx = neuf();
    let total = 0;
    for (let graine = 1; graine <= 20; graine++) {
        const env = vide(ctx, graine);
        const c = nageuse(ctx, env, 0.55, 1.6);
        for (let i = 0; i < 600; i++) { c.age++; c.energie = 200; c.updateComportement(env); c.updateBordures(env); }
        total += c.y;
    }
    assert.ok(total / 20 < 120, 'profondeur moyenne : ' + (total / 20).toFixed(0));
});

test('flagelle au stade 3 sans cible : au moins aussi rapide qu’au stade 2', () => {
    const ctx = neuf();
    const allure = (vitesse) => {
        const env = vide(ctx);
        const c = nageuse(ctx, env, vitesse, 0);
        let d = 0;
        for (let i = 0; i < 1000; i++) {
            c.x = 400; c.y = 300; c.age++; c.energie = 200;
            c.updateComportement(env);
            d += Math.hypot(c.x - 400, c.y - 300);
        }
        return d / 1000;
    };
    assert.ok(allure(0.55) >= allure(0.45), 'stade 3 : ' + allure(0.55) + ', stade 2 : ' + allure(0.45));
});

test('digestion : 100 miettes de 1 ne prennent pas plus longtemps qu’un sédiment de 100', () => {
    const ctx = neuf();
    const duree = (nombre, valeur) => {
        const env = vide(ctx);
        const c = new ctx.Cellule(400, 300, null, env.rng);
        Object.assign(c.adn, { peutAbsorber: true, absorption: 1 });
        for (let i = 0; i < nombre; i++) env.ajouterSediments(400, 300, valeur, 1);
        let f = 0;
        while (f < 500) {
            f++;
            for (const s of env.sediments) if (s.valeur > 0) { s.x = 400; s.y = 300; env.gridSediments.update(s, 400, 300); }
            c.updateDigestion(env); c.updateAbsorption(env);
            if (c.energieEnDigestionSediment < 0.01 && env.sediments.every(s => s.valeur <= 0)) break;
        }
        return f;
    };
    // les miettes sont captées à raison de 2 par frame : 50 frames de captation, sans file d'attente ensuite
    assert.ok(duree(100, 1) <= 55, 'miettes : ' + duree(100, 1) + ' frames');
    assert.ok(duree(1, 100) <= 3, 'sédiment entier : ' + duree(1, 100) + ' frames');
});

bilan();
