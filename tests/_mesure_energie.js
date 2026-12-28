// Mesure des flux d'énergie : enveloppe les méthodes du noyau sans changer leur comportement (utilisé par test_energie_invariants.js).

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

module.exports = { stockCellule, structureCellule, stockTotal, nouveauLedger, instrumenter };
