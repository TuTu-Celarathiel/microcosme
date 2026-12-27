// ========================================
// TEST D'INVARIANTS ET BILAN D'ÉNERGIE
//
//   node test_invariants.js [dossier_du_jeu] [--cycles=3000] [--graines=1,2,3] [--strict]
//   (par défaut : dossier parent, 3000 cycles, graines 1,2,3)
//
// N'écrit rien dans le jeu : le noyau est chargé dans une sandbox (vm) et ses méthodes sont
// enveloppées pour MESURER chaque flux d'énergie, sans changer leur comportement.
//
// Trois parties :
//   A. INVARIANTS (doivent toujours passer) : pas de NaN, bornes, énergie >= 0, grilles cohérentes.
//   B. BILAN D'ÉNERGIE : d'où vient et où part l'énergie (entrées, sorties, créations internes).
//   C. MONDE FERMÉ (sans lumière ni pluie) : le stock total ne devrait jamais augmenter.
//
// Les parties B et C sont des DIAGNOSTICS : elles s'affichent et n'échouent pas, sauf avec --strict.
// ========================================
const fs = require('fs'), vm = require('vm'), path = require('path');

const args = process.argv.slice(2);
const dir = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..');
const opt = (nom, defaut) => { const a = args.find(x => x.startsWith('--' + nom + '=')); return a ? a.split('=')[1] : defaut; };
const CYCLES = +opt('cycles', 3000);
const GRAINES = opt('graines', '1,2,3').split(',').map(Number);
const STRICT = args.includes('--strict');
let COEF_STRUCTURE = 0.5;   // lu dans CONFIG au chargement

// ---------- Sandbox : Math.random piégé, comme dans test_graine.js ----------
function charger() {
  const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, structuredClone });
  const M = Object.create(Math); M.random = () => { throw new Error('Math.random appelé dans le noyau !'); };
  ctx.Math = M;
  const files = require(path.join(dir, 'manifest.js')).fichiers('simulation', 'lancement', 'sauvegarde');
  vm.runInContext(files.map(f => fs.readFileSync(`${dir}/${f}.js`, 'utf8')).join('\n;\n') +
    '\n;this.Environnement=Environnement;this.Cellule=Cellule;this.CONFIG=CONFIG;this.Statistiques=Statistiques;this.Enregistreur=Enregistreur;', ctx);
  COEF_STRUCTURE = ctx.CONFIG.COEF_STRUCTURE;
  return ctx;
}

// ---------- Stock d'énergie ----------
// Tout ce qui contient de l'énergie : réserves des cellules, énergie en cours de digestion,
// structure des cellules (la matière dont elles sont faites, rendue au monde à leur mort),
// sédiments, cadavres (restant + déjà décomposé en attente d'éjection).
const stockCellule = (c) => c.energie + c.energieEnDigestionProie + c.energieEnDigestionSediment;
const structureCellule = (c) => c.structure;
// sansMangees : exclut les cellules avalées par un prédateur mais pas encore recyclées. Leur contenu vient d'être transféré
// au prédateur (biomasse comptée à ce moment-là) : les garder dans le stock le compterait deux fois jusqu'à la frame suivante.
function stockTotal(env, sansMangees = false) {
  let s = 0;
  for (const c of env.cellules) { if (sansMangees && c.mangeeParPredateur) continue; s += stockCellule(c) + structureCellule(c); }
  for (const n of env.sediments) s += n.valeur;
  for (const d of env.cadavres) s += d.biomasseRestante + d.biomasseAccumulee;
  return s;
}

// ---------- Instrumentation (mesure seulement, ne change rien) ----------
function nouveauLedger() {
  return {
    // entrées
    photo: 0, pluie: 0, chimio: 0,
    // sorties
    metab: 0, coutAbsorption: 0, pertesAbsorption: 0, decompSediments: 0, pertesCadavres: 0,
    // créations (énergie qui apparaît sans source)
    detteEffacee: 0, dernierTick: 0, chaleurReconstruction: 0, predationNet: 0, recyclageNet: 0, divDepense: 0, divStructure: 0,
    // contrôles
    deriveDigestion: 0, residuCellules: 0, maxResiduPhase: 0,
    // compteurs
    divisions: 0, divisionsAnnulees: 0, divisionsZombies: 0, majZombies: 0, predCellules: 0, predCadavres: 0,
    morts: 0, mortsMangees: 0, sedCrees: 0,
  };
}

function instrumenter(ctx, L) {
  const { Cellule, Environnement } = ctx;
  const enrober = (cible, nom, f) => { const orig = cible[nom]; cible[nom] = function (...a) { return f.call(this, orig.bind(this), a); }; };

  // --- phases de l'environnement : variation globale du stock ---
  const phase = (nom, cle, signe) => enrober(Environnement.prototype, nom, function (orig, a) {
    const s0 = stockTotal(this); const r = orig(...a); const d = stockTotal(this) - s0; L[cle] += d; return r;
  });
  phase('genererSediments', 'pluie');
  phase('mettreAJourSources', 'chimio');       // énergie des sources hydrothermales
  phase('mettreAJourSediments', 'decompSediments');
  phase('mettreAJourCadavres', 'pertesCadavres');

  // recyclage des morts : création nette (structure) ou perte
  enrober(Environnement.prototype, 'recyclerCellulesMortes', function (orig, a) {
    for (const c of this.cellules) if (!c.vivante) {
      L.morts++;
      if (c.mangeeParPredateur) L.mortsMangees++;
    }
    const s0 = stockTotal(this); const r = orig(...a); L.recyclageNet += stockTotal(this) - s0; return r;
  });

  // sédiments créés (pour la mesure de prédation)
  enrober(Environnement.prototype, 'ajouterSediments', function (orig, a) { L.sedCrees += a[2]; return orig(...a); });

  // phase des cellules : variation globale, comparée à la somme des flux mesurés ci-dessous
  let fluxCellules = 0;
  enrober(Environnement.prototype, 'mettreAJourCellules', function (orig, a) {
    fluxCellules = 0; const s0 = stockTotal(this); const r = orig(...a);
    const d = stockTotal(this) - s0;
    const residu = d - fluxCellules; L.residuCellules += residu;
    L.maxResiduPhase = Math.max(L.maxResiduPhase, Math.abs(residu));
    return r;
  });

  // --- flux par cellule ---
  const deltaEnergie = (cle, signeCle) => (orig, a, self) => {
    const e0 = self.energie; const r = orig(...a); const d = self.energie - e0; L[cle] += d; fluxCellules += d; return r;
  };
  enrober(Cellule.prototype, 'updatePhotosynthese', function (orig, a) { return deltaEnergie('photo')(orig, a, this); });
  enrober(Cellule.prototype, 'updateMetabolisme',   function (orig, a) { return deltaEnergie('metab')(orig, a, this); });
  enrober(Cellule.prototype, 'facturerNage',        function (orig, a) { return deltaEnergie('metab')(orig, a, this); });
  // Famine : la structure paie le déficit (sans création d'énergie) ; seul un reliquat impayé (structure épuisée) est « dette ».
  // Reconstruction de la structure : payée en énergie, la part perdue part en chaleur.
  enrober(Cellule.prototype, 'updateIntegrite', function (orig, a) {
    const famine = this.energie <= 0;
    const s0 = stockCellule(this) + structureCellule(this);
    const r = orig(...a);
    const d = stockCellule(this) + structureCellule(this) - s0;
    if (!famine) L.chaleurReconstruction += d;
    else if (this.integrite <= 0) L.dernierTick += d;   // la cellule meurt : le dernier tick de métabolisme n'est pas dépensé
    else L.detteEffacee += d;                           // déficit effacé alors que la cellule continue de vivre : ne devrait plus arriver
    fluxCellules += d; return r;
  });

  enrober(Cellule.prototype, 'updateDigestion', function (orig, a) {
    const s0 = stockCellule(this); const r = orig(...a); const d = stockCellule(this) - s0; L.deriveDigestion += d; fluxCellules += d; return r;
  });

  enrober(Cellule.prototype, 'updateAbsorption', function (orig, a) {
    const e0 = this.energie, g0 = this.energieEnDigestionSediment;
    const r = orig(...a);
    const cout = this.energie - e0, gain = this.energieEnDigestionSediment - g0;
    const malus = 1 - (1 - ctx.CONFIG.MALUS_ABSORPTION_PHAGOCYTOSE) * (this.adn.peutPhagocyter ? Math.min(1, this.adn.phagocytose) : 0);
    const absorbe = gain > 0 ? gain / (ctx.CONFIG.EFFICACITE_ABSORPTION * malus) : 0;        // valeur du sédiment avalé (voir CelluleComportement.js)
    L.coutAbsorption += cout; L.pertesAbsorption += gain - absorbe;
    fluxCellules += cout + gain - absorbe;
    return r;
  });

  enrober(Cellule.prototype, 'updatePredation', function (orig, a) {
    const p0 = this.energieEnDigestionProie, sed0 = L.sedCrees;
    const cible = this.cible && this.cible.objet, estCharogne = this.cible && this.cible.type === 'CHAROGNE';
    const q0 = estCharogne ? cible.biomasseRestante : 0;
    const r = orig(...a);
    const dP = this.energieEnDigestionProie - p0;
    if (dP > 0) {
      const sedCree = L.sedCrees - sed0;
      const retire = estCharogne ? q0 - cible.biomasseRestante : 0;   // biomasse sortie du cadavre
      const net = dP + sedCree - retire;
      if (estCharogne) L.predCadavres++; else { L.predCellules++; L.predationNet += net; }
      fluxCellules += net;
      if (estCharogne) L.pertesCadavres += net;   // perte (<0) ou nul : déchet trop petit pour devenir sédiment
    }
    return r;
  });

  enrober(Cellule.prototype, 'seDupliquer', function (orig, a) {
    const s0 = stockCellule(this); const zombie = !this.vivante;
    const bebe = orig(...a);
    if (!bebe) { L.divisionsAnnulees++; return bebe; }          // la mère n'a pas pu payer : rien n'a changé
    const depense = stockCellule(this) + bebe.energie - s0;      // énergie quittée : structure de la fille + chaleur
    const construite = structureCellule(bebe);                   // matière de la fille (comptée dans le stock dès sa naissance)
    L.divisions++; if (zombie) L.divisionsZombies++;
    L.divDepense += depense; L.divStructure += construite; fluxCellules += depense + construite;
    return bebe;
  });

  // Une cellule tuée plus tôt dans la même frame est-elle encore mise à jour ?
  enrober(Cellule.prototype, 'update', function (orig, a) {
    const vivanteAvant = this.vivante, age0 = this.age;
    const r = orig(...a);
    if (!vivanteAvant && this.age !== age0) L.majZombies++;     // une mise à jour qui a réellement eu lieu
    return r;
  });
}

// ---------- Invariants d'état ----------
function verifierEtat(env, CONFIG, nom, ctx, erreurs) {
  const ko = (m) => { if (erreurs.length < 20) erreurs.push(`${nom} : ${m}`); };
  const W = env.mondeLargeur, H = env.mondeHauteur;
  if (new Set(env.cellules).size !== env.cellules.length) ko('cellule présente deux fois dans le tableau');
  for (const c of env.cellules) {
    for (const k of ['x', 'y', 'energie', 'integrite', 'tailleActuelle', 'age', 'seuilDivision',
                     'energieEnDigestionProie', 'energieEnDigestionSediment']) {
      if (!Number.isFinite(c[k])) { ko(`cellule.${k} non fini (${c[k]})`); return; }
    }
    if (c.energie < 0) ko(`énergie négative (${c.energie})`);
    if (c.integrite > 1 + 1e-9) ko(`intégrité > 1 (${c.integrite})`);
    // Un nouveau-né (âge 0) peut naître un peu hors du monde : il est replacé dès sa première mise à jour.
    if (c.age > 0 && (c.x < 0 || c.x > W || c.y < 0 || c.y > H)) ko(`cellule hors du monde (${c.x.toFixed(1)}, ${c.y.toFixed(1)}, âge ${c.age})`);
    for (const [k, v] of Object.entries(c.adn)) {
      if (typeof v === 'number' && (!Number.isFinite(v) || v < 0)) ko(`adn.${k} invalide (${v})`);
      if (k === 'marqueur' && !v.every(m => m >= 0 && m <= 1)) ko('marqueur hors de [0,1]');
    }
  }
  for (const n of env.sediments) {
    if (![n.x, n.y, n.valeur].every(Number.isFinite)) { ko('sédiment non fini'); return; }
    if (n.valeur <= 0) ko(`sédiment de valeur ${n.valeur} dans le tableau`);
    if (n.x < 0 || n.x > W || n.y < 0 || n.y > H) ko('sédiment hors du monde');
  }
  for (const d of env.cadavres) {
    if (![d.x, d.y, d.biomasseRestante, d.biomasseAccumulee].every(Number.isFinite)) { ko('cadavre non fini'); return; }
    if (d.biomasseRestante < -1e-9 || d.biomasseAccumulee < -1e-9) ko('cadavre avec biomasse négative');
  }
  if (env.gridCellules.stats.totalObjects !== env.cellules.length) ko('grille cellules ≠ tableau');
  if (env.gridSediments.stats.totalObjects !== env.sediments.length) ko('grille sédiments ≠ tableau');
  if (env.gridCadavres.stats.totalObjects !== env.cadavres.length) ko('grille cadavres ≠ tableau');
}

// objets dont la case de grille ne correspond plus à leur position
// (grille des cellules : reconstruite à chaque frame, donc on vérifie seulement que chaque cellule y figure)
function perimes(env) {
  const cmp = (grid, liste) => { let n = 0; for (const o of liste) if (grid.objectToIndex.get(o) !== grid.getIndex(o.x, o.y)) n++; return n; };
  const absentes = (grid, liste) => { const p = new Set(grid.objets()); let n = 0; for (const o of liste) if (!p.has(o)) n++; return n; };
  return { cellules: absentes(env.gridCellules, env.cellules), sediments: cmp(env.gridSediments, env.sediments), cadavres: cmp(env.gridCadavres, env.cadavres) };
}

// ---------- Affichage ----------
const f = (v, d = 0) => (v >= -1e-9 ? '+' : '−') + Math.abs(v).toFixed(d);
const pct = (v, tot) => tot ? (100 * v / tot).toFixed(1) + ' %' : '–';
let echecs = 0, diagnostics = 0;
const OK = (m) => console.log('  ✓ ' + m);
const KO = (m) => { echecs++; console.log('  ✗ ' + m); };
const DIAG = (m) => { diagnostics++; console.log('  ⚠ ' + m); };

// =====================================================================
// A + B : monde normal
// =====================================================================
console.log(`\n=== A. INVARIANTS  +  B. BILAN D'ÉNERGIE  (${CYCLES} cycles, graines ${GRAINES.join(', ')}) ===`);
const total = nouveauLedger(); let nbRuns = 0; const stalesMax = { cellules: 0, sediments: 0, cadavres: 0 };
let S0cumule = 0, SFcumule = 0;
const erreursInvariants = [];

for (const graine of GRAINES) {
  const ctx = charger(); const L = nouveauLedger(); instrumenter(ctx, L);
  const env = new ctx.Environnement(graine);
  env.modeLumiere = 'auto'; env.modeSediment = 'auto'; env.chanceSediment = ctx.CONFIG.CHANCE_SEDIMENT; env.courant = 0.2;
  const S0 = stockTotal(env);
  for (let i = 1; i <= CYCLES; i++) {
    env.updateLogique();
    if (i % 25 === 0) verifierEtat(env, ctx.CONFIG, `graine ${graine}, cycle ${i}`, ctx, erreursInvariants);
    if (i % 100 === 0) { const p = perimes(env); for (const k in p) stalesMax[k] = Math.max(stalesMax[k], p[k]); }
    if (env.cellules.length === 0) break;
  }
  S0cumule += S0; SFcumule += stockTotal(env);
  for (const k in L) total[k] = k === 'maxResiduPhase' ? Math.max(total[k], L[k]) : total[k] + L[k];
  nbRuns++;
}

console.log('\nA. Invariants');
if (erreursInvariants.length === 0) OK('aucun NaN, aucune énergie négative, tout reste dans le monde, grilles alignées sur les tableaux');
else { KO(`${erreursInvariants.length}+ violation(s) :`); erreursInvariants.slice(0, 8).forEach(e => console.log('      ' + e)); }

const echelle = Math.abs(total.photo) + Math.abs(total.metab) + 1;
if (Math.abs(total.residuCellules) < 1e-6 * echelle && total.maxResiduPhase < 1e-6 * echelle)
  OK(`mesure fiable : la somme des flux mesurés égale la variation réelle du stock (résidu ${total.residuCellules.toExponential(1)})`);
else KO(`flux non expliqués dans la phase des cellules : résidu ${total.residuCellules.toFixed(3)} (max par frame ${total.maxResiduPhase.toFixed(3)})`);
if (Math.abs(total.deriveDigestion) < 1e-6 * echelle) OK('la digestion transfère l\'énergie sans en créer ni en perdre');
else KO(`la digestion dérive de ${total.deriveDigestion.toFixed(3)}`);

const staleTot = stalesMax.cellules + stalesMax.sediments + stalesMax.cadavres;
if (staleTot === 0) OK('aucune case de grille périmée');
else DIAG(`cases de grille périmées (max sur un instant) : cellules ${stalesMax.cellules}, sédiments ${stalesMax.sediments}, cadavres ${stalesMax.cadavres}`);

console.log('\nB. Bilan d\'énergie  (somme sur ' + nbRuns + ' mondes × ' + CYCLES + ' cycles ; unités du jeu)');
const entrees = total.photo + total.pluie + total.chimio;
const divNet = total.divDepense + total.divStructure;          // < 0 : chaleur de construction ; > 0 : énergie créée
const mortPred = total.predationNet + total.recyclageNet;       // < 0 : réserves non récupérées ; > 0 : énergie créée
console.log(`  Stock initial (dotation de départ)             ${S0cumule.toFixed(0).padStart(12)}`);
console.log('  ── ENTRÉES (sources légitimes) ──');
console.log(`  Photosynthèse                                  ${f(total.photo).padStart(12)}`);
console.log(`  Pluie de sédiments                             ${f(total.pluie).padStart(12)}`);
console.log(`  Sources hydrothermales (chimiosynthèse)        ${f(total.chimio).padStart(12)}`);
console.log('  ── SORTIES (chaleur, déchets) ──');
console.log(`  Métabolisme + vieillissement                   ${f(total.metab).padStart(12)}   ${pct(-total.metab, entrees)} des entrées`);
console.log(`  Coût actif de l'absorption                     ${f(total.coutAbsorption).padStart(12)}`);
console.log(`  Pertes à l'absorption (10 % + malus prédateur) ${f(total.pertesAbsorption).padStart(12)}`);
console.log(`  Décomposition des sédiments                    ${f(total.decompSediments).padStart(12)}   ${pct(-total.decompSediments, entrees)} des entrées`);
console.log(`  Pertes de cadavres / déchets minuscules        ${f(total.pertesCadavres).padStart(12)}`);
console.log('  ── NAISSANCE ET MORT ──');
console.log(`  Division : énergie dépensée par les mères      ${f(total.divDepense).padStart(12)}   (${total.divisions} divisions, ${total.divisionsAnnulees} annulées)`);
console.log(`  Division : structure stockée dans les filles   ${f(total.divStructure).padStart(12)}`);
console.log(`  = bilan net de la division                     ${f(divNet).padStart(12)}   ${divNet <= 1e-6 * (Math.abs(entrees) + 1) ? '(chaleur de construction)' : '(ÉNERGIE CRÉÉE)'}`);
console.log(`  Mort et prédation : bilan net                  ${f(mortPred).padStart(12)}   (${total.morts} morts dont ${total.mortsMangees} mangées) ${mortPred <= 1e-6 * (Math.abs(entrees) + 1) ? '(réserves non récupérées)' : '(ÉNERGIE CRÉÉE)'}`);
console.log(`  Chaleur de reconstruction des structures       ${f(total.chaleurReconstruction).padStart(12)}`);
console.log(`  Famine : dernier tick non dépensé à la mort    ${f(total.dernierTick).padStart(12)}   (structure épuisée : la cellule meurt)`);
console.log(`  Famine : déficit effacé, cellule survivante    ${f(total.detteEffacee).padStart(12)}   ${pct(total.detteEffacee, entrees)} des entrées`);
console.log(`  Stock final                                    ${SFcumule.toFixed(0).padStart(12)}`);

const somme = entrees + total.metab + total.coutAbsorption + total.pertesAbsorption + total.decompSediments
            + total.pertesCadavres + divNet + mortPred + total.detteEffacee + total.dernierTick + total.chaleurReconstruction + total.deriveDigestion;
const variation = SFcumule - S0cumule;
if (Math.abs(somme - variation) < 1e-6 * (Math.abs(entrees) + 1)) OK(`bilan complet : la somme de tous les flux égale la variation du stock (${f(variation)})`);
else KO(`bilan incomplet : somme des flux ${somme.toFixed(2)} ≠ variation du stock ${variation.toFixed(2)}`);

const creationsMatiere = Math.max(0, divNet) + Math.max(0, mortPred);
if (creationsMatiere > 1e-6 * (Math.abs(entrees) + 1)) DIAG(`la boucle n'est pas fermée : ${creationsMatiere.toFixed(0)} d'énergie créée à la naissance ou à la mort (${pct(creationsMatiere, entrees)} des entrées)`);
else OK('boucle fermée : la division et la mort ne créent aucune énergie (elles n\'en font que perdre, en chaleur)');
if (total.detteEffacee > 1e-6 * (Math.abs(entrees) + 1)) DIAG(`déficit de famine effacé pour une cellule qui continue de vivre : ${total.detteEffacee.toFixed(2)}`);
else OK('la famine est entièrement payée par la structure : aucune énergie effacée (seul le dernier tick d\'une cellule qui meurt n\'est pas dépensé)');

console.log('\n  Cellules tuées plus tôt dans la frame et pourtant mises à jour :');
console.log(`    mises à jour effectives : ${total.majZombies}   |   divisions par une cellule déjà morte : ${total.divisionsZombies}`);
if (total.majZombies > 0) DIAG(`${total.majZombies} cellule(s) déjà mangée(s) ont encore agi dans la frame de leur mort`);
else OK('aucune cellule morte n\'agit');

// =====================================================================
// C : monde fermé
// =====================================================================
console.log('\n=== C. MONDE FERMÉ (aucune lumière, aucune pluie, aucune source hydrothermale, pas de courant) ===');
console.log('  Sans entrée d\'énergie, le stock total (structure des cellules comprise) ne peut que baisser.');
console.log("  (Le dernier tick de métabolisme d'une cellule qui meurt n'est pas dépensé : ce n'est pas une création, il est déduit.)");
for (const graine of GRAINES) {
  const ctx = charger(); const L = nouveauLedger(); instrumenter(ctx, L);
  const env = new ctx.Environnement(graine);
  env.lumierePic = 0; env.chanceSediment = 0; env.courant = 0; env.cascadeActive = false; env.sources.length = 0;   // aucune entrée d'énergie
  const S0 = stockTotal(env, true);
  let prev = S0, montees = 0, totalMontees = 0, plusGrosseMontee = 0, maxStock = S0, dettePrev = 0;
  for (let i = 1; i <= CYCLES; i++) {
    env.updateLogique();
    const s = stockTotal(env, true), dDette = (L.detteEffacee + L.dernierTick) - dettePrev; dettePrev = L.detteEffacee + L.dernierTick;
    const hausse = s - prev - dDette;                         // hausse inexpliquée par la dette de famine
    if (hausse > 1e-6 * (1 + prev)) { montees++; totalMontees += hausse; plusGrosseMontee = Math.max(plusGrosseMontee, hausse); }
    maxStock = Math.max(maxStock, s - 0); prev = s;
    if (env.cellules.length === 0 && env.cadavres.length === 0) break;
  }
  const detail = `graine ${graine} : stock ${S0.toFixed(0)} → ${prev.toFixed(0)} ; ${montees} frame(s) où il monte sans raison (total +${totalMontees.toFixed(0)}, plus forte +${plusGrosseMontee.toFixed(0)}) ; dernier tick non dépensé ${L.dernierTick.toFixed(2)}`;
  if (montees === 0) OK(detail); else DIAG(detail);
}

// =====================================================================
// D : prédation (population de départ mixte : algues, algues mobiles, prédateurs)
// Dans le monde normal les prédateurs mettent très longtemps à apparaître par mutation :
// on les sème pour exercer les chemins de prédation, d'engloutissement et de digestion.
// =====================================================================
function peupler(env, ctx) {
  const { Cellule, CONFIG } = ctx;
  env.cellules.length = 0; env.gridCellules.clear();
  const W = env.mondeLargeur, H = env.mondeHauteur * CONFIG.SPAWN_PROFONDEUR_MAX_RATIO;
  const base = new Cellule(0, 0, null, env.rng).adn;
  const ajouter = (modif, energie) => {
    const adn = Object.assign({}, base, modif, { marqueur: [env.rng(), env.rng(), env.rng()] });
    const c = new Cellule(env.rng() * W, env.rng() * H, adn, env.rng);
    c.energie = energie; env.cellules.push(c); env.gridCellules.insert(c, c.x, c.y);
  };
  for (let i = 0; i < 30; i++) ajouter({}, 250);
  for (let i = 0; i < 20; i++) ajouter({ peutBouger: true, vitesseMax: 1, peutVoir: true, visionPorteeMax: 4 }, 250);
  for (let i = 0; i < 12; i++) ajouter({ peutPhagocyter: true, phagocytose: 1, peutBouger: true, vitesseMax: 1.5, peutVoir: true, visionPorteeMax: 6,
                                         peutSentir: true, odorat: 6, taille: 8 }, 300);
}

console.log(`\n=== D. PRÉDATION  (population semée : 30 algues, 20 algues mobiles, 12 prédateurs ; ${CYCLES} cycles) ===`);
const totD = nouveauLedger(); const errD = []; let rejoue = 0;
for (const graine of GRAINES) {
  const ctx = charger(); const L = nouveauLedger(); instrumenter(ctx, L);
  const env = new ctx.Environnement(graine);
  env.modeLumiere = 'auto'; env.modeSediment = 'auto'; env.chanceSediment = ctx.CONFIG.CHANCE_SEDIMENT; env.courant = 0.2;
  peupler(env, ctx);
  for (let i = 1; i <= CYCLES; i++) {
    env.updateLogique();
    if (i % 25 === 0) verifierEtat(env, ctx.CONFIG, `graine ${graine}, cycle ${i}`, ctx, errD);
    if (env.cellules.length === 0) break;
  }
  for (const k in L) totD[k] = k === 'maxResiduPhase' ? Math.max(totD[k], L[k]) : totD[k] + L[k];
}
if (errD.length === 0) OK('invariants d\'état respectés avec de la prédation');
else { KO(`${errD.length} violation(s) :`); errD.slice(0, 8).forEach(e => console.log('      ' + e)); }
const echD = Math.abs(totD.photo) + Math.abs(totD.metab) + 1;
if (Math.abs(totD.residuCellules) < 1e-6 * echD) OK(`mesure fiable avec prédation (résidu ${totD.residuCellules.toExponential(1)})`);
else KO(`flux non expliqués avec prédation : résidu ${totD.residuCellules.toFixed(3)}`);
const entD = totD.photo + totD.pluie, divD = totD.divDepense + totD.divStructure, mpD = totD.predationNet + totD.recyclageNet;
console.log(`  proies vivantes avalées : ${totD.predCellules}   |   cadavres mangés : ${totD.predCadavres}   |   morts mangées : ${totD.mortsMangees}`);
console.log(`  bilan net de la division : ${f(divD)}   |   bilan net mort + prédation : ${f(mpD)}   |   dernier tick non dépensé : ${f(totD.dernierTick)}   |   déficit effacé : ${f(totD.detteEffacee)}`);
const creD = Math.max(0, divD) + Math.max(0, mpD);
if (totD.predCellules === 0) DIAG('aucune prédation observée : scénario non concluant, augmenter --cycles');
else if (creD > 1e-6 * (entD + 1)) DIAG(`avec prédation, ${creD.toFixed(0)} d'énergie est créée (${pct(creD, entD)} des entrées)`);
else OK('avec prédation aussi, la naissance et la mort ne créent aucune énergie');
console.log(`  cellules déjà mangées encore mises à jour : ${totD.majZombies}   |   divisions faites par une cellule déjà morte : ${totD.divisionsZombies}  (sur ${totD.divisions} divisions)`);
if (totD.majZombies > 0) DIAG(`${totD.majZombies} cellule(s) mangée(s) ont encore agi dans la frame de leur mort`);
else OK('aucune cellule morte n\'agit');

// =====================================================================
// F : sources hydrothermales (chimiosynthèse)
// Population de départ : 5 cellules chimiosynthétiques collées à chaque source + 20 algues réparties au hasard.
// On vérifie : bilan d'énergie complet (la source est une entrée mesurée), plafond de puissance respecté,
// capacité d'accueil bornée, positions reproductibles, et que les cellules sans l'organe ne reçoivent rien.
// =====================================================================
function peuplerChimio(env, ctx) {
  env.cellules.length = 0; env.gridCellules.clear();
  const base = new ctx.Cellule(0, 0, null, env.rng).adn;
  const ajouter = (x, y, modif) => {
    const adn = Object.assign({}, base, modif, { marqueur: [env.rng(), env.rng(), env.rng()] });
    const c = new ctx.Cellule(x, y, adn, env.rng); c.energie = 250; env.cellules.push(c); env.gridCellules.insert(c, c.x, c.y);
  };
  for (const s of env.sources) for (let k = 0; k < 5; k++)
    ajouter(s.x + (env.rng() - 0.5) * 50, s.y - env.rng() * 30,
            { peutPhotosynthetiser: false, photosynthetise: 0, peutChimiosynthetiser: true, chimiosynthese: 1 });
  for (let i = 0; i < 20; i++)
    ajouter(env.rng() * env.mondeLargeur, env.rng() * env.mondeHauteur * ctx.CONFIG.SPAWN_PROFONDEUR_MAX_RATIO, {});
}

console.log(`\n=== F. SOURCES HYDROTHERMALES  (5 cellules chimiosynthétiques par source + 20 algues ; ${CYCLES} cycles) ===`);
{
  const totF = nouveauLedger(); const errF = []; let plafondOK = true, maxRecu = 0, capacite = [], presDesSources = [], sansOrgane = 0;
  const sansSource = [];
  for (const graine of GRAINES) {
    const ctx = charger(); const L = nouveauLedger(); instrumenter(ctx, L);
    const env = new ctx.Environnement(graine); env.modeLumiere = 'auto'; env.modeSediment = 'auto'; env.chanceSediment = ctx.CONFIG.CHANCE_SEDIMENT; env.courant = 0.2;
    peuplerChimio(env, ctx);
    const S0 = stockTotal(env); let pic = 0;
    for (let i = 1; i <= CYCLES; i++) {
      env.updateLogique();
      for (const src of env.sources) if (src.debit > env.puissanceEffective(src) + 1e-12) plafondOK = false;
      const nChimio = env.cellules.filter(c => c.adn.peutChimiosynthetiser).length; pic = Math.max(pic, nChimio);
      if (i % 25 === 0) verifierEtat(env, ctx.CONFIG, `graine ${graine}, cycle ${i}`, ctx, errF);
      if (env.cellules.length === 0) break;
    }
    const chimios = env.cellules.filter(c => c.adn.peutChimiosynthetiser);
    const R = ctx.CONFIG.SOURCES_HYDROTHERMALES.RAYON;
    const proches = chimios.filter(c => env.proximiteSource(c.x, c.y) > 0).length;
    presDesSources.push(chimios.length ? proches / chimios.length : 1);
    capacite.push(`graine ${graine} : ${chimios.length} chimiosynthétiques à la fin (pic ${pic}) pour ${env.sources.length} sources, ${proches} à moins de ${R} px d'une source`);
    for (const k in L) totF[k] = k === 'maxResiduPhase' ? Math.max(totF[k], L[k]) : totF[k] + L[k];
    totF.__S0 = (totF.__S0 || 0) + S0; totF.__SF = (totF.__SF || 0) + stockTotal(env);
  }
  if (errF.length === 0) OK('invariants d\'état respectés');
  else { KO(`${errF.length} violation(s) :`); errF.slice(0, 6).forEach(e => console.log('      ' + e)); }
  if (plafondOK) OK('aucune source ne distribue plus que sa puissance');
  else KO('une source a distribué plus que sa puissance');
  const echF = Math.abs(totF.photo) + Math.abs(totF.metab) + Math.abs(totF.chimio) + 1;
  if (Math.abs(totF.residuCellules) < 1e-6 * echF) OK(`mesure fiable (résidu ${totF.residuCellules.toExponential(1)})`);
  else KO(`flux non expliqués : résidu ${totF.residuCellules.toFixed(3)}`);
  const entF = totF.photo + totF.pluie + totF.chimio;
  const sommeF = entF + totF.metab + totF.coutAbsorption + totF.pertesAbsorption + totF.decompSediments + totF.pertesCadavres
               + (totF.divDepense + totF.divStructure) + (totF.predationNet + totF.recyclageNet) + totF.detteEffacee + totF.dernierTick
               + totF.chaleurReconstruction + totF.deriveDigestion;
  if (Math.abs(sommeF - (totF.__SF - totF.__S0)) < 1e-6 * (Math.abs(entF) + 1)) OK(`bilan complet avec les sources (somme des flux = variation du stock ${f(totF.__SF - totF.__S0)})`);
  else KO(`bilan incomplet : somme ${sommeF.toFixed(2)} ≠ variation ${(totF.__SF - totF.__S0).toFixed(2)}`);
  console.log(`  énergie des sources : ${f(totF.chimio)}   |   photosynthèse : ${f(totF.photo)}   |   pluie de sédiments : ${f(totF.pluie)}`);
  capacite.forEach(l => console.log('    ' + l));
  if (totF.chimio <= 0) DIAG('les sources n\'ont distribué aucune énergie : scénario non concluant');
  // Info, pas une anomalie : quand une source est saturée, les cellules en surplus naissent plus loin (les cellules
  // chimiosynthétiques immobiles ne se déplacent pas), n'y reçoivent rien et s'éteignent après leur délai de grâce.
  console.log(`  part des cellules chimiosynthétiques à portée d'une source à la fin : ${presDesSources.map(v => (100 * v).toFixed(0) + ' %').join(', ')}`);

  // Sans organe, aucune énergie ne vient des sources : un monde sans cellule chimiosynthétique ne reçoit rien
  const ctx0 = charger(); ctx0.CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE = 0;   // sans graine de départ
  const L0 = nouveauLedger(); instrumenter(ctx0, L0);
  const env0 = new ctx0.Environnement(GRAINES[0]); env0.modeLumiere = 'auto';
  for (let i = 0; i < 400; i++) env0.updateLogique();
  if (L0.chimio === 0 && !env0.cellules.some(c => c.adn.peutChimiosynthetiser)) OK('sans cellule chimiosynthétique, les sources ne distribuent rien');
  else if (L0.chimio === 0) OK('sources inertes tant qu\'aucune cellule n\'a l\'organe');
  else DIAG(`énergie de source distribuée (${L0.chimio.toFixed(1)}) : des cellules ont muté vers la chimiosynthèse dans le monde normal`);

  // Reproductibilité des positions
  const ea = new (charger()).Environnement(77), eb = new (charger()).Environnement(77), ec = new (charger()).Environnement(78);
  const pos = (e) => JSON.stringify(e.sources.map(s => [s.x.toFixed(6), s.y, s.puissance.toFixed(6)]));
  if (pos(ea) === pos(eb) && pos(ea) !== pos(ec)) OK('positions des sources reproductibles (même graine) et propres à chaque graine');
  else KO('positions des sources non reproductibles ou identiques pour deux graines');
}

// =====================================================================
// G : réglages des sources en direct (nombre, intensité), snapshot et statistiques
// =====================================================================
console.log('\n=== G. RÉGLAGES DES SOURCES, SNAPSHOT ET STATISTIQUES ===');
{
  const pos = (e) => JSON.stringify(e.sources.map(s => [+s.x.toFixed(6), s.y, +s.puissance.toFixed(6)]));
  const ctx = charger(); const env = new ctx.Environnement(7);
  const nb0 = env.sources.length;

  // Nombre de sources : réglable, borné, et déterministe (même graine + même nombre = mêmes positions)
  env.definirNombreSources(5);
  const ctx2 = charger(); ctx2.CONFIG.SOURCES_HYDROTHERMALES.NOMBRE = 5; const env5 = new ctx2.Environnement(7);
  if (env.sources.length === 5 && pos(env) === pos(env5)) OK(`nombre de sources réglable en direct (${nb0} → 5), positions identiques à un monde neuf de 5 sources`);
  else KO(`nombre de sources : ${env.sources.length} au lieu de 5, ou positions différentes d'un monde neuf`);
  env.definirNombreSources(999); const max = ctx.CONFIG.SOURCES_HYDROTHERMALES.NOMBRE_MAX;
  if (env.sources.length === max) OK(`le nombre de sources est plafonné à ${max}`); else KO(`plafond non respecté : ${env.sources.length}`);
  env.definirNombreSources(0);
  if (env.sources.length === 0) { for (let i = 0; i < 30; i++) env.updateLogique(); OK('zéro source : le monde tourne sans erreur'); } else KO('zéro source non pris en compte');

  // Intensité : 0 = éteintes ; 2 = plafond doublé, sans jamais le dépasser
  const mesure = (intensite) => {
    const c = charger(); const L = nouveauLedger(); instrumenter(c, L);
    const e = new c.Environnement(3); e.intensiteSources = intensite; peuplerChimio(e, c);
    let maxDebit = 0, plafond = 0;
    for (let i = 0; i < 400; i++) { e.updateLogique(); for (const s of e.sources) { maxDebit = Math.max(maxDebit, s.debit); plafond = Math.max(plafond, e.puissanceEffective(s)); } }
    return { chimio: L.chimio, maxDebit, plafond };
  };
  const m0 = mesure(0), m1 = mesure(1), m2 = mesure(2);
  if (m0.chimio === 0 && m0.maxDebit === 0) OK('intensité 0 : les sources ne distribuent rien');
  else KO(`intensité 0 mais ${m0.chimio.toFixed(2)} distribués`);
  if (m1.chimio > 0 && m2.chimio > m1.chimio) OK(`intensité x2 : plus d'énergie distribuée (${m1.chimio.toFixed(0)} → ${m2.chimio.toFixed(0)})`);
  else KO(`l'intensité ne change pas l'énergie distribuée (${m1.chimio.toFixed(1)} → ${m2.chimio.toFixed(1)})`);
  if (m2.maxDebit <= m2.plafond + 1e-12) OK('à intensité x2, aucune source ne dépasse sa puissance effective');
  else KO('une source dépasse sa puissance effective');

  // Snapshot : nombre et intensité sont sauvegardés et restaurés, positions comprises
  const cs = charger(); const es = new cs.Environnement(11);
  es.definirNombreSources(6); es.intensiteSources = 1.7; for (let i = 0; i < 50; i++) es.updateLogique();
  const enr = new cs.Enregistreur(); const snap = JSON.parse(JSON.stringify(enr.creerSnapshot(es)));
  const er = new cs.Environnement(99); enr.restaurerSnapshot(snap, er);
  if (er.sources.length === 6 && er.intensiteSources === 1.7 && pos(er) === pos(es)) OK('snapshot : nombre, intensité et positions des sources restaurés');
  else KO(`snapshot : ${er.sources.length} sources, intensité ${er.intensiteSources}, positions ${pos(er) === pos(es) ? 'identiques' : 'différentes'}`);
  // Un fichier sans numéro de version est refusé net, et les réglages du monde en cours ne bougent pas
  const sansVersion = JSON.parse(JSON.stringify(snap)); delete sansVersion.metadata.version;
  const ea = new cs.Environnement(5); const nbAvant = ea.sources.length;
  let refuse = false; try { enr.restaurerSnapshot(sansVersion, ea); } catch (e) { refuse = /version/.test(e.message); }
  if (refuse && ea.sources.length === nbAvant && ea.intensiteSources === 1) OK('snapshot sans version : refusé, réglages du monde en cours inchangés');
  else KO('snapshot sans version : pas refusé proprement');

  // Statistiques : catégorie des chimiosynthétiques
  const cst = charger(); const est = new cst.Environnement(2);
  est.cellules.length = 0; est.gridCellules.clear();
  const base = new cst.Cellule(0, 0, null, est.rng).adn;
  const ajouter = (modif) => { const c = new cst.Cellule(100, 100, Object.assign({}, base, modif, { marqueur: [0.1, 0.2, 0.3] }), est.rng); est.cellules.push(c); est.gridCellules.insert(c, c.x, c.y); };
  const pur = { peutPhotosynthetiser: false, photosynthetise: 0, peutChimiosynthetiser: true, chimiosynthese: 1 };
  ajouter(pur); ajouter(pur); ajouter(Object.assign({}, pur, { peutBouger: true, vitesseMax: 1 }));       // 3 chimiosynthétiques purs
  ajouter({ peutChimiosynthetiser: true, chimiosynthese: 1 });                                         // algue + chimio (mixte)
  ajouter({});                                                                                         // algue ordinaire
  const st = cst.Statistiques.calculer(est);
  if (st.chimios_total === 3 && st.chimio_total === 4 && st.algues_total === 1 && st.mixotrophes_total === 1 && st.autres_total === 0 && st.population_totale === 5)
    OK(`statistiques : 3 chimiosynthétiques purs, 4 cellules avec l'organe, 1 algue, 1 mixotrophe, 0 « autres » (total ${st.population_totale})`);
  else KO(`statistiques incohérentes : chimios_total=${st.chimios_total}, chimio_total=${st.chimio_total}, algues=${st.algues_total}, autres=${st.autres_total}, total=${st.population_totale}`);
  if (st.chimios_basiques + st.chimios_avecFlagelle >= 3 && st.sources_nombre === est.sources.length) OK('sous-catégories et indicateurs de sources présents dans les statistiques');
  else KO('sous-catégories ou indicateurs de sources manquants');
}

// =====================================================================
// H : départ du monde — réglage par défaut, option « départ au fond », et naissances non étouffées
// =====================================================================
console.log('\n=== H. DÉPART DU MONDE : réglage par défaut, option « départ au fond », naissances ===');
{
  // Par défaut, on part toujours de la même cellule : aucune cellule chimiosynthétique au départ
  const ctxDef = charger(); const envDef = new ctxDef.Environnement(GRAINES[0]);
  if (ctxDef.CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE === 0 && !envDef.cellules.some(c => c.adn.peutChimiosynthetiser))
    OK('réglage par défaut : le monde démarre sans cellule chimiosynthétique (même cellule de départ pour toutes)');
  else KO('le réglage par défaut devrait démarrer sans cellule chimiosynthétique');

  // Option « départ au fond » (CHIMIO_DEPART_PAR_SOURCE > 0), testée en l'activant ici
  const OPT = 4;
  const ctx = charger(); ctx.CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE = OPT; const par = OPT;
  const env = new ctx.Environnement(GRAINES[0]);
  const attendu = par * env.sources.length;
  const depart = env.cellules.filter(c => c.adn.peutChimiosynthetiser && !c.adn.peutPhotosynthetiser).length;
  if (depart === attendu) OK(`${depart} cellules chimiosynthétiques au pied des ${env.sources.length} sources au démarrage`);
  else KO(`${depart} cellules chimiosynthétiques au départ au lieu de ${attendu}`);
  const proches = env.cellules.filter(c => c.adn.peutChimiosynthetiser).every(c => env.proximiteSource(c.x, c.y) > 0);
  if (proches) OK('elles naissent toutes à portée de leur source');
  else KO('une cellule chimiosynthétique de départ est hors de portée des sources');

  // Reproductibilité du semis : même graine => mêmes cellules
  const ctxB = charger(); ctxB.CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE = OPT; const envB = new ctxB.Environnement(GRAINES[0]);
  const sig = (e) => JSON.stringify(e.cellules.map(c => [+c.x.toFixed(4), +c.y.toFixed(4), c.adn.peutChimiosynthetiser]));
  if (sig(env) === sig(envB)) OK('le semis de départ est reproductible (même graine)');
  else KO('le semis de départ diffère pour une même graine');

  const L = nouveauLedger(); const ctx2 = charger(); ctx2.CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE = OPT; instrumenter(ctx2, L);
  const e2 = new ctx2.Environnement(GRAINES[0]); const erreurs = [];
  let divisions = 0, annulees = 0;
  const sd = ctx2.Cellule.prototype.seDupliquer;
  ctx2.Cellule.prototype.seDupliquer = function (...a) { const b = sd.apply(this, a); if (b) divisions++; else annulees++; return b; };
  for (let i = 1; i <= Math.min(CYCLES, 1500); i++) { e2.updateLogique(); if (i % 25 === 0) verifierEtat(e2, ctx2.CONFIG, `cycle ${i}`, ctx2, erreurs); }
  const chimios = e2.cellules.filter(c => c.adn.peutChimiosynthetiser).length;
  if (erreurs.length === 0) OK('invariants d\'état respectés dans le monde par défaut');
  else { KO(`${erreurs.length} violation(s)`); erreurs.slice(0, 5).forEach(e => console.log('      ' + e)); }
  if (chimios > 0 && L.chimio > 0) OK(`la colonie chimiosynthétique vit : ${chimios} cellules après ${Math.min(CYCLES, 1500)} cycles, ${L.chimio.toFixed(0)} d'énergie reçue des sources`);
  else DIAG(`la colonie chimiosynthétique s'est éteinte (${chimios} cellules, ${L.chimio.toFixed(0)} d'énergie reçue)`);
  const tauxAnnul = annulees / Math.max(1, divisions + annulees);
  if (tauxAnnul < 0.02) OK(`naissances non étouffées : ${annulees} division(s) annulée(s) sur ${divisions + annulees} (${(100 * tauxAnnul).toFixed(1)} %)`);
  else DIAG(`${(100 * tauxAnnul).toFixed(1)} % des divisions sont annulées (la mère ne peut pas payer la fille) : les innovations sont freinées`);
}

// =====================================================================
console.log('\n=== I. FAMINE : SEUIL DE MORT ET TAILLE SUR LA BIOMASSE ===');
{
  const ctx = charger(); const C = ctx.CONFIG; const seuil = C.STRUCTURE_SEUIL_MORT;
  const env = new ctx.Environnement(GRAINES[0]);
  const cel = env.cellules.find(c => c.adn.taille > 0) || env.cellules[0];
  cel.energie = cel.seuilDivision; cel.calculerTailleActuelle();
  const taillePleine = cel.tailleActuelle;
  // Famine totale : on coupe tout apport et on laisse la cellule consumer sa structure
  cel.energie = 0; let tailles = [], n = 0, structureAvant = cel.structure;
  while (cel.integrite > 0 && n++ < 100000) {
    cel.energie = 0;                       // plus aucun apport : le métabolisme impayé est puisé dans la structure
    cel.energie -= Math.max(0.05, cel.adn.metabolisme);
    cel.updateIntegrite(); cel.calculerTailleActuelle(); tailles.push(cel.tailleActuelle);
  }
  const ratioRestant = cel.structure / cel.structureMax;
  if (cel.integrite <= 0) OK(`la famine totale tue la cellule en ${n} cycles`); else KO('la cellule ne meurt jamais de famine');
  if (ratioRestant >= seuil - 0.05) OK(`il reste ${(100 * ratioRestant).toFixed(0)} % de la structure à la mort (seuil ${(100 * seuil).toFixed(0)} %)`);
  else KO(`la structure restante (${(100 * ratioRestant).toFixed(0)} %) est sous le seuil de mort (${(100 * seuil).toFixed(0)} %)`);
  const biomasse = cel.calculerBiomasseMort();
  if (biomasse >= (seuil - 0.05) * cel.structureMax && biomasse > 0) OK(`le cadavre de famine a une biomasse de ${biomasse.toFixed(1)} (≥ seuil × structureMax)`);
  else KO(`cadavre de famine trop maigre : ${biomasse.toFixed(1)}`);
  const decroit = tailles.every((t, i) => i === 0 || t <= tailles[i - 1] + 1e-9);
  if (decroit) OK('la taille ne fait que diminuer pendant la famine, même à énergie nulle');
  else KO('la taille augmente pendant la famine');
  if (tailles.length > 2 && tailles[0] > tailles[tailles.length - 1] + 1e-6) OK(`la cellule maigrit de ${tailles[0].toFixed(2)} à ${tailles[tailles.length - 1].toFixed(2)} (pleine : ${taillePleine.toFixed(2)})`);
  else DIAG('la taille ne change pas pendant la famine (structure déjà au seuil ?)');
  // Seuil 0 : retour au comportement d'avant (on consume tout)
  const ctx0 = charger(); ctx0.CONFIG.STRUCTURE_SEUIL_MORT = 0;
  const env0 = new ctx0.Environnement(GRAINES[0]); const c0 = env0.cellules[0]; let k = 0;
  while (c0.integrite > 0 && k++ < 100000) { c0.energie = -Math.max(0.05, c0.adn.metabolisme); c0.updateIntegrite(); }
  if (c0.structure < 0.2 * c0.structureMax || c0.integrite <= 0) OK('seuil 0 : la cellule consume toute sa structure');
  else DIAG('seuil 0 : la cellule meurt avec beaucoup de structure restante');
  // Monde complet : les morts de famine laissent bien des cadavres
  const ctxM = charger(); const eM = new ctxM.Environnement(GRAINES[0]); let cadavresFamine = 0, morts = 0;
  for (let i = 0; i < Math.min(CYCLES, 2500); i++) eM.updateLogique();
  morts = eM.morts.famine;
  console.log(`    ${morts} mort(s) de famine en ${Math.min(CYCLES, 2500)} cycles, ${eM.cadavres.length} cadavre(s) et ${eM.sediments.length} sédiment(s) présents`);
}

// =====================================================================
console.log(`\n=== RÉSULTAT : ${echecs} invariant(s) violé(s), ${diagnostics} point(s) de diagnostic ===`);
if (echecs > 0 || (STRICT && diagnostics > 0)) process.exit(1);
