// Test de pages : charge la VRAIE page dans un navigateur simulé (jsdom) et vérifie qu'elle démarre sans erreur JavaScript.
// Attrape ce que les tests du noyau ne voient pas : ordre de chargement des fichiers (manifest.js), balises <script> oubliées
// ou en double, symbole manquant après un découpage de fichier.
//   npm install        (une fois : installe jsdom)
//   npm run test:pages
// ── index.html : parcours utilisateur (lancer un monde, zoom, cellule, curseurs, pause, nouveau monde, snapshot)
const { JSDOM, VirtualConsole } = require('jsdom');
const erreurs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { const m = String(e.message); if (!/fonts\.googleapis|uplot|unpkg|Could not load/i.test(m)) erreurs.push('jsdomError: ' + m.split('\n')[0]); });
const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'canvas' ? {} : (...a) => (/^create/.test(String(k)) ? { addColorStop(){} } : String(k) === 'measureText' ? { width: 10 } : undefined)), set: (t, k, v) => (t[k] = v, true) });
const attendre = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const dom = await JSDOM.fromFile(require('path').join(__dirname, '..', 'index.html'), { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.HTMLCanvasElement.prototype.getContext = () => ctx2d; w.alert = (m) => erreurs.push('alert: ' + m); w.URL.createObjectURL = () => 'blob:x'; } });
  const w = dom.window, d = w.document;
  w.addEventListener('error', e => erreurs.push('window.error: ' + e.message));
  await new Promise(r => w.addEventListener('load', r)); await attendre(500);
  const etapes = [];
  const note = (nom, ok, det = '') => etapes.push(`${ok ? '✓' : '✗'} ${nom}${det ? ' — ' + det : ''}`);

  // 1. symboles répartis sur les nouveaux fichiers
  const attendus = ['InterfaceSimulation.prototype.step', 'InterfaceSimulation.prototype.ecouterCamera', 'InterfaceSimulation.prototype.ecouterSliders',
    'InterfaceSimulation.prototype.afficherInfos', 'InterfaceEnregistreur.prototype.mettreAJourInterfaceTexte', 'InterfaceEnregistreur.prototype.installerBulles',
    'Environnement.prototype.mettreAJourSources', 'Environnement.prototype.getLuminosite', 'Environnement.prototype.vitesseCourant', 'Environnement.prototype.recyclerCellulesMortes',
    'couleurLumiere', 'LANCEMENT', 'INFOS_TYPES', 'CAMERA_ZOOM_MAX'];
  const manque = attendus.filter(n => w.eval(`typeof (${n})`) === 'undefined');
  note('tous les symboles des nouveaux fichiers sont définis', !manque.length, manque.join(','));

  // 2. écran de lancement ouvert, simulation en pause derrière
  const ui = w.ui;
  note('écran « Nouveau monde » affiché au démarrage', d.getElementById('ecranLancement').hidden === false);
  await attendre(300); note('simulation en pause derrière', w.eval('ui.env.cycle') === 0);

  // 3. lancer un monde -> la simulation tourne
  d.getElementById('btnLancer').click(); await attendre(2000);
  const c = w.eval('ui.env.cycle');
  note('lancement d\'un monde puis simulation en marche', c > 60, `${c} cycles en 2 s`);

  // 4. caméra : molette (zoom) puis glisser
  const cv = d.getElementById('ecosysteme');
  cv.dispatchEvent(new w.WheelEvent('wheel', { deltaY: -300, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
  const z = w.eval('ui.camera.zoom'); note('zoom à la molette', z > 1, `zoom = ${z.toFixed(2)}`);
  cv.dispatchEvent(new w.MouseEvent('mousedown', { clientX: 300, clientY: 300, button: 0, bubbles: true }));
  w.dispatchEvent(new w.MouseEvent('mousemove', { clientX: 340, clientY: 320, bubbles: true }));
  w.dispatchEvent(new w.MouseEvent('mouseup', { clientX: 340, clientY: 320, bubbles: true }));
  note('glisser la caméra sans erreur', true);

  // 5. sélection d'une cellule : panneau d'infos
  const cible = w.eval('ui.env.cellules.find(c => c.vivante)');
  w.eval('ui.camera.zoom = 1; ui.camera.x = 0; ui.camera.y = 0;');
  const p = w.eval('(() => { const c = ui.env.cellules.find(c => c.vivante); const r = ui.canvas.getBoundingClientRect(); return { x: c.x, y: c.y, id: c }; })()');
  w.eval('ui.celluleSuivie = ui.env.cellules.find(c => c.vivante); ui.afficherInfos(ui.celluleSuivie);');
  await attendre(400);
  const html = d.getElementById('info-details').innerHTML;
  note('panneau d\'infos de la cellule rempli', html.length > 200, `${html.length} caractères`);

  // 6. curseurs : vitesse, lumière, courant
  for (const [id, val] of [['sliderVitesse', '3'], ['sliderLumiere', '120'], ['sliderCourant', '60']]) {
    const el = d.getElementById(id);
    if (!el) { note(`curseur ${id}`, false, 'introuvable'); continue; }
    el.value = val; el.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  await attendre(1200); note('curseurs modifiés, simulation toujours en marche', w.eval('ui.env.cycle') > c, `${w.eval('ui.env.cycle')} cycles`);

  // 7. statistiques : le panneau texte est rempli
  const stats = d.getElementById('statsDonnees') || d.querySelector('[id*=stat i]');
  note('panneau de statistiques présent', !!stats);

  // 8. pause / reprise puis « Nouveau monde » depuis la page
  d.getElementById('btnPausePlay').click(); const c2 = w.eval('ui.env.cycle'); await attendre(400);
  note('pause', w.eval('ui.env.cycle') === c2);
  d.getElementById('btnPausePlay').click();
  const avantNM = w.eval('ui.env.cycle');
  d.getElementById('btnNouveauMonde').click(); d.getElementById('btnLancer').click(); await attendre(800);
  note('nouveau monde : le compteur repart de zéro', w.eval('ui.env.cycle') < avantNM, `${avantNM} → ${w.eval('ui.env.cycle')}`);

  // 9. snapshot : sauvegarde puis rechargement
  const contenu = w.eval('JSON.stringify(ui.enregistreur.creerSnapshot(ui.env))');
  let ok = true; try { w.eval(`ui.chargerSnapshot(JSON.parse(${JSON.stringify(contenu)}))`); } catch (e) { ok = false; erreurs.push('snapshot: ' + e.message); }
  const cyc=w.eval('ui.env.cycle'); note('snapshot : sauvegarde + rechargement', ok && cyc > 0, `${(contenu.length / 1e3).toFixed(0)} Ko`);

  // 10. panneau gauche : sections nommées, repliées sauf la première, et tous les curseurs d'origine toujours présents
  const sections = Array.from(d.querySelectorAll('aside.col-left details.section'));
  note('panneau gauche : 7 sections, seule « Simulation » ouverte par défaut', sections.length === 7 && sections.every((x, i) => x.open === (i === 0)),
       sections.map(x => x.querySelector('.section-titre').textContent).join(' · '));
  const ids = ['sliderVitesse', 'btnPausePlay', 'sliderLumiere', 'btnLumiereManuel', 'btnLumiereAuto', 'sliderSediment', 'btnSedimentManuel', 'btnSedimentAuto',
               'checkCascade', 'sliderCourant', 'sliderGravite', 'sliderSources', 'sliderSourcesIntensite'];
  const absents = ids.filter(i => !d.querySelector('aside.col-left #' + i));
  note('tous les réglages sont toujours dans le panneau gauche', !absents.length, absents.join(','));

  // 11. tortue : vitesse réellement obtenue (mesure simulée de façon synchrone, pour ne pas croiser la vraie boucle)
  const tortue = JSON.parse(w.eval(`(() => {
    const el = document.getElementById('indicateurRalenti'), val = document.getElementById('valeurVitesseReelle');
    const r = {}; ui._mesure = null; ui.vitesseSimulation = 10; ui._ralentiAffiche = false; ui.afficherRalentissement(null);
    const fenetre = (pas) => ui._mesurerVitesse(pas, 500);          // 500 ms : demandé = 10 x 30 = 300 pas
    fenetre(100); r.apres1 = el.hidden;                              // une seule fenêtre lente : pas encore de tortue (anti-clignotement)
    fenetre(100); r.visible = !el.hidden; r.texte = val.textContent; r.info = el.title;
    fenetre(270); r.tient = !el.hidden;                              // 9 x : entre 85 % et 95 % -> état inchangé
    fenetre(300); r.apresUneBonne = !el.hidden; fenetre(300); r.masquee = el.hidden;
    fenetre(100); fenetre(100); r.reapparait = !el.hidden;
    ui._mesurerVitesse(null); r.pause = el.hidden;                   // en pause : masquée
    ui.vitesseSimulation = 1; ui._mesure = null;
    return JSON.stringify(r);
  })()`));
  note('tortue : pas de clignotement, vitesse obtenue entre parenthèses, masquée une fois la vitesse tenue ou en pause',
       tortue.apres1 && tortue.visible && tortue.texte === '3,3' && /demandée 10x/.test(tortue.info) && tortue.tient && tortue.apresUneBonne && tortue.masquee && tortue.reapparait && tortue.pause,
       JSON.stringify(tortue));

  // 12. écran de lancement : charger un snapshot sans lancer de monde
  w.alert = () => {};   // le refus d'un fichier invalide affiche une alerte : attendue ici
  const lectureFichier = async (texte) => {
    const input = d.getElementById('inputFichier');
    Object.defineProperty(input, 'files', { value: [new w.File([texte], 'monde.json')], configurable: true });
    input.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre(300);
  };
  w.eval('lancement.ouvrir(false)');
  note('écran de lancement : bouton « Charger un snapshot » présent', !!d.getElementById('btnChargerLancement'));
  d.getElementById('btnChargerLancement').click(); await lectureFichier('{ pas du json');
  note('fichier invalide : l\'écran de lancement reste ouvert', d.getElementById('ecranLancement').hidden === false);
  d.getElementById('btnChargerLancement').click(); await lectureFichier('{"metadata":{},"cellules":[]}');
  note('snapshot refusé par la validation : l\'écran de lancement reste ouvert', d.getElementById('ecranLancement').hidden === false);
  const cycleSnap = w.eval('ui.env.cycle');
  d.getElementById('btnChargerLancement').click(); await lectureFichier(contenu);
  note('snapshot valide : l\'écran se ferme et le monde est chargé, en pause', d.getElementById('ecranLancement').hidden === true && w.eval('ui.enPause') === true && w.eval('ui.env.cycle') === cycleSnap,
       `cycle ${w.eval('ui.env.cycle')}`);
  d.getElementById('btnChargerLancement').click(); w.eval('lancement.annuler()');   // on referme proprement
  d.getElementById('btnCharger').click();   // le bouton du haut ne ferme rien et ne plante pas

  // 13. un glisser terminé hors du canvas (aucun clic ne suit) ne doit pas avaler le clic suivant
  w.eval('ui._aGlisse = true;');
  cv.dispatchEvent(new w.MouseEvent('mousedown', { clientX: 10, clientY: 10, button: 0, bubbles: true }));
  w.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
  note('clic pris en compte après un glisser terminé hors du canvas', w.eval('ui._aGlisse') === false);

  // 14. « Nouveau monde » : bandeau et statistiques à jour tout de suite, même en pause
  w.eval('window.definirPause(true); ui.nouveauMonde(7);');
  note('nouveau monde : bandeau et statistiques rafraîchis', d.getElementById('hudCycle').textContent === '0'
       && d.getElementById('hudPopulation').textContent === String(w.eval('ui.env.cellules.length')));

  // Outils du joueur : une case à la fois, clic sur le monde, puis retour à la sélection
  {
    const coche = (v) => d.querySelector(`.case-outil[value="${v}"]`).click();
    const pointeur = (type) => { const e = new w.MouseEvent(type, { clientX: 200, clientY: 200, button: 0, bubbles: true, cancelable: true }); cv.dispatchEvent(e); };
    w.eval('ui.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: ui.canvas.width, height: ui.canvas.height })');
    const n0 = w.eval('ui.env.sediments.length');
    coche('sediments'); pointeur('pointerdown'); await attendre(350); pointeur('pointerup');
    note('outil sédiments : bouton maintenu = sédiments semés', w.eval('ui.env.sediments.length') > n0);
    coche('ombre'); pointeur('pointermove'); pointeur('pointerdown');
    note('outil ombre : une seule case cochée, un clic fixe l\'ombre', d.querySelectorAll('.case-outil:checked').length === 1 && w.eval('ui.env.ombresJoueur.length') === 1);
    coche('gomme'); pointeur('pointerdown'); pointeur('pointerup');
    note('gomme : l\'ombre disparaît', w.eval('ui.env.ombresJoueur.length') === 0);
    coche('gomme'); note('case décochée : retour à la sélection', w.eval('ui.outil') === null);
    note('seule la section Simulation est ouverte à gauche', d.querySelectorAll('.col-left details[open]').length === 1);
  }

  // 15. onglets et clic sur une branche : l'arbre s'affiche, l'espèce est sélectionnée puis désélectionnée
  d.getElementById('ongletArbre').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  note('onglet arbre affiché, graphique masqué', !d.getElementById('panneau-arbre').hidden && d.getElementById('vuePopulation').hidden);
  w.eval('ui.interfacePhylogenie.rangees = [{ e: ui.env.phylogenie.especes[0] }];');
  const clic = () => { const ev = new w.MouseEvent('click', { bubbles: true }); Object.defineProperty(ev, 'offsetY', { value: 10 }); d.getElementById('canvasArbre').dispatchEvent(ev); };
  clic(); const choisie = w.eval('ui.interfacePhylogenie.selection === ui.env.phylogenie.especes[0]');
  w.eval('ui.render()'); clic();
  note('clic sur une branche : sélection puis retrait', choisie && w.eval('ui.interfacePhylogenie.selection === null'));

  // 16. enregistrement continu décoché sur l'écran d'accueil : appliqué au lancement
  w.eval('lancement.ouvrir(false)');
  d.getElementById('lancementEnregistrement').checked = false;
  d.getElementById('btnLancer').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  note('enregistrement continu désactivable depuis l’accueil', w.eval('ui.enregistreur.enregistrementActif') === false
       && d.getElementById('info-enregistrement').textContent.includes('désactivé'));

  console.log(etapes.join('\n'));
  console.log(erreurs.length ? '\nERREURS :\n - ' + erreurs.slice(0, 10).join('\n - ') : '\naucune erreur JavaScript pendant tout le parcours');
  process.exit(erreurs.length || etapes.some(e => e.startsWith('✗')) ? 1 : 0);
})();
