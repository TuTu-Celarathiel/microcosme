// ========================================
// InterfaceEnregistreur — panneau « Statistiques du monde » : texte, infobulles, dépliage
//
// Extension de la classe InterfaceEnregistreur (définie dans InterfaceEnregistreur.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS InterfaceEnregistreur.js.
// ========================================

// ========================================
// INFOS-BULLES DES TYPES DE CELLULES (panneau « Statistiques du monde »)
// Même classement que Statistiques.js : un prédateur est toujours compté comme prédateur ; sinon plusieurs
// sources d'énergie = mixotrophe, une seule = algue, filtreur ou chimiosynthétique ; aucune = autre.
// ========================================
const INFOS_TYPES = {
    algues: {
        titre: 'Algues', couleur: '#44ff44',
        texte: "Vivent uniquement de la lumière (photosynthèse). Leur énergie dépend de la profondeur et de l'ombre des cellules au-dessus. Elles ne chassent pas et n'absorbent pas de sédiments."
    },
    mixotrophes: {
        titre: 'Mixotrophes', couleur: '#88ff88',
        texte: "Cumulent au moins deux sources d'énergie parmi la photosynthèse (lumière), la filtration (sédiments) et la chimiosynthèse (sources hydrothermales). Elles ne chassent pas : une cellule prédatrice est comptée à part."
    },
    filtreurs: {
        titre: 'Filtreurs', couleur: '#4facfe',
        texte: "Vivent d'absorption : ils aspirent les sédiments qui passent à portée, sans autre source d'énergie. Ils ne chassent pas et ne mangent pas les cadavres (ils restent près d'eux pour profiter des sédiments qu'ils libèrent)."
    },
    predateurs: {
        titre: 'Prédateurs', couleur: '#ff4d4d',
        texte: "Chassent d'autres cellules, qu'ils avalent entières, et mangent les cadavres. Tout prédateur est compté ici, même s'il a aussi une photosynthèse, une filtration ou une chimiosynthèse."
    },
    chimios: {
        titre: 'Chimiosynthétiques', couleur: '#ff8c32',
        texte: "Vivent de l'énergie chimique des sources hydrothermales, indépendante de la lumière. Chaque source partage son énergie entre les cellules à portée, ce qui limite leur nombre. Ici : chimiosynthèse seule."
    },
    autres: {
        titre: 'Autres', couleur: '#999999',
        texte: "Cellules sans aucune source d'énergie (ni lumière, ni filtration, ni chimiosynthèse) et non prédatrices : issues d'une mutation qui a fait perdre le dernier organe nourricier. Elles vivent sur leurs réserves puis s'éteignent."
    },
};

InterfaceEnregistreur.prototype.installerBulles = function() {
    const conteneur = document.getElementById('stats-contenu');
    if (!conteneur) return;

    const bulle = document.createElement('div');
    bulle.className = 'bulle-info';
    bulle.setAttribute('role', 'tooltip');
    bulle.hidden = true;
    document.body.appendChild(bulle);
    this.bulle = bulle;
    this.bulleCle = null;

    conteneur.addEventListener('mouseover', (e) => {
        const cible = e.target.closest ? e.target.closest('[data-info]') : null;
        if (cible && conteneur.contains(cible) && INFOS_TYPES[cible.dataset.info]) {
            this.montrerBulle(cible.dataset.info, e);
        } else {
            this.cacherBulle();
        }
    });
    conteneur.addEventListener('mousemove', (e) => { if (!bulle.hidden) this.placerBulle(e); });
    conteneur.addEventListener('mouseleave', () => this.cacherBulle());
    window.addEventListener('scroll', () => this.cacherBulle(), { passive: true });
};

InterfaceEnregistreur.prototype.montrerBulle = function(cle, e) {
    const info = INFOS_TYPES[cle];
    if (this.bulleCle !== cle) {
        this.bulle.innerHTML = `<div class="bulle-titre"><span class="bulle-pastille" style="background:${info.couleur};"></span>${info.titre}</div><p>${info.texte}</p>`;
        this.bulleCle = cle;
    }
    this.bulle.hidden = false;
    this.placerBulle(e);
};

InterfaceEnregistreur.prototype.cacherBulle = function() {
    if (!this.bulle) return;
    this.bulle.hidden = true;
    this.bulleCle = null;
};

/** Place la bulle près du pointeur ; à gauche de lui quand il n'y a plus de place à droite (colonne de droite de la page). */
InterfaceEnregistreur.prototype.placerBulle = function(e) {
    const b = this.bulle, marge = 14;
    const l = b.offsetWidth, h = b.offsetHeight;
    let x = e.clientX + marge, y = e.clientY + marge;
    if (x + l > window.innerWidth - 8) x = e.clientX - l - marge;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - marge;
    b.style.left = Math.max(8, x) + 'px';
    b.style.top = Math.max(8, y) + 'px';
};

/**
 * Le panneau de statistiques est reconstruit à chaque mise à jour : un clic (appui puis relâchement) tomberait
 * souvent sur un élément déjà remplacé. On bascule donc dès l'appui et on mémorise l'état dans this.depliage.
 */
InterfaceEnregistreur.prototype.installerDepliage = function() {
    const conteneur = document.getElementById('stats-contenu');
    if (!conteneur) return;
    this.depliage = this.depliage || {};
    const detailsDe = (e) => {
        const s = e.target.closest ? e.target.closest('summary') : null;
        const d = s && s.parentElement;
        return (d && d.dataset && d.dataset.id && conteneur.contains(d)) ? d : null;
    };
    const basculer = (d) => { d.open = !d.open; this.depliage[d.dataset.id] = d.open; };
    conteneur.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        const d = detailsDe(e);
        if (d) { basculer(d); e.preventDefault(); }
    });
    conteneur.addEventListener('click', (e) => {
        const d = detailsDe(e);
        if (!d) return;
        e.preventDefault();                 // le basculement natif est remplacé par le nôtre
        if (e.detail === 0) basculer(d);    // clavier (Entrée / Espace)
    });
};

InterfaceEnregistreur.prototype.mettreAJourInterfaceTexte = function(stats, env) {
    const statsDiv = document.getElementById('stats-contenu');
    if (!statsDiv) return;

    // Bandeau d'instruments (toujours visible, en haut de page)
    const hudCycle = document.getElementById('hudCycle');
    const hudPopulation = document.getElementById('hudPopulation');
    if (hudCycle) hudCycle.textContent = env.cycle;
    if (hudPopulation) hudPopulation.textContent = stats.population_totale;

    const combinaisons = [['pf', 'Algue + filtreur'], ['pc', 'Algue + chimio'], ['fc', 'Filtreur + chimio'], ['pfc', 'Algue + filtreur + chimio']];
    const organes = [['avecVacuoles', 'vacuoles'], ['avecFlagelle', 'flagelle'], ['avecYeux', 'yeux'], ['avecArmure', 'armure'], ['avecOdorat', 'odorat']];
    const total = Math.max(1, stats.population_totale);

    // Le panneau est reconstruit à chaque mise à jour : on mémorise ce que l'utilisateur a déplié ou replié
    this.depliage = this.depliage || {};
    statsDiv.querySelectorAll('details[data-id]').forEach(d => { this.depliage[d.dataset.id] = d.open; });

    // Pastilles « organe n » : seulement celles dont le nombre n'est pas nul
    const puces = (paires, aide) => {
        const l = paires.filter(([, n]) => n > 0).map(([lib, n]) => `<span class="puce">${lib} <b>${n}</b></span>`);
        return l.length ? `<div class="puces" title="${aide || 'Cellules possédant cet organe (une cellule peut en avoir plusieurs)'}">${l.join('')}</div>` : '';
    };
    const pucesOrganes = (prefixe) => puces([['basiques', stats[`${prefixe}_basiques`]], ...organes.map(([champ, lib]) => [lib, stats[`${prefixe}_${champ}`]])]);
    const lignes = (paires) => paires.filter(([, n]) => n > 0)
        .map(([lib, n]) => `<div class="sous-ligne"><span>${lib}</span><b>${n}</b></div>`).join('');

    const bloc = (cle, icone, nom, n, corps, ouvert = true) => {
        const info = INFOS_TYPES[cle];
        const part = Math.round(100 * n / total);
        return `
        <details${ouvert ? ' open' : ''} data-id="${cle}" class="type-bloc${n === 0 ? ' vide' : ''}" style="--couleur:${info.couleur};">
            <summary data-info="${cle}">
                <span class="type-nom">${icone} ${nom}</span>
                <span class="type-nb">${n}<i>${part}%</i></span>
                <span class="type-barre"><span style="width:${part}%;"></span></span>
            </summary>
            ${n > 0 && corps ? `<div class="type-corps">${corps}</div>` : ''}
        </details>`;
    };

    const sousBloc = (id, libelle, n, corps) => `
        <details data-id="${id}" class="sous-bloc">
            <summary><span>${libelle}</span><b>${n}</b></summary>
            ${corps}
        </details>`;

    const corpsMixotrophes = combinaisons
        .filter(([cle]) => stats[`mixotrophes_${cle}_total`] > 0)
        .map(([cle, nom]) => sousBloc(`mixotrophes_${cle}`, nom, stats[`mixotrophes_${cle}_total`], pucesOrganes(`mixotrophes_${cle}`)))
        .join('');

    const corpsPredateurs = lignes([['Gobeurs (proies immobiles)', stats.gobeurs_total], ['Chasseurs', stats.chasseurs_total]])
        + lignes([['Purs (aucune autre source)', stats.predateurs_basiques],
            ['+ photosynthèse', stats.predateurs_algues],
            ['+ filtration', stats.predateurs_filtreurs],
            ['+ chimiosynthèse', stats.predateurs_chimios]])
        + (stats.predateurs_mixotrophes > 0
            ? sousBloc('predateurs_mixotrophes', '+ plusieurs sources', stats.predateurs_mixotrophes,
                lignes(combinaisons.map(([cle, nom]) => [nom, stats[`predateurs_${cle}`]])))
            : '');

    const autresChimio = stats.chimio_total - stats.chimios_total;
    const corpsChimios = pucesOrganes('chimios')
        + (autresChimio > 0 ? `<div class="env-note">+ ${autresChimio} autre(s) cellule(s) avec chimiosynthèse (mixotrophes, prédateurs)</div>` : '');

    const ligne = (libelle, valeur) => `<div class="env-ligne"><span>${libelle}</span><span>${valeur}</span></div>`;
    const pctLumiere = Math.round((env.facteurLumiere / CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE) * 100);

    statsDiv.innerHTML = `
        ${bloc('algues', '🌿', 'Algues', stats.algues_total, pucesOrganes('algues'))}
        ${bloc('mixotrophes', '🌱', 'Mixotrophes', stats.mixotrophes_total, corpsMixotrophes)}
        ${bloc('filtreurs', '🦠', 'Filtreurs', stats.filtreurs_purs_total, pucesOrganes('filtreurs'))}
        ${bloc('predateurs', '🦈', 'Prédateurs', stats.predateurs_total, corpsPredateurs)}
        ${stats.charognards_total > 0 ? `<div class="env-note">🦴 ${stats.charognards_total} charognard(s), comptés dans les types ci-dessus</div>` : ''}
        ${stats.cils_total + stats.nage_hasard_total + stats.nage_dirigee_total > 0 ? `<div class="env-note">〰️ Flagelles : ${stats.cils_total} à cils · ${stats.nage_hasard_total} en nage au hasard · ${stats.nage_dirigee_total} en nage dirigée</div>` : ''}
        ${stats.tache_total + stats.coupe_total + stats.oeil_total > 0 ? `<div class="env-note">👁️ Vue : ${stats.tache_total} tache(s) sensible(s) · ${stats.coupe_total} œil(s) en coupe · ${stats.oeil_total} œil(s) véritable(s)</div>` : ''}
        ${bloc('chimios', '🌋', 'Chimiosynthétiques', stats.chimios_total, corpsChimios)}
        ${bloc('autres', '🔘', 'Autres', stats.autres_total, '', false)}
        <hr>
        ${ligne('💎 Sédiments', env.sediments.length)}
        ${ligne('☀️ Lumière', `${pctLumiere}% · ${env.modeLumiere === 'auto' ? 'Cycle' : 'Manuel'}`)}
        ${ligne('🌋 Sources', `${env.sources.length} · ${Math.round(env.intensiteSources * 100)}%`)}
        ${ligne('Énergie des sources', `${stats.sources_energie.toFixed(3)} /frame`)}
    `;
    statsDiv.querySelectorAll('details[data-id]').forEach(d => {
        if (d.dataset.id in this.depliage) d.open = this.depliage[d.dataset.id];
    });
};
