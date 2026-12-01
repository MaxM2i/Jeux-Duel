/* Services communs : authentification, profil et amis Supabase pour tous les jeux. */
(() => {
  'use strict';
  const cfg = window.SUPABASE_CONFIG || {};
  const profileKey = window.JEUX_PLATFORM_CONFIG?.profileKey || 'player_profile_v1';
  const scriptUrl = document.currentScript?.src || new URL('assets/js/platform-auth.js', location.href).href;
  const assetsRoot = new URL('../', scriptUrl);
  const avatarUrl = value => {
    if (!value) return '';
    if (value === 'custom') return '';
    if (/^(https?:|data:image:)/i.test(value)) return value;
    return new URL('avatar/' + encodeURIComponent(String(value).replace(/^.*\/avatar\//, '').replace(/^assets\/avatar\//, '')), assetsRoot).href;
  };
  let client = null;
  if (cfg.url && cfg.anonKey && window.supabase?.createClient) {
    client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
  function readProfile() {
    try { return JSON.parse(localStorage.getItem(profileKey) || 'null') || {}; }
    catch (_) { return {}; }
  }
  function writeProfile(p) {
    localStorage.setItem(profileKey, JSON.stringify(p));
    window.dispatchEvent(new CustomEvent('jeux-profile-updated', { detail: { profile: p } }));
  }
  function ensureIdentity() {
    const p = readProfile();
    // Ne crée pas un profil vide avant que le jeu ait pu migrer ses anciennes données.
    if (!Object.keys(p).length) return p;
    let changed = false;
    if (!p.id) { p.id = 'JD-' + Math.random().toString(36).slice(2, 8).toUpperCase(); changed = true; }
    const normalizedName = String(p.name || p.pseudo || 'Joueur').trim().slice(0, 24) || 'Joueur';
    if (p.name !== normalizedName || p.pseudo !== normalizedName) { p.name = normalizedName; p.pseudo = normalizedName; changed = true; }
    if (changed) writeProfile(p);
    return p;
  }
  async function getUser() {
    if (!client) return null;
    const { data, error } = await client.auth.getUser();
    if (error) return null;
    return data?.user || null;
  }
  async function syncProfile() {
    if (!client) return { error: new Error('Supabase indisponible.') };
    const user = await getUser();
    if (!user) return { error: new Error('Connecte-toi pour synchroniser ton profil.') };
    const p = ensureIdentity();
    const avatar = p.avatar || null;
    const row = {
      user_id: user.id,
      display_name: String(p.name || p.pseudo || 'Joueur').slice(0, 24),
      avatar,
      custom_avatar: avatar === 'custom' ? (p.customAvatar || p.custom_avatar || null) : (p.customAvatar || p.custom_avatar || null),
      updated_at: new Date().toISOString()
    };
    const result = await client.from('player_profiles').upsert(row, { onConflict: 'user_id' });
    if (!result.error) window.dispatchEvent(new CustomEvent('jeux-profile-synced', { detail: { user } }));
    return result;
  }
  async function signInWithProvider(provider) {
    if (!client) throw new Error('Supabase indisponible.');
    const allowed = ['google','facebook','apple','azure','discord','github','gitlab','bitbucket','linkedin_oidc','notion','slack_oidc','spotify','twitch','twitter','zoom','figma','kakao','workos','snapchat','keycloak'];
    if (!allowed.includes(provider)) throw new Error('Fournisseur de connexion non pris en charge.');
    const redirect = new URL(location.href); redirect.search = ''; redirect.hash = '';
    const { data, error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: redirect.toString() } });
    if (error) throw error; return data;
  }
  async function inviteFriendByEmail(email) {
    if (!client) throw new Error('Supabase indisponible.');
    const clean = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('Saisis une adresse e-mail valide.');
    const { data, error } = await client.functions.invoke('invite-friend', { body: { email: clean } });
    if (error) throw error; if (data?.error) throw new Error(data.error); return data;
  }
  async function signUp(email, password) {
    if (!client) throw new Error('Supabase n’est pas configuré.');
    const redirect = new URL(location.href);
    redirect.search = '';
    redirect.hash = '';
    return client.auth.signUp({
      email: String(email || '').trim(),
      password,
      options: { emailRedirectTo: redirect.toString() }
    });
  }
  async function loadFriends() {
    if (!client) throw new Error('Supabase indisponible.');
    const [friends, requests, me] = await Promise.all([
      client.rpc('get_friend_profiles'),
      client.rpc('get_pending_friend_requests'),
      getUser()
    ]);
    if (friends.error) throw friends.error;
    if (requests.error) throw requests.error;
    return { friends: friends.data || [], requests: requests.data || [], user: me };
  }
  async function refreshSharedUI() {
    const status = document.getElementById('platformAuthStatus');
    const localIdentity = ensureIdentity();
    document.querySelectorAll('#platformLocalPlayerId, #profileIdentifier').forEach(node => {
      node.textContent = localIdentity.id || '—';
    });
    const fields = document.getElementById('platformLoginFields');
    const signOut = document.getElementById('platformSignOut');
    const friendPanel = document.getElementById('platformFriendsPanel');
    if (!client) {
      if (status) status.textContent = 'Connexion indisponible : vérifie la configuration Supabase.';
      if (fields) fields.hidden = false;
      if (signOut) signOut.hidden = true;
      if (friendPanel) friendPanel.hidden = true;
      return;
    }
    const { data } = await client.auth.getSession();
    const session = data?.session;
    if (fields) fields.hidden = !!session;
    if (signOut) signOut.hidden = !session;
    if (friendPanel) friendPanel.hidden = !session;
    if (status) status.textContent = session ? `Connecté avec ${session.user.email}` : 'Non connecté. Ton profil local reste disponible.';
    if (!session) return;
    await syncProfile();
    await renderFriends();
  }
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function friendAvatar(f) {
    const custom = f.custom_avatar;
    const src = custom?.startsWith('data:image/') ? custom : avatarUrl(f.avatar);
    return src ? `<img class="platform-friend-avatar" src="${esc(src)}" alt="" loading="lazy">` : '<span class="platform-friend-avatar platform-avatar-fallback">🙂</span>';
  }
  async function renderFriends() {
    const codeNode = document.getElementById('platformFriendCode');
    const list = document.getElementById('platformFriendsList');
    const requestsNode = document.getElementById('platformFriendRequests');
    if (!client) return;
    const user = await getUser();
    if (!user) return;
    const { data: row, error } = await client.from('player_profiles').select('friend_code').eq('user_id', user.id).maybeSingle();
    if (codeNode) codeNode.textContent = error ? 'Indisponible' : (row?.friend_code || 'Création en cours…');
    try {
      const { friends, requests } = await loadFriends();
      if (list) list.innerHTML = friends.length ? friends.map(f => `<div class="platform-friend-row">${friendAvatar(f)}<span>${esc(f.display_name)}</span><button type="button" class="platform-remove-friend" data-remove="${esc(f.user_id)}">Retirer</button></div>`).join('') : '<p class="platform-muted">Aucun ami pour le moment.</p>';
      if (requestsNode) requestsNode.innerHTML = requests.length ? requests.map(r => `<div class="platform-friend-row">${friendAvatar(r)}<span>${esc(r.display_name || 'Joueur')}</span><button type="button" data-accept="${esc(r.id)}">Accepter</button><button type="button" data-decline="${esc(r.id)}">Refuser</button></div>`).join('') : '<p class="platform-muted">Aucune demande reçue.</p>';
      list?.querySelectorAll('[data-remove]').forEach(b => b.onclick = async () => {
        const other = b.dataset.remove;
        const { error } = await client.from('friendships').delete().or(`and(requester_id.eq.${user.id},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${user.id})`);
        if (error) setStatus(error.message); else { setStatus('Ami retiré.'); await renderFriends(); }
      });
      requestsNode?.querySelectorAll('[data-accept],[data-decline]').forEach(b => b.onclick = async () => {
        const next = b.hasAttribute('data-accept') ? 'accepted' : 'declined';
        const { error } = await client.from('friendships').update({ status: next }).eq('id', b.dataset.accept || b.dataset.decline);
        if (error) setStatus(error.message); else { setStatus(next === 'accepted' ? 'Demande acceptée.' : 'Demande refusée.'); await renderFriends(); }
      });
    } catch (error) { setStatus(error.message || 'Impossible de charger les amis.'); }
  }
  function setStatus(message) {
    const node = document.getElementById('platformAuthStatus') || document.getElementById('accountStatus') || document.getElementById('profileAuthStatus') || document.getElementById('friendsStatus');
    if (node) node.textContent = message;
  }
  function mountUI() {
    const $ = id => document.getElementById(id);
    document.querySelectorAll('[data-oauth-provider]').forEach(button => button.addEventListener('click', async () => {
      try { await signInWithProvider(button.dataset.oauthProvider); } catch (error) { setStatus(error.message || 'Connexion externe impossible.'); }
    }));
    document.querySelectorAll('[data-oauth-select]').forEach(button => button.addEventListener('click', async () => {
      const select = document.getElementById(button.dataset.oauthSelect);
      if (!select?.value) { setStatus('Choisis un fournisseur de connexion.'); return; }
      try { button.disabled = true; await signInWithProvider(select.value); }
      catch (error) { setStatus(error.message || 'Connexion externe impossible.'); }
      finally { button.disabled = false; }
    }));
    document.querySelectorAll('[data-invite-friend]').forEach(button => button.addEventListener('click', async () => {
      const input = document.getElementById(button.dataset.inviteFriend);
      try { button.disabled = true; const result = await inviteFriendByEmail(input?.value); if (input) input.value = ''; setStatus(result?.message || 'Invitation envoyée.'); }
      catch (error) { setStatus(error.message || 'Impossible d’envoyer l’invitation.'); } finally { button.disabled = false; }
    }));
    $('platformSignUp')?.addEventListener('click', async () => {
      try {
        const { data, error } = await signUp($('platformEmail')?.value, $('platformPassword')?.value);
        if (error) throw error;
        setStatus(data?.session ? 'Compte créé et connecté.' : 'Compte créé. Consulte tes e-mails pour confirmer ton adresse.');
      } catch (error) { setStatus(error.message); }
    });
    $('platformSignIn')?.addEventListener('click', async () => {
      try {
        const { error } = await client.auth.signInWithPassword({ email: $('platformEmail')?.value.trim(), password: $('platformPassword')?.value });
        if (error) throw error;
        await refreshSharedUI();
      } catch (error) { setStatus(error.message); }
    });
    $('platformSignOut')?.addEventListener('click', async () => {
      const { error } = await client.auth.signOut();
      setStatus(error?.message || 'Déconnexion effectuée.');
      await refreshSharedUI();
    });
    $('platformAddFriend')?.addEventListener('click', async () => {
      const code = $('platformFriendInput')?.value.trim().toUpperCase();
      if (!code) return setStatus('Saisis un code ami.');
      const { error } = await client.rpc('send_friend_request_by_code', { p_friend_code: code });
      if (error) setStatus(error.message);
      else { $('platformFriendInput').value = ''; setStatus('Demande envoyée !'); await renderFriends(); }
    });
    $('platformCopyCode')?.addEventListener('click', async () => {
      const value = $('platformFriendCode')?.textContent || '';
      try { await navigator.clipboard.writeText(value); setStatus('Code ami copié.'); }
      catch (_) { setStatus('Copie impossible sur ce navigateur.'); }
    });
  }
  window.JeuxPlatform = {
    client,
    get ready() { return !!client; },
    getUser, signUp, signInWithProvider, inviteFriendByEmail, syncProfile, loadFriends, renderFriends,
    avatarUrl, profileKey, refresh: refreshSharedUI,
    readProfile, writeProfile
  };
  // Compatibilité avec les anciens modules de Drôle de quizz.
  if (!window.DQSupabase) window.DQSupabase = { get client() { return client; }, get ready() { return !!client; }, user: getUser };
  document.addEventListener('DOMContentLoaded', () => { mountUI(); refreshSharedUI(); });
  if (client) {
    client.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        refreshSharedUI();
        window.dispatchEvent(new CustomEvent('jeux-auth-changed', { detail: { user: session?.user || null } }));
      }, 0);
    });
  }
  window.addEventListener('jeux-profile-updated', () => { if (client) syncProfile(); });
})();
