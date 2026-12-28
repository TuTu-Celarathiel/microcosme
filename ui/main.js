window.afficherMarqueur = false;

function toggleModeVisu() {
    window.afficherMarqueur = !window.afficherMarqueur;
    const btn = document.getElementById('btnModeVisu');
    btn.textContent = window.afficherMarqueur ? '🔬 Voir les gènes' : '🧬 Voir les lignées';
    btn.classList.toggle('btn-lignees-actif', window.afficherMarqueur);
}

window.addEventListener('DOMContentLoaded', () => {
    const monde = new Environnement();                           // la simulation (sans affichage)
    const ui = new InterfaceSimulation(monde, 'ecosysteme');      // l'affichage et les curseurs
    window.environnement = monde;                                 // pratique pour déboguer depuis la console
    window.ui = ui;
    ui.demarrer();
    initialiserControles(ui);

    // Écran de lancement : au chargement, on choisit son monde (le monde reste en pause derrière)
    const lancement = new InterfaceLancement(ui, { definirPause: window.definirPause });
    window.lancement = lancement;
    document.getElementById('btnNouveauMonde').addEventListener('click', () => lancement.ouvrir(false));
    lancement.ouvrir(true);
});

function initialiserControles(ui) {
    const env = ui.env;
    const btnPausePlay = document.getElementById('btnPausePlay');
    const btnCharger = document.getElementById('btnCharger');
    const inputFichier = document.getElementById('inputFichier');
    const btnOptions = document.getElementById('btnOptions');
    const modalOptions = document.getElementById('modalOptions');
    const btnFermerOptions = document.getElementById('btnFermerOptions');
    const checkPasDeSediment = document.getElementById('checkPasDeSedimentMort');

    const dotEtat = document.getElementById('dotEtat');
    // Met la simulation en pause ou la relance, et met le bouton et le voyant à jour
    window.definirPause = (etat) => {
        if (!etat && ui.pont?.enPanne) return;   // voir PontWorker.panne
        ui.enPause = etat;
        btnPausePlay.textContent = ui.enPause ? "▶ Play" : "⏸ Pause";
        btnPausePlay.classList.toggle('btn-primary-pause', ui.enPause);
        if (dotEtat) dotEtat.classList.toggle('brand-dot-pause', ui.enPause);
    };
    btnPausePlay.addEventListener('click', () => window.definirPause(!ui.enPause));

    // Chargement d'un snapshot : le même sélecteur de fichier sert au bouton du haut et à l'écran de lancement.
    // Depuis l'écran de lancement, on le ferme une fois le fichier accepté (le monde chargé démarre en pause) ; refusé, il reste ouvert.
    let apresChargement = null;
    btnCharger.addEventListener('click', () => { apresChargement = null; inputFichier.click(); });
    const btnChargerLancement = document.getElementById('btnChargerLancement');
    if (btnChargerLancement) btnChargerLancement.addEventListener('click', () => {
        apresChargement = () => {
            if (!window.lancement) return;
            window.lancement.appliquerEnregistrement();
            window.lancement.fermer();
        };
        inputFichier.click();
    });
    inputFichier.addEventListener('change', (e) => {
        const fichier = e.target.files[0];
        if (!fichier) return;
        const suite = apresChargement; apresChargement = null;
        const reader = new FileReader();
        reader.onload = (event) => {
            let contenu;
            try { contenu = JSON.parse(event.target.result); }
            catch (err) { alert("Erreur : Fichier JSON invalide."); return; }
            const charge = ui.chargerSnapshot(contenu);   // affiche lui-même la raison d'un refus
            if (charge && suite) suite();
        };
        reader.readAsText(fichier);
        e.target.value = '';   // permet de recharger le même fichier (sinon « change » ne se redéclenche pas)
    });

    btnOptions.addEventListener('click', () => modalOptions.hidden = false);
    btnFermerOptions.addEventListener('click', () => modalOptions.hidden = true);
    modalOptions.addEventListener('click', (e) => {
        if (e.target === modalOptions) modalOptions.hidden = true;
    });
    checkPasDeSediment.addEventListener('change', (e) => {
        env.options.pasDeSedimentMort = e.target.checked;
    });

    // Graine du monde : rejouer une graine précise, ou repartir sur une graine aléatoire (affichée, donc rejouable)
    const champGraine = document.getElementById('champGraine');
    const btnGraineRejouer = document.getElementById('btnGraineRejouer');
    const btnGraineAleatoire = document.getElementById('btnGraineAleatoire');
    btnGraineRejouer.addEventListener('click', () => {
        const v = champGraine.value.trim();
        if (v === '' || !Number.isFinite(+v) || +v < 0 || +v > 4294967295) {
            alert("La graine doit être un entier entre 0 et 4 294 967 295.");
            return;
        }
        ui.nouveauMonde(+v);
        modalOptions.hidden = true;
    });
    btnGraineAleatoire.addEventListener('click', () => {
        ui.nouveauMonde(null);
        modalOptions.hidden = true;
    });

    initialiserToggleLumiere(env);
    initialiserCurseurLumiere();
    initialiserToggleSediment(env);
}

// ----------------------------------------
// Curseur de luminosité : la barre prend la couleur de la lumière globale
// (indigo la nuit → cyan → jaune au plein jour → blanc chaud au-delà de 150 %).
// La position du curseur est déjà la lumière réelle : en mode manuel c'est le réglage,
// en cycle jour/nuit c'est la lumière du moment (voir initialiserToggleLumiere).
// ----------------------------------------
function initialiserCurseurLumiere() {
    const slider = document.getElementById('sliderLumiere');
    const valeur = document.getElementById('valeurLumiere');
    if (!slider) return;

    let dernier = null;
    const actualiser = () => {
        const pct = Math.max(0, Math.min(200, parseFloat(slider.value) || 0));
        if (pct === dernier) return;
        dernier = pct;
        const couleur = couleurLumiere(pct);
        slider.style.setProperty('--lum-color', couleur);
        slider.style.setProperty('--fill', (pct / 2) + '%');
        if (valeur) valeur.style.color = couleurLumiere(pct, 0.45);
    };

    slider.addEventListener('input', actualiser);
    // Le curseur est aussi déplacé par le code (cycle auto, snapshot chargé, écran de lancement) sans événement « input »
    setInterval(actualiser, 100);
    actualiser();
}

// ----------------------------------------
// Toggle Manuel / Cycle jour-nuit
// ----------------------------------------
function initialiserToggleLumiere(env) {
    const btnManuel = document.getElementById('btnLumiereManuel');
    const btnAuto = document.getElementById('btnLumiereAuto');
    const indicateur = document.getElementById('indicateurJourNuit');
    const sliderLumiere = document.getElementById('sliderLumiere');
    const labelLumiere = document.getElementById('valeurLumiere');

    function pourcentagePic() {
        // Ramène lumierePic sur la même échelle 0-200% que le slider manuel
        return Math.round((env.lumierePic / CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE) * 100);
    }

    function setModeLumiere(mode) {
        env.modeLumiere = mode;
        btnManuel.classList.toggle('actif', mode === 'manuel');
        btnAuto.classList.toggle('actif', mode === 'auto');
        indicateur.style.display = mode === 'auto' ? 'inline' : 'none';
        sliderLumiere.classList.toggle('lumiere-auto', mode === 'auto');

        if (mode === 'manuel') {
            // En revenant au manuel, le slider retrouve la position du pic défini
            // (lumierePic n'a jamais changé pendant le cycle auto, donc rien n'est perdu)
            const pct = pourcentagePic();
            sliderLumiere.value = pct;
            labelLumiere.textContent = pct + "%";
        }
    }

    btnManuel.addEventListener('click', () => setModeLumiere('manuel'));
    btnAuto.addEventListener('click', () => setModeLumiere('auto'));

    // Rafraîchit l'icône ☀️/🌙 ET fait bouger le slider en direct en mode auto
    // (le slider devient un indicateur visuel du cycle, pas un contrôle actif)
    // Tant que l'utilisateur tient le curseur, on ne le réécrit pas (sinon il se bat contre la main)
    let glisse = false;
    sliderLumiere.addEventListener('pointerdown', () => { glisse = true; });
    window.addEventListener('pointerup', () => { glisse = false; });
    window.addEventListener('pointercancel', () => { glisse = false; });

    setInterval(() => {
        if (env.modeLumiere !== 'auto') return;

        const ratio = env.ratioJourNuitActuel;
        if (ratio > 0.6) indicateur.textContent = "☀️ Jour";
        else if (ratio > 0.25) indicateur.textContent = "🌅 Transition";
        else indicateur.textContent = "🌙 Nuit";

        // Position du slider = luminosité actuelle réelle (pic × ratio jour/nuit),
        // sur la même échelle 0-200% que le mode manuel
        const pctActuel = Math.round((env.facteurLumiere / CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE) * 100);
        if (glisse) return;
        sliderLumiere.value = Math.max(0, Math.min(200, pctActuel));
        labelLumiere.textContent = pctActuel + "%";
    }, 100);
}

// ----------------------------------------
// Toggle Manuel / Tempêtes (régime de sédimentation)
// ----------------------------------------
function initialiserToggleSediment(env) {
    const btnManuel = document.getElementById('btnSedimentManuel');
    const btnAuto = document.getElementById('btnSedimentAuto');
    const indicateur = document.getElementById('indicateurTempete');

    if (!btnManuel || !btnAuto) return;

    function setModeSediment(mode) {
        env.modeSediment = mode;
        btnManuel.classList.toggle('actif', mode === 'manuel');
        btnAuto.classList.toggle('actif', mode === 'auto');
        indicateur.style.display = mode === 'auto' ? 'inline' : 'none';
    }

    btnManuel.addEventListener('click', () => setModeSediment('manuel'));
    btnAuto.addEventListener('click', () => setModeSediment('auto'));

    // Rafraîchit l'indicateur calme/tempête en direct quand le mode auto est actif
    setInterval(() => {
        if (env.modeSediment !== 'auto') return;
        indicateur.textContent = env.sedimentEnTempete ? "🌩️ Tempête" : "🌊 Calme";
    }, 200);
}