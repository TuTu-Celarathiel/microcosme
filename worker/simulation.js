// Web Worker : détient le monde et le fait avancer à la demande de la page (voir ui/PontWorker.js).
importScripts('../manifest.js');
importScripts(...MANIFEST.fichiers('simulation', 'lancement', 'sauvegarde').map(f => '../' + f + '.js'));

let env = null, enregistreur = null, ids = null;

function executer(m) {
    if (m.type === 'charger') {
        env = env || new Environnement(1);
        enregistreur = new Enregistreur();
        enregistreur.restaurerSnapshot(JSON.parse(m.snapshot), env);
        ids = { table: new WeakMap(), suivant: 1 };
        for (const c of env.cellules) ids.table.set(c, ids.suivant++);   // même numérotation que la page (PontWorker._envoyerMonde)
        return;
    }
    if (m.type === 'snapshot') {
        postMessage({ type: 'snapshot', demande: m.demande, texte: enregistreur.snapshotEnTexte(env, { avecArbre: m.avecArbre }) });
        return;
    }
    // m.type === 'avancer' : réglages et outils d'abord, puis les pas demandés dans la limite du budget de temps
    Object.assign(env, m.reglages);
    enregistreur.enregistrementActif = m.enregistrement;
    for (const [methode, args] of m.actions) env[methode](...args);
    const debut = performance.now(), stats = [];
    let faits = 0;
    while (faits < m.pas) {
        env.updateLogique();
        faits++;
        const s = enregistreur.enregistrerFrame(env);
        if (s) stats.push(s);
        if (performance.now() - debut > m.budget) break;
    }
    postMessage({
        type: 'image', generation: m.generation, faits, stats,
        cycle: env.cycle, population: env.cellules.length,
        etat: m.avecEtat ? extraireEtat(env, ids) : null,
    });
}

onmessage = (e) => {
    try { executer(e.data); }
    catch (err) { postMessage({ type: 'erreur', message: err.message }); }
};
postMessage({ type: 'pret' });
