// Helper commun : charge le noyau de la simulation (sans page) dans un contexte vm isolé.
//   const { Environnement, Cellule, CONFIG, Enregistreur, LANCEMENT, Statistiques } = require('./charger')();
const fs = require('fs'), vm = require('vm'), path = require('path');

// Math.random est PIÉGÉ dans le noyau : s'il l'appelle, le test échoue (une même graine doit redonner le même monde).
const EXPOSES = ['Environnement', 'Cellule', 'CONFIG', 'Enregistreur', 'LANCEMENT', 'Statistiques', 'Phylogenie', 'SpatialGridCSR',
    'creerPRNG', 'Journal', 'ORGANES', 'chancePerteOrgane', 'ComportementMouvement', 'extraireEtat', 'appliquerEtat'];

module.exports = function charger(dir = path.join(__dirname, '..')) {
    const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, structuredClone });
    const M = Object.create(Math); M.random = () => { throw new Error('Math.random appelé dans le noyau !'); };
    ctx.Math = M;
    const fichiers = require(path.join(dir, 'manifest.js')).fichiers('simulation', 'lancement', 'sauvegarde');
    const code = fichiers.map(f => fs.readFileSync(path.join(dir, f + '.js'), 'utf8')).join('\n;\n')
        + '\n;' + EXPOSES.map(n => `this.${n}=${n};`).join('');
    vm.runInContext(code, ctx);
    return ctx;
};
