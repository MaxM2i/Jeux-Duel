# Drôle de Quizz — projet modulaire

## Organisation
- `index.html` : site statique à publier sur GitHub Pages.
- `assets/js/game.js` : moteur existant et règles du jeu, avec commentaires par zones.
- `assets/js/game-config.js` : valeurs stratégiques centralisées.
- `assets/js/player-profile.js` / `assets/css/player-profile.css` : profil évolué fourni.
- `assets/js/settings.js` : paramètres et thème clair/sombre.
- `assets/js/ai-questions.js` : génération IA via le serveur.
- `assets/js/voice.js` : enregistrement, voix personnalisée, lecture et verrouillage des réponses.
- `assets/js/auth.js` : authentification Supabase et sauvegarde initiale du profil.
- `server/` : API Node pour OpenAI et ElevenLabs.
- `supabase/schema.sql` : table de profil protégée par RLS.

## Paramètres à modifier
`assets/js/game-config.js` contient `questions`, `onlineQuestions`, `pointsPerCorrectAnswer`, `answerTimeSeconds`, `voiceEnabled`, `topSignalEnabled` et `theme`. Le panneau ⚙️ permet de modifier les préférences locales. Le temps de réponse commence après l'énoncé et le signal vocal ; `0` signifie illimité.

## A. GitHub Pages
Décompresser le ZIP puis publier `index.html` et `assets/` à la racine du dépôt GitHub Pages. Le site doit conserver cette arborescence.

## B. Supabase (comptes)
1. Créer un projet sur https://supabase.com/.
2. Exécuter `supabase/schema.sql` dans SQL Editor.
3. Dans Project Settings → API, copier l'URL et la clé `anon`/publishable.
4. Renseigner `SUPABASE_CONFIG` dans `assets/js/config.js`.
5. Dans Authentication → URL Configuration, autoriser l'URL de ton GitHub Pages.
6. Le profil local reste accessible sans compte ; une connexion synchronise les données principales dans `player_profiles`.
Ne jamais exposer la clé `service_role`.

## C. Backend Node (Render, Railway ou équivalent)
1. Créer un service Node avec `server/` comme dossier racine.
2. Commande d'installation : `npm install`. Commande de démarrage : `npm start`.
3. Copier `server/.env.example` vers `.env` en local ou saisir les variables dans le panneau secret du fournisseur :
   - `OPENAI_API_KEY`
   - `ELEVENLABS_API_KEY`
   - `FRONTEND_ORIGIN` = URL GitHub Pages exacte
   - `OPENAI_MODEL` (par défaut `gpt-4o-mini`)
4. Déployer puis tester `https://TON-BACKEND/api/health`.
5. Modifier `window.API_BASE_URL` dans `assets/js/config.js` avec l'URL HTTPS du backend.

## D. Voix personnalisée
Dans les paramètres, enregistrer 30 à 60 secondes de sa propre voix, puis terminer l'enregistrement. Le serveur transmet l'échantillon à ElevenLabs pour créer une voix ; l'identifiant vocal est conservé sur l'appareil. Au lancement d'un salon, l'hôte partage cet identifiant aux participants pour qu'ils entendent la même voix. La disponibilité du clonage dépend de l'offre fournisseur. L'échantillon vocal est une donnée personnelle : obtenir le consentement explicite, limiter la conservation et prévoir sa suppression.

## E. Tests
Tester compte/connexion, génération IA, enregistrement vocal, lecture sur deux appareils, déverrouillage des réponses après le « Top », timer, duel local et multijoueur PeerJS sur deux réseaux différents.

## Sécurité et évolutions avant ouverture publique
Les routes IA/voix sont protégées par limitation de débit mais cette première version ne lie pas encore chaque appel à un utilisateur Supabase authentifié. Avant une ouverture publique, ajouter validation du JWT côté serveur, quotas et budgets par utilisateur, journalisation du consentement vocal et suppression des voix à la demande. Les historiques complets de parties ne sont pas encore synchronisés dans le cloud.


## Correctifs de la version du 22/11/2026

- L'activation de `createOnline` est centralisée dans `updateSetupActions()` : le bouton dépend maintenant du mode en ligne réel (Multijoueur **ou Défi en ligne**), d'une thématique choisie et d'un pseudo renseigné.
- Les résultats des défis et des salons en ligne utilisent un podium commun (`podiumHTML`) et une animation de confettis (`launchWinnerConfetti`).
- En partie en ligne, chaque appareil lit la question avec la voix de l'hôte. Chaque client envoie ensuite `voiceReady`. Lorsque tous les appareils ont terminé la lecture, l'hôte prononce le signal « Top » et diffuse `questionStart`.
- Le chronomètre de réponse commence après le signal, pas au début de la lecture. L'hôte reste l'autorité pour accepter les réponses et applique une petite marge technique réseau de 1,5 seconde afin de ne pas pénaliser les appareils qui reçoivent le signal avec un léger retard.
- Les principaux réglages de durée restent dans `assets/js/game-config.js`.

Les scripts `assets/js/game.js` et `assets/js/voice.js` ont été vérifiés avec `node --check`. Un véritable test multi-appareils reste nécessaire sur le réseau de production (PeerJS/STUN/TURN et voix distante).

## Intégration Jeux-Duel (plateforme commune)
Le profil et l'authentification utilisent maintenant `../assets/js/platform-config.js` et `../assets/js/platform-auth.js`, communs aux trois jeux. Les avatars sont centralisés dans `../assets/avatar/`. L'inscription transmet l'URL courante comme destination de confirmation Supabase. Voir `../README-PLATEFORME.md` pour les URL autorisées et l'ordre des migrations.


## Règles de chronométrage — « Dès la première bonne réponse » et « Bonus au plus rapide »

- Les réponses restent verrouillées pendant toute la lecture de la question sur chaque appareil.
- Le chronomètre local commence uniquement après la fin de la lecture (ou le délai de lecture configuré si la voix est désactivée), puis après le signal « Top ».
- Chaque invité transmet à l'hôte l'instant exact de déverrouillage de ses réponses et l'instant de sa validation. L'hôte convertit ces instants sur son horloge grâce à l'estimation de décalage PeerJS.
- Le classement du bonus au plus rapide repose sur les instants de validation convertis sur l'horloge de l'hôte, parmi les bonnes réponses.
- Pour « Dès la première bonne réponse », l'hôte diffuse une échéance absolue dès la première bonne réponse. Les appareils verrouillent leurs réponses à cette échéance et l'hôte vérifie une seconde fois l'horodatage de chaque réponse reçue : toute validation postérieure est refusée.
- Cette synchronisation est une estimation réseau basée sur ping/pong ; elle réduit les écarts d'horloge mais ne remplace pas un serveur de jeu autoritaire à faible latence.


### Chronométrage du mode « Dès la première bonne réponse »

Chaque invité envoie à l'hôte l'horodatage local du déverrouillage des réponses (`answerWindowStarted`) puis celui de sa validation (`clientAnsweredAt`). L'hôte convertit ces deux instants sur sa référence temporelle à l'aide du décalage d'horloge estimé lors de l'échange PeerJS. Il compare ainsi les instants absolus plutôt que les seuls chronos locaux. Lorsqu'une première bonne réponse est validée, l'hôte diffuse une échéance absolue ; chaque appareil la convertit sur son horloge locale et affiche son propre décompte. L'hôte reste autoritaire et rejette toute validation reçue après cette échéance.

Le décalage d'horloge est estimé par ping/pong réseau ; il est donc approximatif et dépend de la latence. Pour un arbitrage anti-triche de niveau compétitif, un serveur de jeu autoritaire serait nécessaire.

Lors de la création d'un salon, le panneau d'invitation des amis enregistrés est placé avant les autres panneaux. Il reste masqué si aucun ami n'est enregistré.


## Historique des confrontations entre amis

La carte « Statistiques & records » est désormais accessible depuis l’accueil. Elle regroupe les statistiques personnelles, les records et la comparaison avec les amis. Le bouton « Historique » affiche les parties communes, les scores et le vainqueur de chaque confrontation.

### Migration Supabase à appliquer

Avant de déployer cette version, exécuter dans **Supabase → SQL Editor** le fichier :

`supabase/friend_match_history_and_results_migration.sql`

Cette migration ajoute :
- l’enregistrement des résultats finaux d’un salon par son hôte (`save_room_results`) ;
- la comparaison des résultats des amis (`get_friend_comparison`) ;
- la consultation de l’historique commun (`get_friend_match_history`).

Les résultats en ligne sont enregistrés pour les joueurs connectés à Supabase et membres du salon. Les parties locales hors connexion ne sont pas partagées entre amis.

Après une partie en ligne, chaque participant peut demander une revanche ou une belle. L’hôte peut accepter ou décliner la demande, puis lancer la partie suivante. Le score de la confrontation en cours reste affiché entre les manches de revanche.
