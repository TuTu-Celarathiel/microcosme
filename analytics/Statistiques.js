// ========================================
// STATISTIQUES — calcul pur (sans horloge : l'horodatage est ajouté par l'Enregistreur) à partir de l'état de l'environnement.
// Ne lit que env (cellules, sédiments, cycle, curseurs) et ne touche à rien :
// ni page, ni affichage. Utilisé par Enregistreur (données) et par l'interface.
// ========================================
// Arrondi numérique (les stats restent des nombres ; le formatage se fait à l'affichage / à l'export)
const arrondi = (v, d) => { const k = Math.pow(10, d); return Math.round(v * k) / k; };

const Statistiques = {

    // Catégorie d'une cellule : P prédateur, M mixotrophe (≥ 2 sources d'énergie), A algue, F filtreur,
    // C chimiosynthétique seule, X sans source d'énergie. Définition unique : categorieCellule (CelluleOrganes.js).
    typeDe(c) {
        return categorieCellule(c.adn);
    },

    calculer(env) {
        const azote = env.azote ? env.resumeAzote() : { total: 0, moyen: 0, max: 0 };   // (un faux monde de test n'en a pas)
        const vues = [0, 0, 0, 0];     // par stade de vue
        const nages = [0, 0, 0, 0];    // par stade de flagelle
        const stades = [0, 0, 0, 0];   // par stade de phagocytose
        const counters = {
            algues:      { total: 0, basiques: 0, avecVacuoles: 0, avecFlagelle: 0, avecYeux: 0, avecArmure: 0, avecOdorat: 0 },
            mixotrophes: { total: 0 },
            filtreurs:   { total: 0, basiques: 0, avecVacuoles: 0, avecFlagelle: 0, avecYeux: 0, avecArmure: 0, avecOdorat: 0 },
            chimios:     { total: 0, basiques: 0, avecVacuoles: 0, avecFlagelle: 0, avecYeux: 0, avecArmure: 0, avecOdorat: 0 },   // chimiosynthèse seule (ni photosynthèse ni absorption)
            predateurs: { total: 0, basiques: 0, algues: 0, filtreurs: 0, chimios: 0, mixotrophes: 0, pf: 0, pc: 0, fc: 0, pfc: 0 },
            autres: { total: 0 }
        };

        // Combinaisons de sources d'énergie : p = photosynthèse, f = filtration, c = chimiosynthèse
        const combinaisons = ['pf', 'pc', 'fc', 'pfc'];
        for (const cle of combinaisons) {
            counters.mixotrophes[cle] = { total: 0, basiques: 0, avecVacuoles: 0, avecFlagelle: 0, avecYeux: 0, avecArmure: 0, avecOdorat: 0 };
        }

        // Initialisation des variables pour les moyennes
        let chimio = 0, absorbeurs = 0, energieTotale = 0, tailleMin = Infinity, tailleMax = 0, tMoy = 0, vMoy = 0, visMoy = 0, metMoy = 0, nbMobiles = 0, nbVoyantes = 0;

        let vivantes = 0;
        for (const c of env.cellules) {
            // Une cellule morte pendant la frame n'est retirée qu'à la frame suivante (recyclerCellulesMortes) : on ne la compte pas
            if (!c.vivante) continue;
            vivantes++;
            const peutAbsorber = c.adn.peutAbsorber;
            if (c.adn.peutChimiosynthetiser) chimio++;

            // --- Accumulation pour les moyennes ---
            energieTotale += c.energie;
            const t = c.tailleActuelle;
            if (t < tailleMin) tailleMin = t;
            if (t > tailleMax) tailleMax = t;
            tMoy += t;
            vMoy += c.adn.vitesseMax || 0;
            visMoy += c.adn.visionPorteeMax || 0;
            if (c.adn.peutBouger) nbMobiles++;
            if (c.adn.peutVoir) nbVoyantes++;
            metMoy += c.adn.metabolisme || 0;
            stades[stadePhagocytose(c.adn)]++;
            nages[stadeFlagelle(c.adn)]++;
            vues[stadeVue(c.adn)]++;

            // --- Classification (categorieCellule) : plusieurs sources = mixotrophe ; une seule = algue, filtreur ou chimiosynthétique
            const categorie = categorieCellule(c.adn);
            const combinaison = combinaisonSources(c.adn);

            if (categorie === 'P') {
                const pred = counters.predateurs;
                pred.total++;
                if (combinaison.length >= 2) { pred.mixotrophes++; pred[combinaison]++; }
                else if (combinaison === 'p') pred.algues++;
                else if (combinaison === 'f') pred.filtreurs++;
                else if (combinaison === 'c') pred.chimios++;
                else pred.basiques++;
                continue;
            }

            if (peutAbsorber) absorbeurs++;
            let cat;
            if (categorie === 'M') { counters.mixotrophes.total++; cat = counters.mixotrophes[combinaison]; }
            else if (categorie === 'A') cat = counters.algues;
            else if (categorie === 'F') cat = counters.filtreurs;
            else if (categorie === 'C') cat = counters.chimios;
            else { counters.autres.total++; continue; }

            cat.total++;
            if (!c.adn.peutVacuoles && !c.adn.peutBouger && !c.adn.peutVoir && !c.adn.aArmure && !c.adn.peutSentir) cat.basiques++;
            else {
                if (c.adn.peutVacuoles) cat.avecVacuoles++;
                if (c.adn.peutBouger) cat.avecFlagelle++;
                if (c.adn.peutVoir) cat.avecYeux++;
                if (c.adn.aArmure)   cat.avecArmure++;
                if (c.adn.peutSentir) cat.avecOdorat++;
            }
        }

        const nb = vivantes || 1;
        return {
            frame: env.cycle,
            population_totale: vivantes,
            energie_totale: arrondi(energieTotale, 2),
            sediments: env.sediments.length,
            
            algues_total: counters.algues.total,
            algues_basiques: counters.algues.basiques,
            algues_avecVacuoles: counters.algues.avecVacuoles,
            algues_avecFlagelle: counters.algues.avecFlagelle,
            algues_avecYeux: counters.algues.avecYeux,
            algues_avecArmure: counters.algues.avecArmure,
            algues_avecOdorat: counters.algues.avecOdorat,
            
            mixotrophes_total: counters.mixotrophes.total,
            // mixotrophes_<combinaison>_<total | basiques | avec...>
            ...Object.fromEntries(combinaisons.flatMap(cle =>
                Object.entries(counters.mixotrophes[cle]).map(([nom, n]) => [`mixotrophes_${cle}_${nom}`, n]))),
            
            filtreurs_purs_total: counters.filtreurs.total,
            filtreurs_basiques: counters.filtreurs.basiques,
            filtreurs_avecVacuoles: counters.filtreurs.avecVacuoles,
            filtreurs_avecFlagelle: counters.filtreurs.avecFlagelle,
            filtreurs_avecYeux: counters.filtreurs.avecYeux,
            filtreurs_avecArmure: counters.filtreurs.avecArmure,
            filtreurs_avecOdorat: counters.filtreurs.avecOdorat,
            
            absorbeurs_non_predateurs_total: absorbeurs,   // toutes les cellules NON prédatrices qui absorbent (filtreurs purs ET mixotrophes) ; les prédateurs qui absorbent sont comptés dans predateurs_* (ancien nom : filtreurs_total, source de confusion avec filtreurs_purs_total)
            
            predateurs_total: counters.predateurs.total,
            charognards_total: stades[1],
            gobeurs_total: stades[2],
            chasseurs_total: stades[3],
            tache_total: vues[1],
            coupe_total: vues[2],
            oeil_total: vues[3],
            cils_total: nages[1],
            nage_hasard_total: nages[2],
            nage_dirigee_total: nages[3],
            predateurs_basiques: counters.predateurs.basiques,
            predateurs_algues: counters.predateurs.algues,
            predateurs_filtreurs: counters.predateurs.filtreurs,
            predateurs_chimios: counters.predateurs.chimios,
            predateurs_mixotrophes: counters.predateurs.mixotrophes,
            ...Object.fromEntries(combinaisons.map(cle => [`predateurs_${cle}`, counters.predateurs[cle]])),
            autres_total: counters.autres.total,
            chimio_total: chimio,   // toutes les cellules qui ont l'organe (y compris mixtes et prédateurs)
            
            chimios_total: counters.chimios.total,   // chimiosynthèse seule
            chimios_basiques: counters.chimios.basiques,
            chimios_avecVacuoles: counters.chimios.avecVacuoles,
            chimios_avecFlagelle: counters.chimios.avecFlagelle,
            chimios_avecYeux: counters.chimios.avecYeux,
            chimios_avecArmure: counters.chimios.avecArmure,
            chimios_avecOdorat: counters.chimios.avecOdorat,
            
            sources_nombre: env.sources.length,
            sources_intensite: env.intensiteSources,
            sources_energie: arrondi(env.sources.reduce((a, src) => a + src.debit, 0), 3),   // énergie distribuée à la dernière frame
            
            taille_min: arrondi(tailleMin === Infinity ? 0 : tailleMin, 2),
            taille_max: arrondi(tailleMax, 2),
            taille_moyenne: arrondi(tMoy / nb, 2),
            vitesse_moyenne: arrondi(vMoy / nb, 2),                                    // sur TOUTE la population (les immobiles comptent 0)
            azote_total: arrondi(azote.total, 1),       // somme du champ d'azote (consommé par la photosynthèse)
            azote_moyen: arrondi(azote.moyen, 2),       // concentration moyenne par case
            azote_max: arrondi(azote.max, 2),
            vitesse_moyenne_mobiles: arrondi(nbMobiles ? vMoy / nbMobiles : 0, 2),     // sur les seules cellules qui ont un flagelle
            mobiles_part: arrondi(nbMobiles / nb, 3),
            vision_moyenne: arrondi(visMoy / nb, 2),                                   // sur TOUTE la population
            vision_moyenne_voyantes: arrondi(nbVoyantes ? visMoy / nbVoyantes : 0, 2), // sur les seules cellules qui ont des yeux
            voyantes_part: arrondi(nbVoyantes / nb, 3),
            metabolisme_moyen: arrondi(metMoy / nb, 4),
            
            facteur_lumiere: Math.round(env.facteurLumiere / CONFIG.ENVIRONNEMENT_FACTEUR_LUMIERE * 100),   // % du plein midi, comme le HUD
            chance_sediment: Math.round(env.chanceSediment * 100),
            facteur_gravite: Math.round(env.facteurGravite * 100),
            courant: Math.round(env.courant * 100)
        };
    }
};
