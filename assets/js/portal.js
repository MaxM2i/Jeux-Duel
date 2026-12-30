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
    'a8113f148c9636f0ccba6781c7499467.jpg','Cap_2026-11-07 124510.jpg',
    'Cap_2026-11-07 124609.jpg','Cap_2026-11-07 124656.jpg',
    'Cap_2026-11-07 124723.jpg','Cap_2026-11-07 124812.jpg',
    'Cap_2026-11-07 124852.jpg','Cap_2026-11-07 124928.jpg',
    'Cap_2026-11-07 124956.jpg','Cap_2026-11-07 125020.jpg',
    'Cap_2026-11-07 125053.jpg','Cap_2026-11-07 125128.jpg',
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
    const nameInput=$('portalNameInput'); if(nameInput && document.activeElement!==nameInput) nameInput.value=profile.name;
    const choices=$('portalAvatarChoices'); if(choices && !choices.dataset.ready){ choices.dataset.ready='1'; AVATAR_CHOICES.forEach(file=>{const b=document.createElement('button');b.type='button';b.className='portal-avatar-choice';b.dataset.avatar=file;b.title='Choisir cet avatar';const img=document.createElement('img');img.src=AVATAR_BASE+encodeURIComponent(file);img.alt='';b.append(img);b.onclick=()=>savePortalProfile({avatar:file});choices.append(b);}); }
    if(choices) choices.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.avatar===profile.avatar));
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
        {value:dqGameCount ? Math.round(Number(dqAnswers.correct||0)*100/Math.max(1,Number(dqAnswers.correct||0)+Number(dqAnswers.wrong||0)))+'%' : '—',label:'Réussite'},
        {value:Number(dqGames.challenge||0),label:'Défis'}, {value:Number(dqGames.multi||0),label:'Multijoueur'}, {value:Number(dq.bestStreak||dq.best_streak||localStorage.getItem('drole_quizz_best_streak')||0),label:'Meilleure série'}, {value:dqAnswers.timed?((Number(dqAnswers.totalMs||0)/Number(dqAnswers.timed))/1000).toFixed(1)+' s':'—',label:'Temps moyen'}
      ]),
      statCard('answer-icon','💬','Réponse-Moi !','Tes défis et les points accumulés.',[
        {value:rmGames,label:'Parties terminées'},
        {value:rmRounds,label:'Manches jouées'},
        {value:rmAnswers,label:'Réponses validées'},
        {value:rmPoints,label:'Points gagnés'}, {value:rmGames?Math.round(rmPoints/rmGames):0,label:'Points / partie'}, {value:Number(rm.bestStreak||rm.best_streak||0),label:'Meilleure série'}
      ]),
      statCard('math-icon','⚡','MathRush','Ta progression et tes exercices.',[
        {value:Number(mr.points||0),label:'Points cumulés'},
        {value:mrLessons,label:'Leçons terminées'},
        {value:mrExercises,label:'Exercices joués'},
        {value:mrCorrect,label:'Réponses exactes'}, {value:mrExercises?Math.round(mrCorrect*100/mrExercises)+'%':'—',label:'Précision'}, {value:Number(mr.bestStreak||mr.lifetimeBestStreak||0),label:'Meilleure série'}, {value:Number(mr.gogoBest||localStorage.getItem('mathrush_gogo_best')||0),label:'Record Duo à gogo'}
      ])
    ].join('');
    if ($('portalGameStats')) $('portalGameStats').innerHTML = html;
    if ($('portalStatsSync')) $('portalStatsSync').textContent = 'Mis à jour · ' + new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  }

  const LEADERBOARD_LABELS={general:'Classement général',mathrush:'MathRush', 'drole-de-quizz':'Drôle de Quizz','reponse-moi':'Réponse-Moi',solo:'Solo',defis:'Défis',multijoueur:'Multijoueur'};
  async function loadLeaderboard(){
    const box=$('portalLeaderboard'),select=$('leaderboardCategory');if(!box)return;
    const category=select?.value||'general',client=window.JeuxPlatform?.client;
    if(!client){box.innerHTML='<p class="platform-muted">Connecte-toi pour consulter le classement partagé.</p>';return;}
    const user=await window.JeuxPlatform.getUser?.();if(!user){box.innerHTML='<p class="platform-muted">Connecte-toi pour consulter le classement partagé.</p>';return;}
    box.innerHTML='<p class="platform-muted">Chargement du classement…</p>';
    const {data,error}=await client.rpc('get_jeux_leaderboard',{p_category:category,p_limit:50});
    if(error){box.innerHTML='<p class="platform-muted">Classement indisponible. Vérifie que la migration <code>20261230_challenges_leaderboards.sql</code> a été exécutée dans Supabase.</p>';return;}
    const rows=(data||[]).map((r,i)=>({...r,rank:i+1,isBot:false}));
    const bots=window.JeuxPresence?.bots||[];
    const botRows=bots.filter(b=>category==='general'||category==='defis'||b.favorite===category).filter(b=>category!=='solo'&&category!=='multijoueur').map(b=>({user_id:b.id,display_name:b.name,avatar:b.avatar,score:category==='general'?Number(b.wins||0)*100+Number(b.streak||0):Number(b.wins||0),games:Number(b.wins||0)+Number(b.losses||0),isBot:true})).filter(b=>b.games>0);
    rows.push(...botRows);rows.sort((a,b)=>Number(b.score)-Number(a.score)||Number(b.games)-Number(a.games));
    const visible=rows.slice(0,30);
    box.innerHTML=visible.length?`<div class="leaderboard-table">${visible.map((r,i)=>`<div class="leaderboard-row"><b class="leaderboard-rank">${i+1}</b><span class="leaderboard-avatar">${r.avatar?`<img src="${safeText(/^https?:|^data:image/i.test(r.avatar)?r.avatar:AVATAR_BASE+encodeURIComponent(String(r.avatar).split('/').pop()))}" alt="">`:'🙂'}</span><span class="leaderboard-player"><strong>${safeText(r.display_name||'Joueur')}${r.isBot?' <small class="bot-tag">BOT</small>':''}</strong><small>${Number(r.games||0)} ${category==='solo'||category==='defis'||category==='multijoueur'?'parties':'activités'}</small></span><b class="leaderboard-score">${Number(r.score||0).toLocaleString('fr-FR')}</b></div>`).join('')}</div>`:'<p class="platform-muted">Aucun résultat enregistré pour cette catégorie.</p>';
  }

  function savePortalProfile(patch){const profile=ensurePortalProfile();Object.assign(profile,patch);profile.name=String(profile.name||'Joueur').trim().slice(0,18)||'Joueur';profile.pseudo=profile.name;localStorage.setItem(PROFILE_KEY,JSON.stringify(profile));window.dispatchEvent(new CustomEvent('jeux-profile-updated',{detail:{profile}}));if(window.JeuxPlatform?.syncProfile)window.JeuxPlatform.syncProfile().catch(()=>{});const feedback=$('portalProfileFeedback');if(feedback)feedback.textContent='Profil enregistré et partagé avec les jeux.';refresh();}
  async function encodePortalAvatar(file){if(!file||!file.type.startsWith('image/'))throw new Error('Choisis une image.');if(file.size>15*1024*1024)throw new Error('Image trop volumineuse (15 Mo maximum).');const bitmap=await createImageBitmap(file),scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const blob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(new Error('Image illisible.')),'image/webp',.82));return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Lecture impossible.'));reader.readAsDataURL(blob);});}
  function bindProfileEditor(){const save=$('portalSaveName'),input=$('portalNameInput'),file=$('portalAvatarFile');if(save&&input)save.onclick=()=>savePortalProfile({name:input.value});if(input)input.addEventListener('keydown',e=>{if(e.key==='Enter')save?.click();});if(file)file.onchange=async()=>{try{const avatar=await encodePortalAvatar(file.files?.[0]);if(avatar)savePortalProfile({avatar:'custom',customAvatar:avatar,custom_avatar:avatar});}catch(error){const feedback=$('portalProfileFeedback');if(feedback)feedback.textContent=error.message;}finally{file.value='';}};}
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
  document.addEventListener('DOMContentLoaded', ()=>{bindProfileEditor();refresh();$('leaderboardCategory')?.addEventListener('change',loadLeaderboard);loadLeaderboard();});
  window.addEventListener('jeux-auth-changed',loadLeaderboard);window.addEventListener('focus',loadLeaderboard);
  refresh();
})();
