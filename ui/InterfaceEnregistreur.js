// ========================================
// INTERFACE ENREGISTREUR — tout ce que l'Enregistreur affiche ou télécharge :
// graphique uPlot, boutons d'export, bandeau d'instruments, panneau de statistiques.
// Les données viennent d'Enregistreur.js (noyau) ; ici on ne fait que les montrer.
//
// La classe est répartie sur 2 fichiers (même classe, mêmes champs) :
//   InterfaceEnregistreur.js : graphique, boutons d'export, téléchargements
//   InterfaceStatistiques.js : panneau de statistiques (texte, infobulles, dépliage)
// ========================================

class InterfaceEnregistreur {
    constructor(enregistreur, env) {
        this.enregistreur = enregistreur;
        this.env = env;

        // [0]Temps, [1]Algues, [2]Mixotrophes, [3]Filtreurs, [4]Prédateurs, [5]Chimiosynthétiques, [6]Total
        this.donneesGraph = [[], [], [], [], [], [], []];
        this.doitActualiserGraphique = false;
        this.uplot = this.initialiserGraphique();

        this.creerBoutonsExport();
        this.installerBulles();
        this.installerDepliage();
    }

    initialiserGraphique() {
        const container = document.getElementById("graph-container");
        if (!container) return null;
        if (typeof uPlot === 'undefined') {
            console.warn("uPlot n'est pas chargé : le graphique est désactivé.");
            return null;
        }

        const opts = {
            title: "Analyse des Espèces",
            width: 800,
            height: 320,                // laisse de la place à la légende
            padding: [10, 10, 10, 10],
            legend: {
                show: true,
                live: false, // pas d'affichage « Value: » dans la légende
                mount: (u, el) => {
                    const cible = document.getElementById("ma-legende-custom");
                    if (cible) cible.appendChild(el);
                }
            },

            series: [
                {
                    show: false
                }, // Index 0 : Temps
                { label: "Algues", stroke: "#2ecc71", width: 2 },      // Index 1 : Vert
                { label: "Mixotrophes", stroke: "#f1c40f", width: 2 }, // Index 2 : Jaune
                { label: "Filtreurs", stroke: "#4facfe", width: 2 },   // Index 3 : Bleu
                { label: "Prédateurs", stroke: "#e74c3c", width: 2 },  // Index 4 : Rouge
                { label: "Chimiosynthétiques", stroke: "#ff8c32", width: 2 }, // Index 5 : Orange
                { label: "Total", stroke: "#ffffff", width: 1, dash: [5, 5] } // Index 6 : Blanc
            ],
            axes: [
                { stroke: "#fff", grid: { stroke: "#333" } },
                { stroke: "#fff", grid: { stroke: "#333" } }
            ],
            scales: { x: { time: false } }
        };
        return new uPlot(opts, this.donneesGraph, container);
    }

    creerBoutonsExport() {
        const conteneur = document.getElementById('controles');
        if (!conteneur) {
            console.warn("⚠️ Élément 'controles' non trouvé pour les boutons d'export");
            return;
        }

        const boutonExport = document.createElement('button');
        boutonExport.textContent = '📊 Export CSV';
        boutonExport.title = 'Exporter les données enregistrées (CSV)';
        boutonExport.className = 'btn btn-accent';
        boutonExport.addEventListener('click', () => this.exporterCSV());

        const infoEnregistrement = document.createElement('div');
        infoEnregistrement.id = 'info-enregistrement';
        infoEnregistrement.className = 'record-status';

        const boutonSnapshot = document.createElement('button');
        boutonSnapshot.textContent = '💾 Snapshot';
        boutonSnapshot.title = 'Sauvegarder un snapshot complet du monde (JSON)';
        boutonSnapshot.className = 'btn btn-accent';
        boutonSnapshot.addEventListener('click', () => this.sauvegarderSnapshot());

        const choixArbre = document.createElement('label');
        choixArbre.title = 'Décoché : le snapshot est plus léger et l’arbre repartira des cellules présentes';
        const caseArbre = document.createElement('input');
        caseArbre.type = 'checkbox';
        caseArbre.id = 'snapshotAvecArbre';
        caseArbre.checked = true;
        choixArbre.append(caseArbre, ' avec l’arbre');

        conteneur.appendChild(boutonSnapshot);
        conteneur.appendChild(choixArbre);
        conteneur.appendChild(boutonExport);
        conteneur.appendChild(infoEnregistrement);
        this.majEtatEnregistrement();
    }

    // --- Appelé par InterfaceSimulation à chaque frame d'affichage ---

    debutFrame() {
        this.doitActualiserGraphique = false;
    }

    /** Appelé quand l'Enregistreur vient de produire des statistiques. */
    majEtatEnregistrement() {
        const info = document.getElementById('info-enregistrement');
        if (!info) return;
        info.textContent = this.enregistreur.enregistrementActif
            ? `🔴 Enregistrement actif (toutes les ${this.enregistreur.frequence} frames)`
            : '⏸️ Enregistrement désactivé';
    }

    surNouvellesStats(stats, env) {
        this.ajouterPointGraphique(stats, env);
        this.doitActualiserGraphique = true;
        this.mettreAJourInterfaceTexte(stats, env);
    }

    /** Ajoute un point à la série du graphique (sans toucher au DOM du panneau de statistiques). */
    ajouterPointGraphique(stats, env) {
        this.donneesGraph[0].push(stats.frame ?? env.cycle);   // abscisse = frame des stats (et non le cycle actuel : sinon un historique rechargé s'empile sur un seul x)
        this.donneesGraph[1].push(stats.algues_total);
        this.donneesGraph[2].push(stats.mixotrophes_total);
        this.donneesGraph[3].push(stats.filtreurs_purs_total);
        this.donneesGraph[4].push(stats.predateurs_total);
        this.donneesGraph[5].push(stats.chimios_total);
        this.donneesGraph[6].push(stats.population_totale);

        // Limiter la vue à 300 points pour ne pas saturer le graphique
        if (this.donneesGraph[0].length > 300) {
            this.donneesGraph.forEach(serie => serie.shift());
        }
    }

    rafraichirGraphique() {
        if (this.doitActualiserGraphique && this.uplot) {
            this.uplot.setData(this.donneesGraph);
        }
    }

    reinitialiserGraphique() {
        this.donneesGraph = [[], [], [], [], [], [], []];
        if (this.uplot) this.uplot.setData(this.donneesGraph);
    }

    /** Après un chargement : reconstruit le graphique avec l'historique sauvegardé et rafraîchit les textes. */
    restaurerAffichage() {
        this.donneesGraph = [[], [], [], [], [], [], []];
        for (const stats of this.enregistreur.donnees.slice(-300)) this.ajouterPointGraphique(stats, this.env);   // pas de reconstruction du panneau à chaque point
        if (this.uplot) this.uplot.setData(this.donneesGraph);
        // le panneau de texte n'est reconstruit qu'une fois, avec l'état actuel
        this.mettreAJourInterfaceTexte(Statistiques.calculer(this.env), this.env);
    }

    // --- Téléchargements ---

    telecharger(contenu, type, nomFichier) {
        const blob = new Blob([contenu], { type });
        const url = URL.createObjectURL(blob);
        const lien = document.createElement('a');
        lien.setAttribute('href', url);
        lien.setAttribute('download', nomFichier);
        lien.style.visibility = 'hidden';
        document.body.appendChild(lien);
        lien.click();
        document.body.removeChild(lien);
        setTimeout(() => URL.revokeObjectURL(url), 1000);   // révoquer tout de suite peut annuler le téléchargement sur certains navigateurs
    }

    exporterCSV() {
        const csv = this.enregistreur.genererCSV();
        if (csv === null) {
            alert('Aucune donnée à exporter. Attendez que la simulation enregistre des données.');
            return;
        }
        const dateStr = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
        const nomFichier = `${CONFIG.NOM_FICHIER_EXPORT}_${dateStr}.csv`;
        this.telecharger(csv, 'text/csv;charset=utf-8;', nomFichier);
    }

    sauvegarderSnapshot() {
        if (this.pont?.enPanne) { alert('Sauvegarde impossible : la simulation s’est arrêtée. Rechargez la page.'); return; }
        const dateStr = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
        const avecArbre = document.getElementById('snapshotAvecArbre')?.checked !== false;
        const telecharger = (texte) => this.telecharger(texte, 'application/json', `snapshot_ecosysteme_${dateStr}.json`);
        if (this.pont?.actif) this.pont.snapshot(avecArbre).then(telecharger);   // seul le worker a l'état complet
        else telecharger(this.enregistreur.snapshotEnTexte(this.env, { avecArbre }));
    }
}
