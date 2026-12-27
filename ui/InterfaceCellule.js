// ========================================
// InterfaceSimulation — cellule sélectionnée (clic, suivi, panneau d'informations)
//
// Extension de la classe InterfaceSimulation (définie dans InterfaceSimulation.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS InterfaceSimulation.js.
// ========================================

InterfaceSimulation.prototype.ecouterClic = function() {
    this.canvas.addEventListener('click', (e) => {
        // Le canvas peut être affiché à une autre taille que celle du monde (mise à l'échelle CSS) :
        // on convertit la position du clic (pixels écran) en coordonnées du monde simulé.
        if (this.outil) return;   // un outil est coché : le clic lui appartient
        if (this._aGlisse) { this._aGlisse = false; return; } // un glisser n'est pas un clic
        const { x: clickX, y: clickY } = this.ecranVersMonde(e.clientX, e.clientY);

        const candidates = [];
        const rayonClic = 60;   // couvre la plus grande cellule + la tolérance
        this.env.gridCellules.forEachNearbyObject(clickX, clickY, (c) => { candidates.push(c); return true; }, rayonClic);
        // La cellule la plus proche du clic (distance au bord), avec une tolérance de ~6 px à l'écran
        const tolerance = 6 / this.camera.zoom;
        let celluleCliquee = null, meilleure = Infinity;
        for (const c of candidates) {
            const ecart = Math.hypot(c.x - clickX, c.y - clickY) - c.tailleActuelle;
            if (ecart < tolerance && ecart < meilleure) { meilleure = ecart; celluleCliquee = c; }
        }

        if (celluleCliquee) {
            this.celluleSuivie = celluleCliquee;
            this.afficherInfos(celluleCliquee);
        } else {
            this.celluleSuivie = null;
            const details = document.getElementById('info-details');
            if (details) {
                this.ecrireInfos("<p class='placeholder'>Aucune cellule sélectionnée</p>");
            }
            const panneau = document.getElementById('panneau-info');
            if (panneau) {
                panneau.style.display = 'block';
            }
        }
    });
};

/** Barre de progression avec pourcentage (valeur de 0 à 1). */
InterfaceSimulation.prototype.htmlBarre = function(valeur, couleur) {
    const v = Math.max(0, Math.min(1, valeur));
    return `<div class="barre"><div class="barre-piste"><div style="width:${Math.round(v * 100)}%; background:${couleur};"></div></div><span class="barre-val">${(valeur * 100).toFixed(0)}%</span></div>`;
};

/**
 * Ce que la cellule perçoit réellement autour d'elle : lumière (profondeur et ombre comprises) et chimie
 * (source hydrothermale, sédiments, cadavres, courant). Le réglage global de la lumière est à gauche de la page :
 * ici on ne montre que ce qui arrive jusqu'à CETTE cellule.
 */
InterfaceSimulation.prototype.htmlEnvironnementCellule = function(c, barreStress) {
    const env = this.env;

    // ---------- Lumière perçue ----------
    // Toutes les parts sont exprimées en % du « plein soleil » réglé à gauche (lumierePic, surface, sans ombre) :
    // perçue = surface (jour/nuit) × profondeur × ombre.
    const L = env.decomposerLumiere(c.x, c.y);
    const pic = env.lumierePic;
    const part = (v) => pic > 0 ? Math.max(0, Math.min(1, v / pic)) : 0;
    const percue = pic > 0 ? L.reelle / pic : 0;
    // Couleur = intensité absolue, sur l'échelle du curseur de gauche (100 % du curseur = ENVIRONNEMENT_FACTEUR_LUMIERE, soit 0,275)
    const couleurPercue = couleurLumiere(L.reelle / CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE * 100);
    const facteur = (libelle, valeur, couleur, aide) => `
        <div class="env-ligne"${aide ? ` title="${aide}"` : ''}><span>${libelle}</span><span>${(valeur * 100).toFixed(0)}%</span></div>
        <div class="mini-barre"><div style="width:${Math.round(Math.max(0, Math.min(1, valeur)) * 100)}%; background:${couleur};"></div></div>`;

    // ---------- Chimie : sources, sédiments, cadavres, courant ----------
    // Rayon d'observation : la portée utile de la cellule (vortex du filtreur, odorat), au moins 60 px
    const rayon = Math.round(Math.max(60,
        c.adn.peutAbsorber ? c.calculRayonVortex() : 0,
        c.porteeOdorat()));
    const r2 = rayon * rayon;
    let nbSed = 0, energieSed = 0, nbCad = 0, biomasseCad = 0;
    env.gridSediments.forEachNearbyObject(c.x, c.y, (n) => {
        if (n.valeur > 0) {
            const dx = n.x - c.x, dy = n.y - c.y;
            if (dx * dx + dy * dy < r2) { nbSed++; energieSed += n.valeur; }
        }
        return true;
    }, rayon);
    env.gridCadavres.forEachNearbyObject(c.x, c.y, (k) => {
        if (k.biomasseRestante > 0) {
            const dx = k.x - c.x, dy = k.y - c.y;
            if (dx * dx + dy * dy < r2) { nbCad++; biomasseCad += k.biomasseRestante; }
        }
        return true;
    }, rayon);

    const proximite = env.proximiteSource(c.x, c.y);
    const source = env.sourceLaPlusProche(c.x, c.y, Infinity);
    let htmlSource;
    if (!source) {
        htmlSource = `<div class="env-note">Aucune source hydrothermale dans ce monde.</div>`;
    } else {
        const distance = Math.hypot(source.x - c.x, source.y - c.y);
        htmlSource = `
            <div class="env-ligne"><span>Source la plus proche</span><span>${Math.round(distance)} px</span></div>
            ${proximite > 0
                ? `<div class="env-ligne"><span>Énergie émise par la source</span><span>${(source.debit || 0).toFixed(2)} /frame</span></div>`
                : `<div class="env-note">Hors du panache (${CONFIG.SOURCES_HYDROTHERMALES.LARGEUR_PANACHE * 2} px de large, ${CONFIG.SOURCES_HYDROTHERMALES.RAYON} px de haut).</div>`}
            ${proximite > 0 && !c.adn.peutChimiosynthetiser
                ? `<div class="env-note">Cette cellule n'a pas l'organe pour en profiter.</div>` : ''}`;
    }

    const v = { x: 0, y: 0 };
    env.vitesseCourant(c.x, c.y, v);
    const vitesseCourant = Math.hypot(v.x, v.y);
    const fleches = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
    const fleche = fleches[((Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4)) % 8) + 8) % 8];
    const texteCourant = env.courant > 0 ? `${vitesseCourant.toFixed(2)} px/frame ${fleche}` : 'aucun';

    return `
        <div class="env-titre"><span style="color:#ffe066;">☀️ Lumière perçue</span></div>
        ${barreStress(Math.min(1, percue), couleurPercue)}
        <details class="env-detail" id="detail-lumiere"${this.detailLumiereOuvert ? ' open' : ''}>
            <summary>Détail de la lumière</summary>
            ${facteur('Lumière de surface (jour/nuit)', part(L.surface), '#c9b458')}
            ${facteur('Transmission par la profondeur', L.profondeur, '#4a8fd0', `Profondeur : ${Math.round(c.y)} px`)}
            ${facteur('Ombre des cellules au-dessus', L.ombre, '#8d7bd6', 'Part de lumière qui traverse les cellules des cases situées au-dessus de la case de cette cellule (la cellule ne s’ombre pas elle-même).')}
        </details>
        <hr>
        <div class="env-titre"><span style="color:#5fe3d3;">🧪 Environnement chimique</span></div>
        <div class="env-note">Autour de la cellule, dans un rayon de ${rayon} px</div>
        <div class="env-ligne"><span>💎 Sédiments</span><span>${nbSed} · énergie ${Math.floor(energieSed)}</span></div>
        <div class="env-ligne"><span>🦴 Cadavres</span><span>${nbCad} · biomasse ${Math.floor(biomasseCad)}</span></div>
        <div class="env-ligne"><span>🌊 Courant local</span><span>${texteCourant}</span></div>
        <div class="env-titre" style="margin-top:6px;"><span style="color:#ff8c32; font-weight:500; font-size:0.85em;">🌋 Proximité d'une source</span></div>
        ${barreStress(proximite, '#ff8c32')}
        ${htmlSource}`;
};

InterfaceSimulation.prototype.afficherInfos = function(c) {
    const details = document.getElementById('info-details');
    const panneau = document.getElementById('panneau-info');
    
    if (!details || !panneau) return;
    
    const stress = c.stressLisse;
    const facteurMutation = c.facteurFrequenceMutation();

    const barreStress = (valeur, couleur) => this.htmlBarre(valeur, couleur);
    const ligne = (libelle, valeur, aide) => `<div class="env-ligne"${aide ? ` title="${aide}"` : ''}><span>${libelle}</span><span>${valeur}</span></div>`;
    const barreEpaisse = (valeur, couleur) => `<div class="mini-barre epaisse"><div style="width:${Math.round(Math.max(0, Math.min(1, valeur)) * 100)}%; background:${couleur};"></div></div>`;

    // Type : même classement que les statistiques (plusieurs sources d'énergie = mixotrophe)
    const NOMS_SOURCES = { p: "photosynthèse", f: "filtration", c: "chimiosynthèse" };
    const sourcesEnergie = [...combinaisonSources(c.adn)].map(l => NOMS_SOURCES[l]);
    const categorie = categorieCellule(c.adn);   // définition unique (CelluleOrganes.js)
    let typeCellule = { P: "Prédateur", M: "Mixotrophe", F: "Filtreur", A: "Algue", C: "Chimiosynthétique", X: "Autre" }[categorie];
    if (categorie === 'M') typeCellule += ` (${sourcesEnergie.join(" + ")})`;
    else if (categorie === 'P' && c.adn.peutChimiosynthetiser) typeCellule += " + chimiosynthèse";
    if (stadePhagocytose(c.adn) === 1) typeCellule += " · charognard";

    panneau.style.display = 'block';

    const integrite = c.integrite ?? 1;
    const couleurIntegrite = integrite > 0.5 ? '#4caf50' : (integrite > 0.25 ? '#ffb300' : '#e53935');
    const fracEnergie = c.seuilDivision > 0 ? c.energie / c.seuilDivision : 0;
    const [mr, mg, mb] = c.adn.marqueur.map(v => Math.floor(v * 255));

    // Seuls les organes que la cellule possède sont listés (pas de « — »)
    const traits = [
        ['Taille', c.adn.taille.toFixed(2)],
        c.adn.peutPhotosynthetiser && ['Photosynthèse', c.adn.photosynthetise.toFixed(4)],
        c.adn.peutAbsorber && ['Absorption', c.adn.absorption.toFixed(4)],
        c.adn.peutChimiosynthetiser && ['Chimiosynthèse', c.adn.chimiosynthese.toFixed(4)],
        c.adn.peutVacuoles && ['Vacuoles', c.adn.vacuoles.toFixed(3)],
        c.adn.aArmure && ['Armure', `${c.adn.armure.toFixed(3)} (taille app. ${c.tailleApparente.toFixed(1)})`],
        c.adn.peutBouger && ['Flagelle', `${c.adn.vitesseMax.toFixed(2)} (${NOMS_FLAGELLE[stadeFlagelle(c.adn)]})`],
        c.adn.peutVoir && ['Vision', `${c.adn.visionPorteeMax.toFixed(2)} (${NOMS_VUE[stadeVue(c.adn)]}, portée ${c.porteeVisionMax().toFixed(0)} px)`],
        c.adn.peutSentir && ['Odorat', `${c.adn.odorat.toFixed(2)} (portée ${c.porteeOdorat().toFixed(0)} px)`],
        c.adn.peutPhagocyter && ['Phagocytose', `${c.adn.phagocytose.toFixed(2)} (${NOMS_STADES[stadePhagocytose(c.adn)]})`],
        ['Métabolisme', c.adn.metabolisme.toFixed(4)],
    ].filter(Boolean);

    const html = `
        <div class="cell-type">${typeCellule}</div>
        ${ligne('Âge', c.age)}
        ${ligne('Énergie', `${Math.floor(c.energie)} / ${Math.floor(c.seuilDivision)}`)}
        ${barreEpaisse(fracEnergie, '#5fe3d3')}
        ${ligne('Intégrité', `${Math.round(integrite * 100)}%`)}
        ${barreEpaisse(integrite, couleurIntegrite)}
        ${c.adn.peutPhagocyter ? ligne('🦈 Proie en digestion', Math.floor(c.energieEnDigestionProie)) : ''}
        ${c.adn.peutAbsorber ? ligne('🌿 Sédiment en digestion', Math.floor(c.energieEnDigestionSediment)) : ''}
        <hr>
        ${traits.map(([libelle, valeur]) => ligne(libelle, valeur)).join('')}
        <hr>
        ${this.htmlEnvironnementCellule(c, barreStress)}
        <hr>
        <div class="env-titre" title="Famine lissée dans le temps"><span style="color:#ff6b6b;">🧬 Stress de famine</span></div>
        ${barreStress(stress.energie, '#9b59b6')}
        ${ligne('Fréquence des mutations', `×${facteurMutation.toFixed(2)}`)}
        ${ligne('Marqueur', `<span class="pastille-marqueur" style="background: rgb(${mr}, ${mg}, ${mb});"></span>[${c.adn.marqueur.map(v => v.toFixed(2)).join(', ')}]`)}
    `;

    // Le panneau n'est réécrit que si le contenu a changé ET si on n'est pas en train d'y sélectionner du texte
    // (réécrire le DOM à chaque image faisait sauter la sélection et coûtait du travail pour rien, surtout en pause).
    const sel = (typeof window !== 'undefined' && window.getSelection) ? window.getSelection() : null;
    if (sel && !sel.isCollapsed && sel.anchorNode && details.contains(sel.anchorNode)) return;
    this.ecrireInfos(html);
};

/** Écrit le panneau d'infos en mémorisant ce qui y est affiché (jamais de réécriture identique). */
InterfaceSimulation.prototype.ecrireInfos = function(html) {
    const details = document.getElementById('info-details');
    if (!details || (this._dernierHtmlInfos === html && details.firstChild)) return;
    this._dernierHtmlInfos = html;
    details.innerHTML = html;
};

InterfaceSimulation.prototype.mettreAJourCelluleSuivie = function() {
    if (this.celluleSuivie) {
        if (this.celluleSuivie.vivante) {
            this.afficherInfos(this.celluleSuivie);
        } else {
            const details = document.getElementById('info-details');
            if (details) {
                this.ecrireInfos("<p style='color:red;'>La cellule est morte.</p>");
            }
            this.celluleSuivie = null;
        }
    }
};
