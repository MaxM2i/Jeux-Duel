# Jeux-Duel — plateforme multi-jeux

## Publication GitHub Pages

Publier le contenu de ce dossier à la racine du dépôt `Jeux-Duel`. La page d'accueil est `index.html` et les jeux sont accessibles depuis :
- `drole-de-quizz-project/`
- `Reponse-Moi/`
- `MathRush_modulaire/`

Les avatars sont centralisés dans `assets/avatar/`. Les trois jeux les chargent maintenant depuis `../assets/avatar/` ; ne recrée pas de dossiers d'avatars dans les sous-projets.

## Compte commun Supabase

Les trois jeux chargent `assets/js/platform-config.js` et `assets/js/platform-auth.js`. La configuration Supabase est centralisée dans `assets/js/platform-config.js` (URL de projet + clé publique publishable). La clé `service_role` ne doit jamais être ajoutée au dépôt.

Les sessions Supabase sont partagées entre les trois jeux parce qu'ils sont servis sous la même origine GitHub Pages et utilisent le même projet Supabase. Le profil local partagé utilise `player_profile_v1` dans le stockage du navigateur.

### Réglages du tableau de bord Supabase

Dans **Authentication → URL Configuration** :
- **Site URL** : `https://maxm2i.github.io/Jeux-Duel/`
- **Redirect URLs** : `https://maxm2i.github.io/Jeux-Duel/**`
- Facultatif en local : `http://localhost:5500/**` et `http://127.0.0.1:5500/**`

Chaque inscription transmet aussi l'URL de la page du jeu courant (`emailRedirectTo`) : après confirmation, le joueur revient dans le jeu depuis lequel il a créé son compte. Si un futur jeu est publié sous un autre domaine/dépôt, ajouter son URL à la liste autorisée.

### Tables / migrations

Les projets conservent les scripts SQL existants dans `drole-de-quizz-project/supabase/`. Pour un projet Supabase neuf, exécuter dans cet ordre :
1. `drole-de-quizz-project/supabase/schema.sql`
2. `drole-de-quizz-project/supabase/friends_and_invitations_migration.sql`
3. `drole-de-quizz-project/supabase/stats_room_presence_migration.sql`
4. `drole-de-quizz-project/supabase/fix_friend_avatars.sql`
5. `supabase/migrations/20261207_presence_mathrush_history.sql`

Les fichiers `drole_de_quizz_supabase_schema.sql` et `drole_de_quizz_friends_invitations_migration.sql` sont des copies nommées pour référence et ne doivent pas être exécutés une seconde fois.

## MathRush

MathRush utilise maintenant la même authentification, le même profil et les mêmes tables d'amis. Le parcours, les niveaux, les exercices, le labo, les duels et le multijoueur existants restent gérés par ses modules propres. Le bloc de compte et les amis sont accessibles depuis **Mon profil**.

## Backend Drôle de quizz

`API_BASE_URL` dans `drole-de-quizz-project/assets/js/config.js` reste réservé au backend IA/voix. `http://localhost:3000` ne sert pas à l'authentification Supabase. Il faudra le remplacer par l'URL HTTPS du backend si les fonctions IA/voix sont utilisées en production.


## Authentification et invitations e-mail (30/11/2026)
- Connexion sociale commune ajoutée à la page d’accueil, Drôle de Quizz et Réponse-Moi : Google, Facebook, Apple, Microsoft, Discord et GitHub. Le service partagé accepte aussi plusieurs autres fournisseurs OAuth Supabase.
- Invitation d’un ami par e-mail ajoutée aux espaces amis des trois interfaces. Elle utilise l’Edge Function `supabase/functions/invite-friend` et le template d’invitation Auth de Supabase.
- Pour activer l’envoi : déployer la fonction, exécuter `supabase/migrations/20261130_friend_email_invites.sql`, et suivre `CONFIGURATION-AUTH-JEUX-CREAMAXX.md`. Aucun secret `service_role` n’est placé dans le site.
- Les fournisseurs OAuth doivent être activés et configurés dans Supabase et chez leurs fournisseurs respectifs avant utilisation.


## Mise à jour Auth / espace amis (décembre 2026)

- Les interfaces Jeux Créamaxx, Drôle de Quizz, Réponse-Moi et MathRush n'affichent actuellement que Google, Discord et GitHub comme connexions sociales.
- MathRush utilise désormais le même panneau de compte et d'amis : code ami, ajout par code, amis, demandes reçues et invitation par e-mail via la fonction Supabase `invite-friend`.
- Les dimensions, espacements et champs du panneau de compte MathRush sont harmonisés avec la feuille de style partagée `assets/css/platform.css`.
- Les autres fournisseurs restent disponibles dans le code d'authentification mais ne sont pas présentés dans l'interface tant qu'ils ne sont pas activés/configurés.


## Présence globale et défis MathRush (07/12/2026)

- `assets/js/presence.js` est chargé par la plateforme et les trois jeux. Il affiche les joueurs connectés, leurs avatars, leurs statuts et le jeu sur lequel ils souhaitent jouer.
- Les statuts sont enregistrés dans le profil Supabase : `available` (Prêt à jouer sur…), `add_friends` (Ajouter moi en amis), `waiting` (En attente d’un joueur sur…) et `dnd` (Ne pas déranger !).
- La présence est actualisée toutes les 30 secondes ; un joueur est considéré hors ligne après 90 secondes sans actualisation.
- La feuille `assets/css/platform.css` est aussi chargée par Drôle de Quizz et Réponse-Moi afin d'utiliser le même rendu des boutons Google, Discord et GitHub que la plateforme.
- MathRush propose maintenant une demande de revanche ou de belle avec acceptation/déclinement explicites. Les résultats des duels entre amis sont conservés dans `mathrush_friend_matches`, avec un bilan des victoires, défaites et égalités dans l'espace compte MathRush.
- Exécuter également `supabase/migrations/20261207_presence_mathrush_history.sql` dans le SQL Editor Supabase après le schéma principal et les migrations amis. Cette migration ajoute les colonnes de statut, la table de présence, les fonctions de liste des joueurs et l'historique MathRush.
- L'historique MathRush est réservé aux duels entre deux comptes connectés qui sont déjà amis dans Supabase. Les duels invités/anonymes et les adversaires qui ne sont pas amis ne sont pas ajoutés à l'historique.
