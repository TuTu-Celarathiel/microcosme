// ========================================
// CELLULE MUTATION — reproduction et transmission génétique
// Réponse à la question : "comment je me reproduis ?"
// ========================================


// ----------------------------------------
// CALCULS DE MUTATION
// ----------------------------------------

/**
 * Tirage gaussien centré réduit N(0,1) par Box-Muller, à partir du générateur à graine de la cellule
 * (jamais Math.random : la simulation doit rester reproductible). Consomme toujours 2 tirages.
 */
Cellule.prototype.gaussien = function() {
    const u1 = 1 - this.rng();          // ]0,1] : évite log(0)
    const u2 = this.rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
};

/**
 * Quantile de la loi normale centrée réduite (inverse de la fonction de répartition), approximation
 * d'Abramowitz & Stegun 26.2.23 (erreur < 4.5e-4). Sert à convertir une probabilité de hausse en décalage moyen.
 */
function quantileNormal(p) {
    if (p === 0.5) return 0;
    const q = p < 0.5 ? p : 1 - p;
    const t = Math.sqrt(-2 * Math.log(q));
    const z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t)
                / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
    return p < 0.5 ? -z : z;
}

/**
 * Mutation quantitative multiplicative : valeur × exp(μ + σ·N(0,1)).
 *  - σ = CONFIG.MUTATION_SIGMA (écart-type relatif) : la variation est proportionnelle à la valeur actuelle,
 *    donc une valeur peut prendre n'importe quel niveau et ne devient jamais négative ;
 *  - rares GRANDS SAUTS : avec la probabilité MUTATION_SAUT_PROBA, σ devient MUTATION_SAUT_SIGMA (queue épaisse :
 *    beaucoup de petites mutations, quelques grosses, comme dans le vivant) ;
 *  - μ = décalage moyen (en log), déduit de `probaHausse` (P(mutation > 0)) : μ = σ·Φ⁻¹(probaHausse).
 *    0.5 (par défaut) = mutation neutre.
 * Consomme toujours le même nombre de tirages (1 + 2).
 *
 * PAS DE BORNE HAUTE, VOLONTAIREMENT (max = Infinity par défaut, et aucun appelant n'en passe) : une valeur plus grande
 * coûte plus cher (entretien proportionnel à la valeur, construction proportionnelle au seuil de division, voir CONFIG.ORGANES_EVOLUTION
 * et EXPOSANT_COUT_DIVISION_TAILLE). C'est ce coût, et non un plafond codé en dur, qui limite automatiquement la borne haute
 * de la taille, de la vitesse, de l'absorption, etc. Ne pas ajouter de plafond ici.
 */
Cellule.prototype.calculMutation = function(valeurActuelle, min = 0.1, max = Infinity, probaHausse = 0.5) {
    const saut  = this.rng() < CONFIG.MUTATION_SAUT_PROBA;
    const sigma = saut ? CONFIG.MUTATION_SAUT_SIGMA : CONFIG.MUTATION_SIGMA;
    const mu = sigma * quantileNormal(Math.min(0.995, Math.max(0.005, probaHausse)));
    const nouvelleValeur = valeurActuelle * Math.exp(mu + sigma * this.gaussien());
    return Math.max(min, Math.min(max, nouvelleValeur));
};

Cellule.prototype.facteurFrequenceMutation = function() {
    const C = CONFIG.MUTATION_CONTEXTUELLE;
    const s = Math.max(0, Math.min(1, (this.stressLisse.energie - C.SEUIL_STRESS) / (C.STRESS_MAX - C.SEUIL_STRESS)));
    return 1 + C.INFLUENCE_FREQUENCE_STRESS * s * s;
};

/**
 * Mutation d'un organe existant : la valeur dérive à pile ou face (aucune direction privilégiée, le stress n'agit que sur la
 * fréquence, voir facteurFrequenceMutation). Un organe FANTÔME (valeur quasi nulle : il ne rapporte ni ne coûte plus rien)
 * est retiré ; la perte proprement dite est un événement de délétion à taux constant, tiré dans seDupliquer.
 */
Cellule.prototype.muterOrgane = function(adn, cleValeur, cleBool, valeurBase) {
    adn[cleValeur] = Math.max(0, this.calculMutation(adn[cleValeur], 0, Infinity, 0.5));
    if (cleBool && adn[cleValeur] <= Math.max(0.01, valeurBase * CONFIG.ORGANES_EVOLUTION.SEUIL_ORGANE_FANTOME_RATIO)) {
        adn[cleBool] = false;
        adn[cleValeur] = 0;
    }
};


// ----------------------------------------
// DIVISION CELLULAIRE
// ----------------------------------------

/**
 * Répartition de l'énergie à la division. Retourne { mere, fille, structureFille }, ou null si la mère
 * ne peut pas payer la structure de sa fille.
 *
 * La mère dépense d'abord la structure de la fille (COEF_STRUCTURE × seuil, divisé par l'efficacité de construction ;
 * la part perdue part en chaleur), puis ce qui reste est partagé selon RATIO_DIVISION. Rien ne disparaît d'autre que
 * cette chaleur, et la structure sera rendue au monde à la mort de la cellule.
 *
 * La structure payée est calculée sur le plus petit des deux seuils (mère, fille) : une mutation qui
 * ajoute un organe coûteux ne doit pas rendre la naissance inabordable pour la mère (sinon les
 * innovations seraient presque toutes annulées). La fille naît alors avec la structure payée, et le
 * complément pour son nouvel organe se construit ensuite sur ses propres réserves (updateIntegrite).
 */
function partagerEnergieDivision(energieMere, seuilMere, seuilFille) {
    const ratio = CONFIG.RATIO_DIVISION;
    const structurePayee = CONFIG.COEF_STRUCTURE * Math.min(seuilMere, seuilFille);
    const cout       = structurePayee / CONFIG.EFFICACITE_CONSTRUCTION;
    const disponible = energieMere - cout;
    if (disponible <= 0) return null;
    return { mere: disponible * (1 - ratio), fille: disponible * ratio, structureFille: structurePayee };
}

Cellule.prototype.seDupliquer = function(environnement) {
    // La mère n'est modifiée qu'une fois la naissance certaine (voir plus bas) : si elle ne peut pas payer sa fille,
    // seul ageDerniereDivision est remis comme avant.
    const energieAvant = this.energie;
    const ageDivisionAvant = this.ageDerniereDivision;
    this.ageDerniereDivision = this.age;

    // Copie de l'ADN de la mère : les traits "organe" sont copiés génériquement
    // depuis le registre (CelluleOrganes.js) ; les traits hors-registre (taille,
    // marqueur) restent explicites car ils ne suivent pas ce pattern.
    const nouvelAdn = {
        taille:       this.adn.taille || 5,
        metabolisme: 0,
        // Le marqueur de couleur mute légèrement à chaque division
        marqueur: this.adn.marqueur.map(v =>
            Math.max(0, Math.min(1, v + (this.rng() - 0.5) * CONFIG.MUTATION_MARQUEUR_INTENSITE))
        )
    };
    for (const organe of Object.values(ORGANES)) {
        nouvelAdn[organe.cleBool]   = this.adn[organe.cleBool] || false;
        nouvelAdn[organe.cleValeur] = this.adn[organe.cleValeur] || 0;
    }

    // Réponse au stress : la famine de la mère accélère les mutations (voir facteurFrequenceMutation), sans en choisir la direction
    const facteurFrequence = this.facteurFrequenceMutation();
    const chanceTweak = Math.min(0.95, CONFIG.CHANCE_TWEAK_PAR_GENE * facteurFrequence);

    // Mutation de chaque organe, générique via le registre
    for (const [nomOrgane, organe] of Object.entries(ORGANES)) {
        if (this.adn[organe.cleBool]) {
            // Perte (délétion) : taux constant par division, indépendant de l'usage et de l'environnement (pas de mutation
            // dirigée) ; seule sa fréquence suit le stress de famine, comme les autres mutations. Voir CONFIG.ORGANES_EVOLUTION.
            const chancePerte = chancePerteOrgane(organe, nomOrgane);
            if (chancePerte > 0 && this.rng() < Math.min(0.5, chancePerte * facteurFrequence)) {
                nouvelAdn[organe.cleBool]   = false;
                nouvelAdn[organe.cleValeur] = 0;
            } else if (this.rng() < chanceTweak) {
                // L'organe existe : on le fait évoluer quantitativement
                this.muterOrgane(nouvelAdn, organe.cleValeur, organe.cleBool, organe.valeurDefaut);
            }
        } else {
            // L'organe n'existe pas : chance de l'acquérir (multipliée par la fréquence de stress, et par le bonus de lieu
            // de l'organe s'il en a un : voir bonusUnlock dans CelluleOrganes.js). Le nombre de tirages ne change pas.
            const bonusLieu = organe.bonusUnlock ? organe.bonusUnlock(environnement, this.x, this.y) : 1;
            if (this.rng() < organe.chanceUnlock * facteurFrequence * bonusLieu) {
                nouvelAdn[organe.cleBool]   = true;
                // Un organe nouveau naît faible (ébauche) : la sélection le renforce ou l'élimine
                nouvelAdn[organe.cleValeur] = valeurApparitionOrgane(organe);
            }
        }
    }

    // Mutation de la taille (indépendante des organes)
    if (this.rng() < chanceTweak) {
        // Plancher = taille minimale viable : une taille génétique plus petite aurait un coût de maintenance quasi nul
        // pour une cellule qui occupe pourtant au moins TAILLE_CELLULE_MINIMUM_VIABLE.
        nouvelAdn.taille = this.calculMutation(nouvelAdn.taille, CONFIG.TAILLE_CELLULE_MINIMUM_VIABLE);
    }

    // Seuil de division de la fille, calculé SANS la construire (il ne dépend que de son ADN) : si la mère ne peut pas payer
    // la structure de cette fille (mutation vers une cellule bien plus chère), on s'arrête ici, avant de créer une Cellule
    // et de consommer du générateur aléatoire pour rien.
    neutraliserOrganesNuls(nouvelAdn);
    const seuilFille = Cellule.prototype.calculerCoutDivision.call({ adn: nouvelAdn });
    const partage = partagerEnergieDivision(energieAvant, this.seuilDivision, seuilFille);
    if (!partage) {
        // Nouvel essai dans ~10 frames (et non à la frame suivante : chaque essai refait les tirages de mutation)
        this.ageDerniereDivision = Math.max(ageDivisionAvant, Math.min(this.age, this.age - CONFIG.INTERVALLE_DIVISION_MIN + 10));
        this.calculerTailleActuelle();
        return null;
    }

    // Position de naissance : juste à côté de la mère
    const angle    = this.rng() * Math.PI * 2;
    const distance = this.adn.taille;
    const nouveauX = this.x + Math.cos(angle) * distance;
    const nouveauY = this.y + Math.sin(angle) * distance;

    const bebe = new Cellule(nouveauX, nouveauY, nouvelAdn, this.rng);

    // Le partage a été calculé avec le seuil de la fille avant sa construction. Si ce seuil diverge du vrai (Cellule.js a changé
    // la façon de le calculer sans toucher à calculerCoutDivision), on refait le partage avec le vrai seuil et on le signale UNE
    // fois dans la console, au lieu de planter la boucle en pleine frame. Cas normal : seuils identiques, rien ne change.
    let p = partage;
    if (Math.abs(bebe.seuilDivision - seuilFille) > 1e-9 * Math.max(1, seuilFille)) {
        if (!Cellule._seuilAvertissement) {
            Cellule._seuilAvertissement = true;
            console.warn('seDupliquer : seuil de la fille incohérent (' + bebe.seuilDivision + ' ≠ ' + seuilFille + ') : partage recalculé');
        }
        p = partagerEnergieDivision(energieAvant, this.seuilDivision, bebe.seuilDivision);
        if (!p) {   // même repli que plus haut : nouvel essai dans ~10 frames (la mère n'a pas encore été modifiée)
            this.ageDerniereDivision = Math.max(ageDivisionAvant, Math.min(this.age, this.age - CONFIG.INTERVALLE_DIVISION_MIN + 10));
            this.calculerTailleActuelle();
            return null;
        }
    }
    this.energie = p.mere;
    this.calculerTailleActuelle();
    bebe.energie = p.fille;
    bebe.structure = Math.min(bebe.structureMax, p.structureFille);   // un organe en plus : le complément se construit ensuite
    bebe.calculerTailleActuelle();
    // Mère près d'un bord : la fille pouvait naître hors du monde (y < 0, x < 0...) et n'être recadrée qu'à la frame suivante,
    // après être entrée dans la grille et dans l'ombrage avec une position invalide. Mêmes bornes que partout : updateBordures.
    // Appelé APRÈS le calcul de sa taille définitive (les bornes latérales dépendent de la taille actuelle).
    bebe.updateBordures(environnement);

    // Le bébé choisit son comportement selon son ADN (potentiellement muté)
    bebe.comportement = bebe._choisirComportement();
    environnement.phylogenie.naissance(bebe, this, environnement.cycle);

    return bebe;
};
