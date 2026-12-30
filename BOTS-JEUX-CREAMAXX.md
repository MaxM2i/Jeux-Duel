# Bots et profils — Jeux Créamaxx

## Identité persistante
Le roster contient 24 bots générés à partir d'une graine fixe : mêmes identités, pseudos et avatars sur tous les navigateurs/appareils. Les résultats des bots sont ensuite conservés localement sous `jeux_creamaxx_bot_roster_v3`, donc leurs statistiques de confrontation évoluent sur le navigateur utilisé. Les avatars ne sont plus tirés à chaque affichage.

## Jeu réel raccordé
- **MathRush** : le bot rejoint le vrai duel local, répond aux exercices générés par le moteur, avec un délai lié à son temps moyen et une précision liée à son niveau.
- **Drôle de Quizz** : le bot rejoint le vrai défi local, répond aux questions de la banque du jeu et participe au score sur chaque manche.
- **Réponse-Moi** : le bot rejoint une partie réelle en mode défi chronométré, choisit des réponses de la banque du thème, marque les points prévus par le jeu et joue à tour de rôle avec le joueur.

Les trois adaptateurs utilisent le même événement `jeux:bot-challenge-request` et les vraies mécaniques de partie de chaque jeu.

## API commune
`window.JeuxPresence` expose `bots`, `getBot(id)`, `challenge(id)`, `notify()` et `botAnswer(bot, question)`. Les événements sont `jeux:bot-challenge-request` avec `{bot, game, kind, automatic}`.

## Limites à connaître
Les identités de base sont déterministes et donc identiques entre appareils ; les statistiques de confrontation (victoires/défaites) restent locales au navigateur. Pour partager aussi ces statistiques entre appareils, il faudra les stocker dans une table Supabase `virtual_players`. Les profils sont stockés localement dans le navigateur, tandis que les statistiques des joueurs humains sont synchronisées dans Supabase si la migration est appliquée.

## Profil joueur
L'espace joueur de la plateforme permet maintenant de modifier le pseudo et de choisir un avatar parmi la galerie commune. Les changements sont enregistrés dans `player_profile_v1`, événement `jeux-profile-updated`, puis synchronisés vers `player_profiles` si le compte Supabase est connecté. Les jeux qui utilisent le profil partagé reprennent cette identité.

## Statistiques des joueurs humains
La présence synchronise désormais un agrégat des statistiques locales vers `player_public_stats` toutes les 60 secondes lorsque le joueur est connecté. Les autres joueurs connectés voient un résumé des activités et réussites. Les statistiques détaillées restent dans l'espace personnel.

Migration supplémentaire à exécuter : `supabase/migrations/20261230_player_public_stats.sql`.

## Invitations, défis et classements (30/12/2026)
- Les invitations entre comptes humains sont conservées dans `game_challenges` : elles sont visibles depuis le panneau social de la plateforme et des trois jeux, peuvent être acceptées/refusées par le destinataire et annulées par l'expéditeur. Elles expirent au bout de cinq minutes.
- Les bots peuvent proposer des défis avec plusieurs formats affichés avant acceptation. La proposition reste dans le panneau pendant cinq minutes. Un défi envoyé à un bot reçoit une réponse aléatoire après un délai variable de 5 secondes à 2 minutes.
- Le tableau de bord propose un classement général, un classement par jeu et des classements Solo, Défis et Multijoueur. Les bots sont affichés avec une mention BOT ; leurs scores de confrontation restent toutefois locaux au navigateur.
- Migration à exécuter après `20261230_player_public_stats.sql` : `supabase/migrations/20261230_challenges_leaderboards.sql`.

### Limites techniques
Les invitations humaines sont synchronisées entre appareils via Supabase, mais l'acceptation enregistre le statut du défi : elle ne crée pas à elle seule une salle réseau PeerJS ni ne force l'ouverture d'une partie distante. Les bots actuels jouent dans les adaptateurs locaux des jeux ; ils ne sont pas des comptes Supabase et ne peuvent donc pas être des adversaires PeerJS réellement connectés. Les classements humains utilisent les agrégats synchronisés disponibles ; certaines catégories restent à zéro tant que les jeux ne remontent pas leurs compteurs de mode correspondants. Les scores des bots sont des statistiques locales de démonstration.
