/* Configuration commune de la plateforme Jeux-Duel.
   Les jeux chargent ce fichier depuis ../assets/js/platform-config.js.
   Utiliser uniquement la clé publique Supabase (anon/publishable), jamais service_role. */
window.SUPABASE_CONFIG = window.SUPABASE_CONFIG || {
  url: "https://ipzdlrfnlnzupujygxri.supabase.co",
  anonKey: "sb_publishable_hpKEJjDQKfQrZe6TILknew_Oyodcv_n"
};
window.JEUX_PLATFORM_CONFIG = Object.freeze({
  siteRoot: "https://maxm2i.github.io/Jeux-Duel/",
  authRedirectPattern: "https://maxm2i.github.io/Jeux-Duel/**",
  profileKey: "player_profile_v1"
});
