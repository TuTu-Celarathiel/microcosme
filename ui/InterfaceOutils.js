// ========================================
// InterfaceSimulation — outils du joueur (section « Outils » à gauche). À charger APRÈS InterfaceSimulation.js.
// Une seule case cochée à la fois ; aucune = la souris sélectionne les cellules et déplace la vue, comme avant.
// ========================================

const DOSE_MS = 100;   // bouton maintenu : une dose toutes les 100 ms

InterfaceSimulation.prototype.ecouterOutils = function() {
    this.outil = null;
    this.curseur = null;   // position de la souris dans le monde, outil actif
    const canvas = this.canvas, cases = [...document.querySelectorAll('.case-outil')], taille = document.getElementById('sliderZone');
    if (!cases.length || !taille) return;
    const rayon = () => Number(taille.value);
    let minuterie = null;

    const appliquer = () => {
        const p = this.curseur;
        if (!p) return;
        if (this.outil === 'sediments') this.env.semerSediments(p.x, p.y, rayon());
        else if (this.outil === 'azote') this.env.verserAzote(p.x, p.y, rayon());
        else if (this.outil === 'gomme') this.env.gommerOmbres(p.x, rayon());
        this.render();
    };
    const arreter = () => { clearInterval(minuterie); minuterie = null; };
    const viser = (e) => {
        if (!this.outil) return;
        this.curseur = this.ecranVersMonde(e.clientX, e.clientY);
        this.env.ombreSouris = this.outil === 'ombre' ? { x: this.curseur.x, rayon: rayon() } : null;
        this.render();
    };
    const quitter = () => { arreter(); this.curseur = null; this.env.ombreSouris = null; this.render(); };
    const choisir = (nom) => {
        quitter();
        this.outil = nom;
        for (const c of cases) c.checked = c.value === nom;
        canvas.style.cursor = nom ? 'crosshair' : '';
        canvas.style.touchAction = nom ? 'none' : '';   // au doigt : glisser utilise l'outil au lieu de faire défiler la page
        if (nom === 'azote') document.getElementById('btnCalqueAzote')?.click();   // pour voir ce qu'on verse
    };

    for (const c of cases) c.addEventListener('change', () => choisir(c.checked ? c.value : null));
    taille.addEventListener('input', () => { if (this.env.ombreSouris) this.env.ombreSouris.rayon = rayon(); this.render(); });
    canvas.addEventListener('pointermove', viser);
    canvas.addEventListener('pointerdown', (e) => {
        if (!this.outil || e.button !== 0) return;
        e.preventDefault();
        viser(e);
        if (this.outil === 'ombre') { this.env.ombresJoueur.push({ x: this.curseur.x, rayon: rayon() }); this.render(); return; }
        appliquer();
        arreter();
        minuterie = setInterval(appliquer, DOSE_MS);
    });
    window.addEventListener('pointerup', arreter);
    window.addEventListener('pointercancel', arreter);
    window.addEventListener('blur', arreter);
    canvas.addEventListener('pointerleave', quitter);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.outil) choisir(null); });
};

InterfaceSimulation.prototype.dessinerOutils = function(ctx, vue) {
    const env = this.env;
    const p = this.curseur, taille = document.getElementById('sliderZone');
    if (!this.outil || !p || this.outil === 'ombre' || !taille) return;
    const r = Number(taille.value);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 / vue.zoom;
    if (this.outil === 'gomme') {   // une colonne, comme les ombres qu'elle retire
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(p.x - r, 0, r * 2, env.mondeHauteur);
        ctx.setLineDash([8 / vue.zoom, 6 / vue.zoom]);
        ctx.strokeRect(p.x - r, 0, r * 2, env.mondeHauteur);
        ctx.restore();
        return;
    }
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
};
