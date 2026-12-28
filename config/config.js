const CONFIG = {
    // --- ENVIRONNEMENT ---
    // Dimensions du MONDE simulé — indépendantes de la taille du canvas d'affichage.
    // La physique (bordures, position de spawn, grille spatiale...) se base uniquement
    // sur ces valeurs, jamais sur canvas.width/height. Aujourd'hui elles correspondent
    // à la taille du canvas dans index.html (800x600), mais rien n'empêche demain
    // d'afficher ce même monde en plus petit/plus grand, ou sans affichage du tout.
    MONDE: {
        LARGEUR: 800,
        HAUTEUR: 600,
    },

    // --- GRILLE SPATIALE ---
    // Taille (px) des cases des grilles de recherche de voisins. Plus petit = moins de candidats à tester par
    // requête (collisions...), mais plus de changements de case. La grille des cellules sert aussi à l'ombrage,
    // mais la formule d'ombre est indépendante de la taille de case (voir OMBRE_OPACITE).
    GRILLE: {
        CASE_CELLULES: 20,
        CASE_SEDIMENTS: 50,
        CASE_CADAVRES: 50,
    },

    // Opacité des cellules (ombrage, Beer-Lambert) : transmission d'une case = exp(−OMBRE_OPACITE × Σ(2 × taille) / tailleCase).
    // 0 = cellules transparentes ; 0.25 = une cellule de rayon 5 bloque ~22 % de sa case, ~10 cellules la quasi-saturent ; 1 = cellules opaques.
    OMBRE_OPACITE: 0.25,

    ENVIRONNEMENT_FACTEUR_LUMIERE: 0.275,// Lumière de surface à 100 % du curseur de luminosité
    CHANCE_SEDIMENT: 1.0,                // Chance de création d'un sédiment par frame à 100 % du curseur de pluie
    // Pluie de sédiments par défaut (curseur de l'interface = ce facteur × 100). 0 = pas de pluie : les sédiments ne viennent alors que
    // des cadavres et des déchets de prédation. Source UNIQUE de la valeur par défaut : l'Environnement (donc batch.html et les tests)
    // et le curseur de index.html s'y alignent, pour qu'une même graine donne le même monde partout.
    FACTEUR_PLUIE_DEFAUT: 0,
    VALEUR_SEDIMENT: 100,                // Énergie d'un sédiment « standard » (pluie, cascade ; référence de taille pour l'absorption)
    MAX_SEDIMENT_ECRAN: 1500,            // Plafond de sédiments au-delà duquel la pluie et la cascade n'en créent plus
    MAX_SEDIMENT_TOTAL: 5000,            // Plafond de TOUS les sédiments (pluie, cadavres, déchets de prédation) : au-delà, la valeur est fusionnée dans un voisin (rien ne se perd)

    // --- CYCLE JOUR / NUIT (mode auto) ---
    CYCLE_JOUR_NUIT: {
        DUREE_FRAMES: 1200,     // durée d'un cycle complet jour+nuit, en frames de simulation
        LUMIERE_MIN_NUIT: 0.08, // fraction de l'intensité "pic" (slider) conservée en pleine nuit — jamais 0 total (clair de lune / bioluminescence ambiante)
    },

    // --- SÉDIMENTATION MODE AUTO (tempêtes / pluies épisodiques) ---
    CYCLE_SEDIMENT_AUTO: {
        CHANCE_TEMPETE_PAR_FRAME: 0.0015,  // probabilité de déclencher une tempête à chaque frame (hors tempête)
        DUREE_TEMPETE_MIN: 60,
        DUREE_TEMPETE_MAX: 200,
        INTENSITE_TEMPETE_MULT: 8,         // multiplicateur de chanceSediment pendant une tempête
        INTENSITE_CALME_MULT: 0.15,        // multiplicateur hors tempête (quasi rien ne tombe entre deux pulses)
    },

    // --- CASCADE : point chaud localisé, indépendant du régime de fond, dérive lentement ---
    CASCADE: {
        CHANCE_PAR_FRAME: 0.35,   // probabilité de générer un sédiment à la source, par frame, indépendante du slider Sédiments
        LARGEUR: 60,              // dispersion en x autour du point source
        VALEUR_MULT: 1.4,         // sédiments un peu plus riches à la source (upwelling / apport fluvial)
        VITESSE_DERIVE: 0.0007,   // vitesse angulaire de la sinusoïde de dérive du point source
        AMPLITUDE_DERIVE: 0.35,   // fraction de la largeur du monde parcourue de part et d'autre du centre
    },

    // --- COURANT MARIN : champ de vitesse sans divergence (gyres), slider 0-100% ---
    // Le monde est une boîte fermée : le courant est dérivé d'une fonction de courant
    //   ψ(x, y, t) = A · S(x, t) · sin(π y / H),   S = ±sin(π x / L) + m(t) · sin(2π x / L)
    // donc sa vitesse normale est nulle aux murs, au fond et en surface (rien ne s'entasse contre un mur) :
    //   u = ∂ψ/∂y (horizontal : sens opposés en surface et au fond), v = -∂ψ/∂x (remontées / descentes).
    // Le mode m(t) oscille lentement : les gyres méandrent. Sens et phase dépendent de la graine du monde.
    // Slider à 0 = aucun courant : comportement strictement identique à une simulation sans courant.
    COURANT: {
        VITESSE_MAX: 0.6,         // vitesse de pointe (px/frame) à 100%. Un sédiment coule à ~0.95 px/frame à gravité 1 (~0.48 à la gravité par défaut 0,5) et une cellule nage à 1 (vitesseMax par défaut)
        AMPLITUDE_MEANDRE: 0.6,   // amplitude du 2ᵉ mode (0 = une seule gyre bien figée)
        PERIODE_MEANDRE: 2400,    // frames pour un méandre complet

        // Érosion à seuil (critère de Shields simplifié) : un sédiment posé décolle quand la vitesse locale du
        // courant dépasse le seuil ; il se redépose plus loin, là où l'écoulement est plus faible.
        SEUIL_EROSION: 0.10,      // vitesse (px/frame) à partir de laquelle un sédiment du fond peut décoller (≈ 17% du curseur, dans les zones les plus rapides)
        CHANCE_EROSION: 0.004,    // probabilité par frame quand la vitesse dépasse le seuil de 100% (croît avec l'excès, plafonnée à ×3)
        VITESSE_EJECTION_MIN: 0.5,
        VITESSE_EJECTION_MAX: 1.8,

        // Couplage : fraction de la vitesse de l'eau que subit chaque type d'objet (1 = suit l'eau parfaitement)
        COUPLAGE_SEDIMENT: 1.0,
        COUPLAGE_CADAVRE: 0.5,        // plus gros et plus denses qu'un sédiment
        COUPLAGE_CELLULE: 0.6,        // pour une cellule de taille de référence ; divisé par (taille / taille de référence), plafonné à 1 :
                                      // les grosses cellules dérivent moins, les petites suivent presque l'eau
        // Couche limite au fond : le frottement freine l'écoulement près du sol, les cellules y trouvent un refuge
        // (les cellules des sources hydrothermales ne sont pas balayées). FACTEUR_MIN = 1 désactive cet effet.
        COUCHE_LIMITE_EPAISSEUR: 60,  // px au-dessus du fond
        COUCHE_LIMITE_FACTEUR_MIN: 0.25,  // fraction de la vitesse horizontale subie par une cellule posée sur le fond
    },
    
    VITESSE_DECOMPOSITION_CADAVRE_BASE: 0.02, // divisé par taille → grosses cellules durent plus
    VALEUR_MINIMALE_CADAVRE: 5, 		// Évite les poussières
    // CHOIX DE CONCEPTION : pas de cellules « décomposeuses » à part. Les filtreurs mangent les sédiments, et la
    // décomposition ci-dessous joue le rôle de bactéries invisibles (elle rend de l'azote à l'eau).
    TAUX_DECOMPOSITION_SEDIMENT: 0,       // > 0 : décomposition PROPORTIONNELLE (fraction de la valeur perdue par frame ; temps caractéristique = 1 / taux). 0 : perte constante ci-dessous.
    SEDIMENT_VALEUR_NEGLIGEABLE: 0.5,     // Seuil en dessous duquel un sédiment est considéré dissipé (loi proportionnelle uniquement)
    VITESSE_DECOMPOSITION_SEDIMENT: 0.002, // Valeur perdue par frame, identique en chute et posé au fond : le sédiment s'accumule au fond (un sédiment standard de 100 dure ~50 000 frames)

    // --- Physique des particules (sédiments et cadavres), décomposition et éjection ---
    GRAVITE_PARTICULES: 0.05,            // accélération de chute des sédiments et des cadavres (× curseur de gravité)
    RESISTANCE_EAU_PARTICULES: 0.95,     // facteur de freinage de leur vitesse à chaque frame (1 = aucune résistance)
    ABSORPTION_LUMIERE_PROFONDEUR: 0.008, // lumière transmise par l'eau = exp(−valeur × profondeur en px)

    // Cadavre posé au fond : sa décomposition accélère de ACCELERATION_AU_FOND par frame, mais ne dépasse jamais
    // VITESSE_MAX (fraction de biomasse perdue par frame ; au-delà de 1 la biomasse deviendrait négative et créerait de l'énergie).
    // Éjection : un cadavre libère par vagues une partie de sa biomasse décomposée sous forme de sédiments.
    CADAVRE: {
        ACCELERATION_AU_FOND: 1.01,
        VITESSE_MAX: 0.5,
        PREMIER_DELAI_MIN: 30,           // frames avant la première éjection : MIN + tirage dans [0, ALEA[
        PREMIER_DELAI_ALEA: 90,
        DELAI_MIN: 20,                   // frames entre deux éjections : MIN + tirage dans [0, ALEA[
        DELAI_ALEA: 180,
        CONCENTRATION_MIN: 0.2,          // fraction du nombre « standard » de sédiments créés par éjection : MIN + tirage × ALEA
        CONCENTRATION_ALEA: 0.6,
        FRACTION_LIBEREE_MIN: 0.5,       // part de la biomasse décomposée libérée à chaque éjection : MIN + tirage × (1 − MIN)
        CONCENTRATION_FINALE_MIN: 0.3,   // idem pour la dernière éjection (cadavre épuisé)
        CONCENTRATION_FINALE_ALEA: 0.5,
        DISPERSION_X: 20,                // dispersion (px) des sédiments éjectés autour du cadavre
        DISPERSION_Y: 15,
    },

    EXPOSANT_ALLOMETRIQUE: 3,           // Entretien de base proportionnel à la masse, donc à la taille au cube (r³).
                                        // Normalisé à la taille de référence (5) : le coût y vaut COUT_BASE_VIVRE quel que soit l'exposant.
                                        // S'applique à tous les organismes (algues, filtreurs, prédateurs, mixotrophes).
    
    ENERGIE_TAILLE_MAX_RATIO: 1.5, // Sert UNIQUEMENT au calcul de la taille affichée/physique (calculerTailleActuelle) : la cellule atteint sa taille
                                   // maximale quand son énergie vaut ce ratio × le seuil de division. Ce n'est PAS un plafond de stockage : rien ne borne
                                   // l'énergie (on observe jusqu'à ~1,9 × le seuil, juste avant une division).
    TAILLE_MIN_RATIO: 0.65,
    
    TAILLE_REFERENCE_FLOTTAISON: 15,  // taille de référence pour la pénalité de flottaison des vacuoles
    
    // COEF_STRUCTURE : part du seuil de division qui est de la STRUCTURE (la matière dont la cellule est faite).
    //   - À la naissance, la mère paie cette structure à la fille : coût = COEF_STRUCTURE × seuil / EFFICACITE_CONSTRUCTION.
    //   - À la mort, la structure restante est rendue au monde (cadavre, puis sédiments) : biomasse = structure + COEF_RESERVES × (énergie + énergie en cours de digestion).
    //   Ce n'est PAS une valeur calibrée sur la réalité : c'est un compromis de jeu.
    //   - Une vraie cellule doit fabriquer toute sa biomasse avant de se diviser (coût de l'ordre de 100 % de sa masse),
    //     donc des valeurs plus élevées sont plus réalistes, mais ralentissent la reproduction et donc l'évolution.
    //   - Plus la valeur est haute : naissances plus chères (moins de divisions, moins de mutations), mais cadavres plus
    //     gros, donc plus de matière recyclée pour les filtreurs. Plus elle est basse : l'inverse.
    //   - Le coût est proportionnel au seuil de division : une cellule à organes coûteux (filtreur, prédateur) paie plus
    //     cher en valeur absolue qu'une algue. À surveiller si les types complexes peinent à s'installer.
    //   Repères mesurés (3 graines, 2500 cycles, réglages par défaut) : 0.5 → 2390 naissances, 0.3 → 3465.
    COEF_STRUCTURE: 0.5,
    COEF_RESERVES: 0.4,                // Part des réserves (énergie + digestion en cours) qui devient biomasse à la mort ; les 60 % restants partent en chaleur
                                       // (l'énergie n'est donc PAS conservée de la mort au cadavre : voir tests/test_energie_invariants.js)

    // --- DIVISION ET COÛT DE NAISSANCE ---
    // Conservation de l'énergie : la structure d'une cellule (COEF_STRUCTURE × seuil de division) est de la
    // matière qui sera rendue au monde à sa mort (cadavre, puis sédiments). Il faut donc qu'elle ait été payée
    // à la naissance, sinon de l'énergie apparaît à chaque mort.
    // La mère paie donc la structure de sa fille (voir partagerEnergieDivision, CelluleMutation.js).
    RATIO_DIVISION: 0.5,               // Part de l'énergie disponible qui revient à la fille (0.5 = division symétrique)
    EFFICACITE_CONSTRUCTION: 0.8,      // Part de l'énergie dépensée qui devient de la structure (le reste part en chaleur)

    MALUS_PHOTO_PHAGOCYTOSE: 0.8,   // -20 % d'énergie solaire à phagocytose 1 (proportionnel en dessous)
    MALUS_PHOTO_ABSORPTION: 0.7,   // -30% d'énergie solaire pour les filtreurs
    MALUS_ABSORPTION_PHAGOCYTOSE: 0.5,   // -50 % d'absorption à phagocytose 1 (proportionnel en dessous)

    // ============================================
    // MIXOTROPHIE : compromis proportionnel et quête de nourriture par perception
    // ============================================
    MIXOTROPHIE: {
        // 1) Compromis photosynthèse / phagotrophie, proportionnel à l'INVESTISSEMENT dans l'organe d'absorption
        //    (valeur / valeur par défaut) : facteur de photosynthèse = max(MALUS_PLANCHER, 1 − (1 − MALUS_PHOTO_ABSORPTION) × ratio).
        MALUS_PLANCHER: 0.3,

        //    Compromis SYMÉTRIQUE : chaque source d'énergie (photosynthèse, absorption, chimiosynthèse) voit son efficacité multipliée par
        //    max(MALUS_PLANCHER, 1 − (1 − malus) × investissement) pour chacune des deux AUTRES sources dont la cellule a l'organe.
        //    1 = aucune pénalité ; 0,7 = −30 % à l'investissement par défaut. Le malus de la photosynthèse due à l'absorption reste
        //    CONFIG.MALUS_PHOTO_ABSORPTION. Efficacité de ... réduite par l'investissement dans ... :
        MALUS_ABSORPTION_PAR_PHOTO: 1,        // absorption  ← photosynthèse
        MALUS_ABSORPTION_PAR_CHIMIO: 1,       // absorption  ← chimiosynthèse
        MALUS_PHOTO_PAR_CHIMIO: 1,            // photosynthèse ← chimiosynthèse
        MALUS_CHIMIO_PAR_PHOTO: 1,            // chimiosynthèse ← photosynthèse
        MALUS_CHIMIO_PAR_ABSORPTION: 1,       // chimiosynthèse ← absorption

        // 2) Quête de nourriture PAR PERCEPTION, pour toute cellule (hors prédateur) qui a au moins DEUX sources d'énergie
        //    parmi photosynthèse, absorption, chimiosynthèse. Chaque source n'attire la cellule que si elle a l'organe pour
        //    l'exploiter ET le capteur pour la percevoir :
        //      lumière  → organe de photosynthèse + vue (peutVoir), à portée de vision ;
        //      sédiment → organe d'absorption + odorat (peutSentir, à portée d'odorat) ; sans odorat, seulement au contact du vortex ;
        //      source hydrothermale → organe de chimiosynthèse (chimioréception, à PORTEE_DETECTION).
        //    Parmi les sources perçues, la cellule va vers la PLUS NOURRISSANTE : énergie espérée sur HORIZON_COMPARAISON frames
        //    (lumière et source : gain par frame × horizon ; sédiment : valeur du repas), comparée à ce que lui rapporte déjà
        //    la lumière là où elle est. Elle ne sait pas où est une nourriture qu'elle ne perçoit pas.
        //    Sans cible perçue, la cellule marche au hasard (ses sources sont en haut ET en bas : aucune direction privilégiée).
        HORIZON_COMPARAISON: 200,        // ≈ un cycle cellulaire en pleine lumière
    },
            
    // --- PHOTOSYNTHÈSE ---
    EFFICACITE_PHOTOSYNTHESE: 0.075,
    // Saturation : le gain photosynthétique est plafonné par la CAPACITÉ de la cellule, qui ne dépend que de sa surface
    // (∝ taille²), pas de son gène. Au-delà, plus de gène ou de lumière ne rapporte rien : cela empêche la dérive
    // « gène de photosynthèse + taille » qui produisait des cellules géantes. Pour une cellule de référence (taille
    // default_taille, gène 1), la capacité vaut le gain obtenu à cette lumière, en unités de lumière de la simulation
    // (pleine lumière en surface = ENVIRONNEMENT_FACTEUR_LUMIERE). Plus petit = plafond plus bas.
    // Réglage mesuré (graine 461719018, scénario surface) : 0.5 stable ; 0.3 démarre très lentement ; 0.2 et moins
    // éteint le monde (l'économie de base est trop généreuse pour une saturation « réaliste » à ~0.1 : il faudrait
    // d'abord baisser le métabolisme). 0 ou Infinity = pas de saturation.
    PHOTO_LUMIERE_SATURATION: 0.5,

    // --- FILTREURS ---
    // Capture par le vortex : à chaque frame, la cellule aspire les K MEILLEURS sédiments de son rayon (valeur / distance), pas tous :
    // elle n'attire que ce qu'elle peut traiter, le reste continue sa route et reste disponible pour une voisine.
    //   K = arrondi(CAPTURE_PAR_FRAME_BASE × √(gène d'absorption / valeur par défaut)), borné à [1, CAPTURE_PAR_FRAME_MAX]
    // Saturation de l'estomac : tant que l'énergie en cours de digestion de sédiments atteint SATURATION_ESTOMAC × seuil de division,
    // la cellule n'aspire plus rien (et ne cherche plus de sédiment) jusqu'à avoir digéré.
    ABSORPTION: {
        CAPTURE_PAR_FRAME_BASE: 2,
        CAPTURE_PAR_FRAME_MAX: 4,
        SATURATION_ESTOMAC: 1.0,
    },
    // Malgré son nom, MIN est un multiplicateur : durée = min(MAX, MIN × valeur / VALEUR_SEDIMENT / (1 + 0,3 × absorption))
    DUREE_DIGESTION_SEDIMENT_MIN: 2,    
    DUREE_DIGESTION_SEDIMENT_MAX: 8,   
    EFFICACITE_ABSORPTION: 0.9,		// Part de la valeur d'un sédiment avalé qui devient de l'énergie (le reste est perdu)

    // --- PRÉDATION ---
    // Charognage : biomasse maximale avalée en une bouchée = BOUCHEE_PAR_TAILLE × taille². Le reste du cadavre reste en place.
    BOUCHEE_PAR_TAILLE: 8,
    // --- Flagelle : trois stades (cils, nage au hasard, nage dirigée), seuils sur vitesseMax ---
    FLAGELLE: {
        EXPOSANT_COUT: 2,        // coût proportionnel à vitesseMax au carré : les cils sont bon marché
        SEUIL_NAGE: 0.43,        // en dessous : cils (agitation, sans cap) ; au-dessus : nage en ligne avec culbutes
        SEUIL_DIRIGE: 0.5,       // au-dessus : nage vers une cible perçue et fuite
        INTERVALLE_MEMOIRE: 10,  // nage au hasard : la cellule compare son signal (lumière et azote pour une algue, sinon réserves) toutes les N frames
        CULBUTE_SI_MIEUX: 0.1,   // chance de changer de cap quand l'énergie a monté
        CULBUTE_SINON: 0.6,      // ... et quand elle n'a pas monté
    },

    // Vue : les seuils portent sur visionPorteeMax / sa valeur par défaut
    VUE: {
        EXPOSANT_COUT: 2,     // coût au carré : la tache sensible est bon marché
        SEUIL_COUPE: 0.42,    // en dessous : tache sensible (clair / sombre seulement)
        SEUIL_OEIL: 0.46,      // au-dessus : œil véritable ; entre les deux : œil en coupe
        PORTEE_COUPE: 0.5,    // l'œil en coupe perçoit à cette fraction de la portée du gène
    },

    // --- Phagocytose : un organe à valeur continue, en trois stades ---
    //   sous SEUIL_GOBEUR   : charognard, ne mange que des cadavres ;
    //   sous SEUIL_CHASSEUR : gobeur, avale aussi des proies vivantes IMMOBILES et nettement plus petites ;
    //   au-delà             : chasseur, avale toute proie assez petite.
    PHAGOCYTOSE: {
        EXPOSANT_COUT: 2,             // entretien = METABOLISME_PHAGOCYTOSE × valeur^EXPOSANT_COUT
        SEUIL_GOBEUR: 0.45,
        SEUIL_CHASSEUR: 0.6,
        RATIO_TAILLE_GOBEUR: 1.2,     // taille requise (prédateur / proie) au seuil gobeur...
        RATIO_TAILLE_CHASSEUR: 1.1,   // ... puis de moins en moins exigeante jusqu'à la valeur 1
        EFFICACITE_MIN: 0.2,          // part digérée à valeur 0
        EFFICACITE_MAX: 0.45,         // part digérée à valeur 1 et au-delà
    },
    DUREE_DIGESTION_PREDATEUR_MIN: 30,
    DUREE_DIGESTION_PREDATEUR_MAX: 60,
    SCORE_PROXIMITE_MAX: 3000,        // Score max pour une proie collée (distance=0)
    SCORE_ENERGIE_MULTIPLIER: 800,    // Bonus × (énergie de la proie / son seuil de division)
    SCORE_TAILLE_MULTIPLIER: 400,     // Bonus pour une proie grosse (rentable)
    

    // ============================================
    // ============================================
    // AZOTE : le nutriment des algues (champ de concentration sur la grille de 20 px, comme l'ombrage).
    // La photosynthèse le consomme ; la matière morte qui se décompose le restitue ; les remontées d'eau profonde
    // le ramènent vers la surface. Aucun tirage aléatoire : tout se rejoue à l'identique.
    // ============================================
    AZOTE: {
        ACTIF: true,                  // false : aucun calcul, la photosynthèse n'est pas limitée
        DEMI_SATURATION: 1,           // concentration à laquelle la photosynthèse tourne à 50 %
        CONSOMMATION: 0.02,           // unités d'azote prises par unité d'énergie photosynthétisée
        INTERVALLE_FRAMES: 3,         // transport (courant, mélange, pertes) toutes les N frames ; apports chaque frame
        CONCENTRATION_FOND: 10,       // concentration (unités par case) de la réserve profonde
        RATIO_SURFACE_INITIAL: 0.6,   // concentration de départ en surface, en part du fond
        RAPPEL_FOND: 0.02,            // part de l'écart au fond comblée par frame sur la rangée du bas
        DIFFUSION: 20,                // px² par frame (mélange turbulent)
        VITESSE_TRANSPORT: 4,         // l'azote file N fois plus vite que les cellules avec le courant (lisible à l'écran)
        TAUX_PERTE: 0.0001,           // perte par frame (dénitrification)
        EMISSION_SOURCE: 0.5,         // unités/frame à l'orifice d'une source de puissance moyenne
        APPORT_CASCADE: 0.4,          // unités/frame au point d'arrivée de la cascade, en surface
        EXCRETION_PAR_ENERGIE: 0.01,  // unités rejetées par unité d'énergie digérée (la moitié de CONSOMMATION). 0 = pas d'excrétion
        RATIO_AZOTE_BIOMASSE: 0.03,   // unités libérées par unité de biomasse ou de sédiment qui se décompose
        // Remontées : des colonnes d'eau riche qui naissent, dérivent puis s'éteignent
        REMONTEES: 2,                 // nombre simultané
        REMONTEE_DUREE: 1500,         // frames de la naissance à l'extinction
        REMONTEE_DEBIT: 1.5,          // unités/frame au plus fort, réparties sur la colonne
        REMONTEE_DERIVE: 120,         // px de dérive horizontale sur sa durée
    },

    // --- SOURCES HYDROTHERMALES (chimiosynthèse) ---
    // Des cheminées au fond du monde émettent de l'énergie chimique, indépendante de la lumière : c'est une SOURCE
    // d'énergie légitime du bilan (comme la photosynthèse). Seules les cellules qui ont l'organe de chimiosynthèse
    // en profitent, et chaque source PARTAGE sa puissance entre celles qui sont à portée : le nombre de cellules
    // qu'elle peut nourrir est donc borné (capacité d'accueil), sans réglage supplémentaire.
    // Les positions ne dépendent que de la graine du monde.
    SOURCES_HYDROTHERMALES: {
        NOMBRE: 3,               // nombre de sources au départ (réglable en direct dans l'interface ; 0 = aucune source)
        NOMBRE_MAX: 8,           // plafond du curseur
        PUISSANCE: 6.0,          // énergie MAX émise par frame et par source (±30 % selon la source), partagée entre les cellules à portée ; multipliée par le curseur d'intensité
        RAYON: 80,               // HAUTEUR du panache (px) : portée verticale au-dessus de l'orifice, et rayon de recherche des récepteurs
        LARGEUR_PANACHE: 35,     // demi-largeur du panache (px) : le panache est une ellipse étroite et haute, maximale à l'orifice (au sol)
        DEMI_SATURATION: 1.0,    // poids total de cellules pour lequel la source distribue la moitié de sa puissance
        BONUS_APPARITION_CHIMIO: 1.8,   // multiplicateur de la chance d'apparition de la chimiosynthèse (MUTATIONS_UNLOCK.chimiosynthese) pour une mère qui se divise sur l'orifice d'une source ; il décroît avec la proximité du panache (voir proximiteSource) jusqu'à 1 en bordure ; 1 = aucun bonus
        CHIMIO_DEPART_PAR_SOURCE: 0,   // cellules chimiosynthétiques posées au pied de chaque source au démarrage (0 = on part toujours de la même cellule ; ex. 4 pour démarrer avec une colonie du fond)
        CHIMIO_DEPART_EXCLUSIF: false, // true : la population de départ est UNIQUEMENT cette colonie du fond (départ « abysse »)
        PORTEE_DETECTION: 160,   // les cellules mobiles qui vivent des sources sentent le panache de loin et s'en approchent
        MARGE_BORDS: 80,         // pas de source trop près des bords latéraux
        PROFONDEUR: 0,           // hauteur de l'orifice au-dessus du fond (px) : 0 = l'orifice est AU SOL, c'est là que l'énergie est maximale
    },

    // --- Enregistrement des données ---
    ENREGISTREMENT_ACTIF: true,
    FREQUENCE_ENREGISTREMENT: 60,
    NOM_FICHIER_EXPORT: "evolution_cellules",

    // --- Capacités Initiales ---
    CAPACITES_DEPART: {
        peutPhotosynthetiser: true,
        peutAbsorber: false,
        peutBouger: false,
        peutVoir: false,
        peutSentir: false,
        peutPhagocyter: false,
        aArmure: false,
        peutVacuoles: false,
        peutChimiosynthetiser: false,   // true : toutes les cellules de départ vivent des sources hydrothermales (expériences)
    },
    
    // --- Valeurs par défaut quand une capacité est débloquée ---
    VALEURS_UNLOCK: {
        default_photosynthese: 1,     // Ne pas toucher, agir sur EFFICACITE_PHOTOSYNTHESE
        default_absorption: 1,        // Ne pas toucher, agir sur EFFICACITE_ABSORPTION
        default_vacuoles: 0.5,  // Valeur de départ du gène (non bornée : la flottaison croît avec lui, mais son coût d'entretien aussi, ce qui le limite)
        default_vitesseMax: 1,
        default_visionPorteeMax: 4,   // gène de vision, en RAYONS CORPORELS au-delà du rayon d'interaction (voir « Échelle des sens ») : 4 × taille 5 = +20 px
        default_taille: 5,
        default_armure: 1,
        default_chimiosynthese: 1,
        default_phagocytose: 1,
        default_odorat: 6     // gène d'odorat, en RAYONS CORPORELS au-delà du rayon d'interaction : 6 × taille 5 = +30 px (un peu plus loin que la vue : chimioréception, indépendante de la lumière)
    },

    // --- Échelle des sens : tout est rapporté à la taille du corps ---
    // Sentir ou voir ce qu'on touche déjà n'apporterait rien : un sens vaut donc TOUJOURS « rayon d'interaction + extension »,
    // où le rayon d'interaction est le plus grand de : contact (RAYON_CONTACT_PAR_TAILLE × taille) et vortex d'absorption.
    //      vue    = rayon d'interaction + visionPorteeMax × taille   (puis × facteur de lumière : voir VISION_LUMIERE_*)
    //      odorat = rayon d'interaction + odorat          × taille
    // Les gènes visionPorteeMax et odorat sont donc des EXTENSIONS en rayons corporels (0 = pas mieux que le toucher) : ils
    // mutent librement sans jamais mettre la portée sous le rayon d'interaction. Exemple, cellule de taille 5 qui absorbe :
    //      contact 12,5 px  <  vortex 22,5 px  <  vue 42,5 px (22,5 + 4×5)  <  odorat 52,5 px (22,5 + 6×5)
    // Les grosses cellules perçoivent plus loin (comme les organes sensoriels réels) ; la portée suit la taille ACTUELLE.
    RAYON_CONTACT_PAR_TAILLE: 2.5,  // portée du toucher, en rayons corporels (détection au contact des proies et des charognes)

    // --- MUTATIONS UNLOCK ---
    MUTATIONS_UNLOCK: {
        photosynthetise: 0.05,          
        absorption: 0.05,
        vacuoles: 0.03,		
        movement: 0.04,
        visionPorteeMax: 0.04,
        phagocytose: 0.02,
        armure: 0.04,
        olfaction: 0.02,
        chimiosynthese: 0.01    // chance d'apparition à la division (multipliée jusqu'à SOURCES_HYDROTHERMALES.BONUS_APPARITION_CHIMIO près d'une source hydrothermale)
    },
    
    // ============================================
    // ÉVOLUTION DES ORGANES : gain, perte et coût
    // ============================================
    ORGANES_EVOLUTION: {
        // 1) Coût d'entretien d'un organe = METABOLISME_X × (valeur / valeur par défaut)^EXPOSANT.
        //    1 = linéaire : une protéine inutile coûte à peu près proportionnellement à son niveau d'expression.
        //    Avec 2 (quadratique), un organe faible ne coûterait presque rien : la sélection ne le verrait plus et des organes
        //    « passagers » dériveraient sans être éliminés.
        EXPOSANT_COUT_ENTRETIEN: 1,

        // 2) Coût de construction (COUT_ORGANE_*, ajouté au seuil de division) toujours proportionnel à la valeur de l'organe :
        //    un organe ébauché est bon marché à construire, un organe pleinement développé coûte le tarif plein.
        COUT_CONSTRUCTION_RATIO_MIN: 0.1,   // plancher du facteur (évite un coût quasi nul pour une valeur résiduelle)

        // 3) Un organe qui apparaît par mutation naît un peu plus FAIBLE : valeur = ratio × valeur par défaut, puis la
        //    sélection le renforce (s'il sert) ou l'élimine (s'il ne sert pas). Les cellules de DÉPART gardent la valeur pleine.
        //    1 = l'organe naît directement à pleine valeur.
        //    ⚠ Mesuré (gravité 0,5, 4 graines) : 0,3 est TROP FAIBLE. Une vacuole à 0,15 freine à peine la chute, ne rapporte
        //    pas plus que la perte constante ne la détruit, et ne se renforce jamais (valeur moyenne figée à 0,15) : les
        //    algues coulent et le monde s'effondre (1 extinction, 2 populations < 150). 0,6 et 1,0 : 4/4 survivantes.
        //    Règle : l'ébauche doit déjà rapporter plus (par génération) que le taux de perte v, sinon elle ne s'installe pas.
        RATIO_VALEUR_APPARITION: 0.6,

        // 4) Perte constante d'un organe par division (délétion) : biais de délétion des génomes réels — casser une
        //    fonction est bien plus facile que d'en créer une. Taux de perte = RATIO_PERTE_GAIN × taux d'apparition
        //    (MUTATIONS_UNLOCK), sauf valeur explicite dans PERTE_PAR_ORGANE. Ne dépend NI de l'usage NI de l'environnement
        //    (pas de mutation dirigée) ; comme les autres mutations, elle est accélérée par le stress de famine (réponse au stress).
        //    À l'équilibre mutation-sélection, la part de « passagers » inutilisés ≈ u / (u + s + v)
        //    (u = apparition, s = coût sélectif par génération, v = perte) : plus v et s sont grands, moins il y en a,
        //    sans toucher à u (donc sans freiner l'émergence de nouveaux organes).
        RATIO_PERTE_GAIN: 1.5,
        // Photosynthèse : organe fondateur, sa perte est quasi toujours létale (famine). Un taux de 1,5 × 5 % = 7,5 %
        // ferait mourir ~1 fille sur 13 à chaque division ; on le garde bas.
        PERTE_PAR_ORGANE: { photosynthetise: 0.02, phagocytose: 0.005 },

        // 5) Organe « fantôme » : sous ce ratio de la valeur par défaut, l'organe est considéré perdu (il ne rapporte plus
        //    rien et ne coûte presque rien : plus aucune pression de sélection ne s'exerce sur lui).
        SEUIL_ORGANE_FANTOME_RATIO: 0.03,
    },

    // ============================================
    // RECONNAISSANCE KIN (parenté)
    // ============================================
    SEUIL_RECONNAISSANCE_KIN: 0.15,   // Distance marqueur pour 50% de reconnaissance
    MUTATION_MARQUEUR_INTENSITE: 0.25, // Amplitude de mutation du "visage génétique" à chaque division 
    
    KIN_SLOPE: 15,                    // Pente de la sigmoid (15 = raide mais progressive)
    KIN_MIN_MULTIPLIER: 0.05,         // Multiplicateur minimum (5% - même très parent)
    
    // Seuil effectif de reconnaissance (calculé : valeur dérivée, jamais sauvegardée)
    get SEUIL_KIN_EFFECTIF() {
        const intensite = this.MUTATION_MARQUEUR_INTENSITE ?? 0.25;   // `??` : une intensité de 0 (marqueur figé) doit être respectée
        return this.SEUIL_RECONNAISSANCE_KIN * (1 + intensite * 2);
    },
    
    // --- MUTATIONS TWEAK ---
    // Écart-type (σ) relatif d'une mutation quantitative : la valeur est multipliée par exp(σ·N(0,1)), N étant
    // une gaussienne centrée réduite : les gènes ne sont pas enfermés sur une grille discrète.
    //
    // ⚠️ VALEUR FORCÉE POUR LA SIMULATION : MUTATION_SIGMA 0.15 (±15 % par mutation, ±30 % dans 95 % des cas) est
    // volontairement exagérée pour que l'évolution soit VISIBLE à l'écran en quelques minutes. Ce n'est pas réaliste.
    // Valeur réaliste (évolution lente, à observer sur de très longues parties) : MUTATION_SIGMA 0.05 à 0.08.
    // CHANCE_TWEAK_PAR_GENE (0.20 actuellement, un gène sur cinq mute à chaque division hors stress) est DANS la plage
    // réaliste 0.20 à 0.40 : ce n'est pas une valeur forcée.
    // En cas de monde trop instable (tailles qui s'emballent, organes qui apparaissent/disparaissent sans cesse),
    // redescendre MUTATION_SIGMA vers sa valeur réaliste.
    MUTATION_SIGMA: 0.15,
    // Rares grands sauts (queue épaisse) : avec cette probabilité par mutation, σ vaut MUTATION_SAUT_SIGMA.
    MUTATION_SAUT_PROBA: 0.03,
    MUTATION_SAUT_SIGMA: 0.40,
    // La taille n'a pas de rappel artificiel : c'est le coût de division croissant avec la taille (EXPOSANT_COUT_DIVISION_TAILLE) qui la stabilise.
    CHANCE_TWEAK_PAR_GENE: 0.20,        // Chance qu'un gène mute à chaque division, hors stress (plage réaliste 0.20 à 0.40). Sous stress maximal elle est multipliée par
                                        // (1 + INFLUENCE_FREQUENCE_STRESS) : à 0.20 × 4 = 0.80, sous le plafond de 0.95, donc la réponse au stress ne sature pas.

    // Mutagenèse induite par le stress (inspirée des réponses au stress des bactéries) : le stress de la cellule mère ne change JAMAIS la direction
    // des mutations, seulement leur FRÉQUENCE (gènes qui mutent, organes acquis, prédation gagnée ou perdue).
    // Le seul stress modélisé est la famine (énergie basse, voir STRESS_FAMINE_SEUIL), comme dans le vivant où la carence
    // nutritive est l'un des déclencheurs de la mutagenèse (surtout via la réponse générale au stress, RpoS). La sélection naturelle fait seule le tri.
    MUTATION_CONTEXTUELLE: {
        // Réponse à SEUIL, convexe : rien en dessous de SEUIL_STRESS (un stress passager ne déclenche pas l'hypermutation),
        // puis montée quadratique :  s = clamp((stress - SEUIL) / (STRESS_MAX - SEUIL), 0, 1) ;  facteur = 1 + INFLUENCE × s².
        SEUIL_STRESS: 0.2,
        STRESS_MAX: 0.5,      // niveau de la jauge à partir duquel la réponse est maximale (la jauge dépasse rarement 0,5)
        // Stress max → fréquence × (1 + 3) = ×4. À garder entre 3 et 5 ; au-delà de ~3.75, CHANCE_TWEAK_PAR_GENE (0.20) × facteur
        // dépasse le plafond de 0.95 (Math.min dans CelluleMutation) et la réponse sature avant le stress maximal.
        INFLUENCE_FREQUENCE_STRESS: 3,
    },

    // Stress de famine (seul stress modélisé) : 0 au-dessus de STRESS_FAMINE_SEUIL × seuil de division, puis monte linéairement vers 1 à énergie nulle.
    // Délai après une naissance ou une division pendant lequel une cellule n'est pas considérée comme affamée : elle sort
    // d'une division avec environ un quart de son seuil, ce qui est normal et non une carence.
    DELAI_GRACE_DIVISION: 200,
    STRESS_FAMINE_SEUIL: 0.3,         // Ratio énergie / seuil de division sous lequel la cellule a faim
    STRESS_LISSAGE: 0.14,             // Facteur de la moyenne mobile du stress (mémoire physiologique, non génétique)
    STRESS_DEMI_VIE_DESCENTE: 1200,    // frames pour que la trace d'une famine diminue de moitié une fois la cellule nourrie
    STRESS_UPDATE_INTERVAL_FRAMES: 5, // Fréquence de recalcul du stress brut

    // --- Gravité / Flottaison ---
    // Gravité par défaut du monde (curseur « Gravité » de l'interface = ce facteur × 100). 1 = gravité pleine.
    // À 0,5, une cellule sans vacuole coule à ~0,34 px/frame au lieu de ~0,68 : une lignée d'algues a le temps
    // de se diviser avant de quitter la zone éclairée (mesuré : à gravité 1, la moitié des mondes s'éteignaient).
    FACTEUR_GRAVITE_DEFAUT: 0.5,
    FACTEUR_GRAVITE_BASE: 0.12,         // Force de chute d'une cellule de taille de référence (× curseur de gravité)
    COEFF_MASSE_TAILLE: 0.3,           // Grandes cellules coulent plus
    FLOTTABILITE_BASE: 0.0003,         // Poussée d'une cellule sans vacuole
    
    MALUS_ARMURE_FLOTTAISON: 0.4,   // Poids ajouté par point d'armure (0.4 = +40 % de gravité)
    MALUS_ARMURE_VITESSE: 0.4,      // L'armure plombe la vitesse
    ARMURE_BONUS_TAILLE: 1.5,       // Bonus de 150%
    MALUS_ARMURE_PHOTOSYNTHESE: 0.2,  // -20% de photosynthèse par point d'armure

    // --- Intégrité (santé) : une cellule à court d'énergie ne meurt pas d'un coup ---
    // Le métabolisme continue, l'intégrité fond ; elle se régénère si l'énergie revient.
    // Le déficit de métabolisme est payé par la structure de la cellule (elle se consume, puis se reconstruit
    // quand l'énergie revient, au prix d'énergie) : rien n'est effacé, l'énergie est conservée.
    GRACE_FAMINE_BASE: 300,           // frames de survie à 0 énergie pour une cellule de taille de référence
    GRACE_FAMINE_EXPOSANT: 1,         // les grosses cellules tiennent plus longtemps (taille^exposant)
    STRUCTURE_SEUIL_MORT: 0.5,        // fraction de structureMax sous laquelle la famine est fatale (0 = on consume tout, 1 = mort dès l'énergie nulle).
                                      // Comme un organisme réel, la cellule meurt avant d'avoir tout consumé : le corps restant
                                      // (au moins ce seuil × structureMax) devient cadavre, puis sédiments. Garantit le recyclage de la famine.
    INTEGRITE_REGEN: 0.004,           // récupération par frame de l'intégrité ET de la structure (fraction du max), si énergie > seuil ci-dessous
    ABSORPTION_COUT_BASE_RATIO: 0.3,  // part du coût d'absorption payée en permanence (le reste, seulement quand le vortex travaille)
    INTERVALLE_DIVISION_MIN: 20,      // frames minimum entre deux divisions (durée du cycle cellulaire)
    SPAWN_PROFONDEUR_MAX_RATIO: 0.05, // les cellules initiales naissent dans cette fraction supérieure du monde (0,05 × 600 = 30 px : lumière ≈ 79 % de celle de la surface ;
                                      // 0,15 avant : 90 px, ≈ 49 %, et les algues sans vacuole avaient déjà coulé hors de la zone éclairée quand elles se divisaient)
    INTEGRITE_MIN_DIVISION: 0.8,      // intégrité minimale requise pour se diviser
    INTEGRITE_REGEN_SEUIL: 0.25,      // fraction de seuilDivision requise pour régénérer

    // --- Engloutissement : le prédateur s'immobilise ; la proie peut encore s'échapper en fuyant ---
    DUREE_ENGLOUTISSEMENT_BASE: 4,    // frames, x(1 + taille proie / taille prédateur)

    // --- Coût de vieillesse ---
    FACTEUR_VIEILLESSE: 0.000008,
    ECHELLE_AGE_VIEILLESSE: 600,   // temps caractéristique (e-fold, en frames) du coût de vieillesse : FACTEUR_VIEILLESSE × exp(age / 600). Une cellule meurt de « vieillesse » quand ce coût dépasse son métabolisme de base.
    
    // --- SYSTÈME DE MAINTENANCE (Équilibrage des rôles) ---
    COUT_BASE_VIVRE: 0.025,
    METABOLISME_ALGUE: 0.015,
    METABOLISME_FILTREUR: 0.03,         
    METABOLISME_PHAGOCYTOSE: 0.05,   // à la valeur 1 ; coût au carré : un charognard débutant (0.4) n’en paie que 16 %
    METABOLISME_VACUOLES: 0.05, // Coût énergétique pour maintenir les gaz
    METABOLISME_ARMURE: 0.03,
    MULT_COUT_VITESSE: 0.03,
    ODORAT_VIVANT_PORTEE: 0.6,       // portée de l'odorat sur les cellules vivantes, en part de sa portée sur la matière (0 = désactivé)
    ODORAT_VIVANT_IMPRECISION: 0.5,  // écart de cap maximal (radians) quand on suit une odeur sans voir
    // Quels proches un prédateur non affamé épargne-t-il ?
    //   'tous' : tous les proches (marqueur sous SEUIL_KIN_EFFECTIF) ; 'predateurs' : seulement les proches prédateurs ;
    //   'tres_proches' : marqueur sous SEUIL_TRES_PROCHES (environ 9 couples mère-fille sur 10)
    EPARGNE_PROCHES: 'tous',
    SEUIL_TRES_PROCHES: 0.15,
    PART_ENTRETIEN_FLAGELLE: 0.3, // part de ce coût payée même immobile ; le reste est proportionnel à la nage
    VITESSE_REPOS: 0.25,          // allure d'une cellule affamée sans cible (1 = pas de repos)
    MULT_COUT_VISION: 0.05,
    METABOLISME_CHIMIOSYNTHESE: 0.015, // même ordre que l'algue : coût proportionnel à la valeur de l'organe (voir ORGANES_EVOLUTION.EXPOSANT_COUT_ENTRETIEN)
    MULT_COUT_OLFACTION: 0.03, // Volontairement moins cher que la vision (chimioréception peu coûteuse biologiquement)

    // --- Vision & Luminosité (refuges) ---
    // La lumière de référence est la lumière de PIC réglée (plein midi) : la vision baisse donc la nuit (cycle jour/nuit), en profondeur
    // et à l'ombre des autres cellules.
    VISION_LUMIERE_EXPOSANT: 0.5, // <1 = vision correcte même à luminosité moyenne, chute vite près de 0
    VISION_LUMIERE_MIN: 0.0,     // Aucune vision dans le noir total
    
    // --- Coûts de Division (Investissement génétique) ---
    
    // 1. VARIABLES ESSENTIELLES (obligatoires)
    COUT_BASE_REPLICATION: 25,            // Coût fixe pour l'appareil de division
    COUT_MATERIAUX_BASE: 10,              // Coût par unité de volume
    
    // 2. LOI D'ÉCHELLE BIOLOGIQUE
    EXPOSANT_ALLOMETRIQUE_DIVISION: 0.75, // Exposant de type Kleiber (masse^0.75), appliqué UNIQUEMENT au terme « matériaux » du coût de division
                                          // (poids RATIO_COUT_VARIABLE = 20 % du total). Le coût total, lui, croît surtout par
                                          // EXPOSANT_COUT_DIVISION_TAILLE : environ taille^1,25, et non masse^0,75 (= taille^2,25).
    // Le coût total de division est multiplié par (taille / taille de référence)^cet exposant : plus de matière à
    // construire = division plus coûteuse. Testé : 1.25 stabilise la taille vers 4-5 (1 : dérive lente vers le haut sur certaines graines, 1.5 : tendance à rapetisser). 0 = désactivé (coût quasi indépendant de la taille : les grosses cellules
    // divisent presque aussi vite que les petites tout en captant plus de lumière → dérive vers les grandes tailles).
    EXPOSANT_COUT_DIVISION_TAILLE: 1.25,
    
    // 3. LIMITES PHYSIQUES
    TAILLE_CELLULE_MINIMUM_VIABLE: 1,           // Une cellule ne peut jamais descendre sous cette taille (plancher de tailleActuelle)
    
    // POUR UN CONTRÔLE FIN :
    RATIO_COUT_FIXE: 0.8,           // Poids du coût fixe dans le total
    RATIO_COUT_VARIABLE: 0.2,       // Poids du coût variable
    RATIO_MINIMUM_REPLICATION: 0.6, // Minimum = X% du coût de base
    
    COUT_CELLULE_DE_BASE: 250,
    COUT_ORGANE_PHOTOSYNTHESE: 150,
    COUT_ORGANE_ABSORPTION: 300,         
    COUT_ORGANE_VACUOLES: 100,
    COUT_ORGANE_VITESSE: 250,
    COUT_ORGANE_VISION: 400,
    COUT_ORGANE_PHAGOCYTOSE: 200,
    COUT_ORGANE_ARMURE: 300,
    COUT_ORGANE_OLFACTION: 250,
    COUT_ORGANE_CHIMIOSYNTHESE: 150,


};

CONFIG.OUTILS = {
    OMBRE_TRANSMISSION: 0.3,   // part de la lumière qui traverse une ombre du joueur
    SEDIMENTS_PAR_DOSE: 3,     // sédiments semés à chaque dose (10 doses par seconde)
    AZOTE_PAR_DOSE: 1,         // concentration ajoutée à chaque case touchée, par dose
    AZOTE_MAX: 30,             // le pinceau ne monte pas au-delà (la réserve profonde vaut 10)
};

CONFIG.ARBRE_SEUIL_TAILLE = 0.4;   // arbre : nouvelle branche si la taille s'écarte de plus de 40 % de celle du fondateur

// Réglages d'affichage : hors de CONFIG, pour qu'un snapshot chargé ne les écrase pas.
const CONFIG_AFFICHAGE = {
    ARBRE_SEUIL_INDIVIDUS: 30,   // arbre phylogénique : pic d'effectif à atteindre pour qu'une espèce soit dessinée
};
