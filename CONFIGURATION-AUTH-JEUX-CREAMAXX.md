# Configuration des comptes Jeux Créamaxx

## Ce que le code ajoute
- Connexion OAuth partagée depuis la page d’accueil, Drôle de Quizz et Réponse-Moi : Google, Facebook, Apple, Microsoft (Azure), Discord et GitHub.
- Le module commun accepte également Apple, Bitbucket, Figma, GitLab, Kakao, LinkedIn OIDC, Notion, Slack OIDC, Spotify, Twitch, Twitter et Zoom.
- Invitation d’un nouvel utilisateur par e-mail depuis l’espace amis. L’invitation est envoyée par Supabase Auth, avec les métadonnées de l’invitant.
- À la création du compte invité, le trigger SQL crée une demande d’ami à accepter dans son profil.

## Étapes obligatoires dans Supabase
1. Déployer l’Edge Function `invite-friend` (dossier `supabase/functions/invite-friend`).
2. Définir le secret `SITE_URL=https://maxm2i.github.io/Jeux-Duel/` pour la fonction. Les secrets Supabase URL, anon et service-role sont fournis automatiquement à l’environnement Edge Function. Ne jamais copier la service-role key dans le navigateur ou GitHub Pages.
3. Exécuter `supabase/migrations/20261130_friend_email_invites.sql` dans le SQL Editor. Les tables `public.friendships` et `public.player_profiles` doivent déjà exister (elles sont définies dans les schémas Supabase présents dans les dossiers des jeux).
4. Dans Authentication > URL Configuration, autoriser `https://maxm2i.github.io/Jeux-Duel/**` comme Redirect URL et définir le Site URL sur `https://maxm2i.github.io/Jeux-Duel/`.
5. Dans Authentication > Sign In / Providers, activer les fournisseurs voulus et renseigner pour chacun le Client ID et le Client Secret obtenus chez le fournisseur. Configurer l’URL de callback Supabase affichée dans le dashboard chez Google, Meta/Facebook, Apple, Microsoft, Discord, GitHub, etc.
6. Pour Google, créer un OAuth Client ID de type Web dans Google Cloud. Pour Facebook, créer/configurer une application Meta et activer Facebook Login. Les boutons ne peuvent fonctionner qu’après activation et configuration des identifiants côté Supabase et chez le fournisseur.

## Limite importante pour les invitations
Supabase Auth `inviteUserByEmail` envoie un e-mail d’invitation uniquement si l’adresse ne possède pas déjà un compte. Si l’adresse est déjà inscrite, l’interface affiche un message demandant d’utiliser le code ami ; aucun e-mail n’est envoyé dans ce cas. Le template Auth d’invitation doit contenir le lien de confirmation prévu par Supabase (par exemple `{{ .ConfirmationURL }}`).

## Diagnostic du mail de confirmation
L’événement `user_confirmation_requested` signifie que Supabase a demandé une confirmation ; il ne certifie pas la livraison. Pour le diagnostic, consulter les Auth Logs et les logs d’envoi au même horodatage. Vérifier notamment les erreurs SMTP de connexion/authentification, les limitations Gmail et le template.
