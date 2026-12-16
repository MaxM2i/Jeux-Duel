# MathRush — version modulaire

## Structure

```text
MathRush_modulaire/
├── index.html
└── assets/
    ├── avatar/                 # Tes images d'avatar, non incluses dans l'archive
    ├── css/
    │   ├── mathrush.css        # Styles principaux
    │   └── player-profile.css  # Styles du profil
    └── js/
        ├── config.js           # Catalogue des modes et réglages de difficulté
        ├── exercises.js        # Génération des exercices solo
        ├── progression.js      # Étapes et progression par mode
        ├── achievements.js     # Définition des trophées
        ├── player-profile.js   # Gestion du profil et des avatars
        └── app.js              # Interface, orchestration, duel et multijoueur
```

## Ajouter un type d'exercice

1. Ajouter une entrée dans `MathRushConfig.MODES` dans `assets/js/config.js`.
2. Ajouter un cas dans `createSoloExercise()` dans `assets/js/exercises.js`.
3. Retourner un objet normalisé contenant au minimum :
   - `mode` : identifiant du mode ;
   - `type` : type d'affichage (`choice`, `round`, `coordinates`, `percent`, etc.) ;
   - `ans` : réponse attendue ;
   - `opts` : choix proposés si le type est à choix.
4. Ajouter son rendu dans `renderSolo()` dans `assets/js/app.js` si son type d'affichage est nouveau.
5. Ajouter au besoin ses trophées dans `assets/js/achievements.js`.

## Modifier la difficulté

Les 7 profils de difficulté sont centralisés dans `assets/js/config.js`, tableau `DIFFICULTY`.
Les valeurs `complexA`, `complexB`, `complexC`, `tables`, `maxFactor`, `roundingUnits`,
`coordinateMax`, `percentages` et `bases` contrôlent les générateurs.

La progression calcule un palier à partir de la section et du niveau dans
`assets/js/progression.js` (`difficultyFor`) et l'application appelle ce palier lors de
la création d'un exercice. Le réglage peut être changé sans réécrire les générateurs.

## Progression, statistiques et trophées

- Chaque mode possède maintenant sa propre progression : section, niveau et niveaux terminés.
- Les anciens joueurs sont migrés sans perdre leur progression : l'ancien parcours est repris dans « Tout mélangé ».
- Les autres modes démarrent au niveau 1.
- Chaque mode conserve ses statistiques jouées / réussies.
- Les étapes sont affichées en trois jalons : Découverte (1–5), Entraînement (6–10), Défi (11–15).
- Les trophées sont calculés depuis les statistiques et affichés dans le profil.

## Données et compatibilité

- Sauvegarde locale conservée dans `localStorage` (`mathrush_app_save`).
- Le profil et les avatars utilisent la clé existante `player_profile_v1`.
- Les fichiers d'avatar ne sont pas inclus : copie ton dossier `assets/avatar/` actuel dans ce projet.
- PeerJS est conservé pour les fonctionnalités réseau existantes et nécessite une connexion Internet.
- Cette version reste une application front-end : les sauvegardes restent sur l'appareil / navigateur, sans compte ni synchronisation serveur.

## Lancer et publier

Ouvrir `index.html` via un serveur local ou publier le contenu du dossier à la racine du dépôt GitHub Pages.
Évite d'ouvrir directement le fichier en `file://` pour tester les connexions PeerJS.

## Tests automatisés

Avec Node.js installé, exécuter `npm test` à la racine pour vérifier les générateurs, les jalons et les trophées.

## Compte commun Jeux-Duel
Depuis **Mon profil**, tu peux créer un compte ou te connecter au même compte Supabase que Drôle de quizz et Réponse-Moi, consulter ton code ami, envoyer des demandes et gérer tes amis. Le profil local utilise `player_profile_v1`. Les avatars sont centralisés dans `../assets/avatar/`. Le parcours, le labo et les règles de jeu restent dans les fichiers propres à MathRush. Voir `../README-PLATEFORME.md` pour les réglages de publication.


## Galerie des écrans (`ecrans.html`)

Ouvrir `ecrans.html` à la racine pour parcourir les variantes par catégorie.
La galerie utilise le catalogue de `config.js` et les générateurs de `exercises.js`.
Chaque combinaison catégorie/modèle/interaction peut être validée ou retirée ; les décisions restent dans le navigateur et peuvent être exportées en JSON.

Deux présentations supplémentaires sont disponibles dans le jeu en solo :
- `touch-equivalence-choices` : une valeur à identifier puis deux choix de représentations (blocs simples, carré 100, carré barré ou camembert).
- `touch-fill-question` : consigne compacte en haut et modèle tactile à remplir occupant la zone principale.

Les deux présentations sont volontairement limitées au mode Solo dans cette version, le rendu des modes Défi/Multijoueur existants n'ayant pas encore été adapté à ces deux nouveaux types.


## Galeries interactives des écrans

- `ecrans.html` présente les modèles actifs du catalogue par catégorie, avec des exercices réellement générés par `exercises.js`. Les variantes peuvent être validées, retirées ou régénérées.
- `ecrans_par_categories.html` présente les écrans générés par catégorie, un écran par modèle réellement générable dans cette catégorie.
- Les deux pages chargent `assets/js/gallery-player.js` et `assets/css/mathrush.css` : consignes, visuels et interactions suivent les composants du mode Solo. Les réponses se sélectionnent/saisissent, puis se valident ; les modèles tactiles acceptent le toucher et le glissement. La galerie ne modifie pas la progression du joueur.


### Correctifs des modèles tactiles et des galeries (3 décembre 2026)

- Carré 100 en remplissage : limite de 55 cases maximum. En lecture, il peut afficher jusqu'à 200 unités en empilant deux carrés de 100.
- Carré barré : 10 barres par carré, 10 unités par barre, avec empilement de plusieurs carrés jusqu'à 200 unités.
- Camembert strictement réservé à la catégorie Fractions, avec 2 à 8 parts.
- Les choix visuels Carré 100 et Carré barré affichent autant de modèles superposés que nécessaire ; les choix en blocs bleus n'affichent plus de résultat chiffré sous les blocs.
- Correction du caractère « undefined » dans les consignes de puissances.
- `ecrans.html` conserve un sélecteur d'interactions (natif, clavier, choix en grille, curseur étagé/libre et disposition Duo). `ecrans_par_categories.html` continue d'afficher les exercices réels par catégorie.


### Règles des modèles tactiles (mise à jour)
- **Carré 100** : grille 10 × 10 ; en remplissage tactile, ne jamais demander plus de 55 cases. Pour les valeurs supérieures, utiliser plusieurs grilles ou un autre modèle.
- **Carré-bar** : groupes de 10 cases, empilables/juxtaposables. Pour les nombres entiers, plage de 10 à 300 par pas de 10 (189 est donc exclu). Pour les décimaux et fractions en dixièmes, une case vaut 0,1 ou 1/10 : 1,3 = 13 cases et 25/10 = 25 cases. Le modèle n'est pas réservé aux pourcentages.
- **Camembert** : fractions uniquement, avec un dénominateur compris entre 2 et 8.
- Les galeries et le jeu partagent les mêmes générateurs et règles de compatibilité.
