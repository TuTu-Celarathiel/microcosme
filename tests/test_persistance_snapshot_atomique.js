// ========================================
// TEST : LE CHARGEMENT D'UN SNAPSHOT EST ATOMIQUE
//
//   node test_snapshot_atomique.js [dossier_du_jeu]     (par défaut : dossier parent)
//
// Un fichier invalide doit être refusé AVANT que quoi que ce soit change : ni CONFIG, ni l'environnement
// (champs, générateur, listes, grilles, sources, ombrage), ni l'historique de l'enregistreur.
// Chaque cas corrompt un snapshot valide d'une façon différente, tente de le charger dans un monde en cours,
// puis compare l'état complet avant/après. Les derniers tests vérifient qu'un fichier valide se charge toujours
// fidèlement et que les réglages obsolètes ou calculés du fichier sont ignorés.
// ========================================
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..');

function charger() {
  const ctx = vm.createContext({ console, crypto: require('crypto').webcrypto, structuredClone });
  const M = Object.create(Math); M.random = () => { throw new Error('Math.random appelé dans le noyau !'); };
  ctx.Math = M;
  const files = require(path.join(dir, 'manifest.js')).fichiers('simulation', 'lancement', 'sauvegarde');
  vm.runInContext(files.map(f => fs.readFileSync(`${dir}/${f}.js`, 'utf8')).join('\n;\n') + '\n;this.Environnement=Environnement;this.Enregistreur=Enregistreur;this.CONFIG=CONFIG;', ctx);
  return ctx;
}
const ctx = charger();
const CONFIG = ctx.CONFIG;

let echecs = 0;
const OK = (m) => console.log('  ✓ ' + m);
const KO = (m) => { echecs++; console.log('  ✗ ' + m); };
const verifier = (condition, ok, ko) => condition ? OK(ok) : KO(ko || ok);

// ---------- Outils ----------
const regler = (env) => { env.chanceSediment = CONFIG.CHANCE_SEDIMENT; env.cascadeActive = true; env.modeSediment = 'auto'; env.modeLumiere = 'auto'; env.courant = 0.3; };
const jouer = (env, n, enr) => { for (let i = 0; i < n; i++) { env.updateLogique(); if (enr) enr.enregistrerFrame(env); } return env; };
const copie = (o) => JSON.parse(JSON.stringify(o));

// Un monde en cours, avec un historique à l'enregistreur : c'est lui qu'on ne doit pas abîmer
function monde() {
  const env = new ctx.Environnement(5), enr = new ctx.Enregistreur();
  env.modeLumiere = 'auto'; env.courant = 0.9; env.chanceSediment = ctx.CONFIG.CHANCE_SEDIMENT;   // pluie 100 % : le monde contient des sédiments
  jouer(env, 250, enr);
  return { env, enr };
}

// Tout ce que la restauration peut toucher : snapshot complet (CONFIG, champs, sources, ombrage, cellules, grilles,
// historique, état du générateur) + identité des objets (une liste remplacée par une copie identique est déjà un changement)
function etat({ env, enr }) {
  const s = copie(enr.creerSnapshot(env)); delete s.metadata.date;
  const refs = [env.rng, env.cellules, env.sediments, env.cadavres, env.gridCellules, env.gridSediments, env.gridCadavres,
                env.sources, env.ombreCumulee, env.morts, env.options, enr.donnees, ...env.cellules, ...env.sediments];
  return { json: JSON.stringify(s), refs };
}
const identique = (a, b) => a.json === b.json && a.refs.length === b.refs.length && a.refs.every((r, i) => r === b.refs[i]);

// Un snapshot valide, issu d'un AUTRE monde (autre graine, autres cycles, autres réglages) : charger celui-ci change tout
const source = new ctx.Environnement(99), enrSource = new ctx.Enregistreur();
regler(source); source.facteurGravite = 0.7; source.intensiteSources = 1.7;
jouer(source, 900, enrSource);
const COUT_INITIAL = CONFIG.COUT_BASE_VIVRE;
CONFIG.COUT_BASE_VIVRE = COUT_INITIAL * 1.5;               // réglage de la partie : sera dans le snapshot...
const BON = copie(enrSource.creerSnapshot(source));
CONFIG.COUT_BASE_VIVRE = COUT_INITIAL;                     // ...mais pas dans le monde en cours
const bon = () => copie(BON);

// Clés numériques de CONFIG : la première et la dernière, pour qu'une corruption tardive survienne
// après des réglages déjà valides (c'est ce qui laissait CONFIG à moitié changé)
const clesNombres = Object.keys(CONFIG).filter(k => { const d = Object.getOwnPropertyDescriptor(CONFIG, k); return !d.get && typeof d.value === 'number'; });
const premiere = clesNombres[0], derniere = clesNombres[clesNombres.length - 1];

// ========================================
console.log('\n=== A. SNAPSHOT v2 CORROMPU : REFUSÉ, MONDE INTACT ===');
const cas = [
  ['réglage de CONFIG de mauvais type (après des réglages valides)', s => { s.metadata.config[premiere] = CONFIG[premiere] + 1; s.metadata.config[derniere] = 'abc'; }],
  ['réglage de CONFIG imbriqué de mauvais type',          s => { s.metadata.config.SOURCES_HYDROTHERMALES.PUISSANCE = null; }],
  ['réglage de CONFIG imbriqué remplacé par un nombre',   s => { s.metadata.config.SOURCES_HYDROTHERMALES = 3; }],
  ['champ du monde de mauvais type (cycle)',              s => { s.monde.cycle = 'abc'; }],
  ['champ du monde de type objet remplacé par un nombre (morts)', s => { s.monde.morts = 7; }],
  ['monde absent',                                        s => { delete s.monde; }],
  ['réglages de CONFIG qui ne sont pas un objet',         s => { s.metadata.config = 'x'; }],
  ['état du générateur aléatoire manquant',               s => { delete s.metadata.etatRng; }],
  ['graine non numérique',                                s => { s.metadata.graine = 'x'; }],
  ['taille de monde différente',                          s => { s.monde.mondeLargeur += 100; }],
  ['nombre de sources absurde',                           s => { s.monde.nombreSources = 1e9; }],
  ['intensité des sources négative',                      s => { s.monde.intensiteSources = -2; }],
  ['sources mal formées',                                 s => { s.sources = [{ x: 'a' }]; }],
  ['ombrage de mauvaise taille',                          s => { s.ombre.pop(); }],
  ['ombrage contenant du texte',                          s => { s.ombre[3] = 'noir'; }],
  ['liste de cellules absente (fichier tronqué)',         s => { delete s.cellules; }],
  ['cellule sans ADN',                                    s => { delete s.cellules[2].adn; }],
  ['cellule avec une coordonnée non numérique',           s => { s.cellules[1].x = null; }],
  ['cellule avec une énergie manquante',                  s => { delete s.cellules[0].energie; }],
  ['sédiment avec une valeur manquante',                  s => { delete s.sediments[0].valeur; }],
  ['cible vers une cellule inexistante',                  s => { s.cellules[0].cible = { type: 'CELLULE', id: 99999 }; }],
  ['cible libre sans point',                              s => { s.cellules[0].cible = { type: 'LUMIERE' }; }],
  ['engloutissement vers une proie inexistante',          s => { s.cellules[0].engloutissement = { proie: 99999, restant: 3 }; }],
  ['horsMonde absent',                                    s => { delete s.horsMonde; }],
  ['grille : identifiant d\'objet inexistant',            s => { s.grilles.cadavres[3] = [99999]; }],
  ['grille : mauvais nombre de cases',                    s => { s.grilles.sediments.pop(); }],
  ['grille absente',                                      s => { delete s.grilles.cadavres; }],
  ['historique absent (dernière étape du chargement)', s => { delete s.historique; }],
  ['historique : statistiques mal formées',               s => { s.historique.donnees = [1, 2]; }],
];
for (const [nom, corrompre] of cas) {
  const m = monde(), avant = etat(m), s = bon();
  corrompre(s);
  let erreur = null;
  try { m.enr.restaurerSnapshot(s, m.env); } catch (e) { erreur = e; }
  if (!erreur) { KO(`${nom} : le fichier a été accepté`); continue; }
  const intact = identique(avant, etat(m));
  const clair = /^Snapshot invalide/.test(erreur.message);
  if (intact && clair) OK(`${nom}`);
  else KO(`${nom} : ${intact ? '' : 'MONDE MODIFIÉ ! '}${clair ? '' : '(message peu clair : ' + erreur.message.slice(0, 60) + ')'}`);
}
for (const [nom, contenu] of [['null', null], ['une liste', []], ['un nombre', 42], ['du texte', 'texte']]) {
  const m = monde(), avant = etat(m);
  let erreur = null;
  try { m.enr.restaurerSnapshot(contenu, m.env); } catch (e) { erreur = e; }
  verifier(erreur && identique(avant, etat(m)), `contenu qui n'est pas un objet (${nom}) : refusé, monde intact`, `contenu ${nom} : ${erreur ? 'monde modifié' : 'accepté'}`);
}

// ========================================
console.log('\n=== B. FICHIER CORROMPU OU DE VERSION DIFFÉRENTE : REFUSÉ, MONDE INTACT ===');
const minimal = (surcharge = {}) => Object.assign({
  metadata: { frame: 120, graine: BON.metadata.graine, etatRng: BON.metadata.etatRng, nombreSources: 4, intensiteSources: 1.5 },
  cellules: BON.cellules.slice(0, 6).map(({ x, y, adn, energie, age, vx, vy }) => ({ x, y, adn, energie, age, vx, vy })),
  sediments: copie(BON.sediments.slice(0, 10)),
  cadavres: copie(BON.cadavres.slice(0, 3))
}, surcharge);
const casMinimal = [
  ['cellules absentes', a => { delete a.cellules; }],
  ['liste de sédiments absente',                         a => { delete a.sediments; }],
  ['2e cellule sans ADN (la 1re était valide)',          a => { delete a.cellules[1].adn; }],
  ['dernière cellule sans position',                     a => { delete a.cellules[5].x; }],
  ['cadavre sans biomasse',                              a => { a.cadavres[0] = { x: 1, y: 1 }; }],
  ['sédiment sans valeur (après cellules et cadavres)',  a => { delete a.sediments[9].valeur; }],
  ['graine non numérique',                               a => { a.metadata.graine = 'x'; }],
  ['nombre de sources absurde',                          a => { a.metadata.nombreSources = 1e9; }],
  ['frame non numérique',                                a => { a.metadata.frame = 'x'; }],
];
for (const [nom, corrompre] of casMinimal) {
  const m = monde(), avant = etat(m), a = minimal();
  corrompre(a);
  let erreur = null;
  try { m.enr.restaurerSnapshot(a, m.env); } catch (e) { erreur = e; }
  if (!erreur) { KO(`${nom} : le fichier a été accepté`); continue; }
  verifier(identique(avant, etat(m)), nom, `${nom} : MONDE MODIFIÉ`);
}

// ========================================
console.log('\n=== C. APRÈS UN REFUS, LA SIMULATION CONTINUE COMME SI RIEN NE S\'ÉTAIT PASSÉ ===');
{
  const a = monde(), b = monde();                              // deux jumeaux ; seul « a » subit un chargement raté
  const s = bon(); delete s.historique;
  try { a.enr.restaurerSnapshot(s, a.env); } catch (e) { /* attendu */ }
  jouer(a.env, 400, a.enr); jouer(b.env, 400, b.enr);
  const f = (m) => { const x = copie(m.enr.creerSnapshot(m.env)); delete x.metadata.date; for (const h of x.historique.donnees) delete h.timestamp; return JSON.stringify(x); };
  verifier(f(a) === f(b), 'après un refus puis 400 cycles : monde identique à son jumeau resté intact');
}
{
  const a = monde(), b = monde();                              // un chargement raté ne gêne pas le chargement valide suivant
  const s = bon(); s.cellules[0].adn = 5;
  try { a.enr.restaurerSnapshot(s, a.env); } catch (e) { /* attendu */ }
  a.enr.restaurerSnapshot(bon(), a.env); b.enr.restaurerSnapshot(bon(), b.env);
  const f = (m) => { const x = copie(m.enr.creerSnapshot(m.env)); delete x.metadata.date; return JSON.stringify(x); };
  verifier(f(a) === f(b), 'chargement valide après un refus : même résultat que sans refus préalable');
}

// ========================================
console.log('\n=== D. UN FICHIER VALIDE SE CHARGE TOUJOURS FIDÈLEMENT ===');
{
  const m = monde(); m.enr.restaurerSnapshot(bon(), m.env);
  const cree = copie(m.enr.creerSnapshot(m.env)); delete cree.metadata.date;
  const voulu = bon(); delete voulu.metadata.date;
  verifier(JSON.stringify(cree) === JSON.stringify(voulu), 'snapshot rechargé puis re-sauvegardé : identique à l\'original (réglages, monde, cellules, grilles, historique)');
  verifier(m.env.graine === 99 && m.env.rng.lireEtat() === BON.metadata.etatRng && m.env.intensiteSources === 1.7, 'graine, état du générateur et intensité des sources restaurés');
  verifier(m.env.cellules.every(c => c.rng === m.env.rng), 'toutes les cellules utilisent le générateur de l\'environnement');
  verifier((() => { const p = new Set(m.env.gridCellules.objets()); return m.env.cellules.every(c => p.has(c)); })() && m.env.sediments.every(n => m.env.gridSediments.objectToIndex.has(n)),
           'grilles cohérentes avec les listes');
  verifier(CONFIG.COUT_BASE_VIVRE === BON.metadata.config.COUT_BASE_VIVRE && CONFIG.COUT_BASE_VIVRE !== COUT_INITIAL, 'CONFIG de la partie reprise depuis le fichier');
  CONFIG.COUT_BASE_VIVRE = COUT_INITIAL;                       // remise en l'état pour la suite des tests
}
{
  // Le monde rechargé continue exactement comme l'original
  const original = new ctx.Environnement(7), enr = new ctx.Enregistreur(); regler(original); jouer(original, 700, enr);
  const s = copie(enr.creerSnapshot(original));
  const rejoue = new ctx.Environnement(1), enr2 = new ctx.Enregistreur(); enr2.restaurerSnapshot(s, rejoue);
  jouer(original, 400); jouer(rejoue, 400);
  const emp = (e) => JSON.stringify([e.cellules.map(c => [c.x, c.y, c.energie]), e.sediments.map(n => [n.x, n.y, n.valeur]), e.cadavres.length, e.rng.lireEtat()]);
  verifier(emp(original) === emp(rejoue), 'monde rechargé : mêmes 400 cycles suivants que l\'original (déterminisme conservé)');
}

// ========================================
console.log('\n=== E. RÉGLAGES OBSOLÈTES, CALCULÉS OU PIÉGÉS DANS LE FICHIER ===');
{
  const m = monde(), s = bon();
  s.metadata.config.REGLAGE_SUPPRIME_DEPUIS = 5;                       // clé que le jeu ne connaît plus
  s.metadata.config.SEUIL_KIN_EFFECTIF = 123456;                       // valeur calculée (getter) : ne doit jamais être écrite
  let erreur = null; try { m.enr.restaurerSnapshot(s, m.env); } catch (e) { erreur = e; }
  verifier(!erreur, 'réglage inconnu dans le fichier : ignoré, le chargement réussit', erreur && erreur.message);
  verifier(!('REGLAGE_SUPPRIME_DEPUIS' in CONFIG), 'le réglage inconnu n\'a pas été ajouté à CONFIG');
  verifier(!!Object.getOwnPropertyDescriptor(CONFIG, 'SEUIL_KIN_EFFECTIF').get, 'le getter de CONFIG n\'a pas été écrasé');
}
{
  const m = monde(), protoAvant = Object.getPrototypeOf(m.env);
  const s = JSON.parse(JSON.stringify(bon()).replace('"monde":{', '"monde":{"__proto__":{"updateLogique":1},"updateLogique":5,'));
  try { m.enr.restaurerSnapshot(s, m.env); } catch (e) { /* un refus serait acceptable aussi */ }
  verifier(Object.getPrototypeOf(m.env) === protoAvant && typeof m.env.updateLogique === 'function', 'clés __proto__ / méthode dans le monde : sans effet sur l\'environnement');
}

console.log(`\n=== RÉSULTAT : ${echecs} échec(s) ===`);
process.exit(echecs ? 1 : 0);
