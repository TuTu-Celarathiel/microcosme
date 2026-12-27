// ========================================
// TEST DES SCÉNARIOS DE LANCEMENT (logique pure de Lancement.js, sous Node)
//
//   node test_lancement.js [dossier_du_jeu] [--cycles=1500] [--graine=1]
//
// Vérifie : validation, remise à zéro de CONFIG entre deux lancements, organes interdits qui n'apparaissent
// jamais, départ exclusif au fond, reproductibilité, et que chaque scénario prédéfini est viable.
// ========================================
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const args = process.argv.slice(2);
const dir = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..');
const opt = (n, d) => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.split('=')[1] : d; };
const CYCLES = +opt('cycles', 1500), GRAINE = +opt('graine', 1);

function charger() {
  const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, structuredClone });
  const M = Object.create(Math); M.random = () => { throw new Error('Math.random appelé dans le noyau !'); }; ctx.Math = M;
  const files = require(path.join(dir, 'manifest.js')).fichiers('simulation', 'lancement', 'sauvegarde');
  vm.runInContext(files.map(f => fs.readFileSync(`${dir}/${f}.js`, 'utf8')).join('\n;\n') +
    '\n;this.Environnement=Environnement;this.CONFIG=CONFIG;this.LANCEMENT=LANCEMENT;', ctx);
  return ctx;
}
const ctxDepart = charger;
let echecs = 0;
const OK = (m) => console.log('  ✓ ' + m);
const KO = (m) => { echecs++; console.log('  ✗ ' + m); };
const verif = (cond, ok, ko) => cond ? OK(ok) : KO(ko);
const instantane = (C) => JSON.stringify([C.CAPACITES_DEPART, C.MUTATIONS_UNLOCK, C.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE, C.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_EXCLUSIF]);
const ORG = { photosynthetise: 'peutPhotosynthetiser', chimiosynthese: 'peutChimiosynthetiser', absorption: 'peutAbsorber', movement: 'peutBouger',
              visionPorteeMax: 'peutVoir', olfaction: 'peutSentir', vacuoles: 'peutVacuoles', armure: 'aArmure', phagocytose: 'peutPhagocyter' };

console.log('\n=== VALIDATION ===');
{
  const ctx = charger(); const L = ctx.LANCEMENT; const base = () => L.scenarioParDefaut();
  const invalide = (modif, nom) => { const s = base(); modif(s); verif(L.valider(s).length > 0, `refusé : ${nom}`, `devrait être refusé : ${nom}`); };
  verif(L.valider(base()).length === 0, 'le scénario par défaut est valide', 'le scénario par défaut est refusé');
  invalide(s => { s.graine = -1; }, 'graine négative');
  invalide(s => { s.graine = 1.5; }, 'graine non entière');
  invalide(s => { s.graine = 4294967296; }, 'graine trop grande');
  invalide(s => { s.graine = NaN; }, 'graine NaN');
  invalide(s => { s.sources.nombre = 99; }, 'trop de sources');
  invalide(s => { s.sources.nombre = -1; }, 'nombre de sources négatif');
  invalide(s => { s.depart = 'dragon'; }, 'type de départ inconnu');
  invalide(s => { s.interdits = ['magie']; }, 'organe inconnu');
  invalide(s => { s.depart = 'chimio'; s.chimioParSource = 5; s.sources.nombre = 0; }, 'départ au fond sans source');
  invalide(s => { s.depart = 'chimio'; s.chimioParSource = 0; }, 'départ au fond sans cellule par source');
  const s = base(); s.graine = 0; verif(L.valider(s).length === 0, 'la graine 0 est valide', 'la graine 0 est refusée');
  const s2 = base(); s2.graine = 4294967295; verif(L.valider(s2).length === 0, 'la graine maximale est valide', 'la graine maximale est refusée');
}

console.log('\n=== APPLICATION À CONFIG ===');
{
  const ctx = charger(); const L = ctx.LANCEMENT, C = ctx.CONFIG; const origine = instantane(C);
  const ab = L.SCENARIOS.find(s => s.id === 'abysse'), fi = L.SCENARIOS.find(s => s.id === 'filtreurs'), sp = L.SCENARIOS.find(s => s.id === 'sans_predateurs');
  L.appliquer(ab);
  verif(C.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_EXCLUSIF && C.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE === 10, 'abysse : départ exclusif au fond, 10 cellules par source', 'abysse mal appliqué');
  L.appliquer(fi);
  verif(!C.CAPACITES_DEPART.peutPhotosynthetiser && C.CAPACITES_DEPART.peutAbsorber && C.MUTATIONS_UNLOCK.photosynthetise === 0 && C.MUTATIONS_UNLOCK.chimiosynthese === 0 && !C.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_EXCLUSIF,
        'filtreurs : départ filtreur, photosynthèse et chimiosynthèse interdites, plus de départ au fond (traces de l\'abysse effacées)', 'filtreurs mal appliqué');
  const r = L.appliquer(sp);
  verif(C.MUTATIONS_UNLOCK.phagocytose === 0 && C.MUTATIONS_UNLOCK.photosynthetise === L.DEFAUTS.mutations.photosynthetise && C.CAPACITES_DEPART.peutPhotosynthetiser,
        'sans prédateurs : prédation interdite, tout le reste revenu à l\'origine (traces des filtreurs effacées)', 'les réglages d\'un scénario précédent restent appliqués');
  verif(r.nombreSources === 3 && r.intensiteSources === 1 && r.lumierePct === 100 && r.graine === null, 'les réglages du monde sont retournés (sources, intensité en fraction, lumière, graine)', 'réglages du monde incorrects');
  L.restaurer();
  verif(instantane(C) === origine, 'restaurer() remet CONFIG exactement à l\'état d\'origine', 'restaurer() ne remet pas tout à l\'origine');
  L.appliquer(ab); L.appliquer(fi); L.appliquer(sp); L.appliquer(L.SCENARIOS[0]);
  verif(instantane(C) === origine, 'enchaîner plusieurs scénarios puis revenir à « surface » redonne l\'état d\'origine', 'des traces subsistent après plusieurs scénarios');
  assert.throws(() => L.appliquer(Object.assign(L.copie(ab), { graine: -3 })), /graine/);
  OK('appliquer() lève une erreur claire pour un scénario invalide');
}

console.log('\n=== MUTAGENÈSE INDUITE PAR LE STRESS (réponse SOS) ===');
{
  const ctx = charger(); const C = ctx.CONFIG, M = C.MUTATION_CONTEXTUELLE;
  verif(C.CHANCE_TWEAK_PAR_GENE >= 0.20 && C.CHANCE_TWEAK_PAR_GENE <= 0.30, `CHANCE_TWEAK_PAR_GENE dans la plage réaliste (${C.CHANCE_TWEAK_PAR_GENE})`, `CHANCE_TWEAK_PAR_GENE hors de 0,20–0,30 : ${C.CHANCE_TWEAK_PAR_GENE}`);
  verif(M.INFLUENCE_FREQUENCE_STRESS >= 3 && M.INFLUENCE_FREQUENCE_STRESS <= 5, `INFLUENCE_FREQUENCE_STRESS dans 3–5 (${M.INFLUENCE_FREQUENCE_STRESS})`, 'INFLUENCE_FREQUENCE_STRESS hors de 3–5');
  verif(C.CHANCE_TWEAK_PAR_GENE * (1 + M.INFLUENCE_FREQUENCE_STRESS) < 0.95, `pas de saturation au stress maximal (${(C.CHANCE_TWEAK_PAR_GENE * (1 + M.INFLUENCE_FREQUENCE_STRESS)).toFixed(2)} < 0,95)`, 'la chance de mutation sature au stress maximal');
  verif(M.MODE === undefined && ctx.LANCEMENT.MODES_MUTATION === undefined, 'modes « neutre » et « orienté » supprimés', 'un mode de mutation subsiste');

  const env = new ctx.Environnement(5); const mere = env.cellules[0];
  const facteur = (m) => { mere.stressLisse.energie = m; return mere.facteurFrequenceMutation(); };
  const proche = (a, b) => Math.abs(a - b) < 1e-9;
  verif(proche(facteur(0), 1) && proche(facteur(0.2), 1), 'sous le seuil (stress ≤ 0,2) : facteur = 1', 'le facteur dépasse 1 sous le seuil');
  verif(proche(facteur(0.35), 1 + M.INFLUENCE_FREQUENCE_STRESS * 0.25), 'stress 0,35 : s = 0,5 → facteur = 1 + I × 0,25 (réponse quadratique)', `facteur(0,35) = ${facteur(0.35)}`);
  verif(proche(facteur(1), 1 + M.INFLUENCE_FREQUENCE_STRESS), 'stress 1 : facteur = 1 + I', `facteur(1) = ${facteur(1)}`);

  // Famine : seul stress. Énergie pleine → 0 ; énergie nulle → 1.
  mere.energie = mere.seuilDivision; verif(mere.calculerStressInstantane() === 0, 'énergie pleine : famine = 0', 'famine non nulle à énergie pleine');
  mere.energie = 0; verif(mere.calculerStressInstantane() === 1, 'énergie nulle : famine = 1', 'famine ≠ 1 à énergie nulle');
  mere.energie = mere.seuilDivision * C.STRESS_FAMINE_SEUIL * 0.5; verif(proche(mere.calculerStressInstantane(), 0.5), 'mi-chemin sous le seuil de famine : famine = 0,5', 'famine non linéaire');
  mere.stressLisse.energie = 0; mere.energie = 0; mere.framesSinceLastStress = C.STRESS_UPDATE_INTERVAL_FRAMES;
  mere.updateStressLisse();
  verif(mere.stressLisse.energie > 0, 'la famine lissée monte quand l\'énergie est nulle', 'la famine lissée ne monte pas');
  verif(Object.keys(mere.stressLisse).sort().join() === 'energie', 'aucun autre stress dans stressLisse (plus de champ « moyen » redondant)', 'un autre stress subsiste');

  // Effet réel : 600 divisions de mères identiques, on compte les gènes modifiés par fille (hors marqueur) et la direction.
  const ADN_CLES = (a) => { const o = {}; for (const k of Object.keys(a)) if (k !== 'marqueur' && k !== 'metabolisme') o[k] = a[k]; return o; };
  const nbDiff = (x, y) => Object.keys(Object.assign({}, x, y)).filter(k => x[k] !== y[k]).length;
  const compter = (stressMoyen) => {
    const c2 = charger(); const e2 = new c2.Environnement(5); const m2 = e2.cellules[0]; let diff = 0, plus = 0, moins = 0, n = 0;
    for (let i = 0; i < 600; i++) {
      m2.energie = m2.seuilDivision * 1.6; m2.structure = m2.structureMax; m2.integrite = 1; m2.ageDerniereDivision = -999;
      m2.stressLisse.energie = stressMoyen;
      const avant = ADN_CLES(m2.adn), pv = m2.adn.photosynthetise;
      const b = m2.seDupliquer(e2); if (!b) continue; n++;
      diff += nbDiff(ADN_CLES(b.adn), avant);
      if (b.adn.photosynthetise > pv) plus++; else if (b.adn.photosynthetise < pv) moins++;
    }
    return { diff: diff / n, plus, moins, n };
  };
  const calme = compter(0), stresse = compter(1);
  verif(stresse.diff > calme.diff * 1.5, `le stress accélère les mutations (${calme.diff.toFixed(2)} → ${stresse.diff.toFixed(2)} gènes modifiés par fille)`, `le stress n'accélère pas les mutations (${calme.diff.toFixed(2)} → ${stresse.diff.toFixed(2)})`);
  const equilibre = (r) => Math.abs(r.plus - r.moins) / Math.max(1, r.plus + r.moins);
  verif(equilibre(stresse) < 0.5, `sous stress, les mutations montent et descendent à parts comparables (${stresse.plus} hausses / ${stresse.moins} baisses : aucune direction)`, `un biais de direction subsiste (${stresse.plus}/${stresse.moins})`);
}

console.log('\n=== CELLULE DE DÉPART : chaque type démarre bien avec ses organes ===');
{
  // Ce test aurait détecté le défaut où « filtreur » démarrait sans l'organe d'absorption (valeur 0, organe désactivé).
  const attendu = {
    algue:      c => c.adn.peutPhotosynthetiser && !c.adn.peutAbsorber && c.adn.photosynthetise > 0,
    filtreur:   c => c.adn.peutAbsorber && c.adn.absorption > 0 && !c.adn.peutPhotosynthetiser,
    mixotrophe: c => c.adn.peutAbsorber && c.adn.absorption > 0 && c.adn.peutPhotosynthetiser && c.adn.photosynthetise > 0,
    chimio:     c => c.adn.peutChimiosynthetiser && c.adn.chimiosynthese > 0 && !c.adn.peutPhotosynthetiser && !c.adn.peutAbsorber,
  };
  for (const depart of Object.keys(ctxDepart().LANCEMENT.DEPARTS)) {
    const ctx = ctxDepart(); const L = ctx.LANCEMENT; const sc = L.scenarioParDefaut(); sc.depart = depart; sc.graine = 3;
    if (depart === 'chimio') sc.chimioParSource = 5;
    const r = L.appliquer(sc); const env = new ctx.Environnement(r.graine); env.nombreSources = r.nombreSources; env.reinitialiser(r.graine);
    const bons = env.cellules.filter(attendu[depart]).length;
    verif(env.cellules.length > 0 && bons === env.cellules.length,
          `départ « ${depart} » : les ${env.cellules.length} cellules ont bien les organes attendus`,
          `départ « ${depart} » : seulement ${bons}/${env.cellules.length} cellules ont les organes attendus`);
  }
  // Les autres capacités de départ (vacuoles, armure, mobilité, vision) reçoivent elles aussi leur valeur par défaut
  const ctx = ctxDepart(); Object.assign(ctx.CONFIG.CAPACITES_DEPART, { peutVacuoles: true, aArmure: true, peutBouger: true, peutVoir: true });
  const env = new ctx.Environnement(2); const c = env.cellules[0];
  verif(c.adn.peutVacuoles && c.adn.vacuoles > 0 && c.adn.aArmure && c.adn.armure > 0 && c.adn.peutBouger && c.adn.vitesseMax > 0 && c.adn.peutVoir && c.adn.visionPorteeMax > 0,
        'vacuoles, armure, mobilité et vision de départ : organes actifs avec leur valeur par défaut', 'une capacité de départ est désactivée à la naissance');
  // Le monde par défaut n'est pas modifié par ce correctif (même suite aléatoire qu'avant)
  const e1 = new (ctxDepart().Environnement)(42), e2 = new (ctxDepart().Environnement)(42);
  verif(JSON.stringify(e1.cellules.map(c => [c.x, c.y])) === JSON.stringify(e2.cellules.map(c => [c.x, c.y])) && e1.cellules.every(c => !c.adn.peutAbsorber), 'monde par défaut : 50 algues, reproductible', 'monde par défaut modifié');
}

console.log(`\n=== SCÉNARIOS PRÉDÉFINIS (graine ${GRAINE}, ${CYCLES} cycles) ===`);
for (const id of ['surface', 'abysse', 'filtreurs', 'sans_predateurs']) {
  const ctx = charger(); const L = ctx.LANCEMENT;
  const sc = L.copie(L.SCENARIOS.find(s => s.id === id)); sc.graine = GRAINE;
  const r = L.appliquer(sc);
  const env = new ctx.Environnement(r.graine);
  env.nombreSources = r.nombreSources; env.intensiteSources = r.intensiteSources;
  env.lumierePic = (r.lumierePct / 100) * ctx.CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE; env.reinitialiser(r.graine);
  const depart = env.cellules.length;
  const presentsAuDepart = {}; for (const c of env.cellules) for (const k in ORG) if (c.adn[ORG[k]]) presentsAuDepart[k] = 1;
  let violations = [], pic = 0, extinction = null, anomalies = 0;
  for (let i = 1; i <= CYCLES; i++) {
    env.updateLogique(); pic = Math.max(pic, env.cellules.length);
    for (const k of sc.interdits) if (!presentsAuDepart[k] && env.cellules.some(c => c.adn[ORG[k]])) violations.push(`${k} au cycle ${i}`);
    if (i % 50 === 0) for (const c of env.cellules) if (![c.x, c.y, c.energie, c.structure].every(Number.isFinite) || c.energie < 0) { anomalies++; break; }
    if (!env.cellules.length) { extinction = i; break; }
  }
  const ndep = { algue: 'algues', filtreur: 'filtreurs', mixotrophe: 'mixotrophes', chimio: 'chimiosynthétiques' }[sc.depart];
  verif(depart > 0, `${id} : départ avec ${depart} cellules (${ndep})`, `${id} : aucune cellule au départ`);
  if (sc.depart === 'chimio') verif(env.cellules.length > 0 && depart === sc.chimioParSource * sc.sources.nombre,
        `${id} : départ exclusivement au fond (${depart} = ${sc.chimioParSource} × ${sc.sources.nombre} sources)`, `${id} : population de départ inattendue (${depart})`);
  verif(extinction === null, `${id} : le monde survit ${CYCLES} cycles (pic ${pic} cellules)`, `${id} : EXTINCTION au cycle ${extinction}`);
  verif(violations.length === 0, `${id} : aucun organe interdit n'apparaît${sc.interdits.length ? ' (' + sc.interdits.join(', ') + ')' : ''}`, `${id} : organe interdit apparu : ${violations.slice(0, 3).join(', ')}`);
  verif(anomalies === 0, `${id} : aucune valeur invalide`, `${id} : valeurs invalides (NaN ou énergie négative)`);
}

console.log('\n=== REPRODUCTIBILITÉ DU LANCEMENT ===');
{
  const lancer = (g) => {
    const ctx = charger(); const L = ctx.LANCEMENT; const sc = L.copie(L.SCENARIOS.find(s => s.id === 'abysse')); sc.graine = g;
    const r = L.appliquer(sc); const env = new ctx.Environnement(r.graine);
    env.nombreSources = r.nombreSources; env.intensiteSources = r.intensiteSources; env.reinitialiser(r.graine);
    for (let i = 0; i < 300; i++) env.updateLogique();
    return JSON.stringify([env.cellules.length, env.cellules.slice(0, 20).map(c => [+c.x.toFixed(5), +c.energie.toFixed(5)]), env.sources.map(s => +s.x.toFixed(5))]);
  };
  const a = lancer(7), b = lancer(7), c = lancer(8);
  verif(a === b && a !== c, 'même scénario + même graine = même monde ; une autre graine donne un autre monde', 'le lancement n\'est pas reproductible');
}

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
if (echecs > 0) process.exit(1);
