# Joueurs virtuels — Jeux Créamaxx

## Ce qui est ajouté
- Module partagé `assets/js/presence.js`, chargé par la plateforme et les trois jeux.
- Panneau flottant « Joueurs en ligne » avec filtres Tous / Amis / Bots.
- Population locale de 10 à 30 profils virtuels avec pseudos variés, niveaux, taux de réussite, temps moyen, victoires/défaites, séries et jeu favori.
- Statut humain modifiable et heartbeat Supabase toutes les 30 secondes ; lecture des joueurs humains via `get_online_players`.
- Invitations de bots différées et réponses acceptées/refusées selon un taux lié à leur niveau.
- Événement d'intégration envoyé lorsqu'un bot accepte : `jeux:bot-challenge-request`.

## Transparence
Les profils virtuels sont explicitement marqués « BOT ». Leur population et leurs statistiques sont simulées dans le navigateur : ils ne sont pas des comptes Supabase et leurs statistiques ne sont pas persistées. Les invitations sont simulées également.

## Intégration gameplay restant à faire
Pour rendre les bots réellement jouables, chaque moteur doit écouter `jeux:bot-challenge-request` et lancer une vraie session contre le profil reçu. Le module partagé ne peut pas fabriquer à lui seul les questions, réponses et règles spécifiques de MathRush, Drôle de Quizz et Réponse-Moi. L'événement contient `{ bot, game, kind, automatic }`. Il faut ensuite connecter les IA de réponse et les écrans de partie de chaque jeu.

## Supabase
Le statut et la présence des joueurs humains utilisent la migration existante :
`supabase/migrations/20261207_presence_mathrush_history.sql`.
À exécuter dans Supabase SQL Editor si ce n'est pas déjà fait. La présence humaine nécessite une session connectée. Le panneau des bots reste visible sans connexion.
