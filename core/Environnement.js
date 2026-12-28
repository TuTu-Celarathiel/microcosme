// ========================================
// ENVIRONNEMENT — noyau de simulation
//
// Aucune dépendance à la page : ni document, ni window, ni canvas, ni requestAnimationFrame.
// Ce fichier (avec Cellule*.js, les grilles spatiales, Statistiques.js, Prng.js et config.js : le groupe « simulation »
// de manifest.js) peut tourner tel quel dans un onglet, un Worker ou un script Node.
//
// Tout ce qui est affichage ou interface vit ailleurs :
//   - InterfaceSimulation.js  : canvas, curseurs, clic, boucle d'animation, panneau d'infos
//   - InterfaceEnregistreur.js: graphique, boutons d'export, texte de statistiques
//   - RenduEnvironnement.js / RenduCellule.js : dessin
//
// Pour faire avancer le monde : env.updateLogique() (un pas) ou env.avancer(n).
//
// La classe est répartie sur plusieurs fichiers (même classe, mêmes champs) :
//   Environnement.js          : construction, graine, boucle updateLogique, mise à jour des cellules
//   EnvironnementLumiere.js   : luminosité, ombrage, cycle jour/nuit
//   EnvironnementCourant.js   : courant marin
//   EnvironnementSources.js   : sources hydrothermales
//   EnvironnementRessources.js: sédiments, cascade, cadavres, recyclage des morts
// ========================================

// Tampon réutilisé pour l'ordre de mise à jour des cellules (jamais conservé d'une frame à l'autre : hors snapshot)
const _ordreMiseAJour = { tampon: new Uint32Array(0) };

class Environnement {
    /**
     * @param {number|null} graine  graine du générateur aléatoire (entier) ; null = tirage imprévisible.
     *                              La graine utilisée est lisible dans env.graine.
     */
    constructor(graine = null) {
        // Réglages des sources hydrothermales (modifiables en direct depuis l'interface)
        this.nombreSources = CONFIG.SOURCES_HYDROTHERMALES.NOMBRE;
        this.intensiteSources = 1;     // multiplicateur de la puissance de toutes les sources (0 = éteintes)

        // Taille du MONDE simulé — la physique ne doit JAMAIS lire canvas.width/height
        // directement, uniquement ces deux valeurs (voir CONFIG.MONDE dans config.js).
        this.mondeLargeur = CONFIG.MONDE.LARGEUR;
        this.mondeHauteur = CONFIG.MONDE.HAUTEUR;

        this.definirGraine(graine);
        this._recepteursSource = [];   // tampon réutilisé par mettreAJourSources

        this.cellules = [];
        this.cadavres = [];
        this.sediments = [];
        this.predateurs = [];           // cellules prédatrices, reconstruite à chaque frame (mettreAJourCellules)
        this.nbPredateurs = 0;
        this.sedimentsAbsorbes = false; // vrai si au moins un sédiment a été absorbé pendant la frame (voir compacterSediments)
        this.cycle = 0;
        // Causes de MORT (une cellule retirée du monde compte pour une cause, et une seule) ; les événements qui ne tuent pas sont à part.
        this.morts = { famine: 0, vieillesse: 0, predation: 0, invalide: 0 };
        this.evenements = { fuites: 0 };   // fuites : proies qui ont échappé à un engloutissement (aucune mort)
        

        // --- Lumière : mode manuel (slider fixe) ou cycle jour/nuit auto ---
        this.modeLumiere = 'manuel'; // 'manuel' | 'auto'
        this.lumierePic = CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE; // valeur cible pilotée par le slider ("plein midi"), active dans les deux modes
        this.facteurLumiere = this.lumierePic;                  // valeur réellement utilisée par getLuminosite(), recalculée chaque frame par appliquerCycleLumiere()
        this.ratioJourNuitActuel = 1;                            // 1 = plein jour, LUMIERE_MIN_NUIT = pleine nuit (pour l'UI)

        this.chanceSediment = CONFIG.FACTEUR_PLUIE_DEFAUT * CONFIG.CHANCE_SEDIMENT;   // curseur de pluie : 0 % par défaut (voir CONFIG.FACTEUR_PLUIE_DEFAUT)
        this.facteurGravite = CONFIG.FACTEUR_GRAVITE_DEFAUT;

        // --- Sédiments : régime de fond manuel (crachin constant) ou auto (tempêtes/pluies) ---
        this.modeSediment = 'manuel'; // 'manuel' | 'auto'
        this.sedimentEnTempete = false;
        this.tempeteRestante = 0;

        // --- Cascade : point chaud localisé, indépendant du régime de fond, superposable ---
        this.cascadeActive = false;
        this.cascadeX = this.mondeLargeur / 2;

        // --- Courant marin : intensité 0 à 1 (0 = aucun courant). Voir CONFIG.COURANT ---
        this.courant = 0;
        this.courantMeandre = 0;       // amplitude courante du 2ᵉ mode (recalculée à chaque frame)

        // --- SPATIAL GRID pour optimisation --- (taille du MONDE, pas du canvas)
        this.gridCellules = new SpatialGridCSR(this.mondeLargeur, this.mondeHauteur, CONFIG.GRILLE.CASE_CELLULES);   // reconstruite à chaque frame (updateLogique)
        this.gridSediments = new SpatialGridIncremental(this.mondeLargeur, this.mondeHauteur, CONFIG.GRILLE.CASE_SEDIMENTS);
        this.gridCadavres = new SpatialGridIncremental(this.mondeLargeur, this.mondeHauteur, CONFIG.GRILLE.CASE_CADAVRES);
        
        // Ombrage
        this.ombreCumulee = new Float32Array(
            this.gridCellules.nbCasesX * this.gridCellules.nbCasesY
        ).fill(1);   // 1 = aucune ombre : sinon la lumière vaut 0 jusqu'au premier calcul (frame 5)
        
        // Compteur pour espacer les calculs coûteux (ombrage)
        this.frameCounter = 0;
        this.OMBRE_INTERVAL = 5;    // Recalcul ombrage toutes les 5 frames
        // Azote : un nombre par case, même grille que l'ombrage (voir EnvironnementAzote.js). La photosynthèse le consomme.
        this.intensiteAzote = 1;    // multiplicateur des apports neufs et de la réserve profonde, pas du recyclage (0 = monde sans azote neuf)
        this.azote = null;          // créé par initialiserAzote() (appelé par init)
        this.azoteVersion = 0;      // Incrémenté à chaque changement du champ : le cache du fond du rendu s'en sert
        this.ombresJoueur = [];      // bandes d'ombre fixées par le joueur : { x, rayon }
        this.ombreSouris = null;     // bande qui suit la souris (jamais sauvegardée)
        this.ombreVersion = 0;      // Incrémenté à chaque recalcul réel de l'ombrage —
                                     // permet à RenduEnvironnement de savoir si son cache
                                     // du fond est encore valide, sans lui exposer le détail
                                     // de OMBRE_INTERVAL.
        
        // Options de simulation modifiables depuis l'extérieur (ex: case à cocher de l'interface)
        this.options = { pasDeSedimentMort: false };

        this.phylogenie = new Phylogenie();
        this.journal = new Journal();
        this.init();
    }

    /** Installe un nouveau générateur aléatoire. Toute l'aléa de la simulation passe par this.rng. */
    definirGraine(graine = null) {
        // Valide : un nombre fini, ou un texte numérique NON VIDE (+'' vaut 0 : une graine vide doit donner une graine aléatoire,
        // pas le monde n°0).
        const valide = (typeof graine === 'number' && Number.isFinite(graine))
            || (typeof graine === 'string' && graine.trim() !== '' && Number.isFinite(+graine));
        this.graine = valide ? (Math.floor(+graine) >>> 0) : graineAleatoire();
        this.rng = creerPRNG(this.graine);
        this.genererSources();
        this.genererCourant();
    }

    /**
     * Repart d'un monde neuf, sur place (mêmes réglages de lumière, sédiments, gravité...).
     * Avec une graine donnée, le résultat est identique à un `new Environnement(graine)` neuf.
     */
    reinitialiser(graine = null) {
        this.definirGraine(graine);

        this.ombresJoueur = [];
        this.ombreSouris = null;
        this.cellules = [];
        this.cadavres = [];
        this.sediments = [];
        this.sedimentsAbsorbes = false;
        this.predateurs.length = 0;
        this.nbPredateurs = 0;
        this.gridCellules.clear();
        this.gridSediments.clear();
        this.gridCadavres.clear();

        this.cycle = 0;
        // Causes de MORT (une cellule retirée du monde compte pour une cause, et une seule) ; les événements qui ne tuent pas sont à part.
        this.morts = { famine: 0, vieillesse: 0, predation: 0, invalide: 0 };
        this.evenements = { fuites: 0 };   // fuites : proies qui ont échappé à un engloutissement (aucune mort)

        this.sedimentEnTempete = false;
        this.tempeteRestante = 0;
        this.cascadeX = this.mondeLargeur / 2;
        this.ratioJourNuitActuel = 1;
        this.facteurLumiere = this.lumierePic;

        this.ombreCumulee.fill(1);
        this.frameCounter = 0;
        this.ombreVersion++;

        this.phylogenie.vider();
        this.journal.vider();
        this.init();
    }

    /** Fait avancer la simulation de nbPas pas, sans aucun affichage. */
    avancer(nbPas = 1) {
        for (let i = 0; i < nbPas; i++) this.updateLogique();
    }

    init() {
        // Départ « abysse » : la population de départ est uniquement la colonie des sources (s'il y en a)
        const exclusif = CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_EXCLUSIF
            && CONFIG.SOURCES_HYDROTHERMALES.CHIMIO_DEPART_PAR_SOURCE > 0
            && this.sources.length > 0;
        for (let i = 0; i < (exclusif ? 0 : 50); i++) {
            const cellule = new Cellule(
                this.rng() * this.mondeLargeur,
                this.rng() * this.mondeHauteur * CONFIG.SPAWN_PROFONDEUR_MAX_RATIO, // départ près de la surface (lumière)
                null,
                this.rng
            );
            this.cellules.push(cellule);
            this.gridCellules.insert(cellule);
        }
        this.semerChimiosynthetiques();
        this.initialiserAzote();
        this.phylogenie.recenser(this.cellules, 0);
        this.journal.connaitre(this.cellules);
    }

    /** Un pas de simulation : enchaîne les étapes ci-dessous, dans cet ordre. */
    updateLogique() {
        this.cycle++;
        this.frameCounter++;

        // 1. Cycle jour/nuit (ou valeur manuelle figée) — doit être calculé avant
        // tout ce qui dépend de facteurLumiere (ombrage, photosynthèse, vision, etc.)
        this.appliquerCycleLumiere();
        this.mettreAJourCourant();

        // 2. Calculs coûteux espacés
        if (this.frameCounter >= this.OMBRE_INTERVAL) {
            this.preCalculerOmbrage();
            this.frameCounter = 0;
            this.ombreVersion++;
        }
        
        // 3. Génération de sédiments (simple)
        this.genererSediments();
        
        // 4. Mise à jour des éléments non-vivants
        this.mettreAJourSediments();
        this.mettreAJourCadavres();
        
        // 4b. Azote : apports, transport, pertes (aucun tirage aléatoire, les algues le lisent et le consomment à l'étape 8)
        this.mettreAJourAzote();

        // 5. Recyclage des morts
        this.recyclerCellulesMortes();

        // 6. Grille des cellules : rangée par case une fois pour toute la frame (tri par comptage)
        this.gridCellules.reconstruire(this.cellules);

        // 7. Les sources hydrothermales nourrissent les cellules chimiosynthétiques
        this.mettreAJourSources();
        
        // 8. Mise à jour des cellules vivantes (le plus lourd)
        this.mettreAJourCellules();

        // 9. Retire d'un seul passage les sédiments absorbés pendant cette frame
        this.compacterSediments();
    }

    // ============================================================
    // SOUS-MÉTHODES D'UPDATE
    // ============================================================
    
    mettreAJourCellules() {
        const nouvellesCellules = [];

        // Liste des prédateurs, reconstruite à chaque frame (lue par detecterPredateur)
        const preds = this.predateurs;
        preds.length = 0;
        for (let i = 0; i < this.cellules.length; i++) {
            if (estChasseur(this.cellules[i].adn)) preds.push(this.cellules[i]);
        }
        this.nbPredateurs = preds.length;
        
        // Ordre de passage : mélangé à chaque frame (Fisher-Yates avec le générateur à graine, donc reproductible), pour qu'aucune
        // cellule ne soit systématiquement servie la première. `i` reste l'indice dans this.cellules (la grille en dépend).
        const n = this.cellules.length;
        if (_ordreMiseAJour.tampon.length < n) _ordreMiseAJour.tampon = new Uint32Array(Math.max(n, 1024, (_ordreMiseAJour.tampon.length * 1.5) | 0));
        const ordre = _ordreMiseAJour.tampon;
        for (let k = 0; k < n; k++) ordre[k] = k;
        for (let k = n - 1; k > 0; k--) {
            const j = Math.floor(this.rng() * (k + 1));
            const t = ordre[k]; ordre[k] = ordre[j]; ordre[j] = t;
        }

        const grille = this.gridCellules;
        for (let k = 0; k < n; k++) {
            const i = ordre[k];
            const c = this.cellules[i];
            
            const oldX = c.x;
            const oldY = c.y;
            
            // Mettre à jour la cellule (seule elle modifie sa position)
            const enfant = c.update(this);
            
            // La grille garde la case de début de frame, mais suit position et taille (copies contiguës) et borne l'écart
            grille.suivre(i, c.x, c.y, c.tailleActuelle, c.x - oldX, c.y - oldY);
            
            if (enfant) {
                if (estChasseur(enfant.adn)) { this.predateurs.push(enfant); this.nbPredateurs++; }
                nouvellesCellules.push(enfant);
                this.journal.naissance(enfant, this.cycle);
                grille.insert(enfant);
            }
        }
        
        // Boucle et non push(...tableau) : la décomposition en arguments dépasse la pile d'appels si les naissances sont très nombreuses
        for (let i = 0; i < nouvellesCellules.length; i++) this.cellules.push(nouvellesCellules[i]);
        if (this.cycle % 60 === 0) {
            this.phylogenie.recenser(this.cellules, this.cycle);
            this.journal.recensement(this.phylogenie, this.cellules, this.cycle);
        }
    }
}
