# Réponse-Moi !

## Installation
Publier `index.html` et le dossier `assets/` ensemble à la racine du site (GitHub Pages ou hébergement statique).

## Profil partagé
Le jeu utilise la clé `localStorage` `player_profile_v1`, commune au projet Drôle de quizz. Le pseudo, l'avatar, l'identifiant local et la liste d'amis sont réutilisés lorsque les deux jeux sont ouverts depuis le même navigateur et la même origine (même domaine et protocole). Les anciennes données `reponseMoiProfileV1` et `mathrush_player_profile_v1` sont migrées automatiquement au premier chargement.

Les avatars affichés proviennent de `assets/avatar/`. Le premier avatar est choisi aléatoirement si aucun avatar compatible n'existe. Le sélecteur d'avatars est replié par défaut.

## Supabase
Le fichier `assets/js/config.js` est repris du projet Drôle de quizz. Renseigner `SUPABASE_CONFIG.url` et `SUPABASE_CONFIG.anonKey` avec les valeurs publiques de votre projet Supabase. Dans l'archive source fournie, ces champs étaient vides.

Si un utilisateur est déjà connecté à Supabase dans le même navigateur, Réponse-Moi tente de synchroniser son pseudo et son avatar dans la table `player_profiles`, conformément au schéma fourni. L'identifiant local et la liste d'amis restent dans le profil partagé du navigateur : le schéma Supabase fourni ne contient pas de table d'amis ni de colonne pour ces données. Aucun identifiant secret n'est inclus.
