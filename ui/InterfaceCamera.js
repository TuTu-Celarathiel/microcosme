// ========================================
// InterfaceSimulation — caméra (déplacement, zoom, conversion écran → monde)
//
// Extension de la classe InterfaceSimulation (définie dans InterfaceSimulation.js) : mêmes champs, mêmes méthodes, simplement rangées ici.
// À charger APRÈS InterfaceSimulation.js.
// ========================================

const CAMERA_ZOOM_MAX = 8;

/** Convertit une position écran (pixels de la page) en coordonnées du monde, caméra comprise. */
InterfaceSimulation.prototype.ecranVersMonde = function(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (this.canvas.width / rect.width);
    const py = (clientY - rect.top) * (this.canvas.height / rect.height);
    return { x: this.camera.x + px / this.camera.zoom, y: this.camera.y + py / this.camera.zoom, px, py };
};

/** Garde la zone visible à l'intérieur du monde. */
InterfaceSimulation.prototype.limiterCamera = function() {
    const cam = this.camera;
    const W = this.env.mondeLargeur, H = this.env.mondeHauteur;
    cam.zoom = Math.max(1, Math.min(CAMERA_ZOOM_MAX, cam.zoom));
    cam.x = Math.max(0, Math.min(W - W / cam.zoom, cam.x));
    cam.y = Math.max(0, Math.min(H - H / cam.zoom, cam.y));
};

InterfaceSimulation.prototype.ecouterCamera = function() {
    const canvas = this.canvas;
    let glisse = null;

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const avant = this.ecranVersMonde(e.clientX, e.clientY);
        this.camera.zoom *= Math.pow(1.0015, -e.deltaY);
        this.camera.zoom = Math.max(1, Math.min(CAMERA_ZOOM_MAX, this.camera.zoom));
        // le point du monde sous le curseur reste sous le curseur
        this.camera.x = avant.x - avant.px / this.camera.zoom;
        this.camera.y = avant.y - avant.py / this.camera.zoom;
        this.limiterCamera();
        this.render();
    }, { passive: false });

    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || this.outil) return;   // avec un outil, glisser sert à l'outil
        this._aGlisse = false;   // un glisser terminé hors du canvas ne doit pas avaler le clic suivant
        glisse = { cx: e.clientX, cy: e.clientY, camX: this.camera.x, camY: this.camera.y, actif: false };
    });
    window.addEventListener('mousemove', (e) => {
        if (!glisse) return;
        const dx = e.clientX - glisse.cx, dy = e.clientY - glisse.cy;
        if (!glisse.actif && Math.hypot(dx, dy) < 5) return;
        glisse.actif = true;
        this._aGlisse = true;
        const rect = canvas.getBoundingClientRect();
        const k = (canvas.width / rect.width) / this.camera.zoom;
        this.camera.x = glisse.camX - dx * k;
        this.camera.y = glisse.camY - dy * k;
        this.limiterCamera();
        this.render();
    });
    window.addEventListener('mouseup', () => { glisse = null; });

    canvas.addEventListener('dblclick', () => {
        if (this.outil) return;
        this.camera.zoom = 1; this.camera.x = 0; this.camera.y = 0;
        this.render();
    });
};
