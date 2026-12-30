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
  const botCount = rnd(10,30);
  const bots = Array.from({length:botCount},(_,i)=>{
    const levelIndex = i<Math.ceil(botCount*.22)?0:i<Math.ceil(botCount*.43)?1:i<Math.ceil(botCount*.68)?2:i<Math.ceil(botCount*.88)?3:4;
    const l=levels[levelIndex], raw=pick(firstNames), base=variants(raw), name=(pick(prefixes)+base+pick(suffixes)+(Math.random()<.24?String(rnd(1,999)):'' )).slice(0,20);
    const fav=pick(['mathrush','drole-de-quizz','reponse-moi']);
    return {id:'bot-'+String(i+1).padStart(2,'0'),name,level:l.name,levelIndex,accuracy:Math.max(35,Math.min(98,l.accuracy+rnd(-7,7))),avgTime:Math.max(1.5,+(l.avg+(Math.random()*2-1)*1.3).toFixed(1)),wins:rnd(4,240),losses:rnd(5,260),streak:rnd(0,12),favorite:fav,game:fav,status:Math.random()<.72?'available':Math.random()<.5?'waiting':'dnd',acceptChance:l.win/100};
  });
  const state={client:window.JeuxPlatform?.client||null,user:null,profile:null,people:[],status:'available',game:GAME,heartbeat:null,poll:null,offerTimer:null};
  function ensurePanel(){
    if(document.getElementById('jeuxPresencePanel')) return;
    const panel=$('aside','jp-panel'); panel.id='jeuxPresencePanel'; panel.innerHTML=`<button class="jp-head" type="button" aria-expanded="false"><span><i class="jp-live"></i> Joueurs en ligne <b class="jp-count">${botCount}</b></span><span class="jp-chevron">⌄</span></button><div class="jp-body" hidden><div class="jp-status"><label for="jpStatus">Mon statut</label><select id="jpStatus"><option value="available">🟢 Prêt à jouer sur…</option><option value="add_friends">👋 Ajouter moi en amis</option><option value="waiting">🎮 En attente d'un joueur sur…</option><option value="dnd">🔕 Ne pas déranger !</option></select><select id="jpGame"><option value="mathrush">MathRush</option><option value="drole-de-quizz">Drôle de Quizz</option><option value="reponse-moi">Réponse-Moi</option></select></div><div class="jp-tabs"><button type="button" class="active" data-tab="all">Tous</button><button type="button" data-tab="friends">Amis</button></div><div class="jp-list" id="jpList"></div><p class="jp-note">Les adversaires sont libre d'accepter ou de refuser les défis.</p></div>`;
    /* <button type="button" data-tab="bots">Bots</button> */
    document.body.append(panel);
    panel.querySelector('.jp-head').addEventListener('click',()=>{const body=panel.querySelector('.jp-body'),open=body.hidden;body.hidden=!open;panel.querySelector('.jp-head').setAttribute('aria-expanded',String(open));});
    panel.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{panel.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));render(b.dataset.tab);}));
    panel.querySelector('#jpStatus').addEventListener('change',e=>{state.status=e.target.value;savePresence();});
    panel.querySelector('#jpGame').value=GAME||'mathrush'; panel.querySelector('#jpGame').addEventListener('change',e=>{state.game=e.target.value;savePresence();});
    render('all');
  }
  function humanRow(p){const friend=p.friend_status==='accepted',online=p.isBot||Date.now()-new Date(p.last_seen_at||0).getTime()<90000;return `<div class="jp-person"><span class="jp-avatar">${p.avatar?`<img src="../assets/avatar/${esc(p.avatar)}" alt="">`:'<img src="../assets/avatar/'+randomAvatar()+'" alt="">'}</span><span class="jp-person-main"><strong>${esc(p.display_name||p.name)}</strong><small>${p.isBot?`Joueur · ${esc(p.level)} · ${p.accuracy}% réussite`:(friend?'Ami':'Joueur')} · ${esc(p.presence_status_label||p.statusLabel||'En ligne')}</small></span>${p.isBot?`<button type="button" class="jp-action" data-bot="${esc(p.id)}">Défier</button>`:(!friend?`<button type="button" class="jp-action" data-friend="${esc(p.user_id)}">Ajouter</button>`:'<span class="jp-friend">Ami</span>')}</div>`;}
  function render(tab='all'){
    const list=document.getElementById('jpList'); if(!list)return;
    const botsView=bots.map(b=>({...b,isBot:true,display_name:b.name,statusLabel:b.status==='dnd'?'Ne pas déranger':b.status==='waiting'?`Attend sur ${GAME_LABEL[b.game]}`:`Prêt sur ${GAME_LABEL[b.game]}`}));
    const humans=state.people||[]; let items=tab==='bots'?botsView:tab==='friends'?humans.filter(p=>p.friend_status==='accepted'):[...humans,...botsView];
    items=items.filter(p=>!p.isBot||p.status!=='dnd');
    list.innerHTML=items.length?items.map(humanRow).join(''):'<p class="jp-empty">Aucun joueur dans cette catégorie.</p>';
    list.querySelectorAll('[data-bot]').forEach(b=>b.addEventListener('click',()=>challengeBot(b.dataset.bot,'challenge')));
    list.querySelectorAll('[data-friend]').forEach(b=>b.addEventListener('click',()=>addFriend(b.dataset.friend,b)));
    document.querySelector('.jp-count').textContent=String(humans.length+botsView.filter(b=>b.status!=='dnd').length);
  }
  async function addFriend(id,button){if(!state.client||!state.user){notify('Connecte-toi pour ajouter ce joueur en ami.');return;}button.disabled=true;const {error}=await state.client.from('friendships').insert({requester_id:state.user.id,addressee_id:id,status:'pending'});notify(error?error.message:'Demande d’ami envoyée.');}
  function notify(message){let n=document.getElementById('jpToast');if(!n){n=$('div','jp-toast');n.id='jpToast';document.body.append(n);}n.textContent=message;n.classList.add('show');clearTimeout(notify.t);notify.t=setTimeout(()=>n.classList.remove('show'),4200);}
  function challengeBot(id,kind='challenge',auto=false){const bot=bots.find(b=>b.id===id);if(!bot)return;const delay=rnd(900,4800);notify(`${bot.name} reçoit ta demande…`);setTimeout(()=>{const accepted=Math.random()<bot.acceptChance;if(!accepted){notify(`${bot.name} a décliné la proposition.`);return;}notify(`${bot.name} accepte ! Préparation de la partie…`);window.dispatchEvent(new CustomEvent('jeux:bot-challenge-request',{detail:{bot:{...bot},game:state.game||GAME||bot.favorite,kind,automatic:auto}}));},delay);}
  async function savePresence(){if(!state.client||!state.user)return;const g=state.game||GAME||null;await state.client.from('player_profiles').update({presence_status:state.status,presence_game:g}).eq('user_id',state.user.id);await heartbeat();}
  async function heartbeat(){if(!state.client||!state.user)return;const {error}=await state.client.from('player_presence').upsert({user_id:state.user.id,current_game:GAME,last_seen_at:new Date().toISOString()},{onConflict:'user_id'});if(error&&/relation|column|schema cache/i.test(error.message))console.warn('JeuxPresence: migration de présence à exécuter.',error.message);}
  async function refresh(){if(!state.client||!state.user)return;const {data,error}=await state.client.rpc('get_online_players');if(error){console.warn('JeuxPresence:',error.message);return;}state.people=(data||[]).map(p=>({...p,avatar:p.custom_avatar||p.avatar,presence_status_label:p.presence_status==='dnd'?'Ne pas déranger':p.presence_status==='waiting'?`En attente sur ${GAME_LABEL[p.presence_game]||'un jeu'}`:p.presence_status==='add_friends'?'Ajouter moi en amis':`Prêt à jouer sur ${GAME_LABEL[p.presence_game]||'un jeu'}`}));const active=document.querySelector('.jp-tabs button.active')?.dataset.tab||'all';render(active);}
  async function initAuth(){state.client=window.JeuxPlatform?.client||null;if(!state.client)return;const {data}=await state.client.auth.getSession();state.user=data?.session?.user||null;if(!state.user)return;state.profile=window.JeuxPlatform.readProfile?.()||{};await window.JeuxPlatform.syncProfile?.();await heartbeat();await savePresence();await refresh();state.heartbeat=setInterval(heartbeat,30000);state.poll=setInterval(refresh,20000);}
  function scheduleOffer(){clearTimeout(state.offerTimer);state.offerTimer=setTimeout(()=>{if(state.status!=='dnd'&&bots.length){const candidates=bots.filter(b=>b.status!=='dnd'&&b.favorite===(GAME||state.game));if(candidates.length&&Math.random()<.58){const bot=pick(candidates);notify(`${bot.name} te propose une partie de ${GAME_LABEL[GAME||state.game]||'jeu'} !`);const toast=document.getElementById('jpToast');if(toast){const accept=$('button','jp-toast-btn','Accepter');const decline=$('button','jp-toast-btn jp-toast-no','Refuser');accept.onclick=()=>challengeBot(bot.id,'invite',true);decline.onclick=()=>notify('Invitation refusée.');toast.append(' ',accept,decline);}}}scheduleOffer();},rnd(45000,150000));}
  window.JeuxPresence={bots,get onlineBots(){return bots.length;},challenge:challengeBot,refresh,notify};
  document.addEventListener('DOMContentLoaded',()=>{ensurePanel();initAuth();scheduleOffer();window.addEventListener('jeux-auth-changed',()=>{state.user=null;clearInterval(state.heartbeat);clearInterval(state.poll);initAuth();});});
})();
