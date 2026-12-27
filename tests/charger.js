// Helper commun : charge le noyau de la simulation (sans page) dans un contexte vm isolé.
//   const { Environnement, Cellule, CONFIG, Enregistreur, LANCEMENT, Statistiques } = require('./charger')();
const fs = require('fs'), vm = require('vm'), path = require('path');

const MANIFEST = require('../manifest.js');
const FICHIERS = MANIFEST.fichiers('simulation', 'lancement', 'sauvegarde');

module.exports = function charger(dir = path.join(__dirname, '..')) {
    const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto });
    const code = FICHIERS.map(f => fs.readFileSync(path.join(dir, f + '.js'), 'utf8')).join('\n;\n')
        + '\n;this.Environnement=Environnement;this.Cellule=Cellule;this.CONFIG=CONFIG;this.Enregistreur=Enregistreur;'
        + 'this.LANCEMENT=LANCEMENT;this.Statistiques=Statistiques;this.Phylogenie=Phylogenie;this.SpatialGridCSR=SpatialGridCSR;';
    vm.runInContext(code, ctx);
    return ctx;
};
