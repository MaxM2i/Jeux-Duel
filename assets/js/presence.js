/* Présence sociale partagée + population de bots de démonstration.
 * Les bots sont volontairement signalés comme tels : ils ne sont pas des comptes humains.
 * Le moteur de partie de chaque jeu peut écouter jeux:bot-challenge-request.
 */
(() => {
  'use strict';
  if (window.JeuxPresence) return;
  const DEFAULT_AVATARS = [
      '08d694a0343943d7d0b58c1a9c17b525.jpg',
      '3d-rendering-cartoon-man-beach.jpg',
      '3e41eb054e1de1da0adf117bcd0ef515.jpg',
      '45bdf75eb0c698f62db653228a6c9528.jpg',
      '5916012f876c456afd9404f2d4d6b4c8.jpg',
      '825972f6e645e88ef00ca763c6660cc2.jpg',
      '870714d34d7b5e28d7e754c0c5b0d3e6.jpg',
      '8c7fbf419e03b81cab48b949cc5fb8b3.jpg',
      'a8113f148c9636f0ccba6781c7499467.jpg',
      'Cap_2026-11-07 124510.jpg',
      'Cap_2026-11-07 124609.jpg',
      'Cap_2026-11-07 124656.jpg',
      'Cap_2026-11-07 124723.jpg',
      'Cap_2026-11-07 124812.jpg',
      'Cap_2026-11-07 124852.jpg',
      'Cap_2026-11-07 124928.jpg',
      'Cap_2026-11-07 124956.jpg',
      'Cap_2026-11-07 125020.jpg',
      'Cap_2026-11-07 125053.jpg',
      'Cap_2026-11-07 125128.jpg',
      'cartoony-ostrich-studio.jpg',
      'ef3a9408a7a62b5c687486eba0b11d7c.jpg',
      'f355af61009f0a0be856871919d9262e.jpg',
      'Screenshot_20261107-124451.png',
      'Screenshot_20261107-124502.png',
      'Screenshot_20261107-124522.png',
      'Screenshot_20261107-124600.png',
      'Screenshot_20261107-124609.png',
      'Screenshot_20261107-124620.png',
      'Screenshot_20261107-125032.png'
   ];

  function randomAvatar() {
      const values = new Uint32Array(1);
      if (window.crypto && window.crypto.getRandomValues) {
         window.crypto.getRandomValues(values);
         return DEFAULT_AVATARS[values[0] % DEFAULT_AVATARS.length];
      }
      return DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)];
   }

  const GAME = (() => { const p = location.pathname.toLowerCase(); return p.includes('mathrush') ? 'mathrush' : p.includes('drole-de-quizz') ? 'drole-de-quizz' : p.includes('reponse-moi') ? 'reponse-moi' : null; })();
  const GAME_LABEL = { 'mathrush':'MathRush', 'drole-de-quizz':'Drôle de Quizz', 'reponse-moi':'Réponse-Moi' };
  const $ = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html !== undefined) n.innerHTML = html; return n; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rnd = (a,b) => Math.floor(Math.random()*(b-a+1))+a;
  const pick = a => a[rnd(0,a.length-1)];
  const firstNames = ['jean','rachid','théo','tom','maëlle','océane','alex','ludivine','max','michel','léon','zineb','mohamed','julien','chantal','patrick','pierre','aurélie','david','soli','lola','roger','lucien','nono','fred','enzo','ines','yanis','camille','sarah','nathan','enzo','lina','sam'];
  const prefixes = ['xX_','Pro_','Its','Le_','La_','Real','Mr','Miss','Dark','Team',''];
  const suffixes = ['_59','_62','_FR','Gaming','Off','Pro','DuNord','_77','_2.0','YT',''];
  const variants = s => s.replace(/a/gi, m => Math.random()<.22?'@':m).replace(/e/gi,m=>Math.random()<.18?'3':m).replace(/o/gi,m=>Math.random()<.18?'0':m);
  const levels = [
    {name:'Débutant',skill:0.36,accuracy:48,avg:10.5,win:18},
    {name:'Occasionnel',skill:0.48,accuracy:59,avg:8.1,win:32},
    {name:'Régulier',skill:0.62,accuracy:71,avg:6.2,win:48},
    {name:'Confirmé',skill:0.78,accuracy:83,avg:4.2,win:64},
    {name:'Expert',skill:0.91,accuracy:93,avg:2.8,win:78}
  ];
  const BOT_KEY = 'jeux_creamaxx_bot_roster_v3';
  const BOT_INVITE_KEY='jeux_creamaxx_bot_invites_v1';
  function readBotInvites(){try{return (JSON.parse(localStorage.getItem(BOT_INVITE_KEY)||'[]')||[]).filter(x=>x.expiresAt>Date.now());}catch(_){return [];}}
  function saveBotInvites(){try{localStorage.setItem(BOT_INVITE_KEY,JSON.stringify(state.botInvitations));}catch(_){}}
  function createBots(){
    // Graine fixe : même roster et mêmes avatars sur tous les navigateurs/appareils.
    let seed=20261230;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    const rand=(a,b)=>Math.floor(random()*(b-a+1))+a,choose=a=>a[Math.floor(random()*a.length)];
    const nameVariant=value=>value.replace(/a/gi,m=>random()<.22?'@':m).replace(/e/gi,m=>random()<.18?'3':m).replace(/o/gi,m=>random()<.18?'0':m);
    const botCount=24;
    return Array.from({length:botCount},(_,i)=>{
      const levelIndex=Math.min(4,Math.floor(i/5)),l=levels[levelIndex],base=nameVariant(choose(firstNames));
      const name=(choose(prefixes)+base+choose(suffixes)+(random()<.24?String(rand(1,999)):'')).slice(0,20);
      const fav=choose(['mathrush','drole-de-quizz','reponse-moi']);
      return {id:'bot-'+String(i+1).padStart(2,'0'),name,avatar:choose(DEFAULT_AVATARS),level:l.name,levelIndex,accuracy:Math.max(35,Math.min(98,l.accuracy+rand(-7,7))),avgTime:Math.max(1.5,+(l.avg+(random()*2-1)*1.3).toFixed(1)),wins:rand(4,240),losses:rand(5,260),streak:rand(0,12),favorite:fav,game:fav,status:random()<.72?'available':random()<.5?'waiting':'dnd',acceptChance:l.win/100};
    });
  }
  function loadBots(){
    try { const saved=JSON.parse(localStorage.getItem(BOT_KEY)||'null'); if(Array.isArray(saved)&&saved.length>=10&&saved.length<=30&&saved.every(b=>b.id&&b.name&&b.avatar)) return saved; } catch(_) {}
    const created=createBots(); try{localStorage.setItem(BOT_KEY,JSON.stringify(created));}catch(_){} return created;
  }
  const bots=loadBots();
  const botCount=bots.length;
  const state={client:window.JeuxPlatform?.client||null,user:null,profile:null,people:[],status:'available',game:GAME,heartbeat:null,poll:null,statsTimer:null,offerTimer:null,challengePoll:null,invitations:[],botInvitations:readBotInvites()};
  function ensurePanel(){
    if(document.getElementById('jeuxPresencePanel')) return;
    const panel=$('aside','jp-panel'); panel.id='jeuxPresencePanel'; panel.innerHTML=`<button class="jp-head" type="button" aria-expanded="false"><span><i class="jp-live"></i> Joueurs en ligne <b class="jp-count">${botCount}</b></span><span class="jp-chevron">⌄</span></button><div class="jp-body" hidden><div class="jp-status"><label for="jpStatus">Mon statut</label><select id="jpStatus"><option value="available">🟢 Prêt à jouer sur…</option><option value="add_friends">👋 Ajouter moi en amis</option><option value="waiting">🎮 En attente d'un joueur sur…</option><option value="dnd">🔕 Ne pas déranger !</option></select><select id="jpGame"><option value="mathrush">MathRush</option><option value="drole-de-quizz">Drôle de Quizz</option><option value="reponse-moi">Réponse-Moi</option></select></div><div class="jp-tabs"><button type="button" class="active" data-tab="all">Tous</button><button type="button" data-tab="friends">Amis</button></div><div class="jp-invitations" id="jpInvitations"><h4>Invitations et défis</h4><p class="jp-empty">Aucune invitation en attente.</p></div><div class="jp-list" id="jpList"></div><p class="jp-note">Les défis restent visibles ici et sur la plateforme. Une invitation de bot expire après 5 minutes.</p></div>`;
    /* <button type="button" data-tab="bots">Bots</button> */
    document.body.append(panel);
    panel.querySelector('.jp-head').addEventListener('click',()=>{const body=panel.querySelector('.jp-body'),open=body.hidden;body.hidden=!open;panel.querySelector('.jp-head').setAttribute('aria-expanded',String(open));});
    panel.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{panel.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));render(b.dataset.tab);}));
    panel.querySelector('#jpStatus').addEventListener('change',e=>{state.status=e.target.value;savePresence();});
    state.game=GAME||'mathrush'; panel.querySelector('#jpGame').value=state.game; panel.querySelector('#jpGame').addEventListener('change',e=>{state.game=e.target.value;savePresence();});
    render('all');
  }
  function avatarUrl(value){ if(!value)return ''; if(/^https?:|^data:image/i.test(value))return value; const file=String(value).replace(/^.*\/avatar\//,'').replace(/^assets\/avatar\//,''); return new URL((GAME?'../':'')+'assets/avatar/'+encodeURIComponent(file),document.baseURI).href; }
  function humanRow(p){const friend=p.friend_status==='accepted',online=p.isBot||Date.now()-new Date(p.last_seen_at||0).getTime()<90000;return `<div class="jp-person"><span class="jp-avatar">${p.avatar?`<img src="${esc(avatarUrl(p.avatar))}" alt="">`:`<img src="${esc(avatarUrl(DEFAULT_AVATARS[0]))}" alt="">`}</span><span class="jp-person-main"><strong>${esc(p.display_name||p.name)}</strong><small>${p.isBot?`Joueur · ${esc(p.level)} · ${p.accuracy}% réussite · ${p.wins}V/${p.losses}D · ${p.avgTime}s/rép.`:(friend?'Ami':'Joueur')} · ${esc(p.presence_status_label||p.statusLabel||'En ligne')}${!p.isBot&&p.stats_updated_at?` · ${Number(p.dq_games||0)+Number(p.rm_games||0)+Number(p.mr_exercises||0)} activités · ${Number(p.dq_correct||0)+Number(p.rm_answers||0)+Number(p.mr_correct||0)} réussites${Number(p.dq_correct||0)+Number(p.dq_wrong||0)+Number(p.mr_exercises||0)>0?` · ${Math.round((Number(p.dq_correct||0)+Number(p.mr_correct||0))/Math.max(1,Number(p.dq_correct||0)+Number(p.dq_wrong||0)+Number(p.mr_exercises||0))*100)}% précision`:''}${Number(p.dq_timed||0)+Number(p.mr_timed||0)>0?` · ${( (Number(p.dq_total_ms||0)+Number(p.mr_total_ms||0))/Math.max(1,Number(p.dq_timed||0)+Number(p.mr_timed||0))/1000).toFixed(1)}s/rép.`:''}`:''}</small></span>${p.isBot?`<button type="button" class="jp-action" data-bot="${esc(p.id)}">Défier</button>`:(!friend?`<button type="button" class="jp-action" data-friend="${esc(p.user_id)}">Ajouter</button>`:`<button type="button" class="jp-action" data-challenge="${esc(p.user_id)}">Défier</button>`)}</div>`;}
  function render(tab='all'){
    const list=document.getElementById('jpList'); if(!list)return;
    const botsView=bots.map(b=>({...b,isBot:true,display_name:b.name,statusLabel:b.status==='dnd'?'Ne pas déranger':b.status==='waiting'?`Attend sur ${GAME_LABEL[b.game]}`:`Prêt sur ${GAME_LABEL[b.game]}`}));
    const humans=state.people||[]; let items=tab==='bots'?botsView:tab==='friends'?humans.filter(p=>p.friend_status==='accepted'):[...humans,...botsView];
    items=items.filter(p=>!p.isBot||p.status!=='dnd');
    list.innerHTML=items.length?items.map(humanRow).join(''):'<p class="jp-empty">Aucun joueur dans cette catégorie.</p>';
    list.querySelectorAll('[data-bot]').forEach(b=>b.addEventListener('click',()=>challengeBot(b.dataset.bot,'challenge')));
    list.querySelectorAll('[data-challenge]').forEach(b=>b.addEventListener('click',()=>sendHumanChallenge(b.dataset.challenge)));
    renderInvitations();
    list.querySelectorAll('[data-friend]').forEach(b=>b.addEventListener('click',()=>addFriend(b.dataset.friend,b)));
    document.querySelector('.jp-count').textContent=String(humans.length+botsView.filter(b=>b.status!=='dnd').length);
  }
  async function addFriend(id,button){if(!state.client||!state.user){notify('Connecte-toi pour ajouter ce joueur en ami.');return;}button.disabled=true;const {error}=await state.client.from('friendships').insert({requester_id:state.user.id,addressee_id:id,status:'pending'});notify(error?error.message:'Demande d’ami envoyée.');}
  function notify(message){let n=document.getElementById('jpToast');if(!n){n=$('div','jp-toast');n.id='jpToast';document.body.append(n);}n.textContent=message;n.classList.add('show');clearTimeout(notify.t);notify.t=setTimeout(()=>n.classList.remove('show'),4200);}
  function gameOptions(game){
    const options={mathrush:[{id:'duel',label:'Duel classique'},{id:'calculs-rapides',label:'Calculs rapides'},{id:'mixte',label:'Mode mixte'}], 'drole-de-quizz':[{id:'premiere-bonne-reponse',label:'Dès la première bonne réponse'},{id:'plus-rapide',label:'Le plus rapide avec bonus'},{id:'tous-repondent',label:'Tout le monde répond'}], 'reponse-moi':[{id:'defi-chrono',label:'Défi chronométré'},{id:'enchere',label:'Enchères'},{id:'tour-par-tour',label:'Tour par tour'}]};
    return options[game]||[];
  }
  function dispatchBotInvite(invite){
    const game=invite.game, option=invite.option||gameOptions(game)[0]?.id||'default';
    window.dispatchEvent(new CustomEvent('jeux:bot-challenge-request',{detail:{bot:{...bots.find(b=>b.id===invite.botId)},game,kind:'invite',automatic:true,option,options:gameOptions(game)}}));
  }
  function challengeBot(id,kind='challenge',auto=false,option=null){
    const bot=bots.find(b=>b.id===id);if(!bot)return;
    const game=state.game||GAME||bot.favorite,delay=rnd(5000,120000);
    notify(`${bot.name} examine ton défi… réponse dans quelques secondes à 2 minutes.`);
    setTimeout(()=>{const accepted=Math.random()<bot.acceptChance;if(!accepted){notify(`${bot.name} a décliné la proposition.`);return;}const choices=gameOptions(game);const chosen=option||pick(choices.length?choices:[{id:'default'}]).id;notify(`${bot.name} accepte !`);window.dispatchEvent(new CustomEvent('jeux:bot-challenge-request',{detail:{bot:{...bot},game,kind,automatic:auto,option:chosen,options:choices}}));},delay);
  }
  async function sendHumanChallenge(userId){
    if(!state.client||!state.user){notify('Connecte-toi pour envoyer un défi à un joueur.');return;}
    const game=GAME||state.game||'mathrush',options=gameOptions(game),option=options[0]?.id||'default';
    const {error}=await state.client.from('game_challenges').insert({sender_id:state.user.id,receiver_id:userId,game,mode:option,options, status:'pending',expires_at:new Date(Date.now()+5*60*1000).toISOString()});
    notify(error?`Défi non envoyé : ${error.message}`:'Défi envoyé. Tu peux le suivre et l’annuler dans Invitations et défis.');await refreshChallenges();
  }
  async function refreshChallenges(){
    if(!state.client||!state.user)return;
    const {data,error}=await state.client.from('game_challenges').select('id,sender_id,receiver_id,game,mode,options,status,expires_at,created_at').or(`sender_id.eq.${state.user.id},receiver_id.eq.${state.user.id}`).in('status',['pending','accepted']).order('created_at',{ascending:false}).limit(30);
    if(error){if(!/relation|schema cache/i.test(error.message))console.warn('JeuxPresence invitations:',error.message);return;}
    state.invitations=(data||[]).filter(x=>new Date(x.expires_at).getTime()>Date.now()||x.status==='accepted');renderInvitations();
  }
  async function updateChallenge(id,status){
    if(!state.client||!state.user)return;
    const {error}=await state.client.from('game_challenges').update({status,responded_at:new Date().toISOString()}).eq('id',id);
    if(error){notify(error.message);return;}await refreshChallenges();notify(status==='accepted'?'Défi accepté. Ouvre le jeu concerné pour rejoindre la partie.':status==='declined'?'Défi refusé.':'Défi annulé.');
  }
  function renderInvitations(){
    const box=document.getElementById('jpInvitations');if(!box)return;
    const human=state.invitations||[],botsPending=state.botInvitations.filter(x=>x.expiresAt>Date.now());state.botInvitations=botsPending;saveBotInvites();
    const rows=[];
    human.forEach(x=>{const incoming=x.receiver_id===state.user?.id,game=GAME_LABEL[x.game]||x.game,expired=new Date(x.expires_at).getTime()<=Date.now();rows.push(`<div class="jp-invite"><div><b>${incoming?'Défi reçu':'Défi envoyé'} · ${esc(game)}</b><small>${esc(x.mode||'Mode standard')} · ${expired?'Expiré':'En attente'}</small></div>${incoming&&!expired?`<button data-accept-challenge="${esc(x.id)}">Accepter</button><button data-decline-challenge="${esc(x.id)}">Refuser</button>`:!incoming&&!expired?`<button data-cancel-challenge="${esc(x.id)}">Annuler</button>`:''}</div>`);});
    botsPending.forEach(x=>rows.push(`<div class="jp-invite"><div><b>🤖 ${esc(x.botName)} te défie · ${esc(GAME_LABEL[x.game])}</b><small>Choisis le format avant d’accepter · expire dans ${Math.max(1,Math.ceil((x.expiresAt-Date.now())/60000))} min</small><select data-bot-option="${esc(x.id)}">${x.options.map(o=>`<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}</select></div><button data-accept-bot="${esc(x.id)}">Accepter</button><button data-decline-bot="${esc(x.id)}">Refuser</button></div>`));
    box.innerHTML='<h4>Invitations et défis</h4>'+(rows.join('')||'<p class="jp-empty">Aucune invitation en attente.</p>');
    box.querySelectorAll('[data-accept-challenge]').forEach(b=>b.onclick=()=>updateChallenge(b.dataset.acceptChallenge,'accepted'));
    box.querySelectorAll('[data-decline-challenge]').forEach(b=>b.onclick=()=>updateChallenge(b.dataset.declineChallenge,'declined'));
    box.querySelectorAll('[data-cancel-challenge]').forEach(b=>b.onclick=()=>updateChallenge(b.dataset.cancelChallenge,'cancelled'));
    box.querySelectorAll('[data-accept-bot]').forEach(b=>b.onclick=()=>{const inv=state.botInvitations.find(x=>x.id===b.dataset.acceptBot);if(!inv)return;inv.option=box.querySelector(`[data-bot-option="${inv.id}"]`)?.value;state.botInvitations=state.botInvitations.filter(x=>x.id!==inv.id);saveBotInvites();renderInvitations();dispatchBotInvite(inv);});
    box.querySelectorAll('[data-decline-bot]').forEach(b=>b.onclick=()=>{state.botInvitations=state.botInvitations.filter(x=>x.id!==b.dataset.declineBot);saveBotInvites();renderInvitations();notify('Invitation du bot refusée.');});
  }
  async function savePresence(){if(!state.client||!state.user)return;const g=state.game||GAME||null;await state.client.from('player_profiles').update({presence_status:state.status,presence_game:g}).eq('user_id',state.user.id);await heartbeat();}
  async function heartbeat(){if(!state.client||!state.user)return;const {error}=await state.client.from('player_presence').upsert({user_id:state.user.id,current_game:GAME,last_seen_at:new Date().toISOString()},{onConflict:'user_id'});if(error&&/relation|column|schema cache/i.test(error.message))console.warn('JeuxPresence: migration de présence à exécuter.',error.message);}
  function localStats(){const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'{}')||{};}catch(_){return {};}};const dq=read('drole_quizz_player_stats_v1'),dqa=dq.answers||{},dqm=dq.games||{},rm=read('reponseMoiStatsV1'),mr=read('mathrush_app_save'),modes=mr.soloModeStats||{},mrExercises=Object.values(modes).reduce((n,x)=>n+Number(x?.played||0),0),mrCorrect=Object.values(modes).reduce((n,x)=>n+Number(x?.correct||0),0);const mrRapidity=mr.rapidityStats||{};return {dq_games:Number(dqm.solo||0)+Number(dqm.challenge||0)+Number(dqm.multi||0),dq_solo:Number(dqm.solo||0),dq_challenge:Number(dqm.challenge||0),dq_multi:Number(dqm.multi||0),dq_correct:Number(dqa.correct||0),dq_wrong:Number(dqa.wrong||0),dq_total_ms:Number(dqa.totalMs||0),dq_timed:Number(dqa.timed||0),mr_total_ms:Number(mrRapidity.totalMs||0),mr_timed:Number(mrRapidity.count||0),rm_games:Number(rm.games||0),rm_solo:Number(rm.soloGames||rm.solo_games||0),rm_challenge:Number(rm.challengeGames||rm.challenge_games||0),rm_multi:Number(rm.multiGames||rm.multi_games||0),rm_rounds:Number(rm.rounds||0),rm_answers:Number(rm.answers||0),rm_points:Number(rm.points||0),mr_points:Number(mr.points||0),mr_exercises:mrExercises,mr_correct:mrCorrect,mr_lessons:Number(mr.soloLessons||0),mr_solo:mrExercises,mr_challenge:0,mr_multi:Number(mr.friendGames||0)};}
  async function syncStats(){if(!state.client||!state.user)return;const payload={user_id:state.user.id,...localStats(),updated_at:new Date().toISOString()};const {error}=await state.client.from('player_public_stats').upsert(payload,{onConflict:'user_id'});if(error&&!/relation|schema cache/i.test(error.message))console.warn('JeuxPresence stats:',error.message);}
  async function refresh(){if(!state.client||!state.user)return;const {data,error}=await state.client.rpc('get_online_players');if(error){console.warn('JeuxPresence:',error.message);return;}state.people=(data||[]).map(p=>({...p,avatar:p.custom_avatar||p.avatar,presence_status_label:p.presence_status==='dnd'?'Ne pas déranger':p.presence_status==='waiting'?`En attente sur ${GAME_LABEL[p.presence_game]||'un jeu'}`:p.presence_status==='add_friends'?'Ajouter moi en amis':`Prêt à jouer sur ${GAME_LABEL[p.presence_game]||'un jeu'}`}));const active=document.querySelector('.jp-tabs button.active')?.dataset.tab||'all';render(active);}
  async function initAuth(){state.client=window.JeuxPlatform?.client||null;if(!state.client)return;const {data}=await state.client.auth.getSession();state.user=data?.session?.user||null;if(!state.user)return;state.profile=window.JeuxPlatform.readProfile?.()||{};await window.JeuxPlatform.syncProfile?.();await heartbeat();await savePresence();await syncStats();await refresh();await refreshChallenges();state.heartbeat=setInterval(heartbeat,30000);state.poll=setInterval(refresh,20000);state.challengePoll=setInterval(refreshChallenges,10000);state.statsTimer=setInterval(syncStats,60000);}
  function scheduleOffer(){clearTimeout(state.offerTimer);state.offerTimer=setTimeout(()=>{if(state.status!=='dnd'&&bots.length){const candidates=bots.filter(b=>b.status!=='dnd'&&b.favorite===(GAME||state.game));if(candidates.length&&Math.random()<.58){const bot=pick(candidates),game=GAME||state.game,invite={id:'bot-invite-'+Date.now()+'-'+rnd(100,999),botId:bot.id,botName:bot.name,game,options:gameOptions(game),expiresAt:Date.now()+5*60*1000};state.botInvitations.push(invite);saveBotInvites();notify(`${bot.name} te propose un défi de ${GAME_LABEL[game]||'jeu'} ! Tu as 5 minutes pour répondre.`);renderInvitations();}}scheduleOffer();},rnd(45000,150000));}
  window.JeuxPresence={bots,get onlineBots(){return bots.length;},challenge:challengeBot,refresh,refreshChallenges,sendChallenge:sendHumanChallenge,notify, getBot:id=>bots.find(b=>b.id===id)||null, recordBotResult:(id,won)=>{const bot=bots.find(b=>b.id===id);if(!bot)return;if(won===true){bot.wins=Number(bot.wins||0)+1;bot.streak=Number(bot.streak||0)+1;}else if(won===false){bot.losses=Number(bot.losses||0)+1;bot.streak=0;}try{localStorage.setItem(BOT_KEY,JSON.stringify(bots));}catch(_){}render(document.querySelector('.jp-tabs button.active')?.dataset.tab||'all');},
    botAnswer:(bot,question)=>{const skill=Number(bot?.accuracy||60)/100;const correct=question?.answerIndex??question?.correctIndex??question?.correct; if(correct==null)return null; if(Math.random()<skill)return Number(correct); const options=question?.opts||question?.options||[]; const wrong=options.map((_,i)=>i).filter(i=>i!==Number(correct)); return wrong.length?pick(wrong):Number(correct);}};
  window.addEventListener('storage',event=>{if(event.key===BOT_INVITE_KEY){state.botInvitations=readBotInvites();renderInvitations();}});
  document.addEventListener('DOMContentLoaded',()=>{ensurePanel();initAuth();scheduleOffer();window.addEventListener('jeux-auth-changed',()=>{state.user=null;clearInterval(state.heartbeat);clearInterval(state.poll);clearInterval(state.statsTimer);clearInterval(state.challengePoll);initAuth();});});
})();
