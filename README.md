# Microcosme – De la lumière aux abysses

Écosystème cellulaire en 2D : les cellules photosynthétisent, filtrent, chassent, mutent et se divisent dans un monde avec lumière, courant, sources hydrothermales, sédiments et cadavres. Un même numéro de **graine** redonne exactement le même monde, à lumière, pluie, sources et scénario identiques, sur le même navigateur (les calculs comme exp ou cos peuvent différer au dernier chiffre d'un moteur JavaScript à l'autre).

## Lancer

- `index.html` : la simulation (au démarrage, choisir un monde ; il reste en pause derrière l'écran de lancement).
- `batch.html` : banc d'essai sans affichage (plusieurs graines, comparaison de réglages). À garder à côté de `index.html` et `manifest.js`.

Ouvrir directement le fichier dans un navigateur suffit (pas de serveur ni de compilation).

Servie par un serveur (GitHub Pages par exemple), la page calcule la simulation dans un **Web Worker** (`worker/simulation.js`, `ui/PontWorker.js`, `core/Miroir.js`) et n'en affiche qu'une copie. Ouverte par double-clic, ou avec `index.html?worker=0`, elle calcule dans la page comme auparavant. Une nouvelle action de l'interface qui modifie le monde doit être transmise au worker (`REGLAGES_MONDE` ou la liste des méthodes dans `PontWorker.demarrer`).

## Organisation

```
manifest.js     LA liste des fichiers et leur ordre de chargement (pages ET tests la lisent)
index.html, batch.html, style.css

config/         config.js (tous les réglages), Prng.js (aléatoire à graine)
spatial/        grilles spatiales (SpatialGridCSR pour les cellules, SpatialGridIncremental pour le reste)
biology/        la classe Cellule, répartie en : Cellule, CelluleOrganes, CellulePhysique,
                CelluleComportement (stratégies), CelluleCapteurs, CelluleNutrition, CelluleMutation
analytics/      Statistiques.js
core/           Environnement.js + Lumiere, Courant, Sources, Ressources (même classe, fichiers séparés)
scenarios/      Lancement.js (scénarios de départ)
persistence/    l'Enregistreur, réparti en : Enregistreur (classe + historique des statistiques), EnregistreurCSV,
                EnregistreurSnapshot (sauvegarde), EnregistreurRestauration (rechargement + validation),
rendering/      RenduCellule.js, RenduEnvironnement.js
ui/             InterfaceSimulation (+ Camera, Controles, Cellule), InterfaceEnregistreur (+ Statistiques),
                InterfaceLancement, main.js
tests/          suite de tests (voir plus bas)
```

Le **noyau** (`config`, `spatial`, `biology`, `analytics`, `core`) n'a aucune dépendance à la page : il tourne tel quel sous Node, dans un Worker ou dans `batch.html`. `rendering` et `ui` lisent la simulation et ne la modifient que via les curseurs.

Les classes `Cellule`, `Environnement`, `Enregistreur`, `InterfaceSimulation` et `InterfaceEnregistreur` sont réparties sur plusieurs fichiers : le premier définit la classe, les autres ajoutent des méthodes avec `Classe.prototype.methode = function …` (à charger après le premier).

## Ajouter ou déplacer un fichier

Modifier **uniquement `manifest.js`** : ajouter le chemin (sans `.js`) dans le bon groupe, à la bonne place (une classe doit être définie avant les fichiers qui l'étendent ; `config.js` avant tout ce qui lit `CONFIG`). Les pages et les tests suivent automatiquement, et `tests/test_organisation_manifest.js` signale un oubli.

## Tests

Les tests sont regroupés par **thème** : le nom d'un fichier est `tests/test_<thème>_<sujet>.js`, et `tests/lancer.js` les exécute thème par thème.

```
npm test                    tous les thèmes (un bilan par thème à la fin)
npm run test:biologie       un seul thème (aussi : organisation, reproductibilite, lancement, nutrition, physique,
                            environnement, persistance, energie)
npm run test:liste          les thèmes et leurs fichiers
npm install                 une fois, pour les tests de pages (installe jsdom)
npm run test:pages          charge index.html et batch.html dans un navigateur simulé et les fait fonctionner
```

| Thème | Ce qui est vérifié |
|---|---|
| `organisation` | manifest : chaque fichier chargé une fois, aucun oublié |
| `reproductibilite` | même graine → même monde, graines invalides |
| `lancement` | scénarios de départ, « Nouveau monde » après un snapshot |
| `biologie` | organes et leur évolution, division et mutations, sens, photosynthèse, mixotrophie |
| `nutrition` | prédation et digestion, absorption de sédiments |
| `physique` | gravité, collisions, déplacement, fuite |
| `environnement` | lumière et ombrage, sédiments et cadavres, boucle de mise à jour |
| `persistance` | snapshots (atomicité, validation, refus des versions non prises en charge), historique, CSV |
| `energie` | invariants et bilan de conservation de l'énergie |

Pour ajouter un test : le placer dans le fichier du bon thème (outils communs dans `tests/_outils.js`). Un nouveau thème s'ajoute dans la liste `THEMES` de `tests/lancer.js`.

Après tout découpage, renommage ou déplacement de fichier : `npm test` puis `npm run test:pages`.


## Comportement actuel

- **Organes** : leur valeur évolue par mutation ; le coût d'entretien croît avec la valeur (`CONFIG.ORGANES_EVOLUTION`), la construction d'un organe est proportionnelle à sa valeur, et un organe peut être perdu.
- **Mixotrophie** : le malus de photosynthèse est proportionnel à l'organe d'absorption ; les cellules à plusieurs sources d'énergie cherchent leur nourriture par perception (`CONFIG.MIXOTROPHIE`).
- **Absorption (vortex)** : à chaque frame, une cellule aspire les K meilleurs sédiments de son rayon (K croît comme √ du gène d'absorption, `CONFIG.ABSORPTION`) ; elle n'attire que ce qu'elle peut traiter, et n'aspire plus rien tant que son estomac est saturé. L'aspiration est indépendante de la cible de déplacement ; l'odorat guide les filtreurs purs comme les mixotrophes vers les sédiments lointains.
- **Vision** : la lumière est rapportée à la lumière de pic réglée, donc la portée de vue baisse la nuit, en profondeur et à l'ombre.
- **Pluie de sédiments** : 0 % par défaut (`CONFIG.FACTEUR_PLUIE_DEFAUT`), dans `index.html`, `batch.html` et les tests : une même graine donne le même monde partout. Sans pluie, les sédiments ne viennent que des cadavres (le scénario « Filtreurs seuls » n'a alors presque aucune nourriture : monter le curseur).
- **Mutations sans borne haute** (voulu) : aucun plafond codé en dur sur les gènes ; le coût d'entretien et de construction des valeurs élevées les borne automatiquement.
- **Interface** : l'écran de lancement propose « Charger un snapshot » (reprise d'une sauvegarde sans lancer de monde ; le monde chargé démarre en pause). Le panneau gauche est découpé en sections repliables (Simulation, Lumière, Sédiments, Eau et physique, Chimiosynthèse). Quand la machine n'arrive pas à suivre la vitesse demandée, une tortue apparaît à côté du curseur avec la vitesse réellement obtenue : `100x 🐢 (12x)`. Au-delà de 50x, le monde n'est plus dessiné : un écran indique le cycle, la population et les cycles par seconde. Les boutons de calque et de lignées sont au-dessus du monde.
- **Division** : la naissance coûte de l'énergie (structure comprise) ; le coût dépend de la taille (`EXPOSANT_COUT_DIVISION_TAILLE`).
- **Cadavres et sédiments** : la biomasse d'un cadavre est intégralement rendue au monde en sédiments (rien ne disparaît de cadavre à sédiments), mais l'énergie ne se conserve PAS tout au long du cycle : à la mort, seules la structure et `COEF_RESERVES` (40 %) des réserves deviennent biomasse ; le reste part en chaleur, comme la part non construite d'une naissance (`EFFICACITE_CONSTRUCTION`), la part perdue à l'absorption, ou la décomposition des sédiments. La part non digérée d'une proie ou d'un cadavre mangé ne part pas en chaleur : elle redevient entièrement sédiment. Le bilan complet, chaleur comprise, est vérifié par `tests/test_energie_invariants.js`. La décomposition est plafonnée (`CONFIG.CADAVRE`) et le nombre total de sédiments l'est aussi (`MAX_SEDIMENT_TOTAL`, fusion au-delà).
- **Ombrage** : une case n'est ombrée que par les cellules vivantes situées au-dessus.
- **Ordre de mise à jour** : tiré au hasard à chaque frame par le générateur à graine (reproductible).
- **Sources hydrothermales** : la source n°i a une position et une puissance qui ne dépendent que de la graine et de i : changer le nombre de sources (curseur) ne déplace pas les autres.
- **Fuite** : une proie qui fuit près d'un mur (côtés, surface, fond) glisse le long du mur au lieu de rester collée contre lui.
- **Statistiques** : `vitesse_moyenne` et `vision_moyenne` sont moyennées sur toute la population (immobiles = 0) ; `vitesse_moyenne_mobiles` et `vision_moyenne_voyantes` le sont sur les seules cellules qui ont l'organe, et `mobiles_part` / `voyantes_part` donnent leur proportion.
- **Sens** : la portée de vue ne descend jamais sous le rayon de contact ; une cible périmée est oubliée aussitôt (`Cellule.cibleValide`).
- **Classification** : `categorieCellule(adn)` et `combinaisonSources(adn)` (`biology/CelluleOrganes.js`) servent partout.
- **Causes de mort** : `famine`, `vieillesse`, `predation`, `invalide`, comptées dans `env.morts` (une cellule retirée du monde compte pour une seule cause). Les événements qui ne tuent pas (`fuites` : proie qui échappe à un engloutissement) sont dans `env.evenements`. Le coût de vieillesse croît avec l'âge (`FACTEUR_VIEILLESSE`, `ECHELLE_AGE_VIEILLESSE`) ; une cellule qui s'épuise meurt de vieillesse si ce coût dépasse son métabolisme de base, de famine sinon.
- **Phagocytose** : organe à valeur continue en trois stades (charognard : cadavres seulement ; gobeur : aussi les proies immobiles nettement plus petites ; chasseur : toute proie assez petite). Seuils et rendements dans `CONFIG.PHAGOCYTOSE`.
- **Flagelle** : trois stades (cils, nage au hasard avec culbutes, nage dirigée et fuite), réglés dans `CONFIG.FLAGELLE`.
- **Vue** : trois stades (tache sensible et phototaxie, œil en coupe qui repère les menaces proches, œil véritable qui identifie les proies), réglés dans `CONFIG.VUE`.
- **Azote** : consommé par la photosynthèse, restitué par la matière morte, ramené par des remontées d'eau profonde mobiles. Réglages dans `CONFIG.AZOTE`.
- **Snapshots** : JSON `version: 4` (les fichiers antérieurs sont refusés), écrit sans indentation, validé en entier avant d'être appliqué (le monde en cours n'est pas modifié en cas de refus). Un fichier sans version ou d'une autre version est refusé avec un message explicite.
- **Famine et mutations** : la jauge de stress monte vite et redescend lentement (moitié en `CONFIG.STRESS_DEMI_VIE_DESCENTE` frames) ; la fréquence des mutations est maximale à partir de `MUTATION_CONTEXTUELLE.STRESS_MAX`.
- **Flottaison** : la poussée suit le curseur de gravité, comme le poids.
- **Phototaxie** : la cellule peut aussi descendre quand l'eau en dessous est meilleure.
- **Excrétion** : digérer un sédiment ou une proie rejette de l'azote sur place (`CONFIG.AZOTE.EXCRETION_PAR_ENERGIE`).
- **Arbre** : nouvelle branche aussi quand la taille change de gamme (`CONFIG.ARBRE_SEUIL_TAILLE`) ; vue « types » ; snapshot avec ou sans l’arbre.
- **Outils du joueur** (section « Outils ») : sédiments, azote, ombre et gomme à ombres ; réglages dans `CONFIG.OUTILS`.
