/* Tableau de bord Jeux Créamaxx : profil commun et statistiques locales des trois jeux. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const PROFILE_KEY = window.JEUX_PLATFORM_CONFIG?.profileKey || 'player_profile_v1';
  const AVATAR_BASE = new URL('assets/avatar/', document.baseURI).href;
  const DEFAULT_AVATAR = '08d694a0343943d7d0b58c1a9c17b525.jpg';

  function readJSON(key, fallback = {}) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; }
    catch (_) { return fallback; }
  }
  const AVATAR_CHOICES = [
    '08d694a0343943d7d0b58c1a9c17b525.jpg','3d-rendering-cartoon-man-beach.jpg',
    '3e41eb054e1de1da0adf117bcd0ef515.jpg','45bdf75eb0c698f62db653228a6c9528.jpg',
    '5916012f876c456afd9404f2d4d6b4c8.jpg','825972f6e645e88ef00ca763c6660cc2.jpg',
    '870714d34d7b5e28d7e754c0c5b0d3e6.jpg','8c7fbf419e03b81cab48b949cc5fb8b3.jpg',
    'a8113f148c9636f0ccba6781c7499467.jpg','Capture d’écran 2026-11-07 124510.jpg',
    'Capture d’écran 2026-11-07 124609.jpg','Capture d’écran 2026-11-07 124656.jpg',
    'Capture d’écran 2026-11-07 124723.jpg','Capture d’écran 2026-11-07 124812.jpg',
    'Capture d’écran 2026-11-07 124852.jpg','Capture d’écran 2026-11-07 124928.jpg',
    'Capture d’écran 2026-11-07 124956.jpg','Capture d’écran 2026-11-07 125020.jpg',
    'Capture d’écran 2026-11-07 125053.jpg','Capture d’écran 2026-11-07 125128.jpg',
    'cartoony-ostrich-studio.jpg','ef3a9408a7a62b5c687486eba0b11d7c.jpg',
    'f355af61009f0a0be856871919d9262e.jpg','Screenshot_20261107-124451.png',
    'Screenshot_20261107-124502.png','Screenshot_20261107-124522.png',
    'Screenshot_20261107-124600.png','Screenshot_20261107-124609.png',
    'Screenshot_20261107-124620.png','Screenshot_20261107-125032.png'
  ];
  function ensurePortalProfile() {
    let profile = readJSON(PROFILE_KEY, null);
    if (!profile) {
      const bytes = new Uint32Array(1);
      if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
      const pick = bytes[0] || Math.floor(Math.random() * AVATAR_CHOICES.length);
      profile = { name:'Super joueur', avatar:AVATAR_CHOICES[pick % AVATAR_CHOICES.length], id:'JD-'+Math.random().toString(36).slice(2,8).toUpperCase(), friends:[] };
    }
    profile.name = String(profile.name || profile.pseudo || 'Super joueur').trim().slice(0,24) || 'Super joueur';
    profile.pseudo = profile.name;
    if (!profile.id) profile.id = 'JD-'+Math.random().toString(36).slice(2,8).toUpperCase();
    if (!Array.isArray(profile.friends)) profile.friends = [];
    if (typeof profile.avatar === 'string' && !/^https?:|^data:image/i.test(profile.avatar)) {
      const filename = profile.avatar.replace(/\\/g,'/').split('/').pop();
      if (AVATAR_CHOICES.includes(filename)) profile.avatar = filename;
    }
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    return profile;
  }
  function safeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function avatarSource(profile) {
    const avatar = String(profile?.avatar || DEFAULT_AVATAR);
    const custom = profile?.customAvatar || profile?.custom_avatar || '';
    if (avatar === 'custom' && /^data:image\//i.test(custom)) return custom;
    if (/^(https?:|data:image\/)/i.test(avatar)) return avatar;
    const filename = avatar.replace(/\\\\/g, '/').split('/').pop();
    return AVATAR_BASE + encodeURIComponent(filename || DEFAULT_AVATAR);
  }
  function renderIdentity() {
    const profile = ensurePortalProfile();
    const name = profile.name || profile.pseudo || 'Joueur';
    const avatar = $('portalAvatar');
    if (avatar) {
      const img = document.createElement('img');
      img.alt = 'Avatar de ' + name;
      img.src = avatarSource(profile);
      img.onerror = () => { img.onerror = null; img.src = AVATAR_BASE + encodeURIComponent(DEFAULT_AVATAR); };
      avatar.replaceChildren(img);
    }
    if ($('portalDisplayName')) $('portalDisplayName').textContent = name;
    if ($('portalPlayerId')) $('portalPlayerId').textContent = profile.id ? 'ID joueur · ' + profile.id : 'Profil local';
    if ($('portalFriendCount')) $('portalFriendCount').textContent = 'Amis : ' + (Array.isArray(profile.friends) ? profile.friends.length : 0);
    if ($('portalAccountState')) $('portalAccountState').textContent = 'Profil partagé';
    if (window.JeuxPlatform?.getUser) {
      window.JeuxPlatform.getUser().then(user => {
        if ($('portalAccountState')) $('portalAccountState').textContent = user ? 'Compte connecté' : 'Mode invité';
      }).catch(() => {});
    }
  }
  function statCard(iconClass, icon, title, description, values) {
    return `<article class="stat-game-card"><div class="stat-game-icon ${iconClass}">${icon}</div><div><h3>${title}</h3><p>${description}</p><div class="stat-values">${values.map(v => `<span><b>${safeText(v.value)}</b>${safeText(v.label)}</span>`).join('')}</div></div></article>`;
  }
  function renderStats() {
    const dq = readJSON('drole_quizz_player_stats_v1', {});
    const dqGames = dq.games || {};
    const dqAnswers = dq.answers || {};
    const dqGameCount = Number(dqGames.solo || 0) + Number(dqGames.challenge || 0) + Number(dqGames.multi || 0);
    const rm = readJSON('reponseMoiStatsV1', {});
    const mr = readJSON('mathrush_app_save', {});
    const mrModes = mr.soloModeStats || {};
    const mrExercises = Object.values(mrModes).reduce((sum, item) => sum + Number(item?.played || 0), 0);
    const mrCorrect = Object.values(mrModes).reduce((sum, item) => sum + Number(item?.correct || 0), 0);
    const mrLessons = Number(mr.soloLessons || 0);
    const rmGames = Number(rm.games || 0);
    const rmRounds = Number(rm.rounds || 0);
    const rmAnswers = Number(rm.answers || 0);
    const rmPoints = Number(rm.points || 0);
    const html = [
      statCard('quiz-icon','🧠','Drôle de quizz','Tes parties et ta précision.',[
        {value:dqGameCount,label:'Parties jouées'},
        {value:Number(dqAnswers.correct||0),label:'Bonnes réponses'},
        {value:Number(dqAnswers.wrong||0),label:'Erreurs'},
        {value:dqGameCount ? Math.round(Number(dqAnswers.correct||0)*100/Math.max(1,Number(dqAnswers.correct||0)+Number(dqAnswers.wrong||0)))+'%' : '—',label:'Réussite'}
      ]),
      statCard('answer-icon','💬','Réponse-Moi !','Tes défis et les points accumulés.',[
        {value:rmGames,label:'Parties terminées'},
        {value:rmRounds,label:'Manches jouées'},
        {value:rmAnswers,label:'Réponses validées'},
        {value:rmPoints,label:'Points gagnés'}
      ]),
      statCard('math-icon','⚡','MathRush','Ta progression et tes exercices.',[
        {value:Number(mr.points||0),label:'Points cumulés'},
        {value:mrLessons,label:'Leçons terminées'},
        {value:mrExercises,label:'Exercices joués'},
        {value:mrCorrect,label:'Réponses exactes'}
      ])
    ].join('');
    if ($('portalGameStats')) $('portalGameStats').innerHTML = html;
    if ($('portalStatsSync')) $('portalStatsSync').textContent = 'Mis à jour · ' + new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  }
  function refresh() { renderIdentity(); renderStats(); }
  window.addEventListener('storage', refresh);
  window.addEventListener('jeux-profile-updated', refresh);
  window.addEventListener('jeux-profile-synced', refresh);
  window.addEventListener('jeux-auth-changed', event => {
    if ($('portalAccountState')) $('portalAccountState').textContent = event.detail?.user ? 'Compte connecté' : 'Mode invité';
    refresh();
  });
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  document.addEventListener('DOMContentLoaded', refresh);
  refresh();
})();
