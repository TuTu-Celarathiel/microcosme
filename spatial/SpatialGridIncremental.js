// SpatialGridIncremental.js — grille spatiale à mise à jour incrémentale (sédiments, cadavres : objets qui bougent peu).
// Pour les cellules (qui bougent à chaque frame) : voir SpatialGridCSR.js.
class SpatialGridIncremental {
    constructor(width, height, cellSize = 50) {
        this.cellSize = cellSize;
        this.width = width;
        this.height = height;
        
        this.nbCasesX = Math.ceil(width / cellSize);
        this.nbCasesY = Math.ceil(height / cellSize);
        this.totalCells = this.nbCasesX * this.nbCasesY;
        
        // Grille principale
        this.grid = new Array(this.totalCells);
        for (let i = 0; i < this.totalCells; i++) {
            this.grid[i] = [];
        }
        
        // Map objet -> index de case, pour retrouver sa case précédente en O(1)
        this.objectToIndex = new Map();       // Map pour recherche rapide
        // Map objet -> position DANS sa case : permet un vrai swap-and-pop O(1) sans indexOf.
        // Simple accélérateur : si une entrée est absente ou périmée (ex. grille remplie directement
        // par EnregistreurRestauration.js à la restauration d'un snapshot), on retombe sur indexOf.
        this.objectToSlot = new Map();
        
        // Statistiques de performance
        this.stats = { totalObjects: 0 };   // nombre d'objets présents (contrôle de cohérence avec la liste du monde)
    }
    
    getIndex(x, y) {
        // Sans Math.floor (troncature par |0)
        const cellX = (x < 0 ? 0 : x >= this.width ? this.nbCasesX - 1 : x / this.cellSize) | 0;
        const cellY = (y < 0 ? 0 : y >= this.height ? this.nbCasesY - 1 : y / this.cellSize) | 0;
        return cellY * this.nbCasesX + cellX;
    }
    
    // Ajoute l'objet en fin de case et mémorise sa position.
    _ajouterACase(index, object) {
        const cell = this.grid[index];
        this.objectToSlot.set(object, cell.length);
        cell.push(object);
    }
    
    // Retire l'objet d'une case par swap-and-pop. O(1) tant que la position mémorisée est valide ;
    // sinon (entrée absente/périmée) recherche linéaire dans cette seule case.
    _retirerDeCase(index, object) {
        const cell = this.grid[index];
        let pos = this.objectToSlot.get(object);
        if (pos === undefined || cell[pos] !== object) pos = cell.indexOf(object);
        if (pos > -1) {
            const dernier = cell.pop();
            if (dernier !== object) {
                cell[pos] = dernier;
                this.objectToSlot.set(dernier, pos);
            }
        }
        this.objectToSlot.delete(object);
    }
    
    // Méthode principale de mise à jour
    update(object, x, y) {
        const newIndex = this.getIndex(x, y);
        const previousIndex = this.objectToIndex.get(object);
        
        if (previousIndex === undefined) {
            // Nouvel objet
            this._ajouterACase(newIndex, object);
            this.objectToIndex.set(object, newIndex);
            this.stats.totalObjects++;
        } else if (previousIndex !== newIndex) {
            // Objet déplacé
            // Retirer de l'ancienne case
            this._retirerDeCase(previousIndex, object);
            
            // Ajouter à la nouvelle case
            this._ajouterACase(newIndex, object);
            this.objectToIndex.set(object, newIndex);
        }
        // Si même index, rien à faire
    }
    
    // Pour les insertions initiales
    insert(object, x, y) {
        const index = this.getIndex(x, y);
        this._ajouterACase(index, object);
        this.objectToIndex.set(object, index);
        this.stats.totalObjects++;
    }
    
    // Pour les suppressions (cellules mortes)
    remove(object) {
        const index = this.objectToIndex.get(object);
        if (index !== undefined) {
            this._retirerDeCase(index, object);
            this.objectToIndex.delete(object);
            this.stats.totalObjects--;
        }
    }
    
    // Vider complètement (pour reset)
    clear() {
        for (let i = 0; i < this.totalCells; i++) {
            this.grid[i].length = 0;
        }
        this.objectToIndex.clear();
        this.objectToSlot.clear();
        this.stats.totalObjects = 0;
    }
    
    // Appelle callback(objet) pour tous les objets des cases touchées par le carré de côté 2 × rayon.
    // Le callback reçoit aussi des objets plus lointains : à lui de filtrer sur la distance. Il peut renvoyer false pour s'arrêter.
    forEachNearbyObject(x, y, callback, rayon) {
        const min = this.getIndex(x - rayon, y - rayon);
        const max = this.getIndex(x + rayon, y + rayon);
        const nx = this.nbCasesX;
        const cy1 = (max / nx) | 0, cx1 = max % nx;
        for (let cy = (min / nx) | 0; cy <= cy1; cy++) {
            for (let cx = min % nx; cx <= cx1; cx++) {
                const objets = this.grid[cy * nx + cx];
                for (let j = 0; j < objets.length; j++) {
                    if (callback(objets[j]) === false) return;
                }
            }
        }
    }
}
