# Réponse-Moi ! — version 6

## Profil joueur partagé
Réponse-Moi utilise maintenant la même clé locale et le même format de profil que Drôle de quizz :
- `localStorage` : `player_profile_v1`
- pseudo : `name`
- avatar : nom du fichier dans `assets/avatar/` (ou `custom` + `customAvatar`)
- identifiant local : `id`
- liste locale historique : `friends`

Les jeux partagent ces données lorsqu'ils sont servis depuis la même origine (même domaine, protocole et port). L'authentification Supabase utilise le même projet et la même clé de stockage de session que Drôle de quizz.

## Configuration Supabase
`assets/js/config.js` reprend l'URL de projet et la clé publique publishable du dossier Drôle de quizz fourni. Cette clé est destinée au navigateur ; aucune clé `service_role` n'est intégrée. `API_BASE_URL` reste configuré sur localhost, mais Réponse-Moi n'utilise pas ce backend pour les fonctionnalités ajoutées ici.

### Installation SQL — ordre obligatoire
Dans Supabase > SQL Editor, exécuter une seule fois dans cet ordre :
1. `supabase/schema.sql` — profils, amitiés, salons, membres, réponses, résultats, vues et politiques RLS.
2. `supabase/friends_and_invitations_migration.sql` — codes amis, invitations directes et RPC de demandes.
3. `supabase/stats_room_presence_migration.sql` — statistiques persistantes et présence réseau.
4. `supabase/fix_friend_avatars.sql` — RPC des amis avec `custom_avatar`.

Le fichier `drole_de_quizz_supabase_schema.sql` est le nom original du schéma principal fourni dans Drôle de quizz ; il est conservé comme copie de référence. Ne pas exécuter les deux schémas principaux.

### Fonctionnalités de profil en ligne
- Connexion / création de compte Supabase Auth.
- Synchronisation du pseudo et de l'avatar vers `player_profiles`.
- Code ami généré par Supabase (`friend_code`).
- Demande d'ami par code via `send_friend_request_by_code`.
- Demandes reçues via `get_pending_friend_requests`, acceptation/refus dans `friendships`.
- Liste d'amis via `get_friend_profiles`.

Les amis en ligne nécessitent une connexion. Les anciens noms d'amis saisis localement restent visibles comme contacts historiques, mais ne sont pas automatiquement convertis en relations Supabase.

## Déploiement
Conserver `index.html`, `assets/` et `supabase/` dans la même racine. Le jeu reste une application statique ; les avatars sont chargés depuis `assets/avatar/`.

## Vérifications
Contrôles syntaxiques JavaScript et structure HTML réalisés. La connexion réelle au projet Supabase et les appels RPC nécessitent un test depuis le domaine autorisé du projet.

## Intégration Jeux-Duel
Le jeu partage désormais l'identité `player_profile_v1`, l'authentification Supabase et les amis avec Drôle de quizz et MathRush. La configuration commune et les scripts sont chargés depuis `../assets/js/`. Les avatars sont centralisés dans `../assets/avatar/`. Voir `../README-PLATEFORME.md` pour la configuration Supabase.
