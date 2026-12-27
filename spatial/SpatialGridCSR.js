// SpatialGridCSR.js — grille spatiale reconstruite à chaque frame (cellules : objets qui bougent tout le temps).
// Pour les objets lents (sédiments, cadavres) : voir SpatialGridIncremental.js.

// ============================================================================
// SpatialGridCSR — grille des CELLULES, reconstruite à chaque frame
// ----------------------------------------------------------------------------
// Principe : au début de chaque frame (Environnement.updateLogique), toutes les cellules sont rangées
// par case en un seul tri par comptage (O(n)) dans des tableaux plats : `items` (les objets, dans l'ordre
// des cases) et `sx`/`sy` (copies contiguës de leurs positions de ce moment). `start[c]..start[c+1]` délimite
// la case c, et les cases d'une même ligne sont contiguës : une requête parcourt donc une seule plage par
// ligne de cases, sans Map, sans tableau par case, sans déplacement incrémental.
//
// Une requête filtre d'abord sur les copies `sx`/`sy` (mémoire contiguë, aucun accès aux objets), et
// n'appelle le callback que pour les objets réellement dans le rayon. Les copies suivent les déplacements
// (suivre(), appelé après la mise à jour de chaque cellule), donc le filtre porte sur les positions actuelles.
// Seul le RANGEMENT par case reste celui du début de frame : une cellule n'étant déplacée que pendant sa propre
// mise à jour, l'écart avec sa case d'origine est au plus le plus grand déplacement déjà observé dans la frame
// (`marge`) ; la recherche élargit donc de `marge` le carré de cases qu'elle parcourt. Aucun objet du rayon n'est manqué.
//
// Différences avec SpatialGridIncremental :
//  - les naissances de la frame sont gardées à part (`nouveaux`, position lue en direct) jusqu'à la prochaine reconstruction ;
//  - il n'y a pas de remove() : la reconstruction repart de la liste des cellules vivantes ;
//  - pas d'update() : suivre() note les déplacements ;
//  - forEachNearbyObject appelle le callback pour les objets situés dans le rayon (disque), pas dans le carré
//    de cases qui l'entoure (le rayon est obligatoire).
// ============================================================================
class SpatialGridCSR {
    constructor(width, height, cellSize = 50) {
        this.cellSize = cellSize;
        this.width = width;
        this.height = height;
        this.nbCasesX = Math.ceil(width / cellSize);
        this.nbCasesY = Math.ceil(height / cellSize);
        this.totalCells = this.nbCasesX * this.nbCasesY;

        this.start = new Int32Array(this.totalCells + 1);     // début de chaque case dans `items`
        this.curseur = new Int32Array(this.totalCells);       // position d'écriture pendant le tri
        this.largeurs = new Float64Array(this.totalCells);    // somme des diamètres (2 × taille) par case : largeur d'ombre projetée (ombrage)

        this.items = [];                                      // objets rangés par case
        this.sx = new Float64Array(0);                        // positions au moment de la reconstruction, même ordre
        this.sy = new Float64Array(0);
        this.sr = new Float64Array(0);                        // tailles (tailleActuelle), même ordre : sert aux collisions
        this.srMax = 0;                                       // majorant des tailles rangées
        this.slotDe = new Int32Array(0);                      // indice dans la liste d'origine -> position dans items/sx/sy
        this._caseDe = new Int32Array(0);                     // tampons du tri (ordre de la liste d'origine)
        this._px = new Float64Array(0);
        this._py = new Float64Array(0);
        this._pr = new Float64Array(0);
        this.n = 0;                                           // nombre d'objets rangés dans `items`

        this.nouveaux = [];                                   // insérés depuis la reconstruction (position lue en direct)
        this.marge = 0;                                       // plus grand déplacement d'une cellule depuis la reconstruction

        this.stats = { totalObjects: 0 };   // nombre d'objets présents (contrôle de cohérence avec la liste du monde)
    }

    getIndex(x, y) {
        const cellX = (x < 0 ? 0 : x >= this.width ? this.nbCasesX - 1 : x / this.cellSize) | 0;
        const cellY = (y < 0 ? 0 : y >= this.height ? this.nbCasesY - 1 : y / this.cellSize) | 0;
        return cellY * this.nbCasesX + cellX;
    }

    _agrandir(n) {
        const cap = Math.max(n, 1024, (this.sx.length * 1.5) | 0);
        this.sx = new Float64Array(cap);
        this.sy = new Float64Array(cap);
        this.sr = new Float64Array(cap);
        this._pr = new Float64Array(cap);
        this.slotDe = new Int32Array(cap);
        this._caseDe = new Int32Array(cap);
        this._px = new Float64Array(cap);
        this._py = new Float64Array(cap);
    }

    /** Range toutes les cellules de `liste` par case (tri par comptage). À appeler une fois par frame. */
    reconstruire(liste) {
        const n = liste.length;
        if (n > this.sx.length) this._agrandir(n);
        const start = this.start, curseur = this.curseur, caseDe = this._caseDe, px = this._px, py = this._py, pr = this._pr;
        let srMax = 0;
        const total = this.totalCells, nx = this.nbCasesX, ny = this.nbCasesY;
        const cs = this.cellSize, w = this.width, h = this.height;

        start.fill(0);
        for (let i = 0; i < n; i++) {
            const o = liste[i];
            const x = o.x, y = o.y;
            const cx = (x < 0 ? 0 : x >= w ? nx - 1 : x / cs) | 0;
            const cy = (y < 0 ? 0 : y >= h ? ny - 1 : y / cs) | 0;
            const c = cy * nx + cx;
            const r = o.tailleActuelle;
            caseDe[i] = c; px[i] = x; py[i] = y; pr[i] = r;
            if (r > srMax) srMax = r;
            start[c + 1]++;
        }
        for (let c = 0; c < total; c++) start[c + 1] += start[c];
        curseur.set(start.subarray(0, total));

        const items = this.items, sx = this.sx, sy = this.sy, sr = this.sr, slotDe = this.slotDe;
        for (let i = items.length; i < n; i++) items.push(null);          // tableau toujours plein (pas de trous)
        for (let i = 0; i < n; i++) {
            const k = curseur[caseDe[i]]++;
            items[k] = liste[i]; sx[k] = px[i]; sy[k] = py[i]; sr[k] = pr[i];
            slotDe[i] = k;
        }
        for (let i = n; i < this.n; i++) items[i] = null;                 // ne retient pas les cellules disparues
        this.n = n;
        this.nouveaux.length = 0;
        this.marge = 0;
        this.srMax = srMax;
        this.stats.totalObjects = n;
    }

    /**
     * À appeler après la mise à jour de la cellule d'indice `i` dans la liste donnée à reconstruire() :
     * (x, y) est sa position actuelle, `taille` sa taille actuelle, (dx, dy) son déplacement depuis le début de la frame.
     */
    suivre(i, x, y, taille, dx, dy) {
        const k = this.slotDe[i];
        this.sx[k] = x; this.sy[k] = y; this.sr[k] = taille;
        if (taille > this.srMax) this.srMax = taille;
        if (dx !== 0 || dy !== 0) {
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d > this.marge) this.marge = d;
        }
    }

    /** Ajoute un objet (naissance) : visible tout de suite, rangé par case à la prochaine reconstruction. */
    insert(object) {
        this.nouveaux.push(object);
        this.stats.totalObjects++;
    }

    clear() {
        this.start.fill(0);
        for (let i = 0; i < this.n; i++) this.items[i] = null;
        this.n = 0;
        this.nouveaux.length = 0;
        this.marge = 0;
        this.stats.totalObjects = 0;
    }

    /**
     * Appelle callback(objet) pour chaque objet à moins de `rayon` du point (x, y), position actuelle.
     * Le callback peut renvoyer false pour arrêter la recherche.
     */
    forEachNearbyObject(x, y, callback, rayon) {
        const r = rayon + 1e-6;
        const r2 = r * r;
        const rc = r + this.marge;                 // les cases sont celles du début de frame : on élargit de la marge
        const nx = this.nbCasesX, ny = this.nbCasesY, cs = this.cellSize;

        // Cases touchées par le carré [x ± rc] × [y ± rc] (même écrêtage que getIndex)
        const xlo = x - rc, xhi = x + rc, ylo = y - rc, yhi = y + rc;
        const cx0 = (xlo <= 0 ? 0 : xlo >= this.width ? nx - 1 : xlo / cs) | 0;
        const cx1 = (xhi <= 0 ? 0 : xhi >= this.width ? nx - 1 : xhi / cs) | 0;
        const cy0 = (ylo <= 0 ? 0 : ylo >= this.height ? ny - 1 : ylo / cs) | 0;
        const cy1 = (yhi <= 0 ? 0 : yhi >= this.height ? ny - 1 : yhi / cs) | 0;

        const start = this.start, sx = this.sx, sy = this.sy, items = this.items;
        for (let cy = cy0; cy <= cy1; cy++) {
            // Les cases cx0..cx1 d'une ligne sont contiguës dans `items`
            const fin = start[cy * nx + cx1 + 1];
            for (let k = start[cy * nx + cx0]; k < fin; k++) {
                const dx = sx[k] - x, dy = sy[k] - y;
                if (dx * dx + dy * dy <= r2 && callback(items[k]) === false) return;
            }
        }

        const nv = this.nouveaux;
        if (nv.length > 0) {
            for (let i = 0; i < nv.length; i++) {
                const o = nv[i];
                const dx = o.x - x, dy = o.y - y;
                if (dx * dx + dy * dy <= r2 && callback(o) === false) return;
            }
        }
    }

    /**
     * Collisions : appelle callback(objet) pour chaque objet dont le disque (rayon = sa taille) touche le disque
     * de rayon `rayonPropre` centré en (x, y), c'est-à-dire distance < rayonPropre + taille de l'objet.
     * Ne dépend d'aucun rayon maximal supposé : le rayon de recherche est le majorant des tailles rangées (srMax).
     * Le callback peut renvoyer false pour arrêter la recherche.
     */
    forEachEnContact(x, y, rayonPropre, callback) {
        const rc = rayonPropre + this.srMax + this.marge + 1e-6;
        const nx = this.nbCasesX, ny = this.nbCasesY, cs = this.cellSize;
        const xlo = x - rc, xhi = x + rc, ylo = y - rc, yhi = y + rc;
        const cx0 = (xlo <= 0 ? 0 : xlo >= this.width ? nx - 1 : xlo / cs) | 0;
        const cx1 = (xhi <= 0 ? 0 : xhi >= this.width ? nx - 1 : xhi / cs) | 0;
        const cy0 = (ylo <= 0 ? 0 : ylo >= this.height ? ny - 1 : ylo / cs) | 0;
        const cy1 = (yhi <= 0 ? 0 : yhi >= this.height ? ny - 1 : yhi / cs) | 0;

        const start = this.start, sx = this.sx, sy = this.sy, sr = this.sr, items = this.items;
        for (let cy = cy0; cy <= cy1; cy++) {
            const fin = start[cy * nx + cx1 + 1];
            for (let k = start[cy * nx + cx0]; k < fin; k++) {
                const dx = sx[k] - x, dy = sy[k] - y;
                const rr = rayonPropre + sr[k] + 1e-9;
                if (dx * dx + dy * dy <= rr * rr && callback(items[k]) === false) return;
            }
        }

        const nv = this.nouveaux;
        for (let i = 0; i < nv.length; i++) {
            const o = nv[i];
            const dx = o.x - x, dy = o.y - y;
            const rr = rayonPropre + o.tailleActuelle + 1e-9;
            if (dx * dx + dy * dy <= rr * rr && callback(o) === false) return;
        }
    }

    /**
     * Largeur d'ombre portée dans chaque case (ombrage). Un objet de rayon r masque une largeur 2r ; cette largeur est
     * répartie sur toutes les colonnes que le disque recouvre réellement (au prorata du recouvrement), et non plus
     * entièrement dans la colonne de son centre. La somme est conservée (= 2r). La ligne reste celle du centre.
     * Tableau réutilisé.
     */
    calculerLargeurs(liste) {
        const w = this.largeurs;
        w.fill(0);
        const cs = this.cellSize, nx = this.nbCasesX;
        for (let i = 0; i < liste.length; i++) {
            const o = liste[i];
            if (o.vivante === false) continue;   // morte pendant la frame, pas encore retirée de la liste : elle ne fait plus d'ombre
            const r = o.tailleActuelle;
            const ligne = this.getIndex(o.x, o.y) - (this.getIndex(o.x, o.y) % nx);   // début de la ligne du centre
            const x0 = o.x - r, x1 = o.x + r;
            if (x1 <= 0) { w[ligne] += 2 * r; continue; }                  // hors du monde : la largeur est comptée dans la case du bord
            if (x0 >= this.width) { w[ligne + nx - 1] += 2 * r; continue; }
            const c0 = Math.max(0, Math.floor(x0 / cs));
            const c1 = Math.min(nx - 1, Math.floor(x1 / cs));
            for (let c = c0; c <= c1; c++) {
                const recouvrement = Math.min(x1, (c + 1) * cs) - Math.max(x0, c * cs);
                if (recouvrement > 0) w[ligne + c] += recouvrement;
            }
        }
        return w;
    }

    /** Tous les objets de la grille (tests, diagnostics). */
    objets() {
        return this.items.slice(0, this.n).concat(this.nouveaux);
    }
}
