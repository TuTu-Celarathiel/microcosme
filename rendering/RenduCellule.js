// ========================================
// RENDU CELLULE — dessin sur le canvas
// La cellule ne "sait" pas se dessiner : ce module lit son état (x, y, tailleActuelle,
// adn...) depuis l'extérieur et dessine, sans jamais la modifier. Il porte aussi tout
// ce qui est purement visuel : couleur d'une cellule, apparence de chaque organe,
// surcouche de débogage de la cellule suivie.
// Rien de tout cela n'est nécessaire à la simulation (voir Environnement.js).
// ========================================
const RenduCellule = {

    // --- Couleur d'une cellule, calculée à partir de son ADN (mise en cache) ---
    _couleurs: new WeakMap(),

    couleurDe(cellule) {
        let c = this._couleurs.get(cellule);
        if (c === undefined) {
            c = this._calculerCouleur(cellule.adn);
            this._couleurs.set(cellule, c);
        }
        return c;
    },

    _calculerCouleur(adn) {
        const stade = stadePhagocytose(adn);
        if (stade === 3) {   // chasseur : rouge (violet s'il photosynthétise)
            const intensite = Math.min(255, Math.floor(150 + (adn.vitesseMax || 0) * 30));
            return adn.peutPhotosynthetiser ? `rgb(${intensite}, 60, ${intensite})` : `rgb(${intensite}, 50, 50)`;
        }
        if (stade === 2) {   // gobeur : corail (rose s'il photosynthétise)
            return adn.peutPhotosynthetiser ? `rgb(205, 100, 160)` : `rgb(230, 115, 85)`;
        }
        if (stade === 1 && !combinaisonSources(adn)) return `rgb(190, 165, 125)`;   // charognard pur : couleur os
if (adn.peutPhotosynthetiser && adn.peutAbsorber) {
            const v = Math.min(200, Math.floor(100 + adn.photosynthetise * 50));
            const r = Math.min(150, Math.floor(80 + adn.absorption * 50));
            return `rgb(${r}, ${v}, 50)`;
        }
        else if (adn.peutChimiosynthetiser && (adn.peutPhotosynthetiser || adn.peutAbsorber)) {
            return `rgb(130, 150, 50)`;   // mixotrophe avec chimiosynthèse
        }
        else if (adn.peutPhotosynthetiser) {
            const vert = Math.min(255, Math.floor(100 + adn.photosynthetise * 60));
            const rougeBleu = Math.max(20, Math.floor(100 - adn.photosynthetise * 20));
            return `rgb(${rougeBleu}, ${vert}, ${rougeBleu})`;
        } 
        else if (adn.peutAbsorber) {
            const r = Math.min(180, Math.floor(100 + adn.absorption * 40));
            const v = Math.min(120, Math.floor(60 + adn.absorption * 25));
            const b = Math.min(60, Math.floor(30 + adn.absorption * 10));
            return `rgb(${r}, ${v}, ${b})`;
        } 
        else if (adn.peutChimiosynthetiser) {
            // Chimiosynthèse seule : orange, plus vif quand l'organe est développé
            const r = Math.min(255, Math.floor(200 + adn.chimiosynthese * 30));
            const v = Math.min(170, Math.floor(110 + adn.chimiosynthese * 25));
            return `rgb(${r}, ${v}, 40)`;
        }
        else {
            return `rgb(160, 160, 160)`;
        }
    },

    // --- Apparence de chaque organe (même clé que dans ORGANES, CelluleOrganes.js) ---
    dessinOrganes: {
        absorption: (ctx, cellule) => {
            ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
            ctx.beginPath();
            const tailleNoyau = cellule.tailleActuelle * (0.2 + cellule.adn.absorption * 0.2);
            ctx.arc(cellule.x, cellule.y, tailleNoyau, 0, Math.PI * 2);
            ctx.fill();
        },

        vacuoles: (ctx, cellule) => {
            // Rendu simple (cellule petite à l'écran, dézoom) : les bulles restent DANS la cellule, comme dans le rendu
            // détaillé, et leur taille suit le rayon de la cellule (une taille fixe en unités du monde les ferait
            // ressembler à des satellites détachés à petite échelle).
            const r           = cellule.tailleActuelle;
            const v           = Math.min(1, cellule.adn.vacuoles);
            const nbBulles    = 3 + Math.round(v * 3);
            const rayonBulle  = r * (0.12 + v * 0.1);
            const rayonOrbite = r * 0.55;
            ctx.fillStyle = `rgba(190, 235, 255, ${0.5 + v * 0.3})`;
            for (let i = 0; i < nbBulles; i++) {
                const angle = (i / nbBulles) * Math.PI * 2 + cellule.age * 0.01;
                ctx.beginPath();
                ctx.arc(cellule.x + Math.cos(angle) * rayonOrbite, cellule.y + Math.sin(angle) * rayonOrbite, rayonBulle, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        armure: (ctx, cellule) => {
            // Anneau segmenté en "plaques" (au lieu d'un trait plein) : se lit comme
            // une carapace plutôt qu'un simple contour coloré, et se distingue net des
            // bulles de vacuoles. Plus d'armure = plus de plaques ET plaques plus épaisses.
            const epaisseur = 1.5 + cellule.adn.armure * 3;
            const rayon     = cellule.tailleActuelle + epaisseur / 2; // touche la cellule
            const nbPlaques = 6 + Math.round(cellule.adn.armure * 6);
            const perimetre = 2 * Math.PI * rayon;
            const taillePlaque = (perimetre / nbPlaques) * 0.7;
            const espace       = (perimetre / nbPlaques) * 0.3;

            ctx.strokeStyle = `rgba(180, 140, 60, ${0.5 + cellule.adn.armure * 0.4})`;
            ctx.lineWidth = epaisseur;
            ctx.setLineDash([taillePlaque, espace]);
            ctx.beginPath();
            ctx.arc(cellule.x, cellule.y, rayon, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
        },

        chimiosynthese: (ctx, cellule) => {
            // Trois petits points orange qui tournent lentement : la cellule vit de la chaleur des sources
            ctx.fillStyle = "rgba(255, 140, 40, 0.8)";
            const rayonPoint = Math.max(1, cellule.tailleActuelle * 0.18);
            for (let i = 0; i < 3; i++) {
                const angle = i * (Math.PI * 2 / 3) + cellule.age * 0.02;
                ctx.beginPath();
                ctx.arc(cellule.x + Math.cos(angle) * cellule.tailleActuelle * 0.5,
                        cellule.y + Math.sin(angle) * cellule.tailleActuelle * 0.5, rayonPoint, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        visionPorteeMax: (ctx, cellule) => {
            // Taille de l'œil proportionnelle à la portée de vision : la valeur
            // héritée et mutée est visible directement sur la cellule.
            const stade = stadeVue(cellule.adn);
            if (stade < 3) {   // tache orange, puis coupe sombre autour d'un point sensible
                const R = cellule.tailleActuelle, X = cellule.x + R * 0.35, Y = cellule.y - R * 0.35;
                if (stade === 2) {
                    ctx.strokeStyle = "black"; ctx.lineWidth = Math.max(0.8, R * 0.32);
                    ctx.beginPath(); ctx.arc(X, Y, R * 0.55, Math.PI * 0.25, Math.PI * 1.25); ctx.stroke();
                }
                ctx.fillStyle = "rgb(255, 120, 30)";
                ctx.beginPath(); ctx.arc(X, Y, Math.max(0.9, R * 0.34), 0, Math.PI * 2); ctx.fill();
                return;
            }
            const ratio    = cellule.adn.visionPorteeMax / CONFIG.VALEURS_UNLOCK.default_visionPorteeMax;
            // plafonné à une fraction du rayon : sur une très petite cellule, un œil de 3 unités la recouvrirait entièrement
            const rayonOeil = Math.min(cellule.tailleActuelle * 0.4, Math.max(0.8, Math.min(3, 0.8 + ratio * 0.9)));

            ctx.fillStyle = "black";
            ctx.beginPath();
            ctx.arc(cellule.x, cellule.y, rayonOeil, 0, Math.PI * 2);
            ctx.fill();

            // Petit reflet blanc pour un rendu moins "trou noir"
            ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
            ctx.beginPath();
            ctx.arc(cellule.x - rayonOeil * 0.3, cellule.y - rayonOeil * 0.3, rayonOeil * 0.3, 0, Math.PI * 2);
            ctx.fill();
        },

        odorat: (ctx, cellule) => {
            // Deux petits points façon "narines", visibles en permanence (contrairement
            // au cercle de portée qui lui reste réservé au mode debug dans RenduCellule.js) —
            // permet de repérer l'organe d'un coup d'œil sans avoir à cliquer sur la cellule.
            const r = Math.max(0.6, cellule.tailleActuelle * 0.1);
            const dx = cellule.tailleActuelle * 0.35;
            const dy = cellule.tailleActuelle * 0.35;
            ctx.fillStyle = "rgba(200, 140, 60, 0.9)";
            ctx.beginPath();
            ctx.arc(cellule.x - dx, cellule.y + dy, r, 0, Math.PI * 2);
            ctx.arc(cellule.x + dx, cellule.y + dy, r, 0, Math.PI * 2);
            ctx.fill();
        }
    },

    // ====================================================================
    // RENDU DÉTAILLÉ (style "laboratoire") — utilisé quand la cellule est assez
    // grande à l'écran (zoom). Membrane translucide, noyau, organites visibles.
    // Purement visuel : ne lit que l'état de la cellule, ne le modifie jamais.
    // ====================================================================
    SEUIL_DETAIL_PX: 8,   // rayon à l'écran (px) à partir duquel on dessine en détail

    _styles: new WeakMap(),

    _style(cellule) {
        const marq = !!(window.afficherMarqueur && cellule.adn.marqueur);
        let e = this._styles.get(cellule);
        if (!e || e.marq !== marq) {
            const css = marq
                ? `rgb(${Math.floor(cellule.adn.marqueur[0]*255)}, ${Math.floor(cellule.adn.marqueur[1]*255)}, ${Math.floor(cellule.adn.marqueur[2]*255)})`
                : this.couleurDe(cellule);
            const rgb = css.match(/\d+/g).slice(0, 3).map(Number);
            const m = cellule.adn.marqueur || [0.3, 0.6, 0.9];
            e = { marq, rgb, degrade: null, degradeR: 0, seed: (m[0] * 97 + m[1] * 57 + m[2] * 31) * 100, cap: -Math.PI / 2 };
            this._styles.set(cellule, e);
        }
        return e;
    },

    _alea(seed, i) {
        const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
        return v - Math.floor(v);
    },

    _teinte(rgb, t, a = 1) {   // t>0 éclaircit vers le blanc, t<0 assombrit vers le noir
        const f = (c) => Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t));
        return `rgba(${f(rgb[0])}, ${f(rgb[1])}, ${f(rgb[2])}, ${a})`;
    },

    _mettreAJourCap(cellule, style) {
        let cible = -Math.PI / 2;
        if (cellule.cible && cellule.cible.objet) {
            cible = Math.atan2(cellule.cible.objet.y - cellule.y, cellule.cible.objet.x - cellule.x);
        }
        let d = cible - style.cap;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        style.cap += d * 0.15;   // le regard pivote en douceur
    },

    // Organites, dans le repère local de la cellule (origine = centre, rayon = r)
    dessinOrganesDetail: {
        chimiosynthese: (ctx, c, r, s) => {
            // Granules orange (réserves de soufre) dans le cytoplasme
            ctx.fillStyle = "rgba(255, 140, 40, 0.85)";
            for (let i = 0; i < 5; i++) {
                const a = RenduCellule._alea(s.seed, i + 60) * Math.PI * 2;
                const d = r * (0.3 + RenduCellule._alea(s.seed, i + 80) * 0.4);
                ctx.beginPath();
                ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.08, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        photosynthetise: (ctx, c, r, s) => {
            const n = Math.min(7, 3 + Math.round(c.adn.photosynthetise * 2));
            for (let i = 0; i < n; i++) {
                const a = RenduCellule._alea(s.seed, i) * Math.PI * 2;
                const d = r * (0.45 + RenduCellule._alea(s.seed, i + 20) * 0.25);
                const x = Math.cos(a) * d, y = Math.sin(a) * d;
                ctx.fillStyle = "rgba(70, 205, 90, 0.85)";
                ctx.beginPath();
                ctx.ellipse(x, y, r * 0.16, r * 0.1, a, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "rgba(200, 255, 190, 0.55)";
                ctx.beginPath();
                ctx.arc(x - r * 0.03, y - r * 0.03, r * 0.035, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        absorption: (ctx, c, r, s) => {
            const actif = c.dureeAbsorption > 0;
            const force = Math.min(1, 0.3 + c.adn.absorption * 0.3) * (actif ? 1.4 : 1);
            ctx.lineCap = "round";
            ctx.strokeStyle = `rgba(255, 190, 120, ${Math.min(0.9, 0.25 + force * 0.35)})`;
            ctx.lineWidth = Math.max(0.6, r * 0.07);
            for (let k = 0; k < 3; k++) {
                const a0 = c.age * (actif ? 0.09 : 0.04) + k * (Math.PI * 2 / 3);
                ctx.beginPath();
                ctx.arc(0, 0, r * (1.18 + k * 0.1), a0, a0 + 0.9);
                ctx.stroke();
            }
            // pore d'aspiration, face à la direction de la cellule
            ctx.fillStyle = "rgba(20, 10, 0, 0.55)";
            ctx.beginPath();
            ctx.arc(Math.cos(s.cap) * r * 0.78, Math.sin(s.cap) * r * 0.78, r * 0.16, 0, Math.PI * 2);
            ctx.fill();
        },

        vacuoles: (ctx, c, r, s) => {
            const n = 3 + Math.round(c.adn.vacuoles * 4);
            const rb = r * (0.12 + Math.min(1, c.adn.vacuoles) * 0.08);
            for (let i = 0; i < n; i++) {
                const a = RenduCellule._alea(s.seed, i + 40) * Math.PI * 2 + c.age * 0.004;
                const d = r * (0.55 + RenduCellule._alea(s.seed, i + 60) * 0.2);
                const x = Math.cos(a) * d, y = Math.sin(a) * d;
                ctx.fillStyle = "rgba(190, 235, 255, 0.32)";
                ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
                ctx.lineWidth = Math.max(0.4, r * 0.025);
                ctx.beginPath();
                ctx.arc(x, y, rb, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
                ctx.beginPath();
                ctx.arc(x - rb * 0.3, y - rb * 0.3, rb * 0.22, 0, Math.PI * 2);
                ctx.fill();
            }
        },

        armure: (ctx, c, r) => {
            const e = r * (0.14 + c.adn.armure * 0.2);
            const R = r + e / 2;
            const nb = 6 + Math.round(c.adn.armure * 6);
            const per = 2 * Math.PI * R;
            ctx.setLineDash([per / nb * 0.75, per / nb * 0.25]);
            ctx.strokeStyle = `rgba(150, 110, 45, ${0.7 + c.adn.armure * 0.25})`;
            ctx.lineWidth = e;
            ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = "rgba(255, 225, 150, 0.55)";
            ctx.lineWidth = Math.max(0.4, e * 0.25);
            ctx.beginPath(); ctx.arc(0, 0, R + e * 0.2, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
        },

        visionPorteeMax: (ctx, c, r, s) => {
            const stade = stadeVue(c.adn);
            if (stade < 3) {
                ctx.save();
                ctx.rotate(s.cap);
                const X = r * 0.55, Y = -r * 0.25;
                if (stade === 2) {   // coupe pigmentée, ouverte vers l'avant
                    ctx.fillStyle = "rgba(35, 12, 8, 0.95)";
                    ctx.beginPath(); ctx.arc(X, Y, r * 0.3, Math.PI * 0.5, Math.PI * 1.5); ctx.quadraticCurveTo(X - r * 0.22, Y, X, Y + r * 0.3); ctx.fill();
                    ctx.fillStyle = "rgba(190, 235, 255, 0.95)";
                    ctx.beginPath(); ctx.arc(X - r * 0.04, Y, r * 0.13, 0, Math.PI * 2); ctx.fill();
                } else {             // tache sensible : grain orangé et son halo
                    ctx.fillStyle = "rgba(255, 150, 40, 0.3)";
                    ctx.beginPath(); ctx.arc(X, Y, r * 0.24, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = "rgb(255, 110, 25)";
                    ctx.beginPath(); ctx.arc(X, Y, r * 0.13, 0, Math.PI * 2); ctx.fill();
                }
                ctx.restore();
                return;
            }
            const ratio = c.adn.visionPorteeMax / CONFIG.VALEURS_UNLOCK.default_visionPorteeMax;
            const re = r * Math.max(0.16, Math.min(0.32, 0.16 + ratio * 0.08));
            const x = Math.cos(s.cap) * r * 0.5, y = Math.sin(s.cap) * r * 0.5;
            ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
            ctx.beginPath(); ctx.arc(x, y, re, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(60, 170, 220, 1)";
            ctx.beginPath(); ctx.arc(x + Math.cos(s.cap) * re * 0.2, y + Math.sin(s.cap) * re * 0.2, re * 0.62, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#000";
            ctx.beginPath(); ctx.arc(x + Math.cos(s.cap) * re * 0.3, y + Math.sin(s.cap) * re * 0.3, re * 0.33, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
            ctx.beginPath(); ctx.arc(x - re * 0.25, y - re * 0.3, re * 0.14, 0, Math.PI * 2); ctx.fill();
        },

        odorat: (ctx, c, r, s) => {
            ctx.strokeStyle = "rgba(220, 150, 60, 0.9)";
            ctx.fillStyle = "rgba(255, 190, 90, 0.95)";
            ctx.lineWidth = Math.max(0.5, r * 0.05);
            ctx.lineCap = "round";
            for (const dec of [-0.55, 0.55]) {
                const a = s.cap + dec;
                const bx = Math.cos(a) * r, by = Math.sin(a) * r;
                const tx = Math.cos(a + dec * 0.25) * r * 1.55, ty = Math.sin(a + dec * 0.25) * r * 1.55;
                ctx.beginPath(); ctx.moveTo(bx, by);
                ctx.quadraticCurveTo((bx + tx) / 2 + Math.sin(c.age * 0.1) * r * 0.05, (by + ty) / 2, tx, ty);
                ctx.stroke();
                ctx.beginPath(); ctx.arc(tx, ty, r * 0.06, 0, Math.PI * 2); ctx.fill();
            }
        }
        // 'vitesseMax' : le flagelle est dessiné derrière le corps (voir _dessinerDetaille)
    },

    // --- Les trois stades de phagocytose (repère local : origine au centre, rayon r) ---
    _bouche(ctx, c, r, cap, stade) {
        ctx.save();
        ctx.rotate(cap);
        ctx.fillStyle = "rgba(25, 10, 5, 0.75)";
        ctx.beginPath(); ctx.ellipse(r * 0.78, 0, r * 0.17, r * (stade === 1 ? 0.24 : 0.34), 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(245, 220, 170, 0.95)";
        ctx.lineWidth = Math.max(0.4, r * 0.06);
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.ellipse(r * 0.78, 0, r * 0.21, r * (stade === 1 ? 0.29 : 0.4), 0, Math.PI * 0.45, Math.PI * 1.55); ctx.stroke();
        if (stade === 1) {   // cils balayeurs du charognard
            for (let i = -2; i <= 2; i++) {
                const a = i * 0.22, ondule = Math.sin(c.age * 0.25 + i) * 0.1;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                ctx.lineTo(Math.cos(a + ondule) * r * 1.28, Math.sin(a + ondule) * r * 1.28);
                ctx.stroke();
            }
        }
        ctx.restore();
    },

    _pseudopodes(ctx, c, r, s) {
        const souffle = Math.sin(c.age * 0.08) * 0.08;
        ctx.save();
        ctx.rotate(s.cap);
        ctx.fillStyle = this._teinte(s.rgb, 0.15, 0.85);
        ctx.strokeStyle = this._teinte(s.rgb, 0.55, 0.8);
        ctx.lineWidth = Math.max(0.5, r * 0.06);
        for (const cote of [-1, 1]) {   // deux bras souples qui se referment vers l'avant
            ctx.beginPath();
            ctx.moveTo(r * 0.25, cote * r * 0.9);
            ctx.bezierCurveTo(r * 1.1, cote * r * (1.45 + souffle), r * 1.85, cote * r * (0.8 + souffle), r * 1.5, cote * r * (0.22 + souffle));
            ctx.bezierCurveTo(r * 1.35, cote * r * 0.6, r * 1.05, cote * r * 0.65, r * 0.85, cote * r * 0.45);
            ctx.closePath();
            ctx.fill(); ctx.stroke();
        }
        ctx.restore();
    },

    _pointes(ctx, c, r, rgb, n) {
        ctx.fillStyle = this._teinte(rgb, 0.1, 0.95);
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + c.age * 0.004;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a - 0.17) * r * 0.95, Math.sin(a - 0.17) * r * 0.95);
            ctx.lineTo(Math.cos(a) * r * 1.38, Math.sin(a) * r * 1.38);
            ctx.lineTo(Math.cos(a + 0.17) * r * 0.95, Math.sin(a + 0.17) * r * 0.95);
            ctx.closePath();
            ctx.fill();
        }
    },

    _crocs(ctx, r, cap) {
        ctx.save();
        ctx.rotate(cap);
        ctx.fillStyle = "rgba(30, 0, 0, 0.8)";
        ctx.beginPath(); ctx.moveTo(r, -r * 0.45); ctx.lineTo(r * 0.45, 0); ctx.lineTo(r, r * 0.45); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255, 250, 235, 0.97)";
        for (const cote of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(r * 0.92, cote * r * 0.45);
            ctx.quadraticCurveTo(r * 1.65, cote * r * 0.5, r * 1.55, cote * r * 0.04);
            ctx.quadraticCurveTo(r * 1.3, cote * r * 0.26, r * 0.85, cote * r * 0.2);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    },

    /** Vue dézoomée : une silhouette par stade (encoche, deux lobes, étoile cernée de blanc). */
    _silhouettePhagocyte(ctx, cellule, stade) {
        const s = this._style(cellule);
        this._mettreAJourCap(cellule, s);
        const r = cellule.tailleActuelle;
        ctx.save();
        ctx.translate(cellule.x, cellule.y);
        if (stade === 1) {
            ctx.rotate(s.cap);
            ctx.fillStyle = "rgba(25, 10, 5, 0.85)";
            ctx.strokeStyle = "rgb(245, 220, 170)";
            ctx.lineWidth = Math.max(0.6, r * 0.14);
            ctx.beginPath(); ctx.arc(r * 0.68, 0, r * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else if (stade === 2) {
            ctx.fillStyle = this._teinte(s.rgb, 0.25);
            for (const cote of [-0.62, 0.62]) {
                ctx.beginPath(); ctx.arc(Math.cos(s.cap + cote) * r * 1.15, Math.sin(s.cap + cote) * r * 1.15, r * 0.42, 0, Math.PI * 2); ctx.fill();
            }
        } else {
            this._pointes(ctx, cellule, r * 1.08, s.rgb, 6);
            ctx.strokeStyle = "white";
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
    },

    // --- Les trois stades du flagelle (repère local : origine au centre, rayon r) ---
    _cils(ctx, c, r) {
        ctx.strokeStyle = "rgba(215, 240, 255, 0.75)";
        ctx.lineWidth = Math.max(0.35, r * 0.05);
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2, o = Math.sin(c.age * 0.3 + i * 1.4) * 0.14;
            ctx.moveTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98);
            ctx.lineTo(Math.cos(a + o) * r * 1.3, Math.sin(a + o) * r * 1.3);
        }
        ctx.stroke();
    },

    _flagelle(ctx, c, r, s, ecart, longueur) {
        ctx.save();
        ctx.rotate(s.cap + Math.PI + ecart);
        ctx.strokeStyle = this._teinte(s.rgb, 0.45, 0.9);
        ctx.lineWidth = Math.max(0.5, r * 0.1);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(r * 0.9, 0);
        for (let i = 1; i <= 12; i++) {
            const t = i / 12;
            ctx.lineTo(r * (0.9 + t * (longueur - 0.9)), Math.sin(t * 8 - c.age * 0.3 + ecart * 5) * r * 0.32 * t);
        }
        ctx.stroke();
        ctx.restore();
    },

    /** Vue dézoomée : couronne de points (cils), une queue (nage au hasard), deux queues (nage dirigée). */
    _silhouetteFlagelle(ctx, cellule, nage) {
        const s = this._style(cellule);
        this._mettreAJourCap(cellule, s);
        const r = cellule.tailleActuelle;
        ctx.save();
        ctx.translate(cellule.x, cellule.y);
        ctx.fillStyle = ctx.strokeStyle = "rgba(215, 240, 255, 0.85)";
        ctx.lineWidth = Math.max(0.6, r * 0.18);
        if (nage === 1) {
            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * Math.PI * 2;
                ctx.fillRect(Math.cos(a) * r * 1.3 - r * 0.1, Math.sin(a) * r * 1.3 - r * 0.1, r * 0.2, r * 0.2);
            }
        } else {
            ctx.beginPath();
            for (const ecart of (nage === 2 ? [0] : [-0.45, 0.45])) {
                const a = s.cap + Math.PI + ecart;
                ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                ctx.lineTo(Math.cos(a) * r * 2.2, Math.sin(a) * r * 2.2);
            }
            ctx.stroke();
        }
        ctx.restore();
    },

    _dessinerDetaille(ctx, cellule, celluleSuivie) {
        const s = this._style(cellule);
        this._mettreAJourCap(cellule, s);
        const r = cellule.tailleActuelle;
        const adn = cellule.adn;
        const rgb = s.rgb;

        ctx.save();
        ctx.translate(cellule.x, cellule.y);

        // Halo rouge quand la cellule souffre (intégrité basse)
        const integ = cellule.integrite === undefined ? 1 : cellule.integrite;
        if (integ < 0.7) {
            const g = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.7);
            g.addColorStop(0, `rgba(255, 60, 40, ${(0.7 - integ) * 0.8})`);
            g.addColorStop(1, "rgba(255, 60, 40, 0)");
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2); ctx.fill();
        }

        // Flagelle selon son stade : derrière le corps
        const nage = stadeFlagelle(adn);
        if (nage === 1) this._cils(ctx, cellule, r);
        if (nage === 2) this._flagelle(ctx, cellule, r, s, 0, 2.6);
        if (nage === 3) for (const ecart of [-0.45, 0.45]) this._flagelle(ctx, cellule, r, s, ecart, 2.6 + Math.min(2, adn.vitesseMax) * 0.5);


        // Appendices du phagocyte, derrière la membrane : pseudopodes (gobeur) ou pointes (chasseur)
        const stade = stadePhagocytose(adn);
        if (stade === 2) this._pseudopodes(ctx, cellule, r, s);
        if (stade === 3) this._pointes(ctx, cellule, r, rgb, 9);

        // Corps : dégradé radial (centre clair, bord sombre)
        // (le dégradé est mis en cache sur la cellule : il ne change que si la taille bouge sensiblement)
        if (!s.degrade || Math.abs(s.degradeR - r) > 0.3) {
            const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
            g.addColorStop(0,   this._teinte(rgb, 0.45, 0.95));
            g.addColorStop(0.7, this._teinte(rgb, 0, 0.92));
            g.addColorStop(1,   this._teinte(rgb, -0.5, 0.95));
            s.degrade = g; s.degradeR = r;
        }
        ctx.fillStyle = s.degrade;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();

        // Noyau
        const nx = -r * 0.08, ny = r * 0.06;
        ctx.fillStyle = this._teinte(rgb, -0.55, 0.75);
        ctx.strokeStyle = this._teinte(rgb, 0.5, 0.5);
        ctx.lineWidth = Math.max(0.4, r * 0.03);
        ctx.beginPath(); ctx.arc(nx, ny, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = this._teinte(rgb, 0.6, 0.8);
        ctx.beginPath(); ctx.arc(nx + r * 0.05, ny - r * 0.04, r * 0.1, 0, Math.PI * 2); ctx.fill();

        // Organites (selon l'ADN)
        pourChaqueOrganeActif(adn, (organe, nom) => {
            const dessin = this.dessinOrganesDetail[nom];
            if (dessin) dessin(ctx, cellule, r, s);
        });

        // Bouche (charognard, gobeur) ou crocs (chasseur), face à la cible
        if (stade === 1 || stade === 2) this._bouche(ctx, cellule, r, s.cap, stade);
        if (stade === 3) this._crocs(ctx, r, s.cap);

        // Vacuole digestive
        const digestionProie = cellule.dureeDigestion > 0;
        const digestionSedi  = cellule.dureeAbsorption > 0;
        if (digestionProie || digestionSedi) {
            const pulse = 1 + Math.sin(cellule.age * 0.15) * 0.08;
            ctx.fillStyle = digestionProie ? "rgba(90, 20, 25, 0.8)" : "rgba(130, 100, 55, 0.75)";
            ctx.beginPath(); ctx.arc(r * 0.38, r * 0.32, r * 0.26 * pulse, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
            ctx.beginPath(); ctx.arc(r * 0.32, r * 0.25, r * 0.06, 0, Math.PI * 2); ctx.fill();
        }

        // Membrane
        ctx.strokeStyle = this._teinte(rgb, 0.55, 0.8);
        ctx.lineWidth = Math.max(0.7, r * 0.09);
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();

        // Engloutissement en cours : anneau pulsé
        if (cellule.engloutissement) {
            ctx.strokeStyle = `rgba(255, 90, 90, ${0.55 + Math.sin(cellule.age * 0.5) * 0.3})`;
            ctx.lineWidth = Math.max(0.8, r * 0.1);
            ctx.beginPath(); ctx.arc(0, 0, r * (1.3 + Math.sin(cellule.age * 0.5) * 0.08), 0, Math.PI * 2); ctx.stroke();
        }

        ctx.restore();

        if (celluleSuivie === cellule) this.dessinerDebug(ctx, cellule);
    },

    // Budget de rendu détaillé : au-delà de ce nombre de cellules visibles, tout passe en rendu simple
    // (le rendu détaillé coûte ~10x plus cher par cellule : dégradé, flagelles, organelles...)
    BUDGET_DETAIL: 300,
    detailAutorise: true,

    dessiner(ctx, cellule, celluleSuivie, zoom = 1) {
        if (this.detailAutorise && cellule.tailleActuelle * zoom >= this.SEUIL_DETAIL_PX) {
            this._dessinerDetaille(ctx, cellule, celluleSuivie);
        } else {
            this._dessinerSimple(ctx, cellule, celluleSuivie);
        }
    },

    _dessinerSimple(ctx, cellule, celluleSuivie) {
        ctx.fillStyle = (window.afficherMarqueur && cellule.adn.marqueur)
            ? `rgb(${Math.floor(cellule.adn.marqueur[0]*255)}, ${Math.floor(cellule.adn.marqueur[1]*255)}, ${Math.floor(cellule.adn.marqueur[2]*255)})`
            : this.couleurDe(cellule);
        ctx.beginPath();
        ctx.arc(cellule.x, cellule.y, cellule.tailleActuelle, 0, Math.PI * 2);
        ctx.fill();

        // Effets visuels propres à chaque organe actif : noyau d'absorption, anneau
        // vacuoles, anneau armure, œil... (voir dessinOrganes ci-dessus)
        pourChaqueOrganeActif(cellule.adn, (organe, nom) => {
            const dessin = this.dessinOrganes[nom];
            if (dessin) dessin(ctx, cellule);
        });

        const nage = stadeFlagelle(cellule.adn);
        if (nage) this._silhouetteFlagelle(ctx, cellule, nage);
        const stade = stadePhagocytose(cellule.adn);
        if (stade) this._silhouettePhagocyte(ctx, cellule, stade);

        // Infos de débogage (cellule suivie)
        if (celluleSuivie === cellule) {
            this.dessinerDebug(ctx, cellule);
        }
    },

    dessinerDebug(ctx, cellule) {
        ctx.save();

        // Cercle de sélection
        ctx.strokeStyle = "#4facfe";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cellule.x, cellule.y, cellule.tailleActuelle + 4, 0, Math.PI * 2);
        ctx.stroke();

        // Vecteur de mouvement vertical
        if (cellule.vitesseVerticaleCourante !== 0) {
            ctx.strokeStyle = "rgba(255, 0, 0, 0.6)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cellule.x, cellule.y);
            ctx.lineTo(cellule.x, cellule.y + cellule.vitesseVerticaleCourante * 10);
            ctx.stroke();
        }

        // Vision
        const porteeVision = cellule.porteeVisionMax();
        if (porteeVision > 0) {
            ctx.setLineDash([5, 8]);
            ctx.strokeStyle = "rgba(0, 255, 255, 0.4)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cellule.x, cellule.y, porteeVision, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // Portée d'odorat (chimioréception, indépendante de la lumière)
        const porteeOdorat = cellule.porteeOdorat();
        if (porteeOdorat > 0) {
            ctx.setLineDash([3, 6]);
            ctx.strokeStyle = "rgba(200, 140, 60, 0.4)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cellule.x, cellule.y, porteeOdorat, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // Rayon d'aspiration
        if (cellule.adn.peutAbsorber) {
            const rayonAspiration = cellule.calculRayonVortex();
            ctx.beginPath();
            ctx.arc(cellule.x, cellule.y, rayonAspiration, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 165, 0, 0.5)';
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 4]);
            ctx.stroke();

            ctx.fillStyle = 'rgba(255, 165, 0, 0.8)';
            ctx.font = '10px Arial';
            ctx.fillText("Rayon Aspiration", cellule.x + rayonAspiration + 2, cellule.y);
            ctx.setLineDash([]);
        }

        ctx.restore();

        // Afficher le type de cible actuelle
        if (cellule.cible) {
            ctx.fillStyle = 'white';
            ctx.font = '10px Arial';
            ctx.fillText(`Cible: ${cellule.cible.type}`, cellule.x - 20, cellule.y - cellule.tailleActuelle - 10);
        }
    }
};
