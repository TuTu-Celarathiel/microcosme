// ========================================
// RENDU ENVIRONNEMENT — tout ce qui touche au canvas pour le décor
// (fond, ombrage, cadavres, sédiments) + délègue le dessin des cellules
// à RenduCellule.js
//
// Règle du module : on ne fait que LIRE l'état de `environnement`
// (cellules, sediments, cadavres, ombreCumulee, facteurLumiere...),
// jamais le modifier. Toute la logique/physique reste dans Environnement.js,
// CellulePhysique.js, etc. — ce fichier ne contient aucun calcul de simulation.
// ========================================
const RenduEnvironnement = {

    // --- Cache du fond (dégradé de profondeur + ombrage des colonnes) ---
    // Ces deux éléments sont les plus coûteux à calculer (boucle sur toutes les
    // cases de la grille + créations de dégradé) mais changent rarement d'une
    // frame de RENDU à l'autre : l'ombrage n'est recalculé par Environnement que
    // tous les OMBRE_INTERVAL pas de simulation (voir ombreVersion), et la
    // luminosité ne varie que lentement (cycle jour/nuit). On les dessine donc
    // une fois dans un canvas hors-écran, et on se contente ensuite d'un simple
    // drawImage() tant que rien de significatif n'a changé.
    _cacheFond: {
        canvas: null,
        ctx: null,
        largeur: 0,
        hauteur: 0,
        ombreVersion: -1,
        facteurLumiere: null,
        azoteVersion: -1,
        signatureSources: null,
        calque: null,
    },

    // Calque affiché au fond : 'lumiere' (dégradé + ombres des cellules), 'azote' (concentration par case) ou 'chimie' (énergie des sources).
    // Réglage d'AFFICHAGE : il ne change rien à la simulation et n'est pas sauvegardé dans les snapshots.
    calque: 'lumiere',
    _SEUIL_RECALCUL_LUMIERE: 0.003, // recalcule le cache si facteurLumiere bouge de plus de ~0.3% (valeur absolue) depuis le dernier dessin — imperceptible en dessous

    _fondPerime(environnement) {
        const cache = this._cacheFond;
        if (!cache.canvas || cache.largeur !== environnement.mondeLargeur || cache.hauteur !== environnement.mondeHauteur) {
            return true;
        }
        if (cache.calque !== this.calque) return true;
        if (this.calque === 'azote') return cache.azoteVersion !== environnement.azoteVersion;   // la lumière n'y est pas dessinée
        if (this.calque === 'chimie') return cache.signatureSources !== this._signatureSources(environnement);
        if (cache.ombreVersion !== environnement.ombreVersion) return true;
        if (Math.abs(cache.facteurLumiere - environnement.facteurLumiere) > this._SEUIL_RECALCUL_LUMIERE) return true;
        return false;
    },

    _redessinerFond(environnement) {
        const cache = this._cacheFond;

        if (!cache.canvas || cache.largeur !== environnement.mondeLargeur || cache.hauteur !== environnement.mondeHauteur) {
            cache.canvas = document.createElement('canvas');
            cache.canvas.width = environnement.mondeLargeur;
            cache.canvas.height = environnement.mondeHauteur;
            cache.ctx = cache.canvas.getContext('2d');
            cache.largeur = environnement.mondeLargeur;
            cache.hauteur = environnement.mondeHauteur;
        }

        const ctx = cache.ctx;
        const hauteur = environnement.mondeHauteur;
        const largeur = environnement.mondeLargeur;

        cache.calque = this.calque;
        cache.azoteVersion = environnement.azoteVersion;
        cache.ombreVersion = environnement.ombreVersion;
        cache.facteurLumiere = environnement.facteurLumiere;
        if (this.calque === 'azote') { this.dessinerCalqueAzote(environnement, ctx); return; }
        if (this.calque === 'chimie') { cache.signatureSources = this._signatureSources(environnement); this.dessinerCalqueChimie(environnement, ctx); return; }

        // --- Dégradé de fond (profondeur / luminosité) ---
        // Teinte de l'eau d'après la lumière qui atteint chaque profondeur : exactement la transmission de l'eau
        // utilisée par la simulation (decomposerLumiere().profondeur), modulée par la lumière de surface (jour/nuit).
        // L'ombre des cellules n'est PAS comptée ici : elle est dessinée par-dessus, colonne par colonne.
        // La racine rend la perte de lumière lisible à l'œil (la perception est ~logarithmique) : bleu clair en surface,
        // presque noir au fond.
        const grad = ctx.createLinearGradient(0, 0, 0, hauteur);
        const intensiteSurface = Math.max(0, Math.min(1, environnement.facteurLumiere * 1.6));
        const NB_PALIERS = 24;
        for (let i = 0; i <= NB_PALIERS; i++) {
            const ratioY = i / NB_PALIERS;
            const transmission = environnement.decomposerLumiere(0, ratioY * hauteur).profondeur;
            const k = Math.sqrt(intensiteSurface * transmission);
            const r = 2 + 28 * k, g = 4 + 91 * k, b = 14 + 126 * k;
            grad.addColorStop(ratioY, `rgb(${Math.floor(r)}, ${Math.floor(g)}, ${Math.floor(b)})`);
        }

        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, largeur, hauteur);
        this.dessinerOmbresColonnes(environnement, ctx);

        cache.ombreVersion = environnement.ombreVersion;
        cache.facteurLumiere = environnement.facteurLumiere;
    },

    /** Ce qui détermine le calque chimie : position, puissance et intensité des sources (change quand le curseur bouge). */
    _signatureSources(environnement) {
        return environnement.sources.map(s => `${s.x}|${s.y}|${environnement.puissanceEffective(s)}`).join(';');
    },

    /**
     * Énergie chimique : le panache de chaque source (ellipse étroite et haute, même forme que celle qui nourrit les cellules
     * chimiosynthétiques), d'autant plus vif que la source est puissante. Sans source (ou éteintes) : fond noir.
     */
    dessinerCalqueChimie(environnement, ctx) {
        const c = CONFIG.SOURCES_HYDROTHERMALES;
        ctx.fillStyle = '#04060d';
        ctx.fillRect(0, 0, environnement.mondeLargeur, environnement.mondeHauteur);
        for (const s of environnement.sources) {
            const force = Math.min(1, environnement.puissanceEffective(s) / c.PUISSANCE);
            if (force <= 0) continue;
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.scale(c.LARGEUR_PANACHE / c.RAYON, 1);   // le cercle devient l'ellipse du panache
            const degrade = ctx.createRadialGradient(0, 0, 0, 0, 0, c.RAYON);
            degrade.addColorStop(0, `rgba(255, 150, 40, ${(0.95 * force).toFixed(3)})`);
            degrade.addColorStop(1, 'rgba(255, 90, 30, 0)');
            ctx.fillStyle = degrade;
            ctx.fillRect(-c.RAYON, -c.RAYON, 2 * c.RAYON, c.RAYON);   // moitié haute : rien sous le sol
            ctx.restore();
        }
    },

    /** Concentration d'azote : sombre là où il manque, violet vif là où il abonde. L'échelle suit le maximum du moment (au moins la
     *  réserve profonde) et la courbe accentue les écarts, pour voir les panaches se déplacer. */
    dessinerCalqueAzote(environnement, ctx) {
        const g = environnement.gridCellules, cs = g.cellSize, nx = g.nbCasesX, ny = g.nbCasesY;
        ctx.fillStyle = '#04060d';
        ctx.fillRect(0, 0, environnement.mondeLargeur, environnement.mondeHauteur);
        let max = CONFIG.AZOTE.CONCENTRATION_FOND;
        for (let i = 0; i < nx * ny; i++) if (environnement.azote[i] > max) max = environnement.azote[i];
        for (let cy = 0; cy < ny; cy++) {
            for (let cx = 0; cx < nx; cx++) {
                const t = environnement.azote[cy * nx + cx] / max;
                const alpha = 0.95 * t * t;
                if (alpha < 0.01) continue;
                ctx.fillStyle = `rgba(190, 90, 255, ${alpha.toFixed(3)})`;
                ctx.fillRect(cx * cs, cy * cs, cs, cs);
            }
        }
    },

    dessinerOmbresColonnes(environnement, ctx) {
        const cellSize = environnement.gridCellules.cellSize;
        const nx = environnement.gridCellules.nbCasesX;
        const ny = environnement.gridCellules.nbCasesY;

        for (let cx = 0; cx < nx; cx++) {
            for (let cy = 0; cy < ny; cy++) {
                const idx = cy * nx + cx;
                const lumiereRestante = environnement.ombreCumulee[idx];
                const opacite = (1 - lumiereRestante) * 0.8;

                if (opacite > 0.01) {
                    ctx.fillStyle = `rgba(0, 0, 15, ${opacite})`;
                    ctx.fillRect(cx * cellSize, cy * cellSize, cellSize, cellSize);
                }
            }
        }
    },

    // Source hydrothermale : lueur au fond (plus vive quand elle nourrit des cellules) + petite cheminée
    _dessinerSource(ctx, s, cycle, intensite) {
        const c = CONFIG.SOURCES_HYDROTHERMALES;
        const pMax = s.puissance * intensite;
        const actif = pMax > 0 ? Math.min(1, s.debit / pMax) : 0;
        const eclat = Math.min(1.5, intensite);   // une source éteinte (intensité 0) ne brille presque plus
        const pulse = 1 + Math.sin(cycle * 0.05 + s.x) * 0.08;

        // Panache : ellipse étroite et haute, la plus vive à l'orifice (au sol), qui s'éteint en montant
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.scale(c.LARGEUR_PANACHE / c.RAYON, 1);
        const lueur = ctx.createRadialGradient(0, 0, 2, 0, 0, c.RAYON * pulse);
        lueur.addColorStop(0, `rgba(255, 140, 50, ${((0.12 + 0.18 * eclat) + actif * 0.30).toFixed(2)})`);
        lueur.addColorStop(1, 'rgba(255, 90, 30, 0)');
        ctx.fillStyle = lueur;
        ctx.beginPath();
        ctx.rect(-c.RAYON * pulse, -c.RAYON * pulse, 2 * c.RAYON * pulse, c.RAYON * pulse);   // moitié haute seulement : rien sous le sol
        ctx.fill();
        ctx.restore();

        // Évent : petit monticule posé sur le sol, orifice incandescent à son sommet
        ctx.fillStyle = 'rgba(60, 40, 35, 0.9)';
        ctx.beginPath();
        ctx.moveTo(s.x - 9, s.y);
        ctx.lineTo(s.x - 3, s.y - 5);
        ctx.lineTo(s.x + 3, s.y - 5);
        ctx.lineTo(s.x + 9, s.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 170, 80, 0.85)';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 5, 2.2, 0, Math.PI * 2);
        ctx.fill();
    },

    // --- Courant marin : traceurs purement décoratifs ---
    // Petites particules d'eau qui suivent le champ de vitesse et laissent un trait dans le sens de l'écoulement.
    // Leur état ne vit qu'ici (jamais dans la simulation) et utilise Math.random() : aucun effet sur le monde simulé.
    _traceurs: [],
    _dernierCycleTraceurs: 0,
    _NB_TRACEURS: 160,
    _LONGUEUR_TRAIT: 28,   // px de trait par px/frame de vitesse
    _vitesseTmp: { x: 0, y: 0 },

    _dessinerCourant(environnement, ctx) {
        if (!(environnement.courant > 0)) { this._traceurs.length = 0; return; }

        const L = environnement.mondeLargeur, H = environnement.mondeHauteur;
        const vMax = CONFIG.COURANT.VITESSE_MAX;
        const v = this._vitesseTmp;
        // Pas de simulation écoulés depuis le dernier dessin (0 si en pause, borné si l'affichage a pris du retard)
        const dt = Math.max(0, Math.min(6, environnement.cycle - this._dernierCycleTraceurs));
        this._dernierCycleTraceurs = environnement.cycle;

        const neuf = (t) => {
            t.x = Math.random() * L; t.y = Math.random() * H;
            t.age = 0; t.duree = 90 + Math.random() * 150;
            return t;
        };
        while (this._traceurs.length < this._NB_TRACEURS) {
            const t = neuf({});
            t.age = Math.random() * t.duree;   // ages répartis : pas de vague d'apparition simultanée
            this._traceurs.push(t);
        }

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.2;
        for (const t of this._traceurs) {
            environnement.vitesseCourant(t.x, t.y, v);
            const vit = Math.hypot(v.x, v.y);
            const fondu = Math.min(1, t.age / 20, (t.duree - t.age) / 20);
            const alpha = Math.max(0, fondu) * Math.min(1, 0.15 + 0.85 * vit / vMax) * 0.6;
            if (alpha > 0.01) {
                ctx.strokeStyle = `rgba(150, 205, 255, ${alpha.toFixed(2)})`;
                ctx.beginPath();
                ctx.moveTo(t.x - v.x * this._LONGUEUR_TRAIT, t.y - v.y * this._LONGUEUR_TRAIT);
                ctx.lineTo(t.x, t.y);
                ctx.stroke();
            }
            t.x += v.x * dt;
            t.y += v.y * dt;
            t.age += dt;
            if (t.age >= t.duree || t.x < 0 || t.x > L || t.y < 0 || t.y > H) neuf(t);
        }
        ctx.restore();
    },

    dessiner(environnement, ctx, celluleSuivie, vue = null) {

        // --- Fond (dégradé + ombrage) : depuis le cache, recalculé seulement si périmé ---
        if (this._fondPerime(environnement)) {
            this._redessinerFond(environnement);
        }
        ctx.drawImage(this._cacheFond.canvas, 0, 0);

        // --- Ombres du joueur : sur le fond seulement, les cellules restent au premier plan ---
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        for (const o of (environnement.ombresJoueur || []).concat(environnement.ombreSouris || [])) {
            ctx.fillRect(o.x - o.rayon, 0, o.rayon * 2, environnement.mondeHauteur);
        }

        // --- Courant marin (traceurs) ---
        this._dessinerCourant(environnement, ctx);

        // vue = { x0, y0, x1, y1, zoom } : zone du monde visible (caméra) ; sans vue, tout est dessiné
        const zoom = vue ? vue.zoom : 1;

        // --- Cadavres (seuls ceux qui touchent la zone visible sont dessinés) ---
        environnement.cadavres.forEach(cad => {
            if (vue && (cad.x + cad.rayon < vue.x0 || cad.x - cad.rayon > vue.x1 || cad.y + cad.rayon < vue.y0 || cad.y - cad.rayon > vue.y1)) return;
            const ratioVie = Math.max(0, Math.min(1, cad.biomasseRestante / (cad.biomasseInitiale || cad.biomasseRestante || 1)));
            const alpha = 0.15 + ratioVie * 0.6;
            const rayon = Math.max(1, cad.rayon);

            // Frais (ratioVie proche de 1) : brun organique
            // Décomposé (ratioVie proche de 0) : gris terreux
            const r = Math.floor(30 + ratioVie * 30);
            const g = Math.floor(25 + ratioVie * 20);
            const b = Math.floor(22 + ratioVie * 12);

            ctx.beginPath();
            ctx.arc(cad.x, cad.y, rayon, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
            ctx.fill();
        });

        // --- Sédiments (idem ; rayon de dessin fixe : 1,5 px) ---
        environnement.sediments.forEach(n => {
            if (vue && (n.x + 2 < vue.x0 || n.x - 2 > vue.x1 || n.y + 2 < vue.y0 || n.y - 2 > vue.y1)) return;
            const intensite = Math.min(255, Math.floor(150 + (n.valeur / CONFIG.VALEUR_SEDIMENT) * 100));
            ctx.fillStyle = `rgba(${intensite}, ${intensite}, ${intensite}, 0.4)`;
            ctx.beginPath();
            ctx.arc(n.x, n.y, 1.5, 0, Math.PI * 2);
            ctx.fill();
        });

        // --- Sources hydrothermales ---
        environnement.sources.forEach(src => this._dessinerSource(ctx, src, environnement.cycle, environnement.intensiteSources));

        // --- Cellules (délégué à RenduCellule.js) ---
        const visibles = [];
        const cells = environnement.cellules;
        for (let i = 0; i < cells.length; i++) {
            const c = cells[i];
            if (vue) {
                const m = c.tailleActuelle * 3;
                if (c.x + m < vue.x0 || c.x - m > vue.x1 || c.y + m < vue.y0 || c.y - m > vue.y1) continue;
            }
            visibles.push(c);
        }
        RenduCellule.detailAutorise = visibles.length <= RenduCellule.BUDGET_DETAIL;
        for (let i = 0; i < visibles.length; i++) RenduCellule.dessiner(ctx, visibles[i], celluleSuivie, zoom);
    }
};
