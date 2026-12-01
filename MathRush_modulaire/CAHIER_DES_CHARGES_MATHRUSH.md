# MathRush — Cahier des charges fonctionnel et technique

**Version de référence :** archive fournie le 1er décembre 2026  
**Statut :** document de cadrage vivant — distingue l'existant vérifié, les règles attendues et les évolutions à réaliser.

## 1. Vision du produit

MathRush est un jeu de mathématiques accessible sur ordinateur, tablette et smartphone. Il doit faire travailler les notions mathématiques par des exercices courts, variés et progressifs. Un même contenu mathématique peut être présenté sous plusieurs formes visuelles ; inversement, un même modèle visuel peut accueillir plusieurs contenus compatibles.

Le principe structurant est de séparer trois notions :

1. **Catégorie** : domaine mathématique choisi par le joueur.
2. **Contenu** : calcul, problème ou élément à générer.
3. **Présentation** : façon visuelle ou interactive de montrer ce contenu.

Une combinaison n'est autorisée que si elle est mathématiquement cohérente, lisible et jouable. Le visuel ne doit jamais empêcher l'action demandée.

## 2. Public, supports et expérience

- Public : joueurs souhaitant s'entraîner aux mathématiques, avec une difficulté progressive.
- Supports : navigateur desktop, tablette et smartphone ; interface pensée en priorité pour les écrans tactiles.
- Le jeu doit se comporter comme une application : occuper l'écran disponible pendant une partie, adapter les tailles et masquer la navigation non nécessaire.
- Les commandes essentielles (répondre, valider, pause/reprise, quitter) doivent rester accessibles.
- Les zones interactives doivent être suffisamment grandes, distinctes et non masquées.
- Le défilement global de la page ne doit pas gêner le jeu ; si un contenu dépasse, le défilement doit rester dans la zone utile.

## 3. Catégories mathématiques

Le jeu comprend neuf catégories spécialisées et une catégorie composite :

| Catégorie | Périmètre fonctionnel |
|---|---|
| Calculs rapides | Additions, soustractions, multiplications, divisions simples ; résultat ou éléments manquants. |
| Calculs complexes | Opérations à plusieurs étapes et respect des priorités opératoires. |
| Arrondis | Arrondir un nombre ou un calcul à la dizaine, centaine ou autre unité permise par la difficulté. |
| Coordonnées | Lire ou placer un point ; évoluer vers plusieurs points, segments et distances. |
| Pourcentages | Pourcentage d'une quantité, rapports, proportions et représentations décimales associées. |
| PPCM / PGCD | Plus petit commun multiple et plus grand commun diviseur ; multiples, diviseurs et décompositions. |
| Multiplication et division | Produits, divisions exactes, facteurs ou termes manquants, opérations posées. |
| Exposants | Puissances ; trouver le résultat, la base ou l'exposant manquant. |
| Fractions | Lire, représenter, comparer, rendre équivalentes et calculer des fractions. |
| Tout mélangé | Tirage parmi les neuf catégories spécialisées ; ce n'est pas une nouvelle notion mathématique. |

La difficulté doit augmenter progressivement sans changer la nature de la catégorie. Les exercices doivent conserver des consignes et notations adaptées à leur niveau.

## 4. Contenus mathématiques

Le catalogue actuel de générateurs comprend notamment :

- opération simple et calcul à plusieurs étapes ;
- nombre ou calcul à arrondir ;
- lecture et placement de coordonnées, segments et distances ;
- calcul de pourcentage, rapport et proportion ;
- PPCM et PGCD ;
- produit, division exacte et décomposition en facteurs ;
- expression équivalente et éléments manquants ;
- puissances et exposants ;
- fraction d'un tout, équivalence et opération sur les fractions ;
- valeur décimale et nombre à représenter.

### 4.1 Éléments pouvant être demandés

Selon le contenu et la catégorie, le joueur peut devoir trouver :

- le résultat ;
- un ou plusieurs nombres de l'opération ;
- l'opérateur ;
- un facteur, dividende, diviseur ou quotient ;
- la base ou l'exposant ;
- le numérateur ou le dénominateur ;
- une fraction ou une fraction équivalente ;
- une coordonnée, un point ou une distance ;
- une valeur arrondie ou une proportion.

Le moteur doit pouvoir gérer plusieurs éléments manquants dans un même exercice lorsque le modèle le permet. Il doit valider la réponse mathématique, et pas uniquement la chaîne affichée.

### 4.2 Règles de correction des réponses

- La bonne réponse doit toujours figurer parmi les choix proposés.
- Les valeurs internes et leurs libellés visibles doivent rester associés après mélange.
- Les distracteurs doivent être distincts de la bonne réponse et entre eux, sauf cas explicitement justifié.
- Les fractions doivent être comparées mathématiquement : les formes équivalentes doivent être traitées selon la règle de l'exercice.
- Une question ne doit jamais être publiée si aucune réponse proposée n'est correcte.
- Les tests doivent vérifier les propositions réellement affichées, pas seulement la présence d'une réponse dans une donnée interne.

## 5. Modèles de présentation

Le catalogue de référence contient les modèles suivants :

1. Choix de réponses.
2. Curseur / règle graduée.
3. Tableau.
4. Cases à compléter.
5. Cases à trous.
6. Expressions équivalentes.
7. Blocs bleus.
8. Grille bleue et blanche.
9. Symboles.
10. Arbre de décomposition.
11. Repère graphique.
12. Opération posée verticalement.
13. Opération horizontale.
14. Modèle à compléter / grille.
15. Carré 100.
16. Carré barré.
17. Camembert.
18. Carré 9.

Le catalogue doit être extensible : le concepteur doit pouvoir ajouter de nouveaux modèles sans réécrire les générateurs de contenus existants.

### 5.1 Règle absolue : aucune superposition des éléments à remplir

**Un élément que le joueur doit toucher, sélectionner, compléter ou balayer ne doit jamais être recouvert par un autre élément interactif ou décoratif.**

- Les unités répétées (carrés 100, carrés barrés, camemberts) doivent être disposées dans le flux normal : ligne avec retour à la ligne, grille ou colonne.
- Un léger décalage esthétique peut être créé avec des marges ou espacements, à condition de conserver des surfaces tactiles distinctes.
- Aucun `transform: translate(...)`, positionnement absolu ou empilement en grille ne doit faire se chevaucher les cellules à remplir.
- Le texte explicatif ne doit pas se placer par-dessus les zones de toucher.
- Le mode « superposé » peut être réservé à un aperçu décoratif non interactif ; il doit être désactivé pour toute activité à remplir.
- Si l'écran est trop petit, les éléments se réorganisent ou défilent dans une zone dédiée, sans devenir inaccessibles.

### 5.2 Modèles tactiles

**Carré 100**
- Une unité : grille de 10 × 10, soit 100 cases.
- Chaque case vaut 1 % dans un exercice de pourcentage, ou l'unité adaptée au contenu.
- Plusieurs unités sont présentées côte à côte, en grille ou en colonne, sans recouvrement.
- Le joueur peut remplir par toucher ou balayage ; il peut aussi désélectionner en sens inverse.

**Carré barré**
- Une unité : dix barres/colonnes verticales accolées.
- Chaque colonne représente un dixième de l'unité (10 % si le contenu est un pourcentage).
- Plusieurs unités restent toutes entièrement accessibles et ne se recouvrent pas.

**Camembert**
- De 2 à 8 parts par unité.
- Le nombre de parts doit correspondre au dénominateur ou au nombre de parts demandé par le contenu, et non être fixé arbitrairement.
- Chaque séparation doit rester visible à vide, partiellement rempli et rempli.
- Le remplissage par balayage doit sélectionner la part réellement traversée.

**Carré 9**
- Grille de 3 × 3, particulièrement adaptée aux fractions sur 9.
- Chaque case doit être indépendante et accessible.

**Modes d'utilisation**
- Modèle à remplir : le joueur colore les éléments, au toucher ou en glissant.
- Modèle prérempli : le joueur observe et répond à une question.
- Duo/association : le modèle peut être associé à un calcul ou à une valeur lorsque le mode de jeu le permet.
- Lorsque le visuel suffit à déduire la réponse, ne pas afficher cette réponse en chiffres au-dessus du visuel. L'énoncé ne doit pas donner directement la solution.

## 6. Arbres de décomposition

Le jeu doit proposer au minimum les variantes suivantes :

- arbre de décomposition par multiplications ;
- arbre de décomposition par divisions ;
- arbre combinant multiplications et divisions.

Le Labo doit permettre de choisir la variante, de changer le sens des flèches, de régler les relations affichées et de choisir les nœuds ou valeurs à masquer. Les flèches doivent correspondre à une relation mathématique correcte. Une évolution attendue est l'éditeur libre permettant d'ajouter, retirer et relier des nœuds pour créer de nouvelles topologies d'arbres.

## 7. Modes de jeu

Le code de référence expose les contextes suivants :

- **Solo / parcours** : progression par catégorie, niveaux et exercices.
- **Défi** : duel entre deux joueurs.
- **Multijoueur** : partie en salle avec plusieurs joueurs.
- **Duo à gogo** : jeu d'association de calculs et résultats, avec progression et temps.
- **Tout mélangé** : catégorie composite disponible dans les sélecteurs compatibles.

Les modèles et contenus doivent déclarer explicitement les modes dans lesquels ils sont autorisés. Une combinaison interdite dans le Labo ne doit pas apparaître par simple tirage aléatoire.

### 7.1 Règles de progression et de score présentes dans la configuration

Les paramètres centralisés actuels indiquent :

- 15 exercices par session/niveau ;
- 15 niveaux par section et 15 sections ;
- seuil de score élevé : 14 bonnes réponses ;
- 100 points pour une bonne réponse ;
- bonus de rapidité plafonné à 50 points ;
- bonus de série plafonné à 40 points ;
- seuil de rattrapage après 20 bonnes réponses consécutives ;
- 10 manches en Défi et en Multijoueur ;
- bonus Duo à gogo calculé à partir du temps restant.

Ces valeurs sont des paramètres de configuration et doivent rester modifiables sans réécrire l'interface.

## 8. Le Labo — outil de conception

Le Labo est un éditeur visuel de modèles et de combinaisons. Il ne doit pas être un simple formulaire de métadonnées.

### 8.1 Bibliothèque visuelle

- Afficher toutes les présentations existantes sous forme de vignettes ou cartes visuelles.
- Chaque vignette doit montrer un aperçu fidèle du modèle, pas seulement son nom.
- Sélectionner un modèle ouvre ses paramètres et son aperçu.
- Les modèles créés par l'utilisateur doivent rejoindre la bibliothèque.

### 8.2 Édition du design

Pour chaque modèle, proposer autant que possible :

- largeur, hauteur, échelle et proportions ;
- couleurs de remplissage, de fond, de cases vides et de bordures ;
- épaisseur, style et rayon des bordures ;
- marges, espacements, alignement et disposition ;
- ombres, effets et animations non gênantes ;
- tailles de texte et position des libellés ;
- nombre de colonnes, lignes ou parts ;
- règles tactiles et état vide/prérempli.

Les réglages doivent utiliser prioritairement les variables et classes CSS communes de `mathrush.css`, afin d'éviter des styles contradictoires ou dupliqués.

### 8.3 Édition des contenus et des compatibilités

Pour chaque modèle, l'utilisateur doit pouvoir :

- autoriser ou interdire les catégories ;
- autoriser ou interdire les générateurs de contenu ;
- choisir les éléments pouvant être affichés dans le modèle ;
- choisir ce que le joueur doit trouver ;
- choisir les modes de jeu compatibles ;
- ajouter ou retirer une combinaison catégorie + contenu + présentation + cible.

Le Labo doit afficher une matrice claire des combinaisons autorisées. Les combinaisons incompatibles doivent être signalées et ne pas pouvoir être activées sans adaptation explicite.

### 8.4 Aperçu et sauvegarde

- L'aperçu (`preview-stage`) reste visible pendant le réglage des paramètres.
- Les changements sont reflétés immédiatement dans l'aperçu.
- L'utilisateur peut passer de l'état vide à l'état prérempli et tester l'interaction.
- Il doit pouvoir créer, dupliquer, renommer, désactiver et supprimer ses propres modèles.
- L'enregistrement/export doit produire des fichiers intégrables au jeu, avec une procédure claire et une validation avant application.
- Une sauvegarde de la configuration précédente doit être possible pour revenir en arrière.

## 9. Interface de jeu et ergonomie

- Interface responsive et smartphone-first.
- Plein écran utile pendant une partie ; navigation et informations secondaires masquées.
- Aucun contrôle essentiel hors écran.
- Typographie et commandes adaptées à la largeur et à la hauteur disponibles.
- Les modèles tactiles doivent avoir des zones de contact confortables.
- Les gestes tactiles ne doivent pas déclencher le défilement de la page au lieu de remplir le modèle ; les gestes doivent toutefois rester utilisables avec souris/stylet.
- Prévoir les états : chargement, exercice, réponse, correction, pause, reprise, fin de partie et erreur réseau.
- Respecter les préférences de réduction des animations.

## 10. Données, sauvegarde et réseau

La version de référence documente une sauvegarde locale dans le navigateur (`localStorage`) pour la progression et le profil. Le profil et les avatars sont gérés séparément. Le code conserve PeerJS pour les parties réseau ; celles-ci nécessitent une connexion Internet.

À préserver :
- compatibilité avec les sauvegardes existantes ;
- absence de suppression involontaire des statistiques ou de la progression ;
- conservation des ressources d'avatars lors des livraisons ;
- comportement compréhensible en cas de perte réseau, départ d'un joueur ou retour au menu.

Les mécanismes de compte commun et d'amis peuvent dépendre de services externes configurés dans le projet global ; ils doivent être testés dans leur environnement de publication et ne doivent pas être considérés comme validés par les seuls tests locaux.

## 11. Architecture technique

Fichiers principaux de la version fournie :

- `index.html` : interface principale.
- `assets/css/mathrush.css` : styles partagés et modèles visuels.
- `assets/js/config.js` : catégories, règles, modèles, compatibilités et difficulté.
- `assets/js/exercises.js` : génération des exercices.
- `assets/js/app.js` : rendu, orchestration, réponses, modes de jeu et réseau.
- `assets/js/progression.js` : progression.
- `assets/js/achievements.js` : trophées.
- `assets/js/player-profile.js` : profil et avatars.
- `labo.html` et `exercise-lab.html` : éditeur et compatibilité historique.
- `tests/smoke-tests.js` : tests automatisés.

Règle d'architecture : ne pas coder en dur les combinaisons dans plusieurs endroits. Les catégories, contenus, présentations, règles de compatibilité et designs doivent rester pilotables depuis un catalogue central, puis consommés par les générateurs et renderers.

## 12. Qualité, tests et critères d'acceptation

Une livraison est acceptable si :

1. `npm test` passe sans erreur.
2. Les scripts JavaScript sont syntaxiquement valides.
3. Chaque exercice généré possède une réponse valide.
4. La bonne réponse est toujours proposée lorsque l'exercice est à choix.
5. Le libellé visible correspond à la valeur validée.
6. Chaque combinaison autorisée catégorie/contenu/modèle produit un rendu correct.
7. Les combinaisons interdites ne sont jamais tirées.
8. Les modèles tactiles peuvent être remplis entièrement, sans élément inaccessible ou masqué.
9. Aucun élément à toucher ne chevauche un autre élément.
10. Le balayage remplit les cellules traversées et permet de les désélectionner.
11. Les séparations du camembert restent visibles dans tous les états.
12. Le nombre de parts du camembert correspond à la fraction ou au réglage attendu.
13. L'aperçu du Labo reste visible pendant l'édition et reflète les changements.
14. L'export du Labo est chargé correctement par le jeu.
15. Les modes Solo, Défi, Multijoueur et Duo à gogo conservent leurs parcours et règles.
16. Les tests sur appareils réels couvrent au minimum smartphone portrait, smartphone paysage et ordinateur.

Les tests automatisés ne remplacent pas les essais tactiles réels. Toute livraison doit distinguer explicitement les tests automatisés des vérifications sur appareils.

## 13. Priorités de réalisation

### Priorité 0 — fiabilité du jeu
- Aucune superposition des zones interactives.
- Réponses correctes toujours disponibles.
- Cohérence mathématique des visuels et des contenus.
- Fonctionnement tactile et souris.

### Priorité 1 — architecture de combinaisons
- Rendre les générateurs et présentations indépendants.
- Valider les compatibilités avant génération.
- Gérer plusieurs éléments manquants.
- Généraliser les règles aux tableaux, cases, arbres, repères et modèles tactiles.

### Priorité 2 — Labo visuel complet
- Bibliothèque avec aperçu réel de chaque modèle.
- Éditeur de design CSS visuel.
- Matrice de compatibilité et cible à trouver.
- Création/duplication/suppression de modèles et de combinaisons.
- Prévisualisation interactive persistante et export sûr.

### Priorité 3 — enrichissement pédagogique
- Plus de variantes d'arbres et éditeur de nœuds/flèches.
- Coordonnées avec plusieurs points, segments et distances.
- Nouvelles représentations de fractions, proportions, décimaux et puissances.
- Équilibrage des difficultés et statistiques pédagogiques.

## 14. Règle de livraison et maintenance

- Toute livraison doit partir du dernier ZIP fourni par l'utilisateur.
- Conserver les fichiers, ressources et avatars existants sauf demande contraire.
- Si plus de trois fichiers sont modifiés, fournir le projet complet en ZIP.
- Indiquer précisément les fichiers changés et les tests effectués.
- Ne jamais déclarer un test sur téléphone ou réseau réel s'il n'a pas été effectué.
- Ajouter un test de régression pour chaque défaut concret signalé par l'utilisateur.

---

**Document de référence :** ce cahier des charges décrit le périmètre et les règles attendues. Les éléments marqués comme « évolution attendue » ne doivent pas être interprétés comme déjà entièrement implémentés. Le code livré et ses tests restent la source de vérité pour l'état réellement fonctionnel.
