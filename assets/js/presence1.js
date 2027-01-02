/* Présence sociale commune Jeux Créamaxx : en ligne, statuts et demandes d'amis. */
(() => {
  'use strict';
  const STATUS = [
    ['available', 'Prêt à jouer sur …'],
    ['add_friends', 'Ajouter moi en amis'],
    ['waiting', 'En attente d’un joueur sur …'],
    ['dnd', 'Ne pas déranger !']
  ];
  const GAME = [
    ['drole-de-quizz', 'Drôle de Quizz'],
    ['mathrush', 'MathRush'],
    ['reponse-moi', 'Réponse-Moi']
  ];
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const gameLabel = id => GAME.find(x=>x[0]===id)?.[1] || id || '';
  const currentGame = location.pathname.toLowerCase().includes('mathrush') ? 'mathrush'
    : location.pathname.toLowerCase().includes('reponse-moi') ? 'reponse-moi'
    : location.pathname.toLowerCase().includes('drole-de-quizz') ? 'drole-de-quizz' : '';
  let timer = null, busy = false;
  const platform = () => window.JeuxPlatform;
  const db = () => platform()?.client;
  const user = () => platform()?.getUser();
  const profile = () => platform()?.readProfile?.() || {};
  function mount() {
    if (document.getElementById('jeuxPresence')) return;
    const host = document.createElement('details');
    host.id = 'jeuxPresence'; host.className = 'jeux-presence';
    host.innerHTML = `<summary><span>🟢 Joueurs en ligne</span><span class="jeux-presence-count" id="jpCount">Connexion requise</span></summary>
      <div class="jeux-presence-controls">
        <select id="jpStatus" aria-label="Mon statut">
          ${STATUS.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}
        </select>
        <select id="jpGame" aria-label="Jeu recherché">
          <option value="">Choisir un jeu…</option>${GAME.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}
        </select>
      </div>
      <p class="jeux-presence-status" id="jpMessage">Connecte-toi pour apparaître dans la liste des joueurs.</p>
      <div class="jeux-presence-list" id="jpPlayers"></div>`;
    const friendPanel = document.getElementById('platformFriendsPanel');
    const account = document.getElementById('platformAccountPanel') || friendPanel?.parentElement;
    if (account) account.appendChild(host);
    else {
      const main = document.querySelector('main') || document.querySelector('.app') || document.body;
      const firstPanel = main.querySelector('.panel,.hero,.menu-grid');
      if (firstPanel?.parentNode) firstPanel.parentNode.insertBefore(host, firstPanel.nextSibling);
      else main.prepend(host);
    }
    host.querySelector('#jpStatus').addEventListener('change', updateMyStatus);
    host.querySelector('#jpGame').addEventListener('change', updateMyStatus);
    host.addEventListener('toggle',()=>{ if(host.open) loadOnline(); });
    window.addEventListener('jeux-auth-changed', start);
    window.addEventListener('jeux-profile-synced', start);
    window.addEventListener('jeux-profile-updated', heartbeat);
    start();
  }
  function message(t){ const n=document.getElementById('jpMessage'); if(n)n.textContent=t||''; }
  async function heartbeat() {
    const client=db(), me=await user(); if(!client||!me)return;
    const {error}=await client.from('player_presence').upsert({
      user_id:me.id, last_seen_at:new Date().toISOString(),
      current_game:currentGame || null
    },{onConflict:'user_id'});
    if(error) message(error.message);
  }
  async function updateMyStatus() {
    const client=db(), me=await user(); if(!client||!me)return message('Connecte-toi pour modifier ton statut.');
    const status=document.getElementById('jpStatus')?.value || 'available';
    const game=document.getElementById('jpGame')?.value || '';
    const p=profile();
    const {error}=await client.from('player_profiles').update({
      presence_status:status, presence_game:game || null,
      display_name:String(p.name||p.pseudo||'Joueur').slice(0,24),
      avatar:p.avatar||null, custom_avatar:p.customAvatar||p.custom_avatar||null
    }).eq('user_id',me.id);
    if(error){message('Statut non enregistré : '+error.message);return;}
    await heartbeat(); message('Ton statut est visible par les autres joueurs.');
    await loadOnline();
  }
  async function addFriend(code) {
    const client=db(); if(!client)return;
    const {error}=await client.rpc('send_friend_request_by_code',{p_friend_code:code});
    message(error?.message || 'Demande d’ami envoyée !');
    if(!error) await loadOnline();
  }
  async function loadOnline() {
    const client=db(), me=await user(); if(!client||!me){const c=document.getElementById('jpCount');if(c)c.textContent='Connexion requise';return;}
    const {data,error}=await client.rpc('get_online_players');
    if(error){message('Liste indisponible : '+error.message);return;}
    const rows=(data||[]).filter(p=>p.user_id!==me.id);
    const count=document.getElementById('jpCount'); if(count)count.textContent=`${rows.length} joueur${rows.length>1?'s':''}`;
    const list=document.getElementById('jpPlayers'); if(!list)return;
    if(!rows.length){list.innerHTML='<p class="jeux-presence-status">Aucun autre joueur en ligne pour le moment.</p>';return;}
    list.innerHTML=rows.map(p=>{
      const avatar=p.custom_avatar?.startsWith('data:image/')?p.custom_avatar:
        (/^https?:|^data:image\//i.test(p.avatar||'')?p.avatar:'');
      const statusText=STATUS.find(x=>x[0]===p.presence_status)?.[1]||'En ligne';
      const detail=[statusText, p.presence_game?gameLabel(p.presence_game):''].filter(Boolean).join(' · ');
      const relation=p.friend_status==='accepted';
      const pending=p.friend_status==='pending';
      return `<div class="jeux-presence-player">${avatar?`<img src="${esc(avatar)}" alt="">`:'<span class="jeux-presence-avatar">🙂</span>'}
        <span class="jeux-presence-player-main"><strong><i class="jeux-presence-dot"></i>${esc(p.display_name||'Joueur')}</strong><small>${esc(detail)}</small></span>
        ${relation?'<small>✓ Ami</small>':pending?'<small>Demande envoyée</small>':`<button type="button" data-jp-add="${esc(p.friend_code||'')}">Ajouter</button>`}
      </div>`;
    }).join('');
    list.querySelectorAll('[data-jp-add]').forEach(b=>b.addEventListener('click',()=>addFriend(b.dataset.jpAdd)));
  }
  async function start() {
    if(busy)return; busy=true;
    try{
      const me=await user();
      const status=document.getElementById('jpStatus'), game=document.getElementById('jpGame');
      if(!me){message('Connecte-toi pour apparaître dans la liste des joueurs.');return;}
      const {data:mine}=await db().from('player_profiles').select('presence_status,presence_game').eq('user_id',me.id).maybeSingle();
      if(status) status.value=mine?.presence_status||'available';
      if(game) game.value=mine?.presence_game||currentGame||'';
      await heartbeat(); await loadOnline();
      if(timer)clearInterval(timer);
      timer=setInterval(async()=>{await heartbeat();if(document.getElementById('jeuxPresence')?.open)await loadOnline();},30000);
    } finally {busy=false;}
  }
  document.addEventListener('DOMContentLoaded',mount);
  if(document.readyState!=='loading')mount();
})();
