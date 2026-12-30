/* Moteur principal Drôle de Quizz. Les réglages transverses sont dans game-config.js. */

(() => {
   // ===== Utilitaires DOM et état général du jeu =====
   const $ = id => document.getElementById(id), rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a, shuffle = a => a.sort(() => Math.random() - .5);
   const screens = ['home', 'setup', 'game', 'soloGame', 'soloSetup', 'profileScreen', 'settingsScreen'];
   function show(id) {
      document.querySelectorAll('.screen').forEach(screen => screen.classList.toggle('active', screen.id === id));
      // En jeu, l'interface passe en plein écran applicatif : on masque l'en-tête du site.
      document.body.classList.toggle('in-game', id === 'game' || id === 'soloGame');
      window.scrollTo(0, 0);
   }
   // Avant de quitter les paramètres, demander confirmation si des changements sont en attente.
   document.querySelectorAll('[data-home]').forEach(b => b.onclick = () => {
      if (window.QuizSettings && !window.QuizSettings.beforeHome()) return;
      show('home');
   });
   const playerProfile = window.PlayerProfile.mount({ homeAvatar: $('homeAvatar'), preview: $('profileAvatarPreview'), displayName: $('profileDisplayName'), nameInput: $('profileName'), grid: $('avatarGrid'), uploadButton: $('chooseAvatar'), fileInput: $('avatarFile'), uploadStatus: $('avatarStatus'), saveButton: $('saveProfile'), avatarToggle: $('toggleAvatarChoices'), avatarChoicesPanel: $('avatarChoicesPanel') });
   /* Identité multijoueur partagée avec l’espace profil. */
   const AVATARS = window.PlayerProfile.getAvatarOptions().slice(0, 10);
   const multiNameKey = 'drole_quizz_multi_name';
   function savedMultiName() { try { return localStorage.getItem(multiNameKey) || '' } catch (e) { return '' } }
   function defaultMultiName() { return playerProfile.getProfile().name || savedMultiName() || ''; }
   function profileAvatarIdentity() { const profile = playerProfile.getProfile(); return { avatar: profile.avatar, customAvatar: profile.avatar === 'custom' ? profile.customAvatar : '' }; }
   function avatarSource(avatar, customAvatar = '') {
      if (avatar === 'custom' && /^data:image\/(?:webp|png|jpe?g|gif);base64,[A-Za-z0-9+/=]+$/.test(customAvatar)) return customAvatar;
      return `../assets/avatar/${encodeURIComponent(String(avatar || AVATARS[0]).replace(/^assets\/avatar\//, ''))}`;
   }
   function avatarMarkup(avatar, customAvatar = '') { return `<img class="avatar-mini" src="${avatarSource(avatar, customAvatar)}" alt="">`; }
   function escapeHtml(value) { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
   // Statistiques locales du joueur : cumulées entre les sessions et consultables dans le profil.
   const STATS_KEY = 'drole_quizz_player_stats_v1';
   let remotePlayerStats = null;
   function readStats() { try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch (_) { return {}; } }
   async function persistStatsToSupabase(payload) {
      const db = window.DQSupabase?.client;
      if (!db) return;
      try {
         const { data, error } = await db.rpc('record_player_stats', {
            p_mode: payload.mode || null, p_topic: payload.topic || null,
            p_correct: Number(payload.correct || 0), p_wrong: Number(payload.wrong || 0),
            p_total_response_ms: Number(payload.totalMs || 0), p_timed_answers: Number(payload.timed || 0),
            p_game_count: Number(payload.games || 0)
         });
         if (error) throw error;
         if (data) remotePlayerStats = data;
         renderPlayerStats();
      } catch (error) { console.warn('Sauvegarde des statistiques Supabase impossible :', error.message); }
   }
   async function loadRemotePlayerStats() {
      const db = window.DQSupabase?.client;
      if (!db) { remotePlayerStats = null; renderPlayerStats(); return; }
      const user = await window.DQSupabase.user();
      if (!user) { remotePlayerStats = null; renderPlayerStats(); return; }
      const { data, error } = await db.from('player_stats').select('*').eq('user_id', user.id).maybeSingle();
      if (!error) remotePlayerStats = data || null;
      renderPlayerStats();
   }

   async function loadFriendComparisons() {
      const box = $('friendComparisonList');
      if (!box) return;
      const db = window.DQSupabase?.client, user = await window.DQSupabase?.user?.();
      if (!db || !user) { box.innerHTML = '<p class="small">Connecte-toi pour comparer tes résultats avec tes amis.</p>'; return; }
      const { data, error } = await db.rpc('get_friend_comparison');
      if (error) { box.innerHTML = `<p class="small">Comparaison indisponible : ${escapeHtml(error.message)}</p>`; return; }
      if (!data?.length) { box.innerHTML = '<p class="small">Ajoute des amis pour afficher vos statistiques communes.</p>'; return; }
      box.innerHTML = data.map(friend => `<div class="friend-match-row"><div><strong>${escapeHtml(friend.display_name)}</strong><div class="small">${friend.shared_games || 0} partie(s) commune(s) · ${friend.my_wins || 0} victoire(s) pour toi · ${friend.friend_wins || 0} pour lui/elle</div></div><button class="btn soft" data-friend-history="${friend.user_id}">Historique</button></div>`).join('');
      box.querySelectorAll('[data-friend-history]').forEach(button => button.onclick = () => loadFriendHistory(button.dataset.friendHistory, button.closest('.friend-match-row').querySelector('strong').textContent));
   }
   async function loadFriendHistory(friendId, friendName) {
      const target = $('friendMatchHistory');
      if (!target) return;
      target.innerHTML = '<p class="small">Chargement de vos parties communes…</p>';
      const { data, error } = await window.DQSupabase.client.rpc('get_friend_match_history', { p_friend_id: friendId });
      if (error) { target.innerHTML = `<p class="small">${escapeHtml(error.message)}</p>`; return; }
      target.innerHTML = `<h3>Historique contre ${escapeHtml(friendName)}</h3>` + (data?.length ? data.map(row => `<div class="friend-match-row"><div><strong>${new Date(row.played_at).toLocaleDateString('fr-FR')}</strong><div class="small">${escapeHtml(row.game_mode || 'Partie')} · ${escapeHtml(row.topic_id || 'Tous thèmes')}</div></div><div><b>${row.my_score} – ${row.friend_score}</b><div class="small">${row.my_score > row.friend_score ? 'Tu as gagné' : row.my_score < row.friend_score ? `${escapeHtml(friendName)} a gagné` : 'Égalité'}</div></div></div>`).join('') : '<p class="small">Aucune partie commune enregistrée pour le moment.</p>');
   }
   $('goStats')?.addEventListener('click', () => { loadRemotePlayerStats(); loadFriendComparisons(); });
   window.addEventListener('dq-auth-changed', () => { loadRemotePlayerStats(); loadFriendComparisons(); });
   window.addEventListener('dq-profile-open', loadFriendComparisons);

   function saveQuestionStat(mode, topic, correct, elapsedMs) {
      const stats = readStats();
      stats.games = stats.games || { solo: 0, challenge: 0, multi: 0 };
      stats.answers = stats.answers || { correct: 0, wrong: 0, totalMs: 0, timed: 0 };
      stats.themes = stats.themes || {};
      stats.answers[correct ? 'correct' : 'wrong']++;
      stats.answers.totalMs += Math.max(0, Number(elapsedMs) || 0);
      if (elapsedMs > 0) stats.answers.timed++;
      const topicInfo = (typeof TOPICS !== 'undefined' ? TOPICS.find(item => item.id === topic) : null); const key = topicInfo ? `${topicInfo.emoji || ''} ${topicInfo.name}`.trim() : (topic || 'Divers');
      stats.themes[key] = stats.themes[key] || { played: 0, correct: 0, wrong: 0 };
      stats.themes[key].played++;
      stats.themes[key][correct ? 'correct' : 'wrong']++;
      stats.lastMode = mode;
      try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (_) {}
      renderPlayerStats();
      persistStatsToSupabase({ mode, topic: key, correct: correct ? 1 : 0, wrong: correct ? 0 : 1,
         totalMs: Math.max(0, Number(elapsedMs) || 0), timed: elapsedMs > 0 ? 1 : 0 });
   }
   function saveGameStat(mode) {
      const stats = readStats(); stats.games = stats.games || { solo: 0, challenge: 0, multi: 0 };
      stats.games[mode] = (stats.games[mode] || 0) + 1;
      try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (_) {}
      renderPlayerStats();
      persistStatsToSupabase({ mode, games: 1 });
   }
   function renderPlayerStats() {
      const el = $('playerStats'); if (!el) return;
      const local = readStats();
      const remote = remotePlayerStats;
      const st = remote ? {
         games: { solo: remote.games_solo || 0, challenge: remote.games_challenge || 0, multi: remote.games_multi || 0 },
         answers: { correct: remote.correct_count || 0, wrong: remote.wrong_count || 0, totalMs: remote.total_response_ms || 0, timed: remote.timed_answers || 0 },
         themes: remote.themes || {}
      } : local;
      const a = st.answers || { correct: 0, wrong: 0, totalMs: 0, timed: 0 }, themes = Object.entries(st.themes || {});
      const best = [...themes].sort((x,y) => (y[1].correct / Math.max(1,y[1].played)) - (x[1].correct / Math.max(1,x[1].played)))[0];
      const most = [...themes].sort((x,y) => y[1].played - x[1].played)[0];
      const totalAnswers=Number(a.correct||0)+Number(a.wrong||0),accuracy=totalAnswers?Math.round(Number(a.correct||0)*100/totalAnswers):0;
      el.innerHTML = `<div class="profile-stats"><div><b>${a.correct || 0}</b><small>Bonnes réponses</small></div><div><b>${a.wrong || 0}</b><small>Mauvaises réponses</small></div><div><b>${a.timed ? (a.totalMs/a.timed/1000).toFixed(1)+' s' : '—'}</b><small>Temps moyen</small></div></div><p class="small">Précision globale : <b>${accuracy}%</b> · Meilleur score solo : <b>${Number(localStorage.getItem('drole_quizz_best_solo')||0)}</b> · Meilleure série : <b>${Number(localStorage.getItem('drole_quizz_best_streak')||0)}</b></p><p class="small">Défis : ${(st.games?.challenge)||0} · Multijoueur : ${(st.games?.multi)||0} · Solo : ${(st.games?.solo)||0}</p><p class="small">Thème le plus joué : ${most ? escapeHtml(most[0])+' ('+most[1].played+')' : '—'}</p><p class="small">Meilleur taux de réussite : ${best ? escapeHtml(best[0])+' ('+Math.round(best[1].correct/Math.max(1,best[1].played)*100)+' %)' : '—'}</p>`;
   }
   loadRemotePlayerStats();
   loadFriendComparisons();
   function saveMultiIdentity(name) { try { if (name) localStorage.setItem(multiNameKey, name) } catch (e) { } }
   function avatarRowHtml(selected) {
      return AVATARS.map(a => `<button type="button" class="avatar-chip${a === selected ? ' sel' : ''}" data-a="${a}" aria-label="Choisir cet avatar"><img src="${avatarSource(a)}" alt=""></button>`).join('');
   }
   function selectedAvatarIn(row) { const c = row.querySelector('.avatar-chip.sel'); return c ? c.dataset.a : AVATARS[0]; }
   function renderOnlineProfileAvatar() { const identity = profileAvatarIdentity(); $('onlineAvatarRow').innerHTML = avatarMarkup(identity.avatar, identity.customAvatar); }
   renderOnlineProfileAvatar();
   $('onlinePlayerName').value = defaultMultiName();
   document.body.addEventListener('click', e => {
      const chip = e.target.closest('.avatar-chip'); if (!chip) return;
      const row = chip.parentElement; row.querySelectorAll('.avatar-chip').forEach(c => c.classList.remove('sel')); chip.classList.add('sel');
   });
   const BURGER_QUIZ = [
      { cat: 'KETCHUP', q: "Pourquoi les flamants roses sont-ils roses ?", opts: ["À cause des crevettes qu'ils bouffent en masse", "C'est un maquillage naturel de compétition", "Ils naissent roses, comme les bonbons", "Le stress permanent de la migration"], a: 0, ex: "Les flamants naissent gris : les pigments (caroténoïdes) des crevettes et algues qu'ils mangent colorent peu à peu leurs plumes." },
      { cat: 'MOUTARDE', q: "Combien de temps un escargot peut-il dormir d'affilée ?", opts: ["Une nuit bien méritée", "Jusqu'à 3 ans : champion du monde de la sieste", "6 mois maximum, comme l'ours", "Il ne dort jamais vraiment"], a: 1, ex: "En cas de sécheresse, certains escargots s'enferment dans leur coquille et entrent en estivation, un sommeil qui peut durer jusqu'à 3 ans." },
      { cat: 'MAYO', q: "Que pèse un bébé panda à la naissance ?", opts: ["Environ 100 g : moins qu'un téléphone", "2 kilos de muscle tout mou", "Rien, il naît déjà adulte", "Le poids d'un chat moyen"], a: 0, ex: "Un panda nouveau-né pèse environ 100 g, soit 900 fois moins que sa maman : l'un des bébés les plus petits du règne animal rapporté à sa mère." },
      { cat: 'KETCHUP', q: "Quel aliment de 3000 ans, retrouvé intact dans des tombeaux égyptiens, était encore comestible ?", opts: ["Du fromage au garde-à-vous", "Des sardines momifiées", "Du miel : il ne périme jamais", "Des biscuits romains"], a: 2, ex: "Grâce à son très faible taux d'eau et son acidité, le miel est quasiment impérissable : des archéologues en ont goûté de vieux de plusieurs millénaires." },
      { cat: 'MOUTARDE', q: "Combien de cœurs possède une pieuvre ?", opts: ["Un, comme tout le monde", "Deux, un de secours", "Trois : deux pour les branchies, un pour le reste", "Elle n'en a pas, c'est bien connu"], a: 2, ex: "Deux cœurs pompe le sang vers les branchies, le troisième vers le reste du corps — et il ralentit quand elle nage, d'où sa préférence pour la marche." },
      { cat: 'MAYO', q: "Comment les dauphins dorment-ils ?", opts: ["En radeau, les uns contre les autres", "Un demi-cerveau à la fois, l'autre veille", "Ils ne dorment pas, ils rêvent éveillés", "Sous anesthésie naturelle"], a: 1, ex: "Les dauphins doivent remonter respirer : un seul hémisphère de leur cerveau dort à la fois pendant que l'autre continue de veiller et de nager." },
      { cat: 'KETCHUP', q: "Pourquoi la tour Eiffel est-elle plus haute en été ?", opts: ["Elle gonfle de chaleur : jusqu'à 15 cm de plus", "Elle fond un peu chaque année", "C'est un effet d'optique", "Elle rétrécit de froid, pas l'inverse"], a: 0, ex: "Le fer se dilate avec la chaleur : par grand soleil, le sommet de la tour peut gagner jusqu'à 15 cm — et pencher légèrement loin du Soleil." },
      { cat: 'MOUTARDE', q: "Quelle était la couleur d'origine des carottes, avant les sélections ?", opts: ["Orange, évidemment", "Violette, comme les aubergines", "Blanche, comme les navets", "Rose fluo, pour la classe"], a: 1, ex: "Les carottes sauvages étaient violettes ou blanches. L'orange est une sélection horticole néerlandaise du XVIIe siècle, en hommage à la maison d'Orange." },
      { cat: 'MAYO', q: "Quelle est la particularité du cerveau d'un autruche ?", opts: ["Il est plus petit que ses yeux", "Il est plus lourd que son corps", "Il est carré, comme une boîte", "Il en a deux, un par œil"], a: 0, ex: "L'œil d'un autruche est plus gros que son propre cerveau : il faut repérer les prédateurs de très loin dans la savane." },
      { cat: 'KETCHUP', q: "De quelle couleur est la peau d'un ours polaire, sous la fourrure ?", opts: ["Rose bonbon", "Noire", "Blanche, pour camoufler doublement", "Grise, comme un vieux loup"], a: 1, ex: "Sous la fourrure transparente, la peau de l'ours polaire est noire : elle absorbe mieux la chaleur du Soleil." },
      { cat: 'MOUTARDE', q: "Quelle forme ont les crottes du wombat, mystère scientifique ?", opts: ["Des billes parfaitement rondes", "Des cubes, personne ne sait trop pourquoi", "Des pyramides, hommage égyptien", "Des galettes, comme tout le monde"], a: 1, ex: "Les wombat produisent des crottes cubiques grâce à la géométrie très particulière de leur intestin — record mondial, et ça évite qu'elles roulent pour marquer le territoire." },
      { cat: 'MAYO', q: "Combien de fuseaux horaires gère la France, record mondial ?", opts: ["Un : l'heure de Paris", "Six, comme l'Europe entière", "Douze, grâce aux territoires d'outre-mer", "Tous : c'est nous qui décidons"], a: 2, ex: "Grâce à ses territoires d'outre-mer (Tahiti, Nouvelle-Calédonie, etc.), la France couvre 12 fuseaux horaires : record mondial." },
      { cat: 'KETCHUP', q: "Combien a duré la guerre la plus courte de l'histoire (Royaume-Uni vs Zanzibar, 1896) ?", opts: ["38 minutes, chrono en main", "3 jours, le temps de débarquer", "20 ans de bavardage", "Une guerre courte n'existe pas"], a: 0, ex: "Le 27 août 1896, la guerre anglo-zanzibarienne a duré entre 38 et 45 minutes : la guerre la plus courte jamais documentée." },
      { cat: 'MOUTARDE', q: "Que s'est-il passé à Strasbourg en 1518 ?", opts: ["La première fête de la bière", "Une épidémie de danse : des centaines de gens ont dansé jusqu'à l'épuisement", "Une invasion de saucisses", "L'invention du pâté voisin"], a: 1, ex: "En 1518, l'épidémie de Strasbourg : des centaines de personnes ont dansé sans s'arrêter pendant des jours, jusqu'à l'épuisement — parfois mortel. On l'appelle la « manie dansante »." },
      { cat: 'MAYO', q: "Quel pape a fait exhumer son prédécesseur pour le juger au procès ?", opts: ["Jean VIII, le plus rancunier", "François, le plus moderne", "Étienne VI : le cadavre a même été condamné", "Aucun : c'est une légende"], a: 2, ex: "En 897, le pape Étienne VI a fait exhumer le cadavre de son prédécesseur Formose pour le juger : le « concile cadavérique ». Le corps a été déclaré coupable." },
      { cat: 'KETCHUP', q: "Pourquoi la première webcam de l'histoire a-t-elle été branchée à Cambridge ?", opts: ["Pour espionner les étudiants", "Pour surveiller une cafetière et éviter les déplacements inutiles", "Pour filmer le labo en continu", "Pour les premières visioconférences"], a: 1, ex: "En 1993, des chercheurs de Cambridge ont mis une webcam sur… la cafetière, pour vérifier depuis leur bureau si elle était pleine et éviter les déplacements pour rien." },
      { cat: 'MOUTARDE', q: "Quelle était la taille réelle de Napoléon ?", opts: ["1,52 m comme le dit la légende noire", "1,58 m, tout petit en effet", "1,68 m : dans la moyenne de son époque", "2 m : c'était un géant"], a: 2, ex: "Autopsie oblige : Napoléon mesurait 1,68 m à sa mort, dans la moyenne de son époque. La légende du « petit caporal » vient d'un surnom affectueux et des moqueries anglaises." },
      { cat: 'MAYO', q: "Que se passe-t-il quand on sépare une vache de sa meilleure amie ?", opts: ["Rien, c'est une vache", "Son rythme cardiaque s'accélère : elle s'inquiète vraiment", "Elle garde rancune à vie", "Elle devient agressive"], a: 1, ex: "Des études sur les vaches laitières montrent qu'elles s'attachent durablement à leurs congénères : séparées de leur « meilleure amie », leur rythme cardiaque grimpe, signe de stress réel." },
      { cat: 'KETCHUP', q: "Qui est apparu en premier : les requins ou les arbres ?", opts: ["Les arbres, c'est évident", "Les requins : plus vieux que les arbres d'environ 50 millions d'années", "En même temps, pile", "Aucun scientifique ne le sait"], a: 1, ex: "Les requins sont apparus il y a environ 450 millions d'années, les premiers arbres il y a 385-400 millions : les requins ont donc une bonne longueur d'avance." },
      { cat: 'MOUTARDE', q: "Quelle est la particularité de la langue d'un crocodile ?", opts: ["Elle est fourchue comme un serpent", "Impossible à sortir : elle est collée au fond de la bouche", "Elle change de couleur selon l'humeur", "Elle fait 50 cm de long"], a: 1, ex: "La langue du crocodile est attachée au plancher de sa bouche : impossible de la tirer — même si la légende du « crocodile qui pleure » est vraie, elle." }
   ];
   /* Deuxième fournée : 80 questions 4 choix dans le même esprit. */
   const BURGER_QUIZ2 = [
      { cat: 'KETCHUP', q: "Depuis quel endroit ne peut-on PAS voir la Grande Muraille de Chine ?", opts: ["Depuis la Lune, à l'œil nu", "Depuis un avion de ligne", "Depuis un drone", "Depuis Pékin, un jour clair"], a: 0, ex: "La Muraille fait au maximum quelques mètres de large : invisible à l'œil nu depuis 380 000 km, comme tout ouvrage humain." },
      { cat: 'MOUTARDE', q: "Que s'est-il passé à Karánsebes en 1788 ?", opts: ["L'armée autrichienne s'est battue contre elle-même : des milliers de morts", "Un pique-nique géant a mal tourné", "Une bataille de nourriture", "Le commandant a gagné tout seul"], a: 0, ex: "Nuit de panique en Autriche : l'armée, ivre et désorganisée, s'est tirée dessus elle-même. Environ 10 000 morts, sans aucun ennemi sur le terrain." },
      { cat: 'MAYO', q: "Quel pays a perdu une « guerre » contre des émeus en 1932 ?", opts: ["L'Australie", "La France", "La Belgique", "Le Canada"], a: 0, ex: "La « grande guerre des émeus » : mitrailleuses contre 20 000 émeus qui dévastaient les cultures. Les oiseaux ont gagné, l'armée a renoncé." },
      { cat: 'KETCHUP', q: "À quoi ressemble le cœur d'une baleine bleue ?", opts: ["Environ la taille d'une voiture", "Celui d'une souris", "50 kg pile", "Elle n'en a pas, que du souffle"], a: 0, ex: "Le cœur d'une baleine bleue pèse environ 180 kg et peut ralentir à 2 battements par minute en plongée profonde." },
      { cat: 'MOUTARDE', q: "Pourquoi le vélociraptor déçoit-il ses fans ?", opts: ["Il faisait la taille d'un dindon", "Il était végétarien", "Il mesurait 20 cm", "Il bavait comme un Saint-Bernard"], a: 0, ex: "Le vrai vélociraptor faisait la taille d'un dindon et avait des plumes. Hollywood a surtout grossi son cousin, le Deinonychus." },
      { cat: 'MAYO', q: "Comment appelle-t-on un groupe de flamants ?", opts: ["Un flamboiement", "Un bazar", "Un tugudu", "Une fiesta rose"], a: 0, ex: "Un groupe de flamants s'appelle un « flamboiement » — probablement le plus beau nom collectif du règne animal." },
      { cat: 'KETCHUP', q: "Comment appelle-t-on un groupe de corbeaux ?", opts: ["Une meurtre", "Un noircissement", "Un conseil", "Un complot"], a: 0, ex: "En anglais, un groupe de corbeaux se dit « a murder of crows » : une meurtre de corbeaux, devenu culte dans la pop culture." },
      { cat: 'MOUTARDE', q: "Quel condiment était vendu comme médicament au XIXe siècle ?", opts: ["Le ketchup", "La moutarde", "La mayonnaise", "Le vinaigre"], a: 0, ex: "Dans les années 1830, le ketchup était vendu en pilules contre l'indigestion, avant qu'une enquête ne prouve que c'était une arnaque médicale." },
      { cat: 'MAYO', q: "Qui a inventé le sandwich ?", opts: ["Un comte anglais qui refusait de quitter la table de jeu", "Un boulanger très pressé", "Un cuisinier du Roi-Soleil", "Personne : c'est venu tout seul"], a: 0, ex: "John Montagu, 4e comte de Sandwich, joueur invétéré, aurait réclamé du bœuf entre deux tranches de pain pour manger sans quitter la table (1762)." },
      { cat: 'KETCHUP', q: "Que trouve-t-on au point Nemo, l'endroit le plus éloigné de toute terre ?", opts: ["Des tombes de satellites", "Un restaurant sous-marin", "Une station-service fantôme", "Un panneau « zone 51 »"], a: 0, ex: "Le point Nemo est si loin de toute terre que l'humanité l'utilise comme cimetière : on y fait tomber les satellites en fin de vie." },
      { cat: 'MOUTARDE', q: "Quelle est la particularité d'une journée sur Vénus ?", opts: ["Elle dure plus longtemps qu'une année vénusienne", "Elle dure 24 heures comme chez nous", "Elle dure 12 heures chrono", "Vénus ne tourne pas du tout"], a: 0, ex: "Vénus tourne sur elle-même en 243 jours terrestres, mais boucle son orbite en 225 jours : sa journée dure plus que son année." },
      { cat: 'MAYO', q: "De combien la Lune s'éloigne-t-elle de la Terre chaque année ?", opts: ["Environ 3,8 cm", "3,8 m", "Elle se rapproche en fait", "3,8 km"], a: 0, ex: "Les réflecteurs laser posés par Apollo mesurent la distance : la Lune s'éloigne d'environ 3,8 cm par an, à cause des marées." },
      { cat: 'KETCHUP', q: "Qu'y a-t-il en plus grand nombre sur Terre que d'étoiles dans la Voie lactée ?", opts: ["Des arbres", "Des humains", "Des pandas", "Des hamburgers servis"], a: 0, ex: "Environ 3 000 milliards d'arbres sur Terre contre 100 à 400 milliards d'étoiles dans la Voie lactée. La forêt gagne haut la main." },
      { cat: 'MOUTARDE', q: "Quel est le plus grand désert du monde ?", opts: ["L'Antarctique", "Le Sahara", "Le Gobi", "Le désert du Nevada"], a: 0, ex: "Un désert se définit par la pluie : l'Antarctique en reçoit moins que le Sahara, malgré sa couverture de glace. C'est le plus grand désert du monde." },
      { cat: 'MAYO', q: "Que fait la poussière du Sahara, sans le savoir ?", opts: ["Elle fertilise l'Amazonie", "Elle refroidit l'Europe", "Elle sucre les desserts", "Elle fait chanter les Caraïbes"], a: 0, ex: "Chaque année, environ 27 millions de tonnes de poussière saharienne traversent l'Atlantique et fertilisent l'Amazonie en phosphore." },
      { cat: 'KETCHUP', q: "Qui était Harald à la dent bleue ?", opts: ["Un roi viking qui a donné son nom au Bluetooth", "Un pirate célèbre", "Un dentiste du Moyen Âge", "Un croisé distrait"], a: 0, ex: "Harald « Blåtand » (dent bleue) a unifié Danemark et Norvège au Xe siècle. Bluetooth célèbre ce roi fédérateur — le logo mêle ses initiales runiques." },
      { cat: 'MOUTARDE', q: "Quel était le premier « bug » informatique documenté ?", opts: ["Un vrai insecte coincé dans la machine", "Un café renversé", "Un virus", "Un chat sur le clavier"], a: 0, ex: "En 1947, une mite s'est coincée dans un relais du Harvard Mark II. L'équipe l'a scotchée dans le carnet de bord : « premier bug trouvé »." },
      { cat: 'MAYO', q: "Que disait le tout premier SMS de l'histoire, envoyé en 1992 ?", opts: ["« Merry Christmas »", "« Coucou »", "« Salut c'est moi »", "« Vu, désolé »"], a: 0, ex: "Le 3 décembre 1992, l'ingénieur Neil Papworth a envoyé « Merry Christmas » depuis un ordinateur vers un téléphone. Le premier SMS était un vœu." },
      { cat: 'KETCHUP', q: "Combien pesait ENIAC, l'un des premiers ordinateurs ?", opts: ["Environ 30 tonnes", "3 kilos bien tassés", "300 kg", "Il tenait dans une poche"], a: 0, ex: "ENIAC (1945) : 30 tonnes, 167 m², 17 468 tubes à vide — pour moins de puissance qu'une calculatrice de poche actuelle." },
      { cat: 'MOUTARDE', q: "Pourquoi les astronautes grandissent-ils dans l'espace ?", opts: ["La colonne vertébrale se décompresse sans gravité", "Ils s'étirent par ennui", "La pression les gonfle", "Ils se mesurent mal là-bas"], a: 0, ex: "Sans gravité, les disques intervertébraux se détendent : les astronautes grandissent de 3 à 5 cm, puis retrouvent leur taille au retour." },
      { cat: 'MAYO', q: "Que sentent certains astronautes lors d'une sortie dans l'espace ?", opts: ["De la viande grillée", "Des roses", "Le café du matin", "L'air pur des montagnes"], a: 0, ex: "Plusieurs astronautes décrivent une odeur de steak grillé et de métal brûlé restée sur leurs combinaisons après une sortie dans le vide." },
      { cat: 'KETCHUP', q: "Où le cornet de glace a-t-il été popularisé en 1904 ?", opts: ["À l'Exposition universelle de Saint-Louis", "À Paris, en 1789", "Chez le premier McDonald's", "Dans la Rome antique"], a: 0, ex: "À l'Exposition universelle de Saint-Louis (1904), un glacier à court de coupelles s'est associé à un voisin qui roulait ses gaufres en cône." },
      { cat: 'MOUTARDE', q: "À qui la pizza Margherita doit-elle son nom ?", opts: ["À la reine Margherita d'Italie", "Au fromage du même nom", "À une nonne créative", "À une marguerite jaune"], a: 0, ex: "En 1889, Raffaele Esposito a composé une pizza aux couleurs du drapeau italien — tomate, mozzarella, basilic — en l'honneur de la reine Margherita." },
      { cat: 'MAYO', q: "Qui a joué au golf sur la Lune ?", opts: ["Alan Shepard, en 1971", "Louis XIV au château", "Tiger Woods en 1990", "Personne, c'est interdit"], a: 0, ex: "Alan Shepard (Apollo 14, 1971) a frappé deux balles de golf sur la Lune. Il a juré qu'elles avaient volé « sur des kilomètres » : quelques dizaines de mètres, en fait." },
      { cat: 'KETCHUP', q: "Pourquoi le marathon fait-il exactement 42,195 km ?", opts: ["Pour finir devant la loge royale aux JO de Londres de 1908", "C'est la distance Rome-Athènes", "Un coureur est mort à 42,194 km", "Pour un pari entre frères"], a: 0, ex: "Aux JO de Londres en 1908, le parcours a été étiré pour finir devant la loge royale. Les 42,195 km sont restés la norme officielle." },
      { cat: 'MOUTARDE', q: "Le Monopoly a été inventé à l'origine pour quoi ?", opts: ["Dénoncer les excès du capitalisme", "Enrichir son éditeur", "Amuser des enfants malades", "Enseigner la géographie"], a: 0, ex: "Elizabeth Magie a créé la « Landlord's Game » (1904) pour dénoncer les monopoles fonciers. Son jeu a été récupéré et rebaptisé Monopoly." },
      { cat: 'MAYO', q: "Combien d'os possède un bébé à la naissance, environ ?", opts: ["300, bien plus qu'un adulte", "206, comme tout le monde", "150 en moyenne", "Aucun : c'est du cartilage"], a: 0, ex: "Un bébé naît avec environ 300 os ; beaucoup fusionnent en grandissant, et l'adulte n'en garde que 206." },
      { cat: 'KETCHUP', q: "Quel est l'os le plus souvent cassé du corps humain ?", opts: ["La clavicule", "Le tibia", "L'auriculaire", "Le genou, techniquement"], a: 0, ex: "La clavicule, fine et en première ligne des chocs et des chutes, est l'os le plus fréquemment fracturé du corps humain." },
      { cat: 'MOUTARDE', q: "Quel est le muscle le plus puissant rapporté à sa taille ?", opts: ["Le masseter, la mâchoire", "Le biceps", "Le grand fessier", "La langue"], a: 0, ex: "Le masseter, le muscle de la mâchoire, développe la plus grande force rapporté à sa taille — jusqu'à 90 kg de pression sur les molaires." },
      { cat: 'MAYO', q: "Quel est le plus grand organe du corps humain ?", opts: ["La peau", "Le foie", "Le cerveau", "Les intestins, sans conteste"], a: 0, ex: "La peau est le plus grand organe : environ 2 m² et 4 kg chez l'adulte, en renouvellement permanent." },
      { cat: 'KETCHUP', q: "Combien de litres de sang les reins filtrent-ils chaque jour ?", opts: ["Environ 180 litres", "2 litres", "18 litres", "Ils filtrent, voilà tout"], a: 0, ex: "Les reins filtrent environ 180 litres de sang par jour et recyclent presque tout : seuls 1 à 2 litres deviennent de l'urine." },
      { cat: 'MOUTARDE', q: "Que fait l'estomac à sa propre paroi ?", opts: ["Il la refait chaque semaine pour ne pas se digérer", "Il la polit tous les jours", "Rien de spécial", "Il la garde à vie"], a: 0, ex: "La paroi de l'estomac se refait en permanence : sans ce renouvellement, l'acide digestif la digérerait elle-même." },
      { cat: 'MAYO', q: "Combien de fois le cœur humain bat-il environ chaque jour ?", opts: ["100 000 fois", "1 000 fois", "10 millions de fois", "Il fait des pauses"], a: 0, ex: "À 60-100 pulsations par minute, le cœur totalise environ 100 000 battements et pompe 7 500 litres de sang chaque jour." },
      { cat: 'KETCHUP', q: "Quelle part de l'énergie du corps consomme le cerveau ?", opts: ["Environ 20 %, pour 2 % de sa masse", "Tout, c'est le patron", "2 %, il est économe", "La moitié, il triche"], a: 0, ex: "Le cerveau pèse 2 % de la masse du corps mais consomme environ 20 % de son énergie — même pendant le sommeil." },
      { cat: 'MOUTARDE', q: "Quel animal a des empreintes presque identiques à celles de l'homme ?", opts: ["Le koala", "Le lion", "La pieuvre", "Le poisson rouge"], a: 0, ex: "Les empreintes des pattes de koala sont étonnamment proches de celles des humains : mêmes doigts, mêmes plis — de quoi embroubler une enquête." },
      { cat: 'MAYO', q: "Quel animal ne va aux toilettes qu'une fois par semaine, par flemme ?", opts: ["Le paresseux", "Le guépard", "Le lapin", "Le chat de gouttière"], a: 0, ex: "Le paresseux descend de son arbre une fois par semaine environ, pour ses besoins — le moment où il est le plus vulnérable." },
      { cat: 'KETCHUP', q: "Quel oiseau régule sa température grâce à son bec géant ?", opts: ["Le toucan", "Le pélican", "Le flamant", "L'autruche"], a: 0, ex: "Le bec géant du toucan sert de radiateur : il évacue la chaleur et peut représenter jusqu'à la moitié des échanges thermiques de l'oiseau." },
      { cat: 'MOUTARDE', q: "De quel angle un hibou peut-il tourner la tête ?", opts: ["Jusqu'à 270 degrés", "360 degrés pile", "90 degrés, comme nous", "Il ne tourne pas la tête"], a: 0, ex: "Le hibou a 14 vertèbres cervicales (7 chez l'homme) et des artères de secours : il peut tourner la tête à 270° sans strangulation ni coupure de circulation." },
      { cat: 'MAYO', q: "Avec quoi un papillon goûte-t-il sa nourriture ?", opts: ["Ses pattes", "Sa trompe", "Ses antennes", "Son regard perçant"], a: 0, ex: "Les papillons ont leurs récepteurs gustatifs sur les pattes : ils goûtent la feuille dès qu'ils se posent dessus." },
      { cat: 'KETCHUP', q: "Qui porte les bébés chez les hippocampes ?", opts: ["Le mâle", "La femelle", "Les grands-parents", "Personne : les œufs vivent libres"], a: 0, ex: "Chez l'hippocampe, c'est le mâle qui porte : la femelle dépose ses œufs dans sa poche ventrale, où il les incube avant la « naissance »." },
      { cat: 'MOUTARDE', q: "Comment les abeilles indiquent-elles où butiner ?", opts: ["En dansant", "En chantant", "Par téléphone interposé", "Avec des traces de pollen"], a: 0, ex: "L'abeille exécute la danse en huit : l'angle indique la direction par rapport au soleil, la durée du fréttement la distance." },
      { cat: 'MAYO', q: "Quel est le plus grand poisson du monde ?", opts: ["Le requin-baleine", "La baleine bleue", "Le thon géant", "Le cachalot"], a: 0, ex: "Le requin-baleine, jusqu'à 18 m, est le plus grand poisson du monde. La baleine bleue est plus grande — mais c'est un mammifère, pas un poisson." },
      { cat: 'KETCHUP', q: "Quel animal peut théoriquement recommencer sa vie à zéro, sans fin ?", opts: ["La méduse Turritopsis", "Le homard", "La tortue", "Le phénix, mais il est épuisé"], a: 0, ex: "Stressée ou blessée, la méduse Turritopsis dohrnii revient à son stade juvenile et recommence son cycle : on l'appelle la « méduse immortelle »." },
      { cat: 'MOUTARDE', q: "Combien de temps un cachalot peut-il tenir sans respirer ?", opts: ["Environ 90 minutes", "90 secondes", "9 minutes", "Il respire par la peau"], a: 0, ex: "Un cachalot peut chasser en apnée jusqu'à 90 minutes, à plus de 2 000 m de profondeur, le cœur ralenti au minimum." },
      { cat: 'MAYO', q: "Quel poisson change de sexe au cours de sa vie ?", opts: ["Le poisson-clown", "Le saumon", "Le thon", "La morue"], a: 0, ex: "Chez les poissons-clowns, le dominant du groupe est femelle. Si elle disparaît, le plus grand mâle change de sexe pour la remplacer." },
      { cat: 'KETCHUP', q: "Quelle armée n'est pas venue à bout d'émeus en 1932 ?", opts: ["L'armée australienne", "L'armée française", "La Légion étrangère", "Les boy-scouts de Perth"], a: 0, ex: "Réponse liée à la guerre des émeus : mitrailleuses, embuscades, dizaines de milliers de cartouches — les émeus ont juste contourné l'armée." },
      { cat: 'MOUTARDE', q: "Quelle est l'origine du croissant ?", opts: ["L'Autriche, avant d'être adopté par la France", "La France, évidemment", "La Turquie, avec le café", "Une erreur de boulanger"], a: 0, ex: "Le croissant descend du kipferl viennois. Il aurait été importé à Paris vers 1838-1839 par le boulanger autrichien August Zang." },
      { cat: 'MAYO', q: "Que doit la guillotine au docteur Guillotin ?", opts: ["Son nom : il n'a jamais rien inventé", "Ses plans, dessinés à la main", "Sa première démonstration", "Un brevet déposé à la hâte"], a: 0, ex: "Guillotin a seulement proposé une machine « humaine » pour égaliser la peine de mort. La conception est due à l'ingénieur Schmidt, guidé par le docteur Louis." },
      { cat: 'KETCHUP', q: "Que subit la Tour Eiffel tous les 7 ans environ ?", opts: ["Une nouvelle couche de peinture : 60 tonnes", "Un changement de coiffure", "Un démontage complet", "Un jour de congé"], a: 0, ex: "Tous les 7 ans, la Tour Eiffel est repeinte à la main : 60 tonnes de peinture pour la protéger de la rouille." },
      { cat: 'MOUTARDE', q: "Quel pays a supprimé son armée depuis 1948 ?", opts: ["Le Costa Rica", "La Suisse", "La Belgique", "Le Liechtenstein"], a: 0, ex: "En 1948, le Costa Rica a supprimé son armée et investi le budget dans l'éducation et la santé — toujours sans force militaire aujourd'hui." },
      { cat: 'MAYO', q: "Où siège le plus ancien parlement encore en activité ?", opts: ["En Islande, l'Althing, depuis 930", "À Londres, depuis 1066", "À Paris, depuis 1789", "À Bruxelles, entre deux réunions"], a: 0, ex: "L'Althing islandais, fondé en 930, est considéré comme le plus ancien parlement encore en activité au monde." },
      { cat: 'KETCHUP', q: "Combien de temps le dodo a-t-il survécu à l'arrivée de l'homme ?", opts: ["Moins de 100 ans", "500 ans, en secret", "Il est toujours là, caché", "10 000 ans"], a: 0, ex: "Le dodo, incapable de voler, a disparu environ 65 ans après l'arrivée des hommes sur l'île Maurice : record tristement rapide." },
      { cat: 'MOUTARDE', q: "Quel pigeon a été décoré pour avoir sauvé 194 soldats en 1918 ?", opts: ["Cher Ami", "Bibi", "Pigeon Ier", "Le facteur Malone"], a: 0, ex: "Le pigeon Cher Ami, blessé d'une balle en octobre 1918, a livré son message malgré tout et sauvé près de 200 hommes encerclés. Il a reçu une médaille." },
      { cat: 'MAYO', q: "Quelle partie d'un chien est unique comme une empreinte digitale ?", opts: ["Le nez", "La queue", "L'aboiement", "Le pelage"], a: 0, ex: "Les creux du truffe du chien — pardon, de son nez — forment un motif unique pour chaque animal, comme nos empreintes digitales." },
      { cat: 'KETCHUP', q: "Quel animal se reconnaît dans un miroir ?", opts: ["Le pigeon", "La mouche", "Le ver de terre", "Le lézard, mais il est vainqueur"], a: 0, ex: "Le pigeon est l'un des rares oiseaux à réussir le test du miroir (après entraînement) : très peu d'espèces se reconnaissent." },
      { cat: 'MOUTARDE', q: "Qui rigole quand on le chatouille ?", opts: ["Le rat", "Le poisson rouge", "La pieuvre", "Le hérisson"], a: 0, ex: "Chatouillé, le rat pousse des gloussements ultrasoniques inaudibles pour nous — l'équivalent d'un fou rire, prouvé en laboratoire." },
      { cat: 'MAYO', q: "Quel animal terrestre est incapable de sauter ?", opts: ["L'éléphant", "Le rhinocéros", "L'hippopotame", "Le bureaucrate du zoo"], a: 0, ex: "Trop lourd et articulé pour se propulser, l'éléphant ne saute jamais : il peut garder au mieux ses quatre pattes au sol une fraction de seconde." },
      { cat: 'KETCHUP', q: "Quel pays interdit la vente de chewing-gum ?", opts: ["Singapour", "La France", "L'Italie", "Le Japon"], a: 0, ex: "Depuis 1992, Singapour interdit la vente de chewing-gum (exception pour les gommes thérapeutiques) pour protéger la propreté publique." },
      { cat: 'MOUTARDE', q: "Quel animal de compagnie la loi suisse interdit-elle de détenir seul ?", opts: ["Le cochon d'Inde", "Le chat", "Le canari", "Le hamster"], a: 0, ex: "La loi suisse considère le cochon d'Inde comme un animal social : en détenir un seul constitue de la négligence." },
      { cat: 'MAYO', q: "Pourquoi a-t-on fait exploser une baleine échouée en Oregon en 1970 ?", opts: ["Pour la désintégrer à la dynamite (mauvaise idée)", "Pour un tournage", "Pour la science", "Pour la fête du village"], a: 0, ex: "En 1970, la voirie de l'Oregon a fait exploser une baleine échouée à la dynamite. Des lambeaux ont plu sur les spectateurs et les voitures : scandale." },
      { cat: 'KETCHUP', q: "Quel est le comble du Liechtenstein lors de sa dernière bataille en 1866 ?", opts: ["80 soldats partis, 81 sont rentrés", "Ils ont gagné sans se battre", "Ils ont oublié la guerre", "Ils ont déclaré forfait"], a: 0, ex: "En 1866, le Liechtenstein est parti mobilisé avec 80 soldats et serait rentré avec 81 : un ami italien recueilli en route. Aucun tir, aucune perte." },
      { cat: 'MOUTARDE', q: "Quel pays possède le plus long littoral du monde ?", opts: ["Le Canada", "La Russie", "L'Australie", "La France"], a: 0, ex: "Avec ses îles, baies et fjords innombrables, le Canada totalise plus de 200 000 km de côtes : le record mondial, loin devant la Russie." },
      { cat: 'MAYO', q: "Quel fruit est la star des blagues sur la radioactivité naturelle ?", opts: ["La banane", "La pomme", "La fraise", "Aucun, rassurez-vous"], a: 0, ex: "Les bananes contiennent du potassium-40, naturellement radioactif — d'où la « dose équivalente banane », unité humoristique totalement inoffensive." },
      { cat: 'KETCHUP', q: "De quoi sont remplis les lacs de Titan, la lune de Saturne ?", opts: ["De méthane et d'éthane liquides", "D'eau gazeuse", "De cola", "De sirop d'érable"], a: 0, ex: "Il fait -180 °C à la surface de Titan : le méthane et l'éthane y sont liquides et forment des lacs, des rivières… mais pas d'eau." },
      { cat: 'MOUTARDE', q: "Que peut-il pleuvoir sur Saturne, selon les simulations ?", opts: ["Des diamants", "Des hamburgers", "Des éponges", "De la pluie bien ordinaire"], a: 0, ex: "Des simulations suggèrent que le carbone, dans les hautes couches de Saturne, se cristallise et tombe en pluie de diamants." },
      { cat: 'MAYO', q: "Pourquoi n'entend-on aucun son dans l'espace ?", opts: ["Le son a besoin d'air pour se propager", "C'est trop loin", "Les casques sont hors de prix", "La NASA a coupé le son"], a: 0, ex: "Le son est une vibration de matière. Dans le vide spatial, rien ne vibre : même une explosion y est parfaitement silencieuse." },
      { cat: 'KETCHUP', q: "À quelle vitesse file la station spatiale ISS ?", opts: ["Environ 28 000 km/h", "28 km/h tranquille", "280 km/h", "La vitesse d'un ascenseur"], a: 0, ex: "L'ISS file à environ 28 000 kilomètres-heure et boucle 16 tours de la Terre par jour : son équipage voit 16 levers de soleil quotidiens." },
      { cat: 'MOUTARDE', q: "De qui les poules descendent-elles directement ?", opts: ["Des dinosaures", "Des pigeons", "Des reptiles marins", "Du phénix"], a: 0, ex: "Les poules descendent en ligne directe des dinosaures théropodes : les oiseaux sont techniquement les derniers dinosaures vivants." },
      { cat: 'MAYO', q: "Combien mesure Olympus Mons, le plus grand volcan du système solaire ?", opts: ["Presque 3 fois l'Everest", "La moitié de l'Everest", "La taille du Mont Blanc", "Personne ne l'a mesuré"], a: 0, ex: "Olympus Mons, sur Mars, culmine à environ 22 km — presque 3 fois l'Everest — et est si large que, debout dessus, on ne verrait pas son sommet." },
      { cat: 'KETCHUP', q: "Quel pays a inventé le papier toilette, dès le VIe siècle ?", opts: ["La Chine", "La France", "Les États-Unis", "Personne ne l'avoue"], a: 0, ex: "Un texte chinois de 589 évoque déjà le papier toilette des aristocrates. L'Occident n'a généralisé ce confort qu'à la fin du XIXe siècle." },
      { cat: 'MOUTARDE', q: "Quelle star a refusé la présidence d'Israël en 1952 ?", opts: ["Albert Einstein", "Charlie Chaplin", "Marlon Brando", "Édith Piaf"], a: 0, ex: "En 1952, après la mort du président Weizmann, Israël a proposé la présidence à Einstein, qui a décliné, se jugeant inapte « à traiter avec les hommes »." },
      { cat: 'MAYO', q: "Qu'est-ce qui a envahi les rues de Boston en 1919 à 35 km/h ?", opts: ["Une vague de mélasse de 2 mètres", "Un naufrage de sirop", "La grande grève des crêpes", "Un concours de choucroute raté"], a: 0, ex: "Le 15 janvier 1919, une cuve de 8 millions de litres de mélasse a éclaté : une vague de 2 m à 35 kilomètres-heure a noyé le quartier de Boston (21 morts)." },
      { cat: 'KETCHUP', q: "Quel animal dort debout, la plupart du temps ?", opts: ["Le cheval", "Le lion", "Le panda", "Le flamant, mais il se l'est bien gardé"], a: 0, ex: "Grâce à un système de blocage des articulations, le cheval dort debout — mais il doit s'allonger pour le sommeil paradoxal." },
      { cat: 'MOUTARDE', q: "Combien de temps une tortue géante peut-elle vivre ?", opts: ["Plus de 150 ans", "20 ans", "40 ans", "Le temps d'un week-end"], a: 0, ex: "Les tortues géantes dépassent souvent 150 ans : Jonathan, aux Seychelles, est né vers 1832 et vit toujours — l'animal terrestre le plus âgé connu." },
      { cat: 'MAYO', q: "Quelle mer n'a aucune côte ?", opts: ["La mer des Sargasses", "La mer Méditerranée", "La mer Noire", "La mer du Nord"], a: 0, ex: "La mer des Sargasses est délimitée par des courants, pas par des côtes : c'est la seule « mer sans rivage », au milieu de l'Atlantique nord." },
      { cat: 'KETCHUP', q: "Que vaut 111 111 111 × 111 111 111 ?", opts: ["12 345 678 987 654 321", "111 111 111", "Un bug de calculatrice", "On ne sait pas, c'est trop long"], a: 0, ex: "111 111 111 × 111 111 111 = 12 345 678 987 654 321 : une pyramide de chiffres parfaite, vérifiable à la calculatrice." },
      { cat: 'MOUTARDE', q: "Que faisait le petit Gauss, âgé de 9 ans, à l'école ?", opts: ["Il additionna 1 à 100 en quelques secondes", "Il inventa les tables de multiplication", "Il corrigeait le maître", "Il comptait les moutons par ennui"], a: 0, ex: "Le maître voulant occuper la classe avec la somme 1+2+…+100, Gauss a apparié les extrêmes (1+100, 2+99… = 101) : 50 × 101 = 5 050." },
      { cat: 'MAYO', q: "D'où vient le mot « zéro » ?", opts: ["De l'arabe « sifr », qui a aussi donné « chiffre »", "Du grec « zéros »", "Du latin « nihil »", "De la tête à Toto"], a: 0, ex: "Le mot vient de l'arabe « sifr » (le vide), devenu « zephirum » puis « zero » en italien. « Sifr » a aussi donné notre mot « chiffre »." },
      { cat: 'KETCHUP', q: "Que pensent les mathématiciens de 0,999… (des 9 à l'infini) ?", opts: ["C'est exactement égal à 1", "C'est un peu moins que 1", "Ils sont en guerre ouverte", "C'est une erreur de frappe"], a: 0, ex: "0,999… avec des 9 à l'infini est rigoureusement égal à 1 : un tiers s'écrit 0,333… et trois tiers font exactement 1." },
      { cat: 'MOUTARDE', q: "Quelle forme les abeilles ont-elles choisie pour leurs alvéoles ?", opts: ["L'hexagone, la plus économique", "Le carré, plus sérieux", "Le cercle, qui fuit", "Le triangle, pour rigoler"], a: 0, ex: "L'hexagone offre le meilleur rapport périmètre-surface : avec la même cire, les abeilles stockent le maximum de miel. Démontré seulement en 1999." }
   ];
   /* SEL OU POIVRE : duels absurdes façon émission — X ou Y ? avec option « Les deux ». */
   const SEL_PEPPER = [
      { q: "Un homard ou Cristiano Ronaldo ? \n Porte fièrement une queue", opts: ["Un homard", "Cristiano Ronaldo", "Les deux"], a: 0, ex: "La queue de l'homard est un abdomen musclé qu'il contracte pour fuir à reculons. Ronaldo, lui, court en avant." },
      { q: "Un tapis ou un aigle ? \n Vole à plus de 150 km/h", opts: ["Le tapis", "L'aigle", "Les deux"], a: 1, ex: "En piqué, un aigle dépasse 240 km/h ; le tapis volant est limité à la vitesse de l'imagination." },
      { q: "Un pingouin ou un manchot ? \n Vit au pôle Sud", opts: ["Le pingouin", "Le manchot", "Les deux"], a: 1, ex: "Le manchot vit au pôle Sud, en Antarctique. Le pingouin, lui, vit dans l'Arctique : ce sont deux oiseaux différents." },
      { q: "Un croissant ou un pain au chocolat ? \n Est né en Autriche", opts: ["Le croissant", "Le pain au chocolat", "Les deux"], a: 0, ex: "Le croissant descend du kipferl viennois, importé à Paris vers 1838 par le boulanger autrichien August Zang." },
      { q: "Un pigeon ou un facteur ? \n A sauvé 194 soldats en 1918", opts: ["Le pigeon", "Le facteur", "Les deux"], a: 0, ex: "Le pigeon Cher Ami, blessé d'une balle, a livré son message en octobre 1918 : près de 200 soldats sauvés, une médaille à la clé." },
      { q: "La Tour Eiffel ou l'Everest ? \n Est repeinte tous les 7 ans", opts: ["La Tour Eiffel", "L'Everest", "Les deux"], a: 0, ex: "La Tour Eiffel est repeinte à la main tous les 7 ans : 60 tonnes de peinture contre la rouille. L'Everest, lui, se contente de neige." },
      { q: "Un requin ou un arbre ? \n Était déjà là avant les dinosaures", opts: ["Le requin", "L'arbre", "Les deux"], a: 2, ex: "Les requins sont apparus il y a environ 450 millions d'années, les arbres vers 385 : les deux précédaient les dinosaures." },
      { q: "Un koala ou un chimpanzé ? \n A des empreintes ressemblant aux nôtres", opts: ["Le koala", "Le chimpanzé", "Les deux"], a: 0, ex: "Les empreintes des pattes de koala sont quasi identiques aux nôtres, plis compris — de quoi embroubler une enquête." },
      { q: "Un paresseux ou un divan ? \n Ne bouge presque jamais", opts: ["Le paresseux", "Le divan", "Les deux"], a: 2, ex: "Les deux bougent très peu : le paresseux descend de son arbre une fois par semaine, le divan ne quitte jamais le salon." },
      { q: "Une girafe ou un humain ? \n Possède exactement 7 vertèbres dans le cou", opts: ["La girafe", "L'humain", "Les deux"], a: 2, ex: "Girafe et humain ont exactement 7 vertèbres cervicales : celles de la girafe sont juste bien plus longues." },
      { q: "Le Titanic ou un canard en plastique ? \n Flotte encore aujourd'hui", opts: ["Le Titanic", "Le canard en plastique", "Les deux"], a: 1, ex: "Le canard flotte encore ; le Titanic repose par 3 800 m de fond depuis 1912." },
      { q: "Un chameau ou un dromadaire ? \n Possède deux bosses", opts: ["Le chameau", "Le dromadaire", "Les deux"], a: 0, ex: "Le chameau porte deux bosses, le dromadaire une seule." },
      { q: "Une pieuvre ou un prof de yoga ? \n Possède trois cœurs", opts: ["La pieuvre", "Le prof de yoga", "Les deux"], a: 0, ex: "La pieuvre possède trois cœurs : deux pompent vers les branchies, le troisième vers le reste du corps." },
      { q: "La banquise ou une glace à l'italienne ? \n Est en train de fondre", opts: ["La banquise", "La glace", "Les deux"], a: 2, ex: "Les deux fondent — la banquise à cause du réchauffement, la glace à l'italienne bien plus vite." },
      { q: "Beethoven ou un grillon ? \n Compose en frottant ses ailes", opts: ["Beethoven", "Le grillon", "Les deux"], a: 1, ex: "Le grillon chante en frottant ses ailes : c'est sa façon de composer pour séduire. Beethoven, lui, utilisait un piano." },
      { q: "Napoléon ou un lapin ? \n S'est fait charger par des lapins en 1807", opts: ["Napoléon", "Le lapin", "Les deux"], a: 0, ex: "Vrai : en 1807, une chasse impériale a tourné au chaos quand des centaines de lapins affamés ont chargé Napoléon." },
      { q: "Une vache ou une pie ? \n Reconnaît les visages humains", opts: ["La vache", "La pie", "Les deux"], a: 2, ex: "Les deux : les vaches reconnaissent les visages humains, et les pies aussi — championnes de reconnaissance individuelle." },
      { q: "Un émeu ou un soldat australien ? \n A gagné une guerre en 1932", opts: ["L'émeu", "Le soldat", "Les deux"], a: 0, ex: "Les émeus ont gagné : l'armée australienne, mitrailleuses en main, a renoncé face à 20 000 oiseaux trop rapides." },
      { q: "La tour de Pise ou un homme ivre ? \n Penche depuis la naissance", opts: ["La tour de Pise", "L'homme ivre", "Les deux"], a: 0, ex: "La tour penche depuis les premiers étages, dès 1173 : le sol marécageux a cédé dès le début des travaux." },
      { q: "Un hibou ou une chouette ? \n Peut tourner la tête à 270°", opts: ["Le hibou", "La chouette", "Les deux"], a: 2, ex: "Hiboux et chouettes sont cousins Strigiformes : 14 vertèbres cervicales et des artères de secours permettent 270°." },
      { q: "Un papillon ou un nez ? \n Sert à goûter", opts: ["Le papillon (avec ses pattes)", "Le nez", "Les deux"], a: 2, ex: "Les deux goûtent : le papillon avec ses pattes, nous avec notre nez et notre langue." },
      { q: "Un hippocampe ou une poule ? \n Chez lui, le mâle couve les bébés", opts: ["L'hippocampe", "La poule", "Les deux"], a: 0, ex: "Chez l'hippocampe, la femelle dépose ses œufs dans la poche ventrale du mâle, qui les incube jusqu'à la naissance." },
      { q: "Une baleine bleue ou une Twingo ? \n Pèse environ 130 tonnes", opts: ["La baleine", "La Twingo", "Les deux"], a: 0, ex: "La baleine bleue pèse environ 130 tonnes ; il faudrait près de 150 Twingos pour équilibrer la balance." },
      { q: "Un toucan ou une clim' ? \n Sert à réguler la température", opts: ["Le toucan", "La clim'", "Les deux"], a: 2, ex: "Les deux régulent la température : le bec géant du toucan sert de radiateur naturel." },
      { q: "Une pieuvre ou Rocky ? \n S'échappe par un trou minuscule", opts: ["La pieuvre", "Rocky", "Les deux"], a: 0, ex: "Une pieuvre de 20 cm passe par un trou de 2 cm : seul son bec rigide fixe la limite." },
      { q: "Un cachalot ou un apnéiste du dimanche ? \n Tient 90 minutes sans respirer", opts: ["Le cachalot", "L'apnéiste", "Les deux"], a: 0, ex: "Le cachalot chasse en apnée jusqu'à 90 minutes, à plus de 2 000 m de profondeur." },
      { q: "Un poisson-clown ou un politicien ? \n Change de sexe en cours de vie", opts: ["Le poisson-clown", "Le politicien", "Les deux"], a: 0, ex: "Chez les poissons-clowns, la dominante est femelle ; si elle disparaît, le plus grand mâle change de sexe pour la remplacer." },
      { q: "Le Costa Rica ou la Suisse ? \n N'a plus d'armée", opts: ["Le Costa Rica", "La Suisse", "Les deux"], a: 0, ex: "Le Costa Rica a supprimé son armée en 1948 ; la Suisse, elle, garde la sienne et son service militaire." },
      { q: "L'Islande ou le Portugal ? \n Abrite le plus vieux parlement du monde", opts: ["L'Islande", "Le Portugal", "Les deux"], a: 0, ex: "L'Althing islandais, fondé en 930, est le plus ancien parlement encore en activité au monde." },
      { q: "Le Liechtenstein ou la France ? \n Est rentré de bataille avec un soldat de plus", opts: ["Le Liechtenstein", "La France", "Les deux"], a: 0, ex: "En 1866, le Liechtenstein est rentré de sa dernière bataille avec 81 hommes pour 80 partis : un ami italien les avait suivis." },
      { q: "Le Canada ou la Russie ? \n Possède le plus long littoral du monde", opts: ["Le Canada", "La Russie", "Les deux"], a: 0, ex: "Le Canada possède le plus long littoral du monde : plus de 200 000 km d'îles, baies et fjords." },
      { q: "La banane ou la pomme ? \n Est LA star des blagues sur la radioactivité naturelle", opts: ["La banane", "La pomme", "Les deux"], a: 0, ex: "La banane contient du potassium-40, faiblement radioactif : elle a même inspiré une unité informelle, la dose équivalente banane." },
      { q: "Titan ou la Bretagne ? \n Possède des lacs de méthane", opts: ["Titan", "La Bretagne", "Les deux"], a: 0, ex: "Titan, la lune de Saturne, possède des lacs et des rivières de méthane liquide : unique dans le système solaire." },
      { q: "Saturne ou un joaillier ? \n Verrait pleuvoir des diamants (selon les simulations)", opts: ["Saturne", "Le joaillier", "Les deux"], a: 0, ex: "Selon les simulations, il pleuvrait des diamants dans l'atmosphère de Saturne : le carbone s'y cristallise en tombant." },
      { q: "La Lune ou un locataire pressé ? \n S'éloigne d'environ 3,8 cm par an", opts: ["La Lune", "Le locataire", "Les deux"], a: 0, ex: "La Lune s'éloigne d'environ 3,8 cm par an : les marées lui transfèrent un peu de la rotation terrestre." },
      { q: "Vénus ou une journée de travail ? \n Y a des journées plus longues que des années", opts: ["Vénus", "La journée de travail", "Les deux"], a: 0, ex: "Vénus tourne sur elle-même en 243 jours terrestres mais boucle son orbite en 225 : sa journée dure plus que son année." },
      { q: "L'ISS ou une voiture de sport ? \n File à 28 000 km/h", opts: ["L'ISS", "La voiture", "Les deux"], a: 0, ex: "L'ISS file à 28 000 km/h : 16 tours de la Terre par jour, soit 16 levers de Soleil pour l'équipage." },
      { q: "Les arbres ou les étoiles de la Voie lactée ? \n Sont plus nombreux sur Terre", opts: ["Les arbres", "Les étoiles", "Les deux"], a: 0, ex: "Environ 3 000 milliards d'arbres sur Terre, contre 100 à 400 milliards d'étoiles dans la Voie lactée." },
      { q: "L'Antarctique ou le Sahara ? \n Est le plus grand désert du monde", opts: ["L'Antarctique", "Le Sahara", "Les deux"], a: 0, ex: "Un désert se définit par la pluie : l'Antarctique en reçoit moins que le Sahara, c'est le plus grand désert du monde." },
      { q: "Olympus Mons ou l'Everest ? \n Est presque 3 fois plus haut", opts: ["Olympus Mons, sur Mars", "L'Everest", "Les deux"], a: 0, ex: "Olympus Mons, sur Mars, culmine à près de 22 km, presque 3 fois l'Everest : le plus grand volcan du système solaire." },
      { q: "Un pigeon ou un perroquet ? \n Se reconnaît dans un miroir", opts: ["Le pigeon", "Le perroquet", "Les deux"], a: 2, ex: "Pigeons et perroquets réussissent le test du miroir après entraînement : très peu d'espèces en sont capables." },
      { q: "Un rat ou un enfant ? \n Rit quand on le chatouille", opts: ["Le rat", "L'enfant", "Les deux"], a: 2, ex: "Les deux : le rat pousse des gloussements ultrasoniques quand on le chatouille, l'enfant rigole en audible." },
      { q: "Un éléphant ou un kangourou ? \n Est incapable de sauter", opts: ["L'éléphant", "Le kangourou", "Les deux"], a: 0, ex: "L'éléphant ne saute jamais : trop lourd et articulé, il garde ses quatre pattes au sol." },
      { q: "Singapour ou Paris ? \n Interdit la vente de chewing-gum", opts: ["Singapour", "Paris", "Les deux"], a: 0, ex: "Singapour interdit la vente de chewing-gum depuis 1992 ; Paris se contente de déplorer les trottoirs collants." },
      { q: "La Suisse ou l'Espagne ? \n Interdit de détenir un seul cochon d'Inde", opts: ["La Suisse", "L'Espagne", "Les deux"], a: 0, ex: "La Suisse considère le cochon d'Inde comme un animal social : en détenir un seul constitue de la négligence." },
      { q: "Boston ou la Bretagne ? \n A subi une inondation de mélasse en 1919", opts: ["Boston", "La Bretagne", "Les deux"], a: 0, ex: "En 1919, une cuve de mélasse a rompu à Boston : 2 millions de litres ont déferlé dans les rues, noyant 21 personnes." },
      { q: "La méduse Turritopsis ou un chat ? \n Peut théoriquement rajeunir sans fin", opts: ["La méduse", "Le chat", "Les deux"], a: 0, ex: "Stressée ou blessée, la méduse Turritopsis revient à son stade juvénile et recommence son cycle : la méduse immortelle." },
      { q: "L'Autriche ou la France ? \n A inventé le croissant", opts: ["L'Autriche", "La France", "Les deux"], a: 0, ex: "Le croissant descend du kipferl autrichien ; la France l'a adopté et sublimé à la fraîche, au beurre." },
      { q: "Einstein ou Ben Gourion ? \n A refusé la présidence d'Israël", opts: ["Einstein", "Ben Gourion", "Les deux"], a: 0, ex: "En 1952, Israël a proposé la présidence à Einstein, qui a poliment refusé, préférant la science aux affaires d'État." },
      { q: "Le ketchup ou l'aspirine ? \n Était vendu comme médicament au XIXe siècle", opts: ["Le ketchup", "L'aspirine", "Les deux"], a: 2, ex: "Les deux : le ketchup fut vendu en pilules digestives dans les années 1830, et l'aspirine est née médicament." },
      { q: "Le comte de Sandwich ou un boulanger ? \n Doit son nom au jeu", opts: ["Le comte de Sandwich", "Le boulanger", "Les deux"], a: 0, ex: "John Montagu, 4e comte de Sandwich, joueur invétéré, refusait de quitter la table de jeu : d'où le pain autour du bœuf." },
      { q: "La pizza Margherita ou la reine d'Italie ? \n L'un doit son nom à l'autre", opts: ["La pizza", "La reine", "Les deux"], a: 2, ex: "La pizza de 1889 aux couleurs du drapeau italien a été composée en l'honneur de la reine Margherita : chacun a donné son nom à l'autre." },
      { q: "Le golf ou le foot ? \n S'est joué sur la Lune", opts: ["Le golf", "Le foot", "Les deux"], a: 0, ex: "Alan Shepard a frappé deux balles sur la Lune en 1971 avec Apollo 14 : le golf, seul sport lunaire." },
      { q: "Le marathon ou le 100 m ? \n Doit sa distance aux JO de Londres de 1908", opts: ["Le marathon", "Le 100 m", "Les deux"], a: 0, ex: "Aux JO de Londres 1908, le parcours fut étiré pour finir devant la loge royale : les 42,195 km sont restés la norme." },
      { q: "Le Monopoly ou le Cluedo ? \n A été inventé pour critiquer le capitalisme", opts: ["Le Monopoly", "Le Cluedo", "Les deux"], a: 0, ex: "Elizabeth Magie a créé la Landlord's Game en 1904 pour dénoncer les monopoles fonciers ; son jeu fut récupéré et rebaptisé Monopoly." },
      { q: "Un bébé ou un adulte ? \n Possède environ 300 os", opts: ["Le bébé", "L'adulte", "Les deux"], a: 0, ex: "Le bébé naît avec environ 300 os ; beaucoup fusionnent en grandissant, l'adulte n'en garde que 206." },
      { q: "La clavicule ou le tibia ? \n Est l'os le plus souvent cassé", opts: ["La clavicule", "Le tibia", "Les deux"], a: 0, ex: "La clavicule, fine et en première ligne des chocs et des chutes, est l'os le plus souvent fracturé." },
      { q: "Le masseter ou le biceps ? \n Est le muscle le plus fort rapporté à sa taille", opts: ["Le masseter", "Le biceps", "Les deux"], a: 0, ex: "Le masseter, muscle de la mâchoire, développe la plus grande force rapporté à sa taille : jusqu'à 90 kg sur les molaires." },
      { q: "La peau ou le foie ? \n Est le plus grand organe du corps", opts: ["La peau", "Le foie", "Les deux"], a: 0, ex: "La peau est le plus grand organe du corps : environ 2 m² et 4 kg chez l'adulte, en renouvellement permanent." },
      { q: "Les reins ou la machine à café ? \n Filtrent 180 litres par jour", opts: ["Les reins", "La machine", "Les deux"], a: 0, ex: "Les reins filtrent environ 180 litres de sang par jour ; seuls 1 à 2 litres deviennent de l'urine." },
      { q: "L'estomac ou le cerveau ? \n Refait sa paroi chaque semaine", opts: ["L'estomac", "Le cerveau", "Les deux"], a: 0, ex: "La paroi de l'estomac se renouvelle en permanence : sans cela, l'acide digestif la digérerait." },
      { q: "Le cœur ou une montre ? \n Bat environ 100 000 fois par jour", opts: ["Le cœur", "La montre", "Les deux"], a: 0, ex: "À 60-100 pulsations par minute, le cœur totalise environ 100 000 battements par jour." },
      { q: "Le cerveau ou un radiateur ? \n Consomme 20 % de l'énergie du corps", opts: ["Le cerveau", "Le radiateur", "Les deux"], a: 0, ex: "Le cerveau pèse 2 % de la masse du corps mais consomme environ 20 % de son énergie, même pendant le sommeil." },
      { q: "Un rat ou un pigeon ? \n A été décoré pour acte de bravoure", opts: ["Le rat", "Le pigeon", "Les deux"], a: 1, ex: "Le pigeon Cher Ami a reçu la Croix de guerre pour son message de 1918 ; aucun rat n'a jamais eu de médaille." },
      { q: "Le nez d'un chien ou une empreinte digitale ? \n Est unique à chaque individu", opts: ["Le nez du chien", "L'empreinte", "Les deux"], a: 2, ex: "Les deux sont uniques : les creux de la truffe forment un motif propre à chaque chien, comme nos empreintes digitales." },
      { q: "Un cheval ou un flamant ? \n Dort debout", opts: ["Le cheval", "Le flamant", "Les deux"], a: 2, ex: "Les deux dorment debout : le cheval verrouille ses jambes, le flamant se tient sur une patte, dans l'eau." },
      { q: "Une tortue géante ou un hamster ? \n Peut vivre plus de 150 ans", opts: ["La tortue", "Le hamster", "Les deux"], a: 0, ex: "Les tortues géantes de Galápagos dépassent les 150 ans ; un hamster, lui, plafonne à 2 ou 3 ans." },
      { q: "La mer des Sargasses ou la mer Morte ? \n N'a pas de côtes", opts: ["La mer des Sargasses", "La mer Morte", "Les deux"], a: 0, ex: "La mer des Sargasses est cernée par des courants, pas par des terres : la seule mer au monde sans côtes." },
      { q: "Gauss enfant ou une calculatrice ? \n A additionné 1 à 100 en quelques secondes", opts: ["Gauss", "La calculatrice", "Les deux"], a: 0, ex: "L'anecdote raconte que Gauss enfant a sommé 1 à 100 en appariant : 1+100, 2+99… soit 50 fois 101, en quelques secondes." },
      { q: "0,999… ou 1 ? \n Sont exactement le même nombre", opts: ["0,999…", "1", "Les deux"], a: 2, ex: "Paradoxe vrai : 0,999… à l'infini est exactement égal à 1. La preuve : 1 divisé par 3 donne 0,333…, fois 3." },
      { q: "L'hexagone ou le cercle ? \n Le meilleur plan pour des alvéoles de miel", opts: ["L'hexagone", "Le cercle", "Les deux"], a: 0, ex: "L'hexagone offre le meilleur rapport surface-périmètre : les abeilles l'ont compris avant les mathématiciens." },
      { q: "Un wombat ou un dé à jouer ? \n Fabrique des cubes", opts: ["Le wombat", "Le dé", "Les deux"], a: 2, ex: "Les deux produisent des cubes : le wombat des crottes cubiques grâce à son intestin, le dé des petits nombres carrés." },
      { q: "Le gecko ou l'écolier ? \n Peut larguer une partie de lui-même pour fuir", opts: ["Le gecko", "L'écolier", "Les deux"], a: 0, ex: "Le gecko largue sa queue pour distraire le prédateur — et il la repousse ensuite, comme si de rien n'était." },
      { q: "L'autruche ou l'escargot ? \n A les yeux plus gros que le cerveau", opts: ["L'autruche", "L'escargot", "Les deux"], a: 0, ex: "L'œil de l'autruche est plus gros que son propre cerveau : priorité à la détection des prédateurs de très loin." },
      { q: "Le poisson rouge ou la rumeur ? \n Ont une mémoire de 3 secondes", opts: ["Le poisson rouge", "La rumeur", "Les deux"], a: 1, ex: "C'est la rumeur : le poisson rouge mémorise en réalité pendant des mois, pas 3 secondes. La légende circule depuis un siècle." },
      { q: "Le poisson-globe ou un footballeur ? \n Se gonfle quand on le provoque", opts: ["Le poisson-globe", "Le footballeur", "Les deux"], a: 2, ex: "Les deux se gonflent sous la provocation : le poisson-globe d'eau, le footballeur d'ego." },
      { q: "Le requin ou une mère attentive ? \n Sent le sang à des kilomètres", opts: ["Le requin", "La mère", "Les deux"], a: 2, ex: "Le requin détecte une goutte de sang à des kilomètres ; une mère attentive aussi, d'où le clin d'œil du duel." },
      { q: "Le caméléon ou un politicien ? \n Change de couleur selon l'humeur", opts: ["Le caméléon", "Le politicien", "Les deux"], a: 0, ex: "Le caméléon change de couleur selon son humeur et sa température ; le politicien, selon les sondages." },
      { q: "Une pieuvre ou un enfant de 3 ans ? \n Ouvre les bocaux", opts: ["La pieuvre", "L'enfant", "Les deux"], a: 2, ex: "La pieuvre dévisse les couvercles des bocaux ; un enfant de 3 ans, lui, a surtout un talent pour les ouvrir. Les deux manipulent." },
      { q: "Le grand corbeau ou un ébéniste ? \n Fabrique et utilise des outils", opts: ["Le corbeau", "L'ébéniste", "Les deux"], a: 2, ex: "Les deux : le grand corbeau fabrique des crochets et utilise des outils, comme un ébéniste bricole son atelier." },
      { q: "L'oreille ou le fromage ? \n Continue de grandir toute la vie", opts: ["L'oreille", "Le fromage", "Les deux"], a: 0, ex: "Le pavillon de l'oreille s'allonge toute la vie : le cartilage et la peau se relâchent avec l'âge. Le fromage, lui, s'affine." },
      { q: "Un Saint-Bernard ou un yorkshire ? \n Sauvait des voyageurs perdus dans la neige", opts: ["Le Saint-Bernard", "Le yorkshire", "Les deux"], a: 0, ex: "Les Saint-Bernard du col du Grand-Saint-Bernard ont sauvé des voyageurs perdus dans la neige — tonneau au cou en option." },
      { q: "Le Groenland ou l'Afrique ? \n Est une île", opts: ["Le Groenland", "L'Afrique", "Les deux"], a: 0, ex: "Le Groenland est la plus grande île du monde ; l'Afrique est un continent, hors catégorie." },
      { q: "Le Vatican ou Paris ? \n Possède sa propre équipe de football nationale", opts: ["Le Vatican", "Paris", "Les deux"], a: 0, ex: "Le Vatican a sa propre sélection nationale de football, qui joue même des matchs officiels — sans être membre de la FIFA." },
      { q: "Karánsebes ou une soirée entre amis ? \n A fait des milliers de morts sans ennemi", opts: ["Karánsebes", "La soirée", "Les deux"], a: 0, ex: "En 1788 à Karánsebes, l'armée autrichienne, ivre et paniquée, s'est tirée dessus elle-même : environ 10 000 morts, zéro ennemi." },
      { q: "Neymar ou un homard ? \n Mange de la morue", opts: ["Neymar", "Un homard", "Les deux"], a: 2, ex: "Le homard chasse poissons et mollusques, morue comprise ; côté Neymar, le bacalhau à la morue est un grand classique brésilien." },
      { q: "Bernard Tapie ou un tapis ? \n Sait voler", opts: ["Bernard Tapie", "Le tapis", "Les deux"], a: 1, ex: "Jeu de mots : seul le tapis vole, comme dans les Mille et Une Nuits. Bernard Tapie, lui, n'a jamais décollé." },
      { q: "Le homard ou la méduse ? \n Ne vieillit pas vraiment", opts: ["Le homard", "La méduse", "Les deux"], a: 2, ex: "Les deux : le homard produit de la télomérase qui répare ses cellules, et la méduse Turritopsis rajeunit carrément." },
      { q: "Le requin-baleine ou le cachalot ? \n Est un poisson", opts: ["Le requin-baleine", "Le cachalot", "Les deux"], a: 0, ex: "Le requin-baleine est un poisson, le plus grand du monde ; le cachalot est un mammifère qui remonte respirer." },
      { q: "La baleine bleue ou un avion à réaction ? \n Pousse un cri à 188 décibels", opts: ["La baleine", "L'avion", "Les deux"], a: 0, ex: "Le chant de la baleine bleue atteint 188 décibels, audible à des centaines de kilomètres ; un avion à réaction reste vers 140." },
      { q: "Le CERN ou un garage ? \n A inventé le Web", opts: ["Le CERN", "Un garage", "Les deux"], a: 0, ex: "Tim Berners-Lee a inventé le Web au CERN en 1989 ; le garage a surtout servi à Apple et Amazon." },
      { q: "Le premier bug ou la première cacahuète ? \n Était un vrai insecte", opts: ["Le bug", "La cacahuète", "Les deux"], a: 0, ex: "En 1947, une mite s'est coincée dans un relais du Harvard Mark II : l'équipe l'a scotchée dans le carnet de bord. Premier bug." },
      { q: "Le premier SMS ou la première lettre ? \n Disait « Merry Christmas »", opts: ["Le SMS", "La lettre", "Les deux"], a: 0, ex: "Le 3 décembre 1992, l'ingénieur Neil Papworth a envoyé Merry Christmas d'un ordinateur vers un téléphone : le premier SMS." },
      { q: "ENIAC ou une montre connectée ? \n Pesait 30 tonnes", opts: ["ENIAC", "La montre", "Les deux"], a: 0, ex: "ENIAC pesait 30 tonnes pour moins de puissance qu'une calculatrice de poche actuelle." },
      { q: "Le Bluetooth ou un roi viking ? \n Porte le nom d'Harald à la dent bleue", opts: ["Le Bluetooth", "Le roi", "Les deux"], a: 2, ex: "Bluetooth rend hommage à Harald à la dent bleue, roi viking unificateur : le logo mêle ses initiales runiques." },
      { q: "Newton ou Steve Jobs ? \n A vu une pomme tomber", opts: ["Newton", "Steve Jobs", "Les deux"], a: 0, ex: "Newton a vu, ou imaginé, une pomme tomber vers 1666 et en a déduit la gravité ; Steve Jobs l'a surtout fait croquer." },
      { q: "Le point Nemo ou le trou du cul du monde ? \n Abrite des tombes de satellites", opts: ["Le point Nemo", "Le trou du cul du monde", "Les deux"], a: 0, ex: "Le point Nemo, à 2 700 km de toute terre, sert de cimetière : on y fait tomber les satellites en fin de vie." },
      { q: "Les astronautes ou les girafes ? \n Grandissent de quelques centimètres dans l'espace", opts: ["Les astronautes", "Les girafes", "Les deux"], a: 0 },
      { q: "Un barbecue ou une sortie spatiale ? \n Même odeur, selon certains astronautes", opts: ["Le barbecue", "La sortie spatiale", "Les deux"], a: 0 },
      { q: "Un T-rex ou un poulet ? \n Descend directement des dinosaures", opts: ["Le T-rex", "Le poulet", "Les deux"], a: 1 },
      { q: "Une chauve-souris ou un oiseau ? \n Est un mammifère capable de voler", opts: ["Une chauve-souris", "Un oiseau", "Les deux"], a: 0 }
   ];
   /* Fournée manuscrite n°3 (4 choix). */
   const BURGER_QUIZ3 = [
      { cat: 'KETCHUP', q: "Combien de temps met la lumière du Soleil pour nous atteindre ?", opts: ["Environ 8 minutes", "1 seconde", "24 heures pile", "Instantané, heureusement"], a: 0, ex: "150 millions de km séparent la Terre du Soleil : à 300 000 kilomètres-seconde, la lumière met 8 minutes et 20 secondes à nous parvenir." },
      { cat: 'MOUTARDE', q: "Quel aliment, comme le miel, se garde quasiment à vie s'il reste sec ?", opts: ["Le riz blanc", "La soupe de la veille", "Le yaourt", "Les restes de pâtes"], a: 0, ex: "Le riz blanc se conserve des décennies à l'abri de l'humidité : son germe et son huile, fragiles, ont été retirés — contrairement au riz complet." },
      { cat: 'MAYO', q: "Quel est l'animal terrestre le plus rapide ?", opts: ["Le guépard, jusqu'à 110 km/h", "Le lion", "Le cheval de course", "Le lièvre, en descente"], a: 0, ex: "Le guépard passe de 0 à 100 en 3 secondes et pointe à 110 kilomètres-heure — mais il doit s'arrêter après 30 secondes d'effort." },
      { cat: 'KETCHUP', q: "Où se cache le plus grand organisme vivant du monde ?", opts: ["En Oregon : un champignon de 9 km²", "En Amazonie : un serpent géant", "En Australie : un récif", "En France : un chêne millénaire"], a: 0, ex: "Un même champignon, l'Armillaria ostoyae, s'étend sur 9 km² en Oregon : le plus grand organisme vivant connu, âgé de 2 400 ans." },
      { cat: 'MOUTARDE', q: "Quel insecte peut tirer des centaines de fois son poids ?", opts: ["Le scarabée rhinocéros", "La fourmi, la championne", "Le hanneton", "La coccinelle, discrètement musclée"], a: 0, ex: "Le scarabée rhinocéros tire jusqu'à 400 fois son propre poids : proportionnellement, c'est le champion du monde animal." },
      { cat: 'MAYO', q: "Quelle planète flotterait sur l'eau, si on trouvait une baignoire géante ?", opts: ["Saturne, moins dense que l'eau", "Jupiter, trop fière", "La Terre, heureusement", "Mercure, minuscule"], a: 0, ex: "La densité moyenne de Saturne est inférieure à celle de l'eau : dans une baignoire assez grande, elle flotterait." },
      { cat: 'KETCHUP', q: "Qu'y a-t-il en plus grand nombre : de grains de sable sur Terre ou d'étoiles dans l'univers observable ?", opts: ["Les étoiles", "Les grains de sable", "Pile égalité", "On ne compte plus"], a: 0, ex: "Environ 10 puissance 18 grains de sable sur Terre, mais plus de 10 puissance 24 étoiles dans l'univers observable : les étoiles écrasent le compte." },
      { cat: 'MOUTARDE', q: "Quel aliment a été banni des missions spatiales à cause de ses miettes volantes ?", opts: ["Le pain (remplacé par des tortillas)", "Le chocolat", "La soupe", "Les spaghettis"], a: 0, ex: "Les miettes flottent, se glissent dans les instruments et se respirent : la NASA a remplacé le pain par des tortillas." },
      { cat: 'MAYO', q: "Quel animal a littéralement le sang bleu ?", opts: ["La pieuvre", "Le caméléon", "Le dauphin", "L'ours bleu du zoo"], a: 0, ex: "Le sang de la pieuvre transporte l'oxygène avec du cuivre (hémocyanine) au lieu du fer : bleu en contact avec l'air." },
      { cat: 'KETCHUP', q: "Pourquoi les zèbres ont-ils des rayures, selon les recherches les plus sérieuses ?", opts: ["Pour effrayer les mouches qui piquent", "Pour se camoufler entre eux", "Pour plaire aux femelles", "Pour piéger les photographes"], a: 0, ex: "Les rayures perturbent la vision des taons : les zèbres sont beaucoup moins piqués que les chevaux. La rayure est un anti-mouches naturel." },
      { cat: 'MOUTARDE', q: "Quel oiseau ne vole pas mais nage jusqu'à 40 km/h ?", opts: ["Le manchot", "L'autruche", "Le kiwi", "Le dodo, jadis"], a: 0, ex: "Le manchot papou nage jusqu'à 40 kilomètres-heure : ses ailes transformées en nageoires ont troqué le ciel contre l'eau." },
      { cat: 'MAYO', q: "Quel objet fabriqué par l'homme est le plus loin de la Terre ?", opts: ["La sonde Voyager 1", "La Station spatiale", "Les traces des pas lunaires", "Le télescope Hubble"], a: 0, ex: "Lancée en 1977, Voyager 1 file à plus de 24 milliards de km de la Terre : l'objet humain le plus lointain, dans l'espace interstellaire." },
      { cat: 'KETCHUP', q: "Combien de temps les empreintes de pas resteront-elles sur la Lune ?", opts: ["Des millions d'années : aucun vent", "Une centaine d'années", "Un an, l'érosion", "Elles s'effacent chaque nuit"], a: 0, ex: "Sans atmosphère, sans vent, sans eau : les traces d'Apollo resteront des millions d'années, seules les micro-météorites les éroderont." },
      { cat: 'MOUTARDE', q: "Quel animal survit au vide de l'espace, au moins un petit moment ?", opts: ["Le tardigrade", "Le cafard, légendaire", "Le requin", "L'aigle, royal"], a: 0, ex: "En cas de stress, le tardigrade se déshydrate en petit tonneau et survit au vide, aux radiations… puis se réhydrate et repart." },
      { cat: 'MAYO', q: "Quel est le plus grand animal qui ait jamais existé, toutes époques confondues ?", opts: ["La baleine bleue, toujours vivante", "L'Argentinosaurus", "Le mégalodon", "Le calmar géant"], a: 0, ex: "30 mètres, 150 tonnes : la baleine bleue actuelle reste plus grande que tout dinosaure connu — le record n'a jamais été battu." },
      { cat: 'KETCHUP', q: "Que fait le homard toute sa vie, contrairement à nous ?", opts: ["Il ne vieillit pas vraiment", "Il grandit sans jamais s'arrêter", "Il change de couleur chaque année", "Il oublie tout chaque matin"], a: 0, ex: "Le homard produit sans arrêt la télomérase, l'enzyme qui répare ses chromosomes : il ne vieillit pas comme nous." },
      { cat: 'MOUTARDE', q: "Quel est le plus petit pays du monde ?", opts: ["Le Vatican", "Monaco", "Nauru", "Saint-Marin, le dauphin"], a: 0, ex: "0,44 km² et 800 habitants : le Vatican, plus petit État du monde, tiendrait dans un arrondissement de Paris." },
      { cat: 'MAYO', q: "Que pèse un nuage de cumulus moyen ?", opts: ["Environ 500 tonnes", "Quelques grammes", "Rien, c'est de la vapeur", "Une tonne, grand max"], a: 0, ex: "Les gouttelettes d'un cumulus pèsent ensemble 500 tonnes — comme 100 éléphants — mais dispersées sur un kilomètre cube d'air." },
      { cat: 'KETCHUP', q: "Quelle est la température la plus basse possible selon la physique ?", opts: ["-273,15 °C : le zéro absolu", "-100 °C", "-1000 °C, vent compris", "Il n'y a pas de limite"], a: 0, ex: "-273,15 °C : en dessous, la physique l'interdit — c'est le seuil où les atomes n'ont plus aucune énergie à céder." },
      { cat: 'MOUTARDE', q: "Quel pays compte le plus d'îles au monde ?", opts: ["La Suède, environ 267 000", "Le Canada", "La Grèce", "L'Indonésie"], a: 0, ex: "La Suède dénombre environ 267 000 îles, devant la Norvège et le Canada : le record mondial du plus insulaire." },
      { cat: 'MAYO', q: "Quelle est la seule partie du corps qui ne se répare pas toute seule ?", opts: ["Les dents", "La peau", "Les os", "Le foie, champion de tout"], a: 0, ex: "L'émail dentaire est la seule partie du corps qui ne se régénère pas : une fois cassé, seul le dentiste répare." },
      { cat: 'KETCHUP', q: "En combien de temps l'ISS fait-elle le tour de la Terre ?", opts: ["Environ 90 minutes", "24 heures", "Une semaine", "10 minutes, chrono"], a: 0, ex: "À 28 000 kilomètres-heure, l'ISS boucle un tour de Terre en 90 minutes environ — 16 levers de soleil par jour." },
      { cat: 'MOUTARDE', q: "Quel a été le premier animal envoyé en orbite ?", opts: ["La chienne Laïka", "Le chat Félicette", "Le pigeon Cher Ami", "Le singe Albert"], a: 0, ex: "Laïka a été lancée le 3 novembre 1957 sur Spoutnik 2 : première créature en orbite, elle est morte en vol, le retour n'existait pas encore." },
      { cat: 'MAYO', q: "Quel pays a envoyé le premier chat dans l'espace, en 1963 ?", opts: ["La France", "Les États-Unis", "L'URSS", "Le Japon"], a: 0, ex: "Le 18 octobre 1963, la France a envoyé la chatte Félicette depuis le Sahara : premier chat dans l'espace — revenue vivante et en bonne santé." },
      { cat: 'KETCHUP', q: "Pourquoi les chats ronronnent-ils, en plus du plaisir ?", opts: ["Les vibrations les apaisent et les aident à guérir", "Pour imiter les moteurs", "Par pure politesse", "Pour tromper leur faim"], a: 0, ex: "Les vibrations du ronron (25 à 150 Hz) favorisent la cicatrisation des os et des tissus : il apaise aussi le chat stressé." },
      { cat: 'MOUTARDE', q: "Combien de fois l'odorat d'un chien est-il meilleur que le nôtre ?", opts: ["Jusqu'à 100 000 fois", "10 fois", "Autant", "Moins, mais il fait semblant"], a: 0, ex: "Jusqu'à 300 millions de récepteurs olfactifs (6 millions chez nous) : sur certaines odeurs, le nez du chien est 100 000 fois plus fin." },
      { cat: 'MAYO', q: "Quel sens se développe en premier chez un bébé ?", opts: ["Le toucher", "La vue", "L'ouïe", "Le goût des épinards"], a: 0, ex: "Le toucher est en place dès la 8e semaine de grossesse, bien avant la vue et l'ouïe : premier sens fonctionnel du bébé." },
      { cat: 'KETCHUP', q: "Que voient vraiment les taureaux quand on agite du rouge ?", opts: ["Ils ne distinguent pas le rouge : c'est le mouvement qui les excite", "Une couleur criarde", "Le drapeau de leur club", "Leur bullfighter préféré"], a: 0, ex: "Les taureaux ne distinguent pas le rouge : ils chargent le mouvement du tissu. La couleur, c'est la tradition humaine." },
      { cat: 'MOUTARDE', q: "Combien de temps un ours polaire peut-il nager d'affilée ?", opts: ["Plusieurs jours, jusqu'à une dizaine", "Deux heures, grand maximum", "Dix minutes", "Il prend le bateau"], a: 0, ex: "Une ourse polaire a été suivie nageant 9 jours d'affilée et 687 km — record documenté — avant de retrouver la banquise." },
      { cat: 'MAYO', q: "Quelle espèce peut se reproduire seule quand les mâles se font rares ?", opts: ["Le dragon de Komodo", "Le pigeon urbain", "Le lapin", "La pieuvre"], a: 0, ex: "Sans mâle disponible, une femelle dragon de Komodo pond des œufs fécondés toute seule : la parthénogenèse, documentée en zoo." },
      { cat: 'KETCHUP', q: "Pourquoi le ciel est-il bleu en plein jour ?", opts: ["L'atmosphère disperse le bleu de la lumière solaire", "La mer se reflète partout", "C'est la couleur préférée de la lumière", "Les avions repeignent le ciel"], a: 0, ex: "Les molécules de l'air dispersent les longueurs d'onde courtes — le bleu — dans tout le ciel (diffusion de Rayleigh)." },
      { cat: 'MOUTARDE', q: "Pourquoi le ciel est-il rouge au couchant ?", opts: ["La lumière traverse plus d'air : seul le rouge passe bien", "Le soleil chauffe au rouge", "La pollution, uniquement", "C'est le drapeau du soir"], a: 0, ex: "Au couchant, la lumière rase et traverse beaucoup plus d'air : le bleu est dispersé en route, seul le rouge atteint nos yeux." },
      { cat: 'MAYO', q: "Quelle est environ la vitesse de la lumière ?", opts: ["300 000 km par seconde", "300 km par seconde", "3 000 km par heure", "30 000 km par heure"], a: 0, ex: "299 792 kilomètres par seconde : la lumière ferait 7 tours et demi de la Terre en une seconde." },
      { cat: 'KETCHUP', q: "Quelle est la plus haute cascade du monde ?", opts: ["Le Salto Ángel, au Venezuela (979 m)", "Le Niagara", "Les chutes Victoria", "Le Saut du Gier"], a: 0, ex: "979 mètres de chute au Venezuela : le Salto Ángel, nommé d'après le pilote Jimmy Angel qui l'a révélé au monde en 1933." },
      { cat: 'MOUTARDE', q: "Quelle montagne est le point le plus éloigné du centre de la Terre ?", opts: ["Le Chimborazo, grâce au renflement équatorial", "L'Everest, évidemment", "Le K2", "Le Mont Blanc, allez"], a: 0, ex: "La Terre est aplatie aux pôles : le Chimborazo, sur l'équateur, est 2 km plus loin du centre de la Terre que l'Everest." },
      { cat: 'MAYO', q: "À quelle profondeur se trouve le point le plus bas des océans, la fosse des Mariannes ?", opts: ["Environ 11 000 mètres", "1 000 mètres", "100 mètres", "On n'y est jamais allé"], a: 0, ex: "Environ 11 000 mètres : l'Everest entier y serait noyé sous plus de 2 km d'eau." },
      { cat: 'KETCHUP', q: "Que fait le poulpe quand il s'ennuie en aquarium, selon les soigneurs ?", opts: ["Il s'échappe par le moindre trou", "Il démonte les tuyaux le temps de l'ennui", "Il fait la grève de la faim", "Il repeint sa cabane"], a: 0, ex: "Des poulpes ouvrent leur bac la nuit, croquent les crabes voisins et regagnent leur poste : les aquariums verrouillent maintenant les couvercles." },
      { cat: 'MOUTARDE', q: "Où le poulpe garde-t-il la majorité de ses neurones ?", opts: ["Dans ses bras", "Dans sa tête, comme tout le monde", "Dans son manteau", "Dans les deux tiers de son corps, en vrac"], a: 0, ex: "Deux tiers des 500 millions de neurones du poulpe logent dans ses bras : chaque bras goûte, touche et décide à moitié seul." },
      { cat: 'MAYO', q: "Quel lézard court littéralement sur l'eau ?", opts: ["Le basilic vert, dit lézard Jésus", "L'iguane", "Le caméléon", "Le gecko, mais il triche"], a: 0, ex: "Le basilic vert court sur l'eau sur ses pattes arrière pendant une dizaine de mètres — d'où son surnom de « lézard Jésus »." }
   ];
   /* Fournée manuscrite n°4 (4 choix). */
   const BURGER_QUIZ4 = [
      { cat: 'KETCHUP', q: "Combien de dents possède un escargot, réparties sur sa langue ?", opts: ["Environ 14 000", "Zéro, il lèche", "Deux, discrètes", "112, pas une de plus"], a: 0, ex: "La radula de l'escargot est couverte de milliers de micro-dents — jusqu'à 14 000 — usées et renouvelées en continu." },
      { cat: 'MOUTARDE', q: "Quelle créature fonctionne entièrement sans cerveau ?", opts: ["L'étoile de mer", "La mouche", "Le têtard", "Le ver de terre, débrouillard"], a: 0, ex: "L'étoile de mer n'a ni cerveau ni sang : un réseau nerveux en couronne et l'eau de mer font circuler les signaux et les nutriments." },
      { cat: 'MAYO', q: "Combien de temps vit une mouche domestique, en général ?", opts: ["Environ 30 jours", "Trois ans", "24 heures", "Un été entier, à la plage"], a: 0, ex: "La mouche domestique vit environ un mois — mais une femelle pond des centaines d'œufs : la lignée, elle, ne meurt jamais." },
      { cat: 'KETCHUP', q: "Que peut faire une pieuvre avec un de ses bras en cas de danger ?", opts: ["Le sacrifier : il repoussera", "Le recycler en soupe", "Le faire clignoter", "Le vendre à la criée"], a: 0, ex: "La pieuvre peut lâcher un bras saisi par un prédateur : le bras abandonné remue encore, et il repousse en quelques semaines." },
      { cat: 'MOUTARDE', q: "Comment le flamant mange-t-il ?", opts: ["La tête à l'envers, en filtrant", "À vue, comme un pieu", "En creusant la vase", "En attendant le service"], a: 0, ex: "Le flamant filtre l'eau la tête en bas, bec semi-ouvert : la langue pompe et les lamelles retiennent crevettes et algues." },
      { cat: 'MAYO', q: "Quel oiseau sent comme une vache, d'où son surnom ?", opts: ["Le hoatzin", "Le pigeon biset", "Le canard colvert", "L'autruche, en été"], a: 0, ex: "Le hoatzin digère ses feuilles par fermentation, comme une vache : l'odeur qui s'en dégage lui vaut son surnom d'oiseau-bétail." },
      { cat: 'KETCHUP', q: "Pourquoi les suricates postent-elles des sentinelles ?", opts: ["Pour surveiller le ciel pendant que les autres fouissent", "Pour la discipline du groupe", "Par jeu de garde", "Pour compter les effectifs"], a: 0, ex: "Pendant que le groupe cherche sa nourriture, une sentinelle guette le ciel : à chaque type de rapace correspond une alerte différente." },
      { cat: 'MOUTARDE', q: "Combien de temps vit un poulpe, en général ?", opts: ["1 à 3 ans selon les espèces", "50 ans, tranquille", "10 ans", "Trois mois, le temps d'aimer"], a: 0, ex: "La plupart des poulpes vivent 1 à 3 ans : grandir vite, se reproduire une fois, mourir — le programme est inscrit d'avance." },
      { cat: 'MAYO', q: "Quel animal a la gestation la plus longue ?", opts: ["L'éléphant : environ 22 mois", "La baleine", "La girafe", "Le rhinocéros, quand même"], a: 0, ex: "Environ 22 mois de gestation pour l'éléphante : record absolu des mammifères terrestres — le poulain naît avec 100 kg." },
      { cat: 'KETCHUP', q: "Quel oiseau pond l'œuf le plus gros par rapport à sa taille ?", opts: ["Le kiwi", "La poule fermière", "L'autruche", "Le manchot"], a: 0, ex: "L'œuf du kiwi peut peser jusqu'à un quart du poids de sa mère : proportionnellement, l'œuf le plus géant du monde des oiseaux." },
      { cat: 'MOUTARDE', q: "Quel est le seul mammifère capable de voler vraiment ?", opts: ["La chauve-souris", "L'écureuil volant", "Le colugo", "La pie, opportuniste"], a: 0, ex: "La chauve-souris est le seul mammifère au vol battu : l'écureuil volant et le colugo ne font que planer." },
      { cat: 'MAYO', q: "Quel oiseau détient le record d'envergure, jusqu'à 3,5 m ?", opts: ["L'albatros", "L'aigle royal", "Le condor", "Le flamant, élégant"], a: 0, ex: "L'albatros voyageur, jusqu'à 3,5 m d'envergure, peut passer des années sans se poser : il dort même en vol." },
      { cat: 'KETCHUP', q: "Pourquoi les chats retombent-ils sur leurs pattes ?", opts: ["Un réflexe d'orientation se déclenche en chute", "Ils décident en route", "Grâce à la queue, uniquement", "Par chance, surtout"], a: 0, ex: "Le réflexe d'orientation : l'œil, l'oreille interne et la colonne se coordonnent en une fraction de seconde pour retourner le corps — il faut juste un minimum de hauteur." },
      { cat: 'MOUTARDE', q: "Quel animal dort jusqu'à 22 heures par jour ?", opts: ["Le koala", "Le chat domestique", "Le lion, gourmand", "Le paresseux, proche dauphin"], a: 0, ex: "L'eucalyptus, peu nourrissant et toxique, demande une digestion très lente : le koala économise donc tout, d'où ses 22 heures de sommeil." },
      { cat: 'MAYO', q: "Où vivent les lémuriens à l'état sauvage ?", opts: ["À Madagascar seulement", "Dans toute l'Afrique", "En Inde", "Au zoo de Paris, officiellement"], a: 0, ex: "Les lémuriens n'existent à l'état sauvage qu'à Madagascar : isolés sur l'île depuis 60 millions d'années d'évolution." },
      { cat: 'KETCHUP', q: "D'où vient le mot « ketchup » ?", opts: ["Du chinois « kôe-chiap », une sauce de poisson", "De « catch up », rattrape", "D'un cuisinier nommé Ketchup", "De l'anglais « cat sup »"], a: 0, ex: "Le mot vient du chinois « kôe-chiap », une sauce de poisson fermentée. La version tomate-sucre n'apparaît qu'au XIXe siècle, aux États-Unis." },
      { cat: 'MOUTARDE', q: "D'où vient le mot « restaurant » ?", opts: ["De « restaurer » : on y servait un bouillon fortifiant", "De « restant », les invités", "D'un nom propre", "Du latin « resto »"], a: 0, ex: "Au XVIIIe siècle, les « restaurants » étaient des bouillons fortifiants censés restaurer les forces : le mot s'est fixé sur la maison qui les servait." },
      { cat: 'MAYO', q: "Quelle ville a offert la statue de la Liberté aux États-Unis ?", opts: ["Paris", "Londres", "Rome", "Madrid"], a: 0, ex: "Offerte par la France pour le centenaire de l'indépendance (1886), la statue a été construite et assemblée à Paris, puis expédiée en 350 pièces." },
      { cat: 'KETCHUP', q: "Quel est le plus ancien métro du monde ?", opts: ["Celui de Londres, en 1863", "Celui de Paris, en 1900", "Celui de New York", "Celui de Budapest, surprise"], a: 0, ex: "Le métropolitain de Londres (1863) est le premier métro du monde : les rames étaient tirées par des locomotives à vapeur." },
      { cat: 'MOUTARDE', q: "Quelle est la capitale la plus haute du monde ?", opts: ["La Paz, à 3 600 m", "Quito", "Bogota", "Kathmandu, presque"], a: 0, ex: "La Paz culmine à plus de 3 600 m d'altitude : officiellement la capitale la plus haute du monde — le souffle y fait partie du métier." },
      { cat: 'MAYO', q: "Quel grand pays n'a aucune rivière permanente ?", opts: ["L'Arabie saoudite", "La Suisse", "L'Autriche", "Le Portugal"], a: 0, ex: "Pas une rivière permanente dans tout le royaume : l'eau y vient des nappes fossiles et des usines de dessalement." },
      { cat: 'KETCHUP', q: "Où a été mesurée la température la plus chaude du monde (56,7 °C) ?", opts: ["La Vallée de la Mort, en Californie", "Le Sahara central", "Dallol, en Éthiopie", "Paris en août, parfois"], a: 0, ex: "56,7 °C mesurés à Furnace Creek en 1913 dans la Vallée de la Mort : le record officiel de chaleur à l'ombre, en plein air." },
      { cat: 'MOUTARDE', q: "Où se trouve la ville habitée la plus froide du monde ?", opts: ["Oymiakon, en Sibérie", "Oslo, l'hiver", "Le pôle Nord", "Chamonix en janvier"], a: 0, ex: "À Oymiakon, en Sibérie, les hivers descendent à -50 °C : l'encre gèle dans les stylos, l'école ferme seulement sous -52 °C." },
      { cat: 'MAYO', q: "Quel lac tanzanien transforme les animaux en « statues » de calcite ?", opts: ["Le lac Natron", "Le lac Baïkal", "Le lac Tchad", "Le lac Majeur"], a: 0, ex: "Le lac Natron est si alcalin et chaud que les cadavres d'animaux s'y calcifient : le photographe Nick Brandt en a fait des « statues » blanches." },
      { cat: 'KETCHUP', q: "Quel lac contient environ 20 % de l'eau douce non gelée de la planète ?", opts: ["Le lac Baïkal", "Le lac Supérieur", "Le lac Victoria", "Le lac Léman"], a: 0, ex: "Le Baïkal, en Sibérie, concentre à lui seul environ 20 % de l'eau douce non gelée de la planète, grâce à ses 1 642 m de profondeur." },
      { cat: 'MOUTARDE', q: "Quel est l'arbre le plus haut du monde ?", opts: ["Un séquoia de 116 m, nommé Hyperion", "Un chêne centenaire", "Un baobab majestueux", "Le sapin de Noël, déçu"], a: 0, ex: "Hyperion, un séquoia de Californie, culmine à 116 m : sa localisation exacte est tenue secrète pour protéger ses racines des visiteurs." },
      { cat: 'MAYO', q: "Que font les arbres entre eux grâce aux champignons, selon les chercheurs ?", opts: ["Ils échangent nutriments et signaux", "Ils se volent la lumière uniquement", "Rien, ils sont plantés", "Ils se racontent des blagues"], a: 0, ex: "Le « wood wide web » : les filaments mycéliens relient les arbres entre eux, qui s'échangent sucres et signaux d'alerte — un Internet sylvestre." },
      { cat: 'KETCHUP', q: "Quelle était la fonction première de la tour de Pise ?", opts: ["Un clocher de cathédrale", "Un moulin à vent", "Une prison", "Un mirador"], a: 0, ex: "La tour de Pise était conçue comme clocher de la cathédrale : elle a commencé à pencher dès la construction (1173), le sol sablonneux s'affaussant sous elle." },
      { cat: 'MOUTARDE', q: "Sur quoi Venise est-elle réellement construite ?", opts: ["Des millions de troncs enfoncés dans la vase", "Du béton flottant", "Des bateaux échoués", "La chance, surtout"], a: 0, ex: "Venise repose sur des millions de pilotis de bois plantés dans la vase : privés d'oxygène, ils se minéralisent au lieu de pourrir." },
      { cat: 'MAYO', q: "Quel musée est le plus visité du monde ?", opts: ["Le Louvre", "Le British Museum", "Le Met de New York", "Le musée d'Orsay, un jour"], a: 0, ex: "Environ 9 millions de visiteurs par an : le Louvre reste le musée le plus visité du monde, devant le musée du Vatican." },
      { cat: 'KETCHUP', q: "Qui a organisé la première projection publique payante de cinéma, en 1895 ?", opts: ["Les frères Lumière", "Thomas Edison", "Georges Méliès", "Un forain anonyme"], a: 0, ex: "Le 28 décembre 1895, au Salon indien du Grand Café à Paris : la première projection payante de l'histoire, signée Louis et Auguste Lumière." },
      { cat: 'MOUTARDE', q: "Quel album s'est le plus vendu au monde ?", opts: ["Thriller, de Michael Jackson", "Abbey Road", "Nevermind", "Un album de Beyoncé, forcément"], a: 0, ex: "Thriller (1982) : environ 70 millions d'exemplaires écoulés — l'album le plus vendu de tous les temps." },
      { cat: 'MAYO', q: "Quel insecte fait le plus de bruit au monde ?", opts: ["La cigale", "Le grillon", "La guêpe", "Le moustique, la nuit"], a: 0, ex: "La cigale peut chanter à plus de 100 décibels : elle fait claquter des cymbales abdominales, pas de cordes vocales mais du pur instrument à percussion." },
      { cat: 'KETCHUP', q: "Quel poisson porte une « canne à pêche » lumineuse au front ?", opts: ["La baudroie", "Le requin-marteau", "Le thon", "Le cabillaud"], a: 0, ex: "La baudroie pêche avec son illicium, un leurre lumineux qui pend au-dessus de sa gueule : dans le noir abyssal, les proies viennent toutes seules." },
      { cat: 'MOUTARDE', q: "Quel oiseau voit deux étés chaque année grâce à sa migration record ?", opts: ["Le sterne arctique", "Le pigeon voyageur", "L'hirondelle", "Le flamant, qui bronze"], a: 0, ex: "La sterne arctique migre d'un pôle à l'autre : environ 70 000 km par an, et deux étés de lumière chaque année." },
      { cat: 'MAYO', q: "Combien de temps vit un papillon adulte, en moyenne ?", opts: ["De quelques jours à quelques semaines", "Dix ans", "Un été entier", "Une nuit, hélas"], a: 0, ex: "Le papillon adulte ne vit que quelques jours à quelques semaines : sa seule mission est de se reproduire — un sprint final." },
      { cat: 'KETCHUP', q: "Quelles fourmis coupent des feuilles pour cultiver des champignons ?", opts: ["Les coupe-feuille", "Les rousses, agressives", "Les charpentières", "Les légionnaires, pressées"], a: 0, ex: "Les Atta coupent des feuilles non pour les manger, mais pour en cultiver le champignon dont elles se nourrissent : l'agriculture, 50 millions d'années avant nous." },
      { cat: 'MOUTARDE', q: "Quelle plante se referme quand on la touche ?", opts: ["La sensitive", "Le lierre, timide", "L'ortie, marrante", "Le tournesol"], a: 0, ex: "La sensitive replie ses feuilles en quelques secondes au toucher : une défense qui décourage les herbivores en faisant semblant de se flétrir." },
      { cat: 'MAYO', q: "Quelle fleur sent la charogne pour attirer les mouches ?", opts: ["L'arum titan", "La rose de nuit", "Le lys innocent", "La marguerite, coquine"], a: 0, ex: "L'arum titan sent la charogne à des centaines de mètres : il attire les mouches qui le pollinisent — et ne fleurit que quelques jours." },
      { cat: 'KETCHUP', q: "Quel fruit pousse sur un cactus ?", opts: ["Le figuier de Barbarie", "Le kiwi", "La grenade", "L'avocat"], a: 0, ex: "La figue de Barbarie pousse sur les raquettes d'un cactus : c'est le fruit du désert — gare aux épines microscopiques." },
      { cat: 'MOUTARDE', q: "Quelle épice est la plus chère au monde ?", opts: ["Le safran", "La vanille", "Le poivre de Sichuan", "La cannelle, presque"], a: 0, ex: "Il faut environ 150 fleurs pour produire 1 gramme de safran, cueilli à la main : le prix s'explique tout seul." },
      { cat: 'MAYO', q: "Combien de sortes de fromages la France produit-elle, environ ?", opts: ["Plus de 1 000", "Environ 50", "Exactement 365", "Une trentaine, qui suffit"], a: 0, ex: "Plus de 1 000 fromages français recensés : en goûter un par jour de l'année ne suffirait pas à faire le tour." }
   ];
   const SEL_PEPPER2 = [
      { q: "Un pic-vert ou une perceuse ? \n Tambourine à 20 coups par seconde", opts: ["Le pic-vert", "La perceuse", "Les deux"], a: 2, ex: "Les deux martèlent : le pic-vert tambourine jusqu'à 20 coups par seconde sur le bois, comme une perceuse à percussion." },
      { q: "Une banane ou une tomate ? \n Pousse la tête en bas", opts: ["La banane", "La tomate", "Les deux"], a: 2, ex: "Les deux poussent la tête en bas : la banane se courbe vers le soleil en grossissant, la tomate pend à sa tige." },
      { q: "Une araignée ou un plongeur ? \n Part avec sa réserve d'air", opts: ["L'araignée", "Le plongeur", "Les deux"], a: 2, ex: "Les deux : l'araignée aquatique emporte une bulle d'air sous l'eau sur son ventre pileux, comme un plongeur sa bouteille." },
      { q: "Un igloo ou un four à pizza ? \n Peut cuire une pizza", opts: ["L'igloo", "Le four", "Les deux"], a: 2, ex: "Les deux : un igloo bien fermé garde la chaleur du feu, de quoi cuire une pizza — le four, évidemment, aussi." },
      { q: "Une bougie ou un diamant ? \n Contient du carbone", opts: ["La bougie", "Le diamant", "Les deux"], a: 2, ex: "Les deux sont du carbone : la bougie brûle du carbone via sa cire, le diamant est du carbone pur cristallisé." },
      { q: "Un chien ou un loup ? \n Descend du loup", opts: ["Le chien", "Le loup", "Les deux"], a: 0, ex: "Le chien descend du loup gris, domestiqué il y a au moins 15 000 ans. Le loup, lui, descend du loup." },
      { q: "Le café ou le thé ? \n Vient d'une plante", opts: ["Le café", "Le thé", "Les deux"], a: 2, ex: "Les deux viennent de plantes : des grains torréfiés du caféier pour l'un, des feuilles du théier pour l'autre." },
      { q: "L'or ou le cuivre ? \n Change de couleur en vieillissant", opts: ["L'or", "Le cuivre", "Les deux"], a: 1, ex: "Le cuivre verdit en oxydant avec l'âge ; l'or ne change jamais de couleur — c'est même sa signature chimique." },
      { q: "Un piano ou un orgue ? \n Souffle de l'air pour chanter", opts: ["Le piano", "L'orgue", "Les deux"], a: 1, ex: "L'orgue chante grâce à de l'air soufflé dans ses tuyaux ; le piano frappe des cordes avec des marteaux." },
      { q: "La Grande Ourse ou une casserole ? \n Sert à retrouver le Nord", opts: ["La Grande Ourse", "La casserole", "Les deux"], a: 2, ex: "Les deux indiquent le Nord : prolongez deux fois le bord de la casserole de la Grande Ourse, vous tombez sur l'étoile Polaire." },
      { q: "Le miel ou la confiture ? \n Se garde des années au placard", opts: ["Le miel", "La confiture", "Les deux"], a: 2, ex: "Les deux se gardent : le miel quasiment éternel, une confiture bien sucrée et fermée tient des années au placard." },
      { q: "Un hérisson ou un cactus ? \n Se manipule avec précaution", opts: ["Le hérisson", "Le cactus", "Les deux"], a: 2, ex: "Les deux se manipulent avec précaution : piques chez le hérisson, épines chez le cactus." },
      { q: "Une chauve-souris ou un humain ? \n Est un mammifère", opts: ["La chauve-souris", "L'humain", "Les deux"], a: 2, ex: "Les deux sont des mammifères : poils, lait, sang chaud. La chauve-souris est d'ailleurs le seul mammifère capable du vol battu." },
      { q: "Une poule ou un lézard ? \n Pond des œufs", opts: ["La poule", "Le lézard", "Les deux"], a: 2, ex: "Les deux pondent des œufs : la poule est un oiseau, le lézard un reptile, et tous deux sont ovipares." },
      { q: "Une chenille ou une boîte de conserve ? \n Se transforme complètement", opts: ["La chenille", "La boîte", "Les deux"], a: 0, ex: "La chenille devient chrysalide puis papillon : une transformation complète. La boîte de conserve, elle, se contente d'être recyclée." },
      { q: "Le sucre ou le sel ? \n Se dissout dans l'eau chaude", opts: ["Le sucre", "Le sel", "Les deux"], a: 2, ex: "Les deux se dissolvent dans l'eau chaude, et même dans l'eau froide — juste plus vite quand c'est chaud." },
      { q: "Un colibri ou un hélicoptère ? \n Vole sur place", opts: ["Le colibri", "L'hélicoptère", "Les deux"], a: 2, ex: "Les deux volent sur place : le colibri est le seul oiseau capable du vol stationnaire, ailes battant en huit." },
      { q: "Un flamant ou un ondulateur ? \n Se tient sur une patte", opts: ["Le flamant", "L'ondulateur", "Les deux"], a: 0, ex: "Le flamant se tient sur une patte pour économiser l'énergie ; l'ondulateur, lui, ne tient pas debout du tout." },
      { q: "Un gerbille ou un ébéniste ? \n Creuse des galeries meublées", opts: ["La gerbille", "L'ébéniste", "Les deux"], a: 0, ex: "La gerbille creuse des galeries souterraines avec chambres de nid bien garnies — un ébéniste aménage aussi, mais au-dessus du sol." },
      { q: "Une pomme ou une pomme de terre ? \n A des yeux", opts: ["La pomme", "La pomme de terre", "Les deux"], a: 1, ex: "La pomme de terre porte des yeux, les bourgeons qui germeront. La pomme, elle, n'a que des pépins." },
      { q: "Un ananas ou une carotte ? \n Pousse sous terre", opts: ["L'ananas", "La carotte", "Les deux"], a: 1, ex: "La carotte pousse sous terre, comme les racines comestibles ; l'ananas mûrit au soleil, perché sur sa touffe." },
      { q: "Une pastèque ou une courge ? \n Est un fruit pour les botanistes", opts: ["La pastèque", "La courge", "Les deux"], a: 2, ex: "Les deux sont des fruits pour les botanistes, puisqu'elles portent des graines. La cuisine, elle, les traite en légumes." },
      { q: "Un kiwi (le fruit) ou un kiwi (l'oiseau) ? \n Vient de Nouvelle-Zélande", opts: ["Le fruit", "L'oiseau", "Les deux"], a: 2, ex: "Les deux portent le nom du kiwi, oiseau emblème du pays : le fruit fut rebaptisé ainsi par les producteurs néo-zélandais dans les années 1950." },
      { q: "Un poisson-clown ou un acteur ? \n Joue un rôle dans un studio", opts: ["Le poisson-clown", "L'acteur", "Les deux"], a: 2, ex: "Les deux jouent des rôles : le poisson-clown est devenu une star de studio avec Nemo, et l'acteur, par métier, en joue aussi." },
      { q: "Un gyroscope ou un funambule ? \n Tient en équilibre tout seul", opts: ["Le gyroscope", "Le funambule", "Les deux"], a: 2, ex: "Les deux défient la gravité : le gyroscope reste droit par inertie rotative, le funambule par concentration et bras en balancier." },
      { q: "Un ver de terre ou un jardinier ? \n Aère la terre", opts: ["Le ver de terre", "Le jardinier", "Les deux"], a: 2, ex: "Les deux aèrent la terre : le ver de terre en creusant ses galeries, le jardinier en bêchant — le ver le fait gratuitement." },
      { q: "Un requin ou un dentiste ? \n Remplace ses dents à l'infini", opts: ["Le requin", "Le dentiste", "Les deux"], a: 0, ex: "Le requin remplace ses dents en continu, rang après rang, toute sa vie : des dizaines de milliers au total. Le dentiste, lui, répare." },
      { q: "Un dahu ou un yéti ? \n Est un animal imaginaire de montagne", opts: ["Le dahu", "Le yéti", "Les deux"], a: 2, ex: "Les deux sont des créatures imaginaires des montagnes : le dahu des Alpes et le yéti de l'Himalaya, jamais photographiés nettement." },
      { q: "Le geai ou le perroquet ? \n Imitent les sons qu'ils entendent", opts: ["Le geai", "Le perroquet", "Les deux"], a: 2, ex: "Les deux imitent : le geai, corvidé facétieux, rejoue cris, chants et alarmes, tout comme le perroquet." },
      { q: "Une pie ou un espion ? \n Subtilise tout ce qui brille", opts: ["La pie", "L'espion", "Les deux"], a: 2, ex: "Les deux sont attirés par ce qui brille : la pie dérobe les objets brillants pour son nid, l'espion des secrets." },
      { q: "Un scarabée ou un agent d'entretien ? \n Fait disparaître ce qui traîne", opts: ["Le scarabée", "L'agent", "Les deux"], a: 2, ex: "Les deux font disparaître ce qui traîne : le scarabée roule et emporte, l'agent d'entretien balaie et jette." },
      { q: "Un iceberg ou un mensonge ? \n Ne montre qu'un dixième de lui-même", opts: ["L'iceberg", "Le mensonge", "Les deux"], a: 2, ex: "Les deux cachent 90 pour cent d'eux-mêmes : l'iceberg ne montre qu'un dixième de sa masse, le mensonge le reste de la vérité." },
      { q: "La jetée ou le gilet ? \n Se portent en mer", opts: ["La jetée", "Le gilet", "Les deux"], a: 2, ex: "Les deux sont en mer : la jetée s'avance sur l'eau, le gilet de sauvetage vous y maintient. Mais on ne porte pas la jetée." },
      { q: "Un homard ou une crevette ? \n Devient rouge en cuisant", opts: ["Le homard", "La crevette", "Les deux"], a: 2, ex: "Les deux rougissent à la cuisson : leur carapace contient un pigment qui passe du bleu-vert au rouge sous la chaleur." },
      { q: "Une guêpe ou un frelon ? \n Pique et repart en vie", opts: ["La guêpe", "Le frelon", "Les deux"], a: 2, ex: "Les deux piquent et repartent en vie : leurs dards lisses se retirent sans blesser l'insecte. Seule l'abeille laisse son dard." },
      { q: "Une abeille ou un kamikaze du jeu ? \n Meurt après avoir piqué", opts: ["L'abeille", "Le kamikaze", "Les deux"], a: 2, ex: "L'abeille meurt après avoir piqué : son dard barbelé reste dans la peau. Le kamikaze du jeu, lui, saute et disparaît pareil." },
      { q: "Un moustique ou une sirène d'alarme ? \n Chante près de l'oreille la nuit", opts: ["Le moustique", "La sirène", "Les deux"], a: 0, ex: "Le moustique vrombit près de l'oreille, surtout à 2 h du matin : c'est la femelle, en quête de sang, qui chante en aigu." },
      { q: "Un dauphin ou un chien ? \n Répond quand on l'appelle par son nom", opts: ["Le dauphin", "Le chien", "Les deux"], a: 2, ex: "Les deux répondent à leur nom : le dauphin possède un sifflet signature unique et réagit à l'appel, comme un chien à son prénom." },
      { q: "Un cygne ou un aviron ? \n Glisse sur l'eau", opts: ["Le cygne", "L'aviron", "Les deux"], a: 2, ex: "Les deux glissent sur l'eau : le cygne à force de pattes palmées, l'aviron à force de bras — question de propulsion." },
      { q: "Une marmotte ou un traversin ? \n Dort six mois par an", opts: ["La marmotte", "Le traversin", "Les deux"], a: 0, ex: "La marmotte hiberne jusqu'à six mois par an ; le traversin, lui, dort toute l'année sur le lit." },
      { q: "Le héron ou le pêcheur à la ligne ? \n Reste immobile des heures", opts: ["Le héron", "Le pêcheur", "Les deux"], a: 2, ex: "Les deux patientent immobiles des heures : le héron guette le poisson, le pêcheur guette pareil — et ment sur la prise." },
      { q: "Un caméléon ou un feu tricolore ? \n Change sans prévenir", opts: ["Le caméléon", "Le feu", "Les deux"], a: 0, ex: "Le caméléon change de couleur selon son humeur et sa température, sans prévenir — personne ne le code, contrairement au feu." },
      { q: "Une éclipse ou un couvre-feu ? \n Met la ville dans le noir", opts: ["L'éclipse", "Le couvre-feu", "Les deux"], a: 2, ex: "Les deux plongent dans le noir : l'éclipse coupe la lumière du Soleil quelques minutes, le couvre-feu éteint la ville la nuit." },
      { q: "Un ours polaire ou un nageur du dimanche ? \n Enchaîne les longueurs sans se reposer", opts: ["L'ours polaire", "Le nageur", "Les deux"], a: 0, ex: "L'ours polaire nage des dizaines de kilomètres sans pause, des heures durant : le nageur du dimanche rendrait son bonnet." },
      { q: "Un poulpe ou un poisson ? \n Possède trois cœurs", opts: ["Un poulpe", "Un poisson", "Les deux"], a: 0, ex: "Le poulpe possède trois cœurs ; les poissons n'en ont qu'un, comme vous. Ne les confondez plus." }
   ];
   /* Fournée manuscrite n°5 (4 choix). */
   const BURGER_QUIZ5 = [
      { cat: 'KETCHUP', q: "Que peut faire la grenouille du Nord avec son corps gelé ?", opts: ["Se congeler puis se réveiller au printemps", "Rester bloquée à vie", "Se téléporter au sud", "Se mettre au micro-ondes"], a: 0, ex: "La grenouille du Nord survit à l'hiver gelée : son cœur s'arrête, un sucre naturel protège ses cellules, et elle repart au printemps." },
      { cat: 'MOUTARDE', q: "Quel singe se sert de sa queue comme d'une cinquième main ?", opts: ["Le capucin", "Le gorille", "Le macaque", "Le bonobo, débrouillard"], a: 0, ex: "Sa queue préhensile saisit branches et objets : un cinquième membre, ganté d'une peau sensible à son extrémité." },
      { cat: 'MAYO', q: "Pourquoi le paon déploie-t-il sa roue ?", opts: ["Pour parader et séduire", "Pour chasser les insectes", "Pour faire de l'ombre", "Pour impressionner les légumes"], a: 0, ex: "La roue du paon est une parade : plus les yeux sont nombreux et brillants, plus il prouve sa santé à la paonne." },
      { cat: 'KETCHUP', q: "Quelle distance le papillon monarque parcourt-il en migration ?", opts: ["Jusqu'à 4 000 km", "40 km, ça suffit", "400 km", "Il prend l'avion"], a: 0, ex: "Le monarque vole jusqu'à 4 000 km du Canada au Mexique — il faut quatre générations pour boucler le circuit complet." },
      { cat: 'MOUTARDE', q: "Combien de pattes possède une abeille ?", opts: ["Six, comme tous les insectes", "Huit", "Quatre", "Deux, et deux bras"], a: 0, ex: "Six pattes pour tous les insectes : les araignées, qui en ont huit, ne sont pas des insectes." },
      { cat: 'MAYO', q: "Que fabriquent les vers à soie ?", opts: ["Un fil qui devient un tissu précieux", "Du miel", "Du carton", "Des cocons en plastique"], a: 0, ex: "Le ver à soie file un cocon d'un fil unique de 900 m : dévidé, il devient la soie — un tissu précieux depuis 5 000 ans." },
      { cat: 'KETCHUP', q: "Quel animal possède les plus grands yeux du monde ?", opts: ["Le calmar géant", "L'aigle", "L'éléphant", "L'autruche, presque"], a: 0, ex: "Les yeux du calmar géant atteignent 27 cm de diamètre, la taille d'un ballon de foot : les plus grands du monde animal." },
      { cat: 'MOUTARDE', q: "Quel animal détient le record de vitesse en vol, en piqué ?", opts: ["Le faucon pèlerin, à plus de 300 km/h", "Le colibri", "L'hirondelle", "L'albatros, en élan"], a: 0, ex: "En piqué, le faucon pèlerin dépasse les 350 kilomètres-heure : l'animal le plus rapide du monde, toutes espèces confondues." },
      { cat: 'MAYO', q: "Comment les manchots retrouvent-ils leur petit parmi des milliers ?", opts: ["À la voix", "À l'odeur uniquement", "Au plumage", "En l'appelant par son prénom"], a: 0, ex: "Dans une colonie de dizaines de milliers de manchots, chaque parent reconnaît le cri précis de son petit — et réciproquement." },
      { cat: 'KETCHUP', q: "Que fait réellement l'autruche en cas de danger ?", opts: ["Elle baisse sa tête au sol, d'où la légende", "Elle la cache tout à fait dans le sable", "Elle l'envoie en éclaireuse", "Elle la perd, littéralement"], a: 0, ex: "L'autruche ne cache pas sa tête dans le sable : elle plaque son cou au sol pour se fondre dans la savane — ou fonce à 70 kilomètres-heure." },
      { cat: 'MOUTARDE', q: "Quel oiseau peut dormir pendant qu'il vole ?", opts: ["La frégate", "Le pigeon", "Le moineau", "L'autruche, épuisée"], a: 0, ex: "La frégate dort par petits sommeils en plein vol au-dessus de l'océan, des dizaines de jours d'affilée : elle ne peut pas se poser sur l'eau." },
      { cat: 'MAYO', q: "Quel est le plus petit oiseau du monde ?", opts: ["Le colibri abeille", "Le roitelet", "Le moineau du Japon", "Le chardonneret, mini"], a: 0, ex: "Le colibri abeille de Cuba pèse environ 2 g : le plus petit oiseau du monde, pas plus lourd qu'une pièce de monnaie." },
      { cat: 'KETCHUP', q: "Que fait le geai des chênes avec les glands ?", opts: ["Il en cache des milliers, la moitié oubliés reforestent", "Il les vend au marché", "Il les collectionne", "Il les rend aux chênes"], a: 0, ex: "Le geai cache des milliers de glands pour l'hiver et en oublie la moitié : il plante involontairement des forêts de chênes." },
      { cat: 'MOUTARDE', q: "Pourquoi le chat voit-il si bien la nuit ?", opts: ["Une couche réfléchissante double la lumière dans son œil", "Il a des lampes cachées", "Ses moustaches captent tout", "Il rêve en couleurs"], a: 0, ex: "Derrière sa rétine, le tapetum lucidum renvoie la lumière une seconde fois : la nuit du chat est bien plus claire que la nôtre." },
      { cat: 'MAYO', q: "Quel est le seul félin vraiment grégaire ?", opts: ["Le lion", "Le tigre", "Le lynx", "Le chat de gouttière, en colonies"], a: 0, ex: "Le lion est le seul félin qui vive durablement en groupe : chasse partagée et lionceaux gardés à plusieurs." },
      { cat: 'KETCHUP', q: "Quelle créature arpente les plages depuis 450 millions d'années ?", opts: ["La limule, le crabe fer à cheval", "Le crocodile", "Le requin blanc", "La tortue, certes"], a: 0, ex: "La limule arpente les plages depuis 450 millions d'années : elle a survécu aux cinq grandes extinctions — un fossile vivant à quatre yeux." },
      { cat: 'MOUTARDE', q: "De quelle couleur est le sang de la limule ?", opts: ["Bleu", "Rouge vif", "Vert", "Transparent, radin"], a: 0, ex: "Le sang de la limule est bleu (hémocyanine au cuivre) et détecte les bactéries : on s'en sert encore pour tester les vaccins." },
      { cat: 'MAYO', q: "Quel arbre détient le record de longévité ?", opts: ["Un pin Bristlecone d'environ 4 850 ans", "Le chêne de la garde", "Le baobab", "Le cèdre du Liban"], a: 0, ex: "Méthuselah, un pin Bristlecone de Californie, a environ 4 850 ans : plus vieux que les pyramides — sa localisation exacte est tenue secrète." },
      { cat: 'KETCHUP', q: "Quelle plante carnivore referme son piège en un dixième de seconde ?", opts: ["La dionée, l'attrape-mouche", "Le droséra", "La sarracénie", "Le gui, opportuniste"], a: 0, ex: "La dionée referme ses mâchoires en un dixième de seconde, plus vite qu'un claquement de doigts — si deux poils sont touchés successivement." },
      { cat: 'MOUTARDE', q: "Quel est le record de croissance du bambou ?", opts: ["Jusqu'à 90 cm par jour", "90 cm par an", "9 cm par jour", "Il pousse, sans compter"], a: 0, ex: "Certaines variétés poussent jusqu'à 90 cm par jour : le record de croissance du monde végétal, visible presque à l'œil nu." },
      { cat: 'MAYO', q: "Quelle plante fleurit une seule fois après des décennies, puis meurt ?", opts: ["L'agave", "Le rosier", "La tomate", "Le pissenlit, épuisé"], a: 0, ex: "L'agave fleurit une seule fois après 10 à 30 ans, dépense tout dans une hampe géante, puis meurt : le grand final botanique." },
      { cat: 'KETCHUP', q: "Que font les jeunes tournesols toute la journée ?", opts: ["Ils suivent le soleil d'est en ouest", "Ils dorment debout", "Ils comptent les abeilles", "Ils se cachent des oiseaux"], a: 0, ex: "Tant qu'ils grandissent, les jeunes tournesols suivent le soleil d'est en ouest ; adultes, ils se fixent face à l'est pour accueillir l'aube." },
      { cat: 'MOUTARDE', q: "Après combien de temps une graine de lotus a-t-elle germé, record absolu ?", opts: ["Plus de 1 000 ans", "10 ans", "100 ans", "Elle a refusé de germer"], a: 0, ex: "Une graine de lotus a germé après plus de 1 000 ans passés dans la vase : sa coque étanche refuse de vieillir — record de longévité." },
      { cat: 'MAYO', q: "Quelle fève servait de monnaie chez les Aztèques ?", opts: ["Le cacao", "Le café", "La pistache", "Le petit pois"], a: 0, ex: "Les Aztèques payaient avec des fèves de cacao : la monnaie poussait sur l'arbre, et le chocolat restait réservé aux élites." },
      { cat: 'KETCHUP', q: "Pourquoi la pomme de terre a-t-elle été boudée à son arrivée en Europe ?", opts: ["On la croyait toxique, voire diabolique", "Elle coûtait trop cher", "Elle n'existait pas vraiment", "Personne n'aimait les frites"], a: 0, ex: "On la croyait toxique et coupable de maladies — la parenté avec la belladone y était pour beaucoup. Parmentier a dû ruser pour la réhabiliter." },
      { cat: 'MOUTARDE', q: "Quel poisson fabrique son propre antigel ?", opts: ["Le poisson des glaces antarctique", "Le saumon", "La truite", "Le thon rouge"], a: 0, ex: "Le poisson des glaces fabrique des protéines antigel : son sang reste fluide à -2 °C, plus froid que le point de congélation de l'eau pure." },
      { cat: 'MAYO', q: "Combien de battements d'ailes par seconde en vol stationnaire pour un colibri ?", opts: ["Environ 50", "5", "2", "Un par minute"], a: 0, ex: "Environ 50 battements d'ailes par seconde en vol stationnaire, avec un cœur pouvant monter à plus de 1 000 pulsations par minute." },
      { cat: 'KETCHUP', q: "Que boit principalement le colibri ?", opts: ["Du nectar", "Du café serré", "Du thé glacé", "De l'eau sucrée des terrasses"], a: 0, ex: "Le colibri boit chaque jour l'équivalent de sa masse en nectar : son métabolisme impose un plein permanent." },
      { cat: 'MOUTARDE', q: "Quel oiseau peut voler à reculons ?", opts: ["Le colibri", "Le pigeon", "Le canard", "Le faucon, pressé"], a: 0, ex: "Le colibri est le seul oiseau à voler vraiment à reculons : ses ailes tracent un huit complet à chaque battement." },
      { cat: 'MAYO', q: "Quel serpent plane d'arbre en arbre en Asie ?", opts: ["Le serpent volant", "La vipère", "Le cobra", "Le boa, sportif du dimanche"], a: 0, ex: "Le serpent volant d'Asie s'élance des branches, s'aplatit et ondule comme un ruban : il planne sur des dizaines de mètres." },
      { cat: 'KETCHUP', q: "Que fait le caméléon avec ses yeux ?", opts: ["Il les bouge chacun de son côté", "Il les ferme en même temps", "Il en prête un", "Il n'en a pas vraiment besoin"], a: 0, ex: "Chaque œil du caméléon tourne indépendamment : il scanne à 360° et verrouille sa cible juste avant de tirer sa langue." },
      { cat: 'MOUTARDE', q: "Quelle est la particularité de la langue de la girafe ?", opts: ["Sa couleur sombre la protège du soleil", "Elle est éjectable", "Elle est venimeuse", "Elle est en éventail"], a: 0, ex: "La langue de la girafe, sombre et mesurant 45 à 50 cm, moissonne les feuilles : sa couleur foncée la protège des coups de soleil." },
      { cat: 'MAYO', q: "Comment l'hippopotame se protège-t-il du soleil ?", opts: ["Il sue une lotion rougeâtre naturelle", "Il reste sous l'eau", "Il met de la crème", "Il s'abrite sous les acacias"], a: 0, ex: "L'hippopotame sécrète un fluide rougeâtre qui agit comme un écran solaire naturel : une lotion unique, qui l'a fait surnommer « saigneur »." },
      { cat: 'KETCHUP', q: "Combien de temps un hippopotame peut-il rester sous l'eau ?", opts: ["Environ 5 minutes", "1 heure d'affilée", "24 heures", "Il ne plonge jamais"], a: 0, ex: "L'hippopotame ferme ses narines et peut rester environ 5 minutes sous l'eau, en marchant sur le fond." },
      { cat: 'MOUTARDE', q: "De quoi est faite la corne du rhinocéros ?", opts: ["De kératine, comme nos ongles", "D'os dense", "De bois", "De titane naturel"], a: 0, ex: "La corne du rhinocéros est en kératine — la même matière que nos ongles et cheveux : pas d'os, pas de vertu médicinale, juste du cuir durci." },
      { cat: 'MAYO', q: "Quel animal peut avoir plus de 300 vertèbres ?", opts: ["Le serpent", "La girafe", "Le chat", "L'anguille, proche"], a: 0, ex: "Un serpent peut avoir plus de 300 vertèbres (nous en avons 33) : sa colonne articulée en fait un ruban musclé." },
      { cat: 'KETCHUP', q: "Comment le serpent goûte-t-il l'air ?", opts: ["Il y sort sa langue fourchue", "Il hume le vent de loin", "Il respire par la queue", "Il goûte avec les écailles"], a: 0, ex: "La langue fourchue capte les molécules et les dépose sur l'organe de Jacobson, au palais : le serpent « goûte » littéralement les odeurs." },
      { cat: 'MOUTARDE', q: "Quel papillon sent une femelle à des kilomètres ?", opts: ["Le bombyx du mûrier", "La coccinelle, myope", "Le papillon de nuit urbain", "Le monarque, occupé"], a: 0, ex: "Le bombyx du mûrier détecte une femelle à plusieurs kilomètres grâce à ses antennes plumeuses : l'un des nez les plus fins de la nature." },
      { cat: 'MAYO', q: "Pourquoi la mouche frotte-t-elle sans cesse ses pattes ?", opts: ["Pour les nettoyer et garder ses capteurs", "Par pure nervosité", "Pour s'échauffer", "Pour compter"], a: 0, ex: "La mouche frotte ses pattes pour les nettoyer : ses capteurs de goût y sont logés, la propreté est une question de survie sensorielle." },
      { cat: 'KETCHUP', q: "Combien d'images par seconde une mouche perçoit-elle ?", opts: ["Environ 250", "24, comme le cinéma", "60, comme les jeux", "Une seule, floue"], a: 0, ex: "La mouche perçoit environ 250 images par seconde contre 60 pour nous : nos gestes lui paraissent au ralenti — d'où la difficulté à l'attraper." },
      { cat: 'MOUTARDE', q: "Que ne fait jamais l'éphémère à l'âge adulte ?", opts: ["Manger : elle n'a même pas de bouche", "Dormir", "Voler", "Se plaindre du temps"], a: 0, ex: "L'éphémère adulte n'a pas de bouche fonctionnelle : elle ne mange jamais, elle se reproduit puis s'éteint." },
      { cat: 'MAYO', q: "Combien de temps vit l'éphémère adulte ?", opts: ["De quelques heures à quelques jours", "Trois ans", "Six mois", "Une éternité, ironiquement"], a: 0, ex: "Quelques heures à quelques jours : l'éphémère vit son nom jusqu'au bout — une vie entière en une journée de lumière." }
   ];
   const SEL_PEPPER3 = [
      { q: "Un escargot ou une lime ? \n Possède des milliers de dents", opts: ["L'escargot", "La lime", "Les deux"], a: 0, ex: "La radula de l'escargot porte des milliers de mini-dents en rangs : il râpe sa salade, exactement comme une lime." },
      { q: "Une étoile de mer ou un prof absent ? \n S'en sort sans cerveau", opts: ["L'étoile de mer", "Le prof absent", "Les deux"], a: 0, ex: "L'étoile de mer n'a pas de cerveau centralisé : un simple réseau nerveux dans chaque bras suffit pour chasser et se régénérer." },
      { q: "Une mouche ou une romance de vacances ? \n Ne dure qu'un mois", opts: ["La mouche", "La romance", "Les deux"], a: 2, ex: "Les deux s'éteignent vite : la mouche vit 3 à 4 semaines, la romance de vacances rarement plus longtemps." },
      { q: "Une pieuvre ou un lézard ? \n Sacrifie un bout de lui-même pour survivre", opts: ["La pieuvre", "Le lézard", "Les deux"], a: 2, ex: "Les deux sacrifient un bout : le lézard largue sa queue, la pieuvre peut abandonner un bras. Les deux repoussent." },
      { q: "Un flamant ou un filtre à café ? \n Mange la tête à l'envers", opts: ["Le flamant", "Le filtre", "Les deux"], a: 0, ex: "Le flamant filtre sa nourriture la tête en bas, bec retourné dans la boue : une plomberie de bec très efficace." },
      { q: "Un hoatzin ou une étable ? \n Sent la ferme à des kilomètres", opts: ["Le hoatzin", "L'étable", "Les deux"], a: 2, ex: "Le hoatzin, oiseau amazonien, digère ses feuilles comme une vache : sa fermentation sent la ferme à des kilomètres." },
      { q: "Un éléphant ou une station de métro ? \n Porte son petit pendant 22 mois", opts: ["L'éléphant", "La station", "Les deux"], a: 0, ex: "La gestation de l'éléphante dure environ 22 mois : la plus longue de tous les mammifères terrestres." },
      { q: "Un kiwi ou une autruche ? \n Pond l'œuf le plus gros par rapport à sa taille", opts: ["Le kiwi", "L'autruche", "Les deux"], a: 0, ex: "L'œuf du kiwi peut peser jusqu'à un quart du poids de la femelle : record du monde rapporté à la taille de la maman." },
      { q: "Une chauve-souris ou un deltaplane ? \n Vole sans moteur", opts: ["La chauve-souris", "Le deltaplane", "Les deux"], a: 2, ex: "Les deux volent sans moteur : ailes membraneuses chez la chauve-souris, toile tendue chez le deltaplane — même portance." },
      { q: "Un albatros ou un planeur ? \n Tient des heures sans un battement d'aile", opts: ["L'albatros", "Le planeur", "Les deux"], a: 2, ex: "L'albatros exploite les rafales au ras des vagues pour planer des heures sans un battement d'aile, presque comme un planeur." },
      { q: "Un chat ou un parachutiste ? \n Retombe sur ses pattes", opts: ["Le chat", "Le parachutiste", "Les deux"], a: 2, ex: "Les deux se rattrapent : le chat se retourne en chute libre en moins d'une seconde, le parachutiste ouvre sa voile." },
      { q: "Un koala ou une sieste digestive ? \n S'étend sur 22 heures", opts: ["Le koala", "La sieste", "Les deux"], a: 0, ex: "Le koala dort jusqu'à 22 heures par jour : l'eucalyptus est si pauvre en énergie qu'il fait des économies." },
      { q: "Un lémurien ou le kangourou ? \n Ne vit nulle part qu'à Madagascar", opts: ["Le lémurien", "Le kangourou", "Les deux"], a: 0, ex: "Les lémuriens ne vivent sauvages qu'à Madagascar, où l'évolution les a isolés depuis des millions d'années." },
      { q: "La Chine ou Heinz ? \n A inventé le ketchup", opts: ["La Chine", "Heinz", "Les deux"], a: 0, ex: "Le ketchup descend d'un condiment chinois à base de poisson, le kôe-chiap, bien avant la version tomate américaine." },
      { q: "Un bouillon fortifiant ou un resto ? \n L'un a donné son nom à l'autre", opts: ["Le bouillon", "Le resto", "Les deux"], a: 2, ex: "Le bouillon « restaurant », censé restaurer les forces, a donné son nom aux premiers restaurants parisiens du XVIIIe siècle." },
      { q: "La statue de la Liberté ou la tour Eiffel ? \n Ont été construites en France", opts: ["La statue", "La tour", "Les deux"], a: 2, ex: "Les deux sont françaises : la statue de la Liberté a été construite à Paris par Bartholdi et offerte en 1886, la tour Eiffel suit en 1889." },
      { q: "Le métro de Londres ou celui de Paris ? \n Roule depuis 1863", opts: ["Londres", "Paris", "Les deux"], a: 0, ex: "Le métro de Londres roule depuis 1863 : la première ligne souterraine du monde. Paris a attendu 1900." },
      { q: "La Paz ou Paris ? \n Se niche à 3 600 m d'altitude", opts: ["La Paz", "Paris", "Les deux"], a: 0, ex: "La Paz se niche à environ 3 600 m d'altitude dans les Andes ; Paris reste à 35 m au-dessus de la mer." },
      { q: "L'Arabie saoudite ou le Sahara ? \n N'a aucune rivière", opts: ["L'Arabie saoudite", "Le Sahara", "Les deux"], a: 0, ex: "L'Arabie saoudite n'a aucune rivière permanente, comme une poignée de pays désertiques dans le monde." },
      { q: "La Vallée de la Mort ou un four à pain ? \n Dépasse les 56 °C", opts: ["La Vallée de la Mort", "Le four", "Les deux"], a: 0, ex: "La Vallée de la Mort a atteint 56,7 °C en 1913 : le record de chaleur jamais mesuré sur Terre. Le four, lui, fait ses preuves ailleurs." },
      { q: "Oymiakon ou un congélateur ? \n Descend sous les -50 °C", opts: ["Oymiakon", "Le congélateur", "Les deux"], a: 2, ex: "Les deux gèlent : Oymiakon, village de Sibérie, descend sous -50 °C l'hiver, et certains congélateurs industriels aussi." },
      { q: "Le lac Natron ou un laboratoire ? \n Transforme les corps en statues", opts: ["Le lac Natron", "Le laboratoire", "Les deux"], a: 0, ex: "Les eaux hyper-alcalines du lac Natron momifient les animaux qui s'y noient : une véritable statue de sel et de carbonate." },
      { q: "Le lac Baïkal ou le lac Léman ? \n Contient 20 % de l'eau douce mondiale", opts: ["Le Baïkal", "Le Léman", "Les deux"], a: 0, ex: "Le lac Baïkal contient à lui seul environ 20 pour cent de l'eau douce non gelée de la planète." },
      { q: "Un séquoia ou un immeuble de 40 étages ? \n Dépasse les 115 mètres", opts: ["Le séquoia", "L'immeuble", "Les deux"], a: 0, ex: "Le séquoia géant Hyperion culmine à près de 116 m : plus haut qu'un immeuble de 40 étages." },
      { q: "Les arbres ou le Wi-Fi ? \n Communiquent par un réseau souterrain", opts: ["Les arbres", "Le Wi-Fi", "Les deux"], a: 0, ex: "Les arbres échangent sucres et signaux via les champignons du sol, un réseau souterrain surnommé le wood wide web." },
      { q: "La tour de Pise ou un clocher ? \n Sonne les messes malgré sa penchette", opts: ["La tour de Pise", "Le clocher", "Les deux"], a: 2, ex: "La tour de Pise EST un clocher, celui de sa cathédrale : ses sept cloches sonnent toujours, penchées mais vaillantes." },
      { q: "Venise ou une cabane sur pilotis ? \n Repose sur des millions de troncs", opts: ["Venise", "La cabane", "Les deux"], a: 2, ex: "Venise repose sur des millions de pilotis de bois enfoncés dans la vase : une cabane sur pilotis en version monumentale." },
      { q: "Le Louvre ou Disneyland ? \n Accueille le plus de visiteurs au monde", opts: ["Le Louvre", "Disneyland", "Les deux"], a: 0, ex: "Le Louvre accueille environ 9 millions de visiteurs par an : le musée le plus visité du monde, devant tous les parcs." },
      { q: "Les frères Lumière ou Edison ? \n Ont vendu les premiers tickets de cinéma", opts: ["Les frères Lumière", "Edison", "Les deux"], a: 0, ex: "Le 28 décembre 1895, le salon indien du Grand Café à Paris a vendu les premiers tickets payants de l'histoire du cinéma." },
      { q: "Thriller ou Abbey Road ? \n S'est vendu à plus de 60 millions d'exemplaires", opts: ["Thriller", "Abbey Road", "Les deux"], a: 0, ex: "Thriller de Michael Jackson s'est vendu à plus de 66 millions d'exemplaires : l'album le plus vendu de tous les temps." },
      { q: "La cigale ou la fourmi ? \n Fait le plus de bruit", opts: ["La cigale", "La fourmi", "Les deux"], a: 0, ex: "La cigale stridule à près de 100 décibels pour séduire ; la fourmi, elle, travaille en silence. Ésope l'avait déjà noté." },
      { q: "La baudroie ou un pêcheur du dimanche ? \n Pêche avec sa canne intégrée", opts: ["La baudroie", "Le pêcheur", "Les deux"], a: 2, ex: "La baudroie pêche avec un leurre lumineux qui pend devant sa gueule : une canne à pêche intégrée, digne du dimanche." },
      { q: "Le sterne arctique ou un retraité au soleil ? \n Voit deux étés par an", opts: ["Le sterne arctique", "Le retraité", "Les deux"], a: 0, ex: "Le sterne arctique voyage de l'Arctique à l'Antarctique et retour, environ 70 000 km par an : il vit deux étés." },
      { q: "Une fourmi ou un agriculteur ? \n Cultive des champignons", opts: ["La fourmi", "L'agriculteur", "Les deux"], a: 2, ex: "Les deux cultivent : les fourmis coupe-feuilles élèvent des champignons sur des feuilles prédécoupées dans leurs nids souterrains." },
      { q: "La sensitive ou un timide ? \n Se referme dès qu'on la touche", opts: ["La sensitive", "Le timide", "Les deux"], a: 2, ex: "La sensitive replie ses feuilles au moindre contact, réflexe de défense contre les insectes — le timide fait pareil, socialement." },
      { q: "L'arum titan ou une benne à ordures ? \n Sent la charogne", opts: ["L'arum titan", "La benne", "Les deux"], a: 2, ex: "L'arum titan fleurit en dégageant une odeur de charogne pour attirer les mouches pollinisatrices : la benne, elle, subit." },
      { q: "Un figuier de Barbarie ou un kiwi ? \n Pousse sur un cactus", opts: ["Le figuier de Barbarie", "Le kiwi", "Les deux"], a: 0, ex: "Le figuier de Barbarie pousse sur un cactus : ses figues sont les fruits des raquettes d'opuntia." },
      { q: "Le safran ou la vanille ? \n Coûte une fortune au gramme", opts: ["Le safran", "La vanille", "Les deux"], a: 0, ex: "Le safran coûte plusieurs milliers d'euros le kilo : il faut environ 150 000 fleurs pour récolter un seul kilo de stigmates." },
      { q: "La France ou l'Italie ? \n Produit plus de 1 000 fromages", opts: ["La France", "L'Italie", "Les deux"], a: 0, ex: "La France produit entre 1 000 et 1 200 fromages selon les comptes, devant l'Italie et ses quelque 500 variétés." },
      { q: "Un mouton ou un photographe ? \n Reconnaît les visages", opts: ["Le mouton", "Le photographe", "Les deux"], a: 2, ex: "Les deux reconnaissent les visages : des études montrent que les moutons identifient des visages humains, jusqu'à 50 personnes." },
      { q: "Un pigeon ou un GPS ? \n Retrouve son chemin à des centaines de kilomètres", opts: ["Le pigeon", "Le GPS", "Les deux"], a: 2, ex: "Les deux : le pigeon voyageur retrouve son chemin sur des centaines de kilomètres grâce au champ magnétique et aux repères, sans abonnement." },
      { q: "Un chien ou un nez électronique ? \n Détecte des odeurs invisibles", opts: ["Le chien", "Le nez électronique", "Les deux"], a: 2, ex: "Les deux reniflent l'invisible : la truffe du chien détecte des molécules infinitésimales, comme les nez électroniques de labo." },
      { q: "Un poisson-globe ou un ballon de baudruche ? \n Se gonfle pour impressionner", opts: ["Le poisson-globe", "Le ballon", "Les deux"], a: 2, ex: "Les deux se gonflent : le poisson-globe avale de l'eau pour tripler de volume, le ballon de baudruche son souffle." },
      { q: "Un wombat ou un castor ? \n Produit des crottes en forme de cube", opts: ["Un wombat", "Un castor", "Les deux"], a: 0, ex: "Seul le wombat produit des crottes cubiques, grâce à l'élasticité particulière de son intestin. Le castor, lui, fait des tas." }
   ];
   /* Fournée manuscrite n°6 (4 choix). */
   const BURGER_QUIZ6 = [
      { cat: 'KETCHUP', q: "À quelle vitesse avance un paresseux au sol ?", opts: ["Environ 4 mètres par minute", "4 km/h", "40 m par minute", "Il refuse d'y descendre"], a: 0, ex: "Au sol, le paresseux avance à environ 4 mètres par minute : la lenteur est sa stratégie, l'arbre son royaume." },
      { cat: 'MOUTARDE', q: "Que pousse sur la fourrure d'un paresseux ?", opts: ["Des algues, qui le camouflent", "Des champignons vénéneux", "Des fleurs sauvages", "Rien, il est très propre"], a: 0, ex: "La fourrure du paresseux héberge des algues vertes : parfait camouflage — et un mini-écosystème complet avec coléoptères à demeure." },
      { cat: 'MAYO', q: "Quel grand animal n'a presque pas de cordes vocales ?", opts: ["La girafe", "L'éléphant", "Le rhinocéros", "Le lion, tonitruant"], a: 0, ex: "La girafe n'a presque pas de cordes vocales : pendant des siècles, on a cru qu'elle ne faisait aucun son." },
      { cat: 'KETCHUP', q: "Comment la girafe communique-t-elle, alors ?", opts: ["Par des infrasons quasi inaudibles", "Par télépathie", "Par sifflements", "En grommelant"], a: 0, ex: "Elle émet des infrasons, sous le seuil de l'audition humaine : les girafes « discutent » bas, surtout la nuit." },
      { cat: 'MOUTARDE', q: "Combien dort une girafe par jour ?", opts: ["Une demi-heure, souvent debout", "Huit heures", "Deux heures", "Elle ne dort jamais"], a: 0, ex: "Environ une demi-heure par jour, souvent debout et par courtes siestes : à hauteur de girafe, dormir profondément est un risque." },
      { cat: 'MAYO', q: "Quel grand félin aime-t-il nager ?", opts: ["Le tigre", "Le lion", "Le guépard", "Le lynx, prudent"], a: 0, ex: "Le tigre est un nageur enthousiaste : il traverse des rivières à la nage et noie parfois ses proies — la piscine des félins." },
      { cat: 'KETCHUP', q: "Pourquoi les moustiques piquent-ils, en fait ?", opts: ["Les femelles ont besoin de protéines pour leurs œufs", "Par vengeance", "Par pur plaisir", "Pour goûter"], a: 0, ex: "Seules les femelles piquent, et seulement pour leurs œufs : les protéines du sang servent à former les futures larves." },
      { cat: 'MOUTARDE', q: "Que fait la mygale avec ses poils ?", opts: ["Elle sent et entend avec", "Elle tricote", "Elle effraie les humains", "Elle filtre le pollen"], a: 0, ex: "Les poils de la mygale sentent et entendent : chaque filament vibre au passage d'une proie — un corps tout en antennes." },
      { cat: 'MAYO', q: "Quel insecte aquatique construit sa maison avec des cailloux ?", opts: ["La larve de phrygane", "Le dytique", "La notonecte", "Le gerris, skieur d'eau"], a: 0, ex: "La larve de phrygane se construit un fourreau de cailloux et brindilles collés : un camouflage à roulettes, répandu dans les ruisseaux." },
      { cat: 'KETCHUP', q: "Quelle araignée saute sur ses proies sans tisser de toile ?", opts: ["La saltique", "La mygale", "La veuve noire", "L'épeire, patiente"], a: 0, ex: "La saltique bondit sur ses proies sans tisser de toile : ses yeux excellents calculent la distance à la manière d'un chat." },
      { cat: 'MOUTARDE', q: "Quels insectes aident la police à dater les crimes ?", opts: ["Les mouches, grâce à leurs larves", "Les abeilles", "Les papillons", "Les fourmis, bavardes"], a: 0, ex: "Les mouches pondent en fonction de l'âge d'un cadavre : les entomologistes datent les crimes en lisant les générations de larves." },
      { cat: 'MAYO', q: "Quel animal peut être insensible au venin de serpent ?", opts: ["La mangouste", "Le lapin", "Le cerf", "Le sanglier, costaud"], a: 0, ex: "La mangouste résiste au venin de serpent : des récepteurs blindés et une agilité folle en font un tueur de cobras." },
      { cat: 'KETCHUP', q: "Quel animal possède des dents qui poussent sans arrêt ?", opts: ["Le castor", "Le lion", "L'ours", "La vache, patiente"], a: 0, ex: "Les dents du castor poussent sans arrêt : s'il cessait de ronger, elles lui percerait le crâne — d'où le bois à menu perpétuel." },
      { cat: 'MOUTARDE', q: "Que construit le castor avec ses dents ?", opts: ["Des barrages et des huttes", "Des ponts suspendus", "Des tours", "Des clôtures anti-cerfs"], a: 0, ex: "Avec ses dents, le castor abat des arbres pour bâtir des barrages et des huttes : le mammifère ingénieur." },
      { cat: 'MAYO', q: "Pourquoi le castor construit-il des barrages ?", opts: ["Pour créer des étangs sûrs autour de sa hutte", "Pour le tourisme fluvial", "Pour irriguer les champs", "Par passion du BTP"], a: 0, ex: "Le barrage crée un étang calme autour de l'entrée de sa hutte : les prédateurs doivent nager — et le castor est chez lui." },
      { cat: 'KETCHUP', q: "Quel mammifère a un bec de canard et pond des œufs ?", opts: ["L'ornithorynque", "Le marsouin", "La loutre", "Le castor, presque"], a: 0, ex: "L'ornithorynque a un bec de canard, des pattes de castor et pond des œufs : le puzzle vivant qui a d'abord scandalisé les savants." },
      { cat: 'MOUTARDE', q: "Comment l'ornithorynque chasse-t-il sous l'eau ?", opts: ["Yeux fermés, avec son bec électrosensible", "À vue claire", "Au sonar, comme le dauphin", "À l'odeur, de loin"], a: 0, ex: "Yeux et oreilles fermés sous l'eau : le bec de l'ornithorynque détecte les champs électriques de ses proies — un sixième sens." },
      { cat: 'MAYO', q: "Combien de mammifères pondent des œufs ?", opts: ["Deux : l'ornithorynque et les échidnés", "Zéro, par définition", "Dix-sept", "Un seul, l'ornithorynque"], a: 0, ex: "Deux seulement : l'ornithorynque et les échidnés. Tous les autres mammifères font des petits tout faits." },
      { cat: 'KETCHUP', q: "Où vivent les ornithorynques ?", opts: ["En Australie", "En Amérique du Sud", "En Asie", "Au zoo de Bâle, surtout"], a: 0, ex: "Les ornithorynques vivent dans les rivières d'Australie : à l'aube et au crépuscule, on peut les voir patauger." },
      { cat: 'MOUTARDE', q: "Que fait l'échidné pour se protéger ?", opts: ["Il se roule en boule épineuse", "Il mord fort", "Il s'enfonce dans la vase", "Il feint la mort"], a: 0, ex: "L'échidné se roule en boule épineuse ou s'enterre : face à ce boulet d'épines, les prédateurs passent leur tour." },
      { cat: 'MAYO', q: "Quel mammifère peut vivre plus de 200 ans ?", opts: ["La baleine boréale", "L'éléphant", "Le cachalot", "L'humain, au régime végétal"], a: 0, ex: "La baleine boréale dépasse 200 ans : des pointes de harpon du XIXe siècle ont été retrouvées dans la chair d'individus vivants." },
      { cat: 'KETCHUP', q: "Que fait le saumon pour frayer ?", opts: ["Il remonte le courant jusqu'à sa rivière natale", "Il redescend au large", "Il attend la marée haute", "Il délègue aux jeunes"], a: 0, ex: "Le saumon remonte le courant jusqu'à la rivière exacte de sa naissance, souvent après des années en mer — un aller simple éprouvant." },
      { cat: 'MOUTARDE', q: "Comment le saumon retrouve-t-il sa rivière natale ?", opts: ["En suivant l'odeur de son eau de naissance", "Avec la lune", "En GPS naturel", "En suivant les anciens"], a: 0, ex: "Chaque rivière a une odeur « signature » : le saumon l'a mémorisée en jeune smolt et la suit sur des milliers de kilomètres." },
      { cat: 'MAYO', q: "Où les anguilles européennes vont-elles se reproduire ?", opts: ["La mer des Sargasses", "La Méditerranée", "La Manche", "Le golfe de Gascogne"], a: 0, ex: "Les anguilles européennes nées dans la mer des Sargasses traversent l'Atlantique : personne n'y a jamais observé l'acte de reproduction en direct avant les années 2020." },
      { cat: 'KETCHUP', q: "Quel mammifère marin porte une longue défense en spirale ?", opts: ["La narvale", "Le morse", "Le dugong", "L'orque, discrète"], a: 0, ex: "La narvale mâle porte une longue défense en spirale, en fait une dent : la licorne des mers arctiques." },
      { cat: 'MOUTARDE', q: "À quoi sert la défense de la narvale ?", opts: ["Un capteur sensoriel, entre autres", "Un perce-glace", "Une arme de duel, à 100 %", "Un tire-bouchon"], a: 0, ex: "La défense est un capteur sensoriel : elle mesure salinité et température — et sert parfois à assommer le poisson, accessoirement." },
      { cat: 'MAYO', q: "Quel animal émet le son le plus puissant jamais mesuré ?", opts: ["Le cachalot, avec des clics à 230 dB", "La baleine bleue", "Le lion", "La cigale, candidate sérieuse"], a: 0, ex: "Le cachalot émet des clics jusqu'à 230 décibels : le son animal le plus puissant jamais mesuré, assommant ses proies." },
      { cat: 'KETCHUP', q: "Que mangent principalement les cachalots en grande profondeur ?", opts: ["Des calmars géants", "Des algues brunes", "Des crevettes roses", "Du plancton tiède"], a: 0, ex: "Le cachalot chasse les calmars géants en grande profondeur : les cicatrices de ventouses sur sa peau racontent les combats." },
      { cat: 'MOUTARDE', q: "Quel prédateur chasse le grand requin blanc ?", opts: ["L'orque", "Le cachalot", "Le poulpe géant", "Personne, il est tranquille"], a: 0, ex: "L'orque chasse le grand requin blanc — et souvent pour le foie : dans la hiérarchie océanique, personne ne fait de cadeaux à personne." },
      { cat: 'MAYO', q: "Que se passe-t-il quand on retourne un requin sur le dos ?", opts: ["Il devient immobile, comme hypnotisé", "Il éclate de rire", "Il s'endort pour de bon", "Il devient furieux"], a: 0, ex: "Retourné sur le dos, le requin entre en tonic immobilité : une transe hypnotique de 15 minutes, utilisée par les scientifiques pour l'examiner." },
      { cat: 'KETCHUP', q: "Que fait le bernard-l'hermite avec les coquilles vides ?", opts: ["Il les adopte comme maison mobile", "Il les collectionne", "Il y cache un trésor", "Il les revend aux touristes"], a: 0, ex: "Le bernard-l'hermite adopte les coquilles vides comme maison mobile : l'abdomen mou exige une carapace d'emprunt." },
      { cat: 'MOUTARDE', q: "Pourquoi le bernard-l'hermite change-t-il de coquille ?", opts: ["Il grandit et déménage", "Par ennui profond", "Pour suivre la mode", "Chaque saison"], a: 0, ex: "Il grandit, et sa maison non : il déménage dans une coquille plus grande, parfois après une négociation en file d'attente." },
      { cat: 'MAYO', q: "Que fait l'étoile de mer avec son estomac ?", opts: ["Elle l'éjecte pour digérer sa proie dehors", "Elle le garde bien au chaud", "Elle le recrache après le dessert", "Elle n'en a pas vraiment"], a: 0, ex: "L'étoile de mer éjecte son estomac dans la moule entrouverte et la digère de dehors : elle mange avant de déglutir." },
      { cat: 'KETCHUP', q: "Quel animal régénère un bras perdu ?", opts: ["L'étoile de mer", "La pieuvre", "Le poisson rouge", "L'oursin, rival sérieux"], a: 0, ex: "L'étoile de mer régénère un bras perdu — et certaines espèces, coupées en deux, en font deux étoiles." },
      { cat: 'MOUTARDE', q: "Quel animal peut mesurer plus de 50 mètres ?", opts: ["Le ver lacet", "La baleine bleue", "Le calmar géant", "L'anaconda, dit"], a: 0, ex: "Le ver lacet peut mesurer plus de 50 mètres : l'animal le plus long du monde, lové dans les galeries sableuses." },
      { cat: 'MAYO', q: "Quel animal se reconstitue à partir d'un minuscule fragment ?", opts: ["Le ver planaire", "Le ver de terre", "La sangsue", "Le ténia, champion"], a: 0, ex: "Coupé en fragments, le ver planaire reconstitue chaque morceau en ver complet : chaque bout garde la mémoire de la tête et de la queue." },
      { cat: 'KETCHUP', q: "Qu'utilisaient les médecins d'autrefois pour « aspirer le mauvais sang » ?", opts: ["Les sangsues", "Des ventouses en verre uniquement", "Des pailles en os", "Le vide, littéralement"], a: 0, ex: "Les médecins d'autrefois posaient des sangsues pour « aspirer le mauvais sang » : une saignée locale, à la mode pendant des siècles." },
      { cat: 'MOUTARDE', q: "Quelle substance de la sangsue intéresse encore la médecine ?", opts: ["Un anticoagulant puissant", "Un somnifère doux", "Un antibiotique", "Un sucre lent"], a: 0, ex: "La sangsue sécrète un anticoagulant puissant, l'hirudine : encore utilisée en chirurgie pour sauver des greffes et des doigts sectionnés." },
      { cat: 'MAYO', q: "Où se trouvent les yeux d'une étoile de mer ?", opts: ["Au bout de chaque bras", "Au centre du corps", "Elle n'en a pas du tout", "Sous les pieds tubulaires"], a: 0, ex: "Une petite ocelle à bout de chaque bras : l'étoile de mer voit la lumière et les ombres tout autour d'elle, à 360°." },
      { cat: 'KETCHUP', q: "Comment l'étoile de mer ouvre-t-elle les moules ?", opts: ["Elle tire les deux valves avec ses bras", "Elle les casse d'un coup sec", "Elle attend qu'elles s'endorment", "Elle les réchauffe doucement"], a: 0, ex: "L'étoile de mer glisse son estomac dans la moule, puis tire sur les deux valves avec ses centaines de pieds : le verrou vivant cède." },
      { cat: 'MOUTARDE', q: "Combien de litres un chameau peut-il boire d'un coup ?", opts: ["Plus de 100 litres en une dizaine de minutes", "10 litres", "2 litres, poliment", "Il ne boit jamais"], a: 0, ex: "Un chameau peut boire plus de 100 litres en une seule séance : le record de réhydratation du monde animal." },
      { cat: 'MAYO', q: "Où le chameau stocke-t-il sa graisse de réserve ?", opts: ["Dans ses bosses", "Dans son ventre", "Dans ses pattes", "Dans ses joues"], a: 0, ex: "La bosse du chameau est une réserve de graisse, pas d'eau : c'est le garde-manger qui fond pendant les traversées." }
   ];
   /* Fournée manuscrite n°7 (4 choix). */
   const BURGER_QUIZ7 = [
      { cat: 'KETCHUP', q: "Combien de temps met la lumière du Soleil pour nous atteindre ?", opts: ["Environ 8 minutes", "Environ 8 secondes", "Environ 8 heures", "Elle arrive instantanément"], a: 0, ex: "Le Soleil est à 150 millions de km : sa lumière met environ 8 minutes à nous rejoindre — nous le voyons donc tel qu'il était il y a 8 minutes." },
      { cat: 'MOUTARDE', q: "Quelle est la planète la plus chaude du système solaire ?", opts: ["Vénus", "Mercure", "Mars", "Jupiter"], a: 0, ex: "Vénus, pas Mercure : son épaisse atmosphère de CO2 piège la chaleur comme une serre géante — 465 °C en surface, de quoi fondre le plomb." },
      { cat: 'MAYO', q: "Pourquoi Vénus est-elle plus chaude que Mercure pourtant plus proche du Soleil ?", opts: ["Son épaisse atmosphère emprisonne la chaleur", "Elle brûle de l'intérieur", "Le Soleil la vise exprès", "Elle frotte trop vite"], a: 0, ex: "L'effet de serre y est total : une atmosphère de CO2 90 fois plus dense que la nôtre garde la chaleur prisonnière, jour et nuit." },
      { cat: 'KETCHUP', q: "Sur quelle planète une journée dure plus longtemps qu'une année ?", opts: ["Vénus", "Mars", "Saturne", "Neptune"], a: 0, ex: "Vénus met 243 jours terrestres à tourner sur elle-même, mais 225 seulement à boucler son orbite : son jour dépasse son année." },
      { cat: 'MOUTARDE', q: "Quel est le plus grand volcan connu du système solaire ?", opts: ["Olympus Mons, sur Mars", "Le Vésuve, sur Terre", "Un volcan de Vénus", "Un volcan de la Lune"], a: 0, ex: "Olympus Mons, sur Mars, culmine à 22 km — presque trois Everests — et sa base couvrirait un département entier." },
      { cat: 'MAYO', q: "Quelle planète est connue pour ses magnifiques anneaux ?", opts: ["Saturne", "Uranus", "Neptune", "Mercure"], a: 0, ex: "Saturne : ses anneaux s'étalent sur 280 000 km de large mais ne font parfois que 10 mètres d'épaisseur." },
      { cat: 'KETCHUP', q: "De quoi les anneaux de Saturne sont-ils principalement faits ?", opts: ["De glace et de rochers", "De poussière d'or", "De gaz gelé", "De débris de satellites TV"], a: 0, ex: "Des milliards de blocs de glace et de roche, du grain de poussière à la maison — tous en orbite dans un disque d'une finesse de papier." },
      { cat: 'MOUTARDE', q: "Quelle était la première bête à orbiter autour de la Terre ?", opts: ["La chienne Laïka", "Un chimpanzé", "Un chat", "Un pigeon voyageur"], a: 0, ex: "Laïka, sur Spoutnik 2 le 3 novembre 1957 : la première créature en orbite — la technologie du retour n'existait pas encore." },
      { cat: 'MAYO', q: "Comment s'appelle la galaxie qui nous abrite ?", opts: ["La Voie lactée", "La Voie rapide", "Andromède", "La Galaxie des Gourmands"], a: 0, ex: "Notre galaxie : environ 200 milliards d'étoiles en spirale, un tour complet tous les 230 millions d'années." },
      { cat: 'KETCHUP', q: "Combien de planètes compte officiellement le système solaire ?", opts: ["Huit", "Neuf", "Sept", "Autant que de burgers"], a: 0, ex: "Huit depuis 2006 : Pluton a été reclassée planète naine, trop petite et trop copine avec ses voisins de la ceinture de Kuiper." },
      { cat: 'MOUTARDE', q: "Quel astre est surnommé la planète rouge ?", opts: ["Mars", "Vénus", "Jupiter", "Pluton"], a: 0, ex: "Mars, la planète rouge : l'oxyde de fer — la rouille — colore tout son sol de la planète." },
      { cat: 'MAYO', q: "Pourquoi Mars est-elle rouge ?", opts: ["L'oxyde de fer rouille son sol", "Elle est en colère", "Elle est couverte de lave", "Elle reflète le Soleil couchant"], a: 0, ex: "Mars rouille : son sol riche en fer s'est oxydé au fil des milliards d'années, la peignant en rouge-orangé." },
      { cat: 'KETCHUP', q: "Quelle est la particularité gravitationnelle d'un trou noir ?", opts: ["Rien ne s'échappe, même pas la lumière", "Il repousse tout", "Il aspire le temps des autres", "C'est un tunnel de métro cosmique"], a: 0, ex: "Sa gravité est si intense que même la lumière ne s'échappe pas : la frontière du non-retour s'appelle l'horizon des événements." },
      { cat: 'MOUTARDE', q: "Qui a été le premier homme à marcher sur la Lune ?", opts: ["Neil Armstrong", "Youri Gagarine", "Buzz Aldrin", "Thomas Pesquet"], a: 0, ex: "Neil Armstrong, Apollo 11, le 20 juillet 1969 : « un petit pas pour l'homme, un bond de géant pour l'humanité »." },
      { cat: 'MAYO', q: "En quelle année l'homme a-t-il marché sur la Lune pour la première fois ?", opts: ["1969", "1959", "1979", "1989"], a: 0, ex: "Juillet 1969 : Armstrong et Aldrin ont marché 2 heures 31 sur la mer de la Tranquillité pendant que Collins veillait en orbite." },
      { cat: 'KETCHUP', q: "Combien de temps met un message pour aller jusqu'à Mars ?", opts: ["Environ 20 minutes selon les positions", "Deux secondes", "Deux jours", "Il part en recommandé"], a: 0, ex: "La distance varie de 3 à 22 minutes-lumière : un message radio met environ 20 minutes — impossible de téléphoner en direct." },
      { cat: 'MOUTARDE', q: "Comment meurt approximativement le Soleil à la fin de sa vie ?", opts: ["Il enfle en géante rouge puis s'effondre", "Il explose immédiatement", "Il s'éteint comme une bougie", "Il part en retraite à Proxima"], a: 0, ex: "Dans 5 milliards d'années, le Soleil enfle en géante rouge, avale Mercure et Vénus, puis se recroqueville en naine blanche." },
      { cat: 'MAYO', q: "Quelle est l'étoile la plus proche de la Terre après le Soleil ?", opts: ["Proxima du Centaure", "Sirius", "La Polaire", "Betelgeuse"], a: 0, ex: "Proxima du Centaure, à 4,2 années-lumière : avec nos fusées actuelles, il faudrait des dizaines de milliers d'années pour y aller." },
      { cat: 'KETCHUP', q: "Que reste-t-il de vos pas sur la Lune des missions Apollo ?", opts: ["Des empreintes encore visibles, car pas de vent", "Rien, tout s'est effacé", "Des traces de pas qui se déplacent", "Un tapis rouge"], a: 0, ex: "Des empreintes intactes : sans vent ni pluie, elles dureront des millions d'années — seules les micro-météorites les effacent lentement." },
      { cat: 'MOUTARDE', q: "Comment s'appelle la force qui maintient la Terre en orbite autour du Soleil ?", opts: ["La gravitation", "Le magnétisme", "La pression", "La force de l'habitude"], a: 0, ex: "La gravité : la Terre « tombe » en permanence vers le Soleil, mais sa vitesse latérale la maintient sur son orbite en équilibre." },
      { cat: 'MAYO', q: "Quelle est la température approximative de l'espace lointain ?", opts: ["Environ -270°C", "Environ -10°C", "Environ 0°C", "Environ 20°C, comme un salon"], a: 0, ex: "Environ -270 °C, à trois degrés du zéro absolu : l'écho refroidi du Big Bang, présent partout." },
      { cat: 'KETCHUP', q: "Quel est le seul organe humain capable de se régénérer partiellement ?", opts: ["Le foie", "Le cœur", "Le cerveau", "L'estomac"], a: 0, ex: "Le foie : on peut lui retirer les deux tiers, il repousse en quelques semaines — l'organe qui se régénère." },
      { cat: 'MOUTARDE', q: "Combien d'os compte le corps humain adulte ?", opts: ["206", "300", "150", "Autant que de frites dans une barquette"], a: 0, ex: "206 os chez l'adulte, environ 300 chez le bébé : beaucoup fusionnent au fil de la croissance." },
      { cat: 'MAYO', q: "Quel est le plus grand organe du corps humain ?", opts: ["La peau", "Le foie", "Le poumon", "L'intestin grêle"], a: 0, ex: "La peau : près de 2 m² chez l'adulte — l'organe le plus étendu du corps, en renouvellement permanent." },
      { cat: 'KETCHUP', q: "Où se situent les muscles les plus puissants du corps rapportés à leur taille ?", opts: ["La mâchoire", "Le mollet", "Le biceps", "La langue"], a: 0, ex: "Le masseter, à la mâchoire : rapporté à sa taille, il développe la pression record, jusqu'à 90 kg sur les molaires." },
      { cat: 'MOUTARDE', q: "Quel est le seul muscle relié à un seul bout ?", opts: ["La langue", "Le deltoïde", "Le grand fessier", "Le pouce"], a: 0, ex: "La langue n'est rattachée que d'un côté : libre de l'autre, elle se déplace dans toutes les directions — unique au corps." },
      { cat: 'MAYO', q: "Pourquoi le sang apparaît-il bleu à travers la peau ?", opts: ["C'est une illusion, il est toujours rouge", "Il devient bleu au contact de l'air", "Les veines contiennent de l'encre", "Il est bleu quand on est triste"], a: 0, ex: "Illusion d'optique : le sang veineux, sombre, paraît bleu sous la peau ; hors du corps, il rougit dès qu'il touche l'air." },
      { cat: 'KETCHUP', q: "Quelle est la vitesse d'un éternuement ?", opts: ["Environ 150 km/h", "Environ 15 km/h", "Environ 500 km/h", "Celle d'un soupir soulagé"], a: 0, ex: "Un éternuement chasse l'air à environ 150 kilomètres-heure : d'où l'élégance de se détourner — et l'absurdité de le retenir." },
      { cat: 'MOUTARDE', q: "Combien de temps le cerveau met-il à faire un rêve en général ?", opts: ["Quelques minutes par cycle de sommeil", "Toute la nuit sans interruption", "Deux heures minimum", "Il rêve seulement les week-ends"], a: 0, ex: "Un rêve dure en général quelques minutes : les épisodes de sommeil paradoxal reviennent toutes les 90 minutes, de plus en plus longs." },
      { cat: 'MAYO', q: "Quelle partie du corps consomme le plus d'oxygène ?", opts: ["Le cerveau", "Les jambes", "Les poumons", "Les yeux"], a: 0, ex: "Le cerveau : 2 % de la masse, mais 20 % de l'oxygène consommé — trois minutes sans apport suffisent à faire des dégâts." },
      { cat: 'KETCHUP', q: "Où se trouve le muscle le plus rapide du corps ?", opts: ["La paupière", "Le mollet", "Le doigt sur la sonnette", "La mâchoire"], a: 0, ex: "La paupière : son muscle se contracte en moins d'un centième de seconde — le clignement réflexe le plus rapide du corps." },
      { cat: 'MOUTARDE', q: "Que fait l'appendice, selon les recherches récentes ?", opts: ["Il abrite des bactéries utiles à l'immunité", "Rien du tout, jamais", "Il fabrique la bile", "Il stocke les mauvaises humeurs"], a: 0, ex: "Il servirait de refuge aux bactéries intestinales utiles : une réserve pour « redémarrer » la flore après une infection — pas si inutile." },
      { cat: 'MAYO', q: "Pourquoi a-t-on le hoquet ?", opts: ["Le diaphragme se contracte par spasmes", "L'estomac ronchonne", "Les poumons bâillent", "Le corps applaudit tout seul"], a: 0, ex: "Le diaphragme se contracte par spasmes : l'air claque contre les cordes vocales à chaque secousse — d'où le « hop »." },
      { cat: 'KETCHUP', q: "De combien les ongles des mains poussent-ils par mois en moyenne ?", opts: ["Environ 3 mm", "Environ 3 cm", "Environ 0,3 mm", "Ils ne poussent que l'été"], a: 0, ex: "Environ 3 mm par mois : la main dominante gagne la course, et l'été fait pousser plus vite que l'hiver." },
      { cat: 'MOUTARDE', q: "Quel est l'os le plus souvent cassé du corps humain ?", opts: ["Le poignet", "Le fémur", "La clavicule", "L'orteil du milieu"], a: 0, ex: "Le poignet — précisément l'extrémité du radius : la chute main en avant le paie presque à chaque fois." },
      { cat: 'MAYO', q: "Quelle est la fonction des sourcils ?", opts: ["Empêcher la sueur de couler dans les yeux", "Décorer le visage", "Filtrer les pensées", "Aider à dormir"], a: 0, ex: "Les sourcils dévient la sueur et la pluie des yeux : deux gouttières protectrices — qui expriment aussi tout notre visage." },
      { cat: 'KETCHUP', q: "Pourquoi le nombrel existe-t-il ?", opts: ["C'est la cicatrice du cordon ombilical", "C'est un pli de naissance", "C'est un deuxième nom de code", "C'est l'emplacement d'un ancien œil"], a: 0, ex: "Le nombril est la cicatrice du cordon ombilical : la trace du tout premier « câble » qui nous a nourris." },
      { cat: 'MOUTARDE', q: "Quel sens se dégrade en dernier avec l'âge ?", opts: ["L'ouïe", "La vue", "Le goût", "Le toucher"], a: 0, ex: "L'ouïe : dernier sens à s'éteindre — des personnes très affaiblies entendent encore, d'où l'importance de leur parler." },
      { cat: 'MAYO', q: "Combien de battements par minute compte un cœur au repos en moyenne ?", opts: ["Environ 70", "Environ 30", "Environ 150", "Autant que de questions dans ce quiz"], a: 0, ex: "Environ 70 au repos : 100 000 battements par jour — le seul muscle qui ne prend jamais de congé." },
      { cat: 'KETCHUP', q: "Quelle est la durée de vie moyenne d'un globule rouge ?", opts: ["Environ 120 jours", "Environ une semaine", "Environ 10 ans", "Il vit tant qu'on l'encourage"], a: 0, ex: "Environ 120 jours : la moelle osseuse en fabrique 2 millions par seconde pour tenir la cadence." },
      { cat: 'MOUTARDE', q: "Que capte la rétine pour nous permettre de voir ?", opts: ["De la lumière transformée en signaux nerveux", "Des images imprimées en couleur", "Des ondes radio", "Des souvenirs"], a: 0, ex: "La rétine transforme la lumière en signaux électriques, acheminés au cerveau par le nerf optique : le capteur du crâne." },
      { cat: 'MAYO', q: "Pourquoi les articulations craquent-elles ?", opts: ["Des bulles de gaz éclatent dans le liquide articulaire", "Les os se frottent comme des silex", "C'est le corps qui compte les répétitions", "Les tendons râlent"], a: 0, ex: "Des bulles de gaz éclatent dans le liquide synovial quand l'articulation s'étire : le « pop » s'appelle une cavitation — inoffensif." }
   ];
   /* Fournée manuscrite n°8 (4 choix). */
   const BURGER_QUIZ8 = [
      { cat: 'KETCHUP', q: "Quel pays a inventé les sushi ?", opts: ["Le Japon", "La Chine", "La Corée", "La Thaïlande"], a: 0, ex: "Le sushi moderne est né au Japon, à l'époque d'Edo : du poisson frais posé sur un riz vinaigré — un fast-food de rue devenu art de vivre." },
      { cat: 'MOUTARDE', q: "Que signifie littéralement le mot « sushi » ?", opts: ["Riz aigre", "Poisson cru", "Rouleau de mer", "Bouchée impériale"], a: 0, ex: "« Sushi » signifie « riz aigre » : c'est le riz vinaigré qui fait le sushi, pas le poisson — d'où les sushi végétariens." },
      { cat: 'MAYO', q: "D'où vient la pizza margherita ?", opts: ["Elle honore la reine d'Italie avec les couleurs du drapeau", "Elle porte le nom d'une cuisinière napolitaine", "Elle a été inventée pour les touristes", "Elle vient d'une erreur de commande"], a: 0, ex: "En 1889, Raffaele Esposito compose tomate-mozzarella-basilic — rouge, blanc, vert — pour honorer la reine Margherita en visite à Naples." },
      { cat: 'KETCHUP', q: "Quel pays consomme le plus de fromage par habitant ?", opts: ["La France", "Les Pays-Bas", "La Suisse", "L'Italie"], a: 0, ex: "La France mène avec environ 25 kg de fromage par an et par habitant : le plateau de fin de repas y est presque une institution." },
      { cat: 'MOUTARDE', q: "Quel fruit était originellement toxique avant domestication ?", opts: ["La tomate", "La banane", "La fraise", "Le kiwi"], a: 0, ex: "La tomate sauvage, petite et amère, contenait des alcaloïdes : des siècles de culture en ont fait le fruit juteux que l'on connaît." },
      { cat: 'MAYO', q: "Pourquoi la tomate a-t-elle longtemps été crue vénéneuse en Europe ?", opts: ["Sa famille botanique comporte des plantes toxiques", "Elle sentait trop fort", "Elle rougissait de honte", "Elle poussait dans les cimetières"], a: 0, ex: "Elle appartient aux solanacées, la famille de la belladone et de la mandragore : le soupçon familial lui a collé pendant deux siècles." },
      { cat: 'KETCHUP', q: "Quelle épice est la plus chère au monde au kilo ?", opts: ["Le safran", "La vanille", "Le poivre de Sichuan", "Le piment de Cayenne"], a: 0, ex: "Environ 150 fleurs pour 1 gramme de safran, cueilli à la main : le kilo vaut plus que l'or." },
      { cat: 'MOUTARDE', q: "D'où vient le chocolat sous sa première forme ?", opts: ["Une boisson amère des Aztèques", "Un bonbon suisse du XIXe siècle", "Un gâteau autrichien", "Une confiture belge"], a: 0, ex: "Le cacao se buvait amer et épicé chez les Aztèques — le « xocolatl », breuvage des dieux et des élites, sans un gramme de sucre." },
      { cat: 'MAYO', q: "Que boivent les vaches pour faire du lait en réalité ?", opts: ["De l'eau", "Du lait", "Du jus d'herbe", "Elles n'ont pas besoin de boire"], a: 0, ex: "Une vache ne fabrique pas le lait à partir d'eau : elle transforme l'herbe — l'eau sert seulement à l'hydrater." },
      { cat: 'KETCHUP', q: "Quel aliment ne pourrit jamais, quelle que soit sa durée de conservation ?", opts: ["Le miel", "Le pain", "Le beurre", "Le riz"], a: 0, ex: "Le miel ne pourrit jamais : on en a retrouvé de comestible dans des tombeaux égyptiens vieux de 3 000 ans." },
      { cat: 'MOUTARDE', q: "Pourquoi le miel est-il éternel ?", opts: ["Son acidité et son faible taux d'eau rendent la vie impossible aux bactéries", "Il contient un conservateur secret", "Il est stérilisé chaque année", "Les abeilles le surveillent"], a: 0, ex: "Acidité naturelle, presque pas d'eau et du peroxyde : les bactéries n'y survivent pas — un aliment que le temps n'attaque pas." },
      { cat: 'MAYO', q: "Quel légume existait déjà à l'état sauvage il y a plus de 3 000 ans en Égypte ?", opts: ["L'oignon", "Le potimarron", "La courgette", "Le poireau des tropiques"], a: 0, ex: "L'oignon nourrissait déjà l'Égypte antique : les ouvriers des pyramides en touchaient dans leur salaire — un légume vénéré." },
      { cat: 'KETCHUP', q: "Quel plat français a failli disparaître à cause d'une épidémie de phylloxéra ?", opts: ["Le bœuf bourguignon faute de vin", "La blanquette de veau", "La quiche lorraine", "La soupe à l'oignon"], a: 0, ex: "Le phylloxéra a détruit les vignes françaises à la fin du XIXe siècle : sans vin de Bourgogne, point de bœuf bourguignon — le plat a frôlé l'oubli." },
      { cat: 'MOUTARDE', q: "Quelle sauce française a failli déclencher une guerre diplomatique pour sa recette ?", opts: ["La mayonnaise, revendiquée par plusieurs villes", "La béchamel", "La hollandaise", "Le ketchup"], a: 0, ex: "Mayenne, Mahón, Paris : plusieurs villes revendiquent la mayonnaise et son étymologie fait toujours débat — une sauce de discorde." },
      { cat: 'MAYO', q: "Que mangeaient les premiers colons américains au premier Thanksgiving ?", opts: ["Du gibier et du maïs, pas de dinde industrielle", "Des hamburgers", "Des pizzas", "Des tacos"], a: 0, ex: "La dinde est absente des récits de 1621 : le menu du premier Thanksgiving parlait de gibier, de cerf, de maïs et de fruits de mer." },
      { cat: 'KETCHUP', q: "D'où vient le mot « ketchup » ?", opts: ["D'un terme chinois pour une sauce de poisson fermentée", "De l'anglais « catch up »", "De l'italien « catchuppo »", "Du nom d'un cuisinier français"], a: 0, ex: "Le « kôe-chiap » chinois était une sauce de poisson fermentée : les Anglais l'ont emportée, les Américains y ont ajouté la tomate." },
      { cat: 'MOUTARDE', q: "Quel aliment contient naturellement plus de protéines que la viande, à poids égal ?", opts: ["Aucun : la viande reste championne", "Le soja", "La pomme", "Le chocolat"], a: 0, ex: "Question piège : la viande reste championne à poids égal. Le soja et les légumineuses sont riches, mais aucun aliment naturel ne la dépasse." },
      { cat: 'MAYO', q: "Pourquoi les piments brûlent-ils la bouche ?", opts: ["La capsaïcine trompe les récepteurs de chaleur", "Ils montent réellement en température", "Ils contiennent de l'acide", "La langue exagère toujours"], a: 0, ex: "La capsaïcine trompe les récepteurs de chaleur de la bouche : le cerveau croit à une brûlure — il n'y a aucune plaie réelle." },
      { cat: 'KETCHUP', q: "Quel est l'efficace remède anti-piment bien connu ?", opts: ["Le lait, grâce à la caséine", "L'eau glacée", "Le cola", "Souffler très fort"], a: 0, ex: "La caséine du lait décape la capsaïcine : l'eau ne fait que la répartir dans la bouche — le lait, lui, l'emporte vraiment." },
      { cat: 'MOUTARDE', q: "Quel mets japonais interdit-on parfois aux enfants de moins de 18 ans ?", opts: ["Le fugu, le poisson potentiellement mortel", "Les sushis au saumon", "Les ramens épicés", "Les brochettes de poulet"], a: 0, ex: "Le fugu contient une toxine mortelle sans antidote : au Japon, seuls les chefs brevetés le préparent — d'où les interdits dans certains établissements." },
      { cat: 'MAYO', q: "Comment le pop-corn explose-t-il ?", opts: ["L'eau dans le grain se vaporise et fait sauter l'enveloppe", "Le maïs contient une mini poudre explosive", "Les grains s'ennuient et sautent", "Le micro-ondes les chatouille"], a: 0, ex: "Chauffé, le petit bain d'eau du grain devient vapeur : la pression monte jusqu'à faire sauter l'enveloppe — le maïs se retourne comme une crêpe." },
      { cat: 'KETCHUP', q: "Qui a inventé l'imprimerie en Europe avec des caractères mobiles ?", opts: ["Gutenberg", "Léonard de Vinci", "Galilée", "Un moine copiste fatigué"], a: 0, ex: "Vers 1450, Gutenberg assemble des caractères métalliques mobiles et une presse à vis : sa Bible imprimée lance la révolution du livre." },
      { cat: 'MOUTARDE', q: "Quelle invention a été découverte par accident en cherchant un adhésif faible ?", opts: ["Le Post-it", "Le scotch", "La pâte à modeler", "Le chewing-gum"], a: 0, ex: "Spencer Silver cherchait une colle ultra-forte et a trouvé une colle faible et répositionnable : le Post-it a mis des années à trouver son usage." },
      { cat: 'MAYO', q: "Quel objet du quotidien a été inventé pour calmer les enfants pendant la messe ?", opts: ["Le crayon de couleur", "Le yo-yo", "Le jeu de cartes", "Le puzzle"], a: 0, ex: "Le crayon de couleur aurait été créé pour occuper les enfants pendant la messe : colorier en silence, une invention de parents ingénieux." },
      { cat: 'KETCHUP', q: "Qui a inventé l'écriture braille ?", opts: ["Louis Braille, aveugle lui-même", "Un professeur voyant", "Un imprimeur lyonnais", "Napoléon, pour ses soldats"], a: 0, ex: "Louis Braille, devenu aveugle enfant, adapte à 15 ans un code militaire « nuit » : son alphabet en points est toujours la norme mondiale." },
      { cat: 'MOUTARDE', q: "Qui a inventé le téléphone ?", opts: ["Alexander Graham Bell", "Thomas Edison", "Nikola Tesla", "Guglielmo Marconi"], a: 0, ex: "Alexander Graham Bell dépose son brevet en 1876 — quelques heures avant son rival Elisha Gray : la course s'est jouée dans la même journée." },
      { cat: 'MAYO', q: "Quelle invention de Nikola Tesla alimente sans fil... les badge RFID ?", opts: ["La recharge par induction", "La pile au lithium", "Le câble coaxial", "La lampe sans fil"], a: 0, ex: "Tesla a démontré la transmission d'énergie sans fil dès 1891 : les badges RFID et la recharge par induction descendent de ses bobines." },
      { cat: 'KETCHUP', q: "Qui a inventé le monde des véhicules à essence ?", opts: ["Karl Benz", "Henry Ford", "Rudolf Diesel", "Louis Chevrolet"], a: 0, ex: "Karl Benz brevette la Motorwagen en 1886 : la première voiture à essence, trois roues — et le premier road trip fut celui de sa femme Bertha." },
      { cat: 'MOUTARDE', q: "Qui a inventé le paratonnerre ?", opts: ["Benjamin Franklin", "Isaac Newton", "Alessandro Volta", "Un vitrier de Venise"], a: 0, ex: "En 1752, Benjamin Franklin prouve que la foudre est de l'électricité (expérience du cerf-volant) puis conçoit le paratonnerre." },
      { cat: 'MAYO', q: "Quelle invention française a permis de mesurer les tremblements de terre ?", opts: ["Le sismographe de la Station sismologique de Paris", "Le baromètre", "Le thermomètre à mercure", "La boussole"], a: 0, ex: "La Station sismologique de Paris a mis au point un sismographe capable d'enregistrer les tremblements de terre lointains : la France y a été pionnière." },
      { cat: 'KETCHUP', q: "Qui a inventé le ballon à air chaud devant le roi Louis XVI ?", opts: ["Les frères Montgolfier", "Clément Ader", "Les frères Lumière", "Blaise Pascal"], a: 0, ex: "Les frères Montgolfier font voler leur ballon à air chaud en 1783 devant Louis XVI, à Versailles : l'aérostation devient un spectacle d'État." },
      { cat: 'MOUTARDE', q: "Quels passagers ont volé dans la première montgolfière ?", opts: ["Un mouton, un canard et un coq", "Trois pigeons", "Un chien et un chat", "Personne, elle était vide"], a: 0, ex: "Le 19 septembre 1783, un mouton, un canard et un coq montent à Versailles dans la première montgolfière : les cobayes de l'air sont rentrés sains." },
      { cat: 'MAYO', q: "Qui a inventé le cinéma ?", opts: ["Les frères Lumière", "Thomas Edison", "Georges Méliès", "Charlie Chaplin"], a: 0, ex: "Les frères Lumière organisent la première projection publique payante le 28 décembre 1895 : le cinéma naît officiellement ce soir-là." },
      { cat: 'KETCHUP', q: "Quelle invention des frères Lumière était d'abord surnommée « le train qui entre en gare » ?", opts: ["Le public a cru que le train allait sortir de l'écran", "Une locomotive à vapeur miniature", "Un manège de fête foraine", "Un ascenseur express"], a: 0, ex: "« L'arrivée du train en gare de La Ciotat » (1895) : face à l'écran, le public s'est jeté de côté, persuadé que le train allait jaillir de l'image." },
      { cat: 'MOUTARDE', q: "Qui a inventé le vaccin contre la rage ?", opts: ["Louis Pasteur", "Marie Curie", "Claude Bernard", "Ambroise Paré"], a: 0, ex: "En 1885, Pasteur vaccine avec succès le petit Joseph Meister, mordu par un chien enragé : la première victoire médicale sur la rage." },
      { cat: 'MAYO', q: "Quelle découverte de Marie Curie a valu deux prix Nobel ?", opts: ["La radioactivité", "La pénicilline", "Les rayons X seuls", "Le radium seul"], a: 0, ex: "Marie Curie reste la seule à avoir deux Nobel dans deux sciences : physique 1903 pour la radioactivité, chimie 1911 pour le radium." },
      { cat: 'KETCHUP', q: "Quel objet du quotidien a été inventé par un ingénieur lassé de retisser ses bas ?", opts: ["Le velcro, inspiré des fleurs de bardane", "Le scratch médical", "La fermeture éclair", "Le bouton-pression"], a: 0, ex: "George de Mestral a observé à la loupe les graines de bardane accrochées à tout : leurs micro-crochets lui ont inspiré le velcro, breveté en 1955." },
      { cat: 'MOUTARDE', q: "Qui a inventé le stéthoscope ?", opts: ["René Laennec, gêné d'écouter le cœur des dames de trop près", "Un cardiologue américain", "Un infirmier anglais", "Un vétérinaire lyonnais"], a: 0, ex: "En 1816, Laennec, trop gêné de coller son oreille à la poitrine d'une patiente, enroule un cahier en tube : le premier stéthoscope était né." },
      { cat: 'MAYO', q: "Qui a inventé le premier vaccin de l'histoire, contre la variole ?", opts: ["Edward Jenner", "Louis Pasteur", "Marie Curie", "Un médecin de cour"], a: 0, ex: "En 1796, Edward Jenner vaccine un enfant avec la vaccine des vachères : la variole, fléau des siècles, était vaincue — « vaccin » vient de vache." },
      { cat: 'KETCHUP', q: "Qui a inventé le jeu d'échecs selon la légende indienne ?", opts: ["Un sage qui voulait expliquer la guerre sans faire couler le sang", "Un empereur distraint", "Un marchand persan", "Un agriculteur patient"], a: 0, ex: "Selon la légende, un sage créa les échecs pour un roi las de la guerre : enseigner la stratégie sans faire couler de sang — et exigea un grain de riz par case en paiement." },
      { cat: 'MOUTARDE', q: "Quelle invention a permis de lire l'avenir... des marées ?", opts: ["L'almanach des marées de la Royal Society", "La bouée de signalisation", "Le sonar", "Le compas marin"], a: 0, ex: "L'almanach des marées de la Royal Society, calculé dès le XVIIe siècle, permettait d'annoncer les horaires des ports : la première météo marine." },
      { cat: 'MAYO', q: "Qui a inventé les lunettes de vue ?", opts: ["Des artisans italiens du XIIIe siècle, nom inconnu", "Galilée", "Newton", "Un opticien parisien du XVIIe"], a: 0, ex: "Les lunettes apparaissent en Italie vers 1280 : l'artisan qui les a inventées reste inconnu — une invention anonyme qui a changé les yeux du monde." }
   ];
   /* Fournée manuscrite n°9 (4 choix). */
   const BURGER_QUIZ9 = [
      { cat: 'KETCHUP', q: "Quel est le plus grand océan du monde ?", opts: ["Le Pacifique", "L'Atlantique", "L'Indien", "L'Arctique"], a: 0, ex: "Le Pacifique couvre environ un tiers de la planète : on pourrait y loger tous les continents, avec de la marge." },
      { cat: 'MOUTARDE', q: "Quel est le plus long fleuve du monde ?", opts: ["L'Amazone", "Le Nil", "Le Mississippi", "La Seine, un jour de crue"], a: 0, ex: "Mesuré de la source andine à l'embouchure atlantique, l'Amazone dépasse 6 400 km : il relègue le Nil au second rang selon les mesures récentes." },
      { cat: 'MAYO', q: "Quelle est la plus haute montagne du monde ?", opts: ["L'Everest", "Le K2", "Le Mont Blanc", "Le Kilimandjaro"], a: 0, ex: "8 849 m au-dessus de la mer : l'Everest reste le toit du monde — mais le Chimborazo est plus loin du centre de la Terre." },
      { cat: 'KETCHUP', q: "Quel est le plus grand désert du monde ?", opts: ["L'Antarctique", "Le Sahara", "Le désert de Gobi", "La salle d'attente d'un médecin"], a: 0, ex: "L'Antarctique est un désert au sens scientifique : moins de précipitations que le Sahara, sous sa couche de glace." },
      { cat: 'MOUTARDE', q: "Quel pays compte le plus de fuseaux horaires ?", opts: ["La France, grâce à l'outre-mer", "La Russie", "Les États-Unis", "La Chine"], a: 0, ex: "Grâce à l'outre-mer, la France couvre 12 fuseaux horaires : de Tahiti à Kerguelen, le soleil ne se couche jamais sur ses horaires." },
      { cat: 'MAYO', q: "Quelle est la ville la plus peuplée du monde ?", opts: ["Tokyo", "Paris", "New York", "Lyon, un jour de match"], a: 0, ex: "Tokyo et son agglomération dépassent 37 millions d'habitants : la plus grande mégalopole du monde, desservie avec une ponctualité de métronome." },
      { cat: 'KETCHUP', q: "Quel est le plus petit pays du monde ?", opts: ["Le Vatican", "Monaco", "Saint-Marin", "Le Luxembourg"], a: 0, ex: "0,44 km² et environ 800 habitants : le Vatican tiendrait dans un arrondissement de Paris — c'est le plus petit État du monde." },
      { cat: 'MOUTARDE', q: "Quel pays possède le plus de lacs au monde ?", opts: ["Le Canada", "La Finlande", "La Russie", "La Suisse"], a: 0, ex: "Le Canada en compte environ 879 000 : plus de lacs que tous les autres pays réunis, traces de la fonte des glaciers." },
      { cat: 'MAYO', q: "Quelle est l'île la plus grande du monde ?", opts: ["Le Groenland", "Madagascar", "La Nouvelle-Guinée", "La Corse, selon les Corses"], a: 0, ex: "Le Groenland, 2,17 millions de km² : la plus grande île du monde — l'Australie étant classée comme continent." },
      { cat: 'KETCHUP', q: "Où se trouve la plus grande cascade du monde ?", opts: ["Le Venezuela, avec le Salto Angel", "La France, avec le Niagara du montage", "Le Zaïre", "L'Islande"], a: 0, ex: "Le Salto Ángel, 979 m de chute au Venezuela : seize fois la hauteur de la tour Eiffel, un jet de vapeur plutôt qu'une cascade." },
      { cat: 'MOUTARDE', q: "Quel pays est traversé par l'équateur et compte des pingouins ?", opts: ["L'Équateur, justement, avec ses Galápagos", "Le Brésil", "Le Kenya", "L'Indonésie"], a: 0, ex: "L'Équateur, traversé par la ligne du même nom, abrite les Galápagos : le pingouin des Galápagos y vit, porté par le courant froid de Humboldt — le seul pingouin si près de l'équateur." },
      { cat: 'MAYO', q: "Quelle mer est la plus salée du monde et permet de flotter sans nager ?", opts: ["La mer Morte", "La mer Rouge", "La mer Baltique", "La mer Noire"], a: 0, ex: "La mer Morte contient environ 34 % de sel : la densité y porte le baigneur — impossible de couler, difficile de nager." },
      { cat: 'KETCHUP', q: "Où se trouve le point le plus bas de la surface terrestre ?", opts: ["La mer Morte, à -430 mètres", "Le fond de la Manche", "La vallée de la Mort", "Le métro de Paris"], a: 0, ex: "Les rives de la mer Morte culminent à -430 m : le point le plus bas de la surface terrestre, à la limite de la flottaison." },
      { cat: 'MOUTARDE', q: "Quel pays a la forme la plus allongée du monde du nord au sud ?", opts: ["Le Chili", "L'Italie", "Le Japon", "La Norvège"], a: 0, ex: "Le Chili s'étire sur plus de 4 300 km du nord au sud : une écharpe de pays coincée entre cordillère et océan." },
      { cat: 'MAYO', q: "Quel est le plus grand pays du monde en superficie ?", opts: ["La Russie", "Le Canada", "La Chine", "Les États-Unis"], a: 0, ex: "17 millions de km² : la Russie couvre un neuvième des terres émergées et traverse onze fuseaux horaires." },
      { cat: 'KETCHUP', q: "Quel continent n'a pas de pays indépendant permanent ?", opts: ["L'Antarctique", "L'Océanie", "L'Amérique du Sud", "L'Afrique"], a: 0, ex: "L'Antarctique n'a aucune population permanente ni gouvernement : le traité de 1959 le réserve à la science." },
      { cat: 'MOUTARDE', q: "Quel détroit sépare l'Europe de l'Afrique ?", opts: ["Le détroit de Gibraltar", "Le Bosphore", "Le canal de Suez", "La Manche"], a: 0, ex: "Le détroit de Gibraltar : 14 km entre l'Espagne et le Maroc, où l'Atlantique se faufile vers la Méditerranée." },
      { cat: 'MAYO', q: "Quel fleuve traverse le plus de pays au monde ?", opts: ["Le Danube, dix pays", "L'Amazone", "Le Nil", "Le Rhin"], a: 0, ex: "Le Danube traverse ou borde dix pays : le fleuve le plus international du monde, de la Forêt-Noire à la mer Noire." },
      { cat: 'KETCHUP', q: "Où se trouve le plus grand aquarium d'eau douce d'Europe ?", opts: ["En Allemagne, l'aquarium de Berlin", "En France, à Boulogne-Billancourt", "En Italie, à Gênes", "En Espagne, à Valence"], a: 0, ex: "L'AquaDom de Berlin : un aquarium d'eau douce de 25 m de haut au cœur d'un hôtel, avec un ascenseur qui traverse le cylindre." },
      { cat: 'MOUTARDE', q: "Quel pays compte le plus d'îles au monde ?", opts: ["La Suède", "Le Japon", "L'Indonésie", "La Grèce"], a: 0, ex: "Environ 267 000 îles recensées le long de ses côtes découpées : la Suède est championne du monde de l'archipel." },
      { cat: 'MAYO', q: "Quel canal relie l'Atlantique au Pacifique sans contourner l'Amérique ?", opts: ["Le canal de Panama", "Le canal de Suez", "Le canal du Midi", "Le canal Saint-Martin"], a: 0, ex: "Le canal de Panama, ouvert en 1914, coupe 13 000 km au trajet : on traverse un continent en une demi-journée d'écluses." },
      { cat: 'KETCHUP', q: "Quel sport se joue avec un frisbee sans arbitre officiel en compétition ?", opts: ["L'ultimate, qui repose sur l'esprit du jeu", "Le baseball", "Le golf", "La pétanque"], a: 0, ex: "L'ultimate se joue sans arbitre : les joueurs annoncent eux-mêmes les fautes — l'esprit du jeu est inscrit dans les règles." },
      { cat: 'MOUTARDE', q: "Quel pays a inventé le football moderne avec ses règles ?", opts: ["L'Angleterre", "Le Brésil", "L'Italie", "La Grèce antique"], a: 0, ex: "L'Angleterre a codifié les règles du football moderne en 1863 avec la FA : avant, on jouait partout — et n'importe comment." },
      { cat: 'MAYO', q: "Dans quel sport un match peut durer cinq jours sans vainqueur ?", opts: ["Le cricket, en test match", "Le tennis", "Le rugby", "Le golf"], a: 0, ex: "Un test match de cricket peut durer cinq jours et se terminer sans vainqueur : le seul sport où le nul est un art." },
      { cat: 'KETCHUP', q: "Quel sport est surnommé « le roi des sports de raquette » ?", opts: ["Le badminton, la raquette la plus rapide du monde", "Le tennis", "Le squash", "Le ping-pong"], a: 0, ex: "Le volant de badminton peut dépasser 400 kilomètres-heure : le projectile le plus rapide des sports de raquette — d'où son titre de roi." },
      { cat: 'MOUTARDE', q: "Quelle est la plus grande vitesse mesurée pour un volant de badminton ?", opts: ["Plus de 400 km/h", "Environ 100 km/h", "Environ 50 km/h", "Celle d'un moulin à café"], a: 0, ex: "Le record mesuré dépasse 490 kilomètres-heure : plus vite qu'une Formule 1 au même instant — le volant ne pardonne rien." },
      { cat: 'MAYO', q: "Quel sport a été disputé aux JO avec des pistolets chargés à blanc ?", opts: ["Le tir, ancienne épreuve olympique", "L'escrime", "Le biathlon", "Le paintball"], a: 0, ex: "Le tir figure aux JO depuis 1896 : les pistolets chargés à blanc faisaient partie des épreuves — aujourd'hui, cible et 10 mètres." },
      { cat: 'KETCHUP', q: "Quand le tir à la corde était-il une épreuve olympique officielle ?", opts: ["De 1900 à 1920", "De 1896 à 1900", "Jamais, c'est une légende", "Une seule fois, à Rio"], a: 0, ex: "Le tir à la corde fut officiel de 1900 à 1920 : deux équipes, une corde, et des stratégies de traction d'ingénieurs." },
      { cat: 'MOUTARDE', q: "Quel sport oppose deux équipes qui tirent sur la même corde ?", opts: ["Le tir à la corde", "Le lancer de poids", "La lutte suisse", "Le saut en longueur à deux"], a: 0, ex: "Le tir à la corde : deux équipes tirent la même corde en sens inverse, le point de milieu décide — un ancien sport olympique." },
      { cat: 'MAYO', q: "Pourquoi les rameurs d'aviron avancent-ils dos à la route ?", opts: ["La puissance du dos et des jambes tire mieux que les bras seuls", "C'est plus poli", "Ils n'aiment pas voir où ils vont", "Le bateau refuse d'avancer autrement"], a: 0, ex: "Les rameurs tirent avec le dos et les jambes, pas les bras : la propulsion vient du buste — d'où la position dos à la route." },
      { cat: 'KETCHUP', q: "Quel coureur a remporté le plus de Tours de France ?", opts: ["Personne n'en a gagné plus de cinq, record partagé", "Un sprinter oublié", "Un pistard belge", "Un triathlète norvégien"], a: 0, ex: "Quatre coureurs ont gagné cinq Tours de France : Anquetil, Merckx, Hinault et Indurain partagent le record." },
      { cat: 'MOUTARDE', q: "Quelle distance parcourt un marathon officiel ?", opts: ["42,195 kilomètres", "40 kilomètres tout rond", "50 kilomètres", "21 kilomètres, pour les pressés"], a: 0, ex: "42,195 km : la distance s'est fixée aux JO de Londres 1908 pour finir devant la loge royale — et n'a plus bougé." },
      { cat: 'MAYO', q: "D'où vient le nom « marathon » ?", opts: ["Un messager grec courant de Marathon à Athènes", "Un roi perse distrait", "Un village olympique", "Une marque de chaussures"], a: 0, ex: "En 490 av. J.-C., le messager grec Pheidippides aurait couru de Marathon à Athènes pour annoncer la victoire — avant de s'effondrer." },
      { cat: 'KETCHUP', q: "Quel sport s'est retrouvé aux JO d'hiver par erreur de classement ?", opts: ["Le curling, longtemps discuté comme sport de démonstration", "Le hockey sur gazon gelé", "Le ski nautique", "La pétanque sur glace"], a: 0, ex: "Le curling a longtemps oscillé entre démonstration et épreuve officielle avant de s'installer définitivement aux JO d'hiver 1998." },
      { cat: 'MOUTARDE', q: "Quel exploit a réalisé Eliud Kipchoge en 2019 ?", opts: ["Un marathon en moins de deux heures, en conditions contrôlées", "Un marathon pieds nus", "Un triathlon en pyjama", "Un 100 m en moins de 9 secondes"], a: 0, ex: "Kipchoge a couru le marathon en 1 h 59 min 40 s à Vienne : sous les deux heures, avec lièvres et conditions optimales — hors record officiel." },
      { cat: 'MAYO', q: "Quel est le temps record du 100 mètres hommes ?", opts: ["9,58 secondes, par Usain Bolt", "9,85 secondes", "10,58 secondes", "Autant que pour décrocher la mayonnaise"], a: 0, ex: "9,58 secondes : Usain Bolt, Berlin 2009 — personne ne s'en est approché depuis, pas même lui." },
      { cat: 'MOUTARDE', q: "Quel pays a accueilli les JO d'été les plus fréquemment ?", opts: ["Les États-Unis", "La France", "La Grèce", "Le Japon"], a: 0, ex: "Les États-Unis ont accueilli les JO d'été quatre fois : le pays le plus hôte du monde olympique." },
      { cat: 'MOUTARDE', q: "Quel sport fut inventé pour garder la forme d'officiers britanniques en Inde ?", opts: ["Le badminton", "Le polo", "Le cricket", "Le squash, inventé dans une prison de Londres en réalité"], a: 0, ex: "Le badminton descend du « poona », jeu d'officiers britanniques en Inde, adapté avec raquettes et volant de plumes." },
      { cat: 'MAYO', q: "Quel sport de raquette est né dans une prison de Londres ?", opts: ["Le squash", "Le tennis", "Le ping-pong", "Le padel"], a: 0, ex: "Le squash est né dans la prison de Fleet à Londres : les détenus raquetaient une balle contre les murs — d'où ses frontons." },
      { cat: 'KETCHUP', q: "Combien de joueurs composent une équipe de volley-ball sur le terrain ?", opts: ["Six", "Cinq", "Sept", "Autant que de serveurs disponibles"], a: 0, ex: "Six joueurs par équipe : trois devant, trois derrière — et le ballon ne doit jamais toucher le sol." },
      { cat: 'MOUTARDE', q: "Quel sport se joue à 15 contre 15 avec un ballon ovale ?", opts: ["Le rugby à XV", "Le football américain", "Le football gaélique", "Le handball"], a: 0, ex: "Le rugby à XV aligne quinze joueurs par camp : la mêlée, la charnière, l'ovalie — un ballon ovale pour un sport entier." },
      { cat: 'MAYO', q: "Quel pays a remporté le plus de Coupes du monde de football ?", opts: ["Le Brésil", "L'Allemagne", "L'Italie", "La France, on y croit"], a: 0, ex: "Le Brésil compte cinq Coupes du monde (1958, 1962, 1970, 1994, 2002) : la seule nation présente à toutes les phases finales." }
   ];
   /* Fournée manuscrite n°10 (4 choix). */
   const BURGER_QUIZ10 = [
      { cat: 'KETCHUP', q: "Quel film a remporté le plus d'Oscars ?", opts: ["Titanic, Ben-Hur et Le Seigneur des anneaux, à égalité avec 11", "Star Wars", "Gone with the Wind seul", "Les Bronzés font du ski"], a: 0, ex: "Trois films détiennent 11 Oscars chacun : Ben-Hur (1959), Titanic (1997) et Le Seigneur des anneaux : le Retour du roi (2003)." },
      { cat: 'MOUTARDE', q: "Quel studio a sorti le premier long-métrage entièrement en images de synthèse ?", opts: ["Pixar, avec Toy Story", "DreamWorks", "Disney", "Studio Ghibli"], a: 0, ex: "Pixar ouvre la voie en 1995 avec Toy Story : le premier long-métrage entièrement en images de synthèse — un pari jugé fou à l'époque." },
      { cat: 'MAYO', q: "Quelle chanson a été la première à dépasser le milliard d'écoutes sur Spotify ?", opts: ["Shape of You, d'Ed Sheeran", "Despacito", "Uptown Funk", "Baby Shark"], a: 0, ex: "Shape of You d'Ed Sheeran a été la première chanson à passer le milliard d'écoutes sur Spotify, en 2018." },
      { cat: 'KETCHUP', q: "Qui a composé La Quinte Symphonie, dite « du Destin » ?", opts: ["Beethoven", "Mozart", "Bach", "Debussy"], a: 0, ex: "Beethoven compose la Cinquième en 1808 : ses quatre notes d'ouverture — ta-ta-ta-taa — sont les plus célèbres de l'histoire de la musique." },
      { cat: 'MOUTARDE', q: "Combien de symphonies Beethoven a-t-il composées ?", opts: ["Neuf", "Cinq", "Douze", "Autant que de saisons"], a: 0, ex: "Neuf symphonies, dont la Neuvième avec l'Ode à la joie — devenue l'hymne européen, chantée par un sourd." },
      { cat: 'MAYO', q: "Quel compositeur écrivait-il encore de la musique une fois devenu sourd ?", opts: ["Beethoven", "Chopin", "Haydn", "Rossini"], a: 0, ex: "Beethoven, devenu complètement sourd, composait en « entendant » dans sa tête : il a dirigé la Neuvième sans rien entendre du public — jusqu'aux applaudissements qu'il ne vit pas." },
      { cat: 'KETCHUP', q: "Quel instrument mesure plus de 10 mètres de haut ?", opts: ["L'orgue", "Le piano à queue", "La harpe de concert", "Le tuba géant de la fanfare"], a: 0, ex: "Un grand orgue peut dépasser 10 m de haut et des milliers de tuyaux : un orchestre entier actionné par dix doigts, deux pieds et un souffle d'air." },
      { cat: 'MOUTARDE', q: "Quel groupe britannique détient le record de ventes d'albums ?", opts: ["Les Beatles", "Les Rolling Stones", "Queen", "Les Spice Girls"], a: 0, ex: "Les Beatles restent le groupe le plus vendeur de l'histoire : environ 600 millions d'albums, et un disque par étape de leur carrière." },
      { cat: 'MAYO', q: "Quel chanteur est surnommé « The King of Pop » ?", opts: ["Michael Jackson", "Elvis Presley", "Prince", "James Brown"], a: 0, ex: "Michael Jackson, couronné King of Pop avec Thriller : l'album le plus vendu de tous les temps et le moonwalk en prime." },
      { cat: 'KETCHUP', q: "Quel festival de musique rassemble plus de 200 000 festivaliers en Belgique ?", opts: ["Tomorrowland", "Rock en Seine", "Glastonbury", "Le Printemps de Bourges"], a: 0, ex: "Tomorrowland réunit plus de 200 000 festivaliers chaque été à Boom, en Belgique : le plus grand rassemblement électro du monde." },
      { cat: 'MOUTARDE', q: "Quel genre musical est né à La Nouvelle-Orléans au début du XXe siècle ?", opts: ["Le jazz", "Le blues rock", "Le country", "Le reggae"], a: 0, ex: "Le jazz naît à La Nouvelle-Orléans au début du XXe siècle : blues, ragtime et fanfares mêlés dans les rues du port." },
      { cat: 'MAYO', q: "Quel compositeur français a écrit « Bolero », l'œuvre la plus jouée au monde ?", opts: ["Maurice Ravel", "Camille Saint-Saëns", "Erik Satie", "Hector Berlioz"], a: 0, ex: "Maurice Ravel compose le Bolero en 1928 : un thème unique, répété et grossissant jusqu'au final — l'œuvre orchestrale la plus jouée au monde." },
      { cat: 'KETCHUP', q: "Quel réalisateur français a inventé le cinéma de fiction à trucages ?", opts: ["Georges Méliès", "Les frères Lumière", "Jean Renoir", "Jacques Tati"], a: 0, ex: "Georges Méliès, magicien devenu cinéaste, invente les trucages dès 1896 : disparitions, substitutions et un obus dans l'œil de la Lune — le Voyage dans la lune (1902)." },
      { cat: 'MOUTARDE', q: "Quel film français détient le record d'entrées en France ?", opts: ["Bienvenue chez les Ch'tis", "Intouchables", "Le Grand Bleu", "La Grande Vadrouille"], a: 0, ex: "Bienvenue chez les Ch'tis (2008) dépasse 20 millions d'entrées : le record absolu du box-office français, devant La Grande Vadrouille." },
      { cat: 'MAYO', q: "Quelle actrice française est devenue la muse de la Nouvelle Vague ?", opts: ["Jeanne Moreau", "Brigitte Bardot", "Catherine Deneuve", "Anna Karina"], a: 0, ex: "Jeanne Moreau, muse de la Nouvelle Vague, incarne Jules et Jim de Truffaut : le visage du cinéma français moderne." },
      { cat: 'KETCHUP', q: "En quelle année sort le premier Star Wars au cinéma ?", opts: ["1977", "1972", "1983", "1980"], a: 0, ex: "Star Wars sort en mai 1977 : personne n'attend le phénomène — la science-fiction ne s'en remet pas, ni le box-office." },
      { cat: 'MOUTARDE', q: "Quel personnage a reçu la toute première étoile du Walk of Fame en 1978 ?", opts: ["Mickey Mouse", "Marilyn Monroe", "Charlie Chaplin", "Hollywood en personne"], a: 0, ex: "La toute première étoile du Walk of Fame est attribuée à Mickey Mouse en 1978, pour ses 50 ans : le rongeur précède toutes les stars." },
      { cat: 'MAYO', q: "Quel film d'animation de Pixar parle d'un vieux ballon et d'un petit garçon scout ?", opts: ["Là-haut", "WALL-E", "Vice-versa", "Coco"], a: 0, ex: "Là-haut (2009) : les premières minutes muettes de Carl et Ellie sont jugées parmi les plus belles scènes du cinéma d'animation." },
      { cat: 'KETCHUP', q: "Quel film de 1982 a été pionnier des scènes générées par ordinateur ?", opts: ["Tron", "Blade Runner", "E.T.", "Le Rossignol électronique"], a: 0, ex: "Tron (1982) est un pionnier : ses scènes d'ordinateur, longtemps jugées « tricheuses », ont même été refusées d'un prix d'effets spéciaux... à cause de leur avance." },
      { cat: 'MOUTARDE', q: "Quel film d'Hitchcock se déroule presque entièrement depuis une seule fenêtre ?", opts: ["Fenêtre sur cour", "Psychose", "Vertigo", "Les Oiseaux"], a: 0, ex: "Fenêtre sur cour (1954) : Hitchcock enferme James Stewart derrière une fenêtre — un thriller entier regardé depuis un fauteuil." },
      { cat: 'MAYO', q: "Quelle série animée détient le record de saisons d'une série américaine primetime ?", opts: ["Les Simpson", "South Park", "Family Guy", "Les Griffin"], a: 0, ex: "Les Simpson dépassent 35 saisons : la série primetime la plus longue de l'histoire de la télévision américaine." },
      { cat: 'KETCHUP', q: "Qui fut le premier empereur romain ?", opts: ["Auguste", "Jules César", "Néron", "Caligula"], a: 0, ex: "Auguste, héritier de César, devient le premier empereur romain en 27 av. J.-C. : il règne 40 ans et apporte la paix romaine." },
      { cat: 'MOUTARDE', q: "Quelle langue parlait Jules César au quotidien ?", opts: ["Le latin", "Le grec ancien", "L'étrusque", "Le français, forcément"], a: 0, ex: "César parlait latin au quotidien : la langue de Rome, que les Gaulois commençaient à baragouiner à leur tour." },
      { cat: 'MAYO', q: "En quelle année la chute de l'Empire romain d'Occident a-t-elle eu lieu ?", opts: ["476", "1492", "1453", "800"], a: 0, ex: "En 476, le dernier empereur d'Occident est déposé : l'Empire romain d'Occident s'effondre — l'Est, lui, tiendra encore mille ans." },
      { cat: 'KETCHUP', q: "Qui a construit la première pyramide d'Égypte ?", opts: ["L'architecte Imhotep, pour Djéser", "Khéops lui-même", "Un esclave anonyme", "Cléopâtre"], a: 0, ex: "Vers 2650 av. J.-C., Imhotep érige la pyramide à degrés de Djéser : la première, et le premier architecte dont le nom ait survécu." },
      { cat: 'MOUTARDE', q: "Combien de temps la construction de la grande pyramide de Khéops a-t-elle pris ?", opts: ["Environ 20 ans", "Environ 2 ans", "Environ 100 ans", "Un week-end bien organisé"], a: 0, ex: "La grande pyramide de Khéops a pris une vingtaine d'années, avec des dizaines de milliers d'ouvriers — rémunérés, nourris, et non des esclaves comme la légende le disait." },
      { cat: 'MAYO', q: "Quel roi de France a été surnommé « le Roi-Soleil » ?", opts: ["Louis XIV", "Louis XVI", "Henri IV", "François Ier"], a: 0, ex: "Louis XIV, le Roi-Soleil, règne 72 ans : le record absolu de longévité sur un trône européen." },
      { cat: 'KETCHUP', q: "Quel événement a déclenché la Révolution française en 1789 ?", opts: ["La prise de la Bastille, le 14 juillet", "La marche sur Versailles", "La fuite du roi", "Une mauvaise récolte de blé"], a: 0, ex: "Le 14 juillet 1789, la prise de la Bastille : une prison quasi vide, mais un symbole énorme — la Révolution est lancée." },
      { cat: 'MOUTARDE', q: "Qui était la reine de France guillotinée en 1793 ?", opts: ["Marie-Antoinette", "Marie de Médicis", "Anne d'Autriche", "Catherine de Médicis"], a: 0, ex: "Marie-Antoinette, reine guillotinée en 1793 : son « Qu'ils mangent de la brioche » est une légende — elle ne l'a jamais dit." },
      { cat: 'MAYO', q: "Quel général a été couronné empereur des Français en 1804 ?", opts: ["Napoléon Bonaparte", "Louis XVIII", "Charles de Gaulle", "Joachim Murat"], a: 0, ex: "Napoléon se couronne lui-même empereur en 1804 à Notre-Dame : il prend la couronne des mains du pape pour la poser seul sur sa tête." },
      { cat: 'KETCHUP', q: "Quelle bataille de 1815 a marqué la fin définitive de l'Empire napoléonien ?", opts: ["Waterloo", "Austerlitz", "Iéna", "Wagram"], a: 0, ex: "Waterloo, le 18 juin 1815 : la défaite finale de Napoléon face à Wellington et Blücher — les Cent-Jours s'achèvent à Sainte-Hélène." },
      { cat: 'MOUTARDE', q: "Qui a inventé l'écriture hiéroglyphique déchiffrée grâce à la pierre de Rosette ?", opts: ["Les Égyptiens anciens, déchiffrés par Champollion", "Les Grecs", "Les Romains", "Les Perses"], a: 0, ex: "Les hiéroglyphes égyptiens, déchiffrés par Champollion en 1822 grâce à la pierre de Rosette : le même texte en trois écritures — la clé de tout." },
      { cat: 'MAYO', q: "Quel navigateur a bouclé le premier tour du monde ?", opts: ["L'équipage de Magellan, achevé par Elcano", "Christophe Colomb", "Vasco de Gama", "James Cook"], a: 0, ex: "L'expédition Magellan part en 1519 ; Magellan y laisse la vie, et c'est Juan Sebastián Elcano qui ramène le dernier navire en 1522 : le premier tour du monde." },
      { cat: 'KETCHUP', q: "Quel roi d'Angleterre a eu six épouses ?", opts: ["Henry VIII", "Édouard VI", "Richard III", "George III"], a: 0, ex: "Henry VIII a eu six épouses : deux divorces, deux exécutions, une morte en couches, une survivante — et une religion nationale refondée au passage." },
      { cat: 'MOUTARDE', q: "Quel roi a été condamné à mort et exécuté en Angleterre en 1649 ?", opts: ["Charles Ier", "Charles II", "Jacques II", "Guillaume III"], a: 0, ex: "Charles Ier, jugé et exécuté en 1649 : un roi décapité sur ordre de son propre Parlement — une première qui a fait basculer l'Europe." },
      { cat: 'MAYO', q: "Quel explorateur a atteint le pôle Sud en premier en 1911 ?", opts: ["Roald Amundsen", "Robert Falcon Scott", "Ernest Shackleton", "Fridtjof Nansen"], a: 0, ex: "Roald Amundsen atteint le pôle Sud le 14 décembre 1911, un mois avant Scott : les chiens de traineau norvégiens ont battu les poneys anglais." },
      { cat: 'KETCHUP', q: "Quel homme politique a prononcé « Je vous ai compris » ?", opts: ["Le général de Gaulle, en 1958", "Georges Clemenceau", "Léon Blum", "Pierre Mendès France"], a: 0, ex: "Le général de Gaulle lance son « Je vous ai compris » à Alger le 4 juin 1958 : une phrase historique — et historiquement discutée depuis." },
      { cat: 'MOUTARDE', q: "Quel mur est tombé en 1989 ?", opts: ["Le mur de Berlin", "La muraille de Chine", "Le mur des Lamentations", "Un mur de soutènement"], a: 0, ex: "Le mur de Berlin tombe le 9 novembre 1989 : des guetteurs hésitants ouvrent les points de passage — et l'Europe se recoud en une nuit." },
      { cat: 'MAYO', q: "Quel pays a inventé le papier ?", opts: ["La Chine", "L'Égypte", "La Grèce", "La France"], a: 0, ex: "La Chine fabrique le papier dès le IIe siècle : le secret gardé des siècles avant de voyager vers le monde arabe puis l'Europe." },
      { cat: 'KETCHUP', q: "Quelle civilisation a inventé l'écriture cunéiforme ?", opts: ["Les Sumériens", "Les Égyptiens", "Les Mayas", "Les Vikings"], a: 0, ex: "Les Sumériens inventent le cunéiforme vers 3400 av. J.-C., en Mésopotamie : des clous imprimés dans l'argile — la plus vieille écriture connue." },
      { cat: 'MOUTARDE', q: "Quel peuple navigateur a atteint l'Amérique vers l'an 1000 ?", opts: ["Les Vikings, avec Leif Erikson", "Christophe Colomb en personne", "Les Phéniciens", "Les Polynésiens"], a: 0, ex: "Vers l'an 1000, Leif Erikson atteint l'Amérique — près de cinq siècles avant Christophe Colomb : Vinland, dans le Canada d'aujourd'hui." },
      { cat: 'MAYO', q: "Quel empereur a christianisé l'Empire romain ?", opts: ["Constantin, avec l'édit de Milan", "Néron", "Trajan", "Marc Aurèle"], a: 0, ex: "En 313, l'édit de Milan accorde la liberté de culte : Constantin convertit l'Empire romain en douceur au christianisme — un tournant de l'histoire mondiale." }
   ];
   /* Fournée manuscrite n°11 (4 choix). */
   const BURGER_QUIZ11 = [
      { cat: 'KETCHUP', q: "Quelle est la vitesse du vent dans un ouragan de catégorie 5 ?", opts: ["Plus de 250 km/h", "Environ 120 km/h", "Environ 80 km/h", "Celle d'un cycliste pressé"], a: 0, ex: "Un ouragan de catégorie 5 souffle à plus de 250 kilomètres-heure : les toits partent entiers et les murs porteurs cèdent." },
      { cat: 'MOUTARDE', q: "Quelle est la différence entre un typhon et un ouragan ?", opts: ["Seulement leur zone géographique", "Leur vitesse de vent", "Leur forme ronde", "Leur couleur sur les cartes"], a: 0, ex: "Typhon, ouragan, cyclone : c'est le même phénomène — seul le bassin change. Pacifique nord-ouest pour le typhon, Atlantique pour l'ouragan." },
      { cat: 'MAYO', q: "Comment s'appelle l'échelle des dégâts des tornades aux États-Unis ?", opts: ["L'échelle de Fujita améliorée", "L'échelle de Richter", "L'échelle de Beaufort", "L'échelle de la machine à laver"], a: 0, ex: "L'échelle de Fujita améliorée (EF0 à EF5) classe les tornades selon leurs dégâts : les vents y sont estimés après coup, sur les ruines." },
      { cat: 'KETCHUP', q: "Quel phénomène lumineux s'observe près des pôles ?", opts: ["Les aurores boréales et australes", "Les arcs-en-ciel de minuit", "Les éclairs froids", "Les brouillards phosphorescents"], a: 0, ex: "Les aurores boréales (nord) et australes (sud) ondulent près des pôles : des rideaux de lumière verte, rose ou violette." },
      { cat: 'MOUTARDE', q: "Qu'est-ce qui provoque les aurores polaires ?", opts: ["Des particules solaires excitant l'atmosphère", "La Lune qui frotte le ciel", "Des éclairs très lents", "La glace qui brille la nuit"], a: 0, ex: "Le Soleil envoie des particules chargées : en heurtant l'atmosphère polaire, elles excitent l'oxygène et l'azote — qui luisent en guise de décharge." },
      { cat: 'MAYO', q: "À quelle altitude se forment les nuages de type cumulonimbus, portes d'orages ?", opts: ["De 500 m jusqu'à plus de 12 km de haut", "Toujours à 100 m du sol", "Au-delà de 50 km", "Ils se posent sur les toits"], a: 0, ex: "Le cumulonimbus s'étage de 500 m à plus de 12 km : la tour d'orage qui coiffe l'horizon d'une enclume de glace." },
      { cat: 'KETCHUP', q: "Combien de fois la foudre frappe-t-elle la Terre chaque seconde en moyenne ?", opts: ["Environ 100 fois", "Environ 3 fois", "Une fois par minute", "Une fois par an, très précisément"], a: 0, ex: "Environ 100 éclairs frappent la Terre chaque seconde : des dizaines d'orages permanents brassent la planète en permanence." },
      { cat: 'MOUTARDE', q: "Quel est l'éclair le plus chaud jamais mesuré ?", opts: ["Environ 30 000°C, cinq fois la surface du Soleil", "500°C", "2 000°C", "L'équivalent d'un barbecue familial"], a: 0, ex: "Un canal d'éclair atteint environ 30 000 °C : cinq fois la surface du Soleil — l'air explose en tonnerre de chaleur." },
      { cat: 'MAYO', q: "Comment les Anglais surnomment-ils la pluie qui tombe d'un ciel dégagé ?", opts: ["Rain of monkeys, la pluie de singes", "Ghost rain, la pluie fantôme", "Sun shower, l'averse de soleil", "Sky leak, la fuite du ciel"], a: 0, ex: "« Monkey rain » — la pluie de singes : la pluie qui tombe d'un ciel dégagé, un soleil d'averse typiquement anglais." },
      { cat: 'KETCHUP', q: "Quel vent chaud descend des Alpes et fait fondre la neige en quelques heures ?", opts: ["Le foehn", "Le mistral", "La bise", "Le sirocco"], a: 0, ex: "Le foehn descend les Alpes en se réchauffant : il peut faire fondre un mètre de neige en quelques heures — et passer pour donner migraine." },
      { cat: 'MOUTARDE', q: "Quel vent froid du nord-ouest descend la vallée du Rhône ?", opts: ["Le mistral", "Le foehn", "Le chamsin", "L'harmattan"], a: 0, ex: "Le mistral descend la vallée du Rhône : un vent froid du nord-ouest qui assèche, dégage le ciel et sculpte les cyprès de Provence." },
      { cat: 'MAYO', q: "Quelle est la température la plus basse jamais mesurée sur Terre ?", opts: ["-89,2°C en Antarctique", "-50°C en Sibérie", "-120°C au sommet de l'Everest", "-12°C à Lille en hiver"], a: 0, ex: "-89,2 °C mesurés à la station Vostok en 1983 : le record absolu de froid sur Terre." },
      { cat: 'KETCHUP', q: "Quelle mer a perdu plus de 80% de sa surface depuis 1960 ?", opts: ["La mer d'Aral", "La mer Caspienne", "La mer Morte", "La mer de Barents"], a: 0, ex: "La mer d'Aral a perdu plus de 80 % de sa surface depuis 1960 : les fleuves qui l'alimentaient ont été détournés pour l'irrigation du coton." },
      { cat: 'MOUTARDE', q: "Combien de temps dure le cycle complet d'El Niño ?", opts: ["Deux à sept ans entre deux épisodes", "Six mois pile", "Tous les ans, à la même date", "Chaque décennie"], a: 0, ex: "El Niño revient tous les deux à sept ans : le réchauffement du Pacifique équatorial dérègle les pluies du monde entier." },
      { cat: 'MAYO', q: "Quelle couche de l'atmosphère nous protège-t-elle des rayons UV ?", opts: ["La couche d'ozone", "La couche de nuages", "La thermosphère", "La couche de pollution"], a: 0, ex: "La couche d'ozone filtre les UV : le trou découvert en 1985 a déclenché le protocole de Montréal — un des rares traités écologiques qui a marché." },
      { cat: 'KETCHUP', q: "Comment appelle-t-on un petit tourbillon de poussière dans un champ en été ?", opts: ["Un diable de poussière", "Une tornade naine", "Un pantomètre", "Un tourbillon familial"], a: 0, ex: "Le diable de poussière : une colonne d'air chaud qui s'élève en tournoyant sur un champ surchauffé — sans nuage, sans orage." },
      { cat: 'MOUTARDE', q: "Quelle pierre peut flotter sur l'eau et vient des volcans ?", opts: ["La pierre ponce", "Le granit", "Le marbre", "La craie"], a: 0, ex: "La pierre ponce est une lave solidifiée pleine de bulles : si légère qu'elle flotte — la seule pierre qui nage." },
      { cat: 'MAYO', q: "Quel geyser américain jaillit en moyenne toutes les 90 minutes ?", opts: ["Old Faithful, à Yellowstone", "Le geyser d'Islande", "La Grande Fontaine du Japon", "Le puits artésien de Paris"], a: 0, ex: "Old Faithful, à Yellowstone, jaillit toutes les 90 minutes en moyenne : une ponctualité de géothermie qui a fait sa célébrité mondiale." },
      { cat: 'KETCHUP', q: "Quelle est l'origine des tsunamis ?", opts: ["Des séismes ou glissements sous-marins", "Les marées de tempête", "Les baleines qui plongent trop fort", "Le vent sur la pleine mer"], a: 0, ex: "Les tsunamis naissent de séismes ou de glissements sous-marins : la colonne d'eau entière se soulève, pas seulement la surface." },
      { cat: 'MOUTARDE', q: "En pleine mer, combien de temps met un tsunami à traverser le Pacifique ?", opts: ["Plusieurs heures, jusqu'à une journée", "Quelques minutes", "Une semaine", "Le temps d'un café"], a: 0, ex: "En pleine mer, un tsunami file à la vitesse d'un avion : le Pacifique se traverse en une dizaine d'heures — mais la vague y est basse et inaperçue." },
      { cat: 'MAYO', q: "Comment appelle-t-on les grosses vagues scélérates plus hautes que 20 mètres ?", opts: ["Les vagues scélérates", "Les vagues polies", "Les montagnes bleues", "Les rouleaux géants"], a: 0, ex: "Les vagues scélérates surgissent sans prévenir : des murs de plus de 20 mètres signalés depuis toujours par les marins, longtemps niés par la science." },
      { cat: 'KETCHUP', q: "Quel mot français désigne un gel matinal qui brûle les cultures ?", opts: ["Le gel blanc", "Le givre noir", "Le frimas", "La gelée de terre"], a: 0, ex: "Le gel blanc : un gel matinal qui brûle les cultures sans givre visible — l'humidité gèle directement dans la plante." },
      { cat: 'MOUTARDE', q: "Quel mot anglais désigne la chaleur écrasante de fin d'été ?", opts: ["Heatwave", "Cold snap", "Drizzle", "Sleet"], a: 0, ex: "« Heatwave », la vague de chaleur : l'anglais a un mot pour la chaleur écrasante de fin d'été, avec son lot de records." },
      { cat: 'MAYO', q: "Quel mot français n'a pas d'équivalent direct et signifie « l'esprit de l'escalier » ?", opts: ["L'esprit de l'escalier", "Le spleen", "La montée de lait", "Le je-ne-sais-quoi"], a: 0, ex: "L'esprit de l'escalier : la répartie parfaite qui vient une fois la conversation terminée — un des rares mots sans équivalent." },
      { cat: 'KETCHUP', q: "Quel mot du vocabulaire de la météo désigne la transition entre le jour et la nuit ?", opts: ["Le crépuscule", "Le déphasage", "L'interstice", "Le demi-jour"], a: 0, ex: "Le crépuscule : la transition entre le jour et la nuit, du latin « crépusculum » — l'heure entre chien et loup." },
      { cat: 'MOUTARDE', q: "Quel mot français vient de l'italien et désigne un ouragan de sable saharien ?", opts: ["Le sirocco", "Le simoun", "Le khamsin", "Le levant"], a: 0, ex: "Le sirocco, venu de l'italien, charge l'air de poussière saharienne : il traverse la Méditerranée et dépose un voile orange sur les voitures." },
      { cat: 'MAYO', q: "D'où vient le mot « météo » ?", opts: ["Du grec « météora », les choses en l'air", "Du latin « metus », la peur du vent", "Du nom d'un dieu grec", "D'une abréviation de métropole"], a: 0, ex: "« Météo » vient du grec « météora », les choses en l'air : la science de ce qui flotte au-dessus de nos têtes." },
      { cat: 'KETCHUP', q: "Quel mot désigne la peur irraisonnée des araignées ?", opts: ["L'arachnophobie", "L'ophiophobie", "L'acrophobie", "La claustrophobie"], a: 0, ex: "L'arachnophobie : la peur irraisonnée des araignées — l'une des phobies les plus répandues." },
      { cat: 'MOUTARDE', q: "Quel mot passe pour le plus long des dictionnaires français actuels ?", opts: ["Anticonstitutionnellement", "Intergouvernementalisation", "Décontractionnalisation", "Sérendipité"], a: 0, ex: "Anticonstitutionnellement : 25 lettres, le plus long mot des dictionnaires français — un classique de dictée." },
      { cat: 'MAYO', q: "Que signifie l'expression « tirer le diable par la queue » ?", opts: ["Avoir des difficultés d'argent", "Réveiller quelqu'un trop tôt", "Partir en voyage à l'improviste", "Blaguer lourdement"], a: 0, ex: "Tirer le diable par la queue : avoir des difficultés d'argent, joindre les deux bouts — le diable étant le créancier." },
      { cat: 'KETCHUP', q: "Que veut dire « poser un lapin » au XVIIIe siècle, à l'origine ?", opts: ["Ne pas venir à un rendez-vous", "Vendre un animal imaginaire", "Se moquer poliment", "Dormir très tôt"], a: 0, ex: "« Poser un lapin » signifiait au XVIIIe siècle ne pas venir à un rendez-vous : le lapin n'est jamais passé par là." },
      { cat: 'MOUTARDE', q: "D'où vient le mot « restaurant » ?", opts: ["Des « restaurants », bouillons fortifiants servis à Paris au XVIIIe siècle", "Du latin « restare », rester à table", "Du nom d'un cuisinier italien", "De la station de ski éponyme"], a: 0, ex: "Les « restaurants » étaient des bouillons fortifiants servis à Paris au XVIIIe siècle : le mot s'est fixé sur la maison qui les servait." },
      { cat: 'MAYO', q: "De quels deux mots anglais le mot « smog » est-il formé ?", opts: ["Smoke et fog, fumée et brouillard", "Snow et fog", "Smell et fog", "Smoke et bog"], a: 0, ex: "« Smog » marie « smoke » et « fog », la fumée et le brouillard : un mot-valise né du Londres industriel." },
      { cat: 'KETCHUP', q: "Quelle langue compte le plus de mots selon les dictionnaires ?", opts: ["L'anglais, avec plus de 200 000 entrées", "Le français", "Le chinois mandarin", "L'allemand"], a: 0, ex: "L'anglais dépasse 200 000 entrées au dictionnaire : le plus riche vocabulaire enregistré, gros absorbeur de mots étrangers." },
      { cat: 'MOUTARDE', q: "Combien de langues parle environ la moitié du monde ?", opts: ["Environ 7 000 langues vivantes au total", "Environ 500", "Environ 100", "Une seule, l'anglais"], a: 0, ex: "Environ 7 000 langues vivantes subsistent : mais la moitié du monde parle l'une des vingt plus répandues — une langue disparaît tous les quinze jours." },
      { cat: 'MAYO', q: "Quelle langue ne s'écrit pas avec des lettres, mais avec des milliers de signaux-symboles ?", opts: ["Le chinois mandarin", "Le coréen", "Le grec moderne", "Le hébreu"], a: 0, ex: "Le chinois s'écrit avec des milliers de caractères : connaître 3 000 signes suffit à lire le quotidien." },
      { cat: 'KETCHUP', q: "Quel est l'alphabet le plus court du monde ?", opts: ["Le rotokas, 12 lettres, en Papouasie", "Le latin", "L'alphabet morse", "L'elfique"], a: 0, ex: "Le rotokas, en Papouasie-Nouvelle-Guinée, n'a que 12 lettres : l'alphabet le plus court du monde." },
      { cat: 'MOUTARDE', q: "Quelle langue construite a été créée au XIXe siècle pour favoriser la paix entre les peuples ?", opts: ["L'espéranto", "Le klingon", "Le volapük", "Le solrésol"], a: 0, ex: "L'espéranto, créé en 1887 par Zamenhof : une langue neutre censée apaiser les conflits — encore parlée par des centaines de milliers de personnes." },
      { cat: 'MAYO', q: "Quel mot allemand célèbre désigne la joie devant le malheur d'autrui ?", opts: ["Schadenfreude", "Zeitgeist", "Wanderlust", "Kummerspeck"], a: 0, ex: "La Schadenfreude : la joie devant le malheur d'autrui — un mot allemand si précis que toutes les langues l'empruntent." },
      { cat: 'KETCHUP', q: "Que désigne le mot japonais « shinrin-yoku » ?", opts: ["Le bain de forêt, se ressourcer parmi les arbres", "La sieste au bureau", "L'art du thé vert", "La course du matin"], a: 0, ex: "« Shinrin-yoku », le bain de forêt : se ressourcer parmi les arbres — une pratique japonaise devenue prescription médicale." },
      { cat: 'MOUTARDE', q: "Quel mot français désigne le vent du large qui souffle l'après-midi ?", opts: ["La brise thermique", "Le grain", "Le rafalis", "Le courant-jet"], a: 0, ex: "La brise thermique : le vent du large qui se lève l'après-midi, quand la terre chauffée aspire l'air marin." },
      { cat: 'MAYO', q: "Quel mot désigne un orage sec avec beaucoup de vent mais peu de pluie ?", opts: ["Un derecho", "Un heatburst", "Un mistral", "Un anticyclone"], a: 0, ex: "Un derecho : une ligne d'orages secs aux rafales dévastatrices — de l'espagnol « droit », pour ce mur de vent qui fonce tout droit." },
      { cat: 'KETCHUP', q: "Quel est le record de chute de grêle en France pour un seul orage, mesuré en diamètre de grêlon ?", opts: ["Plus de 10 cm de diamètre", "5 cm pile", "2 cm", "La taille d'une balle de ping-pong, maximum"], a: 0, ex: "En France, un grêlon de plus de 10 cm de diamètre a été mesuré : la taille d'un pamplemousse, après l'orage de 2022 dans le Gard." }
   ];
   /* Fournée manuscrite n°12 (4 choix). */
   const BURGER_QUIZ12 = [
      { cat: 'KETCHUP', q: "Quelle est la tour la plus visitée payante du monde ?", opts: ["La tour Eiffel", "Le Empire State Building", "La tour de Tokyo", "La tour de Pise"], a: 0, ex: "La tour Eiffel accueille environ 7 millions de visiteurs payants par an : le monument le plus visité du monde à l'entrée." },
      { cat: 'MOUTARDE', q: "Combien de mètres mesure la tour Eiffel avec ses antennes ?", opts: ["330 mètres", "250 mètres", "500 mètres", "Autant que la fusée d'Ariane"], a: 0, ex: "330 m avec les antennes : la Dame de fer a grandi de quelques mètres au fil des radiodiffusions, sans bouger de place." },
      { cat: 'MAYO', q: "Qui a conçu la tour Eiffel ?", opts: ["Gustave Eiffel, avec ses ingénieurs", "Napoléon III", "Un menuisier du Marais", "Le baron Haussmann"], a: 0, ex: "Conçue par les ingénieurs Koechlin et Nouguier pour l'Exposition de 1889, signée Eiffel : son bureau d'études a tout calculé au millimètre." },
      { cat: 'KETCHUP', q: "Combien de temps la tour Eiffel a-t-elle été la plus haute du monde ?", opts: ["41 ans", "5 ans", "101 ans", "Elle ne l'a jamais été"], a: 0, ex: "41 ans : de 1889 à 1930, date à laquelle le Chrysler Building de New York lui a pris le titre de plus haute tour du monde." },
      { cat: 'MOUTARDE', q: "Pourquoi la tour Eiffel change-t-elle de taille selon les saisons ?", opts: ["Le métal se dilate avec la chaleur, jusqu'à 15 cm", "Le vent la raccourcit", "On la démonte un peu l'hiver", "Les pigeons l'alourdissent"], a: 0, ex: "Le fer se dilate avec la chaleur : en plein été, la tour peut gagner jusqu'à 15 cm et pencher légèrement à l'opposé du Soleil." },
      { cat: 'MAYO', q: "Quelle cathédrale de Paris a brûlé en 2019 puis été rouverte en 2024 ?", opts: ["Notre-Dame", "La Sainte-Chapelle", "Le Sacré-Cœur", "Saint-Sulpice"], a: 0, ex: "Notre-Dame a brûlé en avril 2019 puis rouvert en décembre 2024 : cinq ans de chantier, des artisans et des techniques anciennes remises à l'œuvre." },
      { cat: 'KETCHUP', q: "Quel musée parisien est le plus visité du monde ?", opts: ["Le Louvre", "Le British Museum", "Le Met de New York", "L'Orangerie"], a: 0, ex: "Le Louvre dépasse 8 millions de visiteurs par an : le musée le plus visité du monde, devant le Vatican." },
      { cat: 'MOUTARDE', q: "Combien de marches possède l'escalier du mont Saint-Michel les jours de grand effort ?", opts: ["Environ 350 marches pour gravir l'abbaye", "Environ 100 marches", "Environ 1 000 marches", "Deux, avec un ascenseur"], a: 0, ex: "Environ 350 marches pour gravir le mont Saint-Michel les jours de grand effort : le rocher se gagne à pied, jamais en voiture jusqu'au sommet." },
      { cat: 'MAYO', q: "Quel quartier de Paris abrite les artistes et le Moulin Rouge ?", opts: ["Montmartre", "Le Marais", "Saint-Germain", "Belleville"], a: 0, ex: "Montmartre : la butte des artistes, le Sacré-Cœur et le Moulin Rouge — le village dans Paris, avec sa vigne en prime." },
      { cat: 'KETCHUP', q: "Quel avenue parisienne accueille chaque année la plus grande avenue de défilé du 14 Juillet ?", opts: ["Les Champs-Élysées", "Le boulevard Haussmann", "La rue de Rivoli", "L'avenue Montaigne"], a: 0, ex: "Les Champs-Élysées accueillent le défilé du 14 Juillet : l'avenue la plus française, du Concorde à l'Arc de triomphe." },
      { cat: 'MOUTARDE', q: "Quelle station est la plus haute d'Europe ?", opts: ["Val Thorens, à 2 300 mètres", "Les Deux Alpes", "Tignes", "Avoriaz"], a: 0, ex: "Val Thorens culmine à 2 300 m : la plus haute station de ski d'Europe, au sommet des Trois Vallées." },
      { cat: 'MAYO', q: "Quel château de la Loire compte 426 pièces ?", opts: ["Le château de Chambord", "Le château de Chenonceau", "Le château d'Amboise", "Le château de Cheverny"], a: 0, ex: "Chambord compte 426 pièces et un escalier à double révolution attribué à Léonard de Vinci : le plus vaste château de la Loire." },
      { cat: 'KETCHUP', q: "Qui a construit le château de Versailles en l'agrandissant ?", opts: ["Louis XIV, à partir du pavillon de chasse de son père", "Louis XVI", "Napoléon", "François Ier"], a: 0, ex: "Louis XIV a fait d'un pavillon de chasse le palais du royaume : Versailles et ses jardins, symbole du pouvoir du Roi-Soleil." },
      { cat: 'MOUTARDE', q: "Quelle gare parisienne abrite le plus de quais ?", opts: ["La gare du Nord", "La gare de Lyon", "La gare Montparnasse", "La gare Saint-Lazare"], a: 0, ex: "La gare du Nord est la plus grande de Paris et d'Europe par le trafic : ses quais débordent de voyageurs vers le nord de l'Europe." },
      { cat: 'MAYO', q: "Quel est le réseau de métro le plus fréquenté hors d'Asie ?", opts: ["Le métro de Paris", "Le métro de Moscou", "Le métro de Londres", "Le métro de Madrid"], a: 0, ex: "Le métro de Paris est le réseau le plus fréquenté hors d'Asie : plus de 4 millions de voyages par jour, une station tous les 500 m." },
      { cat: 'KETCHUP', q: "Combien de lignes compte le métro de Paris ?", opts: ["16 lignes", "10 lignes", "22 lignes", "Autant que de fromages AOP"], a: 0, ex: "16 lignes aujourd'hui : la première, Porte de Vincennes-Porte Maillot, a ouvert en 1900 pour l'Exposition universelle." },
      { cat: 'MOUTARDE', q: "Quel pont parisien ornamenté de colonnes et de lampadaires dorés relie les Invalides aux Champs-Élysées ?", opts: ["Le pont Alexandre III", "Le pont Neuf", "Le pont Marie", "Le pont de l'Alma"], a: 0, ex: "Le pont Alexandre-III, ses colonnes et ses lampadaires dorés : la carte postale des Invalides aux Champs-Élysées." },
      { cat: 'MAYO', q: "Quel pont parisien est le plus ancien malgré son nom ?", opts: ["Le pont Neuf", "Le pont Alexandre III", "Le pont au Change", "Le pont de Sully"], a: 0, ex: "Le pont Neuf est le plus ancien de Paris, malgré son nom : achevé en 1607, il fut le premier pont de pierre sans maisons." },
      { cat: 'KETCHUP', q: "Quelle ville française est surnommée « la capitale des Gaules » ?", opts: ["Lyon", "Marseille", "Reims", "Bordeaux"], a: 0, ex: "Lyon, capitale des Gaules : fondée par les Romains à la confluence du Rhône et de la Saône, fière de ses bouchons et de ses traboules." },
      { cat: 'MOUTARDE', q: "Quelle ville française accueille le plus grand port de commerce ?", opts: ["Marseille", "Le Havre", "Calais", "Nantes-Saint-Nazaire"], a: 0, ex: "Marseille, le Grand Port maritime : le premier port de commerce français, ouvert sur la Méditerranée depuis 600 av. J.-C." },
      { cat: 'MAYO', q: "Quelle ville française est connue pour sa fête des lumières chaque décembre ?", opts: ["Lyon", "Nice", "Strasbourg", "Dijon"], a: 0, ex: "La fête des Lumières de Lyon, chaque début décembre : la ville s'illumine en hommage à la Vierge — quatre millions de visiteurs." },
      { cat: 'KETCHUP', q: "Quelle liaison TGV relie Paris à la Côte d'Azur en environ 5 heures ?", opts: ["Paris-Nice", "Paris-Marseille", "Lille-Marseille", "Lyon-Bordeaux"], a: 0, ex: "Le TGV Paris-Nice relie la capitale à la Côte d'Azur en environ 5 heures : de la gare de Lyon jusqu'aux palmiers de la Méditerranée." },
      { cat: 'MOUTARDE', q: "À quelle vitesse roule un TGV en service commercial ?", opts: ["Jusqu'à 320 km/h", "Jusqu'à 200 km/h", "Jusqu'à 500 km/h", "À la vitesse d'un vélo électrique débridé"], a: 0, ex: "Le TGV roule jusqu'à 320 kilomètres-heure en service commercial : l'un des plus rapides du monde en exploitation quotidienne." },
      { cat: 'MAYO', q: "Quel record de vitesse sur rail un TGV a-t-il établi en 2007 ?", opts: ["574,8 km/h", "420 km/h", "610 km/h", "300 km/h tout rond"], a: 0, ex: "Le 3 avril 2007, un TGV a pulvérisé le record du monde sur rail : 574,8 kilomètres-heure — une rame spéciale lancée sur la ligne Est." },
      { cat: 'KETCHUP', q: "Quel tunnel relie la France à l'Angleterre sous la mer ?", opts: ["Le tunnel sous la Manche", "Le tunnel du Mont-Blanc", "Le tunnel du Fréjus", "Le tunnel de Cerisay"], a: 0, ex: "Le tunnel sous la Manche, ouvert en 1994 : 50,5 km sous la mer, dont 38 sous le fond — le plus long tunnel sous-marin du monde." },
      { cat: 'MOUTARDE', q: "Combien de temps met l'Eurostar Paris-Londres en théorie ?", opts: ["Environ 2 heures 20", "Environ 5 heures", "Environ 45 minutes", "Une journée de bateau"], a: 0, ex: "L'Eurostar Paris-Londres met environ 2 h 20 : le cœur de la City à deux heures vingt du Marais, sans quitter le sol européen." },
      { cat: 'MAYO', q: "Quel train de nuit français relie Paris aux Alpes pour les skieurs ?", opts: ["Le train de nuit Paris-Briançon", "Le TGV des neiges du dimanche soir", "Le snowtrain", "L'intercité des pistes"], a: 0, ex: "Le train de nuit Paris-Briançon descend les skieurs vers les Alpes : couchettes, chalets et stations au réveil." },
      { cat: 'KETCHUP', q: "Quel pays a le premier réseau ferroviaire à grande vitesse au monde ?", opts: ["La Chine", "Le Japon", "La France", "L'Allemagne"], a: 0, ex: "La Chine possède le premier réseau grande vitesse du monde : plus de 45 000 km de lignes — plus que le reste de la planète." },
      { cat: 'MOUTARDE', q: "Quel train japonais est célèbre pour sa ponctualité à la seconde ?", opts: ["Le Shinkansen", "Le maglev de Shanghai", "Le KTX coréen", "Le train de banlieue de Tokyo"], a: 0, ex: "Le Shinkansen japonais est ponctuel à la moyenne de quelques secondes de retard : le train qu'on prend pour donner l'heure." },
      { cat: 'MAYO', q: "Quel type de train flotte au-dessus des rails grâce au magnétisme ?", opts: ["Le maglev", "Le monorail", "Le funiculaire", "Le train à crémaillère"], a: 0, ex: "Le maglev flotte sur un coussin magnétique : sans contact avec le rail, il détient le record de vitesse en service — 430 kilomètres-heure à Shanghai." },
      { cat: 'KETCHUP', q: "Quelle est la plus longue ligne aérienne sans escale commerciale ?", opts: ["New York-Singapore, environ 15 300 km", "Paris-Los Angeles", "Londres-Sydney", "Tokyo-Paris"], a: 0, ex: "New York-Singapore, environ 15 300 km : la plus longue liaison sans escale, près de 19 heures dans un avion." },
      { cat: 'MOUTARDE', q: "À quelle altitude volent les avions de ligne ?", opts: ["Environ 10 000 mètres", "Environ 1 000 mètres", "Environ 50 000 mètres", "Juste au-dessus des nuages, en regardant"], a: 0, ex: "Les avions de ligne croisent vers 10 000 m : au-dessus de la météo, là où l'air est fin mais les réacteurs efficaces." },
      { cat: 'MAYO', q: "Quel avion peut contenir plus de 850 passagers ?", opts: ["L'Airbus A380", "Le Boeing 747", "Le Concorde", "L'A320"], a: 0, ex: "L'Airbus A380 peut embarquer plus de 850 passagers : le plus gros avion de ligne du monde, deux ponts complets sur toute la longueur." },
      { cat: 'KETCHUP', q: "Quel avion supersonique parisien a été retiré du service en 2003 ?", opts: ["Le Concorde", "Le Caravelle", "Le Mirage", "L'A380"], a: 0, ex: "Le Concorde, supersonique franco-britannique, a été retiré en 2003 : Paris-New York en 3 h 30, plus vite que le soleil ne semble tourner." },
      { cat: 'MOUTARDE', q: "Combien de temps mettait le Concorde Paris-New York ?", opts: ["Environ 3 heures 30", "Environ 8 heures", "Environ 1 heure", "12 heures avec le vent"], a: 0, ex: "Paris-New York en environ 3 h 30 : le Concorde volait à Mach 2, deux fois la vitesse du son — à 18 km d'altitude." },
      { cat: 'MAYO', q: "Quel paquebot compte parmi les plus grands navires de croisière du monde ?", opts: ["Le Harmony of the Seas", "Le Queen Mary 2", "Le Titanic", "Le Saint-Michel III"], a: 0, ex: "Le Harmony of the Seas compte parmi les plus grands paquebots du monde : 362 m de long, une ville flottante de 6 000 passagers." },
      { cat: 'KETCHUP', q: "Quel canal français relie la Méditerranée à l'Atlantique ?", opts: ["Le canal du Midi", "Le canal de Suez", "Le canal de Bourgogne", "Le canal Saint-Martin"], a: 0, ex: "Le canal du Midi, inscrit au patrimoine mondial, relie la Méditerranée à l'Atlantique : 240 km de voies d'eau plantées de platanes." },
      { cat: 'MOUTARDE', q: "Qui a conçu le premier avion motorisé de l'histoire ?", opts: ["Les frères Wright", "Clément Ader", "Louis Blériot", "Santos-Dumont"], a: 0, ex: "Les frères Wright ont fait voler le premier avion motorisé en 1903 à Kitty Hawk : 12 secondes, 36 mètres — l'aviation était née." },
      { cat: 'MAYO', q: "Qui a traversé la Manche en avion pour la première fois en 1909 ?", opts: ["Louis Blériot", "Les frères Wright", "Amelia Earhart", "Antoine de Saint-Exupéry"], a: 0, ex: "Louis Blériot a traversé la Manche le 25 juillet 1909 : 37 minutes de Calais à Douvres — l'Angleterre n'était plus une île pour les avions." },
      { cat: 'KETCHUP', q: "Quelle aviatrice a disparu en plein vol autour du monde en 1937 ?", opts: ["Amelia Earhart", "Hélène Boucher", "Adrienne Bolland", "Jacqueline Auriol"], a: 0, ex: "Amelia Earhart, disparue en 1937 en plein tour du monde au-dessus du Pacifique : ni l'avion ni l'aviatrice n'ont été retrouvés." },
      { cat: 'MOUTARDE', q: "Quel est le plus grand aéroport du monde en trafic ?", opts: ["Atlanta, aux États-Unis", "Paris-Charles-de-Gaulle", "Londres-Heathrow", "Dubaï"], a: 0, ex: "Atlanta, l'aéroport le plus fréquenté du monde : près de 100 millions de passagers par an, un hub qui ne dort jamais." },
      { cat: 'MAYO', q: "Quel viaduc emblématique de l'A40 surplombe la cluse de Nantua ?", opts: ["Le viaduc de Nantua", "Le viaduc de Millau", "Le pont du Gard", "Le viaduc de Garabit"], a: 0, ex: "Le viaduc de Nantua surplombe la cluse sur l'A40 : un ouvrage d'art spectaculaire entre lac et falaise, sortie d'autoroute touristique." }
   ];
   /* Fournée manuscrite n°13 (4 choix). */
   const BURGER_QUIZ13 = [
      { cat: 'KETCHUP', q: "Quel objet du quotidien contient plus de bactéries qu'une poignée de porte de toilettes ?", opts: ["Le téléphone portable", "La télécommande", "Le lave-vaisselle", "Le rouleau de papier toilette"], a: 0, ex: "Un téléphone portable porte plus de bactéries qu'une poignée de porte de toilettes : il chauffe, il voyage, il ne se lave jamais." },
      { cat: 'MOUTARDE', q: "Combien de fois par jour un utilisateur moyen vérifie-t-il son téléphone ?", opts: ["Environ 100 fois", "Environ 5 fois", "Environ 1 000 fois", "Une fois, au réveil, courageusement"], a: 0, ex: "Environ 100 fois par jour : une fois toutes les dix minutes d'éveil — le réflexe le plus partagé de la planète." },
      { cat: 'MAYO', q: "Quelle invention a permis d'écouter de la musique en marchant dès 1979 ?", opts: ["Le Walkman de Sony", "Le lecteur MP3", "Le CD portable", "Le gramophone à sangle"], a: 0, ex: "Le Walkman de Sony, en 1979 : de la musique en marchant, une révolution — la bande-son de la rue était née." },
      { cat: 'KETCHUP', q: "Quelle était la première emission de télé diffusée en France en 1935 ?", opts: ["Un discours officiel depuis les studios de la rue de Grenelle", "Un match de football", "Un journal de la mode", "Le concours de la meilleure omelette"], a: 0, ex: "En 1935, la première émission française montre un discours officiel depuis les studios de la rue de Grenelle : la télé entre à la maison." },
      { cat: 'MOUTARDE', q: "Qui a inventé le premier smartphone à écran tactile multipoint ?", opts: ["Apple, avec l'iPhone en 2007", "Nokia", "Samsung", "Un ingénieur du CERN"], a: 0, ex: "Apple, avec l'iPhone en 2007 : l'écran tactile multipoint change tout — le doigt remplace le stylet, le web tient dans la poche." },
      { cat: 'MAYO', q: "Que signifie « Wi-Fi » dans la vie de tous les jours ?", opts: ["Rien : c'est un nom commercial, pas une abréviation officielle", "Wireless Fidelity", "Wide Fidelity", "Wifi Internet Fiable International"], a: 0, ex: "« Wi-Fi » n'est pas une abréviation officielle : un nom commercial choisi pour faire « hi-fi » — sans signification technique réelle." },
      { cat: 'KETCHUP', q: "Quelle est la premiere page web encore consultable en ligne ?", opts: ["Celle du CERN, créée par Tim Berners-Lee", "Celle de la Maison Blanche", "Celle de Google", "Celle du Figaro"], a: 0, ex: "La première page web, créée par Tim Berners-Lee au CERN en 1991, est toujours consultable en ligne : le berceau du Web, intact." },
      { cat: 'MOUTARDE', q: "Qui a inventé le World Wide Web ?", opts: ["Tim Berners-Lee au CERN", "Bill Gates", "Steve Jobs", "Mark Zuckerberg"], a: 0, ex: "Tim Berners-Lee invente le Web au CERN en 1989 : URL, HTTP et HTML — offerts gratuitement au monde, sans brevet ni droits." },
      { cat: 'MAYO', q: "Quelle année a vu naître le premier site web ?", opts: ["1991", "1985", "2001", "1975"], a: 0, ex: "1991 : la première page web passe en ligne — elle expliquait le projet Web lui-même, pour les chercheurs du CERN." },
      { cat: 'KETCHUP', q: "Quel objet de bureau fut inventé pour éviter les encriers qui renversent ?", opts: ["Le stylo-bille, par Ladislao Biro", "Le crayon à papier", "Le feutre", "Le stylo-plume"], a: 0, ex: "Le stylo-bille de Ladislao Bíró : une bille qui roule l'encre, plus de bouteilles renversées — adoptée par les pilotes, qui écrivaient en altitude." },
      { cat: 'MOUTARDE', q: "Quelle entreprise a commercialisé le premier ruban adhésif transparent Scotch ?", opts: ["3M, en 1930", "Ducros", "Bic", "La Poste"], a: 0, ex: "3M commercialise le ruban Scotch transparent en 1930 : né pendant la Dépression, pour scotcher ce qui n'allait pas." },
      { cat: 'MAYO', q: "Quelle innovation du lave-linge moderne a changé le quotidien des ménages ?", opts: ["L'essorage automatique", "La lavande parfumée", "Le tambour musical", "L'option repassage intégral"], a: 0, ex: "L'essorage automatique a libéré les mains et le séchoir : le lave-linge moderne a fait reculer la lessive du lundi." },
      { cat: 'KETCHUP', q: "Quel objet a été inventé par un pharmacien pour éviter les taches d'encre ?", opts: ["Le mouchoir en papier, par l'Américain Kimberley-Clark", "Le coton-tige", "Le gobelet en carton", "Le taille-crayon"], a: 0, ex: "Le mouchoir en papier, inventé par un pharmacien pour éviter les taches d'encre : jetable, il a fini par vider les poches." },
      { cat: 'MOUTARDE', q: "Combien de temps met une bouteille plastique à se dégrader dans la nature ?", opts: ["Environ 450 ans", "Environ 10 ans", "Environ 6 mois", "Elle se recycle toute seule"], a: 0, ex: "Environ 450 ans pour une bouteille plastique : vos arrière-petits-enfants pourraient encore la trouver." },
      { cat: 'MAYO', q: "Quel objet de télécommunication a été inventé par les frères Chappe sous la Révolution ?", opts: ["Le télégraphe optique", "Le téléphone", "La radio", "Le talkie-walkie"], a: 0, ex: "Le télégraphe optique des frères Chappe, sous la Révolution : des bras de bois sur les clochers, un message Paris-Lille en quelques minutes." },
      { cat: 'KETCHUP', q: "Quelle est la premiere machine à café à capsules largement diffusée ?", opts: ["La Nespresso, lancée en 1986", "La Moka italienne", "La machine à levier des bars", "La cafetière à piston"], a: 0, ex: "La Nespresso, lancée en 1986 : le café en capsule a mis du temps à percer, avant de conquérir les cuisines du monde." },
      { cat: 'MOUTARDE', q: "Qui a inventé le congélateur domestique moderne ?", opts: ["Les ingénieurs de General Electric en 1927", "Un boucher français", "Frédéric Joliot", "Un pêcheur de Norvège"], a: 0, ex: "General Electric vend le congélateur domestique en 1927 : la glace à domicile, un luxe devenu banal du garde-manger." },
      { cat: 'MAYO', q: "Combien d'objets contient en moyenne un domicile français, selon les inventaires douaniers ?", opts: ["Environ 300 000, en comptant les trombones", "Environ 5 000", "Environ 300", "Environ 50"], a: 0, ex: "Environ 300 000 objets par domicile français selon les inventaires : du tire-bouchon à la télécommande introuvable." },
      { cat: 'KETCHUP', q: "Quel objet fut inventé pour les malades mais finit dans toutes les cuisines ?", opts: ["Le four à micro-ondes, né d'un radar fondu... selon la légende du chocolat fondu de Spencer", "Le grille-pain", "Le mixeur", "La bouilloire"], a: 0, ex: "Le four à micro-ondes, né d'un radar qui avait fait fondre un chocolat dans la poche d'un ingénieur (1945) : un accident militaire devenu cuisine." },
      { cat: 'MOUTARDE', q: "Quel est le record du monde de vitesse de frappe au smartphone ?", opts: ["Moins de 20 secondes pour un message standard", "Deux minutes", "Dix secondes", "Le temps d'un clignement"], a: 0, ex: "Moins de 20 secondes pour un message standard : la frappe sur smartphone se joue désormais en compétition officielle." },
      { cat: 'MAYO', q: "Quel est l'objet le plus perdu dans le monde ?", opts: ["Le parapluie", "Les clés", "Le téléphone", "Le par de chaussettes complètes"], a: 0, ex: "Le parapluie, l'objet le plus perdu du monde : oublié dans les trains, les cafés, chez les amis — remplacé au rythme des averses." },
      { cat: 'KETCHUP', q: "Quelle est la plus longue file de dominos renversés avec succès ?", opts: ["Plus de 4 millions de dominos", "Environ 100 000", "Environ 10 000", "Autour d'un café, à la main"], a: 0, ex: "Plus de 4 millions de dominos renversés en une chaîne : des mois de montage, quelques secondes de chute — et un record Guinness." },
      { cat: 'MOUTARDE', q: "Quel est le record du plus grand nombre de personnes s'embrassant simultanément ?", opts: ["Plusieurs milliers, aux Philippines en 2004", "Une cinquantaine", "Une centaine à Paris", "Deux, en finale"], a: 0, ex: "Plusieurs milliers de couples embrassés en même temps : aux Philippines, un record de baisers simultanés en place publique." },
      { cat: 'MAYO', q: "Quel est le plus grand château de sable jamais construit ?", opts: ["Plus de 21 mètres de haut", "3 mètres de haut", "10 mètres de haut", "Une simple tourelle de vacances"], a: 0, ex: "Plus de 21 m de haut pour le plus grand château de sable : il a fallu du sable stabilisé et des architectes du week-end." },
      { cat: 'KETCHUP', q: "Quel est le record de la plus longue queue au guichet de cinéma ?", opts: ["Plus d'un kilomètre à l'affiche d'un film culte en 1999", "Une dizaine de mètres", "Une centaine de mètres", "Trois personnes patientes"], a: 0, ex: "Plus d'un kilomètre de file d'attente pour une affiche culte : les records de cinéma se mesurent aussi en patience debout." },
      { cat: 'MOUTARDE', q: "Quel est le plus grand joueur de cartes jamais assemblé ?", opts: ["Un château de cartes de plus de 1 000 étages", "Une tour de 20 étages", "Une pyramide de 10 étages", "Un simple mariage de cœurs"], a: 0, ex: "Un château de cartes de plus de 1 000 étages : des milliers de cartes, un souffle, et des semaines de patience." },
      { cat: 'MAYO', q: "Quel est le record du plus grand nombre de crêpes retournées en une heure ?", opts: ["Plusieurs milliers", "Une centaine", "Une dizaine", "Deux, dont une au plafond"], a: 0, ex: "Plusieurs milliers de crêpes retournées en une heure : la poêle devient raquette, le record est breton d'esprit." },
      { cat: 'KETCHUP', q: "Quel est le record du plus grand nombre de gens dans une seule voiture ?", opts: ["Plus de 40 personnes dans une voiture record", "Une vingtaine", "Sept, péniblement", "Cinq, en trottinant"], a: 0, ex: "Plus de 40 personnes dans une seule voiture : un record mexicain de compression humaine, entre yoga et amitié." },
      { cat: 'MOUTARDE', q: "Quel est le record du plus grand nombre de ballons de baudruche gonflés en une heure ?", opts: ["Plusieurs centaines", "Une vingtaine", "Cinq", "Deux, avec une tête légère"], a: 0, ex: "Plusieurs centaines de ballons gonflés en une heure : des poumons de compétition et des doigts de flûtiste." },
      { cat: 'MAYO', q: "Quel est le record de la plus grande omelette du monde ?", opts: ["Plus de 2 tonnes d'œufs", "100 kilos", "10 kilos", "Une omelette de 4 œufs, généreuse"], a: 0, ex: "Plus de 2 tonnes d'œufs pour la plus grande omelette : cassée par des centaines de mains, poêle géante incluse." },
      { cat: 'KETCHUP', q: "Quelle est la plus grande pizza jamais cuite ?", opts: ["Plus de 1 200 mètres carrés", "La taille d'une table de bistrot", "Deux mètres de diamètre", "Une part familiale XXL"], a: 0, ex: "Plus de 1 200 mètres carrés pour la plus grande pizza : une pâte bétonnière et un four de fortune — des parts énormes." },
      { cat: 'MOUTARDE', q: "Quel est le record de la plus longue baguette de pain jamais cuite ?", opts: ["Plus de 140 mètres", "10 mètres", "2 mètres", "Une baguette tradition standard"], a: 0, ex: "Plus de 140 mètres pour la plus longue baguette : cuite par sections et portée à bout de bras — la France en état de record." },
      { cat: 'MAYO', q: "Quel est le plus grand nombre de pizzas lancées et rattrapées en une minute ?", opts: ["Plusieurs dizaines", "Deux ou trois", "Une, magnifiquement", "Aucune, elles tombent toutes"], a: 0, ex: "Plusieurs dizaines de pizzas lancées et rattrapées en une minute : le pizzaïolo-jongleur, spécialiste olympique de la pâte." },
      { cat: 'KETCHUP', q: "Quel est le record du monde de soufflage de bulles de savon ?", opts: ["Une bulle enfermant plusieurs personnes", "Une bulle de 5 cm", "Une bulle de la taille d'un ballon de foot", "Une bulle éclatée trop vite"], a: 0, ex: "Une bulle de savon enfermant plusieurs personnes : le record du plus grand souffle — film géant et sans vergogne." },
      { cat: 'MOUTARDE', q: "Quel est le record du plus grand nombre de torsades de ballons en une heure ?", opts: ["Plusieurs centaines", "Une dizaine", "Deux, avec crampes", "Aucune, les ballons ont gagné"], a: 0, ex: "Plusieurs centaines de torsades de ballons en une heure : des chiens multicolores à la chaîne, pour la gloire du caoutchouc." },
      { cat: 'MAYO', q: "Quel est le record du plus grand cerf-volant volant ?", opts: ["Plus de 500 mètres carrés", "10 mètres carrés", "Un cerf-volant classique", "Une serviette de plage au bout d'une ficelle"], a: 0, ex: "Plus de 500 mètres carrés pour le plus grand cerf-volant volant : il faut un camion et un vent d'équipe pour le tenir." },
      { cat: 'KETCHUP', q: "Quel est le record du plus grand nombre de personnes chantant le même chant ensemble ?", opts: ["Des dizaines de milliers dans un stade", "Une classe de maternelle", "Un chœur de dix", "Un duo à la radio"], a: 0, ex: "Des dizaines de milliers de voix sur le même chant : les grands chœurs simultanés, records de karaoké planétaire." },
      { cat: 'MOUTARDE', q: "Quel est le record du plus grand nombre de sous-vêtements portés à la fois ?", opts: ["Plus de 200, par un courageux Américain", "Une douzaine", "Deux, par pudeur", "Aucun record officiel, fort heureusement"], a: 0, ex: "Plus de 200 sous-vêtements portés à la fois, par un courageux Américain : l'élégance en couches, homologuée par le Guinness." },
      { cat: 'MAYO', q: "Quel est le record du plus grand nombre de fléchettes plantées dans une cible en une minute ?", opts: ["Plusieurs dizaines", "Cinq", "Une seule, en plein centre", "Deux, dont une au mur"], a: 0, ex: "Plusieurs dizaines de fléchettes plantées en une minute : le bras qui ne tremble pas, contre le chrono." },
      { cat: 'KETCHUP', q: "Quel est le record du plus grand nombre de balles de tennis tenues dans une seule main ?", opts: ["Plus d'une vingtaine", "Cinq", "Deux", "Une main et demie"], a: 0, ex: "Plus d'une vingtaine de balles de tennis dans une seule main : des paumes de géant, prouvées en direct." },
      { cat: 'MOUTARDE', q: "Quel est le record du plus grand nombre de marshmallows attrapés avec la bouche en une minute ?", opts: ["Plus d'une vingtaine", "Deux", "Cinq", "Aucun, ils se sont tous enfuis"], a: 0, ex: "Plus d'une vingtaine de marshmallows attrapés avec la bouche en une minute : le record le plus collant du livre Guinness." },
      { cat: 'MAYO', q: "Quel est le record du plus grand nombre de stickers collés en une heure ?", opts: ["Plusieurs milliers", "Une centaine", "Une dizaine", "Trois, dont une sur le front"], a: 0, ex: "Plusieurs milliers de stickers collés en une heure : l'adhésif de compétition, sans une bulle d'air." }
   ];
   /* Fournée manuscrite n°14 (4 choix). */
   const BURGER_QUIZ14 = [
      { cat: 'KETCHUP', q: "Quelle est la plus profonde fosse océanique du monde ?", opts: ["La fosse des Mariannes", "La fosse des Tonga", "La fosse de Java", "La fosse des Kermadec"], a: 0, ex: "La fosse des Mariannes, dans le Pacifique ouest : la fosse la plus profonde du monde — l'Everest y disparaîtrait sous 2 km d'eau." },
      { cat: 'MOUTARDE', q: "Quelle profondeur atteint le point le plus bas de la fosse des Mariannes ?", opts: ["Environ 11 000 mètres", "Environ 3 000 mètres", "Environ 500 mètres", "Autant que la tour Eiffel empilée deux fois"], a: 0, ex: "Environ 11 000 m au Challenger Deep : la pression y écrase tout — l'équivalent de 50 avions posés sur votre pouce." },
      { cat: 'MAYO', q: "Combien d'espèces marines restent encore inconnues selon les scientifiques ?", opts: ["La majorité, des millions peut-être", "Environ 10", "Environ 100", "Aucune, tout est catalogué"], a: 0, ex: "La majorité des espèces marines reste inconnue : des millions, peut-être — l'océan est la plus grande réserve de mystères de la planète." },
      { cat: 'KETCHUP', q: "Comment appelle-t-on la zone océanique où la lumière ne pénètre plus ?", opts: ["La zone aphotique", "La zone photique", "La zone tiède", "La salle de bain du crabe"], a: 0, ex: "La zone aphotique commence vers 200 m : au-delà, aucun soleil — un monde qui vit de ce qui tombe d'en haut." },
      { cat: 'MOUTARDE', q: "Quel poisson des abysses porte un leurre lumineux devant sa gueule ?", opts: ["Le baudroie, ou poisson-grenouille", "Le thon rouge", "Le mérou", "La sardine éclairante"], a: 0, ex: "La baudroie balance son illicium lumineux devant sa gueule : dans le noir total, la lumière est le meilleur des appâts." },
      { cat: 'MAYO', q: "Quel céphalopode des profondeurs possède les plus grands yeux du monde animal ?", opts: ["Le calmar géant", "La seiche commune", "Le poulpe de récif", "La limace de mer"], a: 0, ex: "Le calmar géant a des yeux de 27 cm — la taille d'un ballon : les plus grands du monde animal, taillés pour repérer les cachalots." },
      { cat: 'KETCHUP', q: "Quel pourcentage de la surface terrestre les océans recouvrent-ils ?", opts: ["Environ 71%", "Environ 40%", "Environ 90%", "La moitié, à marée basse"], a: 0, ex: "Les océans recouvrent environ 71 % de la surface terrestre : la Terre est une planète bleue, vue de loin comme de près." },
      { cat: 'MOUTARDE', q: "Quel courant marin réchauffe l'Europe de l'Ouest ?", opts: ["Le Gulf Stream", "Le courant de Humboldt", "Le courant de Benguela", "Le courant du Labrador"], a: 0, ex: "Le Gulf Stream transporte de l'eau chaude des tropiques vers l'Europe : sans lui, nos hivers ressembleraient à ceux du Canada." },
      { cat: 'MAYO', q: "Où se trouve le plus grand organisme vivant du monde ?", opts: ["En Australie, la Grande Barrière de corail", "En Amazonie", "En Sibérie", "Dans un pot de yaourt"], a: 0, ex: "La Grande Barrière de corail, en Australie : le plus grand organisme vivant du monde, visible depuis l'orbite — et corail = animal, pas roche." },
      { cat: 'KETCHUP', q: "Quelle algue géante peut pousser de 50 cm par jour ?", opts: ["Le kelp, en Californie", "La laitue de mer", "Le plancton géant", "La spiruline"], a: 0, ex: "Le kelp, en Californie, peut pousser de 50 cm par jour : une forêt sous-marine qui grandit plus vite qu'un bambou." },
      { cat: 'MOUTARDE', q: "Quel animal marin change de sexe en vieillissant, comme certains mérous ?", opts: ["Le poisson-clown, dominant de sa tribu", "Le saumon", "Le thon", "L'oursin"], a: 0, ex: "Chez les poissons-clowns, le plus grand individu du groupe est femelle : si elle disparaît, un mâle change de sexe pour la remplacer." },
      { cat: 'MAYO', q: "Quel mammifère marin niche dans les forêts de kelp et dort sur le dos ?", opts: ["La loutre de mer", "Le phoque", "Le dauphin", "Le morse"], a: 0, ex: "La loutre de mer dort sur le dos dans les forêts de kelp, souvent en s'y attachant pour ne pas dériver : le naufragé le plus paisible du monde." },
      { cat: 'KETCHUP', q: "Quel poisson antarctique survit dans une eau gelée grâce à un antigel naturel dans son sang ?", opts: ["Le poisson des glaces", "Le thon", "Le saumon", "La sardine"], a: 0, ex: "Le poisson des glaces fabrique des protéines antigel : son sang ne gèle pas dans une eau à -2 °C — l'Antarctique lui va comme un gant." },
      { cat: 'MOUTARDE', q: "Quelle bactérie des fonds marins vit sans lumière ni oxygène, juste de l'hydrogène sulfuré ?", opts: ["Les bactéries des sources hydrothermales", "Les bactéries du yaourt", "Les microbes de plage", "Le plancton décoratif"], a: 0, ex: "Les bactéries des sources hydrothermales vivent d'hydrogène sulfuré, sans lumière ni oxygène : la vie ne dépend pas toujours du Soleil." },
      { cat: 'MAYO', q: "Où les chercheurs ont-ils découvert la vie indépendante du Soleil pour la première fois ?", opts: ["Autour des cheminées hydrothermales", "Dans les abysses du Pacifique Sud", "Sous la banquise seulement", "Dans une piscine chauffée"], a: 0, ex: "En 1977, autour des cheminées noires du Pacifique : des oasis de vie à 2 500 m de fond, découverts par le sous-marin Alvin." },
      { cat: 'KETCHUP', q: "Quel est le plus grand animal ayant jamais existé ?", opts: ["La baleine bleue", "Le dinosaure Argentinosaurus", "Le requin mégalodon", "L'éléphant de Patagonie"], a: 0, ex: "La baleine bleue, 30 m et 150 tonnes : plus grande que tout dinosaure — le record du vivant est actuel." },
      { cat: 'MOUTARDE', q: "Quel est le plus grand arbre du monde en volume ?", opts: ["Le General Sherman, un séquoia géant", "Un chêne millénaire", "Un baobab africain", "Le cèdre du Liban"], a: 0, ex: "Le General Sherman, un séquoia géant de Californie : 1 500 m³ de bois, l'arbre le plus volumineux du monde." },
      { cat: 'MAYO', q: "Quel est l'arbre le plus haut du monde ?", opts: ["Un séquoia côtière de plus de 115 mètres", "Un sapin des Vosges", "Un eucalyptus de poche", "Le marronnier de la cour de récré"], a: 0, ex: "Un séquoia côtier dépasse 115 m — Hyperion, en Californie : la limite semble être la hauteur d'aspiration de l'eau." },
      { cat: 'KETCHUP', q: "Quel est l'arbre le plus vieux du monde ?", opts: ["Un pin Bristlecone de plus de 4 800 ans", "Un olivier de Provence", "Un if de 100 ans", "Le pommier du voisin"], a: 0, ex: "Un pin Bristlecone de Californie dépasse 4 800 ans : plus vieux que les pyramides — sa localisation exacte est gardée secrète." },
      { cat: 'MOUTARDE', q: "Pourquoi les feuilles des arbres sont-elles vertes ?", opts: ["La chlorophylle reflète le vert et absorbe le reste", "Elles rougissent de honte l'automne venu", "Elles imitent la couleur de l'herbe par politesse", "Le vert les rend invisibles aux chenilles"], a: 0, ex: "La chlorophylle absorbe le rouge et le bleu et reflète le vert : les feuilles nous renvoient la couleur qu'elles ne mangent pas." },
      { cat: 'MAYO', q: "Qu'est-ce que la photosynthèse ?", opts: ["Fabriquer du sucre à partir de lumière, d'eau et de CO2", "Respirer par les feuilles la nuit", "Boire la rosée du matin", "Un yoga de plante"], a: 0, ex: "La photosynthèse : lumière + eau + CO2, transformés en sucre — le reste de la planète mange, d'une façon ou d'une autre, du soleil." },
      { cat: 'KETCHUP', q: "Pourquoi les feuilles changent-elles de couleur en automne ?", opts: ["La chlorophylle verte disparaît et laisse voir les autres pigments", "Les arbres se déguisent pour Halloween", "Le froid peint les feuilles au pinceau", "Elles imitent les couchers de soleil"], a: 0, ex: "En automne, la chlorophylle se dégrade et laisse paraître les jaunes et oranges toujours présents — des couleurs cachées depuis le printemps." },
      { cat: 'MOUTARDE', q: "Comment les arbres communiquent-ils entre eux selon les recherches ?", opts: ["Par signaux chimiques, y compris via les champignons du sol", "Par gestes de branches", "En soufflant dans le vent", "Ils ne font que du vent, justement"], a: 0, ex: "Les arbres s'échangent des signaux chimiques, en partie via les filaments des champignons du sol : le « wood wide web » des forêts." },
      { cat: 'MAYO', q: "Quel arbre est surnommé « l'arbre à pain » pour ses fruits riches en amidon ?", opts: ["L'arbre à pain de l'océan Indien", "Le châtaignier", "Le frêne", "Le platane à sucre"], a: 0, ex: "L'arbre à pain de l'océan Indien porte des fruits riches en amidon : cuits, ils goûtent le pain frais — la « fruit à pain » des créoles." },
      { cat: 'KETCHUP', q: "Quel fruit pousse directement sur le tronc de son arbre ?", opts: ["Le cacao", "La pomme", "La cerise", "La figue de Vercingétorix"], a: 0, ex: "Le cacao pousse directement sur le tronc et les grosses branches — la cauli-florie : les fleurs et fruits collés à l'écorce." },
      { cat: 'MOUTARDE', q: "Quelle plante carnivore attrape-t-elle ses proies en se refermant en un dixième de seconde ?", opts: ["La dionée, l'attrape-mouche", "La sarracénie", "Le népenthès", "L'ortie"], a: 0, ex: "La dionée attrape-mouches se referme en un dixième de seconde si deux poils sont touchés — le réflexe le plus rapide du monde végétal." },
      { cat: 'MAYO', q: "Quelle plante fleurit une seule fois tous les 10 à 40 ans, attire les foules, puis meurt ?", opts: ["Le bambou, après sa floraison unique", "Le tournesol", "Le coquelicot", "La tulipe"], a: 0, ex: "Le bambou fleurit une seule fois tous les 10 à 40 ans — parfois tous les individus d'une espèce en même temps — puis meurt en masse." },
      { cat: 'KETCHUP', q: "Quel légume peut repousser à l'infini à partir d'un bulbe oublié ?", opts: ["L'ail, dès qu'on le plante", "La carotte", "La tomate", "Le kiwi"], a: 0, ex: "L'ail repousse à l'infini à partir d'une gousse plantée : chaque caïeu devient une tête — l'ail est une plante-clone." },
      { cat: 'MOUTARDE', q: "Quelle plante déploye ses feuilles en réaction au toucher ?", opts: ["La sensitive, ou Mimosa pudica", "Le pissenlit", "Le lierre", "Le ficus"], a: 0, ex: "La sensitive (Mimosa pudica) replie ses feuilles au toucher : une défense qui fait croire à une plante flétrie, et décourage les brouteurs." },
      { cat: 'MAYO', q: "Quelle fleur détient le record de puanteur au monde ?", opts: ["L'Amorphophallus titanum, la fleur cadavre", "La rose de Damas", "Le jasmin", "L'œillet"], a: 0, ex: "L'Amorphophallus titanum, la fleur cadavre, sent la viande pourrie : elle attire les mouches sur des kilomètres — et fleurit rarement." },
      { cat: 'KETCHUP', q: "Quelle est la plus grande fleur du monde ?", opts: ["La Rafflesia, jusqu'à un mètre de diamètre", "Le tournesol géant", "La pivoine", "Le chardon d'Ecosse"], a: 0, ex: "La Rafflesia atteint un mètre de diamètre et 10 kg : la plus grande fleur du monde, parasite et nauséabonde." },
      { cat: 'MOUTARDE', q: "Où pousse la majorité des plantes carnivores du monde ?", opts: ["Dans les tourbières pauvres en nutriments", "Dans les déserts fertiles", "Sur les toits de Paris", "Dans les pots de yaourt"], a: 0, ex: "Les tourbières, pauvres en nutriments, abritent la majorité des plantes carnivores : la viande compense un sol qui ne nourrit pas." },
      { cat: 'MAYO', q: "Quelle forêt produit le plus d'oxygène, selon les mesures récentes ?", opts: ["Aucune forêt seule : la majorité vient du plancton océanique", "L'Amazonie seule", "La forêt de Sibérie", "Les sapins de Noël"], a: 0, ex: "La majorité de l'oxygène vient du phytoplancton océanique : aucune forêt à elle seule ne rivalise avec le plancton — l'air du large." },
      { cat: 'KETCHUP', q: "Combien d'années met un chêne avant de produire ses premiers glands ?", opts: ["Environ 20 à 30 ans", "1 an", "5 ans", "Il en produit dès la plantation"], a: 0, ex: "Un chêne attend 20 à 30 ans avant ses premiers glands : la patience est la stratégie de reproduction des géants." },
      { cat: 'MOUTARDE', q: "Quelle est la particularité du baobab africain ?", opts: ["Il stocke des milliers de litres d'eau dans son tronc", "Il change de couleur selon la saison", "Il marche la nuit", "Il produit des glaces"], a: 0, ex: "Le baobab stocke des milliers de litres d'eau dans son tronc : il survit à la saison sèche, gonflé comme une citerne." },
      { cat: 'MAYO', q: "Quel arbre produit le liège de nos bouchons ?", opts: ["Le chêne-liège", "Le bouleau", "Le hêtre", "Le frêne à bouchons"], a: 0, ex: "Le chêne-liège, cultivé surtout au Portugal : son écorce se récolte à la main tous les neuf ans, sans abattre l'arbre." },
      { cat: 'KETCHUP', q: "Quelle plante aquatique forme les grandes prairies sous-marines ?", opts: ["Les posidonies de Méditerranée", "Les nénuphars", "Les algues de piscine", "Le riz aquatique"], a: 0, ex: "Les posidonies de Méditerranée forment de grandes prairies sous-marines : des milliers d'années d'âge, des nurseries à poissons." },
      { cat: 'MOUTARDE', q: "Quel organisme est à la fois animal et végétal selon une vieille confusion, sans en être un ?", opts: ["Le corail, animal qui abrite des algues", "Le champignon de Paris", "La levure", "Le lichen seul"], a: 0, ex: "Le corail est un animal, toujours : la confusion vient de sa vie fixée et de ses algues symbiotes — une erreur vieille de siècles." },
      { cat: 'MAYO', q: "Quel organisme couvre parfois 9 hectares sous terre et compte parmi les plus grands du monde ?", opts: ["Un armillaire, champignon de l'Oregon", "Un platane de Provence", "Un bambou de Chine", "Un rosier de Yorkshire"], a: 0, ex: "Un armillaire de l'Oregon couvre 9 hectares sous terre : le plus grand organisme vivant connu — un champignon géant invisible." },
      { cat: 'KETCHUP', q: "Quelle est la particularité du tilleul de nos campagnes ?", opts: ["Ses fleurs parfument les infusions du soir", "Il pousse uniquement dans les villes", "Il produit des billes", "Il ne fleurit jamais"], a: 0, ex: "Les fleurs du tilleul parfument les infusions du soir : la tisane des grands-mères, récoltée en bractées au début de l'été." },
      { cat: 'MOUTARDE', q: "Quelle plante grimpante peut pousser de 30 cm par jour l'été ?", opts: ["Le kudzu, la vigne rampante d'Asie", "La vigne vierge", "Le houblon", "La clématite"], a: 0, ex: "Le kudzu peut pousser de 30 cm par jour l'été : importé en Amérique, il a envahi le Sud des États-Unis — la vigne qui a mangé la Georgie." },
      { cat: 'MAYO', q: "Quel arbre de Nouvelle-Zélande refuse de mourir et repousse toujours ?", opts: ["Le pohutukawa, l'arbre de Noël néo-zélandais", "Le chêne vert", "Le pin maritime", "Le saule pleureur"], a: 0, ex: "Le pohutukawa repousse même après les coups de feu, les tempêtes et les chutes de falaise : l'arbre de fer de Nouvelle-Zélande." },
      { cat: 'KETCHUP', q: "Combien de temps un palmier peut-il vivre ?", opts: ["Certaines espèces dépassent 100 ans", "10 ans maximum", "2 ans", "Le temps d'un voyage"], a: 0, ex: "Certaines espèces de palmiers dépassent 100 ans : le palmier centenaire existe — mais peu atteignent l'âge des chênes et des séquoias." }
   ];
   /* Fournée manuscrite n°15 (4 choix). */
   const BURGER_QUIZ15 = [
      { cat: 'KETCHUP', q: "Quel dinosaure carnivore portait une voile de peau sur le dos ?", opts: ["Le Spinosaurus", "Le Tyrannosaurus", "Le Vélociraptor", "Le Tricératops"], a: 0, ex: "Le Spinosaurus déployait une voile de peau sur l'échine, soutenue par des vertèbres géantes : une régulation thermique et une silhouette unique." },
      { cat: 'MOUTARDE', q: "Quel herbivore à long cou broutait les cimes des conifères ?", opts: ["Le Diplodocus", "Le Tyrannosaurus", "Le Vélociraptor", "Le Coelophysis"], a: 0, ex: "Le Diplodocus, cou de 6 m : il broutait les cimes des conifères comme une grue, sans lever les pieds." },
      { cat: 'MAYO', q: "Quel est le plus grand carnivore terrestre connu du monde dinosaure ?", opts: ["Le Spinosaurus", "Le T-Rex", "Le Giganotosaure", "Le chat de la voisine"], a: 0, ex: "Le Spinosaurus, jusqu'à 15-16 m : plus grand carnivore terrestre connu — il détrône le T-Rex et pêchait plutôt qu'il chassait." },
      { cat: 'KETCHUP', q: "D'où vient le nom « dinosaure », « terrible lézard » ?", opts: ["Du grec « deinos », terrifiant, et « sauros », lézard", "Du latin des Jésuites", "Du nom du premier fossile", "D'une insulte de paléontologue"], a: 0, ex: "Richard Owen forge « dinosauria » en 1842, du grec « deinos » (terrible) et « sauros » (lézard) : « terribles lézards » — un nom à faire frémir." },
      { cat: 'MOUTARDE', q: "Qui a nommé le premier dinosaure scientifiquement en 1842 ?", opts: ["Richard Owen", "Charles Darwin", "Georges Cuvier", "Mary Anning"], a: 0, ex: "Richard Owen, anatomiste anglais, nomme les dinosaures en 1842 et fonde le Muséum d'histoire naturelle de Londres." },
      { cat: 'MAYO', q: "Quelle autodidacte anglaise a découvert les premiers fossiles de reptiles marins ?", opts: ["Mary Anning", "Marie Curie", "Ada Lovelace", "La reine Victoria"], a: 0, ex: "Mary Anning, autodidacte de Lyme Regis, a extrait les premiers fossiles d'ichthyosaures et plésiosaures — longtemps impayée, aujourd'hui célèbre." },
      { cat: 'KETCHUP', q: "Quel événement a causé la disparition des dinosaures il y a 66 millions d'années ?", opts: ["La chute d'un astéroïde dans le Yucatán", "Une éruption de super-volcan seul", "Une grippe des Jurassic", "Une invasion de mammifères"], a: 0, ex: "Il y a 66 millions d'années, un astéroïde de 10 km a frappé le Yucatán : hivers d'impact, obscurité — les dinosaures non-aviens disparaissent." },
      { cat: 'MOUTARDE', q: "Quel est le nom du cratère laissé par l'astéroïde des dinosaures ?", opts: ["Le cratère de Chicxulub", "Le cratère de Meteor", "Le cratère de Vix", "Le grand trou du Mexique"], a: 0, ex: "Le cratère de Chicxulub, 180 km de diamètre, moitié enfoui sous la mer : la cicatrice de l'extinction des dinosaures, découverte en 1978." },
      { cat: 'MAYO', q: "Quels descendants directs des dinosaures vivent encore parmi nous ?", opts: ["Les oiseaux", "Les crocodiles seuls", "Les lézards", "Les politiciens"], a: 0, ex: "Les oiseaux sont les derniers dinosaures vivants : pigeon, poule et moineau descendent en ligne directe des théropodes plumés." },
      { cat: 'KETCHUP', q: "Quel petit dinosaure plumé a prouvé le lien avec les oiseaux ?", opts: ["L'Archaeopteryx", "Le Ptérodactyle", "L'Iguanodon", "Le pigeon de ville"], a: 0, ex: "L'Archaeopteryx (1861) : plumes d'oiseau, dents et queue de lézard — le chaînon manquant entre les dinosaures et les oiseaux, trouvé deux ans après Darwin." },
      { cat: 'MOUTARDE', q: "Quel dinosaure avait un crâne en dôme et se battait en se fonçant dessus ?", opts: ["Le Pachycéphalosaure", "Le Stégosaure", "L'Ankylosaure", "Le Doucéphale"], a: 0, ex: "Le Pachycéphalosaure, crâne en dôme de 25 cm d'os : les mâles se fonçaient dessus comme des béliers préhistoriques." },
      { cat: 'MAYO', q: "Quel dinosaure blindé portait une massue au bout de la queue ?", opts: ["L'Ankylosaure", "Le Stégosaure", "Le Parasaurolophus", "Le Chewingusaure"], a: 0, ex: "L'Ankylosaure, cuirassé de plaques osseuses : sa queue se terminait par une massue capable de briser une jambe de prédateur." },
      { cat: 'KETCHUP', q: "Quel herbivore émettait probablement des sons via sa crête creuse ?", opts: ["Le Parasaurolophus", "Le Tricératops", "Le Kentrosaure", "Le Moutonsaure"], a: 0, ex: "Le Parasaurolophus soufflait probablement dans sa crête creuse : un son grave qui portait loin — le cor des herbivores." },
      { cat: 'MOUTARDE', q: "Combien de dents le T-Rex possédait-il environ ?", opts: ["Une soixantaine", "Dix", "Trois cents", "Autant qu'un râtelier de grand-mère"], a: 0, ex: "Une soixantaine de dents pour le T-Rex, remplacées en continu : mordre un os était une formalité, la mâchoire pressait plusieurs tonnes." },
      { cat: 'MAYO', q: "Quelle était la taille des bras du T-Rex ?", opts: ["Environ un mètre, ridiculement courts", "Trois mètres", "Quinze centimètres", "Des bras de maçon"], a: 0, ex: "Les bras du T-Rex faisaient environ un mètre — ridicules, mais capables de soulever 200 kg : la fonction exacte intrigue toujours les paléontologues." },
      { cat: 'KETCHUP', q: "Quel animal préhistorique laineux a croisé les hommes préhistoriques ?", opts: ["Le mammouth", "Le stégosaure", "Le trilobite", "La girafe glaciale"], a: 0, ex: "Le mammouth laineux a croisé les hommes : chassé, peint, et sculpté dans l'ivoire — il a disparu il y a environ 4 000 ans, sur l'île de Wrangel." },
      { cat: 'MOUTARDE', q: "Quel félin à dents de sabre chassait les mammouths ?", opts: ["Le smilodon", "Le tigre de Sibérie", "Le lion des cavernes", "Le chat de gouttière préhistorique"], a: 0, ex: "Le smilodon, dents de sabre de 20 cm : il chassait grands mammifères et mammouths juvéniles — un chat trop armé pour être honnête." },
      { cat: 'MAYO', q: "Comment s'appellent les Humains préhistoriques célèbres peintres de grottes ?", opts: ["Les Cro-Magnon", "Les Néandertaliens seuls", "Les Australopithèques", "Les touristes de Lascaux"], a: 0, ex: "Les Cro-Magnon, Homo sapiens d'Europe, peignaient les grottes et sculptaient l'ivoire : nos ancêtres directs, artistes il y a 30 000 ans." },
      { cat: 'KETCHUP', q: "Quelle grotte française abrite les peintures préhistoriques les plus célèbres ?", opts: ["Lascaux", "La grotte des Demoiselles", "La grotte du grand caillou", "Le gouffre de Padirac"], a: 0, ex: "Lascaux, découverte en 1940 par quatre adolescents : 17 000 ans de peintures — taureaux, chevaux et cerfs sur plus de 150 figures." },
      { cat: 'MOUTARDE', q: "Quel petit cheval des cavernes courait déjà sur cinq doigts ?", opts: ["L'Eohippus, le premier cheval", "Le pur-sang", "Le zebra", "Le poney des Pyrénées"], a: 0, ex: "L'Eohippus, le premier cheval, courait sur cinq doigts il y a 55 millions d'années : la taille d'un renard, l'ancêtre de tous les pur-sang." },
      { cat: 'MAYO', q: "Quel est l'animal le plus ancien fossilisé, ancêtre de tous les vertébrés ?", opts: ["Le poisson Myllokunmingia des mers du Cambrien", "Le lézard", "La grenouille", "Le pigeon voyageur du Jurassique"], a: 0, ex: "Le Myllokunmingia, poisson de 3 cm vieux de 518 millions d'années : le plus ancien vertébré connu — notre plus lointain ancêtre fossilisé." },
      { cat: 'KETCHUP', q: "Quel géant de la mythologie grecque portait le monde sur ses épaules ?", opts: ["Atlas", "Hercule", "Zeus", "Prométhée"], a: 0, ex: "Atlas, condamné à porter la voûte céleste : le géant qui a donné son nom aux montagnes et aux cartes — supporter le monde, littéralement." },
      { cat: 'MOUTARDE', q: "Quel héros grec accomplissait douze travaux impossibles ?", opts: ["Hercule", "Ulysse", "Achille", "Thésée"], a: 0, ex: "Hercule a accompli douze travaux impossibles : lion de Némée, hydre, écuries d'Augias — la pénitence la plus productive de la mythologie." },
      { cat: 'MAYO', q: "Quel monstre à neuf têtes repoussait une tête quand on la coupait ?", opts: ["L'Hydre de Lerne", "Le Minotaure", "Cerbère", "La Gorgone"], a: 0, ex: "L'Hydre de Lerne repoussait deux têtes pour une coupée : Hercule a dû cautériser les cous — le premier monstre à régénération." },
      { cat: 'KETCHUP', q: "Quelle créature mi-homme mi-taureau vivait au centre du labyrinthe de Crète ?", opts: ["Le Minotaure", "Le Sphinx", "Le centaure", "Le taureau de velocité"], a: 0, ex: "Le Minotaure, mi-homme mi-taureau, au centre du labyrinthe de Crète : Thésée l'a tué et ressorti grâce au fil d'Ariane." },
      { cat: 'MOUTARDE', q: "Quelle Méduse pétrifiait quiconque croisait son regard ?", opts: ["La Gorgone", "L'Arpiae", "La sirène", "La Tante Gorgone"], a: 0, ex: "La Gorgone Méduse pétrifiait d'un regard : Persée l'a décapitée en la regardant dans son bouclier-miroir — la ruse contre le regard." },
      { cat: 'MAYO', q: "Quel oiseau mythique renaissait de ses cendres ?", opts: ["Le phénix", "Le griffon", "Le roch (oiseau)", "La mésange immortelle"], a: 0, ex: "Le phénix se consume et renaît de ses cendres : l'oiseau immortel du cycle, symbole de renaissance depuis l'Égypte antique." },
      { cat: 'KETCHUP', q: "Quelle créature nordique serpentait autour du monde des Vikings ?", opts: ["Jörmungandr, le serpent de Midgard", "Fenrir seul", "Le kraken", "La licorne du Nord"], a: 0, ex: "Jörmungandr, le serpent de Midgard, serpentait autour du monde et se mordait la queue : à la fin des temps, il affrontera Thor." },
      { cat: 'MOUTARDE', q: "Quel dieu nordique maniait le marteau Mjöllnir ?", opts: ["Thor", "Odin", "Loki", "Freya"], a: 0, ex: "Thor manie Mjöllnir, le marteau qui revient : la foudre personnifiée, le dieu le plus populaire des Vikings — et du cinéma." },
      { cat: 'MAYO', q: "Comment s'appelle le bateau funéraire des rois vikings ?", opts: ["Le bateau d'Oseberg", "Le Knarr de guerre", "Le Drakkar de parade", "Le canoë de chef"], a: 0, ex: "Le bateau d'Oseberg, tombe royale norvégienne du IXe siècle : une nef enterrée avec ses reines, ses charrettes et ses litières — le Taj Mahal viking." },
      { cat: 'KETCHUP', q: "Quelle licorne de légende ne pouvait être capturée que par une vierge ?", opts: ["La licorne médiévale, selon la croyance", "Le licorne des steppes", "Le monocéros de cirque", "Le narvale déguisé"], a: 0, ex: "La licorne médiévale ne se laissait approcher que par une vierge : d'où sa présence dans les tapisseries, symbole de pureté devenu piège à chasseurs." },
      { cat: 'MOUTARDE', q: "Quel monstre marin géant ornait les cartes marines anciennes ?", opts: ["Le kraken", "Le léviathan biblique", "La sirène comptable", "Le poisson d'avril"], a: 0, ex: "Fafnir, dragon nain de l'or maudit : Sigurd l'a tué en le poignardant sous le ventre — le trésor ne rend jamais heureux, dit la saga." },
      { cat: 'MAYO', q: "Quel dragon de la mythologie nordique gardait un trésor maudit ?", opts: ["Fafnir", "Smaug", "Le dragon de Bruxelles", "La salamandre royale"], a: 0, ex: "Le kraken ornait les cartes marines anciennes : un poulpe géant sous les navires — la légende a précédé la découverte des calmars géants réels." },
      { cat: 'KETCHUP', q: "Quelle bête du Gévaudan terrifia la France du XVIIIe siècle ?", opts: ["La bête du Gévaudan, jamais identifiée avec certitude", "Un loup solitaire connu", "Un ours échappé", "Un chien de berger fâché"], a: 0, ex: "La bête du Gévaudan a tué une centaine de personnes en 1764-1767 : jamais identifiée avec certitude — loup, hybride ou tueur en série, l'affaire reste ouverte." },
      { cat: 'MOUTARDE', q: "Quel monstre du Loch Ness fait l'objet de milliers de témoignages ?", opts: ["Nessie, jamais prouvée", "Un poisson-chat géant confirmé", "Un phoque égaré", "Un requin d'eau douce"], a: 0, ex: "Nessie, le monstre du Loch Ness, fait l'objet de milliers de témoignages depuis 1933 — et d'aucune preuve : la photo célèbre de 1934 était un canular." },
      { cat: 'MAYO', q: "Quel yéti hante les légendes de l'Himalaya ?", opts: ["Le yéti, jamais photographié officiellement", "Un ours polaire égaré", "Un gros marmot", "Un berger très velu"], a: 0, ex: "Le yéti hante les légendes de l'Himalaya : empreintes suspectes, témoignages de sherpas — aucune photographie vérifiée à ce jour." },
      { cat: 'KETCHUP', q: "Quel homme-loup européen se transformait à la pleine lune ?", opts: ["Le loup-garou, selon la légende moderne", "Le werewolf administratif", "Le chien-loup de Malines", "Le loup du zoo"], a: 0, ex: "Le loup-garou se transformait à la pleine lune selon la légende moderne : les procès en lycanthropie du XVe-XVIe siècle ont pourtant fait de vrais morts." },
      { cat: 'MOUTARDE', q: "Quelle fée légendaire vivait sous la mer et tissait les courants ?", opts: ["La fée Morgane, selon les légendes bretonnes", "La fée Carabosse", "La fée Clochette", "La fée du robinet"], a: 0, ex: "La fée Morgane, selon les légendes bretonnes, tissait les courants sous la mer : elle a donné son nom aux mirages au-dessus de l'eau — les fata Morgana." },
      { cat: 'MAYO', q: "Quelle forêt de légende abritait Merlin et ses enchantements ?", opts: ["La forêt de Brocéliande, en Bretagne", "La forêt de Sologne", "La forêt de Sherwood", "La taïga"], a: 0, ex: "Brocéliande, en Bretagne, abritait Merlin et ses enchantements : la forêt de Paimpont, son Val sans Retour et sa fontaine de Barenton." },
      { cat: 'KETCHUP', q: "Quelle mage de Brocéliande gardait les secrets des sources ?", opts: ["La fée Viviane, la Dame du Lac", "Mélusine", "La fée des mares", "La bonne fée du robinet"], a: 0, ex: "La fée Viviane, la Dame du Lac de Brocéliande : elle a élevé Lancelot et emprisonné Merlin dans son arbre — la gardienne des secrets des sources." },
      { cat: 'MOUTARDE', q: "Quel géant popularisé par Rabelais avalait les salades de six bergers ?", opts: ["Gargantua", "Finn MacCool", "Goliath", "Cormoran"], a: 0, ex: "Gargantua, le géant de Rabelais, avalait les salades de six bergers : né d'une geste populaire — et le mot « gargantuesque » est resté." },
      { cat: 'MAYO', q: "Quelle légende dit qu'un crocodile vit dans les égouts de New York ?", opts: ["Une rumeur urbaine jamais prouvée", "Un fait vérifié par la mairie", "Un documentaire animalier", "Une expérience de laboratoire"], a: 0, ex: "Les crocodiles dans les égouts de New York : une rumeur urbaine jamais prouvée, née des alligators échappés des villas floridiennes au début du XXe siècle — une légende qui se raconte encore." }
   ];
   const SEL_PEPPER4 = [
      { q: "Une grenouille du Nord ou un surgelé ? \n Survit à l'hiver complètement gelé", opts: ["La grenouille", "Le surgelé", "Les deux"], a: 0, ex: "La grenouille du Nord survit à l'hiver complètement gelée : son cœur s'arrête, un sucre naturel protège ses cellules, et elle repart au printemps. Le surgelé, lui, reste au congélateur." },
      { q: "Un capucin ou un jongleur ? \n Se sert de sa queue comme d'une main", opts: ["Le capucin", "Le jongleur", "Les deux"], a: 0, ex: "Le capucin saisit branches et objets avec sa queue préhensile : une cinquième main. Le jongleur, lui, se débrouille avec ses deux mains." },
      { q: "Un paon ou un projecteur ? \n Éblouit pour mieux séduire", opts: ["Le paon", "Le projecteur", "Les deux"], a: 2, ex: "Les deux éblouissent : la roue du paon est un show de couleurs pour séduire la paonne, le projecteur éclaire la salle — même but, impressionner." },
      { q: "Le monarque ou un touriste ? \n Voyage 4 000 km sans bagage", opts: ["Le monarque", "Le touriste", "Les deux"], a: 2, ex: "Les deux parcourent des milliers de kilomètres : le monarque vole 4 000 km du Canada au Mexique sans bagage, le touriste avec des valises et en avion." },
      { q: "Une abeille ou une araignée ? \n Compte six pattes", opts: ["L'abeille", "L'araignée", "Les deux"], a: 0, ex: "L'abeille a six pattes, comme tous les insectes ; l'araignée en a huit, ce n'est donc pas un insecte." },
      { q: "Un calmar géant ou un hublot ? \n Possède les plus grands yeux du monde", opts: ["Le calmar", "Le hublot", "Les deux"], a: 0, ex: "Les yeux du calmar géant atteignent 27 cm de diamètre, les plus grands du monde animal. Le hublot, lui, garde toujours le même format." },
      { q: "Le faucon pèlerin ou une voiture de sport ? \n Dépasse les 300 km/h", opts: ["Le faucon", "La voiture", "Les deux"], a: 0, ex: "En piqué, le faucon pèlerin dépasse 300 km/h : l'animal le plus rapide du monde. Une voiture de sport frôle ce chiffre en pointe, sur circuit." },
      { q: "Un manchot ou une mère de famille ? \n Reconnaît une voix parmi des milliers", opts: ["Le manchot", "La mère", "Les deux"], a: 2, ex: "Les deux reconnaissent une voix : le manchot identifie le cri de son petit parmi des dizaines de milliers, la mère repère le sien dans une cour de récré." },
      { q: "Une autruche ou un général en retraite ? \n Baisse la tête en cas d'attaque", opts: ["L'autruche", "Le général", "Les deux"], a: 0, ex: "L'autruche plaque sa tête au sol pour se fondre dans la savane, d'où la légende ; le général en retraite, lui, baisse juste les bras." },
      { q: "Une frégate ou un pilote de ligne ? \n Dort pendant le vol", opts: ["La frégate", "Le pilote", "Les deux"], a: 0, ex: "La frégate dort par petits sommeils en plein vol, des semaines au-dessus de l'océan : elle ne peut pas se poser sur l'eau. Le pilote de ligne, lui, a un copilote." },
      { q: "Un colibri ou une abeille ? \n Fait vrombir ses ailes", opts: ["Le colibri", "L'abeille", "Les deux"], a: 2, ex: "Les deux font vibrer l'air : le colibri bat des ailes jusqu'à 50 fois par seconde, l'abeille près de 200. Le vrombissement est leur signature." },
      { q: "Un geai ou un banquier prudent ? \n Cache des provisions pour plus tard", opts: ["Le geai", "Le banquier", "Les deux"], a: 2, ex: "Les deux mettent de côté : le geai cache des milliers de graines et en retrouve l'essentiel, le banquier prudent constitue des réserves." },
      { q: "Un chat ou une caméra de nuit ? \n Voit dans le noir", opts: ["Le chat", "La caméra", "Les deux"], a: 2, ex: "Les deux voient dans le noir : le chat grâce à un tapis réfléchissant derrière la rétine, la caméra de nuit grâce à ses capteurs infrarouges." },
      { q: "Un lion ou une équipe de bureau ? \n Vit en groupe organisé", opts: ["Le lion", "L'équipe", "Les deux"], a: 2, ex: "Les deux vivent en groupe organisé : la fierté du lion répartit les rôles, l'équipe de bureau répartit les réunions. Seule la hiérarchie change." },
      { q: "Une limule ou une antiquité ? \n Existe depuis 450 millions d'années", opts: ["La limule", "L'antiquité", "Les deux"], a: 0, ex: "La limule existe depuis 450 millions d'années, presque inchangée : un fossile vivant. Aucune antiquité humaine ne rivalise." },
      { q: "La limule ou la noblesse ? \n A le sang bleu", opts: ["La limule", "La noblesse", "Les deux"], a: 0, ex: "Le sang de la limule est bleu, teinté par le cuivre de son hémocyanine — et bien plus utile que celui de la noblesse : il sert à tester les vaccins." },
      { q: "Un pin Bristlecone ou un arrière-grand-père ? \n Dépasse les 4 000 ans", opts: ["Le pin", "L'arrière-grand-père", "Les deux"], a: 0, ex: "Les pins Bristlecone vivent plus de 4 000 ans : les plus vieux arbres connus de la planète. L'arrière-grand-père, respect, mais c'est court." },
      { q: "Une dionée ou un piège à loup ? \n Se referme en un dixième de seconde", opts: ["La dionée", "Le piège", "Les deux"], a: 2, ex: "Les deux claquent : la dionée se referme en un dixième de seconde sur l'insecte, le piège à loup sur la patte. La mécanique gagne." },
      { q: "Le bambou ou un ascenseur express ? \n Monte de 90 cm par jour", opts: ["Le bambou", "L'ascenseur", "Les deux"], a: 0, ex: "Le bambou peut pousser jusqu'à 90 cm par jour, la plante la plus rapide du monde : par nuit calme, on l'entend même craquer." },
      { q: "L'agave ou une thèse ? \n Attend des décennies avant l'aboutissement", opts: ["L'agave", "La thèse", "Les deux"], a: 2, ex: "Les deux prennent leur temps : l'agave fleurit une seule fois après des décennies, puis meurt ; la thèse, elle, finit par se soutenir." },
      { q: "Un tournesol ou un radar ? \n Suit le soleil toute la journée", opts: ["Le tournesol", "Le radar", "Les deux"], a: 0, ex: "Le jeune tournesol suit le soleil d'est en ouest toute la journée, c'est l'héliotropisme ; le radar tourne, lui, pour tout voir sans préférence." },
      { q: "Une graine de lotus ou la Belle au bois dormant ? \n Se réveille après 1 000 ans", opts: ["La graine", "La Belle", "Les deux"], a: 2, ex: "Les deux dorment longtemps : des graines de lotus ont germé après 1 000 ans, la Belle au bois dormant après cent. Le vrai record dépasse le conte." },
      { q: "Le cacao ou le billet ? \n Servait de monnaie", opts: ["Le cacao", "Le billet", "Les deux"], a: 0, ex: "Les Aztèques utilisaient les fèves de cacao comme monnaie : impôts et marchés se payaient en chocolat. Le billet, lui, n'existait pas encore." },
      { q: "La pomme de terre ou la tomate ? \n A été boudée comme toxique en Europe", opts: ["La pomme de terre", "La tomate", "Les deux"], a: 2, ex: "Les deux ont été boudées : la pomme de terre fut soupçonnée de donner la lèpre, la tomate d'empoisonner — la famille des solanacées a traîné une sale réputation." },
      { q: "Un poisson des glaces ou une voiture d'hiver ? \n Fabrique son antigel", opts: ["Le poisson", "La voiture", "Les deux"], a: 0, ex: "Le poisson des glaces fabrique des protéines antigel dans son sang pour vivre sous la banquise ; la voiture d'hiver, elle, se contente du liquide du même nom." },
      { q: "Un colibri ou un hélicoptère ? \n Bat 50 fois par seconde", opts: ["Le colibri", "L'hélicoptère", "Les deux"], a: 0, ex: "Le colibri bat des ailes environ 50 fois par seconde pour planer sur place ; l'hélicoptère, lui, tourne à quelques tours par seconde." },
      { q: "Un serpent volant ou un planeur de compétition ? \n Se lance d'arbre en arbre", opts: ["Le serpent", "Le planeur", "Les deux"], a: 2, ex: "Les deux planent : le serpent volant d'Asie s'élance d'arbre en arbre en s'aplatissant en vrille, le planeur de compétition avec ses grandes ailes." },
      { q: "Un caméléon ou un surveillant général ? \n Observe partout sans tourner la tête", opts: ["Le caméléon", "Le surveillant", "Les deux"], a: 2, ex: "Les deux voient tout sans tourner la tête : les yeux du caméléon bougent indépendamment et couvrent presque tout l'horizon, le surveillant a des yeux dans le dos." },
      { q: "La langue de la girafe ou un pare-soleil ? \n Est teintée contre les UV", opts: ["La langue", "Le pare-soleil", "Les deux"], a: 0, ex: "La langue de la girafe, gris foncé, est pigmentée pour résister aux UV : elle broute jusqu'à 6 heures par jour, la tête au soleil." },
      { q: "Un hippopotame ou une esthéticienne ? \n Fabrique sa crème solaire", opts: ["L'hippopotame", "L'esthéticienne", "Les deux"], a: 0, ex: "L'hippopotame sécrète une substance rougeâtre, le sang de sueur, qui le protège du soleil et des infections : sa crème solaire maison." },
      { q: "Un rhinocéros ou un coiffeur ? \n Manie la kératine chaque jour", opts: ["Le rhinocéros", "Le coiffeur", "Les deux"], a: 2, ex: "Les deux manient la kératine : la corne du rhinocéros est un paquet de poils agglomérés, le coiffeur apprivoise la même protéine en coupe." },
      { q: "Un serpent ou une chenille de train ? \n Compte plus de 300 pièces dans le dos", opts: ["Le serpent", "La chenille", "Les deux"], a: 0, ex: "La colonne du serpent compte jusqu'à 400 vertèbres avec leurs côtes : plus de 300 pièces mobiles dans le dos. La chenille de train, elle, reste au ras du sol." },
      { q: "Un serpent ou un sommelier ? \n Goûte l'air qui passe", opts: ["Le serpent", "Le sommelier", "Les deux"], a: 0, ex: "Le serpent goûte l'air avec sa langue fourchue : il capte les particules et les analyse avec son organe de Jacobson. Le sommelier, lui, a le nez dans le verre." },
      { q: "Un bombyx ou un parfumeur ? \n Sent sa belle à des kilomètres", opts: ["Le bombyx", "Le parfumeur", "Les deux"], a: 2, ex: "Les deux ont le flair : le bombyx mâle détecte la femelle à des kilomètres grâce à ses antennes plumeuses, le parfumeur au bout de son nez." },
      { q: "Une mouche ou un projectionniste ? \n Voit 250 images par seconde", opts: ["La mouche", "Le projectionniste", "Les deux"], a: 0, ex: "La mouche voit environ 250 images par seconde : le monde semble ralenti pour elle, d'où l'impossibilité de l'attraper à la main. Le projectionniste, lui, projette 24 images." },
      { q: "Une éphémère ou un jeûneur professionnel ? \n Ne mange jamais", opts: ["L'éphémère", "Le jeûneur", "Les deux"], a: 2, ex: "L'éphémère adulte n'a pas de bouche fonctionnelle : elle vit sur ses réserves quelques heures, sans jamais manger, le temps de se reproduire." },
      { q: "Une éphémère ou un feu d'artifice ? \n Ne dure que quelques heures", opts: ["L'éphémère", "Le feu d'artifice", "Les deux"], a: 2, ex: "Les deux brillent bref : l'éphémère ne dure que quelques heures à l'état adulte, le feu d'artifice quelques minutes." },
      { q: "Un poulpe ou un couteau suisse ? \n A un outil dans chaque bras", opts: ["Le poulpe", "Le couteau", "Les deux"], a: 2, ex: "Les deux sont multifonctions : chaque bras du poulpe goûte, ventouse et agit presque indépendamment, comme les lames d'un couteau suisse." },
      { q: "La Grande Muraille ou le périphérique ? \n S'étend sur des milliers de kilomètres", opts: ["La Grande Muraille", "Le périph", "Les deux"], a: 0, ex: "La Grande Muraille cumule plus de 20 000 km de tronçons ; le périphérique parisien plafonne à 35 km — avec plus de bouchons au km." },
      { q: "Un ver de terre ou un ouvrier agricole ? \n Retourne la terre gratuitement", opts: ["Le ver de terre", "L'ouvrier", "Les deux"], a: 2, ex: "Les deux retournent la terre : le ver de terre l'aère et la fertilise gratuitement, l'ouvrier agricole facture ses heures." },
      { q: "Une pieuvre ou un prestidigitateur ? \n Disparaît dans un nuage d'encre", opts: ["La pieuvre", "Le magicien", "Les deux"], a: 0, ex: "La pieuvre disparaît dans un nuage d'encre, son écran de fumée naturel ; le prestidigitateur, lui, travaille plutôt avec des jeux de manches." },
      { q: "Une libellule ou un drone ? \n Vole dans toutes les directions, même sur place", opts: ["La libellule", "Le drone", "Les deux"], a: 2, ex: "Les deux volent dans toutes les directions : la libellule maîtrise le vol sur place, arrière et latéral avec quatre ailes indépendantes — le drone copie son style." },
      { q: "Un mille-pattes ou un accordéon ? \n Se replie en zigzag", opts: ["Le mille-pattes", "L'accordéon", "Les deux"], a: 2, ex: "Les deux se replient en zigzag : le mille-pattes ondule en vagues, l'accordéon en soufflets. L'un joue moins bien la musette." },
      { q: "Un requin-baleine ou un bus à étage ? \n Avale des bouchées géantes de plancton", opts: ["Le requin-baleine", "Le bus", "Les deux"], a: 0, ex: "Le requin-baleine filtre des tonnes de plancton en avalant des bouchées géantes, gueule béante ; le bus à étage, lui, avale des passagers." },
      { q: "Une taupe ou un jardinier du dimanche ? \n Fait des trous dans la pelouse", opts: ["La taupe", "Le jardinier", "Les deux"], a: 2, ex: "Les deux percent la pelouse : la taupe creuse ses galeries en quête de vers, le jardinier du dimanche pour planter ses tomates." },
      { q: "Un tardigrade ou une fourmi ? \n Peut survivre à des conditions extrêmes", opts: ["Un tardigrade", "Une fourmi", "Les deux"], a: 0, ex: "Le tardigrade survit au vide spatial, aux rayonnements et aux températures extrêmes en se déshydratant : le champion absolu. La fourmi, vaillante, s'incline." }
   ];
   /* Fournée manuscrite n°6 (duels Sel ou poivre). */
   const SEL_PEPPER5 = [
      { q: "Un paresseux ou un végétal ? \n Porte des algues sur le dos", opts: ["Un paresseux", "Un végétal", "Les deux"], a: 2, ex: "Les deux portent des algues : le pelage du paresseux est un mini-écosystème d'algues vertes, son camouflage vivant." },
      { q: "La girafe ou un deejay ? \n Communique en infrasons", opts: ["La girafe", "Un deejay", "Les deux"], a: 0, ex: "La girafe communique en infrasons, trop graves pour nos oreilles : elle discute sans que personne ne l'entende." },
      { q: "Le tigre ou un maître-nageur ? \n Traverse les fleuves à la nage", opts: ["Le tigre", "Un maître-nageur", "Les deux"], a: 2, ex: "Les deux traversent à la nage : le tigre franchit des fleuves larges de plusieurs kilomètres, le maître-nageur boucle ses longueurs." },
      { q: "La femelle moustique ou une future maman ? \n A besoin de protéines", opts: ["La femelle moustique", "Une future maman", "Les deux"], a: 2, ex: "Les deux ont besoin de protéines : la femelle moustique pique pour nourrir ses œufs de sang riche en protéines, la future maman surveille son assiette." },
      { q: "La mygale ou un capteur WiFi ? \n Sent tout avec ses poils", opts: ["La mygale", "Un capteur WiFi", "Les deux"], a: 2, ex: "Les deux sentent tout avec leurs poils : ceux de la mygale captent les vibrations les plus fines, les antennes du capteur les ondes." },
      { q: "La phrygane ou un maçon ? \n Construit sa maison en cailloux", opts: ["La phrygane", "Un maçon", "Les deux"], a: 0, ex: "La phrygane, larve aquatique, se construit un fourreau de petits cailloux collés un à un : un vrai travail de maçon miniature." },
      { q: "La saltique ou un gymnaste ? \n Saute sans élastique", opts: ["La saltique", "Un gymnaste", "Les deux"], a: 0, ex: "La saltique, araignée sauteuse, bondit des dizaines de fois sa hauteur sans élastique : le gymnaste reste dans sa catégorie." },
      { q: "Les mouches ou les enquêteurs ? \n Aident à dater les crimes", opts: ["Les mouches", "Les enquêteurs", "Les deux"], a: 0, ex: "Les mouches colonisent un cadavre en vagues successives et horodatées : l'entomologie forensique date les crimes grâce à leurs larves." },
      { q: "La mangouste ou un antidouleur ? \n Résiste au venin", opts: ["La mangouste", "Un antidouleur", "Les deux"], a: 0, ex: "La mangouste résiste au venin des serpents grâce à ses récepteurs nerveux modifiés : elle croque le cobra malgré tout." },
      { q: "Le castor ou un entrepreneur de travaux publics ? \n Construit des barrages", opts: ["Le castor", "Un entrepreneur", "Les deux"], a: 2, ex: "Les deux construisent des barrages : celui du castor, en rondins et recalé chaque année, fait honte aux devis des entreprises." },
      { q: "L'ornithorynque ou un canard ? \n Porte un bec", opts: ["L'ornithorynque", "Un canard", "Les deux"], a: 0, ex: "L'ornithorynque porte un bec de canard sur un corps de mammifère fourré : l'un des animaux les plus étranges du monde." },
      { q: "L'ornithorynque ou un sonar ? \n Chasse sans voir ses proies", opts: ["L'ornithorynque", "Un sonar", "Les deux"], a: 0, ex: "Les yeux de l'ornithorynque se ferment sous l'eau : il chasse avec son bec électrosensible qui détecte les champs des proies, comme un sonar." },
      { q: "L'ornithorynque ou l'échidné ? \n Pond des œufs", opts: ["L'ornithorynque", "L'échidné", "Les deux"], a: 2, ex: "Les deux pondent : l'ornithorynque et l'échidné sont les seuls mammifères ovipares, tout en allaitant leurs petits." },
      { q: "La baleine boréale ou un patriarche ? \n Dépasse les 200 ans", opts: ["La baleine boréale", "Un patriarche", "Les deux"], a: 0, ex: "La baleine boréale dépasse les 200 ans : des individus ont été capturés avec des harpons du XIXe siècle logés dans la chair." },
      { q: "Le saumon ou un GPS de série ? \n Retrouve sa rivière natale", opts: ["Le saumon", "Un GPS de série", "Les deux"], a: 0, ex: "Le saumon revient pondre dans sa rivière natale après des années en mer, guidé par l'odeur chimique de l'eau où il est né." },
      { q: "L'anguille ou un globe-trotter ? \n Traverse l'Atlantique pour l'amour", opts: ["L'anguille", "Un globe-trotter", "Les deux"], a: 2, ex: "Les deux traversent l'Atlantique pour l'amour : l'anguille européenne va frayer dans la mer des Sargasses, des milliers de kilomètres de sa rivière." },
      { q: "La narvale ou une licorne ? \n Porte une longue défense en spirale", opts: ["La narvale", "Une licorne", "Les deux"], a: 0, ex: "Le narvale mâle porte une longue défense en spirale, une canine géante truffée de nerfs : la licorne des mers, elle, reste imaginaire." },
      { q: "Le cachalot ou un klaxon de brume ? \n Émet jusqu'à 230 décibels", opts: ["Le cachalot", "Un klaxon de brume", "Les deux"], a: 0, ex: "Le cachalot émet des clics jusqu'à 230 décibels, le son le plus fort du règne animal : de quoi assommer un calmar dans le noir." },
      { q: "Le cachalot ou un plongeur des abysses ? \n Chasse le calmar géant", opts: ["Le cachalot", "Un plongeur", "Les deux"], a: 0, ex: "Le cachalot chasse le calmar géant à plus de 2 000 m de profondeur : les cicatrices de ventouses sur sa peau racontent les combats." },
      { q: "L'orque ou un stratège militaire ? \n Chasse le grand requin blanc", opts: ["L'orque", "Un stratège", "Les deux"], a: 0, ex: "L'orque, super-prédatrice des océans, chasse le grand requin blanc, parfois en le retournant sur le dos pour le paralyser." },
      { q: "Un requin retourné ou un ours en peluche ? \n Devient tout mou", opts: ["Un requin retourné", "Un ours en peluche", "Les deux"], a: 2, ex: "Retourné sur le dos, le requin entre en transe tonique et devient tout mou ; l'ours en peluche, lui, n'a jamais eu de muscles." },
      { q: "Le bernard-l'hermite ou un locataire en déménagement ? \n Change de coquille pour grandir", opts: ["Le bernard-l'hermite", "Un locataire", "Les deux"], a: 2, ex: "Les deux changent de coquille : le bernard-l'hermite troque la sienne pour une plus grande en grandissant, le locataire cherche mieux en déménageant." },
      { q: "L'étoile de mer ou une cantine à ciel ouvert ? \n Sort son estomac pour manger", opts: ["L'étoile de mer", "Une cantine", "Les deux"], a: 0, ex: "L'étoile de mer sort son estomac par la bouche, enveloppe la moule et la digère sur place avant de tout rentrer : la cantine, elle, sert en barquette." },
      { q: "L'étoile de mer ou la salamandre ? \n Repousse un membre perdu", opts: ["L'étoile de mer", "La salamandre", "Les deux"], a: 2, ex: "Les deux repoussent : l'étoile de mer régénère un bras entier, la salamandre une patte ou une queue, grâce à leurs cellules souches." },
      { q: "Le ver lacet ou un ruban de ménage ? \n Dépasse les 50 mètres", opts: ["Le ver lacet", "Un ruban", "Les deux"], a: 0, ex: "Le ver lacet s'étire au-delà de 50 mètres dans les failles rocheuses : l'un des plus longs animaux du monde, loin des rubans de ménage." },
      { q: "Le ver planaire ou un magicien ? \n Se reconstitue à partir d'un fragment", opts: ["Le ver planaire", "Un magicien", "Les deux"], a: 2, ex: "Coupé en fragments, le ver planaire régénère plusieurs vers complets à partir d'un seul morceau : de la vraie magie cellulaire." },
      { q: "La sangsue ou l'infirmière de campagne ? \n Soignait les malades jadis", opts: ["La sangsue", "L'infirmière de campagne", "Les deux"], a: 2, ex: "Jadis, on appliquait des sangsues pour soigner presque tout : la saignée était une panacée. L'infirmière de campagne, elle, avait vraiment le diplôme." },
      { q: "La sangsue ou l'aspirine ? \n Fluidifie le sang", opts: ["La sangsue", "L'aspirine", "Les deux"], a: 2, ex: "Les deux fluidifient : la salive de la sangsue contient de l'hirudine, un anticoagulant puissant, et l'aspirine fluidifie le sang en pharmacie." },
      { q: "L'étoile de mer ou une griffe de levage ? \n Ouvre les moules à la force brute", opts: ["L'étoile de mer", "Une griffe", "Les deux"], a: 0, ex: "L'étoile de mer écarte les valves de la moule à la force de ses bras et de ses centaines de pieds à succion, jusqu'à ce qu'elle cède." },
      { q: "Le chameau ou un camion citerne ? \n Boit 100 litres d'un coup", opts: ["Le chameau", "Un camion citerne", "Les deux"], a: 0, ex: "Le chameau boit jusqu'à 100 litres d'un coup pour refaire ses réserves ; le camion citerne, lui, se remplit à la pompe." },
      { q: "La bosse du chameau ou une banque ? \n Stocke la graisse de réserve", opts: ["La bosse du chameau", "Une banque", "Les deux"], a: 2, ex: "La bosse du chameau est une réserve de graisse, transformée en énergie et en eau quand le désert s'éternise : une vraie banque de survie." },
      { q: "Les cils du chameau ou un masque de chantier ? \n Protègent du sable", opts: ["Les cils du chameau", "Un masque", "Les deux"], a: 2, ex: "Les deux protègent du sable : les cils doubles du chameau et ses narines à clapet filtrent le vent, comme un masque de chantier." },
      { q: "Le poisson-pierre ou un tapis ? \n Se cache à plat dans le sable", opts: ["Le poisson-pierre", "Un tapis", "Les deux"], a: 2, ex: "Les deux se cachent à plat : le poisson-pierre s'enterre dans le sable, invisible et venimeux, le tapis disparaît sous les meubles." },
      { q: "Le poisson-globe ou un hérisson ? \n Se hérisse de piquants", opts: ["Le poisson-globe", "Un hérisson", "Les deux"], a: 0, ex: "Gonflé, le poisson-globe hérisse de vrais piquants qui sortent de sa peau : un oursin de mer. Le hérisson, lui, les porte en permanence." },
      { q: "Le mérou ou un gardien de nuit ? \n Change de sexe en vieillissant", opts: ["Le mérou", "Un gardien", "Les deux"], a: 0, ex: "Le mérou change de sexe en vieillissant : beaucoup naissent femelles puis deviennent mâles. Le gardien de nuit, lui, ne change que de service." },
      { q: "Le poisson archer ou un sniper ? \n Crache sur ses proies", opts: ["Le poisson archer", "Un sniper", "Les deux"], a: 0, ex: "Le poisson archer crache un jet d'eau sur les insectes au-dessus de la surface et les fait tomber dans sa bouche : un sniper qui tire des gouttes." },
      { q: "L'hippocampe ou une coccinelle ? \n Se déplace à la verticale", opts: ["L'hippocampe", "Une coccinelle", "Les deux"], a: 0, ex: "L'hippocampe se déplace à la verticale, propulsé par une petite nageoire dorsale qui vibre des dizaines de fois par seconde." },
      { q: "La loutre ou un enfant turbulent ? \n Fait des toboggans pour le plaisir", opts: ["La loutre", "Un enfant turbulent", "Les deux"], a: 2, ex: "Les deux s'amusent : les loutres dévalent des toboggans de boue et de neige pour le plaisir, l'enfant turbulent les imite au parc." },
      { q: "La loutre ou un dormeur léger ? \n Flotte sur le dos pour dormir", opts: ["La loutre", "Un dormeur léger", "Les deux"], a: 0, ex: "La loutre flotte sur le dos pour dormir, ancrée aux algues pour ne pas dériver : son lit de rivière flottant." },
      { q: "Le huard ou un cor de chasse ? \n S'entend à des kilomètres sur le lac", opts: ["Le huard", "Un cor de chasse", "Les deux"], a: 0, ex: "Le cri du huard porte à des kilomètres sur les lacs du Grand Nord : un cor de brume vivant, très demandé au cinéma." },
      { q: "Le canard ou un bouchon ? \n Remonte toujours à la surface", opts: ["Le canard", "Un bouchon", "Les deux"], a: 2, ex: "Le duvet du canard est imperméable et son corps flotte : il remonte toujours à la surface, comme un bouchon de liège." },
      { q: "La mouette ou un casse-croûte volant ? \n Pique les frites sur les digues", opts: ["La mouette", "Un casse-croûte", "Les deux"], a: 2, ex: "Les deux piquent les frites : la mouette fond sur le cornet posé sur la digue, le casse-croûte volant sur celui du frigo." },
      { q: "Un chameau ou un dromadaire ? \n Possède deux bosses", opts: ["Un chameau", "Un dromadaire", "Les deux"], a: 0, ex: "Le chameau porte deux bosses, le dromadaire une seule. Un duel devenu un classique du jeu." }
   ];
   /* Fournée manuscrite n°7 (duels Sel ou poivre). */
   const SEL_PEPPER6 = [
      { q: "Le Soleil ou une centrale nucléaire ? \n Fusionne des atomes pour briller", opts: ["Le Soleil", "Une centrale", "Les deux"], a: 0, ex: "Le Soleil fusionne 600 millions de tonnes d'hydrogène par seconde : la centrale nucléaire, elle, se contente de fission, moins énergétique." },
      { q: "La Lune ou un parasite de voyage ? \n Montre toujours la même face", opts: ["La Lune", "Un parasite", "Les deux"], a: 0, ex: "La Lune montre toujours la même face : sa rotation est verrouillée sur sa révolution par les marées terrestres." },
      { q: "Mercure ou un coureur de fond ? \n File à 47 km par seconde autour du Soleil", opts: ["Mercure", "Un coureur", "Les deux"], a: 0, ex: "Mercure file à 47 km par seconde autour du Soleil : la planète la plus rapide, dopée par sa proximité au four principal." },
      { q: "Vénus ou un four solaire ? \n Affiche 460°C de surface", opts: ["Vénus", "Un four solaire", "Les deux"], a: 0, ex: "Vénus affiche 460 °C en surface sous son effet de serre d'enfer : de quoi faire fondre le plomb, records du four solaire battus." },
      { q: "Mars ou un désert poussiéreux ? \n Perd ses tempêtes de poussière mondiales", opts: ["Mars", "Un désert", "Les deux"], a: 2, ex: "Les deux : Mars est un désert poussiéreux balayé par des tempêtes capables d'envelopper la planète entière pendant des semaines." },
      { q: "Jupiter ou un sumo ? \n Pèse plus lourd que toutes les autres planètes réunies", opts: ["Jupiter", "Un sumo", "Les deux"], a: 0, ex: "Jupiter pèse plus lourd que toutes les autres planètes du système solaire réunies, et de loin : 2,5 fois la masse de Saturne." },
      { q: "Saturne ou un canard en plastique ? \n Flotterait sur l'eau, moins dense qu'elle", opts: ["Saturne", "Un canard en plastique", "Les deux"], a: 0, ex: "Saturne est moins dense que l'eau : dans un océan géant, elle flotterait, comme un canard en plastique dans une baignoire." },
      { q: "Uranus ou un canoniste ? \n Roule couchée sur le côté", opts: ["Uranus", "Un canoniste", "Les deux"], a: 0, ex: "Uranus roule couchée sur le côté, l'axe incliné à 98 degrés, probablement suite à une collision géante dans sa jeunesse." },
      { q: "Neptune ou un skieur de vitesse ? \n Souffle des vents à 2 000 km/h", opts: ["Neptune", "Un skieur", "Les deux"], a: 0, ex: "Neptune souffle des vents à plus de 2 000 km/h, les plus rapides du système solaire : le skieur de vitesse reste à 250." },
      { q: "Un trou noir ou une bouche de métro ? \n Avale tout ce qui passe trop près", opts: ["Un trou noir", "Une bouche de métro", "Les deux"], a: 0, ex: "Le trou noir avale tout ce qui franchit son horizon, même la lumière ; la bouche de métro, elle, ne prend que les voyageurs pressés." },
      { q: "Une comète ou un rayon de soleil sale ? \n Traîne une queue de poussière", opts: ["Une comète", "Un rayon", "Les deux"], a: 0, ex: "La comète traîne une queue de poussière et de gaz soufflée par le vent solaire, parfois sur des millions de kilomètres." },
      { q: "La Voie lactée ou une barre chocolatée ? \n Contient des milliards d'étoiles", opts: ["La Voie lactée", "Une barre", "Les deux"], a: 0, ex: "La Voie lactée contient 100 à 400 milliards d'étoiles ; la barre chocolatée, elle, contient surtout du sucre." },
      { q: "Un astronaute ou un poisson rouge ? \n Grandit un peu en apesanteur", opts: ["Un astronaute", "Un poisson rouge", "Les deux"], a: 0, ex: "En apesanteur, la colonne de l'astronaute se décompresse : il grandit de 3 à 5 cm, puis reprend sa taille au retour sur Terre." },
      { q: "La Station spatiale ou un flatshare ? \n Onze personnes s'y croisent en orbite", opts: ["La Station spatiale", "Un flatshare", "Les deux"], a: 2, ex: "Les deux hébergent du monde : l'ISS, colocation en orbite, a accueilli jusqu'à 13 personnes — le flatshare londonien rarement autant." },
      { q: "Neil Armstrong ou un promeneur du dimanche ? \n Laisse des empreintes éternelles", opts: ["Neil Armstrong", "Un promeneur", "Les deux"], a: 0, ex: "Les empreintes d'Armstrong sont gravées pour des millions d'années, faute de vent lunaire ; le promeneur du dimanche laisse des traces dans la boue." },
      { q: "La lumière ou un courrier prioritaire ? \n Met 8 minutes à venir du Soleil", opts: ["La lumière", "Un courrier", "Les deux"], a: 0, ex: "La lumière du Soleil met 8 minutes et 20 secondes à nous parvenir : le courrier prioritaire, lui, exige un timbre en plus." },
      { q: "Le vide spatial ou un congélateur industriel ? \n Descend vers -270°C", opts: ["Le vide spatial", "Un congélateur", "Les deux"], a: 0, ex: "L'espace descend vers -270 °C, juste au-dessus du zéro absolu : le congélateur industriel reste vers -40, en usine." },
      { q: "Une étoile filante ou un grillon ? \n Ne dure qu'un éclair", opts: ["Une étoile filante", "Un grillon", "Les deux"], a: 0, ex: "Une étoile filante n'est qu'un grain de poussière qui brûle en une demi-seconde dans l'atmosphère : un éclair de comète, sans comète au sens propre." },
      { q: "Le Soleil ou une chaufferie géante ? \n Finira en géante rouge boursouflée", opts: ["Le Soleil", "Une chaufferie", "Les deux"], a: 0, ex: "Dans 5 milliards d'années, le Soleil gonflera en géante rouge et engloutira Mercure et Vénus : la chaufferie rendra son tablier, en beauté." },
      { q: "Un satellite GPS ou un facteur de l'espace ? \n Envoie des repères toute la journée", opts: ["Un satellite GPS", "Un facteur", "Les deux"], a: 2, ex: "Les deux guident : chaque satellite GPS envoie ses signaux horodatés en continu, et le facteur de l'espace livre des repères à la minute." },
      { q: "Proxima du Centaure ou un voisin discret ? \n Habite à 4 années-lumière", opts: ["Proxima du Centaure", "Un voisin", "Les deux"], a: 0, ex: "Proxima du Centaure habite à 4,2 années-lumière : notre voisine d'étoile la plus proche, mais invisible à l'œil nu." },
      { q: "Le foie ou un chat revenant ? \n Repousse après une ablation partielle", opts: ["Le foie", "Un chat", "Les deux"], a: 0, ex: "Le foie est le seul organe humain capable de repousser après une ablation partielle : il regagne sa taille en quelques mois." },
      { q: "La langue ou un gymnaste ? \n Le seul muscle attaché d'un seul côté", opts: ["La langue", "Un gymnaste", "Les deux"], a: 0, ex: "La langue est le seul muscle attaché à un seul bout ; le gymnaste, lui, s'attache à ses agrès des deux côtés." },
      { q: "La peau ou un survêtement ? \n Couvre environ 2 m² de surface", opts: ["La peau", "Un survêtement", "Les deux"], a: 0, ex: "La peau couvre environ 2 m² de surface : le plus grand organe du corps, taillé comme un survêtement sur mesure." },
      { q: "Les os ou une agence immobilière ? \n Logent la moelle osseuse", opts: ["Les os", "Une agence", "Les deux"], a: 0, ex: "Les os logent la moelle qui fabrique les cellules du sang : une agence immobilière spécialisée, locataire vital." },
      { q: "La mâchoire ou une pince de jardinier ? \n Le muscle le plus fort pour sa taille", opts: ["La mâchoire", "Une pince", "Les deux"], a: 0, ex: "Le masseter de la mâchoire est le muscle le plus fort rapporté à sa taille : jusqu'à 90 kg sur les molaires. La pince de jardinier s'incline." },
      { q: "La paupière ou un essuie-glace ? \n Le muscle le plus rapide du corps", opts: ["La paupière", "Un essuie-glace", "Les deux"], a: 2, ex: "Les deux clignent vite : le muscle de la paupière est le plus rapide du corps, et l'essuie-glace balaie pareil à l'avant du pare-brise." },
      { q: "Le cerveau ou un radiateur économe ? \n 2% du poids, 20% de l'oxygène", opts: ["Le cerveau", "Un radiateur", "Les deux"], a: 0, ex: "Le cerveau pèse 2 % du corps mais consomme 20 % de l'oxygène, même la nuit : le radiateur économe, lui, se met en veille." },
      { q: "Le cœur ou un métronome infatigable ? \n Bat environ 100 000 fois par jour", opts: ["Le cœur", "Un métronome", "Les deux"], a: 0, ex: "Le cœur bat environ 100 000 fois par jour sans congé ni week-end : le métronome infatigable reste au conservatoire." },
      { q: "Les reins ou une station d'épuration ? \n Filtrent le sang en continu", opts: ["Les reins", "Une station", "Les deux"], a: 0, ex: "Les reins filtrent le sang en continu, 180 litres par jour : une station d'épuration intégrée, sans interruption de service." },
      { q: "L'estomac ou une cave acide ? \n Digère avec de l'acide chlorhydrique", opts: ["L'estomac", "Une cave", "Les deux"], a: 0, ex: "L'estomac digère avec de l'acide chlorhydrique, un pH entre 1 et 2 : la cave acide, elle, se contente de faire vieillir le vin." },
      { q: "Les intestins ou un parcours de santé ? \n Enroulés sur 7 à 9 mètres", opts: ["Les intestins", "Un parcours", "Les deux"], a: 0, ex: "Les intestins s'enroulent sur 7 à 9 mètres dans l'abdomen : le parcours de santé, lui, plafonne à 400 m." },
      { q: "L'appendice ou un garde-manger ? \n Stocke des bactéries amies", opts: ["L'appendice", "Un garde-manger", "Les deux"], a: 0, ex: "L'appendice stocke des bactéries amies, une réserve pour relancer la flore intestinale : un garde-manger de sécurité longtemps sous-estimé." },
      { q: "Le hoquet ou un moteur qui cale ? \n Le diaphragme tousse par spasmes", opts: ["Le hoquet", "Un moteur", "Les deux"], a: 0, ex: "Le hoquet vient du diaphragme qui se contracte par spasmes, comme un moteur qui cale avant de repartir." },
      { q: "Les sourcils ou un pare-brise ? \n Bloquent la sueur avant les yeux", opts: ["Les sourcils", "Un pare-brise", "Les deux"], a: 0, ex: "Les sourcils dévient la sueur du front avant qu'elle n'atteigne les yeux : un pare-brise naturel, fourni d'origine." },
      { q: "Les ongles ou une peinture fraîche ? \n Avancent de 3 mm par mois", opts: ["Les ongles", "Une peinture", "Les deux"], a: 0, ex: "Les ongles poussent d'environ 3 mm par mois, encore plus lentement aux pieds : la peinture fraîche, elle, ne pousse pas du tout." },
      { q: "Le nombril ou une étiquette d'origine ? \n Cicatrice du cordon ombilical", opts: ["Le nombril", "Une étiquette", "Les deux"], a: 0, ex: "Le nombril est la cicatrice du cordon ombilical tombé après la naissance : l'étiquette d'origine de chaque humain." },
      { q: "Les globules rouges ou des routiers pressés ? \n Livrent l'oxygène sans pause", opts: ["Les globules rouges", "Des routiers", "Les deux"], a: 0, ex: "Les globules rouges livrent l'oxygène sans pause dans des milliers de kilomètres de vaisseaux : des routiers pressés, en sens unique." },
      { q: "La sueur ou une climatisation ? \n Rafraîchit le corps en s'évaporant", opts: ["La sueur", "Une climatisation", "Les deux"], a: 2, ex: "Les deux rafraîchissent : la sueur évapore la chaleur de la peau, la climatisation celle du salon. Même physique, même effet." },
      { q: "Le sommeil paradoxal ou un cinéaste ? \n Projette vos rêves les yeux fermés", opts: ["Le sommeil paradoxal", "Un cinéaste", "Les deux"], a: 0, ex: "Le sommeil paradoxal projette vos rêves, les yeux fermés et le corps paralysé : le cinéaste interne ne dort jamais vraiment." },
      { q: "Les articulations ou des bouchons de champagne ? \n Éclatent à cause de bulles de gaz", opts: ["Les articulations", "Des bouchons", "Les deux"], a: 0, ex: "Les craquements des articulations viennent de bulles de gaz qui éclatent dans le liquide synovial : des mini bouchons de champagne." },
      { q: "L'ouïe ou un vieux vinyle ? \n Tourne encore à 90 ans", opts: ["L'ouïe", "Un vieux vinyle", "Les deux"], a: 0, ex: "L'ouïe fonctionne encore à 90 ans, même émoussée dans les aigus : le vieux vinyle, lui, gratte, mais il tourne." },
      { q: "La rétine ou un capteur photo ? \n Transforme la lumière en messages", opts: ["La rétine", "Un capteur", "Les deux"], a: 0, ex: "La rétine transforme la lumière en messages nerveux : le capteur photo du cerveau, 500 millions d'années de mise au point." },
      { q: "Jupiter ou Saturne ? \n Est la plus grande planète du système solaire", opts: ["Jupiter", "Saturne", "Les deux"], a: 0, ex: "Jupiter est la plus grande planète du système solaire ; Saturne, plus légère, compense avec ses anneaux." }
   ];
   /* Fournée manuscrite n°8 (duels Sel ou poivre). */
   const SEL_PEPPER7 = [
      { q: "Le miel ou un conservateur de musée ? \n Ne pourrit jamais", opts: ["Le miel", "Un conservateur", "Les deux"], a: 0, ex: "Le miel ne pourrit jamais : très peu d'eau, acidité naturelle et peroxyde font le vide autour des bactéries. Des pots vieux de 3 000 ans sont restés comestibles." },
      { q: "Le safran ou l'or ? \n Se vend au prix fort au kilo", opts: ["Le safran", "L'or", "Les deux"], a: 0, ex: "Le safran est l'épice la plus chère du monde, plusieurs milliers d'euros le kilo : 150 000 fleurs pour un kilo. L'or reste au-dessus, mais le safran règne sur les étals." },
      { q: "La tomate ou un fruit déguisé ? \n Se cache parmi les légumes", opts: ["La tomate", "Un fruit déguisé", "Les deux"], a: 0, ex: "La tomate est un fruit pour le botaniste, puisqu'elle porte des graines, et un légume pour le cuisinier : le déguisement le plus réussi de l'étal." },
      { q: "Le piment ou un immeuble en feu ? \n Monte le thermomètre en bouche", opts: ["Le piment", "Un immeuble", "Les deux"], a: 0, ex: "La capsaïcine du piment trompe les récepteurs de douleur de la bouche : un faux incendie très réel qui monte le thermomètre en trompe-l'œil." },
      { q: "Le lait ou un extincteur ? \n Éteint le feu du piment", opts: ["Le lait", "Un extincteur", "Les deux"], a: 2, ex: "Les deux éteignent : la caséine du lait lave la capsaïcine, liposoluble, là où l'eau ne fait qu'étaler le feu. L'extincteur a le même réflexe." },
      { q: "Le pop-corn ou un feu d'artifice ? \n Explose sous la chaleur", opts: ["Le pop-corn", "Un feu d'artifice", "Les deux"], a: 0, ex: "Le grain de maïs à pop-corn enferme une goutte d'eau sous coque : chauffée, la pression monte jusqu'à l'explosion en fleur d'amidon." },
      { q: "Le fugu ou un plat de roulette russe ? \n Exige un cuisinier diplômé", opts: ["Le fugu", "Un plat de casino", "Les deux"], a: 2, ex: "Le fugu exige au Japon un cuisinier diplômé : sa tétrodotoxine est mortelle sans antidote. La roulette russe fait pareil, avec moins de préparation." },
      { q: "La margherita ou un drapeau ? \n Porte les couleurs de l'Italie", opts: ["La margherita", "Un drapeau", "Les deux"], a: 2, ex: "Les deux portent vert, blanc, rouge : la margherita a été composée en 1889 en l'honneur de la reine — un drapeau comestible." },
      { q: "Le sushi ou un bento de précision ? \n Né comme conserve de poisson", opts: ["Le sushi", "Un bento", "Les deux"], a: 0, ex: "Le sushi est né comme conserve : le poisson était pressé dans du riz fermenté, qu'on jetait. Le Japon a renversé la recette en mets frais." },
      { q: "Le chocolat ou une boisson d'empereurs ? \n Se buvait amer avant d'être sucré", opts: ["Le chocolat", "Une boisson d'empereurs", "Les deux"], a: 0, ex: "Le chocolat des Aztèques se buvait amer et épicé, sans un gramme de sucre ; l'Europe ne l'a adouci qu'au XVIIe siècle." },
      { q: "La vanille ou un orchidée espiègle ? \n Pousse sur une liane fleurie", opts: ["La vanille", "Une orchidée", "Les deux"], a: 0, ex: "La vanille est la seule orchidée comestible : sa gousse pousse sur une liane, fécondée à la main, fleur par fleur." },
      { q: "L'ail ou un repoussoir de vampires ? \n Se dispute la première place", opts: ["L'ail", "Un repoussoir", "Les deux"], a: 0, ex: "L'ail a servi de médecine et de repoussoir de vampires dans le folklore d'Europe de l'Est : la panacée la plus parfumée du comptoir." },
      { q: "Le roquefort ou un fromage de grotte ? \n Affine dans les caves de Combalou", opts: ["Le roquefort", "Un fromage de grotte", "Les deux"], a: 2, ex: "Les deux affinent en cave : le roquefort mûrit dans les grottes de Combalou, à Roquefort-sur-Soulzon, sur un pain oublié providentiel." },
      { q: "Le camembert ou un moine ? \n Doit sa recette à un secret de monastère", opts: ["Le camembert", "Un moine", "Les deux"], a: 0, ex: "La légende dit que Marie Harel, de Vimoutiers, a reçu le secret du brie d'un prêtre en fuite pendant la Révolution : le camembert, né d'un secret de monastère." },
      { q: "La baguette ou une baguette de chef ? \n Se portent toutes les deux fièrement", opts: ["La baguette", "Une baguette de chef", "Les deux"], a: 2, ex: "Jeu de mots assumé : la baguette de pain sous le bras, celle du chef d'orchestre en main — les deux se portent fièrement." },
      { q: "Le croissant ou un croissant de lune ? \n A une forme empruntée aux étoiles", opts: ["Le croissant", "Un croissant de lune", "Les deux"], a: 2, ex: "Les deux empruntent leur forme à la lune : le croissant de lune du ciel, et le croissant du kipferl viennois, célébré après un siège victorieux." },
      { q: "Le ketchup ou une sauce de Canton ? \n Part d'une recette asiatique fermentée", opts: ["Le ketchup", "Une sauce de Canton", "Les deux"], a: 0, ex: "Le ketchup part du kôe-chiap, une sauce fermentée de Canton à base de poisson, avant de rencontrer la tomate en Amérique." },
      { q: "Le bœuf bourguignon ou un élixir de cave ? \n Mariner au vin rouge le rend tendre", opts: ["Le bœuf bourguignon", "Un élixir", "Les deux"], a: 2, ex: "Les deux doivent tout au vin : la marinade au rouge attendrit et parfume le bœuf, l'élixir de cave se débouche en attendant." },
      { q: "La blanquette ou une blanquette d'examens ? \n Rien à voir, l'une est servie en sauce", opts: ["La blanquette", "Une blanquette d'examens", "Les deux"], a: 0, ex: "La blanquette de veau se sert en sauce blanche ; la blanquée d'examens est l'épreuve de sauvetage du brevet — sans sauce ni beurre." },
      { q: "La tarte Tatin ou un accident de cuisine ? \n Née d'une tarte renversée rattrapée à la hâte", opts: ["La tarte Tatin", "Un accident", "Les deux"], a: 2, ex: "Les deux naissent d'un raté : la légende dit que les sœurs Tatin ont renversé leur tarte aux pommes et l'ont rattrapée en la recuisant. Succès immédiat." },
      { q: "L'escargot ou un dietéticien ? \n Riche en protéines et pauvre en gras", opts: ["L'escargot", "Un dietéticien", "Les deux"], a: 0, ex: "L'escargot est riche en protéines et pauvre en gras : le dietéticien le validerait, s'il n'était pas noyé dans le beurre persillé." },
      { q: "L'huître ou un calendrier de marées ? \n Se consomme surtout les mois en R, selon la tradition", opts: ["L'huître", "Un calendrier", "Les deux"], a: 0, ex: "La tradition conseille les huîtres les mois en R, de septembre à avril : hors saison, elles deviennent laiteuses et la chaleur ne pardonne pas." },
      { q: "La moutarde ou une pique-nique de Dijon ? \n Montre enflée quand on la pousse à bout", opts: ["La moutarde", "Une pique-nique", "Les deux"], a: 0, ex: "La moutarde monte au nez dès qu'on la presse : la graine broyée libère son souffle mordant. Le pique-nique, lui, se presse plutôt vers midi." },
      { q: "Le pain d'épices ou un cadeau de foire ? \n Se décore à Pâques comme à Noël", opts: ["Le pain d'épices", "Un cadeau de foire", "Les deux"], a: 2, ex: "Les deux se décorent : le pain d'épices se pare de glace et de motifs à Noël comme à Pâques, cadeau de foire par excellence." },
      { q: "La choucroute ou un plat de patate ? \n De la famille de la marmite de fête", opts: ["La choucroute", "Un plat de patate", "Les deux"], a: 0, ex: "La choucroute est du chou fermenté, tête de la marmite de fête alsacienne, servie avec ses saucisses et ses pommes de terre." },
      { q: "La tapa ou un casse-croûte debout ? \n Se mange en une bouchée au comptoir", opts: ["La tapa", "Un casse-croûte", "Les deux"], a: 2, ex: "Les deux se mangent debout : la tapa se croque en une bouchée au comptoir espagnol, le casse-croûte en trois au chantier." },
      { q: "La pizza napolitaine ou un patrimoine de l'humanité ? \n Inscrire à l'UNESCO, c'est fait", opts: ["La pizza", "Un patrimoine", "Les deux"], a: 2, ex: "Les deux sont classés : l'art du pizzaiuolo napolitain est inscrit au patrimoine culturel immatériel de l'humanité depuis 2017." },
      { q: "Le sashimi ou un couteau de samouraï ? \n Se coupe en tranches parfaites", opts: ["Le sashimi", "Un couteau", "Les deux"], a: 0, ex: "Le sashimi se coupe en tranches parfaites, à la jonction des fibres, avec un couteau digne d'un katana de cuisine." },
      { q: "Le kebab ou une broche qui tourne ? \n Découpe en fines lamelles", opts: ["Le kebab", "Une broche", "Les deux"], a: 2, ex: "Les deux tournent : la viande du kebab rôtit sur broche verticale, découpée en fines lamelles au couteau, au fil de la demande." },
      { q: "Le stéthoscope ou un timide ? \n Inventé pour garder ses distances", opts: ["Le stéthoscope", "Un timide", "Les deux"], a: 2, ex: "Les deux gardent leurs distances : le stéthoscope a été inventé parce que Laennec, trop timide, voulait ausculter sans coller son oreille à la poitrine des patientes." },
      { q: "Le velcro ou une promenade de chien ? \n Inventé après des fleurs de bardane", opts: ["Le velcro", "Une promenade", "Les deux"], a: 0, ex: "Le velcro est né des fleurs de bardane accrochées au pelage du chien de l'ingénieur George de Mestral : la promenade du chien, brevetée." },
      { q: "Le Post-it ou un raté utile ? \n Né d'une colle trop faible", opts: ["Le Post-it", "Un raté", "Les deux"], a: 2, ex: "Les deux sont des ratés utiles : la colle du Post-it était trop faible pour tout coller — parfaite pour coller et décoller sans trace." },
      { q: "L'imprimerie ou un moine pressé ? \n Accélère la copie des livres", opts: ["L'imprimerie", "Un moine pressé", "Les deux"], a: 2, ex: "Les deux accélèrent la copie : Gutenberg a mécanisé le travail des moines copistes, un moine pressé n'y suffisant plus." },
      { q: "La montgolfière ou un courage de roi ? \n A volé avec un mouton, un canard et un coq", opts: ["La montgolfière", "Un courage de roi", "Les deux"], a: 0, ex: "La première montgolfière habitée a emporté un mouton, un canard et un coq devant Louis XVI en 1783 : les trois premiers passagers de l'air." },
      { q: "Le braille ou un alphabet de points ? \n Se lit du bout des doigts", opts: ["Le braille", "Un alphabet", "Les deux"], a: 2, ex: "Les deux se lisent du bout des doigts : le braille de Louis Braille, alphabet de points en relief, ouvre la lecture aux non-voyants." },
      { q: "Le paratonnerre ou un cerf-volant ? \n A été testé sous l'orage, prudence en moins", opts: ["Le paratonnerre", "Un cerf-volant", "Les deux"], a: 2, ex: "Les deux flirtent avec l'orage : Franklin a testé l'électricité atmosphérique au cerf-volant, le paratonnerre l'a ensuite domesticée au sol." },
      { q: "Le vaccin de Jenner ou une fermière de campagne ? \n Part d'une observation des vaches", opts: ["Le vaccin", "Une fermière", "Les deux"], a: 0, ex: "Jenner a observé que les trayeuses atteintes de la vaccine, la maladie des vaches, résistaient à la variole : la vaccine a donné son nom au vaccin." },
      { q: "Le cinéma ou un train en gare ? \n A fait sursauter le premier public", opts: ["Le cinéma", "Un train en gare", "Les deux"], a: 2, ex: "Les deux ont fait sursauter : l'Arrivée d'un train en gare de La Ciotat, en 1895, a impressionné le premier public jusqu'à la fuite des rangs." },
      { q: "La radioactivité ou une nuit de labo ? \n A valu deux Nobel à Marie Curie", opts: ["La radioactivité", "Une nuit de labo", "Les deux"], a: 0, ex: "La radioactivité a valu deux Nobel à Marie Curie, en physique puis en chimie : la seule à ce jour couronnée dans deux sciences différentes." },
      { q: "Le ballon de baudruche ou une fuite de gaz ? \n Siffle en se dégonflant", opts: ["Le ballon", "Une fuite de gaz", "Les deux"], a: 2, ex: "Les deux sifflent en se vidant : le ballon de baudruche relâché chante son air, la fuite de gaz chante son alarme." },
      { q: "L'aspirine ou une écorce de saule ? \n En partage la recette ancestrale", opts: ["L'aspirine", "Une écorce", "Les deux"], a: 2, ex: "Les deux partagent la recette : l'aspirine est synthétisée à partir de l'acide salicylique, que l'on tirait jadis de l'écorce de saule." },
      { q: "La roue ou une table de potier ? \n Tourne depuis 5 000 ans", opts: ["La roue", "Une table de potier", "Les deux"], a: 2, ex: "Les deux tournent depuis 5 000 ans : la roue a d'abord servi le tour de potier mésopotamien avant de rouler pour de bon." },
      { q: "Les lunettes ou une bougie ? \n Ont éclairé le travail des moines copistes", opts: ["Les lunettes", "Une bougie", "Les deux"], a: 2, ex: "Les deux ont éclairé les copistes : les lunettes, inventées vers 1280, ont prolongé le travail des moines à la bougie, sauvant des manuscrits." },
      { q: "Le chocolat noir ou le chocolat blanc ? \n Contient généralement du cacao solide", opts: ["Le chocolat noir", "Le chocolat blanc", "Les deux"], a: 0, ex: "Le chocolat noir contient de la fève de cacao et du beurre de cacao ; le blanc ne garde que le beurre : aucun cacao solide." }
   ];
   /* Fournée manuscrite n°9 (duels Sel ou poivre). */
   const SEL_PEPPER8 = [
      { q: "L'Amazone ou un mégapole flottante ? \n Charrie plus d'eau que ses huit concurrents", opts: ["L'Amazone", "Une mégapole flottante", "Les deux"], a: 0, ex: "L'Amazone charrie plus d'eau que ses huit plus grands concurrents réunis : un cinquième de toute l'eau douce qui rejoint les océans." },
      { q: "L'Antarctique ou un désert de glace ? \n Reçoit moins de pluie que le Sahara", opts: ["L'Antarctique", "Un désert de glace", "Les deux"], a: 0, ex: "L'Antarctique reçoit moins de 200 mm de précipitations par an : techniquement un désert, plus sec que le Sahara par endroits." },
      { q: "Le Vatican ou un studio parisien ? \n Tient dans deux boucles de molette", opts: ["Le Vatican", "Un studio parisien", "Les deux"], a: 0, ex: "Le Vatican couvre 44 hectares, le plus petit État du monde : on en fait le tour à pied en moins d'une heure — studio parisien compris dans le loyer." },
      { q: "La Russie ou un colosse aux pieds d'argile ? \n S'étend sur onze fuseaux horaires", opts: ["La Russie", "Un colosse", "Les deux"], a: 0, ex: "La Russie s'étend sur 11 fuseaux horaires : quand Vladivostok dîne, Kaliningrad pense déjà au déjeuner." },
      { q: "La France ou un collectionneur de fuseaux ? \n En possède douze grâce à l'outre-mer", opts: ["La France", "Un collectionneur", "Les deux"], a: 2, ex: "Les deux comptent : la France couvre 12 fuseaux grâce à l'outre-mer, record mondial — la collection la plus fournie de la planète." },
      { q: "Le Pacifique ou une autoroute de poissons ? \n Couvre un tiers de la planète", opts: ["Le Pacifique", "Une autoroute", "Les deux"], a: 0, ex: "Le Pacifique couvre un tiers de la planète : tous les continents tiendraient dedans, avec de la place pour l'autoroute de poissons." },
      { q: "La mer Morte ou un transat ? \n On y flotte sans faire un seul mouvement", opts: ["La mer Morte", "Un transat", "Les deux"], a: 2, ex: "Les deux font flotter : la mer Morte, dix fois plus salée que l'océan, vous tient sans mouvement, le transat vous porte en sirotant." },
      { q: "L'Everest ou un plongeoir du ciel ? \n Grandit encore de quelques millimètres par an", opts: ["L'Everest", "Un plongeoir", "Les deux"], a: 0, ex: "L'Everest grandit encore de quelques millimètres par an : la poussée de l'Inde sous l'Asie ne s'est pas arrêtée." },
      { q: "Le Groenland ou une île mal nommée ? \n Est couvert de glace à 80%", opts: ["Le Groenland", "Une île mal nommée", "Les deux"], a: 2, ex: "Les deux : le Groenland, terre verte selon la publicité d'Erik le Rouge, est couvert de glace à 80 % — le plus beau mensonge immobilier de l'histoire." },
      { q: "Le Chili ou une allumette géante ? \n S'étire sur 4 300 kilomètres", opts: ["Le Chili", "Une allumette géante", "Les deux"], a: 0, ex: "Le Chili s'étire sur 4 300 km du nord au sud pour 300 km de large : l'allumette de l'Amérique du Sud." },
      { q: "Le canal de Panama ou un raccourci de luxe ? \n Évite de contourner un continent", opts: ["Le canal de Panama", "Un raccourci", "Les deux"], a: 2, ex: "Les deux économisent : le canal de Panama évite le détour par le cap Horn, soit 15 000 km de moins — le raccourci de luxe, à péage." },
      { q: "Le détroit de Gibraltar ou un couloir de bus ? \n Sépare deux continents en 14 km", opts: ["Le détroit de Gibraltar", "Un couloir de bus", "Les deux"], a: 0, ex: "Le détroit de Gibraltar sépare l'Europe de l'Afrique en 14 km : nageurs et couloirs de bus le franchissent en une matinée." },
      { q: "Tokyo ou une fourmilière polie ? \n Empile 37 millions d'habitants", opts: ["Tokyo", "Une fourmilière", "Les deux"], a: 0, ex: "Tokyo empile 37 millions d'habitants dans sa métropole : la fourmilière la plus polie du monde." },
      { q: "Le Danube ou un eurotour ? \n Traverse dix pays", opts: ["Le Danube", "Un eurotour", "Les deux"], a: 0, ex: "Le Danube traverse dix pays, de l'Allemagne à la mer Noire : l'eurotour fluvial par excellence." },
      { q: "Les Galápagos ou un laboratoire d'évolution ? \n A inspiré Darwin", opts: ["Les Galápagos", "Un laboratoire", "Les deux"], a: 0, ex: "Les Galápagos ont inspiré Darwin : les pinsons différents de chaque île ont fait naître la théorie de l'évolution — le laboratoire vivant." },
      { q: "Le Salto Angel ou une échelle cassée ? \n Tombe de près d'un kilomètre", opts: ["Le Salto Angel", "Une échelle cassée", "Les deux"], a: 0, ex: "Le Salto Angel tombe de 979 m au Venezuela : la plus haute chute d'eau du monde, l'échelle cassée rend son âme avant la fin." },
      { q: "La Sardaigne ou un fromage vivant ? \n Abrite les casu marzu avec leurs larves", opts: ["La Sardaigne", "Un fromage vivant", "Les deux"], a: 0, ex: "La Sardaigne abrite le casu marzu, fromage peuplé de larves vivantes : interdit à la vente, le seul fromage qui bouge encore dans l'assiette." },
      { q: "La Russie ou un frigo géant ? \n Abrite Oïmiakon, village le plus froid habité", opts: ["La Russie", "Un frigo géant", "Les deux"], a: 0, ex: "La Russie abrite Oïmiakon, le village habité le plus froid du monde : jusqu'à -50 °C l'hiver, le frigo géant du pays." },
      { q: "L'Australie ou un panier à corne ? \n Recèle des animaux qui n'existent nulle part ailleurs", opts: ["L'Australie", "Un panier à corne", "Les deux"], a: 0, ex: "L'Australie abrite une faune unique au monde : marsupiaux, ornithorynques et diables de Tasmanie, nés de son long isolement." },
      { q: "Le Sahara ou un stock de sable de plage ? \n Recouvre une taille des États-Unis", opts: ["Le Sahara", "Un stock de sable", "Les deux"], a: 0, ex: "Le Sahara recouvre environ la taille des États-Unis : 9 millions de km² de sable et de pierre, le plus grand désert chaud du monde." },
      { q: "La montagne de table ou un plateau du petit-déjeuner ? \n Domine Le Cap", opts: ["La montagne de la Table", "Un plateau du petit-déjeuner", "Les deux"], a: 0, ex: "La montagne de la Table domine Le Cap en Afrique du Sud : son plateau caractéristique, souvent drapé de sa nappe de nuages." },
      { q: "L'Islande ou une centrale géothermique ? \n Chauffe ses maisons avec ses volcans", opts: ["L'Islande", "Une centrale géothermique", "Les deux"], a: 0, ex: "L'Islande chauffe ses maisons avec ses volcans : la géothermie alimente tuyaux et piscines — tout le pays est une centrale géothermique." },
      { q: "Le marathon ou un messager pressé ? \n Né d'une course pour annoncer une victoire", opts: ["Le marathon", "Un messager pressé", "Les deux"], a: 2, ex: "La légende dit qu'un messager grec a couru de Marathon à Athènes pour annoncer la victoire avant de s'effondrer : le marathon en garde la distance." },
      { q: "Usain Bolt ou un éclair ? \n Boucle le 100 m en 9,58 secondes", opts: ["Usain Bolt", "Un éclair", "Les deux"], a: 0, ex: "Usain Bolt a bouclé le 100 m en 9,58 s à Berlin en 2009 : 37 km/h de pointe, l'éclair de la piste." },
      { q: "Le cricket ou une série trop longue ? \n Peut durer cinq jours sans vainqueur", opts: ["Le cricket", "Une série trop longue", "Les deux"], a: 2, ex: "Les deux s'éternisent : un test-match de cricket dure cinq jours — et peut se terminer sans vainqueur, match nul assumé." },
      { q: "Le badminton ou une balle de fusil ? \n Expédie le volant à plus de 400 km/h", opts: ["Le badminton", "Une balle de fusil", "Les deux"], a: 0, ex: "Le badminton expédie le volant à plus de 400 km/h au smash : le record de vitesse pour un projectile de sport, plumes comprises." },
      { q: "Le tir à la corde ou un bras de fer géant ? \n Fut sport olympique jusqu'en 1920", opts: ["Le tir à la corde", "Un bras de fer géant", "Les deux"], a: 2, ex: "Les deux tirent : le tir à la corde fut sport olympique jusqu'en 1920, le bras de fer géant a failli suivre le même chemin." },
      { q: "Le squash ou un cachot londonien ? \n Est né entre quatre murs de prison", opts: ["Le squash", "Un cachot", "Les deux"], a: 0, ex: "Le squash est né dans une prison londonienne : les détenus de Fleet raquaient une balle contre les murs, d'où le petit ballon noir." },
      { q: "Le rugby ou un trophée de ménage ? \n Doit son ballon ovale à la vessie d'un porc", opts: ["Le rugby", "Un trophée de ménage", "Les deux"], a: 0, ex: "Le ballon ovale du rugby vient d'une vessie de porc gonflée à la bouche : la forme est restée par la physique, pas pour le ménage." },
      { q: "La Coupe du monde ou un meuble à trophées ? \n Le Brésil en a gagné cinq", opts: ["La Coupe du monde", "Un meuble à trophées", "Les deux"], a: 0, ex: "Le Brésil a gagné cinq Coupes du monde, record absolu : le meuble à trophées le plus fourni du football." },
      { q: "Eliud Kipchoge ou un chrono impossible ? \n A couru le marathon en moins de deux heures", opts: ["Eliud Kipchoge", "Un chrono impossible", "Les deux"], a: 2, ex: "Les deux défient le chrono : Kipchoge a couru le marathon en 1 h 59 min 40 en 2019, performance hors compétition — le chrono impossible est tombé." },
      { q: "Le Tour de France ou une caravane publicitaire ? \n Roule depuis 1903", opts: ["Le Tour de France", "Une caravane", "Les deux"], a: 0, ex: "Le Tour de France roule depuis 1903, créé par un journal pour vendre du papier : la caravane publicitaire est arrivée très vite après." },
      { q: "La pétanque ou une partie de quartier ? \n Exige les pieds tanqués, pas question de bouger", opts: ["La pétanque", "Une partie de quartier", "Les deux"], a: 0, ex: "La pétanque exige les pieds tanqués, les pieds joints : on lance sans élan, la partie de quartier au cordeau." },
      { q: "Le foot ou un sport de lords ? \n A été codifié dans les pubs anglais", opts: ["Le foot", "Un sport de lords", "Les deux"], a: 0, ex: "Le football a été codifié dans les pubs et les écoles anglaises au XIXe siècle : la FA naît en 1863. Le sport de lords, c'est plutôt le cricket." },
      { q: "L'ultimate ou un match sans arbitre ? \n Se joue sur l'honneur et le frisbee", opts: ["L'ultimate", "Un match sans arbitre", "Les deux"], a: 2, ex: "L'ultimate se joue sans arbitre, sur l'honneur : les joueurs signalent eux-mêmes les fautes — avec un frisbee en toile de fond." },
      { q: "Le curling ou un ménage sur glace ? \n Balaye la pierre vers la maison", opts: ["Le curling", "Un ménage sur glace", "Les deux"], a: 0, ex: "Le curling consiste à balayer la glace devant la pierre pour la faire glisser droit : le ménage sur glace, brosse comprise." },
      { q: "Le sumo ou un rite de sel ? \n Les lutteurs jettent du sel avant le combat", opts: ["Le sumo", "Un rite de sel", "Les deux"], a: 0, ex: "Les lutteurs de sumo jettent du sel sur l'aire avant le combat : une purification du rite shinto, le sel qui porte bonheur." },
      { q: "La natation synchronisée ou un ballet aquatique ? \n Nage en parfaite harmonie", opts: ["La natation synchronisée", "Un ballet aquatique", "Les deux"], a: 2, ex: "Les deux nagent ensemble : la natation synchronisée est un ballet aquatique chronométré, juges à l'appui." },
      { q: "Le ski de fond ou un(e) facteur scandinave ? \n Né pour traverser la neige", opts: ["Le ski de fond", "Un facteur scandinave", "Les deux"], a: 0, ex: "Le ski de fond est né en Scandinavie pour traverser la neige : chasse, courses et tournées du facteur, le Grand Nord en tête." },
      { q: "Le handball ou un sport de raquette déguisé ? \n Se joue aux mains, pas à la raquette", opts: ["Le handball", "Un sport de raquette", "Les deux"], a: 0, ex: "Le handball se joue aux mains, sans raquette : le sport de raquette le plus mal déguisé de toute la famille." },
      { q: "L'escalade ou un travail de scales ? \n A rejoint les JO de Tokyo", opts: ["L'escalade", "Un travail de scales", "Les deux"], a: 0, ex: "L'escalade a rejoint les JO de Tokyo en 2020 : les grimpeurs s'affrontent en vitesse, bloc et difficulté, sur le mur le plus rapide du monde." },
      { q: "Le hockey sur glace ou une bagarre réglée ? \n Trois périodes, zéro pitié", opts: ["Le hockey sur glace", "Une bagarre réglée", "Les deux"], a: 0, ex: "Le hockey sur glace enchaîne trois périodes à haute vitesse : les contacts sont réglés par le règlement, à peine." },
      { q: "Les JO antiques ou une fête de l'Antiquité ? \n Se tenaient tous les quatre ans à Olympie", opts: ["Les JO antiques", "Une fête de l'Antiquité", "Les deux"], a: 2, ex: "Les deux se fêtent tous les quatre ans à Olympie : les jeux antiques, trêve sacrée comprise, ont duré plus de 1 000 ans." },
      { q: "Le Groenland ou Madagascar ? \n Est la plus grande île du monde (hors continents)", opts: ["Le Groenland", "Madagascar", "Les deux"], a: 0, ex: "Le Groenland est la plus grande île du monde avec 2,2 millions de km² ; Madagascar est quatrième, derrière la Nouvelle-Guinée et Bornéo." }
   ];
   /* Fournée manuscrite n°10 (duels Sel ou poivre). */
   const SEL_PEPPER9 = [
      { q: "Beethoven ou un chef d'orchestre sourd ? \n Écrivait ses partitions sans les entendre", opts: ["Beethoven", "Un chef d'orchestre", "Les deux"], a: 0, ex: "Devenu sourd, Beethoven écrivait ses partitions sans les entendre : la Neuvième a été composée dans le silence complet. Le chef d'orchestre, lui, a besoin de ses oreilles." },
      { q: "Les Beatles ou une fabrique de tubes ? \n Ont vendu plus de 600 millions d'albums", opts: ["Les Beatles", "Une fabrique de tubes", "Les deux"], a: 0, ex: "Les Beatles ont vendu plus de 600 millions d'albums : la fabrique de tubes la plus productive de l'histoire de la musique." },
      { q: "Michael Jackson ou un pas de danse antigravité ? \n A inventé le moonwalk", opts: ["Michael Jackson", "Un pas de danse", "Les deux"], a: 0, ex: "Michael Jackson a popularisé le moonwalk au Motown 25 en 1983 : le pas antigravité, déjà dansé dans la rue, est devenu sa signature." },
      { q: "Ed Sheeran ou un milliard d'écoutes ? \n A franchi le premier ce cap sur Spotify", opts: ["Ed Sheeran", "Un milliard d'écoutes", "Les deux"], a: 0, ex: "Ed Sheeran a été le premier à franchir le milliard d'écoutes sur Spotify, avec Thinking Out Loud en 2015." },
      { q: "L'orgue ou une cathédrale sonore ? \n Souffle par des milliers de tuyaux", opts: ["L'orgue", "Une cathédrale sonore", "Les deux"], a: 2, ex: "Les deux soufflent : l'orgue chante par des milliers de tuyaux et la cathédrale entière devient sa caisse de résonance — l'instrument le plus grand du monde." },
      { q: "Le Bolero de Ravel ou un ressort qui monte ? \n Répète la même phrase en crescendo", opts: ["Le Bolero", "Un ressort", "Les deux"], a: 0, ex: "Le Bolero de Ravel répète une seule phrase en crescendo pendant quinze minutes : le ressort monte jusqu'au final, cymbales comprises." },
      { q: "Le jazz ou un bateau de La Nouvelle-Orléans ? \n Né dans le Mississippi des années 1900", opts: ["Le jazz", "Un bateau", "Les deux"], a: 0, ex: "Le jazz est né à La Nouvelle-Orléans au tournant du XXe siècle : le Mississippi des bateaux à vapeur et des fanfares, berceau du genre." },
      { q: "Tomorrowland ou une ville de festival ? \n Accueille 200 000 clubbers en Belgique", opts: ["Tomorrowland", "Une ville de festival", "Les deux"], a: 2, ex: "Les deux accueillent la foule : Tomorrowland reçoit 200 000 clubbers en Belgique chaque été — une ville de festival complète, avec ses hôtels." },
      { q: "Les frères Lumière ou un train de cinéma ? \n Ont fait sursauter le public de 1895", opts: ["Les frères Lumière", "Un train de cinéma", "Les deux"], a: 2, ex: "Les deux ont fait sursauter : le train des frères Lumière, entrant en gare de La Ciotat en 1895, a marqué la naissance du cinéma." },
      { q: "Georges Méliès ou un magicien de la pellicule ? \n Envoyait une fusée dans l'œil de la Lune", opts: ["Georges Méliès", "Un magicien", "Les deux"], a: 2, ex: "Les deux envoient des fusées : Méliès, magicien de la pellicule, a planté la sienne dans l'œil de la Lune en 1902 — le premier film de science-fiction." },
      { q: "Hitchcock ou un plongeur du suspense ? \n Apparaît une seconde dans chacun de ses films", opts: ["Hitchcock", "Un plongeur", "Les deux"], a: 0, ex: "Hitchcock apparaît une seconde dans chacun de ses films : le caméo le plus couru du suspense. Le plongeur, lui, reste au bord du bassin." },
      { q: "Fenêtre sur cour ou un péripatéticien du fauteuil ? \n Espionne tout sans quitter sa chambre", opts: ["Fenêtre sur cour", "Un voyeur de fauteuil", "Les deux"], a: 0, ex: "James Stewart espionne tout depuis son fauteuil, jambe plâtrée, dans Fenêtre sur cour : le voyeur de fauteuil par excellence." },
      { q: "Toy Story ou un jeu de rôle vivant ? \n Les jouets s'animent dès qu'on ferme la porte", opts: ["Toy Story", "Un jeu de rôle vivant", "Les deux"], a: 0, ex: "Les jouets s'animent dès qu'on ferme la porte : Toy Story, premier long-métrage entièrement en images de synthèse, a ouvert la voie en 1995." },
      { q: "Mickey Mouse ou une star de trottoir ? \n Première étoile du Walk of Fame en 1978", opts: ["Mickey", "Une star de trottoir", "Les deux"], a: 0, ex: "Mickey a reçu la première étoile du Walk of Fame en 1978 : la star de trottoir la plus souriante d'Hollywood." },
      { q: "Les Simpson ou une éternelle de Springfield ? \n Sèche l'école depuis 1989", opts: ["Les Simpson", "Une éternelle", "Les deux"], a: 0, ex: "Bart sèche l'école depuis 1989 : la série de Springfield dépasse les 35 saisons, l'éternelle du petit écran." },
      { q: "Titanic ou un paquebot d'Oscars ? \n A raflé 11 statuettes", opts: ["Titanic", "Un paquebot d'Oscars", "Les deux"], a: 2, ex: "Les deux ont raflé : Titanic a empoché 11 Oscars en 1998, record à égalité avec Ben-Hur et le Seigneur des anneaux." },
      { q: "Tron ou un jeu vidéo des années 80 ? \n A tracé la route des images de synthèse", opts: ["Tron", "Un jeu vidéo", "Les deux"], a: 0, ex: "Tron a tracé la route des images de synthèse dès 1982 : Disney prenait un pari technologique, des décennies avant Avatar." },
      { q: "Auguste ou un premier de la classe ? \n Le premier empereur romain", opts: ["Auguste", "Un premier de la classe", "Les deux"], a: 0, ex: "Auguste, alias Octavien, fut le premier empereur romain : le premier de la classe, régnant plus de 40 ans." },
      { q: "Imhotep ou un architecte de l'éternité ? \n A dressé la première pyramide à degrés", opts: ["Imhotep", "Un architecte", "Les deux"], a: 2, ex: "Les deux bâtissent : Imhotep a dressé la pyramide à degrés de Djéser à Saqqarah vers 2650 av. J.-C. — le premier architecte nommé de l'histoire." },
      { q: "La pyramide de Khéops ou un chantier de 20 ans ? \n A mobilisé des milliers d'ouvriers", opts: ["La pyramide", "Un chantier", "Les deux"], a: 2, ex: "Les deux s'étirent : la pyramide de Khéops a mobilisé des milliers d'ouvriers pendant une vingtaine d'années — un chantier pharaonique au sens propre." },
      { q: "Louis XIV ou un soleil de cour ? \n Dansait ballet à Versailles", opts: ["Louis XIV", "Un soleil de cour", "Les deux"], a: 2, ex: "Les deux rayonnent : Louis XIV dansait ballet à Versailles, le Roi-Soleil — le soleil de cour, couronné de plumes." },
      { q: "La Bastille ou une prison de symbole ? \n Est tombée un 14 juillet", opts: ["La Bastille", "Une prison", "Les deux"], a: 2, ex: "Les deux tombent : la Bastille, prison de symbole, est prise le 14 juillet 1789 — il n'y avait que sept prisonniers dedans." },
      { q: "Marie-Antoinette ou une reine de fin de règne ? \n A perdu la tête en 1793", opts: ["Marie-Antoinette", "Une reine", "Les deux"], a: 0, ex: "Marie-Antoinette a littéralement perdu la tête en 1793 : guillotinée quelques mois après le roi, la reine de fin de règne." },
      { q: "Napoléon ou un empereur de briques ? \n A couronné lui-même son chapeau, presque", opts: ["Napoléon", "Un empereur", "Les deux"], a: 0, ex: "En 1804, Napoléon a pris la couronne des mains du pape pour se couronner lui-même : pas question de devoir son chapeau à quelqu'un d'autre." },
      { q: "Waterloo ou un dimanche de 1815 ? \n A clos l'aventure impériale", opts: ["Waterloo", "Un dimanche", "Les deux"], a: 0, ex: "Waterloo a clos l'aventure impériale le 18 juin 1815, un dimanche de boue : Napoléon a abdiqué quatre jours plus tard." },
      { q: "Champollion ou un traducteur de cailloux ? \n A déchiffré les hiéroglyphes", opts: ["Champollion", "Un traducteur", "Les deux"], a: 2, ex: "Les deux traduisent : Champollion a déchiffré les hiéroglyphes en 1822 grâce à la pierre de Rosette — le traducteur de cailloux le plus célèbre." },
      { q: "Magellan ou un tour du monde inachevé ? \n Son équipage a bouclé le voyage sans lui", opts: ["Magellan", "Un tour du monde", "Les deux"], a: 0, ex: "Magellan est mort aux Philippines : c'est son équipage, une poignée d'hommes, qui a bouclé le premier tour du monde sans lui." },
      { q: "Henry VIII ou un collectionneur d'épouses ? \n En a épousé six", opts: ["Henry VIII", "Un collectionneur", "Les deux"], a: 0, ex: "Henry VIII a épousé six femmes — deux divorcées, deux décapitées : le collectionneur d'épouses le plus sinistre d'Angleterre." },
      { q: "Charles Ier d'Angleterre ou un roi décapité ? \n A perdu la tête en 1649", opts: ["Charles Ier", "Un roi décapité", "Les deux"], a: 2, ex: "Les deux perdent la tête : Charles Ier a été décapité en 1649 après la guerre civile anglaise — un roi exécuté par son propre parlement." },
      { q: "Amundsen ou un facteur du pôle ? \n Arrivé premier au pôle Sud en 1911", opts: ["Amundsen", "Un facteur du pôle", "Les deux"], a: 0, ex: "Amundsen est arrivé premier au pôle Sud le 14 décembre 1911 : 35 jours avant Scott. Le facteur du pôle a livré le premier." },
      { q: "De Gaulle ou un général de la radio ? \n A dit « je vous ai compris » en 1958", opts: ["De Gaulle", "Un général de la radio", "Les deux"], a: 0, ex: "De Gaulle a dit je vous ai compris à Alger le 4 juin 1958 : le général de la radio, dans tous les postes de l'époque." },
      { q: "Le mur de Berlin ou un rideau de béton ? \n Est tombé en 1989", opts: ["Le mur de Berlin", "Un rideau de béton", "Les deux"], a: 2, ex: "Les deux tombent : le mur de Berlin, rideau de béton de 155 km, s'est effondré le 9 novembre 1989." },
      { q: "La Chine ou une papeterie millénaire ? \n A inventé le papier", opts: ["La Chine", "Une papeterie", "Les deux"], a: 0, ex: "La Chine a inventé le papier vers 105 après J.-C. : la papeterie millénaire, cinq siècles avant l'Europe." },
      { q: "Les Sumériens ou des secrétaires de l'argile ? \n Ont gravé le cunéiforme", opts: ["Les Sumériens", "Des secrétaires", "Les deux"], a: 0, ex: "Les Sumériens ont gravé le cunéiforme dans l'argile vers 3400 av. J.-C. : les secrétaires de l'argile, première écriture de l'histoire." },
      { q: "Leif Erikson ou un Viking en avance ? \n A mouillé en Amérique vers l'an 1000", opts: ["Leif Erikson", "Un Viking", "Les deux"], a: 0, ex: "Leif Erikson a mouillé en Amérique vers l'an 1000, cinq siècles avant Colomb : le Viking en avance de 500 ans." },
      { q: "Constantin ou un empereur converti ? \n A légalisé le christianisme à Milan", opts: ["Constantin", "Un empereur", "Les deux"], a: 0, ex: "Constantin a légalisé le christianisme par l'édit de Milan en 313 : l'empereur converti, baptisé sur son lit de mort." },
      { q: "Cléopâtre ou une diplomate de charme ? \n Parlait à ses alliés sans interprète", opts: ["Cléopâtre", "Une diplomate", "Les deux"], a: 0, ex: "Cléopâtre parlait à ses alliés sans interprète, plusieurs langues à son répertoire : la diplomate de charme la mieux diplômée du Nil." },
      { q: "La Renaissance ou un printemps des arts ? \n A fait renaître l'Antiquité en Italie", opts: ["La Renaissance", "Un printemps", "Les deux"], a: 2, ex: "Les deux font renaître : la Renaissance a ressuscité l'Antiquité en Italie au XVe siècle, le printemps des arts a fleuri Florence." },
      { q: "Léonard de Vinci ou un cahier de brouillons ? \n A griffonné hélices et sourires", opts: ["Léonard de Vinci", "Un cahier", "Les deux"], a: 0, ex: "Léonard a griffonné hélices volantes et sourires en écriture miroir dans ses cahiers : environ 7 000 pages de brouillons, inventions comprises." },
      { q: "Jeanne d'Arc ou une bergère en armure ? \n A mené des armées à 17 ans", opts: ["Jeanne d'Arc", "Une bergère", "Les deux"], a: 0, ex: "Jeanne a mené des armées à 17 ans, bannière en tête : la bergère en armure, brûlée à 19 ans, canonisée 500 ans plus tard." },
      { q: "Gutenberg ou un imprimeur de suffrages ? \n A démocratisé le livre avec ses caractères mobiles", opts: ["Gutenberg", "Un imprimeur", "Les deux"], a: 0, ex: "Gutenberg a inventé les caractères mobiles vers 1450 : le livre devient abordable, la connaissance circule — l'imprimerie change le monde." },
      { q: "Vercingétorix ou un Gaulois de terminale ? \n A jeté ses armes aux pieds de César", opts: ["Vercingétorix", "Un Gaulois", "Les deux"], a: 0, ex: "Vercingétorix a jeté ses armes aux pieds de César après Alésia en 52 av. J.-C. : le Gaulois de terminale, héros de tous les manuels." },
      { q: "Louis XVI ou un roi horloger ? \n Préférait les serrures aux affaires du royaume", opts: ["Louis XVI", "Un roi horloger", "Les deux"], a: 2, ex: "Louis XVI passait ses soirées aux serrures plutôt qu'aux affaires du royaume : le roi horloger, artisan passionné, moins doué pour l'histoire." },
      { q: "Queen ou ABBA ? \n A enregistré Bohemian Rhapsody", opts: ["Queen", "ABBA", "Les deux"], a: 0, ex: "Queen a enregistré Bohemian Rhapsody en 1975 : six minutes d'opéra rock, un opéra sans équivalent chez ABBA." }
   ];
   /* Fournée manuscrite n°11 (duels Sel ou poivre). */
   const SEL_PEPPER10 = [
      { q: "La foudre ou un photographe du ciel ? \n Frappe la Terre 100 fois par seconde", opts: ["La foudre", "Un photographe", "Les deux"], a: 0, ex: "La foudre frappe la Terre environ 100 fois par seconde : le photographe du ciel mitraille en permanence, 24 heures sur 24." },
      { q: "Un éclair ou une soudure géante ? \n Chauffe l'air à 30 000°C", opts: ["Un éclair", "Une soudure", "Les deux"], a: 0, ex: "L'éclair chauffe l'air à 30 000 °C, cinq fois la surface du Soleil : l'air explose et fait le tonnerre. La soudure, elle, plafonne vers 3 000." },
      { q: "Les aurores boréales ou un écran solaire ? \n Illuminent le ciel de voiles verts", opts: ["Les aurores", "Un écran", "Les deux"], a: 0, ex: "Les aurores naissent des particules solaires piégées par le champ magnétique : l'écran naturel du ciel, voiles vertes à l'appui." },
      { q: "Le cumulonimbus ou une tour de douze étages ? \n Porte les orages sur son dos", opts: ["Le cumulonimbus", "Une tour", "Les deux"], a: 0, ex: "Le cumulonimbus s'élève jusqu'à 12 km, bien plus haut qu'une tour de douze étages : c'est lui qui porte les orages sur son dos." },
      { q: "Le mistral ou un couloir d'autoroute ? \n File dans la vallée du Rhône", opts: ["Le mistral", "Un couloir", "Les deux"], a: 0, ex: "Le mistral file dans le couloir du Rhône jusqu'à 100 km/h : l'autoroute du vent, de la vallée jusqu'à la mer." },
      { q: "Le foehn ou un sèche-cheveux alpin ? \n Fait fondre la neige en quelques heures", opts: ["Le foehn", "Un sèche-cheveux", "Les deux"], a: 2, ex: "Les deux soufflent chaud : le foehn, vent alpin descendant, fait fondre la neige en quelques heures, comme un sèche-cheveux géant." },
      { q: "Le sirocco ou un tourbillon de sable ? \n Apporte le Sahara jusqu'en Europe", opts: ["Le sirocco", "Un tourbillon", "Les deux"], a: 0, ex: "Le sirocco apporte poussière et chaleur du Sahara jusqu'en Europe : le tourbillon de sable qui colore même la pluie." },
      { q: "L'ozone ou un parasol planétaire ? \n Filtre les rayons du Soleil", opts: ["L'ozone", "Un parasol", "Les deux"], a: 0, ex: "La couche d'ozone filtre les UV du Soleil à 25 km d'altitude : le parasol planétaire que les accords protègent depuis 1987." },
      { q: "La pierre ponce ou un liège de volcan ? \n Flotte sur l'eau", opts: ["La pierre ponce", "Un liège", "Les deux"], a: 2, ex: "Les deux flottent : la pierre ponce, mousse de lave figée pleine de bulles, trône sur l'eau comme un liège de volcan." },
      { q: "Old Faithful ou un métronome de geyser ? \n Jaillit toutes les 90 minutes", opts: ["Old Faithful", "Un métronome", "Les deux"], a: 2, ex: "Les deux cadrent : Old Faithful jaillit toutes les 60 à 90 minutes, le métronome de geyser du parc de Yellowstone." },
      { q: "Un tsunami ou un train de fond ? \n Traverse un océan en quelques heures", opts: ["Un tsunami", "Un train", "Les deux"], a: 0, ex: "Un tsunami traverse un océan entier à 800 km/h, train de fond invisible : la côte seule le révèle, quand l'eau se dresse." },
      { q: "Les vagues scélérates ou des murs de 25 mètres ? \n Surprennent les navires par mer calme", opts: ["Les vagues scélérates", "Des murs", "Les deux"], a: 0, ex: "Les vagues scélérates surgissent par mer calme à plus de 25 m : des murs longtemps niés par les scientifiques, jusqu'aux mesures satellitaires." },
      { q: "Un derecho ou un train de front ? \n Traverse un continent en une nuit", opts: ["Un derecho", "Un train de front", "Les deux"], a: 0, ex: "Un derecho traverse un continent en une nuit, muraille d'orages alignés : le train de front des grandes plaines américaines." },
      { q: "Un diable de poussière ou un fantôme de champ ? \n Danse dans les terres en été", opts: ["Un diable de poussière", "Un fantôme", "Les deux"], a: 0, ex: "Le diable de poussière danse dans les champs en été, colonne d'air chaud en pirouette : le fantôme de poussière qui ne hante personne." },
      { q: "La mer d'Aral ou un lac en partance ? \n A perdu 80% de sa surface", opts: ["La mer d'Aral", "Un lac", "Les deux"], a: 0, ex: "La mer d'Aral a perdu 80 % de sa surface depuis 1960 : les détournements de rivières pour l'irrigation l'ont laissée en partance." },
      { q: "El Niño ou un thermomètre capricieux ? \n Réchauffe le Pacifique tous les deux à sept ans", opts: ["El Niño", "Un thermomètre", "Les deux"], a: 0, ex: "El Niño réchauffe le Pacifique tous les deux à sept ans : le thermomètre capricieux qui dérègle la météo du monde entier." },
      { q: "Le smog ou une soupe de fumée ? \n Encombrait le Londres des années 50", opts: ["Le smog", "Une soupe", "Les deux"], a: 0, ex: "Le smog de Londres a tué 12 000 personnes en cinq jours en 1952 : la soupe de fumée et de brume, chassée depuis par les lois sur l'air." },
      { q: "L'Antarctique ou un congélateur planétaire ? \n A mesuré -89,2°C", opts: ["L'Antarctique", "Un congélateur", "Les deux"], a: 0, ex: "L'Antarctique a mesuré -89,2 °C en 1983 : le record mondial au sol, un congélateur planétaire gratuit et sans branchement." },
      { q: "Le gel blanc ou un pyromane inversé ? \n Brûle les cultures au petit matin", opts: ["Le gel blanc", "Un pyromane inversé", "Les deux"], a: 0, ex: "Le gel blanc brûle les cultures au petit matin : l'eau des cellules gèle et les éclate — le pyromane inversé des vergers." },
      { q: "Un grêlon de 10 cm ou une balle de golf ? \n A déjà bombé le sud de la France", opts: ["Un grêlon", "Une balle de golf", "Les deux"], a: 0, ex: "Des grêlons de 10 cm ont déjà bombardé le sud de la France : la taille d'une balle de golf, jusqu'à 500 grammes par bille." },
      { q: "La brise thermique ou une marée d'air ? \n Se lève l'après-midi sur les côtes", opts: ["La brise", "Une marée d'air", "Les deux"], a: 2, ex: "Les deux montent : la brise thermique se lève l'après-midi sur les côtes, quand la terre réchauffe l'air — une marée d'air quotidienne." },
      { q: "Le crépuscule ou un interrupteur du soir ? \n Bascule le jour dans la nuit", opts: ["Le crépuscule", "Un interrupteur", "Les deux"], a: 2, ex: "Les deux basculent : le crépuscule fait passer le jour à la nuit en trois nuances, l'interrupteur, lui, claque d'un seul coup." },
      { q: "L'espéranto ou un rêve de paix ? \n A voulu unir la planète par une langue", opts: ["L'espéranto", "Un rêve de paix", "Les deux"], a: 0, ex: "L'espéranto a voulu unir la planète par une seule langue : créé par Zamenhof en 1887, le rêve de paix parle encore à des millions de personnes." },
      { q: "Le rotokas ou un alphabet de poche ? \n Se contente de 12 lettres", opts: ["Le rotokas", "Un alphabet de poche", "Les deux"], a: 2, ex: "Les deux vont à l'essentiel : le rotokas, langue de Papouasie, se contente de 12 lettres, l'alphabet le plus court du monde." },
      { q: "Le mandarin ou une forêt de signes ? \n Écrit avec des milliers de caractères", opts: ["Le mandarin", "Une forêt", "Les deux"], a: 0, ex: "Le mandarin écrit avec des milliers de caractères : environ 3 000 pour lire un journal, la forêt de signes la plus dense du monde." },
      { q: "Les 7 000 langues ou un marché aux mots ? \n La moitié pourrait disparaître d'ici 2100", opts: ["Les 7 000 langues", "Un marché aux mots", "Les deux"], a: 0, ex: "Sur les 7 000 langues du monde, la moitié pourrait disparaître d'ici 2100 : le marché aux mots ferme ses stands un à un." },
      { q: "La Schadenfreude ou un rire jaune ? \n Se réjouit du malheur d'autrui", opts: ["La Schadenfreude", "Un rire jaune", "Les deux"], a: 0, ex: "La Schadenfreude, mot allemand sans traduction exacte, se réjouit du malheur d'autrui : le rire jaune, mais en version précise." },
      { q: "Le shinrin-yoku ou une sieste d'arbres ? \n Se pratique au milieu de la forêt", opts: ["Le shinrin-yoku", "Une sieste d'arbres", "Les deux"], a: 0, ex: "Le shinrin-yoku, bain de forêt japonais, se pratique au milieu des arbres : la sieste d'arbres certifiée bonne pour la santé." },
      { q: "L'esprit de l'escalier ou un repartie ? \n Trouve la réponse quand tout est fini", opts: ["L'esprit de l'escalier", "Une repartie", "Les deux"], a: 0, ex: "L'esprit de l'escalier trouve la bonne réplique quand tout est fini, dans l'escalier de sortie : la repartie en retard d'un étage." },
      { q: "Tirer le diable par la queue ou un compte en banque vide ? \n Décrit la fin de mois difficile", opts: ["Le diable", "Un compte vide", "Les deux"], a: 0, ex: "Tirer le diable par la queue, c'est joindre les deux bouts en fin de mois : le compte en banque vide en pleine forme littéraire." },
      { q: "Poser un lapin ou un rendez-vous fantôme ? \n Fait attendre en vain", opts: ["Poser un lapin", "Un rendez-vous fantôme", "Les deux"], a: 2, ex: "Les deux font attendre : poser un lapin, c'est créer un rendez-vous fantôme — la salle d'attente reste déserte." },
      { q: "Le mot restaurant ou un bouillon fortifiant ? \n A donné son nom aux cuisines du monde", opts: ["Le mot restaurant", "Un bouillon", "Les deux"], a: 0, ex: "Le mot restaurant vient du bouillon restaurant du XVIIIe siècle, censé restaurer les forces : le mot a depuis envahi les cuisines du monde." },
      { q: "Anticonstitutionnellement ou un marathon de lettres ? \n Déroule 25 signes d'un trait", opts: ["Anticonstitutionnellement", "Un marathon", "Les deux"], a: 0, ex: "Anticonstitutionnellement déroule 25 signes : le marathon de lettres le plus long de la langue française, à dérouler d'un trait." },
      { q: "L'arachnophobie ou un plafond en désordre ? \n Fait sauter sur la chaise", opts: ["L'arachnophobie", "Un plafond", "Les deux"], a: 0, ex: "L'arachnophobie fait sauter sur la chaise au moindre fil de plafond : la peur la plus répandue du règne des huit pattes." },
      { q: "La météo ou une science de nuages ? \n Vient du grec des choses en l'air", opts: ["La météo", "Une science de nuages", "Les deux"], a: 0, ex: "Le mot météo vient du grec meteora, les choses en l'air : la science des nuages, précisément suspendus." },
      { q: "Le dictionnaire ou un garde-manger de mots ? \n Nourrit les écrivains du monde entier", opts: ["Le dictionnaire", "Un garde-manger", "Les deux"], a: 2, ex: "Les deux nourrissent : le dictionnaire nourrit les écrivains du monde entier, un garde-manger de mots jamais vide." },
      { q: "La bise ou une poignée de main ? \n Salue et refroidit en même temps", opts: ["La bise", "Une poignée de main", "Les deux"], a: 0, ex: "La bise salue par les joues et refroidit par le vent : le seul mot qui embrasse et glace en même temps." },
      { q: "Le crachin ou une pluie timide ? \n Tombe sans prévenir, sans mouiller", opts: ["Le crachin", "Une pluie timide", "Les deux"], a: 0, ex: "Le crachin tombe sans prévenir et sans vraiment mouiller : la pluie timide de Bretagne et du Nord, tenace mais discrète." },
      { q: "L'arc-en-ciel ou un pont de pastels ? \n N'existe que face au Soleil", opts: ["L'arc-en-ciel", "Un pont", "Les deux"], a: 0, ex: "L'arc-en-ciel n'existe que dos au Soleil : il se montre quand les gouttes s'interposent entre vous et lui, pont de pastels instantané." },
      { q: "Le verglas ou un piège de trottoir ? \n Fait danser sans le vouloir", opts: ["Le verglas", "Un piège", "Les deux"], a: 0, ex: "Le verglas piège le trottoir sous une pellicule invisible : on danse sans le vouloir, pirouettes et fractures comprises." },
      { q: "La marée noire ou une tache de nappe géante ? \n Salit les plages à cause du pétrole", opts: ["La marée noire", "Une tache", "Les deux"], a: 0, ex: "La marée noire salit les plages quand le pétrole s'échappe : la tache de nappe géante que l'océan n'a jamais commandée." },
      { q: "La sécheresse ou un invité indésirable ? \n S'installe parfois des années", opts: ["La sécheresse", "Un invité", "Les deux"], a: 0, ex: "La sécheresse s'installe parfois des années, sans prévenir ni partir : l'invité indésirable qui vide les réservoirs un à un." },
      { q: "Le courant-jet ou une rivière de vent ? \n File à 300 km/h au-dessus de nos têtes", opts: ["Le courant-jet", "Une rivière", "Les deux"], a: 0, ex: "Le courant-jet file à 300 km/h à 10 km d'altitude : la rivière de vent qui pousse les avions, d'où les vols New York-Paris plus courts." },
      { q: "Le tonnerre ou l’éclair ? \n Est le bruit produit par un orage", opts: ["Le tonnerre", "L’éclair", "Les deux"], a: 0, ex: "Le tonnerre est le bruit de l'air que l'éclair chauffe : la lumière d'abord, le son ensuite, environ trois secondes par kilomètre." }
   ];
   /* Fournée manuscrite n°12 (duels Sel ou poivre). */
   const SEL_PEPPER11 = [
      { q: "La tour Eiffel ou un thermomètre géant ? \n Grandit de 15 cm quand il fait chaud", opts: ["La tour Eiffel", "Un thermomètre", "Les deux"], a: 2, ex: "Les deux grandissent : la tour Eiffel gagne jusqu'à 15 cm au soleil, le thermomètre, lui, monte — la dilatation ne ment jamais." },
      { q: "Gustave Eiffel ou un roi de fer ? \n A dressé sa dame pour une exposition", opts: ["Gustave Eiffel", "Un roi de fer", "Les deux"], a: 0, ex: "Gustave Eiffel a dressé sa dame de fer pour l'Exposition universelle de 1889 : le roi de fer de Paris, au génie de la charpente." },
      { q: "Notre-Dame ou un phénix de pierre ? \n Est revenue de ses cendres en 2024", opts: ["Notre-Dame", "Un phénix", "Les deux"], a: 2, ex: "Les deux renaissent : ravagée par l'incendie de 2019, Notre-Dame a rouvert en 2024, restaurée de pierre et de chêne — un vrai phénix." },
      { q: "Le Louvre ou une ville à lui seul ? \n Abrite 35 000 œuvres exposées", opts: ["Le Louvre", "Une ville", "Les deux"], a: 0, ex: "Le Louvre expose 35 000 œuvres sur 60 000 m² : impossible de tout voir en une journée — la ville d'art à lui seul." },
      { q: "Mona Lisa ou une star insaisissable ? \n Se cache derrière son vitre pare-balles", opts: ["Mona Lisa", "Une star", "Les deux"], a: 0, ex: "La Mona Lisa se cache derrière une vitre pare-balles au Louvre : la star insaisissable, volée une fois en 1911 et jamais oubliée depuis." },
      { q: "Montmartre ou un village dans Paris ? \n Garde ses vignes et son moulin", opts: ["Montmartre", "Un village", "Les deux"], a: 2, ex: "Les deux : Montmartre garde ses vignes du Clos et son moulin, un village dans Paris." },
      { q: "Les Champs-Élysées ou une avenue de parade ? \n Défile chaque 14 Juillet", opts: ["Les Champs-Élysées", "Une avenue de parade", "Les deux"], a: 2, ex: "Les deux défilent : les Champs-Élysées accueillent le défilé du 14 Juillet, avenue de parade par excellence." },
      { q: "Le pont Neuf ou un paradoxe fluvial ? \n Est le plus ancien malgré son nom", opts: ["Le pont Neuf", "Un paradoxe", "Les deux"], a: 0, ex: "Le pont Neuf est le plus ancien pont de Paris, commencé en 1578 : le paradoxe fluvial du nom, neuf depuis quatre siècles." },
      { q: "Versailles ou un miroir du roi ? \n Reflète le pouvoir à perte de vue", opts: ["Versailles", "Un miroir", "Les deux"], a: 0, ex: "Les deux reflètent : la galerie des Glaces de Versailles renvoie le pouvoir à perte de vue, 357 miroirs compris." },
      { q: "Chambord ou un château à double hélice ? \n Cache un escalier de Léonard de Vinci", opts: ["Chambord", "Un château à hélice", "Les deux"], a: 2, ex: "Les deux montent : l'escalier à double hélice de Chambord, attribué à Léonard de Vinci, fait croiser sans se croiser." },
      { q: "Le mont Saint-Michel ou un navire de pierre ? \n Se laisse encercler par la marée", opts: ["Le mont Saint-Michel", "Un navire", "Les deux"], a: 2, ex: "Les deux se laissent encercler : le mont Saint-Michel devient île à chaque grande marée, un navire de pierre amarré à l'estuaire." },
      { q: "La gare du Nord ou une ruche de rails ? \n La plus fréquentée d'Europe", opts: ["La gare du Nord", "Une ruche", "Les deux"], a: 0, ex: "La gare du Nord est la plus fréquentée d'Europe : plus de 200 millions de voyageurs par an, la ruche de rails parisienne." },
      { q: "Le métro parisien ou une fourmilière souterraine ? \n Transporte des millions de voyageurs par jour", opts: ["Le métro", "Une fourmilière", "Les deux"], a: 0, ex: "Le métro parisien transporte plus de 4 millions de voyageurs par jour : la fourmilière souterraine aux 300 stations." },
      { q: "Le TGV ou une flèche de rails ? \n A percé le record à 574,8 km/h", opts: ["Le TGV", "Une flèche", "Les deux"], a: 0, ex: "Le TGV a percé le record à 574,8 km/h en 2007 : la flèche de rails la plus rapide du monde." },
      { q: "Le Shinkansen ou un chronomètre sur rails ? \n Part à la seconde près", opts: ["Le Shinkansen", "Un chronomètre", "Les deux"], a: 2, ex: "Les deux sont ponctuels : le Shinkansen part à la seconde près, retard moyen de quelques secondes — le chronomètre sur rails." },
      { q: "Le maglev ou un fantôme de train ? \n Flotte au-dessus des rails", opts: ["Le maglev", "Un fantôme", "Les deux"], a: 0, ex: "Le maglev flotte au-dessus des rails par lévitation magnétique : le fantôme de train, jusqu'à 600 km/h en Chine." },
      { q: "L'Eurostar ou un tunnelier pressé ? \n Relie Paris à Londres en 2 h 20", opts: ["L'Eurostar", "Un tunnelier", "Les deux"], a: 0, ex: "L'Eurostar relie Paris à Londres en 2 h 20 : le tunnelier pressé qui croise la Manche sous la mer." },
      { q: "Le tunnel sous la Manche ou un métro sous la mer ? \n S'étire sur 50 kilomètres", opts: ["Le tunnel", "Un métro sous la mer", "Les deux"], a: 2, ex: "Les deux s'étirent : le tunnel sous la Manche fait 50 km, dont 37 sous la mer — le plus long tunnel sous-marin du monde." },
      { q: "Le Concorde ou une étoile filante ? \n Fendait l'Atlantique en 3 h 30", opts: ["Le Concorde", "Une étoile filante", "Les deux"], a: 0, ex: "Le Concorde fendait l'Atlantique en 3 h 30 à Mach 2 : l'étoile filante supersonique, en service de 1976 à 2003." },
      { q: "L'A380 ou un immeuble volant ? \n Embarque plus de 850 passagers", opts: ["L'A380", "Un immeuble volant", "Les deux"], a: 0, ex: "L'A380 embarque jusqu'à 850 passagers sur deux ponts : l'immeuble volant, le plus gros avion de passagers du monde." },
      { q: "Les frères Wright ou des garagistes du ciel ? \n Ont fait décoller l'aviation", opts: ["Les frères Wright", "Des garagistes du ciel", "Les deux"], a: 2, ex: "Les deux ont décollé du garage : les frères Wright, fabricants de vélos, ont fait voler l'aviation en 1903." },
      { q: "Blériot ou un dompteur de Manche ? \n A traversé la mer en avion en 1909", opts: ["Blériot", "Un dompteur", "Les deux"], a: 2, ex: "Les deux ont dompté la Manche : Blériot l'a traversée en avion en 1909, 37 minutes de vol — le dompteur de la Manche." },
      { q: "Amelia Earhart ou une étoile envolée ? \n A disparu en pleine tentative de tour du monde", opts: ["Amelia Earhart", "Une étoile envolée", "Les deux"], a: 0, ex: "Amelia Earhart a disparu en 1937 en pleine tentative de tour du monde : l'étoile envolée, jamais retrouvée." },
      { q: "L'aéroport d'Atlanta ou une ville d'avions ? \n Le plus fréquenté du monde", opts: ["Atlanta", "Une ville d'avions", "Les deux"], a: 2, ex: "Les deux accueillent des foules : l'aéroport d'Atlanta est le plus fréquenté du monde, plus de 100 millions de passagers par an." },
      { q: "Le canal du Midi ou un raccourci de Pierre-Paul Riquet ? \n Relie deux mers en France", opts: ["Le canal du Midi", "Un raccourci", "Les deux"], a: 2, ex: "Les deux relient : le canal du Midi, rêvé par Pierre-Paul Riquet, relie l'Atlantique à la Méditerranée — le raccourci classé UNESCO." },
      { q: "Le Harmony of the Seas ou une ville flottante ? \n Embarque un parc entier sur son pont", opts: ["Le Harmony", "Une ville flottante", "Les deux"], a: 2, ex: "Les deux flottent : le Harmony of the Seas embarque 6 000 passagers et un parc aquatique — la ville flottante." },
      { q: "Le canal de Panama ou une épargne de voyage ? \n Épargne un tour de continent aux cargos", opts: ["Le canal de Panama", "Une épargne de voyage", "Les deux"], a: 2, ex: "Les deux épargnent : le canal de Panama évite le tour du continent, des semaines de mer — l'épargne de voyage à péage." },
      { q: "Le Métro de Moscou ou un palais sous terre ? \n Décore ses stations de chandeliers", opts: ["Le Métro de Moscou", "Un palais", "Les deux"], a: 2, ex: "Les deux brillent : les stations du métro de Moscou, chandeliers et mosaïques, sont de vrais palais sous terre." },
      { q: "Le canal de Suez ou un robinet de commerce ? \n Laisse passer 12% du commerce mondial", opts: ["Le canal de Suez", "Un robinet", "Les deux"], a: 0, ex: "Le canal de Suez laisse passer environ 12 % du commerce mondial : le robinet de commerce fermé en 2021 par un seul cargo." },
      { q: "Le vélo ou un cheval urbain ? \n Est redevenu roi des villes", opts: ["Le vélo", "Un cheval urbain", "Les deux"], a: 0, ex: "Le vélo est redevenu roi des villes : pistes cyclables et zones apaisées — le cheval urbain sans écurie." },
      { q: "Le tramway de Strasbourg ou un tapis roulant urbain ? \n Glisse en silence dans la ville", opts: ["Le tramway", "Un tapis roulant", "Les deux"], a: 2, ex: "Les deux glissent : le tramway de Strasbourg roule en silence sur rails, tapis roulant de la ville." },
      { q: "L'autopartage ou une voiture à milles mains ? \n Change de conducteur chaque heure", opts: ["L'autopartage", "Une voiture à mille mains", "Les deux"], a: 2, ex: "Les deux changent de mains : l'autopartage passe de conducteur en conducteur, la voiture à mille mains partagée." },
      { q: "Le vélo pliant ou un origami sur deux roues ? \n Se glisse sous un bureau", opts: ["Le vélo pliant", "Un origami", "Les deux"], a: 0, ex: "Le vélo pliant se plie en origami sur deux roues : il se glisse sous un bureau, dans un train ou un placard." },
      { q: "La trottinette électrique ou une girafe urbaine ? \n Dresse les gens plus haut que les trottoirs", opts: ["La trottinette", "Une girafe urbaine", "Les deux"], a: 0, ex: "La trottinette électrique dresse les gens plus haut que les trottoirs : la girafe urbaine, toujours en équilibre." },
      { q: "Le Concorde ou un avion de milliardaires ? \n Exigeait des billets au prix d'un appartement... de studio", opts: ["Le Concorde", "Un avion de milliardaires", "Les deux"], a: 2, ex: "Les deux coûtaient cher : le Concorde exigeait des billets au prix d'un studio — l'avion de milliardaires, 100 places à la fois." },
      { q: "L'hélicoptère ou une libellule de métal ? \n Se pose sur un toit de paume", opts: ["L'hélicoptère", "Une libellule", "Les deux"], a: 0, ex: "L'hélicoptère se pose sur un toit de la taille de sa paume : la libellule de métal, inspirée de l'insecte qui plane sur place." },
      { q: "Le dirigeable ou un baleine de ciel ? \n S'était presque évanoui de la circulation", opts: ["Le dirigeable", "Une baleine de ciel", "Les deux"], a: 2, ex: "Les deux dérivent : le dirigeable, baleine de ciel, s'est presque évanoui de la circulation après le Hindenburg en 1937 — il revient doucement." },
      { q: "Le Concorde ou une aile en delta ? \n Portait la vitesse comme un bijou", opts: ["Le Concorde", "Une aile en delta", "Les deux"], a: 2, ex: "Les deux portent la vitesse : le Concorde arborait une aile en delta, dessinée comme un bijou supersonique." },
      { q: "La montgolfière moderne ou un ballon de publicité ? \n survole les vignes en silence", opts: ["La montgolfière", "Un ballon publicitaire", "Les deux"], a: 0, ex: "Les deux balisent le ciel : la montgolfière moderne survole les vignes en silence, ballon publicitaire par excellence." },
      { q: "Le Concorde ou une flèche en argent ? \n Blessait l'oreille des riverains en passant", opts: ["Le Concorde", "Une flèche en argent", "Les deux"], a: 0, ex: "Les deux blessent l'oreille : le Concorde, flèche en argent, faisait passer son bang supersonique aux riverains — interdit au-dessus des terres." },
      { q: "Le funiculaire ou un escalier paresseux ? \n Monte à la place des jambes", opts: ["Le funiculaire", "Un escalier paresseux", "Les deux"], a: 2, ex: "Les deux montent à la place des jambes : le funiculaire, escalier paresseux des collines, tire son âme de son câble." },
      { q: "Le train à crémaillère ou une chenille de rails ? \n Grimpe où les autres renoncent", opts: ["Le train à crémaillère", "Une chenille de rails", "Les deux"], a: 2, ex: "Les deux grimpent : le train à crémaillère s'accroche à sa denture, la chenille de rails qui grimpe où les autres renoncent." },
      { q: "L'ascenseur de la tour Eiffel ou un sommelier de visite ? \n Monte sans qu'on s'en aperçoive", opts: ["L'ascenseur", "Un sommelier de visite", "Les deux"], a: 0, ex: "Les deux montent sans qu'on s'en aperçoive : l'ascenseur de la tour Eiffel grimpe en biais le long des piliers — le sommelier de visite." },
      { q: "La statue de la Liberté ou Big Ben ? \n Se trouve à New York", opts: ["La statue de la Liberté", "Big Ben", "Les deux"], a: 0, ex: "La statue de la Liberté est à New York, sur Liberty Island ; Big Ben tient à Londres : deux horloges de pierre, deux pays." }
   ];
   /* Fournée manuscrite n°13 (duels Sel ou poivre). */
   const SEL_PEPPER12 = [
      { q: "Le smartphone ou un porc-épic ? \n S'accroche à tout ce qu'on touche", opts: ["Le smartphone", "Un porc-épic", "Les deux"], a: 0, ex: "Le smartphone s'accroche à tout ce qu'on touche : notifications, doigts et attention — le porc-épic des poches." },
      { q: "Le Wi-Fi ou un tapis volant ? \n Porte le monde jusqu'au canapé", opts: ["Le Wi-Fi", "Un tapis volant", "Les deux"], a: 2, ex: "Les deux portent le monde jusqu'au canapé : le Wi-Fi diffuse toute la planète, le tapis volant, lui, ne s'envole que dans les contes." },
      { q: "Tim Berners-Lee ou un tisserand du Web ? \n A créé la première page en 1991", opts: ["Tim Berners-Lee", "Un tisserand", "Les deux"], a: 0, ex: "Tim Berners-Lee a créé la première page web en 1991 au CERN : le tisserand du Web, dont la toile n'a jamais fini de pousser." },
      { q: "Le Walkman ou une salle de concert de poche ? \n A libéré la musique en marchant", opts: ["Le Walkman", "Une salle de concert", "Les deux"], a: 0, ex: "Le Walkman a libéré la musique en marchant dès 1979 : la salle de concert de poche, casque compris." },
      { q: "Le four à micro-ondes ou un radar affamé ? \n A fait fondre un chocolat par accident", opts: ["Le micro-ondes", "Un radar affamé", "Les deux"], a: 0, ex: "Le micro-ondes a fait fondre un chocolat par accident : Percy Spencer, devant un radar en 1945, a trouvé sa poche fondue — le radar affamé a tout déclenché." },
      { q: "Le stylo-bille ou un sosie d'encrier ? \n Écrit sans jamais renverser", opts: ["Le stylo-bille", "Un sosie d'encrier", "Les deux"], a: 0, ex: "Le stylo-bille écrit sans jamais renverser : sa bille roule l'encre, plus d'encrier à renverser — le sosie qui a gagné." },
      { q: "Le scotch ou un aide-tout ? \n Répare les déchirures du quotidien", opts: ["Le scotch", "Un aide-tout", "Les deux"], a: 2, ex: "Les deux réparent : le scotch de Richard Drew répare les déchirures du quotidien, l'aide-tout universel des tiroirs." },
      { q: "Le Post-it ou un pense-bête jaune ? \n Colle et décolle sans rancune", opts: ["Le Post-it", "Un pense-bête", "Les deux"], a: 2, ex: "Les deux collent sans rancune : le Post-it, né d'une colle ratée, colle et décolle — le pense-bête jaune le plus fidèle." },
      { q: "La capsule de café ou un coutelier d'arôme ? \n A changé le petit-déjeuner du monde", opts: ["La capsule", "Un coutelier d'arôme", "Les deux"], a: 0, ex: "La capsule de café a changé le petit-déjeuner du monde : un arôme scellé, dosé à la goutte près." },
      { q: "Le congélateur ou une banque du froid ? \n Prête des repas pour plus tard", opts: ["Le congélateur", "Une banque du froid", "Les deux"], a: 2, ex: "Les deux prêtent : le congélateur prête des repas pour plus tard, la banque du froid qui rend avec intérêt." },
      { q: "Le téléphone ou une porte de poche ? \n Sonne toujours au pire moment", opts: ["Le téléphone", "Une porte de poche", "Les deux"], a: 0, ex: "Le téléphone sonne toujours au pire moment : la porte de poche qui s'ouvre sans demander la permission." },
      { q: "La bouteille plastique ou une tortue en sursis ? \n Met 450 ans à partir", opts: ["La bouteille plastique", "Une tortue en sursis", "Les deux"], a: 0, ex: "Une bouteille plastique met environ 450 ans à se dégrader : la tortue en sursis, avalée par la mer bien avant." },
      { q: "Le parapluie ou un héritier du dimanche ? \n Reste dans le train, selon la légende des objets perdus", opts: ["Le parapluie", "Un héritier du dimanche", "Les deux"], a: 0, ex: "Le parapluie reste dans le train selon la légende des objets perdus : le champion incontesté des oublis." },
      { q: "Les dominos ou un château de patience ? \n Tombent 4 millions d'un souffle", opts: ["Les dominos", "Un château de patience", "Les deux"], a: 0, ex: "Le record de dominos fait tomber plus de 4 millions d'un souffle : le château de patience le plus éphémère." },
      { q: "Le château de sable ou une mairie de plage ? \n A dépassé 21 mètres de haut", opts: ["Le château de sable", "Une mairie de plage", "Les deux"], a: 0, ex: "Le record du château de sable dépasse 21 mètres : la mairie de plage la plus haute du monde." },
      { q: "L'omelette géante ou une poule en grève ? \n A englouti 2 tonnes d'œufs", opts: ["L'omelette géante", "Une poule en grève", "Les deux"], a: 0, ex: "La plus grande omelette a englouti 2 tonnes d'œufs : la poule en grève n'a pas eu son mot à dire." },
      { q: "La pizza géante ou un terrain de sport ? \n A couvert plus de 1 200 m²", opts: ["La pizza géante", "Un terrain de sport", "Les deux"], a: 0, ex: "La plus grande pizza a couvert plus de 1 200 m² à Rome en 2012 : un terrain de sport comestible." },
      { q: "La baguette record ou une perche de boulanger ? \n A dépassé 140 mètres", opts: ["La baguette record", "Une perche de boulanger", "Les deux"], a: 0, ex: "La baguette record a dépassé 140 mètres : la perche de boulanger la plus croustillante du monde." },
      { q: "La bulle de savon ou une chambre transparente ? \n Peut enfermer plusieurs personnes", opts: ["La bulle de savon", "Une chambre transparente", "Les deux"], a: 0, ex: "Une bulle de savon géante peut enfermer plusieurs personnes : la chambre transparente la plus éphémère du monde." },
      { q: "Le cerf-volant record ou une voile de jardin ? \n A dépassé 500 m²", opts: ["Le cerf-volant", "Une voile de jardin", "Les deux"], a: 0, ex: "Le plus grand cerf-volant a dépassé 500 m² de toile : la voile de jardin qui vole haut." },
      { q: "Les sous-vêtements empilés ou un oignon maladroit ? \n Le record dépasse 200 couches", opts: ["Les sous-vêtements", "Un oignon maladroit", "Les deux"], a: 0, ex: "Le record de sous-vêtements superposés dépasse 200 couches : l'oignon maladroit du Guinness." },
      { q: "Le télégraphe de Chappe ou un sémaphore de colline ? \n A transmis les nouvelles par bras articulés", opts: ["Le télégraphe", "Un sémaphore", "Les deux"], a: 2, ex: "Les deux transmettent : le télégraphe de Chappe reliait les collines par bras articulés, le sémaphore de colline en version officielle." },
      { q: "La première page web ou un fossile de serveur ? \n Se visite encore au CERN", opts: ["La première page", "Un fossile de serveur", "Les deux"], a: 0, ex: "La première page web se visite encore au CERN : le fossile de serveur le plus consulté de l'histoire." },
      { q: "L'iPhone ou un couteau suisse ? \n A remplacé dix objets dans la poche", opts: ["L'iPhone", "Un couteau suisse", "Les deux"], a: 0, ex: "L'iPhone a remplacé dix objets dans la poche : appareil photo, carte, radio… le couteau suisse qui a tout avalé." },
      { q: "Le lave-linge ou un domestique mécanique ? \n A libéré des heures de bassine", opts: ["Le lave-linge", "Un domestique mécanique", "Les deux"], a: 2, ex: "Les deux libèrent : le lave-linge a supprimé des heures de bassine, le domestique mécanique du dimanche." },
      { q: "Le frigo ou un mur froid ? \n Garde les camemberts au frais", opts: ["Le frigo", "Un mur froid", "Les deux"], a: 0, ex: "Le frigo garde les camemberts au frais : le mur froid le plus utile de la cuisine." },
      { q: "Le grille-pain ou un bronzage de mie ? \n Donne du teint aux tartines", opts: ["Le grille-pain", "Un bronzage de mie", "Les deux"], a: 2, ex: "Les deux donnent du teint : le grille-pain dore la mie des deux côtés, le bronzage de mie le plus égal." },
      { q: "Le réveil ou un traître matinal ? \n Sonne pendant les meilleurs rêves", opts: ["Le réveil", "Un traître matinal", "Les deux"], a: 0, ex: "Le réveil sonne pendant les meilleurs rêves : le traître matinal le plus fidèle à son poste." },
      { q: "La télécommande ou un sceptre de salon ? \n Règne sur les programmes sans bouger", opts: ["La télécommande", "Un sceptre de salon", "Les deux"], a: 2, ex: "Les deux règnent sans bouger : la télécommande, sceptre de salon, décide des programmes du canapé." },
      { q: "Le lave-vaisselle ou un syndicat de ciel ? \n A négocié la paix des éponges", opts: ["Le lave-vaisselle", "Un syndicat de ciel", "Les deux"], a: 0, ex: "Le lave-vaisselle a négocié la paix des éponges : plus de vaisselle à la main, le syndicat a gagné." },
      { q: "Le mixeur ou un tourbillon de soupe ? \n Fait tout rentrer dans la purée", opts: ["Le mixeur", "Un tourbillon de soupe", "Les deux"], a: 2, ex: "Les deux font rentrer : le mixeur transforme tout en purée, le tourbillon de soupe le plus rapide." },
      { q: "Le sèche-cheveux ou un vent domestiqué ? \n Souffle sur les têtes mouillées", opts: ["Le sèche-cheveux", "Un vent domestiqué", "Les deux"], a: 0, ex: "Les deux soufflent : le sèche-cheveux, vent domestiqué, apprivoise les têtes mouillées." },
      { q: "Le rasoir électrique ou un fauchard poli ? \n Rase sans une égratignure", opts: ["Le rasoir", "Un fauchard poli", "Les deux"], a: 0, ex: "Le rasoir électrique rase sans une égratignure : le fauchard poli de la barbichette." },
      { q: "L'aspirateur ou un chien de maison ? \n Avale poussière et chaussettes perdues", opts: ["L'aspirateur", "Un chien de maison", "Les deux"], a: 0, ex: "L'aspirateur avale poussière et chaussettes perdues : le chien de maison le plus obéissant, il rend tout au démontage." },
      { q: "Le fer à repasser ou un danseur de rideaux ? \n Aplatit les plis avec assurance", opts: ["Le fer à repasser", "Un danseur de rideaux", "Les deux"], a: 0, ex: "Les deux aplatissent : le fer à repasser lisse les plis avec assurance, danseur de rideaux en glissade." },
      { q: "La perceuse ou un dentiste de mur ? \n Fait les gros travaux sans anesthésie", opts: ["La perceuse", "Un dentiste de mur", "Les deux"], a: 0, ex: "Les deux forent : la perceuse fait les gros travaux sans anesthésie, le dentiste de mur le plus courageux." },
      { q: "Le mètre ruban ou un serpent de chantier ? \n Se déroule pour tout mesurer", opts: ["Le mètre ruban", "Un serpent de chantier", "Les deux"], a: 2, ex: "Les deux se déroulent : le mètre ruban mesure tout en se repliant, le serpent de chantier le plus précis." },
      { q: "La patafix ou une main invisible ? \n Tient les affiches sans les abîmer", opts: ["La patafix", "Une main invisible", "Les deux"], a: 2, ex: "Les deux tiennent : la patafix accroche les affiches sans les abîmer, la main invisible des tableaux d'école." },
      { q: "Le chargeur de téléphone ou un fil à nourrir ? \n Doit être branché trois fois par jour", opts: ["Le chargeur", "Un fil à nourrir", "Les deux"], a: 2, ex: "Les deux nourrissent : le chargeur doit être branché trois fois par jour, le fil à nourrir le plus gourmand." },
      { q: "Les écouteurs sans fil ou des lilliputiens fugueurs ? \n Disparaissent dans les canapés", opts: ["Les écouteurs", "Des lilliputiens fugueurs", "Les deux"], a: 0, ex: "Les écouteurs sans fil disparaissent dans les canapés : les lilliputiens fugueurs du son, toujours un de perdu." },
      { q: "Le mot de passe ou un hoquet d'identité ? \n Doit contenir un chiffre et un regret", opts: ["Le mot de passe", "Un hoquet d'identité", "Les deux"], a: 0, ex: "Le mot de passe doit contenir un chiffre, une majuscule et un regret : le hoquet d'identité du web." },
      { q: "La mise à jour logicielle ou un huissier électronique ? \n Arrive toujours au mauvais moment", opts: ["La mise à jour", "Un huissier électronique", "Les deux"], a: 2, ex: "Les deux arrivent au pire moment : la mise à jour logicielle, huissier électronique, frappe à la fermeture." },
      { q: "Le mode sombre ou un chirurgien des yeux ? \n Soulage les écrans tardifs", opts: ["Le mode sombre", "Un chirurgien des yeux", "Les deux"], a: 0, ex: "Le mode sombre soulage les écrans tardifs : le chirurgien des yeux qui opère en noir." },
      { q: "Un QR code ou un code-barres classique ? \n Peut contenir une adresse web à scanner", opts: ["Un QR code", "Un code-barres classique", "Les deux"], a: 0, ex: "Le QR code peut contenir une adresse web à scanner : le code-barres classique, lui, se contente de chiffres." }
   ];
   /* Fournée manuscrite n°14 (duels Sel ou poivre). profondeurs océaniques + arbres et plantes */
   const SEL_PEPPER13 = [
      { q: "La fosse des Mariannes ou un abîme de sac ? \n Descend à 11 kilomètres", opts: ["La fosse", "Un abîme de sac", "Les deux"], a: 0, ex: "La fosse des Mariannes descend à environ 11 km sous la surface : l'Everest y tiendrait entier avec encore 2 km d'eau au-dessus." },
      { q: "La zone aphotique ou une cave éternelle ? \n N'a jamais vu la lumière", opts: ["La zone aphotique", "Une cave éternelle", "Les deux"], a: 2, ex: "La zone aphotique commence vers 1 000 m de fond : aucune lumière du jour ne l'atteint jamais, une nuit éternelle." },
      { q: "Le baudroie ou une lanterne du Diable ? \n Pêche à la lampe frontale", opts: ["Le baudroie", "Une lanterne du Diable", "Les deux"], a: 0, ex: "Le baudroie porte un leurre lumineux plein de bactéries brillantes : il pêche ses proies comme à la lampe frontale." },
      { q: "Le calmar géant ou un hublot des abysses ? \n Guette avec des yeux d'assiette", opts: ["Le calmar", "Un hublot", "Les deux"], a: 0, ex: "Le calmar géant a les plus grands yeux du règne animal, jusqu'à 27 cm : il guette les cachalots dans une obscurité quasi totale." },
      { q: "Le plancton ou une soupe de la vie ? \n Nourrit tout l'océan", opts: ["Le plancton", "Une soupe de la vie", "Les deux"], a: 2, ex: "Le plancton, ensemble d'êtres minuscules dérivant au fil des courants, nourrit toute la chaîne alimentaire océanique." },
      { q: "Le Gulf Stream ou un radiateur marin ? \n Réchauffe l'Europe gratuitement", opts: ["Le Gulf Stream", "Un radiateur marin", "Les deux"], a: 0, ex: "Le Gulf Stream transporte une immense masse d'eau chaude vers le nord : sans lui, l'Europe de l'Ouest serait bien plus froide." },
      { q: "La Grande Barrière ou un immeuble de corail ? \n Se voit depuis l'espace", opts: ["La Grande Barrière", "Un immeuble de corail", "Les deux"], a: 2, ex: "La Grande Barrière de corail s'étend sur plus de 2 300 km : le plus grand édifice vivant de la planète, visible depuis l'espace." },
      { q: "Le kelp ou une forêt sous la mer ? \n Grimpe de 50 cm par jour", opts: ["Le kelp", "Une forêt sous la mer", "Les deux"], a: 0, ex: "Le kelp, une algue géante, peut s'allonger de 50 cm par jour : certaines forêts sous-marines rivalisent avec les nôtres." },
      { q: "La loutre de mer ou une dormeuse flottante ? \n S'amarre aux algues pour dormir", opts: ["La loutre", "Une dormeuse flottante", "Les deux"], a: 0, ex: "La loutre de mer s'enroule dans les algues en dormant pour ne pas dériver au large pendant sa sieste." },
      { q: "Les sources hydrothermales ou des cheminées de paradis ? \n Bouillonnent à 400°C sans cramer leurs locataires", opts: ["Les sources hydrothermales", "Des cheminées de paradis", "Les deux"], a: 2, ex: "Les sources hydrothermales jaillissent à près de 400°C, mais la pression des abysses empêche l'eau de bouillir." },
      { q: "La baleine bleue ou un building à nageoires ? \n Reste le plus grand animal de tous les temps", opts: ["La baleine bleue", "Un building à nageoires", "Les deux"], a: 0, ex: "La baleine bleue, jusqu'à 30 m et 150 tonnes, est le plus grand animal jamais recensé sur Terre, dinosaures compris." },
      { q: "Le General Sherman ou un gratte-ciel végétal ? \n Le plus gros arbre du monde en volume", opts: ["Le General Sherman", "Un gratte-ciel végétal", "Les deux"], a: 0, ex: "Le General Sherman, un séquoia géant de Californie, pèse environ 2 000 tonnes : le plus gros arbre du monde en volume." },
      { q: "Le séquoia côtier ou une tour de 115 mètres ? \n Racle les nuages", opts: ["Le séquoia côtier", "Une tour de 115 mètres", "Les deux"], a: 0, ex: "Le séquoia côtier dépasse 115 m de haut : le plus grand être vivant de la planète, plus haut qu'une cathédrale." },
      { q: "Le pin Bristlecone ou un doyen tranquille ? \n Dépasse 4 800 ans", opts: ["Le pin Bristlecone", "Un doyen tranquille", "Les deux"], a: 0, ex: "Le pin Bristlecone peut vivre plus de 4 800 ans : le plus vieil arbre connu germa avant l'invention de l'écriture." },
      { q: "La chlorophylle ou une peinture magique ? \n Change la lumière en sucre", opts: ["La chlorophylle", "Une peinture magique", "Les deux"], a: 0, ex: "La chlorophylle capte l'énergie lumineuse du Soleil pour fabriquer du sucre : la photosynthèse nourrit presque toute la vie." },
      { q: "Les feuilles d'automne ou un feu d'artifice végétal ? \n Rougeoyaient avant que la mode arrive", opts: ["Les feuilles d'automne", "Un feu d'artifice végétal", "Les deux"], a: 0, ex: "Les feuilles rougissent en automne quand les pigments verts se décomposent : des rouges et jaunes cachés toute l'année." },
      { q: "Les arbres ou un réseau social de racines ? \n Papotent via les champignons", opts: ["Les arbres", "Un réseau de racines", "Les deux"], a: 2, ex: "Les arbres échangent nutriments et alertes via des réseaux de champignons reliant leurs racines, surnommé le « wood wide web »." },
      { q: "L'arbre à pain ou un boulanger des tropiques ? \n Fournit ses pains sans four", opts: ["L'arbre à pain", "Un boulanger des tropiques", "Les deux"], a: 2, ex: "L'arbre à pain produit de gros fruits riches en amidon, souvent cuits comme du pain dans les îles du Pacifique." },
      { q: "Le cacaoyer ou un fleuriste du tronc ? \n Fait ses fruits sur le bois nu", opts: ["Le cacaoyer", "Un fleuriste du tronc", "Les deux"], a: 0, ex: "Le cacaoyer fait pousser ses fleurs et ses fruits directement sur le tronc, une particularité appelée cauliflorie." },
      { q: "La dionée ou un piège à clapet ? \n Se referme en un dixième de seconde", opts: ["La dionée", "Un piège à clapet", "Les deux"], a: 2, ex: "La dionée, plante carnivore, referme ses pièges en moins d'une seconde dès qu'une proie touche deux fois ses poils." },
      { q: "La sensitive ou une plante timide ? \n Replie ses feuilles dès qu'on la touche", opts: ["La sensitive", "Une plante timide", "Les deux"], a: 0, ex: "La sensitive replie ses folioles au moindre contact en quelques secondes, un réflexe visible à l'œil nu." },
      { q: "La fleur cadavre ou une parfumerie inversée ? \n Pue à un kilomètre à la ronde", opts: ["La fleur cadavre", "Une parfumerie inversée", "Les deux"], a: 2, ex: "La fleur cadavre, l'amorphophallus titane, dégage une odeur de chair en décomposition pour attirer les insectes pollinisateurs." },
      { q: "La Rafflesia ou une assiette fleurie ? \n Dépasse le mètre de diamètre", opts: ["La Rafflesia", "Une assiette fleurie", "Les deux"], a: 0, ex: "La Rafflesia arnoldii produit la plus grande fleur solitaire du monde, jusqu'à un mètre de diamètre, et elle pue aussi." },
      { q: "Les tourbières ou des garde-manger de plantes carnivores ? \n Nourrissent les pièges à mouches", opts: ["Les tourbières", "Des garde-manger de plantes", "Les deux"], a: 0, ex: "Les tourbières sont acides et pauvres : les plantes carnivores y compensent en attrapant des insectes riches en azote." },
      { q: "Le plancton marin ou une usine à oxygène ? \n Fournit la moitié de l'air respiré", opts: ["Le plancton", "Une usine à oxygène", "Les deux"], a: 2, ex: "Le phytoplancton marin produit environ la moitié de l'oxygène que nous respirons : chaque deuxième respiration vient de la mer." },
      { q: "Le chêne ou un patrimoine patient ? \n Attend 30 ans pour ses premiers glands", opts: ["Le chêne", "Un patrimoine patient", "Les deux"], a: 0, ex: "Le chêne attend souvent 30 à 40 ans avant de produire ses premiers glands : la patience du patrimoine." },
      { q: "Le baobab ou une citerne végétale ? \n Stocke des milliers de litres pour l'hiver sec", opts: ["Le baobab", "Une citerne végétale", "Les deux"], a: 0, ex: "Le baobab stocke jusqu'à 100 000 litres d'eau dans son tronc spongieux pour traverser la saison sèche." },
      { q: "Le chêne-liège ou une peau de bouchon ? \n Se récolte sans couper l'arbre", opts: ["Le chêne-liège", "Une peau de bouchon", "Les deux"], a: 0, ex: "Le chêne-liège est écorcé tous les 9 ans environ sans être abattu : l'écorce repousse et devient bouchons et isolation." },
      { q: "Les posidonies ou des prairies sous-marines ? \n Oxygènent la Méditerranée", opts: ["Les posidonies", "Des prairies sous-marines", "Les deux"], a: 0, ex: "Les posidonies de Méditerranée forment des prairies sous-marines qui oxygènent l'eau et fixent les fonds, clonées depuis des millénaires." },
      { q: "Le corail ou un animal de rêve ? \n Héberge des algues partenaires", opts: ["Le corail", "Un animal de rêve", "Les deux"], a: 0, ex: "Le corail est bien un animal : ses polypes hébergent des algues microscopiques qui les nourrissent et leur donnent leurs couleurs." },
      { q: "L'armillaire ou un Empire souterrain ? \n Couvre 9 hectares sous l'Oregon", opts: ["L'armillaire", "Un Empire souterrain", "Les deux"], a: 2, ex: "L'armillaire du Oregon couvre près de 9 km² sous terre : le plus grand organisme vivant connu, un seul individu." },
      { q: "Le tilleul ou une tisane de village ? \n Parfume les soirées d'été", opts: ["Le tilleul", "Une tisane de village", "Les deux"], a: 0, ex: "Le tilleul fleurit en été et ses fleurs séchées donnent la fameuse tisane apaisante des veillées de village." },
      { q: "Le kudzu ou un coureur de collines ? \n Avance de 30 cm par jour", opts: ["Le kudzu", "Un coureur de collines", "Les deux"], a: 0, ex: "Le kudzu, une vigne asiatique importée aux États-Unis, peut pousser de 30 cm par jour et recouvrir forêts et maisons." },
      { q: "Le pohutukawa ou un sapin de l'été ? \n Fleurit rouge à Noël, en été néo-zélandais", opts: ["Le pohutukawa", "Un sapin de l'été", "Les deux"], a: 0, ex: "Le pohutukawa fleurit rouge en décembre en Nouvelle-Zélande : l'été austral, d'où son surnom d'arbre de Noël." },
      { q: "Le palmier ou un doyen des tropiques ? \n Franchit le siècle sans se plaindre", opts: ["Le palmier", "Un doyen des tropiques", "Les deux"], a: 0, ex: "Certains palmiers vivent plus de 100 ans et fructifient toute leur vie : des patriarches des tropiques." },
      { q: "L'ail ou un vampire de rechute ? \n Repousse dès qu'on l'oublie en terre", opts: ["L'ail", "Un vampire de rechute", "Les deux"], a: 0, ex: "L'ail oublié en terre repousse chaque année à partir de son bulbe : une plante vivace très obstinée." },
      { q: "Le bambou ou un tireur d'élite végétal ? \n Fleurit une fois puis s'effondre", opts: ["Le bambou", "Un tireur d'élite végétal", "Les deux"], a: 0, ex: "Certains bambous fleurissent une seule fois en plusieurs décennies, puis meurent tous en même temps." },
      { q: "La rose de Damas ou un parfumeur du Levant ? \n Remplit les souks de son odeur", opts: ["La rose de Damas", "Un parfumeur du Levant", "Les deux"], a: 0, ex: "La rose de Damas, cultivée depuis l'Antiquité au Moyen-Orient, fournit l'huile essentielle la plus prisée des parfumeurs." },
      { q: "Le lierre ou un grimpeur sans corde ? \n Escalade les murs à mains nues", opts: ["Le lierre", "Un grimpeur sans corde", "Les deux"], a: 0, ex: "Le lierre s'accroche seul grâce à ses petites racines cramponnées : il grimpe les murs sans aucune aide." },
      { q: "Le pissenlit ou un campeur tenace ? \n Repousse après chaque tonte", opts: ["Le pissenlit", "Un campeur tenace", "Les deux"], a: 0, ex: "Le pissenlit repousse depuis sa racine pivot après chaque tonte : tant que la racine vit, il revient." },
      { q: "L'ortie ou un garde-fou végétal ? \n Punit qui la cueille sans gants", opts: ["L'ortie", "Un garde-fou végétal", "Les deux"], a: 0, ex: "L'ortie est couverte de poils urticants remplis d'acide formique : sa piqûre punit la cueillette sans gants." },
      { q: "La mangrove ou une gardienne de côtes ? \n Plante ses pieds dans l'eau salée", opts: ["La mangrove", "Une gardienne de côtes", "Les deux"], a: 0, ex: "La mangrove plante ses racines dans l'eau salée, filtre le sel et protège les côtes des tempêtes et tsunamis." },
      { q: "L'olivier de Provence ou un patriarche de pierre ? \n Fleurit encore après mille ans", opts: ["L'olivier", "Un patriarche de pierre", "Les deux"], a: 2, ex: "Des oliviers de Provence millénaires produisent encore des olives : certains datent de l'époque romaine." },
      { q: "Le cachalot ou le requin blanc ? \n Possède le plus gros cerveau du règne animal", opts: ["Le cachalot", "Le requin blanc", "Les deux"], a: 0, ex: "Le cachalot possède le plus gros cerveau du règne animal, environ 7 kg : six fois le nôtre." }
   ];
   /* Fournée manuscrite n°15 (duels Sel ou poivre). */
   const SEL_PEPPER14 = [
      { q: "Le Spinosaurus ou un voilier carnivore ? \n Portait une voile sur le dos", opts: ["Le Spinosaurus", "Un voilier carnivore", "Les deux"], a: 0, ex: "Le Spinosaurus arborait une grande voile formée de ses épines dorsales : le plus grand carnivore connu, semi-aquatique." },
      { q: "Le Diplodocus ou une grue végétale ? \n Broutait les cimes avec un cou de 6 mètres", opts: ["Le Diplodocus", "Une grue végétale", "Les deux"], a: 0, ex: "Le Diplodocus mesurait jusqu'à 26 m, dont un cou d'environ 6 m : il broutait les cimes sans bouger de place." },
      { q: "Le T-Rex ou un culturiste mal équilibré ? \n A des bras de calvaire et une mâchoire de banquise", opts: ["Le T-Rex", "Un culturiste mal équilibré", "Les deux"], a: 0, ex: "Le T-Rex avait des bras minuscules mais une mâchoire capable de broyer les os : le compromis du culturiste préhistorique." },
      { q: "Le Tricératops ou un bélier blindé ? \n Charge à trois cornes", opts: ["Le Tricératops", "Un bélier blindé", "Les deux"], a: 2, ex: "Le Tricératops portait trois cornes et une large collerette osseuse : un bélier blindé de 8 tonnes." },
      { q: "L'Ankylosaure ou un char d'assaut préhistorique ? \n Terminait en massue", opts: ["L'Ankylosaure", "Un char d'assaut", "Les deux"], a: 2, ex: "L'Ankylosaure était couvert d'ossements soudés et terminait sa queue par une massue : un char d'assaut vivant." },
      { q: "Le Parasaurolophus ou un trompettiste du Crétacé ? \n Sonnait avec sa crête creuse", opts: ["Le Parasaurolophus", "Un trompettiste", "Les deux"], a: 0, ex: "Le Parasaurolophus avait une crête creuse qui servait probablement de résonance pour produire des sons graves." },
      { q: "L'Archaeopteryx ou un chaînon manqué à plumes ? \n Reliait les dinosaures aux moineaux", opts: ["L'Archaeopteryx", "Un chaînon manqué", "Les deux"], a: 2, ex: "L'Archaeopteryx, vieux de 150 millions d'années, portait des plumes : la transition entre dinosaures et oiseaux." },
      { q: "Mary Anning ou une dénicheuse de falaises ? \n Vendait ses fossiles dès l'enfance", opts: ["Mary Anning", "Une dénicheuse de falaises", "Les deux"], a: 2, ex: "Mary Anning, paléontologue autodidacte du XIXe siècle, a découvert ses premiers grands fossiles d'ichtyosaures à 12 ans." },
      { q: "Chicxulub ou un caillou de fin de partie ? \n A clos l'ère des dinosaures d'un coup", opts: ["Chicxulub", "Un caillou de fin de partie", "Les deux"], a: 2, ex: "L'astéroïde de Chicxulub, large d'environ 10 km, a frappé la Terre il y a 66 millions d'années et provoqué l'extinction des dinosaures non aviens." },
      { q: "Les oiseaux ou des dinosaures de banlieue ? \n Picorent des graines depuis 66 millions d'années", opts: ["Les oiseaux", "Des dinosaures de banlieue", "Les deux"], a: 2, ex: "Les oiseaux descendent directement des petits dinosaures théropodes : ce sont littéralement les dinosaures d'aujourd'hui." },
      { q: "Le mammouth ou un congélateur à poils ? \n A laissé ses défenses dans le permafrost", opts: ["Le mammouth", "Un congélateur à poils", "Les deux"], a: 0, ex: "Des mammouths congelés dans le permafrost de Sibérie ont été retrouvés avec poils, peau et sang après des dizaines de milliers d'années." },
      { q: "Le smilodon ou un tueur à dents de sabre ? \n Croquait les mégafaunes à plate couture", opts: ["Le smilodon", "Un tueur à sabre", "Les deux"], a: 0, ex: "Le smilodon, le tigre à dents de sabre, avait des canines de 18 cm pour mordre la gorge des grandes proies." },
      { q: "Cro-Magnon ou un artiste de grotte ? \n Peignait des bisons à la lueur des torches", opts: ["Cro-Magnon", "Un artiste de grotte", "Les deux"], a: 2, ex: "Cro-Magnon, l'homme moderne du Paléolithique, a peint les bisons et chevaux des grottes comme Chauvet ou Lascaux." },
      { q: "Lascaux ou une galerie d'art préhistorique ? \n Accrochait ses chefs-d'œuvre il y a 17 000 ans", opts: ["Lascaux", "Une galerie d'art", "Les deux"], a: 2, ex: "Les peintures de Lascaux datent d'environ 17 000 ans : une galerie d'art paléolithique d'une précision étonnante." },
      { q: "Atlas ou un porteur de monde ? \n Soulevait le ciel par solidarité", opts: ["Atlas", "Un porteur de monde", "Les deux"], a: 2, ex: "Dans la mythologie grecque, Atlas est condamné par Zeus à porter la voûte céleste sur ses épaules pour l'éternité." },
      { q: "Hercule ou un manuel de travaux impossibles ? \n En a accompli douze d'affilée", opts: ["Hercule", "Un manuel de travaux", "Les deux"], a: 0, ex: "Hercule a dû accomplir douze travaux impossibles, du lion de Némée aux pommes d'or du jardin des Hespérides." },
      { q: "L'Hydre de Lerne ou un poireau enragé ? \n Repoussait deux têtes quand on en coupait une", opts: ["L'Hydre", "Un poireau enragé", "Les deux"], a: 0, ex: "L'Hydre de Lerne repoussait deux têtes pour chaque tête coupée, jusqu'à ce qu'Hercule brûle les plaies au feu." },
      { q: "Le Minotaure ou un locataire de labyrinthe ? \n Faisait perdre les Athéniens à jamais", opts: ["Le Minotaure", "Un locataire de labyrinthe", "Les deux"], a: 2, ex: "Le Minotaure, mi-homme mi-taureau, était enfermé dans le labyrinthe construit par Dédale en Crète." },
      { q: "Méduse ou un regard de béton ? \n Pétrifiait sans même se fâcher", opts: ["Méduse", "Un regard de béton", "Les deux"], a: 0, ex: "Dans le mythe, quiconque croisait le regard de Méduse se changeait en pierre : Persée a utilisé son bouclier comme miroir." },
      { q: "Le phénix ou un repartant de cendres ? \n Se relance à chaque bûcher", opts: ["Le phénix", "Un repartant de cendres", "Les deux"], a: 2, ex: "Le phénix, oiseau légendaire, renaît de ses cendres après chaque mort : symbole de résurrection dans l'Antiquité." },
      { q: "Jörmungandr ou un collier du monde ? \n Entourait la terre en mordant sa queue", opts: ["Jörmungandr", "Un collier du monde", "Les deux"], a: 0, ex: "Jörmungandr, le serpent de mer de la mythologie nordique, est si long qu'il entoure le monde en mordant sa propre queue." },
      { q: "Thor ou un facteur d'orage ? \n Livrait son marteau à toute vitesse", opts: ["Thor", "Un facteur d'orage", "Les deux"], a: 0, ex: "Thor, dieu nordique de la foudre, traverse le ciel tiré par deux boucs et manie le marteau Mjöllnir." },
      { q: "Le kraken ou une pieuvre de la taille d'une île ? \n Engloutissait les navires des cartes", opts: ["Le kraken", "Une pieuvre d'île", "Les deux"], a: 0, ex: "Le kraken, monstre des légendes scandinaves, était décrit comme une pieuvre géante capable d'engloutir des navires entiers." },
      { q: "Fafnir ou un banquier écailleux ? \n Dormait sur son trésor par pure jalousie", opts: ["Fafnir", "Un banquier écailleux", "Les deux"], a: 0, ex: "Fafnir, nain transformé en dragon dans la légende nordique, garde jalousement son or maudit après l'avoir tué pour l'obtenir." },
      { q: "La bête du Gévaudan ou un prédateur de rumeurs ? \n A terrorisé la France du XVIIIe", opts: ["La bête", "Un prédateur de rumeurs", "Les deux"], a: 0, ex: "La bête du Gévaudan a fait plus d'une centaine de victimes en France entre 1764 et 1767 : probablement des loups ou un hybride." },
      { q: "Nessie ou une star de lac ? \n Se fait photographier de dos depuis 1933", opts: ["Nessie", "Une star de lac", "Les deux"], a: 0, ex: "Le monstre du Loch Ness est photographié et raconté depuis 1933, sans jamais qu'aucune preuve scientifique ne le confirme." },
      { q: "Le yéti ou un voisin des neiges ? \n Laisse des empreintes jamais vérifiées", opts: ["Le yéti", "Un voisin des neiges", "Les deux"], a: 0, ex: "Le yéti, créature des légendes de l'Himalaya, n'a laissé que des empreintes et des récits, jamais vérifiés par la science." },
      { q: "Le loup-garou ou un client de la pleine lune ? \n Change de peau à chaque marée nocturne", opts: ["Le loup-garou", "Un client de la pleine lune", "Les deux"], a: 0, ex: "Le loup-garou, homme transformé en bête les nuits de pleine lune, hante les folklore européens depuis le Moyen Âge." },
      { q: "La fée Morgane ou une locataire de brume ? \n Faisait voguer les navires vers l'oubli", opts: ["La fée Morgane", "Une locataire de brume", "Les deux"], a: 0, ex: "La fée Morgane, enchanteresse des légendes arthuriennes et sœur d'Arthur, détient des pouvoirs de brume et d'illusion." },
      { q: "La Dame du Lac ou une bibliothécaire de Brocéliande ? \n Gardait Excalibur au fond des sources", opts: ["La Dame du Lac", "Une bibliothécaire de Brocéliande", "Les deux"], a: 0, ex: "La Dame du Lac de la légende arthurienne élève Lancelot et remet l'épée Excalibur au roi Arthur." },
      { q: "Excalibur ou une épée de location ? \n Sort du lac, retourne au lac, sans frais de dossier", opts: ["Excalibur", "Une épée de location", "Les deux"], a: 0, ex: "Excalibur est rendue à la Dame du Lac à la mort d'Arthur : une épée prêtée, jamais possédée." },
      { q: "Gargantua ou un client de salades ? \n Avalait six plats d'un seul geste", opts: ["Gargantua", "Un client de salades", "Les deux"], a: 0, ex: "Gargantua, le géant de Rabelais, mange et boit des quantités démesurées : six pèlerins en salade, des navires à la main." },
      { q: "Les crocodiles des égouts ou une légende de trottoir ? \n Remontent des soupiraux des deux villes, selon la rumeur", opts: ["Les crocodiles des égouts", "Une légende de trottoir", "Les deux"], a: 0, ex: "Les crocodiles des égouts de New York sont une légende urbaine née dans les années 1930, jamais confirmée." },
      { q: "Le dragon de Mérilles ou une fumerole de légende ? \n Crachait de la braise sur les cartes", opts: ["Le dragon de Mérilles", "Une fumerole de légende", "Les deux"], a: 0, ex: "Le dragon de Mérelle ou de Mérilles, braise et fumée sur les vieilles cartes, illustre les monstres qui peuplaient les terres inconnues." },
      { q: "Les sirènes ou un trio d'illusoires ? \n Chantaient les marins jusqu'aux rochers", opts: ["Les sirènes", "Un trio d'illusoires", "Les deux"], a: 0, ex: "Les sirènes d'Ulysse chantaient si bien que les marins se jetaient à la mer : il s'est fait attacher au mât pour y résister." },
      { q: "Cerbère ou un concierge des Enfers ? \n Contrôlait les entrées à trois gueules", opts: ["Cerbère", "Un concierge des Enfers", "Les deux"], a: 2, ex: "Cerbère, le chien à trois têtes d'Hadès, garde l'entrée des Enfers et laisse entrer, mais jamais sortir." },
      { q: "Le sphinx ou un surveillant d'énigmes ? \n Dévorait les mauvaises réponses", opts: ["Le sphinx", "Un surveillant d'énigmes", "Les deux"], a: 0, ex: "Le sphinx de Thèbes posait son énigme aux voyageurs et dévorait ceux qui se trompaient, jusqu'à Œdipe." },
      { q: "Icare ou un parapentiste téméraire ? \n A volé trop près du Soleil", opts: ["Icare", "Un parapentiste téméraire", "Les deux"], a: 0, ex: "Dans le mythe, Icare s'envole avec des ailes de cire et de plumes : trop près du Soleil, la cire fond et il tombe." },
      { q: "Prométhée ou un pompier du feu ? \n A offert la flamme aux hommes malgré l'interdit", opts: ["Prométhée", "Un voleur de feu", "Les deux"], a: 0, ex: "Prométhée a volé le feu des dieux pour l'offrir aux hommes : Zeus l'a enchaîné en punition, un aigle lui dévorait le foie." },
      { q: "Pandore ou une curieuse de coffre ? \n A ouvert la boîte interdite", opts: ["Pandore", "Une curieuse de coffre", "Les deux"], a: 0, ex: "Pandore a ouvert la jarre interdite : tous les maux du monde en sont sortis, seule l'Espérance y est restée." },
      { q: "Le Minotaure ou un loyer de labyrinthe ? \n Exigeait sept Athéniens par an", opts: ["Le Minotaure", "Un loyer de labyrinthe", "Les deux"], a: 0, ex: "Le Minotaure exigeait un tribut de sept jeunes Athéniens tous les neuf ans, envoyés dans le labyrinthe de Crète." },
      { q: "Zeus ou un météorologue de l'Olympe ? \n Expédiait la foudre en freelance", opts: ["Zeus", "Un météorologue de l'Olympe", "Les deux"], a: 0, ex: "Zeus, maître de l'Olympe, lançait la foudre sur mortels et divins récalcitrants : le météorologue en chef de la mythologie." },
      { q: "Poséidon ou un maire des océans ? \n Signait les tsunamis de sa fourche", opts: ["Poséidon", "Un maire des océans", "Les deux"], a: 0, ex: "Poséidon, dieu des mers, frappait le sol de son trident pour déclencher séismes et raz-de-marée." },
      { q: "Un ptérodactyle ou un vélociraptor ? \n Était un reptile volant", opts: ["Un ptérodactyle", "Un vélociraptor", "Les deux"], a: 0, ex: "Le ptérodactyle était un reptile volant, pas un dinosaure : les dinosaures marchaient, les ptérosaures volaient." }
   ];
   /* Fournée manuscrite n°15 (duels Sel ou poivre) — transcriptions fidèles du jeu de cartes. */
   const SEL_PEPPER15 = [
      { q: "Pharrell Williams ou Chad Hugo ? \n Formaient le duo The Neptunes", opts: ["Pharrell Williams", "Chad Hugo", "Les deux"], a: 2, ex: "Ils forment ensemble le duo The Neptunes, rencontrés dans l'orchestre de leur collège en Virginie, et ont produit les tubes de toute une génération." },
      { q: "Mike Tyson ou James Dyson ? \n Est né en 1947", opts: ["James Dyson", "Mike Tyson", "Les deux"], a: 0, ex: "James Dyson, inventeur de l'aspirateur sans sac, est né en 1947 ; Mike Tyson, né en 1966, aspire plutôt ses adversaires sur le ring." },
      { q: "La cagouille ou la cargolade ? \n A sa place en Charente", opts: ["La cagouille", "La cargolade", "Les deux"], a: 0, ex: "La cagouille est le nom charentais de l'escargot ; la cargolade est la fête catalane où les escargots finissent grillés." },
      { q: "Bob Marley ou une Harley ? \n Crache de la fumée", opts: ["Une Harley", "Bob Marley", "Les deux"], a: 0, ex: "L'échappement d'une Harley crache de la fumée ; Bob Marley, lui, régalait le monde d'une autre fumée, et les deux avaient le son qui gronde." },
      { q: "Blaise Pascal ou Pascal, le Grand Frère ? \n La vraie morale se moque de la morale", opts: ["Blaise Pascal", "Pascal, le Grand Frère", "Les deux"], a: 0, ex: "La citation vient des Pensées de Blaise Pascal ; Pascal, le présentateur de TF1, réglait plutôt les problèmes des jeunes dans Le Grand Frère." },
      { q: "Joséphine, Ange Gardien ou un X-Men ? \n On y a vu Omar Sy", opts: ["Un X-Men", "Joséphine, Ange Gardien", "Les deux"], a: 0, ex: "Omar Sy a joué Bishop dans X-Men : Days of Future Past ; Joséphine, Ange Gardien, diffusée sur TF1, se contente de miracles au petit matin." },
      { q: "Tromper son mari ou sa femme, regarder une télénovela ? \n Un plaisir coupable", opts: ["Tromper", "La télénovela", "Les deux"], a: 2, ex: "Les deux se vivent en cachette, font monter l'adrénaline, se racontent à moitié et finissent souvent en aveux larmoyants." },
      { q: "La fachosphère ou la Fashion Week ? \n Trump y a rencontré Melania", opts: ["La Fashion Week", "La fachosphère", "Les deux"], a: 0, ex: "Donald Trump a rencontré Melania dans la sphère de la Fashion Week new-yorkaise en 1998 ; la fachosphère, elle, désigne la sphère d'extrême droite sur internet." },
      { q: "Cyril Hanouna ou Kim Jong-Un ? \n Humilie ses collaborateurs", opts: ["Les deux", "Cyril Hanouna", "Kim Jong-Un"], a: 0, ex: "Fans prêts à tout, pouvoir absolu sur leur chaîne, coups de fil intempestifs et collaborateurs humiliés : le parallèle était trop facile, la carte l'a fait." },
      { q: "Kate Moss ou un os ? \n Est plutôt riche", opts: ["Kate Moss", "Un os", "Les deux"], a: 2, ex: "Un os est riche en calcium et en phosphore ; Kate Moss, top model des années 90, est plutôt riche aussi, et elle possède des os comme vous et moi." },
      { q: "Hippocrate ou un hypocrite ? \n Est d'origine grecque", opts: ["Les deux", "Hippocrate", "Un hypocrite"], a: 0, ex: "Hippocrate, père de la médecine, a laissé son serment aux soignants ; hypocrite vient du grec hypokrites, l'acteur : les deux sont grecs, seul l'un fait jurer." },
      { q: "Hugo Lloris ou le Général de Gaulle ? \n Est capitaine", opts: ["Hugo Lloris", "Le Général de Gaulle", "Les deux"], a: 0, ex: "Lloris a été capitaine des Bleus et de Tottenham ; De Gaulle, qui mesure 1,96 m contre 1,88 m, a mené la France libre et prête son nom à des avenues." },
      { q: "Jad ou une poule ? \n S'appelle Julien Mari", opts: ["Jad", "Une poule", "Les deux"], a: 0, ex: "Jad est le rappeur marseillais Julien Mari ; la poule a une crête mais ne sait pas chanter, et Jad a des dents, ce qui est déjà pas mal." },
      { q: "Geneviève de Fontenay ou une fable de La Fontaine ? \n Il y a toutes sortes d'animaux dedans", opts: ["Une fable de La Fontaine", "Geneviève de Fontenay", "Les deux"], a: 0, ex: "Les fables de La Fontaine peuplent leurs morales d'animaux depuis le XVIIe siècle ; Geneviève de Fontenay, elle, a fait régner Miss France et ses chouchous pendant des décennies." },
      { q: "Eminem ou un nem ? \n S'appelle Marshall Bruce Mathers", opts: ["Eminem", "Un nem", "Les deux"], a: 0, ex: "Eminem, de son vrai nom Marshall Bruce Mathers III, a joué son propre rôle dans 8 Mile ; le nem, lui, est encore meilleur avec une feuille de menthe." },
      { q: "Un ticket de métro ou un billet d'avion ? \n Tu ne peux pas voyager sans", opts: ["Les deux", "Un ticket de métro", "Un billet d'avion"], a: 0, ex: "Impossible de voyager sans l'un ni l'autre, et les deux vous enferment avec des inconnus : dans le métro comme en avion, l'odeur fait partie du voyage." },
      { q: "La gastro ou ton ex ? \n Tu aimais bien son parfum", opts: ["Ton ex", "La gastro", "Les deux"], a: 2, ex: "Les deux donnent des nausées, reviennent sans prévenir et se rappellent à votre souvenir au pire moment ; si ton ex s'appelle Gaston, les deux font vraiment un." },
      { q: "Nasser Al-Khelaïfi ou le Wi-Fi ? \n Son nom veut dire Fidélité Sans Fil", opts: ["Le Wi-Fi", "Nasser Al-Khelaïfi", "Les deux"], a: 0, ex: "Wi-Fi vient de Wireless Fidelity, la fidélité sans fil ; Nasser Al-Khelaïfi, président du PSG né en 1973, capte parfois moins bien que le réseau." },
      { q: "Karine Ferri ou un ferry ? \n Flotte", opts: ["Les deux", "Karine Ferri", "Un ferry"], a: 0, ex: "Karine Ferri flotte entre TF1 et Danse avec les Stars ; le ferry flotte vraiment et on peut même y rentrer avec une bonne centaine de voitures." },
      { q: "Joe Dassin ou GI Joe ? \n Est né aux États-Unis", opts: ["Les deux", "Joe Dassin", "GI Joe"], a: 0, ex: "Joe Dassin est né à New York en 1938 ; GI Joe, le soldat devenu jouet puis film, est un pur produit américain, et les deux aiment l'Amérique." },
      { q: "Les JO ou J-Lo ? \n Vient de Grèce", opts: ["Les JO", "J-Lo", "Les deux"], a: 0, ex: "Les Jeux Olympiques sont nés en Grèce antique ; J-Lo, elle, vient du Bronx, et les deux déplacent les foules, l'une tous les quatre ans, l'autre à chaque concert." },
      { q: "Une route départementale ou Ruth Elkrief ? \n On l'aperçoit dans Les 3 Frères", opts: ["Les deux", "Ruth Elkrief", "Une route départementale"], a: 0, ex: "Ruth Elkrief a fait un caméo dans Les Trois Frères ; la route départementale, elle, passe toutes les semaines dans Turbo et coûte cher à entretenir." },
      { q: "Tony Yoka ou Willy Wonka ? \n Travaille avec les Oompa-Loompas", opts: ["Willy Wonka", "Tony Yoka", "Les deux"], a: 0, ex: "Les Oompa-Loompas sont les ouvriers de la chocolaterie de Willy Wonka, créée par Roald Dahl ; Tony Yoka, champion olympique, porte plutôt des gants, et les deux ont des tablettes : de chocolat pour l'un, abdominales pour l'autre." },
      { q: "Laurent Gerra ou un géranium ? \n Il faut l'arroser régulièrement", opts: ["Un géranium", "Laurent Gerra", "Les deux"], a: 0, ex: "Le géranium de jardinière réclame de l'eau chaque jour ; Laurent Gerra, imitateur sur RTL, préfère arroser ses cibles, de Patrick Bruel aux politiques." },
      { q: "Stallone ou Staline ? \n A été le rival d'Ivan Drago", opts: ["Stallone", "Staline", "Les deux"], a: 0, ex: "Ivan Drago est le boxeur soviétique de Rocky IV, adversaire de Stallone ; Staline, lui, faisait vraiment peur et n'a jamais eu besoin de cascades." },
      { q: "Christophe Barbier ou un bulldog ? \n Commente la politique sur BFM", opts: ["Christophe Barbier", "Un bulldog", "Les deux"], a: 0, ex: "Christophe Barbier, journaliste politique de BFM, croise régulièrement les anciens dirigeants comme Robert Hue ; le bulldog, lui, préfère baver que commenter." },
      { q: "Ton meilleur ami ou ton smartphone ? \n T'aide à faire plein de rencontres", opts: ["Les deux", "Ton smartphone", "Ton meilleur ami"], a: 0, ex: "Le smartphone fait les rencontres à ta place sur les applis, et le meilleur ami te présente sa cousine : les deux marchent, à un doigt ou une bière près." },
      { q: "Ben Stiller ou un dealer ? \n Fréquente les stars d'Hollywood", opts: ["Ben Stiller", "Un dealer", "Les deux"], a: 0, ex: "Ben Stiller fréquente les stars d'Hollywood depuis Zoolander ; le dealer, lui, vend du rêve aussi, mais ne file pas son numéro à n'importe qui." },
      { q: "Vivant ou mort ? \n Tous les humains passent par là", opts: ["Les deux", "Vivant", "Mort"], a: 0, ex: "Tout être humain passe par les deux états ; le zombie revendique l'entre-deux, le latin reste officiellement mort et la tektonik, elle, n'a pas survécu." },
      { q: "Sébastien Loeb ou un lobe d'oreille ? \n A connu pas mal de bosses", opts: ["Les deux", "Sébastien Loeb", "Un lobe d'oreille"], a: 0, ex: "Neuf titres de champion du monde de rallye, ça fait des bosses ; le lobe d'oreille, lui, encaisse surtout les clous, et les deux portent bien leur nom." },
      { q: "Mister T ou Mister V ? \n On l'a vu sur YouTube", opts: ["Mister V", "Mister T", "Les deux"], a: 0, ex: "Mister V a commencé sur YouTube avant le rap et le cinéma ; Mister T, la star mohawk de l'Agence tous risques, faisait le fou bien avant internet." },
      { q: "Brad Pitt ou un pitbull ? \n A joué dans Snatch", opts: ["Les deux", "Brad Pitt", "Un pitbull"], a: 0, ex: "Brad Pitt a joué le boxeur irlandais de Snatch de Guy Ritchie ; le pitbull, lui, joue les gros bras du quartier et fait la bise quand tu rentres le soir." },
      { q: "La quiche lorraine ou la musique ? \n Ça se fête", opts: ["La musique", "La quiche lorraine", "Les deux"], a: 0, ex: "La Fête de la Musique tombe le 21 juin ; la quiche lorraine, elle, se fête surtout quand il en reste une part le lendemain, et la Chandeleur du 2 février reste l'affaire des crêpes." },
      { q: "Le Titanic ou Alain Juppé ? \n Promis au succès, il a fini par sombrer", opts: ["Les deux", "Le Titanic", "Alain Juppé"], a: 0, ex: "Le Titanic a heurté un iceberg en 1912 ; Alain Juppé, grand favori de la primaire de la droite en 2016, a sombré dans le penelopegate, et seul le paquebot était sérieusement rouillé." },
      { q: "Angelina Jolie ou un enjoliveur ? \n N'est pas en couple avec Brad Pitt", opts: ["Un enjoliveur", "Angelina Jolie", "Les deux"], a: 2, ex: "Depuis leur divorce, ni Angelina Jolie ni son enjoliveur ne sont en couple avec Brad Pitt, et les deux ont beaucoup tourné, l'un sur les routes, l'autre dans Mr et Mrs Smith." },
      { q: "Carla Bruni ou un brownie ? \n A été Première dame", opts: ["Carla Bruni", "Un brownie", "Les deux"], a: 0, ex: "Carla Bruni a été Première dame de 2008 à 2012 et a chanté Quelqu'un m'a dit ; le brownie, lui, c'est plutôt 400 calories la part, mais il ne se présente jamais." },
      { q: "Brigitte Bardot ou la Tour Eiffel ? \n C'est l'emblème de la France", opts: ["Les deux", "Brigitte Bardot", "La Tour Eiffel"], a: 0, ex: "La Tour Eiffel symbolise la France dans le monde entier, et Bardot, révélée par Et Dieu créa la femme, en est l'autre icône : les deux ont superbement vieilli." },
      { q: "Spiderman ou Thor ? \n A une cape", opts: ["Thor", "Spiderman", "Les deux"], a: 0, ex: "Thor porte une cape, Spiderman s'en passe : son costume colle déjà, la cape reste l'affaire des dieux, et Superdupont, lui, s'en offre une petite." },
      { q: "Un ange de la téléréalité ou un chroniqueur de TPMP ? \n Était sans travail avant l'émission", opts: ["Les deux", "Un ange de la téléréalité", "Un chroniqueur de TPMP"], a: 0, ex: "Sans emploi avant, exploité par la production, payé en sorties de boîte en attendant, et probablement sans emploi après : le destin est exactement le même." },
      { q: "La PMA ou le PMU ? \n Peut se faire avec une tierce personne", opts: ["Les deux", "La PMA", "Le PMU"], a: 0, ex: "La PMA fait parfois appel à un donneur, et au PMU, il y a toujours un tiers pour jouer votre ticket ; les deux sont très encadrés, l'un par la loi, l'autre par le turf." },
      { q: "Spinoza ou un hand spinner ? \n Est néerlandais", opts: ["Spinoza", "Un hand spinner", "Les deux"], a: 0, ex: "Spinoza, philosophe néerlandais du XVIIe siècle, a repensé les rapports entre religion et politique ; le hand spinner, lui, tourne surtout en rond et n'a pas encore donné son avis." },
      { q: "Une soirée romantique ou une soirée dans la Rome antique ? \n Tu dînes aux chandelles", opts: ["Les deux", "Une soirée romantique", "La Rome antique"], a: 0, ex: "Chandelles pour le dîner romantique, torches pour les banquets romains : dans les deux cas on dîne à la flamme, et à Rome, course de chars à 7 heures le lendemain." },
      { q: "Jean-Pierre Foucault ou le Fouquet's ? \n Est inscrit à l'inventaire des monuments historiques", opts: ["Le Fouquet's", "Jean-Pierre Foucault", "Les deux"], a: 0, ex: "Le Fouquet's, ouvert en 1899 sur les Champs-Élysées, est classé monument historique ; Foucault, lui, préfère les Miss, les César et le mot de la fin." },
      { q: "Doc Gynéco ou Doctissimo ? \n Peut te faire croire que tu vas mourir pour un rhume", opts: ["Doctissimo", "Doc Gynéco", "Les deux"], a: 0, ex: "Sur Doctissimo, un rhume devient une maladie rare en deux clics ; Doc Gynéco, lui, a côtoyé Christine Angot sans jamais décrocher son diplôme de gynécologie." },
      { q: "Iggy Pop ou des Miel Pops ? \n Né en 1947", opts: ["Iggy Pop", "Des Miel Pops", "Les deux"], a: 0, ex: "Iggy Pop, le grand-père du punk, est né en 1947 ; les Miel Pops, eux, sont un peu secs sans lait et ressemblent à des crottes de lapin jaunes, mais les deux finissent au bol." },
      { q: "Björn Borg ou un cyborg ? \n D'origine suédoise", opts: ["Björn Borg", "Un cyborg", "Les deux"], a: 0, ex: "Björn Borg, Suédois né en 1956, a remporté six fois Roland-Garros avec un coup droit d'enfer ; le cyborg, concept né dans les années 60, préfère encore Terminator." },
      { q: "Jean-Pierre Pernaut ou le Père Noël ? \n Connaît toutes les régions de France", opts: ["Les deux", "Jean-Pierre Pernaut", "Le Père Noël"], a: 0, ex: "Pernaut a sillonné les régions dans son journal de 13 heures et le Père Noël les survole en une nuit ; les deux se déguisent beaucoup, mais un seul a épousé Miss France 1987." },
      { q: "Une MILF ou une moufle ? \n Tient chaud l'hiver", opts: ["Les deux", "Une moufle", "Une MILF"], a: 0, ex: "La moufle tient chaud l'hiver, et la MILF aussi, selon certains ; au Scrabble, seule la moufle est acceptée, pour l'autre, nous ne sommes pas là pour juger." },
      { q: "Morgan Freeman ou un Freedent ? \n A joué dans Seven", opts: ["Morgan Freeman", "Un Freedent", "Les deux"], a: 0, ex: "Morgan Freeman, né en 1937, a joué l'enquêteur de Seven ; le Freedent, né en 1975, se contente de donner meilleure haleine et ne se mange jamais." },
      { q: "Une sole ou une pieuvre ? \n A le sang bleu", opts: ["La pieuvre", "La sole", "Les deux"], a: 0, ex: "La pieuvre a le sang bleu grâce à l'hémocyanine ; la sole, poisson plat, vit jusqu'à une vingtaine d'années, bien plus que la pieuvre, et aucune des deux ne marche sur terre." },
      { q: "Le french bashing ou Alain Bashung ? \n A des origines algériennes", opts: ["Alain Bashung", "Le french bashing", "Les deux"], a: 0, ex: "Alain Bashung, fils d'une mère bretonne et d'un père kabyle, a chanté Osez Joséphine ; le french bashing, cette mode américaine de moquer la France, n'a vraiment aucun rapport avec lui." },
      { q: "Robin des Bois ou les Robins des Bois ? \n Est anglais", opts: ["Robin des Bois", "Les Robins des Bois", "Les deux"], a: 0, ex: "Robin des Bois détroussait les riches dans la forêt de Sherwood ; les Robins des Bois, la troupe de La Cité de la peur, sont français et montrent bien plus leur cul." },
      { q: "Thomas Pesquet ou Brioche Pasquier ? \n Est né en 1978", opts: ["Brioche Pasquier", "Thomas Pesquet", "Les deux"], a: 0, ex: "La marque Brioche Pasquier est née en 1978 ; Thomas Pesquet, né à Rouen la même année, a préféré l'espace à la biscotte, et les deux sont passés sur toutes les chaînes TV." },
      { q: "Carrie Fisher ou Fisher-Price ? \n Vient des États-Unis", opts: ["Les deux", "Carrie Fisher", "Fisher-Price"], a: 0, ex: "Carrie Fisher, la princesse Leia née en 1956, et Fisher-Price, le fabricant de jouets fondé en 1930, sont américains tous les deux ; seul l'un des deux a vraiment existé." },
      { q: "Jules Verne ou Stéphane Bern ? \n Écrivain visionnaire", opts: ["Jules Verne", "Stéphane Bern", "Les deux"], a: 0, ex: "Jules Verne, né à Nantes en 1828, imaginait fusées et sous-marins un siècle avant leur invention ; Stéphane Bern, lui, est plutôt historien et préfère le patrimoine à la science-fiction." }
   ];
   /* Fournée manuscrite n°16 (duels Sel ou poivre) — les autres indices des cartes du jeu. */
   const SEL_PEPPER16 = [
      { q: "Pharrell Williams ou Chad Hugo ? \n Est d'origine philippine", opts: ["Pharrell Williams", "Chad Hugo", "Les deux"], a: 1, ex: "Chad Hugo est né aux États-Unis de parents philippins ; Pharrell Williams, lui, est né en Virginie." },
      { q: "Mike Tyson ou James Dyson ? \n Peut aspirer une feuille", opts: ["Mike Tyson", "James Dyson", "Les deux"], a: 1, ex: "L'aspirateur Dyson avale les feuilles comme le reste ; Tyson, lui, avalait plutôt les crochets adverses." },
      { q: "Mike Tyson ou James Dyson ? \n Tueur", opts: ["Mike Tyson", "James Dyson", "Les deux"], a: 0, ex: "Mike Tyson a mordu l'oreille d'Evander Holyfield en 1997 ; Dyson ne tue que les poussières, et encore, il les aspire." },
      { q: "La cagouille ou la cargolade ? \n S'est fait cuire", opts: ["La cagouille", "La cargolade", "Les deux"], a: 2, ex: "Cagouilles à la charentaise, cargolades catalanes : dans les deux cas, l'escargot finit à la casserole, la carte assume." },
      { q: "Joséphine, Ange Gardien ou un X-Men ? \n Est diffusé en prime sur TF1", opts: ["Joséphine, Ange Gardien", "Un X-Men", "Les deux"], a: 0, ex: "Joséphine, Ange Gardien est diffusée sur TF1, souvent en prime time ; les X-Men passent plutôt au cinéma." },
      { q: "Joséphine, Ange Gardien ou un X-Men ? \n Le dernier épisode a coûté 240 millions de dollars", opts: ["Joséphine, Ange Gardien", "Un X-Men", "Les deux"], a: 1, ex: "X-Men : Days of Future Past a coûté environ 240 millions de dollars ; un épisode de Joséphine coûte nettement moins cher." },
      { q: "Joséphine, Ange Gardien ou un X-Men ? \n A le pouvoir de se téléporter", opts: ["Joséphine, Ange Gardien", "Un X-Men", "Les deux"], a: 1, ex: "Se téléporter, c'est l'affaire des mutants comme Diablo ; Joséphine, elle, se contente d'arriver au bon moment." },
      { q: "Tromper son mari ou sa femme, regarder une télénovela ? \n Tu te sens sale après", opts: ["Tromper", "La télénovela", "Les deux"], a: 2, ex: "Après une télénovela comme après une tromperie, la petite honte du lendemain fait partie du forfait." },
      { q: "La fachosphère ou la Fashion Week ? \n Est plutôt multi-ethnique", opts: ["La fachosphère", "La Fashion Week", "Les deux"], a: 1, ex: "Les podiums de la Fashion Week défilent toutes origines confondues ; la fachosphère, elle, est bien plus fermée." },
      { q: "Cyril Hanouna ou Kim Jong-Un ? \n Ses fans sont prêts à tout pour le défendre", opts: ["Cyril Hanouna", "Kim Jong-Un", "Les deux"], a: 2, ex: "Qu'on attaque l'animateur ou le dictateur, les fans sortent les drapeaux : le culte de la personnalité n'a pas de frontière." },
      { q: "Cyril Hanouna ou Kim Jong-Un ? \n A les pleins pouvoirs d'une chaîne de télé", opts: ["Cyril Hanouna", "Kim Jong-Un", "Les deux"], a: 2, ex: "L'un règne sur sa chaîne, l'autre sur tout un pays : dans les deux cas, personne ne coupe l'antenne." },
      { q: "Kate Moss ou un os ? \n Ne se mange pas", opts: ["Kate Moss", "Un os", "Les deux"], a: 2, ex: "On ne mange ni Kate Moss ni un os : l'un reste sur les podiums, l'autre reste dans l'assiette, à côté." },
      { q: "Kate Moss ou un os ? \n A posé nu en couverture", opts: ["Kate Moss", "Un os", "Les deux"], a: 0, ex: "Kate Moss a posé nue pour d'innombrables couvertures ; un os, lui, n'a jamais fait la une, sauf dans le pot-au-feu." },
      { q: "Hippocrate ou un hypocrite ? \n Un serment porte son nom", opts: ["Hippocrate", "Un hypocrite", "Les deux"], a: 0, ex: "Le serment d'Hippocrate engage les médecins depuis l'Antiquité ; l'hypocrite, lui, ne jure que par la langue de bois." },
      { q: "Hugo Lloris ou le Général de Gaulle ? \n S'est déjà retiré sous les tirs allemands", opts: ["Hugo Lloris", "Le Général de Gaulle", "Les deux"], a: 2, ex: "De Gaulle s'est retiré à Londres en 1940 sous les tirs allemands ; Lloris, gardien à Tottenham, a connu des soirs bien compliqués face aux attaquants d'outre-Rhin." },
      { q: "Hugo Lloris ou le Général de Gaulle ? \n Est plus petit que l'autre", opts: ["Hugo Lloris", "Le Général de Gaulle", "Les deux"], a: 0, ex: "1,88 m contre 1,96 m : même ganté, Lloris reste plus petit que le Général." },
      { q: "Hugo Lloris ou le Général de Gaulle ? \n A une rue ou une avenue à son nom", opts: ["Hugo Lloris", "Le Général de Gaulle", "Les deux"], a: 1, ex: "Presque chaque ville de France a son avenue du Général de Gaulle ; Lloris devra encore attendre quelques arrêts." },
      { q: "Jad ou une poule ? \n A une crête", opts: ["Jad", "Une poule", "Les deux"], a: 2, ex: "La poule porte sa crête en permanence ; Jad porte la sienne en iroise : les deux ont une crête, d'un genre ou d'un autre." },
      { q: "Jad ou une poule ? \n Ne sait pas chanter", opts: ["Jad", "Une poule", "Les deux"], a: 1, ex: "La poule glousse mais ne chante pas ; Jad, lui, a sorti des tubes, même si ses détracteurs en doutent." },
      { q: "Geneviève de Fontenay ou une fable de La Fontaine ? \n A 400 ans", opts: ["Geneviève de Fontenay", "Une fable de La Fontaine", "Les deux"], a: 1, ex: "Les fables de La Fontaine datent du XVIIe siècle et approchent les 400 ans ; Geneviève de Fontenay défiait le temps avec ses chouchous." },
      { q: "Eminem ou un nem ? \n N'est pas japonais", opts: ["Eminem", "Un nem", "Les deux"], a: 2, ex: "Eminem vient de Detroit et le nem du Vietnam : aucun des deux n'est japonais, la carte insiste." },
      { q: "Eminem ou un nem ? \n Faut pas le prendre en bataille de rap", opts: ["Eminem", "Un nem", "Les deux"], a: 0, ex: "Dans une battle de rap, ne misez jamais contre Eminem ; le nem, lui, se prend plutôt avec des baguettes." },
      { q: "Eminem ou un nem ? \n A joué son propre rôle dans un film", opts: ["Eminem", "Un nem", "Les deux"], a: 2, ex: "Eminem a joué son propre rôle dans 8 Mile ; le nem joue son propre rôle dans tous les menus asiatiques, sans doublure." },
      { q: "Un ticket de métro ou un billet d'avion ? \n Air France", opts: ["Un ticket de métro", "Un billet d'avion", "Les deux"], a: 1, ex: "Air France délivre des billets d'avion ; le ticket de métro dépend de la RATP et ne franchit pas l'Atlantique." },
      { q: "Un ticket de métro ou un billet d'avion ? \n T'offre l'accès à un endroit confiné avec des gens qui puent", opts: ["Un ticket de métro", "Un billet d'avion", "Les deux"], a: 2, ex: "Cabine d'avion ou rame de métro aux heures de pointe : les deux vous offrent un endroit confiné avec des inconnus, sans option fenêtre." },
      { q: "La gastro ou ton ex ? \n Tu lui donnes un petit nom", opts: ["La gastro", "Ton ex", "Les deux"], a: 1, ex: "On donne toujours un petit nom à son ex, jamais à sa gastro ; enfin, certains appellent ça la tourista." },
      { q: "La gastro ou ton ex ? \n Son nom commence par G", opts: ["La gastro", "Ton ex", "Les deux"], a: 2, ex: "Gastro commence par G, et si ton ex s'appelle Gérard ou Gisèle, les deux cochent la case, dit la carte." },
      { q: "Nasser Al-Khelaïfi ou le Wi-Fi ? \n Est né en 1973", opts: ["Nasser Al-Khelaïfi", "Le Wi-Fi", "Les deux"], a: 0, ex: "Nasser Al-Khelaïfi est né en 1973 ; le Wi-Fi, popularisé à la fin des années 90, est plus jeune que le président du PSG." },
      { q: "Nasser Al-Khelaïfi ou le Wi-Fi ? \n Vous l'avez à la maison", opts: ["Nasser Al-Khelaïfi", "Le Wi-Fi", "Les deux"], a: 1, ex: "Le Wi-Fi est à la maison pour tout le monde ; Nasser, lui, reste au Parc des Princes, sauf les soirs de Ligue des champions." },
      { q: "Nasser Al-Khelaïfi ou le Wi-Fi ? \n Il y a eu un avant et un après lui", opts: ["Nasser Al-Khelaïfi", "Le Wi-Fi", "Les deux"], a: 2, ex: "Avant et après le Wi-Fi, internet n'avait plus le même goût ; avant et après l'arrivée des propriétaires qatariens, le PSG non plus." },
      { q: "Karine Ferri ou un ferry ? \n On peut l'apercevoir dans DALS", opts: ["Karine Ferri", "Un ferry", "Les deux"], a: 0, ex: "Karine Ferri présente Danse avec les Stars ; le ferry, lui, ne danse que sur la houle." },
      { q: "Karine Ferri ou un ferry ? \n On peut l'apercevoir sur la Manche", opts: ["Karine Ferri", "Un ferry", "Les deux"], a: 1, ex: "Les ferries traversent la Manche en permanence ; Karine Ferri, elle, apparaît plutôt sur TF1." },
      { q: "Joe Dassin ou GI Joe ? \n Joue très bien du bazooka", opts: ["Joe Dassin", "GI Joe", "Les deux"], a: 1, ex: "GI Joe manie le bazooka comme personne ; Joe Dassin, lui, jouait plutôt de la guitare et des chansons d'été." },
      { q: "Les JO ou J-Lo ? \n A été en couple avec Ben Affleck", opts: ["Les JO", "J-Lo", "Les deux"], a: 1, ex: "Jennifer Lopez a été en couple avec Ben Affleck, Bennifer pour les intimes ; les JO, eux, n'ont flirté qu'avec Paris 2024." },
      { q: "Les JO ou J-Lo ? \n Déplace les foules", opts: ["Les JO", "J-Lo", "Les deux"], a: 2, ex: "Une cérémonie d'ouverture comme un concert de J-Lo remplissent les stades : les deux déplacent les foules." },
      { q: "Une route départementale ou Ruth Elkrief ? \n On la voit tous les soirs sur BFM", opts: ["Une route départementale", "Ruth Elkrief", "Les deux"], a: 1, ex: "Ruth Elkrief a débité les infos tous les soirs sur BFM ; la route départementale, elle, débite plutôt les virages." },
      { q: "Une route départementale ou Ruth Elkrief ? \n Elle coûte cher à entretenir", opts: ["Une route départementale", "Ruth Elkrief", "Les deux"], a: 0, ex: "Une route départementale coûte cher à entretenir, entre nids-de-poule et sel l'hiver ; Ruth Elkrief, elle, coûte surtout des nuits blanches au rédactionnel." },
      { q: "Tony Yoka ou Willy Wonka ? \n Porte des gants", opts: ["Tony Yoka", "Willy Wonka", "Les deux"], a: 2, ex: "Yoka boxe en gants, Wonka fabrique le chocolat en gants : hygiène et poings, les deux portent." },
      { q: "Tony Yoka ou Willy Wonka ? \n A des tablettes de chocolat", opts: ["Tony Yoka", "Willy Wonka", "Les deux"], a: 2, ex: "Wonka sort les tablettes de chocolat, Yoka les tablettes abdominales : les deux ont leurs tablettes." },
      { q: "Laurent Gerra ou un géranium ? \n Est sur RTL", opts: ["Laurent Gerra", "Un géranium", "Les deux"], a: 0, ex: "Laurent Gerra imite tout le monde sur RTL ; le géranium, lui, se contente de fleurir les balcons." },
      { q: "Laurent Gerra ou un géranium ? \n Imite super bien Patrick Bruel", opts: ["Laurent Gerra", "Un géranium", "Les deux"], a: 0, ex: "Le sketch de Gerra sur Patrick Bruel est un classique ; le géranium imite surtout le géranium lierre, et encore." },
      { q: "Laurent Gerra ou un géranium ? \n Est dans une jardinière", opts: ["Laurent Gerra", "Un géranium", "Les deux"], a: 1, ex: "Le géranium vit en jardinière ; Gerra, lui, vit en plateau télé, ce qui est presque pareil." },
      { q: "Stallone ou Staline ? \n Tue vraiment des gens", opts: ["Stallone", "Staline", "Les deux"], a: 1, ex: "Stallone ne tue que dans les films, avec cascades ; Staline, lui, n'avait pas de doublure." },
      { q: "Stallone ou Staline ? \n Fait peur", opts: ["Stallone", "Staline", "Les deux"], a: 2, ex: "Le regard de Rocky comme les purges staliniennes : les deux font peur, à des degrés très différents." },
      { q: "Christophe Barbier ou un bulldog ? \n Robert Hue l'a déjà croisé", opts: ["Christophe Barbier", "Un bulldog", "Les deux"], a: 2, ex: "Christophe Barbier a interviewé Robert Hue ; le bulldog, lui, croise tout le monde en promenade, y compris des communistes." },
      { q: "Ton meilleur ami ou ton smartphone ? \n Tu l'emmènes partout, même aux toilettes", opts: ["Ton meilleur ami", "Ton smartphone", "Les deux"], a: 1, ex: "Le smartphone vous suit jusque dans les toilettes ; le meilleur ami, lui, attend poliment derrière la porte." },
      { q: "Ton meilleur ami ou ton smartphone ? \n Tu changes vite", opts: ["Ton meilleur ami", "Ton smartphone", "Les deux"], a: 1, ex: "On change de smartphone tous les trois ans ; changer de meilleur ami demande au moins une dispute au Monopoly." },
      { q: "Ton meilleur ami ou ton smartphone ? \n Tu peux lui faire faire plein de trucs juste avec un doigt", opts: ["Ton meilleur ami", "Ton smartphone", "Les deux"], a: 1, ex: "Un doigt suffit pour commander un smartphone ; avec un meilleur ami, il faut au moins une bière." },
      { q: "Ben Stiller ou un dealer ? \n Gagne pas mal d'argent", opts: ["Ben Stiller", "Un dealer", "Les deux"], a: 2, ex: "Entre les cachets de Zoolander et les marges du dealer, les deux gagnent pas mal d'argent, l'un en le déclarant, l'autre pas." },
      { q: "Ben Stiller ou un dealer ? \n Vend du rêve", opts: ["Ben Stiller", "Un dealer", "Les deux"], a: 0, ex: "La carte tranche : seul Ben Stiller vend du rêve, le dealer vend autre chose, et les deux ne sont pas acceptés, désolé." },
      { q: "Ben Stiller ou un dealer ? \n Ne file pas son numéro à n'importe qui", opts: ["Ben Stiller", "Un dealer", "Les deux"], a: 2, ex: "Star ou dealer, personne ne file son numéro à n'importe qui : la discrétion est la première des vertus." },
      { q: "Vivant ou mort ? \n Le latin", opts: ["Vivant", "Mort", "Les deux"], a: 1, ex: "Le latin est une langue morte, sauf au Vatican et dans les remèdes de grand-mère." },
      { q: "Vivant ou mort ? \n Le breton", opts: ["Vivant", "Mort", "Les deux"], a: 0, ex: "Le breton est bien vivant, porté par les écoles Diwan et les festoù-noz." },
      { q: "Vivant ou mort ? \n La tektonik", opts: ["Vivant", "Mort", "Les deux"], a: 1, ex: "La tektonik a dansé sa dernière danse vers 2010 : officiellement morte, comme le latin." },
      { q: "Vivant ou mort ? \n Un zombie", opts: ["Vivant", "Mort", "Les deux"], a: 2, ex: "Le zombie est mort et vivant à la fois : le seul statut vraiment ambigu de la liste." },
      { q: "Sébastien Loeb ou un lobe d'oreille ? \n A percé", opts: ["Sébastien Loeb", "Un lobe d'oreille", "Les deux"], a: 0, ex: "Loeb a percé en rallye au début des années 2000 ; le lobe d'oreille, lui, se fait percer chez le bijoutier." },
      { q: "Sébastien Loeb ou un lobe d'oreille ? \n Est tout doux", opts: ["Sébastien Loeb", "Un lobe d'oreille", "Les deux"], a: 1, ex: "Le lobe d'oreille est tout doux ; Loeb, lui, est tout titres, les deux acceptés si vous le connaissez personnellement, dit la carte." },
      { q: "Mister T ou Mister V ? \n A des disques de platine", opts: ["Mister T", "Mister V", "Les deux"], a: 1, ex: "Mister V a rempli les salles et les charts avec ses albums rap ; Mister T, lui, a surtout platine le mohawk." },
      { q: "Mister T ou Mister V ? \n Est bling bling", opts: ["Mister T", "Mister V", "Les deux"], a: 0, ex: "Mister T portait des chaînes en or dans l'Agence tous risques : le bling bling avant l'heure." },
      { q: "Brad Pitt ou un pitbull ? \n A joué dans Inglourious Basterds", opts: ["Brad Pitt", "Un pitbull", "Les deux"], a: 0, ex: "Brad Pitt a chassé les nazis dans Inglourious Basterds de Tarantino ; le pitbull, lui, chasse la balle." },
      { q: "Brad Pitt ou un pitbull ? \n Te fait la bise quand tu rentres le soir", opts: ["Brad Pitt", "Un pitbull", "Les deux"], a: 1, ex: "Le pitbull fait la bise quand tu rentres le soir ; Brad Pitt, lui, n'est pas encore passé, on continue d'attendre." },
      { q: "La quiche lorraine ou la musique ? \n La quiche lorraine", opts: ["La musique", "La quiche lorraine", "Les deux"], a: 1, ex: "La carte tranche : la quiche lorraine, ça se fête pas, ça se mange, de préférence tiède avec une salade." },
      { q: "Le Titanic ou Alain Juppé ? \n Il commence à être sérieusement rouillé", opts: ["Le Titanic", "Alain Juppé", "Les deux"], a: 0, ex: "Épave à 3 800 m de fond, le Titanic rouille sérieusement ; Juppé, lui, a fini maire de Bordeaux, en plutôt bon état." },
      { q: "Le Titanic ou Alain Juppé ? \n Il est plutôt à tribord", opts: ["Le Titanic", "Alain Juppé", "Les deux"], a: 1, ex: "La carte place Juppé à tribord, ancré à droite de la politique française ; le Titanic, lui, a été heurté à tribord." },
      { q: "Le Titanic ou Alain Juppé ? \n S'est pris un iceberg en pleine gueule en 1912", opts: ["Le Titanic", "Alain Juppé", "Les deux"], a: 0, ex: "15 avril 1912 : l'iceberg a eu le dernier mot ; Fillon a joué l'iceberg de Juppé en 2016." },
      { q: "Angelina Jolie ou un enjoliveur ? \n A beaucoup tourné", opts: ["Angelina Jolie", "Un enjoliveur", "Les deux"], a: 2, ex: "Angelina Jolie a tourné dans des dizaines de films ; l'enjoliveur tourne à chaque trajet, sans jamais quitter la roue." },
      { q: "Angelina Jolie ou un enjoliveur ? \n Est tatouée", opts: ["Angelina Jolie", "Un enjoliveur", "Les deux"], a: 0, ex: "Angelina Jolie arbore une dizaine de tatouages ; l'enjoliveur, lui, se contente des logos du concessionnaire." },
      { q: "Angelina Jolie ou un enjoliveur ? \n Est la star au salon du tuning de Maubeuge", opts: ["Angelina Jolie", "Un enjoliveur", "Les deux"], a: 1, ex: "Au salon du tuning de Maubeuge, la star c'est l'enjoliveur chromé ; Angelina Jolie y est rarement annoncée." },
      { q: "Carla Bruni ou un brownie ? \n Peut manger l'autre", opts: ["Carla Bruni", "Un brownie", "Les deux"], a: 0, ex: "Carla Bruni peut manger un brownie ; l'inverse serait scientifiquement compliqué." },
      { q: "Carla Bruni ou un brownie ? \n Est riche en magnésium", opts: ["Carla Bruni", "Un brownie", "Les deux"], a: 1, ex: "Le chocolat du brownie est riche en magnésium ; Carla Bruni, elle, est riche tout court." },
      { q: "Carla Bruni ou un brownie ? \n 400 calories la part", opts: ["Carla Bruni", "Un brownie", "Les deux"], a: 1, ex: "Quelqu'un m'a dit que le brownie, c'est 400 calories la part ; Carla Bruni, elle, a chanté le reste." },
      { q: "Brigitte Bardot ou la Tour Eiffel ? \n On peut l'allumer de toutes les couleurs", opts: ["Brigitte Bardot", "La Tour Eiffel", "Les deux"], a: 1, ex: "La Tour Eiffel s'illumine de toutes les couleurs pour chaque cause ; Bardot, elle, se contente du blond." },
      { q: "Brigitte Bardot ou la Tour Eiffel ? \n On l'a déjà vue en Harley-Davidson", opts: ["Brigitte Bardot", "La Tour Eiffel", "Les deux"], a: 0, ex: "Brigitte Bardot a posé en Harley-Davidson dans les années 60 ; la Tour Eiffel reste fidèle à ses propres pieds de fer." },
      { q: "Brigitte Bardot ou la Tour Eiffel ? \n On l'a vue dans plein de films", opts: ["Brigitte Bardot", "La Tour Eiffel", "Les deux"], a: 0, ex: "Bardot a tourné dans plus de 40 films ; la Tour Eiffel y fait des caméos depuis la naissance du cinéma." },
      { q: "Superman ou Spiderman ? \n A une cape", opts: ["Superman", "Spiderman", "Les deux"], a: 0, ex: "Superman porte la cape rouge classique ; Spiderman, lui, se contente de son costume moulant, pas de tissu au vent." },
      { q: "Flash ou Thor ? \n A une cape", opts: ["Flash", "Thor", "Les deux"], a: 1, ex: "Thor a sa cape, Flash court trop vite pour s'encombrer d'un tissu." },
      { q: "Superdupont ou Spiderman ? \n A une cape", opts: ["Superdupont", "Spiderman", "Les deux"], a: 0, ex: "Superdupont, le super-héros français à béret et marinière, porte une petite cape ; Spiderman, lui, s'en passe très bien." },
      { q: "Un ange de la téléréalité ou un chroniqueur de TPMP ? \n Fait des sorties rémunérées en boîte de nuit en attendant", opts: ["Un ange de la téléréalité", "Un chroniqueur de TPMP", "Les deux"], a: 2, ex: "Sorties de boîte rémunérées en attendant mieux : le business model est identique, seul le fond sonore change." },
      { q: "La PMA ou le PMU ? \n Peut se faire au bistrot du coin", opts: ["La PMA", "Le PMU", "Les deux"], a: 1, ex: "Le PMU se joue au bistrot du coin devant une pression ; la PMA, elle, se passe plutôt à l'hôpital." },
      { q: "La PMA ou le PMU ? \n Est très encadré par la loi", opts: ["La PMA", "Le PMU", "Les deux"], a: 2, ex: "La loi encadre la PMA comme le pari mutuel : dans les deux cas, il y a des conditions à remplir avant de valider le ticket." },
      { q: "Spinoza ou un hand spinner ? \n On en parle à l'école", opts: ["Spinoza", "Un hand spinner", "Les deux"], a: 2, ex: "On parle de Spinoza en philosophie et du hand spinner en cour de récré, jusqu'à sa confiscation : les deux ont fait l'école buissonnière." },
      { q: "Spinoza ou un hand spinner ? \n Est plus facile à maîtriser que l'autre", opts: ["Spinoza", "Un hand spinner", "Les deux"], a: 1, ex: "Le hand spinner se maîtrise en une rotation ; Spinoza, lui, demande des années de lecture, et encore." },
      { q: "Une soirée romantique ou une soirée dans la Rome antique ? \n Tu y vas en sandalettes", opts: ["Une soirée romantique", "La Rome antique", "Les deux"], a: 2, ex: "Sandalettes en été pour le dîner romantique comme pour les banquets romains : la carte accepte les deux si c'est l'été." },
      { q: "Une soirée romantique ou une soirée dans la Rome antique ? \n Avant d'y aller, tu prends un bain avec des gens que tu ne connais pas", opts: ["Une soirée romantique", "La Rome antique", "Les deux"], a: 1, ex: "Dans la Rome antique, on se baignait collectivement aux thermes avant le banquet ; pour le dîner romantique, la douche est solitaire." },
      { q: "Une soirée romantique ou une soirée dans la Rome antique ? \n Tu es souvent interrompu par un gars qui te vend des roses", opts: ["Une soirée romantique", "La Rome antique", "Les deux"], a: 0, ex: "Au restaurant romantique, le vendeur de roses frappe toujours au mauvais moment ; à Rome, on lui aurait acheté tout le panier." },
      { q: "Une soirée romantique ou une soirée dans la Rome antique ? \n Tu te couches pas tard, course de chars à 7 du mat", opts: ["Une soirée romantique", "La Rome antique", "Les deux"], a: 1, ex: "Le lendemain d'un banquet romain, la course de chars est à 7 heures ; après une soirée romantique, on se couche tard pour d'autres raisons." },
      { q: "Jean-Pierre Foucault ou le Fouquet's ? \n A vu le jour en 1947", opts: ["Jean-Pierre Foucault", "Le Fouquet's", "Les deux"], a: 0, ex: "Jean-Pierre Foucault est né en 1947 ; le Fouquet's a ouvert ses portes en 1899, bien avant Miss France." },
      { q: "Jean-Pierre Foucault ou le Fouquet's ? \n Est un habitué des César", opts: ["Jean-Pierre Foucault", "Le Fouquet's", "Les deux"], a: 1, ex: "La soirée des César se termine traditionnellement au Fouquet's ; Foucault, lui, préfère les tournages de Miss France." },
      { q: "Jean-Pierre Foucault ou le Fouquet's ? \n Est un habitué des Miss", opts: ["Jean-Pierre Foucault", "Le Fouquet's", "Les deux"], a: 0, ex: "Foucault a présenté Miss France pendant des années ; au Fouquet's, les Miss dînent, elles ne défilent pas." },
      { q: "Jean-Pierre Foucault ou le Fouquet's ? \n C'est mon dernier mot Jean-Pierre", opts: ["Jean-Pierre Foucault", "Le Fouquet's", "Les deux"], a: 0, ex: "C'est mon dernier mot, Jean-Pierre : la phrase culte de Question pour un champion, l'émission de Foucault." },
      { q: "Doc Gynéco ou Doctissimo ? \n C'est un rappeur", opts: ["Doc Gynéco", "Doctissimo", "Les deux"], a: 0, ex: "Doc Gynéco est un rappeur de la Ciotat ; Doctissimo est un site qui rappe surtout qu'il faut consulter." },
      { q: "Doc Gynéco ou Doctissimo ? \n Dit parfois des conneries", opts: ["Doc Gynéco", "Doctissimo", "Les deux"], a: 2, ex: "Entre les forums de Doctissimo et les interviews de Doc Gynéco, les deux disent parfois des conneries, la carte assume." },
      { q: "Doc Gynéco ou Doctissimo ? \n A côtoyé Christine Angot", opts: ["Doc Gynéco", "Doctissimo", "Les deux"], a: 0, ex: "Doc Gynéco a côtoyé Christine Angot à la télé ; Doctissimo la cite plutôt dans ses articles." },
      { q: "Doc Gynéco ou Doctissimo ? \n N'a pas son diplôme de gynécologie", opts: ["Doc Gynéco", "Doctissimo", "Les deux"], a: 2, ex: "Ni Doc Gynéco ni Doctissimo n'ont de diplôme de gynécologie : pour un vrai diagnostic, passez voir un vrai médecin." },
      { q: "Iggy Pop ou des Miel Pops ? \n Souffle au miel", opts: ["Iggy Pop", "Des Miel Pops", "Les deux"], a: 1, ex: "Les Miel Pops soufflent au miel dans le lait ; Iggy Pop, lui, souffle plutôt sur les scènes depuis The Stooges." },
      { q: "Iggy Pop ou des Miel Pops ? \n Un peu sec", opts: ["Iggy Pop", "Des Miel Pops", "Les deux"], a: 2, ex: "Sans lait, les Miel Pops sont un peu secs ; sans guitare, Iggy aussi, mais les deux restent des légendes du petit déjeuner." },
      { q: "Iggy Pop ou des Miel Pops ? \n Ressemble à une crotte de lapin mais jaune", opts: ["Iggy Pop", "Des Miel Pops", "Les deux"], a: 1, ex: "La carte décrit le Miel Pop comme une crotte de lapin jaune ; Iggy Pop, torse nu depuis 1969, n'a jamais porté ce costume." },
      { q: "Björn Borg ou un cyborg ? \n Est né en 1956", opts: ["Björn Borg", "Un cyborg", "Les deux"], a: 0, ex: "Björn Borg est né en 1956 à Stockholm ; le terme cyborg est né dans les années 60, donc plus jeune que le champion." },
      { q: "Björn Borg ou un cyborg ? \n Un coup droit d'enfer", opts: ["Björn Borg", "Un cyborg", "Les deux"], a: 0, ex: "Le coup droit de Borg a fait plier Connors et McEnroe ; le cyborg, lui, préfère les poings augmentés." },
      { q: "Björn Borg ou un cyborg ? \n Terminator", opts: ["Björn Borg", "Un cyborg", "Les deux"], a: 1, ex: "Le Terminator est le cyborg le plus célèbre du cinéma ; Björn Borg, lui, était juste imbattable, ce qui est presque pareil." },
      { q: "Jean-Pierre Pernaut ou le Père Noël ? \n Beaucoup de gens se déguisent en lui", opts: ["Jean-Pierre Pernaut", "Le Père Noël", "Les deux"], a: 1, ex: "Chaque décembre, des milliers de personnes se déguisent en Père Noël ; se déguiser en Pernaut demande juste une veste et le sourire du 13 heures." },
      { q: "Jean-Pierre Pernaut ou le Père Noël ? \n Jacques Legros le remplace de temps en temps", opts: ["Jean-Pierre Pernaut", "Le Père Noël", "Les deux"], a: 0, ex: "Jacques Legros remplaçait Pernaut dans le 13 heures ; le Père Noël, lui, n'a pas de joker, il travaille le 24." },
      { q: "Jean-Pierre Pernaut ou le Père Noël ? \n Est en couple avec Miss France 87", opts: ["Jean-Pierre Pernaut", "Le Père Noël", "Les deux"], a: 0, ex: "Jean-Pierre Pernaut a partagé la vie de Nathalie Marquay, Miss France 1987 ; le Père Noël, lui, est resté avec Mère Noël." },
      { q: "Une MILF ou une moufle ? \n Accepté au Scrabble", opts: ["Une MILF", "Une moufle", "Les deux"], a: 1, ex: "La carte est formelle : c'est la moufle qui est acceptée au Scrabble, l'autre mot dépend du dictionnaire et du dîner." },
      { q: "Une MILF ou une moufle ? \n Pour certaines personnes, c'est un fantasme", opts: ["Une MILF", "Une moufle", "Les deux"], a: 2, ex: "Pour certaines personnes, les deux sont un fantasme, nous ne sommes pas là pour juger, dit la carte." },
      { q: "Une MILF ou une moufle ? \n Il y a de la laine ou de la fourrure dedans", opts: ["Une MILF", "Une moufle", "Les deux"], a: 1, ex: "La moufle contient de la laine ou de la fourrure ; pour l'autre, la carte refuse de répondre, faut pas déconner non plus." },
      { q: "Une MILF ou une moufle ? \n Difficile d'écrire un texto quand tu as la main dedans", opts: ["Une MILF", "Une moufle", "Les deux"], a: 1, ex: "Écrire un texto avec la main dans la moufle est presque impossible ; avec l'autre main dedans, c'est un autre débat." },
      { q: "Morgan Freeman ou un Freedent ? \n Te donne meilleure haleine", opts: ["Morgan Freeman", "Un Freedent", "Les deux"], a: 1, ex: "Le Freedent donne meilleure haleine ; Morgan Freeman, lui, donne plutôt de la voix, celle des documentaires." },
      { q: "Morgan Freeman ou un Freedent ? \n Ne se mange pas", opts: ["Morgan Freeman", "Un Freedent", "Les deux"], a: 2, ex: "Un Freedent se mâche mais ne se mange pas, et Morgan Freeman ne se mange pas non plus : les deux sont acceptés, dit la carte." },
      { q: "Morgan Freeman ou un Freedent ? \n Est plus vieux que l'autre", opts: ["Morgan Freeman", "Un Freedent", "Les deux"], a: 0, ex: "Né en 1937, Morgan Freeman est plus vieux que le Freedent, lancé en 1975." },
      { q: "Morgan Freeman ou un Freedent ? \n N'aime pas Hollywood", opts: ["Morgan Freeman", "Un Freedent", "Les deux"], a: 1, ex: "Le Freedent n'aime pas Hollywood, en concurrence avec le Hollywood Chewing Gum ; Morgan Freeman, lui, y a fait carrière." },
      { q: "Une sole ou une pieuvre ? \n C'est un poisson", opts: ["Une sole", "Une pieuvre", "Les deux"], a: 0, ex: "La sole est un poisson plat ; la pieuvre est un mollusque, huit bras et pas une arête." },
      { q: "Une sole ou une pieuvre ? \n Ne peut pas marcher sur terre", opts: ["Une sole", "Une pieuvre", "Les deux"], a: 2, ex: "Ni la sole ni la pieuvre ne marchent sur terre, dit la carte, même si la pieuvre s'aventure parfois sur les rochers." },
      { q: "Une sole ou une pieuvre ? \n Vit plus longtemps que l'autre", opts: ["Une sole", "Une pieuvre", "Les deux"], a: 0, ex: "La sole peut vivre une vingtaine d'années ; la pieuvre, elle, vit rarement plus de trois ans, la carte dit entre 6 mois et 5 ans." },
      { q: "Le french bashing ou Alain Bashung ? \n Est chanteur", opts: ["Le french bashing", "Alain Bashung", "Les deux"], a: 1, ex: "Alain Bashung est chanteur ; le french bashing, lui, ne sait que critiquer, sans même sortir un album." },
      { q: "Le french bashing ou Alain Bashung ? \n Est trop américain", opts: ["Le french bashing", "Alain Bashung", "Les deux"], a: 0, ex: "Le french bashing est une spécialité américaine de moquerie de la France ; Bashung, lui, était trop français pour ça." },
      { q: "Le french bashing ou Alain Bashung ? \n N'a vraiment aucun rapport avec l'autre", opts: ["Le french bashing", "Alain Bashung", "Les deux"], a: 2, ex: "La carte le concède : les deux n'ont vraiment aucun rapport, mais ça n'a jamais empêché un bon duel." },
      { q: "Robin des Bois ou les Robins des Bois ? \n Est plus connu que l'autre", opts: ["Robin des Bois", "Les Robins des Bois", "Les deux"], a: 0, ex: "Robin des Bois est connu depuis le Moyen Âge ; les Robins des Bois, depuis La Cité de la peur, ce qui est presque aussi vieux pour certains spectateurs." },
      { q: "Robin des Bois ou les Robins des Bois ? \n Montre plus son cul que l'autre", opts: ["Robin des Bois", "Les Robins des Bois", "Les deux"], a: 1, ex: "Entre les sketchs et La Cité de la peur, les Robins des Bois montrent plus leur cul ; Robin, lui, restait en collants verts." },
      { q: "Robin des Bois ou les Robins des Bois ? \n A vraiment existé", opts: ["Robin des Bois", "Les Robins des Bois", "Les deux"], a: 1, ex: "La carte tranche : les Robins des Bois ont vraiment existé, Robin des Bois reste entre la légende et l'histoire." },
      { q: "Thomas Pesquet ou Brioche Pasquier ? \n Est né à Rouen", opts: ["Thomas Pesquet", "Brioche Pasquier", "Les deux"], a: 0, ex: "Thomas Pesquet est né à Rouen ; la boulangerie Pasquier a poussé en Anjou, à côté des brioches." },
      { q: "Thomas Pesquet ou Brioche Pasquier ? \n A voyagé dans l'espace", opts: ["Thomas Pesquet", "Brioche Pasquier", "Les deux"], a: 0, ex: "Pesquet a passé six mois à bord de l'ISS ; la brioche Pasquier voyage surtout dans les sacs de goûter." },
      { q: "Thomas Pesquet ou Brioche Pasquier ? \n S'est diversifié dans la biscotte", opts: ["Thomas Pesquet", "Brioche Pasquier", "Les deux"], a: 1, ex: "Brioche Pasquier s'est diversifié dans la biscotte et les viennoiseries ; Pesquet, lui, s'est diversifié dans la musique et les photos de la Terre." },
      { q: "Thomas Pesquet ou Brioche Pasquier ? \n Est passé sur toutes les chaînes TV", opts: ["Thomas Pesquet", "Brioche Pasquier", "Les deux"], a: 2, ex: "Entre le journal de 13 heures et les retransmissions de l'ISS, les deux sont passés sur toutes les chaînes TV." },
      { q: "Carrie Fisher ou Fisher-Price ? \n Star Wars", opts: ["Carrie Fisher", "Fisher-Price", "Les deux"], a: 0, ex: "Carrie Fisher a incarné la princesse Leia dans Star Wars ; Fisher-Price, lui, vend des jouets, mais pas de sabres laser officiels, dit la carte." },
      { q: "Carrie Fisher ou Fisher-Price ? \n Né en 1930", opts: ["Carrie Fisher", "Fisher-Price", "Les deux"], a: 1, ex: "Fisher-Price a été fondé en 1930 ; Carrie Fisher est née en 1956, une génération de jouets plus tard." },
      { q: "Carrie Fisher ou Fisher-Price ? \n Est parti trop tôt", opts: ["Carrie Fisher", "Fisher-Price", "Les deux"], a: 0, ex: "Carrie Fisher nous a quittés en 2016, bien trop tôt ; Fisher-Price, lui, éveille encore les enfants, c'est leur slogan." },
      { q: "Carrie Fisher ou Fisher-Price ? \n A élevé beaucoup d'enfants", opts: ["Carrie Fisher", "Fisher-Price", "Les deux"], a: 1, ex: "Fisher-Price a éveillé des millions d'enfants ; Carrie Fisher, elle, a surtout élevé le niveau des répliques de Star Wars." },
      { q: "Jules Verne ou Stéphane Bern ? \n Est né à Nantes", opts: ["Jules Verne", "Stéphane Bern", "Les deux"], a: 0, ex: "Jules Verne est né à Nantes en 1828, et sa maison est devenue musée ; Stéphane Bern est né en 1963 à Lunéville, un siècle plus tard et à l'est." },
      { q: "Jules Verne ou Stéphane Bern ? \n Le Comte de Chambord", opts: ["Jules Verne", "Stéphane Bern", "Les deux"], a: 1, ex: "Stéphane Bern, spécialiste des têtes couronnées, s'intéresse de près au Comte de Chambord ; Jules Verne, lui, préférait les îles mystérieuses." }
   ];
   /* Fournée manuscrite n°17 (duels Sel ou poivre) — cartes 12 à 27 du jeu. */
   const SEL_PEPPER17 = [
      { q: "Alain Souchon ou un sushi ? \n De son vrai nom Alain Kienast", opts: ["Alain Souchon", "Un sushi", "Les deux"], a: 0, ex: "Alain Souchon, né à Casablanca en 1944, porte le nom de Kienast côté allemand ; le sushi, lui, reste fidèle à ses origines japonaises." },
      { q: "Alain Souchon ou un sushi ? \n Est cul et chemise avec Laurent Voulzy", opts: ["Alain Souchon", "Un sushi", "Les deux"], a: 0, ex: "Alain Souchon et Laurent Voulzy sont cul et chemise depuis des décennies de duo ; le sushi, lui, l'est avec le wasabi." },
      { q: "Alain Souchon ou un sushi ? \n Est cul et chemise avec le wasabi", opts: ["Alain Souchon", "Un sushi", "Les deux"], a: 1, ex: "Le sushi ne se conçoit pas sans wasabi ; Souchon, lui, l'est avec Voulzy, et la carte accepte les deux si vous êtes de l'école HP." },
      { q: "DSK ou KFC ? \n Il y a de la cuisse", opts: ["DSK", "KFC", "Les deux"], a: 2, ex: "Il y a de la cuisse chez KFC, et la carte en trouve aussi chez DSK : les deux sont acceptés, faute de mieux." },
      { q: "DSK ou KFC ? \n 4 sauces au choix", opts: ["DSK", "KFC", "Les deux"], a: 1, ex: "KFC propose ses quatre sauces au choix ; la carte n'en compte pas autant chez DSK." },
      { q: "DSK ou KFC ? \n Tac, tac, rapide", opts: ["DSK", "KFC", "Les deux"], a: 2, ex: "Tac, tac, rapide : les deux, dit la carte, le clavier de DSK comme le drive de KFC." },
      { q: "DSK ou KFC ? \n Né en 1939", opts: ["DSK", "KFC", "Les deux"], a: 1, ex: "La carte fait naître KFC en 1939 et DSK en 1948 : dans les deux cas, ça fait des décennies de service." },
      { q: "Féminin ou masculin ? \n Agogée", opts: ["Féminin", "Masculin", "Les deux"], a: 1, ex: "Une agogée est bien du masculin ; la carte commence fort en grammaire." },
      { q: "Féminin ou masculin ? \n Grille", opts: ["Féminin", "Masculin", "Les deux"], a: 0, ex: "Une grille est féminin ; on dit une grille, même quand elle coince." },
      { q: "Féminin ou masculin ? \n Voile", opts: ["Féminin", "Masculin", "Les deux"], a: 2, ex: "Un voile sur la tête, une voile sur le bateau : les deux genres, selon le tissu et le vent." },
      { q: "Féminin ou masculin ? \n Gène", opts: ["Féminin", "Masculin", "Les deux"], a: 1, ex: "Un gène est masculin ; la gêne, avec un accent, est féminin, et la carte joue avec les deux." },
      { q: "Féminin ou masculin ? \n Jean-Luc Godard", opts: ["Féminin", "Masculin", "Les deux"], a: 1, ex: "Masculin, le film de Godard ; sauf que Masculin féminin existe aussi, la carte accepte les deux, avec Jean-Pierre Léaud et Chantal Goya." },
      { q: "Jacques ou Michel ? \n Canapé rouge", opts: ["Jacques", "Michel", "Les deux"], a: 1, ex: "Michel Drucker et son canapé rouge de Vivement dimanche ; la carte accepte les deux si on ne regarde pas les mêmes soirs, merci Alain." },
      { q: "Jacques ou Michel ? \n C'est une femme de Président Américain", opts: ["Jacques", "Michel", "Les deux"], a: 2, ex: "Micheline Obama et Jacques Kennedy : la carte invente deux premières dames pour valider les deux." },
      { q: "Jacques ou Michel ? \n Un film de Tarantino", opts: ["Jacques", "Michel", "Les deux"], a: 0, ex: "Jackie Brown, le film de Tarantino, répond au prénom Jacques ; Michel, lui, n'a pas encore été casté." },
      { q: "Jacques ou Michel ? \n Un médecin qui fait des blagues de cul", opts: ["Jacques", "Michel", "Les deux"], a: 1, ex: "Michel Cymes fait des blagues de cul entre deux conseils de santé ; Jacques, lui, reste sérieux, même aux urgences." },
      { q: "Jacques ou Michel ? \n Audiard", opts: ["Jacques", "Michel", "Les deux"], a: 1, ex: "Michel Audiard, le dialoguiste culte ; la carte refuse les deux : personne n'appelle Jacques Audiard, son fils, Jacky, c'est Marine Foïs qui nous l'a dit." },
      { q: "Donald Trump ou une Ronde de Nuit ? \n Est à la Maison Blanche", opts: ["Donald Trump", "Une Ronde de Nuit", "Les deux"], a: 0, ex: "Donald Trump a vécu à la Maison Blanche ; la Ronde de nuit, elle, habite au Rijksmuseum d'Amsterdam." },
      { q: "Père Noël ou Père Fouras ? \n Offre des énigmes", opts: ["Père Noël", "Père Fouras", "Les deux"], a: 2, ex: "Le Père Fouras offre des énigmes dans Fort Boyard ; le Père Noël, lui, offre des jeux à base d'énigmes, ou est lui-même une énigme, dit la carte." },
      { q: "Père Noël ou Père Fouras ? \n Il a un compte Twitter", opts: ["Père Noël", "Père Fouras", "Les deux"], a: 2, ex: "Le Père Noël a son compte Twitter et le Père Fouras énigme encore sur les réseaux : les deux twittent." },
      { q: "Père Noël ou Père Fouras ? \n Il a une vraie barbe", opts: ["Père Noël", "Père Fouras", "Les deux"], a: 0, ex: "Le Père Noël porte une vraie barbe blanche ; le Père Fouras, lui, arbore une barbe de scène et des cheveux qui ont vu passer les saisons." },
      { q: "Père Noël ou Père Fouras ? \n Il a son permis traîneau", opts: ["Père Noël", "Père Fouras", "Les deux"], a: 0, ex: "Le Père Noël conduit son traîneau avec le permis adéquat ; le Père Fouras, lui, ne quitte jamais sa salle de garde." },
      { q: "Père Noël ou Père Fouras ? \n Icône des gens de petite taille", opts: ["Père Noël", "Père Fouras", "Les deux"], a: 2, ex: "Icônes des gens de petite taille : les lutins pour le Père Noël, les candidats qui gravissent enfin son échelle pour le Père Fouras." },
      { q: "Biolay ou le Lait Bio ? \n C'est pas le top pour s'ambiancer en soirée", opts: ["Biolay", "Le Lait Bio", "Les deux"], a: 2, ex: "Ni Biolay ni le lait bio ne mettent le feu en soirée : la carte valide les deux sans hésiter." },
      { q: "Biolay ou le Lait Bio ? \n Passe très bien avec des Chocapic", opts: ["Biolay", "Le Lait Bio", "Les deux"], a: 1, ex: "Le lait bio passe très bien avec des Chocapic ; Biolay, lui, passe plutôt en première partie de concert." },
      { q: "Biolay ou le Lait Bio ? \n Se balade au trombone", opts: ["Biolay", "Le Lait Bio", "Les deux"], a: 0, ex: "Biolay se balade au trombone, prix du conservatoire ; le lait bio, lui, se balade en camion frigorifique." },
      { q: "Biolay ou le Lait Bio ? \n On l'a vu au Casino", opts: ["Biolay", "Le Lait Bio", "Les deux"], a: 2, ex: "Biolay au Casino de Paris en 2013, le lait bio chez Casino : les deux ont fait Casino, dit la carte." },
      { q: "Biolay ou le Lait Bio ? \n A un goût de lait finalement", opts: ["Biolay", "Le Lait Bio", "Les deux"], a: 1, ex: "Le lait bio a un goût de lait, finalement ; Biolay accepté venant de quelqu'un qui l'a vraiment goûté, ce qui n'est le cas de personne dans cette pièce, dit la carte." },
      { q: "Didier ou Deschamps ? \n C'est un chien au départ", opts: ["Didier", "Deschamps", "Les deux"], a: 0, ex: "Didier est un chien au départ, dit la carte ; Deschamps, lui, est un champion du monde, ce qui n'est pas franchement incompatible." },
      { q: "Didier ou Deschamps ? \n Numéro 7 et capitaine", opts: ["Didier", "Deschamps", "Les deux"], a: 1, ex: "Didier Deschamps, numéro 7 et capitaine de la France championne du monde 1998." },
      { q: "Didier ou Deschamps ? \n A joué contre le PSG", opts: ["Didier", "Deschamps", "Les deux"], a: 2, ex: "Didier comme Deschamps ont joué contre le PSG : la carte valide les deux." },
      { q: "Didier ou Deschamps ? \n Adore son concubin", opts: ["Didier", "Deschamps", "Les deux"], a: 0, ex: "Didier adore son concubin ; Deschamps, lui, adore plutôt son staff, et la carte reste discrète sur la suite." },
      { q: "Didier ou Deschamps ? \n Adore Guy Stephen", opts: ["Didier", "Deschamps", "Les deux"], a: 1, ex: "Guy Stéphan, l'adjoint historique de Didier Deschamps en équipe de France : admiration réciproque, dit la carte." },
      { q: "Erdogan ou Hulk Hogan ? \n Joue dans Rocky 3", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 1, ex: "Hulk Hogan a joué Thunderlips dans Rocky 3 face à Stallone ; Erdogan, lui, joue plutôt dans les sommets de l'OTAN." },
      { q: "Erdogan ou Hulk Hogan ? \n Il a un nom de chaussures", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 1, ex: "Hogan, c'est aussi une marque de chaussures ; les deux acceptés si quelqu'un répond Mr Degun, comme notre candidat Bruno, dit la carte." },
      { q: "Erdogan ou Hulk Hogan ? \n Il est fort comme un Turc", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 2, ex: "Fort comme un Turc : Erdogan l'est par nationalité, Hulk Hogan par les haltères, la carte accepte les deux." },
      { q: "Erdogan ou Hulk Hogan ? \n En slip, c'est pire ce que c'était", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 2, ex: "En slip, c'est pire ce que c'était, pour l'un comme pour l'autre : la carte signe là sa plus grande cruauté." },
      { q: "Poutine ou poutine ? \n Il y a de la sauce brune dedans", opts: ["Poutine", "La poutine", "Les deux"], a: 1, ex: "Il y a de la sauce brune dans la poutine québécoise ; Vladimir Poutine, lui, préfère les discours sans sauce." },
      { q: "Poutine ou poutine ? \n Né dans les années 50", opts: ["Poutine", "La poutine", "Les deux"], a: 2, ex: "La poutine est née vraisemblablement à la fin des années 50 au Québec ; Vladimir Poutine, officiellement le 7 octobre 1952 à Leningrad, aujourd'hui Saint-Pétersbourg." },
      { q: "Poutine ou poutine ? \n A été servi à la Maison Blanche", opts: ["Poutine", "La poutine", "Les deux"], a: 1, ex: "La poutine a été servie à la Maison Blanche au dîner entre Barack Obama et Justin Trudeau en 2016 ; Vladimir, lui, n'y a jamais été invité." },
      { q: "Poutine ou poutine ? \n Ne plaît pas à tout le monde", opts: ["Poutine", "La poutine", "Les deux"], a: 2, ex: "Ni la poutine ni Poutine ne plaisent à tout le monde : la carte valide les deux, avec prudence." },
      { q: "Poutine ou poutine ? \n Un poil autoritaire", opts: ["Poutine", "La poutine", "Les deux"], a: 0, ex: "Un poil autoritaire, dit la carte : c'est Vladimir ; la poutine, elle, ne donne pas d'ordres, elle rassasie." },
      { q: "Maître Gims ou Maître Yoda ? \n Fait des alliances avec Vitaa", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 0, ex: "Maître Gims a fait alliance avec Vitaa pour leurs duos ; Maître Yoda, lui, s'allie plutôt avec la Force." },
      { q: "Maître Gims ou Maître Yoda ? \n Prononce ses phrases à l'envers", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 1, ex: "Maître Yoda prononce ses phrases à l'envers ; Maître Gims, lui, les met juste en majuscules." },
      { q: "Donald Trump ou une Ronde de Nuit ? \n Est dans l\x27est", opts: ["Donald Trump", "Une Ronde de Nuit", "Les deux"], a: 2, ex: "La Ronde de nuit trône dans l\x27aile est du Rijksmuseum, et la carte accepte les deux si vous pensez que Donald Trump est dans l\x27est, géopolitiquement parlant." },
      { q: "Maître Gims ou Maître Yoda ? \n A une villa à Marrakech", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 0, ex: "Maître Gims possède une villa à Marrakech ; Maître Yoda, lui, se contente d'une cabane sur une planète du système Dagobah." }
   ];
   /* Fournée manuscrite n°18 (duels Sel ou poivre) — toutes les propositions restantes des cartes 12 à 27. */
   const SEL_PEPPER18 = [
      { q: "Chef d'œuvre ou Faut Que Je Rebosse ? \n Une création E.T.", opts: ["Chef d'œuvre", "Faut que je rebosse", "Les deux"], a: 0, ex: "E.T. de Spielberg, création universellement saluée : chef d'œuvre, pas de débat." },
      { q: "Chef d'œuvre ou Faut Que Je Rebosse ? \n Un film : Les Aventures de Rabbi Jacob", opts: ["Chef d'œuvre", "Faut que je rebosse", "Les deux"], a: 0, ex: "Les Aventures de Rabbi Jacob de Gérard Oury, avec Louis de Funès : un classique du cinéma français, chef d'œuvre validé." },
      { q: "Chef d'œuvre ou Faut Que Je Rebosse ? \n Un concierge qui se fait chier décide de buter toute sa famille à la hache", opts: ["Chef d'œuvre", "Faut que je rebosse", "Les deux"], a: 0, ex: "Shining, de Kubrick : la carte tranche pour chef d'œuvre, avec le jeu de mots Faut tuer d'œuvre en prime." },
      { q: "Chef d'œuvre ou Faut Que Je Rebosse ? \n Un restaurateur vegan doit faire équipe avec une langouste", opts: ["Chef d'œuvre", "Faut que je rebosse", "Les deux"], a: 1, ex: "Un restaurateur vegan obligé de faire équipe avec une langouste : la carte classe le pitch dans Faut que tu rebosses." },
      { q: "Stromae ou C'Trop Bien ? \n Plonger ses doigts dans du Slime", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 1, ex: "Plonger ses doigts dans du slime, c'est trop bien, dit la carte ; Stromae, lui, plonge plutôt dans la mélancolie." },
      { q: "Stromae ou C'Trop Bien ? \n Hippodrome", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 2, ex: "Hippodrome : les deux, dit la carte, un mot qui court aussi vite dans les deux catégories." },
      { q: "Stromae ou C'Trop Bien ? \n Formidable", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 0, ex: "Formidable, le titre de Stromae sur l'ivresse et la rupture ; c'est aussi un compliment, mais la carte tranche." },
      { q: "Stromae ou C'Trop Bien ? \n Paul Van Haver", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 0, ex: "Stromae s'appelle Paul Van Haver, un nom choisi pour son anagramme de Maestro." },
      { q: "Stromae ou C'Trop Bien ? \n Gagner au Loto", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 1, ex: "Gagner au loto, c'est trop bien, dit la carte ; Stromae, lui, gagne plutôt des Victoires de la musique." },
      { q: "Stromae ou C'Trop Bien ? \n Pire que ça ce serait la mort", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 0, ex: "Dans Alors on danse, Stromae chante : pire que ça ce serait la mort." },
      { q: "Stromae ou C'Trop Bien ? \n Retourner son oreiller pour avoir le côté froid", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 1, ex: "Retourner son oreiller pour retrouver le côté froid, un des plus grands plaisirs de l'humanité, validé C'Trop Bien." },
      { q: "Stromae ou C'Trop Bien ? \n Un sketch avec Jamel", opts: ["Stromae", "C'Trop Bien", "Les deux"], a: 2, ex: "Stromae et Jamel Debbouze peuvent se croiser en sketch, la carte accepte les deux." },
      { q: "Donald Trump ou une Étoile de Mer ? \n A plusieurs bras", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 1, ex: "L'étoile de mer en a cinq ; Donald Trump, deux, la carte a compté." },
      { q: "Donald Trump ou une Étoile de Mer ? \n Vit à la Maison Blanche", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 0, ex: "Donald Trump a vécu à la Maison Blanche ; l'étoile de mer, elle, vit dans toutes les mers du monde." },
      { q: "Donald Trump ou une Étoile de Mer ? \n Est sous l'eau", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 2, ex: "L'étoile de mer est sous l'eau, et selon l'emploi du temps que la carte a consulté, Trump aussi, politiquement parlant." },
      { q: "Donald Trump ou une Étoile de Mer ? \n Apparaît dans Bob l'éponge", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 1, ex: "Patrick Star, l'étoile de mer de Bob l'éponge, s'appelle Patrick Étoile en français ; Trump, lui, est resté à terre." },
      { q: "Donald Trump ou une Étoile de Mer ? \n Apparaît dans Maman j'ai encore raté l'avion", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 0, ex: "Donald Trump fait un caméo dans Maman j'ai encore raté l'avion 2 ; l'étoile de mer, elle, est restée sous l'eau." },
      { q: "Donald Trump ou une Étoile de Mer ? \n C'est un prédateur", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 2, ex: "L'étoile de mer se nourrit de crustacés et d'oursins ; la carte classe Trump dans les prédateurs aussi, avec une précision qui lui est propre." },
      { q: "Donald Trump ou une Étoile de Mer ? \n S'inquiète du changement climatique", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 1, ex: "L'étoile de mer s'inquiète du changement climatique, son habitat fond ; Trump, non, pas trop, ça va, dit la carte." },
      { q: "Donald Trump ou une Étoile de Mer ? \n Orange et jaune", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 2, ex: "Trump orange de peau et jaune de coiffure, l'étoile de mer orange et jaune des fonds marins : les mêmes couleurs, dit la carte." },
      { q: "Donald Trump ou une Étoile de Mer ? \n N'a ni tête ni cerveau", opts: ["Donald Trump", "Une Étoile de Mer", "Les deux"], a: 1, ex: "L'étoile de mer n'a ni tête ni cerveau ; les 2 pas acceptés, Trump a un cerveau, dérangé mais un cerveau, dit la carte." },
      { q: "Acronyme ou Émission de TV ? \n ADP", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 1, ex: "ADP, c'est L'Amour est dans le Pré, pas l'aéroport de Paris, dit la carte." },
      { q: "Acronyme ou Émission de TV ? \n BDSM", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 0, ex: "BDSM, Bondage Domination Sadomasochisme : catégorie spécialisée, pas une émission de France Télévisions." },
      { q: "Acronyme ou Émission de TV ? \n APOAL, à prononcer à poil", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 1, ex: "A Prendre Ou A Laisser, à prononcer à poil : une émission de TV, pas une catégorie, dit la carte." },
      { q: "Acronyme ou Émission de TV ? \n NSFW", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 0, ex: "NSFW, Not Safe For Work : la carte refuse de commenter, elle ne va pas sur ces sites." },
      { q: "Acronyme ou Émission de TV ? \n LFAUIT, à prononcer elle fuit", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 1, ex: "La France a un incroyable talent, à prononcer elle fuit : une émission de TV, dit la carte." },
      { q: "Acronyme ou Émission de TV ? \n QVEWF", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 1, ex: "Qui Veut Épouser Mon Fils, QVEWF : ça pourrait être les 2, mais c'est bien une émission de TV." },
      { q: "Acronyme ou Émission de TV ? \n UDPP", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 1, ex: "Un Dîner Presque Parfait, UDPP : une émission de TV, et souvent une catastrophe culinaire." },
      { q: "Acronyme ou Émission de TV ? \n BNT", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 0, ex: "BNT, Big Natural Tits : catégorie YouPorn, la carte reste factuelle." },
      { q: "Acronyme ou Émission de TV ? \n TLMSMAD", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 1, ex: "Tout le monde a son mot à dire, TLMSMAD : une émission de TV, avec beaucoup de mots justement." },
      { q: "Acronyme ou Émission de TV ? \n WAM", opts: ["Acronyme YouPorn", "Émission de TV", "Les deux"], a: 2, ex: "WAM, c'est William à Midi à la télé et Wet And Messy ailleurs : les deux, et la carte détourne le regard." },
      { q: "Bescherelle ou Yaourt ? \n Manutruption", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 1, ex: "Manutruption n'existe pas, la manutention a résisté à toutes les tentatives, dit la carte." },
      { q: "Bescherelle ou Yaourt ? \n Cuniculture, l'élevage de lapins domestiques", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "La cuniculture est bien l'élevage des lapins domestiques, le mot existe depuis longtemps." },
      { q: "Bescherelle ou Yaourt ? \n Infarctus", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "L'infarctus existe, malheureusement, et pas seulement au Scrabble." },
      { q: "Bescherelle ou Yaourt ? \n Rioler, rire à moitié", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "Rioler, ancien verbe pour rire à moitié : le Bescherelle valide, l'humour restera à développer." },
      { q: "Bescherelle ou Yaourt ? \n Indéfectable", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "Indéfectable existe : une amitié indéfectable ne se démode pas." },
      { q: "Bescherelle ou Yaourt ? \n Horriblant", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 1, ex: "Horriblant n'existe pas, et c'est moche, dit la carte, qui a failli y croire." },
      { q: "Bescherelle ou Yaourt ? \n Affouer", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "Affouer, ancien mot pour allumer le feu, dit la carte : les ménestrels chantaient allouer le feu, abouer le feu." },
      { q: "Bescherelle ou Yaourt ? \n S'embrumer", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "S'embrumer existe : le temps gris s'en charge gratuitement." },
      { q: "Bescherelle ou Yaourt ? \n Bifidus", opts: ["Bescherelle", "Yaourt", "Les deux"], a: 0, ex: "Le bifidus existe, star des yaourts industriels, ce qui est un joli paradoxe avec la carte." },
      { q: "Mot Russe ou Mot Français ? \n Carburateur en russe veut dire carburateur", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 2, ex: "Carburateur se dit à peu près pareil en russe : les deux, et la voiture roule dans les deux cas." },
      { q: "Mot Russe ou Mot Français ? \n Hippodrome en russe veut dire hippodrome", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 2, ex: "Hippodrome se dit et se comprend pareil en russe : les deux, un rare cas d'amitié linguistique." },
      { q: "Mot Russe ou Mot Français ? \n Gendarme en russe veut dire gendarme", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 2, ex: "Gendarme se dit gendarme en russe aussi, dit la carte : les deux, et personne ne s'en plaint." },
      { q: "Mot Russe ou Mot Français ? \n Gérard Depardieu en russe veut dire Gérard Depardieu", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 2, ex: "Gérard Depardieu en russe veut dire Gérard Depardieu, surtout depuis qu'il a pris le passeport." },
      { q: "Mot Russe ou Mot Français ? \n Domicile tapotchki", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 0, ex: "Tapotchki veut dire pantoufles en russe ; domicile, lui, reste français, la carte tranche pour le russe." },
      { q: "Mot Russe ou Mot Français ? \n Terrain de pétanque", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 1, ex: "Terrain de pétanque : difficile de faire plus français, même les boules sont lyonnaises." },
      { q: "Mot Russe ou Mot Français ? \n Aspirine en russe veut dire aspirine", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 2, ex: "Aspirine se dit aspirine en russe : les deux, et ça soulage dans toutes les langues." },
      { q: "Mot Russe ou Mot Français ? \n Caviar", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 1, ex: "Caviar est bien un mot français ; en russe, ça se dit ikra, dit la carte." },
      { q: "Mot Russe ou Mot Français ? \n Les Schmitts", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 1, ex: "Les Schmitts, c'est bien français, enfin franco-alsacien ; le mot russe, lui, refuse le doublage." },
      { q: "Mot Russe ou Mot Français ? \n Rhinocéros", opts: ["Mot Russe", "Mot Français", "Les deux"], a: 2, ex: "Rhinocéros se dit rhinocéros en russe aussi, dit la carte : les deux, cornes comprises." },
      { q: "Erdogan ou Hulk Hogan ? \n Ne croit pas trop à l'amitié turco-arménienne", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 0, ex: "L'amitié turco-arménienne a l'histoire chargée que l'on sait ; Erdogan, lui, n'y croit pas trop, dit la carte." },
      { q: "Erdogan ou Hulk Hogan ? \n Quand il est énervé, il déchire son t-shirt", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 1, ex: "Hulk Hogan déchirait son t-shirt avant chaque match ; Erdogan, lui, déchire plutôt ses opposants." },
      { q: "Erdogan ou Hulk Hogan ? \n Quand il est énervé, il déchire ses opposants", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 0, ex: "Quand il est énervé, Erdogan déchire ses opposants, dit la carte ; Hogan se contente de son t-shirt." },
      { q: "Erdogan ou Hulk Hogan ? \n Bizarrement, il est démocrate", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 0, ex: "Bizarrement, Erdogan se dit démocrate ; Hogan, lui, a voté Obama en 2008, il fluctue, dit la carte." },
      { q: "Erdogan ou Hulk Hogan ? \n Dans son brolot, tout est truqué", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 2, ex: "Dans son brolot, tout est truqué : catch pour l'un, élections pour l'autre, la carte valide les deux." },
      { q: "Erdogan ou Hulk Hogan ? \n A fait un procès à un site qui a diffusé sa sextape", opts: ["Erdogan", "Hulk Hogan", "Les deux"], a: 1, ex: "Hulk Hogan a gagné son procès contre un site ayant diffusé sa sextape ; Erdogan, lui, préfère faire fermer les journaux." },
      { q: "Alain Souchon ou un Sushi ? \n Est à prendre avec des baguettes", opts: ["Alain Souchon", "Un Sushi", "Les deux"], a: 1, ex: "Le sushi se prend avec des baguettes ; Alain Souchon, lui, se prend plutôt avec des mouchoirs, devant Foule sentimentale." },
      { q: "Alain Souchon ou un Sushi ? \n N'est pas Chinois", opts: ["Alain Souchon", "Un Sushi", "Les deux"], a: 1, ex: "Le sushi n'est pas chinois, il est japonais ; Alain Souchon, lui, est français, né à Casablanca." },
      { q: "Féminin ou Masculin ? \n Après-midi", opts: ["Féminin", "Masculin", "Les deux"], a: 2, ex: "Après-midi accepte les deux genres : bon après-midi ou bonne après-midi, l'Académie soupire, le français s'en fiche." },
      { q: "Féminin ou Masculin ? \n Amour", opts: ["Féminin", "Masculin", "Les deux"], a: 2, ex: "Amour est masculin au singulier et féminin au pluriel : mon premier amour, mes premières amours." },
      { q: "Féminin ou Masculin ? \n Mémoire", opts: ["Féminin", "Masculin", "Les deux"], a: 2, ex: "Un mémoire, document sur un sujet, ou la mémoire qui flanche : les deux, selon le sujet et le sujet." },
      { q: "Féminin ou Masculin ? \n Vase", opts: ["Féminin", "Masculin", "Les deux"], a: 2, ex: "Un vase ou de la vase : les deux, et ça change tout au fond du jardin." },
      { q: "DSK ou KFC ? \n A fait HEC", opts: ["DSK", "KFC", "Les deux"], a: 0, ex: "Dominique Strauss-Kahn est passé par HEC ; KFC, lui, a fait ses classes dans la friture." },
      { q: "DSK ou KFC ? \n Dodo la Saumure", opts: ["DSK", "KFC", "Les deux"], a: 0, ex: "Dodo la Saumure, dit la carte pour DSK, clin d'œil à ses nuits en détention ; KFC, lui, saumure surtout ses poulets." },
      { q: "DSK ou KFC ? \n Sundae Caramel", opts: ["DSK", "KFC", "Les deux"], a: 1, ex: "Le Sundae Caramel est un dessert KFC ; DSK, lui, n'a jamais rien sucré de pareil." },
      { q: "DSK ou KFC ? \n Kream Ball", opts: ["DSK", "KFC", "Les deux"], a: 1, ex: "Le Kream Ball est une douceur KFC ; DSK, lui, a plutôt connu les enquêtes, ce qui est moins crémeux." },
      { q: "DSK ou KFC ? \n Balance ton Poulet", opts: ["DSK", "KFC", "Les deux"], a: 1, ex: "Balance ton poulet : chez KFC, c'est le fond de commerce ; pour DSK, c'est surtout resté une expression." },
      { q: "Didier ou Deschamps ? \n A trop tendance à sentir le cul", opts: ["Didier", "Deschamps", "Les deux"], a: 0, ex: "A trop tendance à sentir le cul : c'est Didier, le chien, les 2 pas acceptés, dit la carte." },
      { q: "Didier ou Deschamps ? \n A gagné 2 Coupes du Monde", opts: ["Didier", "Deschamps", "Les deux"], a: 1, ex: "Deschamps a gagné deux Coupes du monde, comme joueur en 1998 puis comme sélectionneur en 2018." },
      { q: "Didier ou Deschamps ? \n A gagné un César", opts: ["Didier", "Deschamps", "Les deux"], a: 0, ex: "Didier a gagné un César, dit la carte, ce qui est déjà plus qu'un os." },
      { q: "Didier ou Deschamps ? \n N'a pas sélectionné Ben Arfa", opts: ["Didier", "Deschamps", "Les deux"], a: 1, ex: "Deschamps n'a jamais sélectionné Ben Arfa en compétition majeure ; le débat fait plus de bruit qu'un match nul." },
      { q: "Didier ou Deschamps ? \n Remue la queue", opts: ["Didier", "Deschamps", "Les deux"], a: 0, ex: "Didier remue la queue, c'est un chien au départ ; Deschamps, lui, remue plutôt le banc de touche." },
      { q: "Maître Gims ou Maître Yoda ? \n 66 cm", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 1, ex: "Maître Yoda mesure environ 66 cm ; les 2 pas acceptés, on n'en sait rien pour Gims, dit la carte." },
      { q: "Maître Gims ou Maître Yoda ? \n Porte des lunettes de soleil", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 0, ex: "Maître Gims ne sort jamais sans ses lunettes de soleil ; on n'a jamais vu Yoda avec, même à Cannes, dit la carte." },
      { q: "Maître Gims ou Maître Yoda ? \n A 3 doigts par main", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 1, ex: "Maître Yoda a trois doigts par main ; Maître Gims, lui, compte plutôt ses millions de streams." },
      { q: "Maître Gims ou Maître Yoda ? \n A été vu avec des Stormtroopers", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 0, ex: "Maître Gims a croisé des Stormtroopers dans un de ses clips, dit la carte ; Yoda, lui, les a plutôt combattus." },
      { q: "Maître Gims ou Maître Yoda ? \n Forme des petits Jedi et produit de jeunes artistes", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 2, ex: "Yoda forme des petits Jedi, Maître Gims produit de jeunes artistes : les deux forment, dit la carte." },
      { q: "Maître Gims ou Maître Yoda ? \n A chanté de l'opéra chez Delahousse", opts: ["Maître Gims", "Maître Yoda", "Les deux"], a: 0, ex: "Maître Gims a chanté de l'opéra chez Delahousse, dit la carte, et les deux acceptés si vous avez chialé devant." }
   ];
   let _allBurger = null;
   function getAllBurger() {
      if (_allBurger) return _allBurger;
      const seenQ = new Set(), out = [];
      for (const x of [...BURGER_QUIZ, ...BURGER_QUIZ2, ...BURGER_QUIZ3, ...BURGER_QUIZ4, ...BURGER_QUIZ5, ...BURGER_QUIZ6, ...BURGER_QUIZ7, ...BURGER_QUIZ8, ...BURGER_QUIZ9, ...BURGER_QUIZ10, ...BURGER_QUIZ11, ...BURGER_QUIZ12, ...BURGER_QUIZ13, ...BURGER_QUIZ14, ...BURGER_QUIZ15, ...SEL_PEPPER, ...SEL_PEPPER2, ...SEL_PEPPER3, ...SEL_PEPPER4, ...SEL_PEPPER5, ...SEL_PEPPER6, ...SEL_PEPPER7, ...SEL_PEPPER8, ...SEL_PEPPER9, ...SEL_PEPPER10, ...SEL_PEPPER11, ...SEL_PEPPER12, ...SEL_PEPPER13, ...SEL_PEPPER14, ...SEL_PEPPER15, ...SEL_PEPPER16, ...SEL_PEPPER17, ...SEL_PEPPER18])
         if (!seenQ.has(x.q)) { seenQ.add(x.q); out.push(x); }
      return _allBurger = out;
   }

   const allQuestions = getAllBurger();
   // Les questions Sel ou poivre sont conservées à part pour pouvoir les intercaler en solo.
   const standardQuestions = allQuestions.filter(q => Array.isArray(q.opts) && q.opts.length === 4);
   const selPepperQuestions = allQuestions.filter(q => Array.isArray(q.opts) && q.opts.length === 3);
   // ===== Thèmes et banque de questions =====
   const TOPICS = [
      { id: 'nature', name: 'Animaux & nature', emoji: '🦊', desc: 'Le monde animal, les plantes et les phénomènes naturels.', test: /animal|animaux|oiseau|oiseaux|poisson|poissons|requin|baleine|dauphin|pieuvre|escargot|panda|ours|girafe|éléphant|lion|tigre|chat|chien|arbre|plante|fleur|forêt|océan|mer |désert|volcan|climat|nature|insecte|abeille|fourmi|wombat|koala|manchot|pingouin|flamant|autruche|grenouille|serpent|tortue|papillon|sahara|antarctique/i },
      { id: 'science', name: 'Sciences & corps humain', emoji: '🔬', desc: 'Le corps, l’espace, les inventions et les découvertes.', test: /cerveau|cœur|coeur|corps|sang|dent|yeux|œil|oeil|sommeil|muscle|os |cellule|atome|espace|soleil|lune|mars|saturne|planète|galaxie|lumière|son |énergie|gravité|science|scientifique|invention|inventé|inventeur|technologie|électricité|électrique|physique|chimie|mathématique/i },
      { id: 'histoire', name: 'Histoire, géographie & mythes', emoji: '🏛️', desc: 'Les civilisations, les lieux célèbres et les légendes.', test: /histoire|historique|siècle|antiquité|époque|guerre|roi |reine|empereur|napoléon|égypt|rome|romain|grec|myth|zeus|poséidon|pandore|minotaure|prométhée|athén|pays |capitale|continent|ville |tour eiffel|everest|muraille|fleuve|océan pacifique|paris|france|chine|japon|autriche/i },
      { id: 'culture', name: 'Culture & vie quotidienne', emoji: '🎭', desc: 'Cuisine, traditions, objets familiers et culture populaire.', test: /aliment|fromage|miel|carotte|croissant|pain au chocolat|sushi|ketchup|café|chocolat|boisson|cuisine|recette|musique|film|série|sport|football|cristiano|joueur|mode|vêtement|langue|mot |expression|tradition|fête|quotidien|maison|voiture|tapis|facteur|titanic/i },
      { id: 'insolite', name: 'Étrange & records', emoji: '🤯', desc: 'Des faits improbables, des records et des questions pièges.', test: /pourquoi|combien|quel(le)? est|quelle forme|mystère|mystere|record|incroyable|insolite|drôle|drôle|vrai|vraiment|peut-il|peut-elle|plus grand|plus petit|plus long|plus rapide|les deux|ou un |ou une /i }
      ,
      { id: 'all', name: 'Tout mélangé', emoji: '🎲', desc: 'Un mélange des cinq thématiques : impossible de savoir ce qui arrive !' }
   ];
   function topicFor(q) {
      const text = (q.q || '') + ' ' + (q.opts || []).join(' ');
      // Prefer specific knowledge buckets; use the final broad bucket only when no clear match.
      for (const t of TOPICS.slice(0, 4)) if (t.test.test(text)) return t.id;
      return 'insolite';
   }
   const themedQuestions = Object.fromEntries(TOPICS.filter(t => t.id !== 'all').map(t => [t.id, standardQuestions.filter(q => topicFor(q) === t.id)]));
   themedQuestions.all = standardQuestions;
   let offeredTopics = [], selectedTopic = 'insolite';
   const PEER_OPTS = {
      config: {
         iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
         ], iceCandidateTimeout: 15000, sdpSemantics: 'unified-plan'
      }
   };
   let players = [], turn = 0, round = 1, deck = [], solo = false, locked = false, peer = null, connections = [], roomRole = 'local', roomId = '', onlineHost = false;
   let activeGameMode = 'multiplayer';
   let supabaseRoomId = null;
   const isOnlinePlay = () => activeGameMode === 'multiplayer' || (activeGameMode === 'challenge' && $('challengePlayMode').value === 'online');
   // Centralise l'état des boutons de lancement (thématique + pseudo + mode).
   function updateSetupActions() {
      const online = isOnlinePlay();
      const hasTopic = !!selectedTopic;
      const hasName = !!$('onlinePlayerName')?.value.trim();
      $('createOnline').disabled = !(online && hasTopic && hasName);
      $('startLocal').disabled = online || !hasTopic;
   }
   $('onlinePlayerName').addEventListener('input', updateSetupActions);

   function renderTopicChoices(target, topics) {
      $(target).innerHTML = topics.map(t => `<button class="topic-card" data-topic="${t.id}"><span class="topic-emoji">${t.emoji}</span><strong>${t.name}</strong><small>${t.desc}</small><span class="topic-select">Choisir cette thématique →</span></button>`).join('');
      $(target).querySelectorAll('button').forEach(b => b.onclick = () => {
         selectedTopic = b.dataset.topic;
         $(target).querySelectorAll('button').forEach(x => x.classList.toggle('selected', x === b));
         const label = TOPICS.find(t => t.id === selectedTopic);
         $('soloThemeChosen') && ($('soloThemeChosen').textContent = label.name);
         $('themeChosen') && ($('themeChosen').textContent = label.name);
         $('startSoloGame') && ($('startSoloGame').disabled = false);
         // Le bouton de création doit suivre le mode de connexion réel :
         // le Défi en ligne utilise le même salon que le mode Multijoueur.
         updateSetupActions();
      });
   }
   function randomTopicOffer() {
      // Les duels proposent les mêmes six thèmes que le mode solo, en grille 2 × 3.
      offeredTopics = [...TOPICS];
      renderTopicChoices('themeChoices', offeredTopics);
   }
   function showSoloTopics() {
      renderTopicChoices('soloThemeChoices', TOPICS);
   }
   function shuffleOptions(q) {
      const pairs = q.opts.map((o, i) => ({ o, correct: i === q.a }));
      for (let i = pairs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[pairs[i], pairs[j]] = [pairs[j], pairs[i]] }
      return { ...q, opts: pairs.map(p => p.o), a: pairs.findIndex(p => p.correct) };
   }
   // ===== Construction et mélange des manches =====
   function buildDeck(size = 20, topic = selectedTopic) {
      // Un deck IA validé remplace temporairement le tirage classique pour la prochaine partie.
      try {
         const aiDeck = JSON.parse(localStorage.getItem('drole_quizz_ai_deck_v1') || 'null');
         if (Array.isArray(aiDeck) && aiDeck.length) {
            localStorage.removeItem('drole_quizz_ai_deck_v1');
            return aiDeck.slice(0, size).map(q => ({ q: String(q.q), opts: q.opts.map(String), a: Number(q.a), ex: String(q.ex || '') }));
         }
      } catch (_) { /* Le quiz classique reste disponible si le deck IA est invalide. */ }

      const pool = themedQuestions[topic] || standardQuestions;
      return shuffle([...pool]).slice(0, Math.min(size, pool.length)).map(shuffleOptions);
   }
   function buildSoloDeck(size = 15, topic = selectedTopic) {
      const themed = shuffle([...(themedQuestions[topic] || standardQuestions)]).map(shuffleOptions);
      const selPepper = shuffle([...selPepperQuestions]).map(shuffleOptions);
      const deck = [];
      let normalIndex = 0, pepperIndex = 0;
      // Une question « Sel ou poivre » toutes les deux questions, en alternance avec le thème choisi.
      while (deck.length < size && (normalIndex < themed.length || pepperIndex < selPepper.length)) {
         if (deck.length % 2 === 1 && pepperIndex < selPepper.length) {
            deck.push(selPepper[pepperIndex++]);
         } else if (normalIndex < themed.length) {
            deck.push(themed[normalIndex++]);
         } else if (pepperIndex < selPepper.length) {
            deck.push(selPepper[pepperIndex++]);
         }
      }
      return deck.slice(0, size);
   }
   function drawNames() {
      const online = isOnlinePlay();
      const challenge = activeGameMode === 'challenge';
      const showOrganization = activeGameMode === 'multiplayer';
      const names = $('names'), onlineWrap = $('onlineNameWrap');
      $('challengeModeWrap').style.display = challenge ? 'block' : 'none';
      names.style.setProperty('display', online ? 'none' : 'grid', 'important');
      names.setAttribute('aria-hidden', online ? 'true' : 'false');
      onlineWrap.style.display = online ? 'block' : 'none';
      $('playerCountWrap').style.display = challenge ? 'none' : online ? 'none' : 'block';
      $('teamConfigWrap').style.display = showOrganization ? 'block' : 'none';
      $('teamNameWrap').style.display = showOrganization && $('teamMode').value === 'teams' ? 'block' : 'none';
      $('teamScoreWrap').style.display = showOrganization && $('teamMode').value === 'teams' ? 'block' : 'none';
      $('teamRuleNote').style.display = $('teamScoreRule').value === 'eachCorrect' ? 'block' : 'none';
      $('startLocal').style.display = online ? 'none' : 'block';
      $('startLocal').textContent = challenge ? 'Lancer le défi' : 'Lancer la partie';
      $('createOnline').style.display = online ? 'block' : 'none';
      $('joinRoomWrap').style.display = online ? 'block' : 'none';
      $('onlineRoster').style.display = 'none';
      $('hostStart').style.display = 'none';
      updateSetupActions();
      $('advanceRule').disabled = false;
      if (online) {
         names.innerHTML = '';
      } else {
         const n = challenge ? 2 : Number($('playerCount').value);
         const myName = defaultMultiName();
         names.innerHTML = Array.from({ length: n }, (_, i) => {
            const identity = profileAvatarIdentity();
            const avatarRow = challenge && i === 0
               ? `<div class="avatar-row local-avatar-row" data-profile-player="true">${avatarMarkup(identity.avatar, identity.customAvatar)}</div>`
               : `<div class="avatar-row local-avatar-row">${avatarRowHtml(AVATARS[i % AVATARS.length])}</div>`;
            return `<div class="prow"><label class="small">Joueur ${i + 1}<input class="field pname" maxlength="18" value="${i === 0 && myName ? myName.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])) : `Joueur ${i + 1}`}" placeholder="Nom du joueur ${i + 1}"></label><label class="small">Avatar</label>${avatarRow}</div>`;
         }).join('');
      }
   }
   $('playerCount').onchange = drawNames;
   $('teamMode').onchange = drawNames;
   $('teamScoreRule').onchange = () => {
      if ($('teamScoreRule').value === 'eachCorrect') $('advanceRule').value = 'allAnswered';
      drawNames();
   };
   $('challengePlayMode').onchange = () => {
      $('setupModeLabel').textContent = $('challengePlayMode').value === 'online' ? 'Défi à deux · en ligne' : 'Défi à deux · même appareil';
      renderOnlineProfileAvatar(); $('onlinePlayerName').value = defaultMultiName(); drawNames(); updateSetupActions(); window.DQFriends?.renderModeInvitations?.(activeGameMode);
   };
   $('advanceRule').onchange = () => {
      if ($('advanceRule').value === 'firstCorrect' && $('teamScoreRule').value === 'eachCorrect') $('teamScoreRule').value = 'firstCorrect';
      drawNames();
   };
   drawNames();
   $('soloBtn').onclick = () => { solo = true; $('playerCount').value = '1'; drawNames(); show('soloSetup'); $('soloThemeChosen').textContent = 'Aucune'; $('startSoloGame').disabled = true; showSoloTopics() };
   $('multiBtn').onclick = () => {
      solo = false; activeGameMode = 'multiplayer'; selectedTopic = null;
      $('playerCount').value = '2';
      renderOnlineProfileAvatar(); $('onlinePlayerName').value = defaultMultiName();
      $('setupModeLabel').textContent = 'Multijoueur en ligne';
      $('themeChosen').textContent = 'Aucune';
      show('setup'); randomTopicOffer(); drawNames(); window.DQFriends?.renderModeInvitations?.('multiplayer');
   };
   $('challengeBtn').onclick = () => {
      solo = false; activeGameMode = 'challenge'; selectedTopic = null;
      $('playerCount').value = '2'; $('teamMode').value = 'free'; $('challengePlayMode').value = 'online';
      $('setupModeLabel').textContent = 'Défi à deux · en ligne';
      $('themeChosen').textContent = 'Aucune';
      show('setup'); randomTopicOffer(); drawNames(); window.DQFriends?.renderModeInvitations?.('challenge');
   };
   function setupPlayers() {
      if (isOnlinePlay()) {
         const name = $('onlinePlayerName').value.trim();
         players = [{ name: name || 'Hôte', ...profileAvatarIdentity(), score: 0, team: 0 }];
         saveMultiIdentity(name);
      } else {
         const rows = [...document.querySelectorAll('#names .prow')];
         players = rows.map((row, i) => {
            const avatarRow = row.querySelector('.local-avatar-row');
            const identity = avatarRow.dataset.profilePlayer ? profileAvatarIdentity() : { avatar: selectedAvatarIn(avatarRow), customAvatar: '' };
            return { name: row.querySelector('.pname').value.trim() || `Joueur ${i + 1}`, ...identity, score: 0, team: i };
         });
         if (rows[0]) saveMultiIdentity(rows[0].querySelector('.pname').value.trim(), players[0].avatar);
      }
   }
   function refreshOnlineRoster() {
      $('onlineRoster').style.display = 'block';
      $('onlineRoster').innerHTML = `Salon prêt — ${players.length} joueur(s) : ${players.map(p => `${avatarMarkup(p.avatar, p.customAvatar)} ${escapeHtml(p.name)}`).join(' · ')}`;
   }
   // ===== Déroulement des parties locales et solo =====
   function startGame() {
      setupPlayers(); if(dqBot&&activeGameMode==='challenge'&&players.length>1)players[1]={name:dqBot.name,avatar:dqBot.avatar,customAvatar:'',score:0,team:1,isBot:true}; deck = buildDeck(Number($('questionCount').value) || window.QuizConfig.questions, selectedTopic); turn = 0; round = 1; locked = false;
      advanceRule = $('advanceRule').value; challengeResponses = []; challengeResolved = false; challengeHandoff = false;
      show('game'); render();
   }
   let advanceRule = 'fastestBonus', teamScoringRule = 'firstCorrect', challengeResponses = [], challengeResolved = false, challengeHandoff = false, dqBot = null, dqBotTimer = null;
   let soloRound = 1, soloScore = 0, soloStreak = 0, soloLocked = false, soloDeck = [];
   function renderProfile() { playerProfile.render(); $('quizProfileScore').textContent = Number(localStorage.getItem('drole_quizz_best_solo') || 0); $('quizProfileStreak').textContent = Number(localStorage.getItem('drole_quizz_best_streak') || 0); }
   $('goProfile').onclick = () => { renderProfile(); show('profileScreen'); window.dispatchEvent(new Event('dq-profile-open')); };
   function startSolo() {
      solo = true; players = [{ name: 'Moi', score: 0, team: 0 }]; soloDeck = buildSoloDeck(Number($('soloQuestionCount').value) || window.QuizConfig.questions, selectedTopic); soloRound = 1; soloScore = 0; soloStreak = 0; soloLocked = false;
      const topic = TOPICS.find(t => t.id === selectedTopic); $('soloThemeLabel').textContent = topic ? `${topic.emoji} ${topic.name}` : 'Quiz';
      show('soloGame'); renderSolo();
   }
   function renderSolo() {
      const q = soloDeck[soloRound - 1]; if (!q) { finishSolo(); return }
      window.__soloQuestionStartedAt = performance.now();
      $('soloRoundLabel').textContent = `Question ${soloRound} / ${soloDeck.length}`; $('soloCount').textContent = String(soloRound).padStart(2, '0');
      $('soloProgressFill').style.width = ((soloRound - 1) / soloDeck.length * 100) + '%'; $('soloQuestion').textContent = q.q;
      $('soloAnswers').innerHTML = q.opts.map((a, i) => `<button class="solo-answer" data-i="${i}"><span>${String.fromCharCode(65 + i)}</span>${a}</button>`).join('');
      $('soloFeedback').innerHTML = ''; $('soloNext').style.display = 'none'; $('soloScore').textContent = soloScore; $('soloStreak').textContent = soloStreak; soloLocked = false;
      $('soloAnswers').querySelectorAll('button').forEach(b => b.onclick = () => answerSolo(Number(b.dataset.i)));
      if (window.QuizVoice) window.QuizVoice.activate(q.q, [...$('soloAnswers').querySelectorAll('button')], '', () => answerSolo(-1));

   }
   function answerSolo(i) {
      if (soloLocked) return; soloLocked = true; const q = soloDeck[soloRound - 1], ok = i === q.a; saveQuestionStat('solo', selectedTopic, ok, Math.max(0, Math.round(performance.now() - (window.__soloQuestionStartedAt || performance.now()))));
      if (ok) { soloScore += window.QuizConfig.pointsPerCorrectAnswer; soloStreak++ } else soloStreak = 0;
      $('soloAnswers').querySelectorAll('button').forEach(b => { b.disabled = true; const n = Number(b.dataset.i); if (n === q.a) b.classList.add('correct'); else if (n === i) b.classList.add('wrong') });
      $('soloFeedback').className = 'solo-feedback ' + (ok ? 'good' : 'bad');
      $('soloFeedback').innerHTML = (ok ? `<b>Bien joué !</b> +${window.QuizConfig.pointsPerCorrectAnswer} points${soloStreak > 1 ? ` · Série de ${soloStreak} !` : ''}` : `<b>Pas tout à fait.</b><br>La bonne réponse était : <strong>${q.opts[q.a]}</strong>`) + (q.ex ? `<div class="ex">💡 ${q.ex}</div>` : '');
      $('soloScore').textContent = soloScore; $('soloStreak').textContent = soloStreak; $('soloNext').style.display = 'block';
      $('soloNext').textContent = soloRound === soloDeck.length ? 'Voir mon résultat' : 'Question suivante';
   }
   function finishSolo() { saveGameStat('solo');
      localStorage.setItem('drole_quizz_best_solo', Math.max(soloScore, Number(localStorage.getItem('drole_quizz_best_solo') || 0)));
      localStorage.setItem('drole_quizz_best_streak', Math.max(soloStreak, Number(localStorage.getItem('drole_quizz_best_streak') || 0)));
      $('soloProgressFill').style.width = '100%'; $('soloQuestion').textContent = 'Bravo, défi terminé !';
      $('soloAnswers').innerHTML = ''; $('soloFeedback').className = 'solo-feedback good';
      $('soloFeedback').innerHTML = `Tu as obtenu <strong>${soloScore} points</strong> sur ${soloDeck.length * 100}.<br>Thématique : ${TOPICS.find(t => t.id === selectedTopic).name}.`;
      $('soloNext').textContent = 'Rejouer'; $('soloNext').style.display = 'block'; $('soloNext').onclick = () => { showSoloTopics(); show('soloSetup'); $('startSoloGame').disabled = true; $('soloThemeChosen').textContent = 'Aucune' };
   }
   $('startSoloGame').onclick = startSolo;
   $('soloNext').onclick = () => { if (soloRound >= soloDeck.length) { finishSolo(); return } soloRound++; renderSolo() };
   $('soloQuit').onclick = () => { show('home') };
   function scheduleDqBotAnswer(){
      clearTimeout(dqBotTimer);if(!dqBot||activeGameMode!=='challenge'||turn!==1||challengeResolved)return;
      const delay=Math.max(700,Math.min(9000,Number(dqBot.avgTime||6)*1000*(.72+Math.random()*.62)));
      dqBotTimer=setTimeout(()=>{if(!dqBot||turn!==1||challengeResolved||locked)return;const q=deck[round-1];if(!q)return;let choice=q.a;if(Math.random()>Math.max(.25,Math.min(.98,Number(dqBot.accuracy||60)/100))){const wrong=q.opts.map((_,i)=>i).filter(i=>i!==q.a);if(wrong.length)choice=wrong[Math.floor(Math.random()*wrong.length)];}answerChallenge(choice);},delay);
   }
   function render() {
      const p = players[turn % players.length], q = deck[(round - 1) % deck.length];
      $('roundLabel').textContent = `Question ${round} / ${deck.length}`;
      $('turnLabel').innerHTML = `${avatarMarkup(p.avatar, p.customAvatar)} Au tour de ${escapeHtml(p.name)}${activeGameMode === 'challenge' ? '' : ' · Passez l’appareil'}`;
      $('scores').innerHTML = players.map(player => `<span>${avatarMarkup(player.avatar, player.customAvatar)} ${escapeHtml(player.name)} : <b>${player.score}</b></span>`).join('');
      $('question').textContent = q.q;
      $('answers').innerHTML = q.opts.map((a, i) => `<button class="choice" data-i="${i}">${a}</button>`).join('');
      $('feedback').innerHTML = ''; $('next').style.display = 'none'; $('next').textContent = 'Question suivante'; locked = false;
      $('answers').querySelectorAll('button').forEach(b => b.onclick = () => answer(Number(b.dataset.i)));
      // Les réponses restent grisées pendant l'énoncé vocal et ne s'activent qu'au signal.
      if (window.QuizVoice) window.QuizVoice.activate(q.q, [...$('answers').querySelectorAll('button')], '', () => answer(-1));
      if(dqBot&&turn===1)scheduleDqBotAnswer();

   }
   function answerChallenge(i) {
      if (locked || challengeResolved) return;
      locked = true;
      const q = deck[round - 1], player = players[turn % players.length];
      challengeResponses.push({ playerIndex: turn % players.length, choice: i });
      const correct = i === q.a;
      if (advanceRule === 'firstCorrect' && correct) {
         player.score += window.QuizConfig.pointsPerCorrectAnswer;
         finishChallengeQuestion(q, `Bonne réponse ! +${window.QuizConfig.pointsPerCorrectAnswer} points`);
      } else if (challengeResponses.length === players.length) {
         if (advanceRule === 'allAnswered') challengeResponses.filter(response => response.choice === q.a).forEach(response => players[response.playerIndex].score += 100);
         finishChallengeQuestion(q, correct ? 'Bonne réponse !' : 'Aucune bonne réponse.');
      } else {
         challengeHandoff = true;
         $('feedback').className = 'feedback';
         $('feedback').textContent = advanceRule === 'allAnswered' ? 'Réponse enregistrée. Passez l’appareil au joueur suivant.' : 'Réponse incorrecte. Le joueur suivant peut tenter sa chance.';
         $('next').textContent = 'Joueur suivant'; $('next').style.display = 'block';
      }
   }
   function finishChallengeQuestion(q, message) {
      challengeResolved = true; challengeHandoff = false; locked = true;
      $('answers').querySelectorAll('button').forEach((button, index) => {
         button.disabled = true;
         if (index === q.a) button.style.border = '2px solid #159b68';
         else if (challengeResponses.some(response => response.choice === index)) button.style.border = '2px solid #d95368';
      });
      $('scores').innerHTML = players.map(player => `<span>${avatarMarkup(player.avatar, player.customAvatar)} ${escapeHtml(player.name)} : <b>${player.score}</b></span>`).join('');
      $('feedback').className = 'feedback ' + (challengeResponses.some(response => response.choice === q.a) ? 'good' : 'bad');
      $('feedback').textContent = `${message} Bonne réponse : ${q.opts[q.a]}${q.ex ? ` · ${q.ex}` : ''}`;
      $('next').textContent = round === deck.length ? 'Voir les résultats' : 'Question suivante'; $('next').style.display = 'block';
   }
   function answer(i) {
      if (activeGameMode === 'challenge') { answerChallenge(i); return }
      if (locked) return; locked = true; const q = deck[(round - 1) % deck.length], p = players[turn % players.length], ok = i === q.a;
      if (ok) p.score += window.QuizConfig.pointsPerCorrectAnswer;
      $('answers').querySelectorAll('button').forEach(b => { b.disabled = true; if (Number(b.dataset.i) === q.a) b.style.border = '2px solid #159b68' });
      $('feedback').className = 'feedback ' + (ok ? 'good' : 'bad'); $('feedback').innerHTML = (ok ? `Bonne réponse ! +${window.QuizConfig.pointsPerCorrectAnswer} points` : `Raté ! Bonne réponse : ${q.opts[q.a]}`) + (q.ex ? `<div class="ex">💡 ${q.ex}</div>` : '');
      $('scores').innerHTML = players.map(player => `<span>${avatarMarkup(player.avatar, player.customAvatar)} ${escapeHtml(player.name)} : <b>${player.score}</b></span>`).join(''); $('next').style.display = 'block';
   }
   $('next').onclick = () => {
      if (onlineGame) { advanceOnlineQuestion(); return }
      if (onlineHost && $('game').classList.contains('active')) { advanceOnlineQuestion(); return }
      if (activeGameMode === 'challenge' && challengeHandoff) {
         turn = (turn + 1) % players.length; challengeHandoff = false; render(); return;
      }
      round++;
      if (round > deck.length) {
         if (activeGameMode === 'challenge') {
            if(dqBot){window.JeuxPresence?.recordBotResult?.(dqBot.id,(players[0]?.score||0)>(players[1]?.score||0)?false:(players[0]?.score||0)<(players[1]?.score||0)?true:null);dqBot=null;}
            $('question').textContent = 'Défi terminé !'; $('answers').innerHTML = ''; $('feedback').className = 'feedback good';
            $('feedback').innerHTML = podiumHTML(players, 'points');
            launchWinnerConfetti();
            $('next').textContent = 'Retour au menu'; $('next').onclick = () => show('home'); return;
         }
         const sorted = [...players].sort((a, b) => b.score - a.score);
         $('question').textContent = 'Partie terminée !'; $('answers').innerHTML = ''; $('feedback').className = 'feedback good'; $('feedback').innerHTML = sorted.map((player, index) => `${index + 1}. ${avatarMarkup(player.avatar, player.customAvatar)} ${escapeHtml(player.name)} — ${player.score} points`).join('<br>');
         $('next').textContent = 'Rejouer'; $('next').onclick = () => { round = 1; players.forEach(player => player.score = 0); deck = buildDeck(Number($('questionCount').value) || window.QuizConfig.questions, selectedTopic); $('next').textContent = 'Question suivante'; $('next').onclick = () => { }; render() }; return;
      }
      if (activeGameMode === 'challenge') { turn = (round - 1) % players.length; challengeResponses = []; challengeResolved = false; challengeHandoff = false; }
      else turn = (turn + 1) % players.length;
      render();
   };
   $('startLocal').onclick = () => { if (!selectedTopic) { alert('Choisis une thématique.'); return } if (activeGameMode !== 'challenge') return; startGame() };
   window.addEventListener('jeux:bot-challenge-request',event=>{const detail=event.detail||{};if(detail.game!=='drole-de-quizz'||!detail.bot)return;dqBot=detail.bot;clearTimeout(dqBotTimer);activeGameMode='challenge';solo=false;selectedTopic=TOPICS[Math.floor(Math.random()*TOPICS.length)].id;$('challengePlayMode').value='local';$('advanceRule').value=detail.option==='premiere-bonne-reponse'?'firstCorrect':detail.option==='plus-rapide'?'fastestBonus':'allAnswered';$('playerCount').value='2';$('setupModeLabel').textContent='Défi à deux · contre un bot';show('setup');drawNames();const names=[...document.querySelectorAll('#names .pname')];if(names[0])names[0].value=defaultMultiName()||'Toi';if(names[1])names[1].value=dqBot.name;$('startLocal').click();});


   // ===== Multijoueur en ligne synchronisé (hôte autoritaire, jusqu'à 8 joueurs) =====
   let onlineGame = false, onlinePlayerId = '', onlineAnswers = {}, onlineQuestionIndex = 0, onlineDeck = [];
   let onlineAnswerOrder = [], onlineAnswerAbsTimes = {}, onlineTeamMode = false, onlineTeamScores = [0, 0], onlineTeamNames = ['Équipe A', 'Équipe B'];
   // L'hôte fixe l'heure de départ et la date limite : elle fait autorité pour tous.
   let onlineAnswerDeadline = 0, onlineQuestionTimer = null, onlineCutoffDisplayTimer = null, onlineVoiceReady = new Set(), onlineQuestionStarted = false;
   // Chronométrage local : chaque joueur démarre à la fin de SON énoncé et du Top.
   let onlineLocalAnswerStartedAt = 0, onlineAnswerTimes = {}, onlineLocalTimedOut = false;
   // Horloges clients alignées approximativement sur l'horloge de l'hôte (ping/pong PeerJS).
   let hostClockOffsetMs = 0, peerClockOffsets = {}, onlineStartEpochByPlayer = {}, fastestCorrectAtHostMs = null;
   let gameStatRecorded = false, onlineRoomStopped = false, onlineSeriesWins = {};
   function onlineRosterData() {
      return players.map(p => ({ id: p.id, userId: p.userId || null, name: p.name, avatar: p.avatar || AVATARS[0], customAvatar: p.customAvatar || '', score: p.score || 0, team: p.team || 0 }));
   }
   function renderOnlineScores() {
      if (onlineTeamMode) {
         $('scores').innerHTML = onlineTeamNames.map((name, team) => `<span>${escapeHtml(name)} : <b>${onlineTeamScores[team] || 0}</b></span>`).join('');
         return;
      }
      $('scores').innerHTML = players.map(p => `<span>${avatarMarkup(p.avatar, p.customAvatar)} ${escapeHtml(p.name)} : <b>${p.score || 0}</b></span>`).join('');
   }
   function showRoomStopped(message) {
      onlineRoomStopped = true; onlineGame = false;
      show('game');
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      $('question').textContent = 'Salon terminé';
      $('answers').innerHTML = '';
      $('feedback').className = 'feedback bad';
      $('feedback').textContent = message || 'La partie est arrêtée : il ne reste pas assez de joueurs.';
      $('next').style.display = 'block'; $('next').textContent = 'Retour au menu';
      $('next').onclick = () => {
         try { peer?.destroy(); } catch (_) {}
         peer = null; connections = []; players = []; onlineHost = false; roomRole = 'local';
         show('home');
      };
   }
   function handleRoomMemberLeft(peerId) {
      if (!onlineHost) return;
      const departed = players.find(player => player.id === peerId);
      if (!departed) return;
      players = players.filter(player => player.id !== peerId);
      delete peerClockOffsets[peerId];
      if (onlineGame && !Object.prototype.hasOwnProperty.call(onlineAnswers, peerId)) {
         onlineAnswers[peerId] = -1;
         onlineAnswerTimes[peerId] = 0;
         onlineAnswerAbsTimes[peerId] = Date.now();
         onlineAnswerOrder.push(peerId);
      }
      updateOnlineRosterUI(`${departed.name} a quitté le salon`);
      if (onlineGame && $('turnLabel')) $('turnLabel').textContent = `${departed.name} a quitté le salon · La partie continue avec les joueurs présents.`;
      broadcastOnline({ type: 'roster', players: onlineRosterData(), departed: { id: peerId, name: departed.name } });
      const db = window.DQSupabase?.client;
      if (db && supabaseRoomId) db.from('room_members').update({ member_status: 'left', left_at: new Date().toISOString() })
         .eq('room_id', supabaseRoomId).eq('peer_id', peerId).then(() => {});
      if (onlineGame && players.length < 2) {
         broadcastOnline({ type: 'roomStopped', reason: 'Un joueur a quitté le salon. Il ne reste pas assez de participants pour continuer.' });
         if (db && supabaseRoomId) db.from('game_rooms').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', supabaseRoomId).then(() => {});
         showRoomStopped('Un joueur a quitté le salon. Il ne reste pas assez de participants pour continuer.');
         return;
      }
      if (onlineGame) {
         broadcastAnswerProgress();
         maybeFinishOnlineQuestion();
      }
      window.DQFriends?.renderRoomPicker?.();
   }
   function broadcastOnline(message) {
      connections.forEach(c => { if (c && c.open) { try { c.send(message) } catch (e) { } } });
   }
   function updateOnlineRosterUI(prefix = 'Salon prêt') {
      $('onlineRoster').style.display = 'block';
      $('onlineRoster').innerHTML = `${escapeHtml(prefix)} — ${players.length} joueur(s) : ${players.map(p => `${avatarMarkup(p.avatar, p.customAvatar)} ${escapeHtml(p.name)}`).join(' · ')}`;
      const minPlayers = 2;
      if ($('hostStart') && onlineHost) {
         $('hostStart').disabled = players.length < minPlayers;
         $('hostStart').textContent = players.length < minPlayers
            ? `En attente des joueurs (${players.length}/${minPlayers})`
            : 'Démarrer le quizz';
      }
   }
   function enterOnlineGame() {
      // Une fin de partie remplace le gestionnaire du bouton Suivant par
      // un retour menu. Il faut impérativement le réarmer pour chaque revanche.
      onlineGame = true; onlineRoomStopped = false; gameStatRecorded = false; solo = false; round = 1; turn = 0; locked = false;
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      onlineQuestionTimer = null;
      $('next').onclick = () => { if (onlineHost && onlineGame) advanceOnlineQuestion(); };
      $('next').style.display = 'none';
      $('roomLobbyPanel') && ($('roomLobbyPanel').hidden = true);
      show('game'); renderOnlineQuestion();
   }
   // ===== Interface et synchronisation PeerJS =====
   function renderOnlineQuestion() {
      const q = onlineDeck[onlineQuestionIndex];
      if (!q) { finishOnlineGame(); return }
      round = onlineQuestionIndex + 1; locked = false; onlineAnswers = {}; onlineAnswerOrder = [];
      $('roundLabel').textContent = `Question ${round} / ${onlineDeck.length}`;
      const currentPlayer = players.find(p => p.id === onlinePlayerId) || { name: 'Joueur', avatar: AVATARS[0] };
      $('turnLabel').innerHTML = `Partie en ligne · ${avatarMarkup(currentPlayer.avatar, currentPlayer.customAvatar)} ${escapeHtml(currentPlayer.name)}`;
      renderOnlineScores();
      $('question').textContent = q.q;
      $('answers').innerHTML = q.opts.map((a, i) => `<button class="choice" data-i="${i}">${a}</button>`).join('');
      $('feedback').className = 'feedback'; $('feedback').textContent = '';
      $('next').style.display = 'none'; $('next').textContent = 'Question suivante';
      $('answers').querySelectorAll('button').forEach(b => b.onclick = () => submitOnlineAnswer(Number(b.dataset.i)));
      const answerButtons = [...$('answers').querySelectorAll('button')];
      answerButtons.forEach(button => { button.disabled = true; button.classList.add('voice-locked'); });
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      if (onlineCutoffDisplayTimer) clearInterval(onlineCutoffDisplayTimer);
      onlineCutoffDisplayTimer = null;
      onlineAnswerDeadline = 0; onlineVoiceReady = new Set(); onlineQuestionStarted = false;
      onlineLocalAnswerStartedAt = 0; onlineAnswerTimes = {}; onlineAnswerAbsTimes = {}; onlineLocalTimedOut = false; fastestCorrectAtHostMs = null; onlineStartEpochByPlayer = {};
      // L'hôte diffuse l'énoncé, mais chaque appareil attend la fin de sa propre
      // lecture avant d'activer les réponses et de lancer son chronomètre local.
      if (onlineHost) {
         broadcastOnline({ type: 'questionRead', index: onlineQuestionIndex, text: q.q, voiceId: window.onlineHostVoiceId || '' });
         beginLocalAnswerWindow(q.q);
      }
   }
   async function beginLocalAnswerWindow(questionText) {
      // Important : le chronomètre démarre après la fin complète de la question
      // ET après le signal « Top » sur cet appareil, jamais à la réception réseau.
      if (onlineLocalAnswerStartedAt || !onlineGame) return;
      const voiceOn = !!window.QuizConfig.voiceEnabled;
      if (voiceOn && window.QuizVoice?.read) {
         try { await window.QuizVoice.read(questionText, window.onlineHostVoiceId || ''); }
         catch (_) { /* Une panne audio ne doit pas bloquer la partie. */ }
      } else {
         // Sans lecture vocale, laisser à chacun un délai de lecture identique.
         await new Promise(resolve => setTimeout(resolve, Math.max(2500, Number(window.QuizConfig.readingDelaySeconds || 5) * 1000)));
      }
      if (window.QuizConfig.topSignalEnabled && window.QuizVoice?.signal) {
         try { await window.QuizVoice.signal(questionText); }
         catch (_) { /* Le Top visuel reste disponible même sans audio. */ }
      }
      onlineLocalAnswerStartedAt = performance.now();
      const localStartEpoch = Date.now();
      if (onlineHost) {
         onlineStartEpochByPlayer[onlinePlayerId] = localStartEpoch;
      } else {
         const hostStartEpoch = localStartEpoch + hostClockOffsetMs;
         const c = connections[0];
         if (c && c.open) c.send({ type: 'answerWindowStarted', index: onlineQuestionIndex, clientStartAt: localStartEpoch, hostStartAt: hostStartEpoch });
      }
      const duration = Math.max(0, Number(window.QuizConfig.answerTimeSeconds) || 0);
      onlineAnswerDeadline = duration > 0 ? Date.now() + duration * 1000 : 0;
      unlockOnlineAnswers(duration * 1000);
   }
   function unlockOnlineAnswers(timerDurationMs = null) {
      if (!onlineGame) return;
      const buttons = [...$('answers').querySelectorAll('button')];
      buttons.forEach(button => { button.disabled = false; button.classList.remove('voice-locked'); button.classList.add('voice-unlocked'); });
      setTimeout(() => buttons.forEach(button => button.classList.remove('voice-unlocked')), 260);
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      const remaining = timerDurationMs === null
         ? Math.max(0, onlineAnswerDeadline - Date.now())
         : Math.max(0, timerDurationMs);
      if (remaining > 0) onlineQuestionTimer = setTimeout(() => {
         if (!locked) submitOnlineAnswer(-1);
      }, remaining);
   }
   function startFirstCorrectCountdown(cutoffHostMs) {
      // Même échéance absolue pour tous, affichée sur l'horloge locale de chaque appareil.
      // L'hôte utilise son horloge ; un invité soustrait l'écart mesuré avec l'hôte.
      if (onlineCutoffDisplayTimer) clearInterval(onlineCutoffDisplayTimer);
      const localCutoff = Number(cutoffHostMs) - (onlineHost ? 0 : hostClockOffsetMs);
      const update = () => {
         const remaining = Math.max(0, localCutoff - Date.now());
         if ($('feedback')) {
            $('feedback').className = 'feedback';
            $('feedback').textContent = remaining > 0
               ? `Première bonne réponse ! Il te reste ${(remaining / 1000).toFixed(1).replace('.', ',')} s pour répondre.`
               : 'Délai de réponse écoulé.';
         }
         if (remaining <= 0 && onlineCutoffDisplayTimer) {
            clearInterval(onlineCutoffDisplayTimer);
            onlineCutoffDisplayTimer = null;
         }
      };
      update();
      if (localCutoff > Date.now()) onlineCutoffDisplayTimer = setInterval(update, 100);
   }
   function setFirstCorrectCutoff(playerId, elapsedMs) {
      if (!onlineHost || advanceRule !== 'firstCorrect' || fastestCorrectAtHostMs !== null) return;
      const startAt = onlineStartEpochByPlayer[playerId];
      if (!Number.isFinite(startAt)) return;
      fastestCorrectAtHostMs = startAt + Math.max(0, Number(elapsedMs) || 0);
      broadcastOnline({ type: 'answerCutoff', index: onlineQuestionIndex, cutoffHostMs: fastestCorrectAtHostMs });
      startFirstCorrectCountdown(fastestCorrectAtHostMs);
      const remaining = Math.max(0, fastestCorrectAtHostMs - Date.now());
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      onlineQuestionTimer = setTimeout(() => {
         players.forEach(player => {
            if (!Object.prototype.hasOwnProperty.call(onlineAnswers, player.id)) {
               onlineAnswers[player.id] = -1;
               onlineAnswerTimes[player.id] = Math.max(0, fastestCorrectAtHostMs - (onlineStartEpochByPlayer[player.id] || fastestCorrectAtHostMs));
               onlineAnswerAbsTimes[player.id] = fastestCorrectAtHostMs;
               onlineAnswerOrder.push(player.id);
            }
         });
         maybeFinishOnlineQuestion();
      }, remaining + 120);
   }
   function broadcastAnswerProgress() {
      if (!onlineHost) return;
      const answered = players.filter(player => Object.prototype.hasOwnProperty.call(onlineAnswers, player.id))
         .map(player => ({ id: player.id, name: player.name, elapsedMs: onlineAnswerTimes[player.id] ?? null, choice: onlineAnswers[player.id] }));
      broadcastOnline({ type: 'answerProgress', index: onlineQuestionIndex, answered, total: players.length });
   }
   function submitOnlineAnswer(i) {
      if (locked || !onlineGame) return;
      locked = true;
      if (i < 0) onlineLocalTimedOut = true;
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      if (onlineCutoffDisplayTimer) clearInterval(onlineCutoffDisplayTimer);
      onlineCutoffDisplayTimer = null;
      $('answers').querySelectorAll('button').forEach(b => b.disabled = true);
      const elapsedMs = onlineLocalAnswerStartedAt ? Math.max(0, Math.round(performance.now() - onlineLocalAnswerStartedAt)) : 0;
      if (onlineHost) {
         onlineAnswers[onlinePlayerId] = i; onlineAnswerTimes[onlinePlayerId] = elapsedMs;
         onlineAnswerAbsTimes[onlinePlayerId] = (onlineStartEpochByPlayer[onlinePlayerId] || Date.now()) + elapsedMs;
         onlineAnswerOrder.push(onlinePlayerId);
         if (i >= 0 && i === onlineDeck[onlineQuestionIndex]?.a) setFirstCorrectCutoff(onlinePlayerId, elapsedMs);
         broadcastAnswerProgress();
         maybeFinishOnlineQuestion();
      } else {
         const c = connections[0];
         if (c && c.open) c.send({
            type: 'answer', index: onlineQuestionIndex, choice: i,
            elapsedMs, clientAnsweredAt: Date.now()
         });
         $('feedback').className = 'feedback';
         $('feedback').textContent = i < 0 ? 'Temps écoulé : tu ne peux plus répondre. Tu verras les joueurs ayant répondu et leurs chronos.' : 'Réponse envoyée. En attente des autres joueurs…';
      }
   }
   function maybeFinishOnlineQuestion() {
      if (!onlineHost) return;
      const q = onlineDeck[onlineQuestionIndex];
      const everyoneAnswered = players.every(p => Object.prototype.hasOwnProperty.call(onlineAnswers, p.id));
      // On collecte toutes les réponses (ou expirations) avant de classer :
      // l'ordre d'arrivée réseau ne doit jamais décider du joueur le plus rapide.
      if (!everyoneAnswered) return;
      onlineAnswerOrder.sort((a, b) => (onlineAnswerAbsTimes[a] ?? Number.MAX_SAFE_INTEGER) - (onlineAnswerAbsTimes[b] ?? Number.MAX_SAFE_INTEGER));
      finishOnlineQuestion(q);
   }
   function finishOnlineQuestion(q) {
      const correctPlayers = onlineAnswerOrder.filter(id => onlineAnswers[id] === q.a).map(id => players.find(player => player.id === id)).filter(Boolean);
      const basePoints = Math.max(1, Number(window.QuizConfig?.pointsPerCorrectAnswer) || 100);
      const fastestCorrectId = correctPlayers[0]?.id || null;
      if (onlineTeamMode) {
         if (teamScoringRule === 'firstCorrect') {
            if (correctPlayers.length) onlineTeamScores[correctPlayers[0].team]++;
         } else correctPlayers.forEach(player => onlineTeamScores[player.team]++);
         if (advanceRule === 'fastestBonus' && fastestCorrectId) {
            const fastestTeam = correctPlayers[0].team;
            onlineTeamScores[fastestTeam] = Number(onlineTeamScores[fastestTeam] || 0) + 0.5;
         }
      } else correctPlayers.forEach(player => {
         const bonus = advanceRule === 'fastestBonus' && player.id === fastestCorrectId ? 1.5 : 1;
         player.score = (player.score || 0) + Math.round(basePoints * bonus);
      });
      const result = { type: 'questionResult', index: onlineQuestionIndex, answers: onlineAnswers, answerTimes: onlineAnswerTimes, answerAbsTimes: onlineAnswerAbsTimes, answerOrder: onlineAnswerOrder, correct: q.a, players: onlineRosterData(), teamScores: onlineTeamScores, teamNames: onlineTeamNames, teamMode: onlineTeamMode, teamScoringRule, advanceRule, basePoints, fastestCorrectId, ex: q.ex || '' };
      broadcastOnline(result); showOnlineResult(result);
   }
   function showOnlineResult(m) {
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      const q = onlineDeck[onlineQuestionIndex]; if (!q) return;
      players = (m.players || players).map(p => ({ ...p }));
      onlineTeamMode = !!m.teamMode;
      onlineTeamScores = m.teamScores || onlineTeamScores;
      onlineTeamNames = m.teamNames || onlineTeamNames;
      const myChoice = m.answers?.[onlinePlayerId];
      const correct = myChoice === m.correct;
      if (!m._statsRecorded) { m._statsRecorded = true; saveQuestionStat(activeGameMode === 'challenge' ? 'challenge' : 'multi', selectedTopic, correct, Number(m.answerTimes?.[onlinePlayerId]) || 0); }
      $('answers').querySelectorAll('button').forEach((b, i) => {
         b.disabled = true;
         if (i === m.correct) b.style.border = '2px solid #159b68';
         else if (i === myChoice) b.style.border = '2px solid #d95368';
      });
      renderOnlineScores();
      $('feedback').className = 'feedback ' + (correct ? 'good' : 'bad');
      // answerOrder est trié par durée mesurée localement après le Top,
      // et non par ordre d'arrivée des paquets réseau.
      const rightAnswers = (m.answerOrder || Object.keys(m.answers || {})).filter(id => m.answers?.[id] === m.correct);
      const fastestId = rightAnswers[0];
      const fastestPlayer = players.find(player => player.id === fastestId);
      const fastestMs = fastestId ? Number(m.answerTimes?.[fastestId]) : NaN;
      const fastestLabel = fastestPlayer && Number.isFinite(fastestMs)
         ? `<div class="ex">⚡ Plus rapide : ${escapeHtml(fastestPlayer.name)} (${(fastestMs / 1000).toFixed(2).replace('.', ',')} s)${m.advanceRule === 'fastestBonus' && !m.teamMode ? ` · +${Math.round((Number(m.basePoints) || 100) * 0.5)} points de bonus` : ''}</div>` : '';
      const timingSummary = players.map(player => {
         const id = player.id, ms = Number(m.answerTimes?.[id]), choice = m.answers?.[id];
         const label = escapeHtml(player.name);
         const timing = choice === undefined || choice < 0 ? 'temps écoulé / sans réponse' : `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
         const answerLabel = Number.isInteger(choice) && choice >= 0 && choice !== m.correct
            ? ` · Réponse : ${escapeHtml(q.opts[choice] || '—')}` : '';
         return `<div class="small">${label} : ${timing}${answerLabel}</div>`;
      }).join('');
      const awardedTeams = m.teamScoringRule === 'firstCorrect' ? rightAnswers.slice(0, 1) : rightAnswers;
      const teamPoints = awardedTeams.reduce((totals, id) => { const player = players.find(item => item.id === id); if (player) totals[player.team] = (totals[player.team] || 0) + 1; return totals; }, {});
      const teamSummary = Object.entries(teamPoints).map(([team, points]) => `${escapeHtml(onlineTeamNames[Number(team)])} +${points}`).join(' · ');
      const baseAward = Math.max(1, Number(m.basePoints) || Number(window.QuizConfig?.pointsPerCorrectAnswer) || 100);
      const isFastestCorrect = correct && onlinePlayerId === fastestId;
      const answerStatus = m.teamMode
         ? `${teamSummary || 'Aucun point d’équipe'}${correct && fastestPlayer && !isFastestCorrect ? ` · Bonne réponse, mais ${escapeHtml(fastestPlayer.name)} a été plus rapide.` : ''}`
         : (myChoice === undefined || myChoice < 0
            ? 'Temps écoulé : tu n’as pas pu répondre.'
            : !correct
               ? 'Raté !'
               : isFastestCorrect && m.advanceRule === 'fastestBonus'
                  ? `Bonne réponse ! Tu es le plus rapide : +${Math.round(baseAward * 1.5)} points.`
                  : m.advanceRule === 'fastestBonus' && fastestPlayer
                     ? `Bonne réponse, mais ${escapeHtml(fastestPlayer.name)} a été plus rapide : +${baseAward} points.`
                     : `Bonne réponse ! +${baseAward} points.`);
      $('feedback').innerHTML = `${answerStatus} Bonne réponse : ${q.opts[m.correct]}` + fastestLabel + (timingSummary ? `<div class="timing-summary"><strong>Chronos des joueurs</strong>${timingSummary}</div>` : '') + ((m.ex || q.ex) ? `<div class="ex">💡 ${m.ex || q.ex}</div>` : '');
      if (onlineHost) { $('next').style.display = 'block'; $('next').textContent = onlineQuestionIndex === onlineDeck.length - 1 ? 'Voir les résultats' : 'Question suivante'; }
      else { $('next').style.display = 'none'; $('turnLabel').textContent = 'En attente de la question suivante…' }
   }
   function advanceOnlineQuestion() {
      if (!onlineHost || !onlineGame) return;
      onlineQuestionIndex++;
      if (onlineQuestionIndex >= onlineDeck.length) { finishOnlineGame(); return }
      const msg = { type: 'nextQuestion', index: onlineQuestionIndex };
      broadcastOnline(msg); renderOnlineQuestion();
   }
   // Classement podium commun aux défis et aux salons en ligne.
   function podiumHTML(entries, scoreLabel = 'points') {
      const sorted = [...entries].sort((a, b) => (b.score || 0) - (a.score || 0));
      const winnerScore = sorted[0]?.score || 0;
      const tied = sorted.filter(item => (item.score || 0) === winnerScore);
      const medals = ['🥇', '🥈', '🥉'];
      return `<section class="quiz-podium-wrap">
         <div class="quiz-winner-banner"><span class="winner-crown">👑</span><strong>${tied.length > 1 ? 'Égalité en tête !' : ' GRAND GAGNANT !'}</strong><span>${tied.map(item => escapeHtml(item.name)).join(' & ')}</span></div>
         <div class="quiz-podium">${sorted.slice(0, 3).map((item, index) => `<div class="podium-place place-${index + 1}"><span class="podium-medal">${medals[index]}</span><div class="podium-avatar">${item.avatar ? avatarMarkup(item.avatar, item.customAvatar) : '🏆'}</div><strong>${escapeHtml(item.name)}</strong><b>${item.score || 0} ${scoreLabel}</b><span class="podium-step">${index + 1}</span></div>`).join('')}</div>
         ${sorted.length > 3 ? `<div class="podium-rest">${sorted.slice(3).map((item,index)=>`${index+4}. ${escapeHtml(item.name)} — ${item.score || 0} ${scoreLabel}`).join('<br>')}</div>` : ''}
      </section>`;
   }
   function launchWinnerConfetti() {
      const game = $('game');
      game.querySelectorAll('.winner-confetti').forEach(node => node.remove());
      for (let i = 0; i < 54; i++) {
         const piece = document.createElement('i');
         piece.className = 'winner-confetti';
         piece.style.left = `${Math.random() * 100}%`;
         piece.style.setProperty('--fall-delay', `${Math.random() * 0.9}s`);
         piece.style.setProperty('--fall-duration', `${2.1 + Math.random() * 1.8}s`);
         piece.style.setProperty('--spin', `${Math.random() * 900 - 450}deg`);
         game.appendChild(piece);
         setTimeout(() => piece.remove(), 4300);
      }
   }

   function startOnlineRematch() {
      gameStatRecorded = false;
      if (!onlineHost || !peer || !connections.some(c => c && c.open)) return;
      if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
      onlineQuestionTimer = null;
      players.forEach(player => { player.score = 0; });
      onlineTeamScores = [0, 0];
      onlineAnswers = {}; onlineAnswerTimes = {}; onlineAnswerOrder = [];
      onlineVoiceReady = new Set(); onlineQuestionStarted = false;
      onlineLocalAnswerStartedAt = 0; locked = false;
      onlineDeck = buildDeck(Number($('questionCount').value) || Number(window.QuizConfig.onlineQuestions) || 15, selectedTopic);
      onlineQuestionIndex = 0;
      const msg = { type: 'gameStart', deck: onlineDeck, players: onlineRosterData(), advanceRule, teamScoringRule, teamMode: onlineTeamMode, teamScores: onlineTeamScores, teamNames: onlineTeamNames, voiceId: window.QuizVoice ? window.QuizVoice.voiceId() : '' };
      broadcastOnline(msg);
      enterOnlineGame();
   }

   async function persistOnlineResults() {
      if (!onlineHost || !supabaseRoomId || !window.DQSupabase?.client) return;
      const rows = players.filter(p => p.userId).map(p => ({
         user_id: p.userId, display_name_snapshot: p.name, avatar_snapshot: p.avatar || null,
         final_score: Number(p.score || 0), correct_count: Number(p.correct || 0),
         wrong_count: Number(p.wrong || 0), is_winner: !onlineTeamMode && p.score === Math.max(...players.map(x => x.score || 0))
      }));
      if (rows.length < 2) return;
      const { error } = await window.DQSupabase.client.rpc('save_room_results', { p_room_id: supabaseRoomId, p_results: rows });
      if (error) console.warn('Historique de partie non enregistré :', error.message);
      else loadFriendComparisons();
   }
   function finishOnlineGame() {
      onlineGame = false;
      if (onlineHost) persistOnlineResults();
      if (onlineHost && !onlineTeamMode) { const topScore = Math.max(...players.map(p => Number(p.score || 0))); const winners = players.filter(p => Number(p.score || 0) === topScore); if (winners.length === 1) onlineSeriesWins[winners[0].userId || winners[0].id] = (onlineSeriesWins[winners[0].userId || winners[0].id] || 0) + 1; }
      if (supabaseRoomId && window.DQSupabase?.client) window.DQSupabase.client.from('game_rooms').update({ status: 'finished', finished_at: new Date().toISOString() }).eq('id', supabaseRoomId).then(() => {});
      if (!gameStatRecorded) { gameStatRecorded = true; saveGameStat(activeGameMode === 'challenge' ? 'challenge' : 'multi'); }
      $('roundLabel').textContent = 'Partie terminée';
      $('turnLabel').textContent = 'Classement final';
      $('question').textContent = 'Bravo à tous !';
      $('answers').innerHTML = '';
      $('feedback').className = 'feedback good';
      if (onlineTeamMode) {
         const ranking = onlineTeamNames.map((name, team) => ({ name, score: onlineTeamScores[team] || 0 }));
         $('feedback').innerHTML = podiumHTML(ranking, 'points');
      } else {
         $('feedback').innerHTML = podiumHTML(players, 'points');
      }
      launchWinnerConfetti();
      const seriesLine = Object.entries(onlineSeriesWins).map(([id,wins]) => {
         const player = players.find(p => (p.userId || p.id) === id);
         return player ? `${escapeHtml(player.name)} : ${wins} victoire(s)` : '';
      }).filter(Boolean).join(' · ');
      const rematch = `<div class="rematch-actions">
         <p><strong>Confrontation</strong></p><p class="small">${seriesLine || 'La série commence !'}</p>
         <p>Envie de continuer ? Demande une revanche ou une belle.</p>
         <div class="rematch-choice"><button class="btn full" id="requestRevenge">🔁 Demander une revanche</button><button class="btn soft full" id="requestBelle">🏆 Demander la belle</button></div>
         <div id="rematchIncoming"></div><p class="small" id="rematchStatus"></p>
      </div>`;
      $('feedback').insertAdjacentHTML('beforeend', rematch);
      $('next').style.display = 'block'; $('next').textContent = 'Retour au menu';
      if (onlineHost) broadcastOnline({ type: 'gameFinished', players: onlineRosterData(), teamMode: onlineTeamMode, teamScores: onlineTeamScores, teamNames: onlineTeamNames, seriesWins: onlineSeriesWins });
      $('next').onclick = () => { if (peer) { try { peer.destroy() } catch (e) { } } peer = null; connections = []; onlineHost = false; onlineGame = false; show('home') };
      const sendRequest = kind => {
         if (onlineHost) { broadcastOnline({ type: 'rematchOffer', kind, requester: players[0]?.name || 'L’hôte' }); $('rematchStatus').textContent = 'Proposition envoyée aux joueurs.'; showStartRematch(); }
         else { connections[0]?.send({ type: 'rematchRequest', kind, requester: players.find(p => p.id === onlinePlayerId)?.name || 'Un joueur' }); $('rematchStatus').textContent = 'Demande envoyée à l’hôte.'; }
         $('requestRevenge').disabled = true; $('requestBelle').disabled = true;
      };
      $('requestRevenge').onclick = () => sendRequest('revenge');
      $('requestBelle').onclick = () => sendRequest('belle');
      function showHostRematchDecision(kind, requester, requesterPeer) {
         const incoming = $('rematchIncoming'); if (!incoming) return;
         incoming.innerHTML = `<p>${escapeHtml(requester)} propose ${kind === 'belle' ? 'une belle' : 'une revanche'}.</p><div class="rematch-choice"><button class="btn" id="acceptHostRematch">Accepter</button><button class="btn soft" id="declineHostRematch">Décliner</button></div>`;
         $('acceptHostRematch').onclick = () => { broadcastOnline({ type: 'rematchOffer', kind, requester, requesterPeer }); $('rematchStatus').textContent = 'Proposition acceptée et transmise aux autres joueurs.'; showStartRematch(); };
         $('declineHostRematch').onclick = () => { broadcastOnline({ type: 'rematchDeclined', kind }); $('rematchStatus').textContent = 'Tu as décliné la proposition.'; incoming.innerHTML = ''; };
      }
      function showStartRematch() {
         if (!$('startRematch')) $('rematchIncoming').insertAdjacentHTML('beforeend','<button class="btn full" id="startRematch">Démarrer la partie suivante</button>');
         $('startRematch').onclick = startOnlineRematch;
      }
      $('feedback')._showHostRematchDecision = showHostRematchDecision;
      $('feedback')._showStartRematch = showStartRematch;
   }
   // ===== Protocole réseau : messages hôte / invités =====
   function handleOnlineData(c, m) {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'clockPing' && !onlineHost) {
         c.send({ type: 'clockPong', hostSentAt: Number(m.hostSentAt) || 0, clientAt: Date.now() });
         return;
      }
      if (m.type === 'clockOffset' && !onlineHost) {
         hostClockOffsetMs = Number(m.offsetMs) || 0;
         return;
      }
      if (m.type === 'clockPong' && onlineHost) {
         const hostSentAt = Number(m.hostSentAt) || Date.now();
         const clientAt = Number(m.clientAt) || Date.now();
         const rtt = Math.max(0, Date.now() - hostSentAt);
         peerClockOffsets[c.peer] = hostSentAt + rtt / 2 - clientAt;
         c.send({ type: 'clockOffset', offsetMs: peerClockOffsets[c.peer] });
         return;
      }
      if (m.type === 'join' && onlineHost && !onlineGame) {
         const maxPlayers = activeGameMode === 'challenge' ? 2 : 8;
         if (players.length >= maxPlayers) { c.send({ type: 'rejected', reason: `Ce salon est complet (${maxPlayers} joueurs maximum).` }); return }
         const name = String(m.name || 'Joueur').trim().slice(0, 18) || 'Joueur';
         if (!players.some(p => p.id === c.peer)) {
            players.push({ id: c.peer, userId: m.userId || null, name, avatar: String(m.avatar || AVATARS[0]), customAvatar: String(m.customAvatar || ''), score: 0, team: players.length % 2 });
            connections.push(c);
         }
         const roster = onlineRosterData();
         c.send({ type: 'joined', players: roster, hostId: onlinePlayerId });
         c.send({ type: 'clockPing', hostSentAt: Date.now() });
         broadcastOnline({ type: 'roster', players: roster });
         updateOnlineRosterUI();
         $('netStatus').textContent = 'Un joueur a rejoint le salon.';
         window.DQFriends?.renderRoomLobby?.(supabaseRoomId, players);
         return;
      }
      if (m.type === 'answerWindowStarted' && onlineHost && onlineGame && m.index === onlineQuestionIndex) {
         if (players.some(player => player.id === c.peer)) {
            onlineStartEpochByPlayer[c.peer] = Number(m.clientStartAt) + (peerClockOffsets[c.peer] || 0);
         }
         return;
      }
      if (m.type === 'voiceReady' && onlineHost && onlineGame && m.index === onlineQuestionIndex) {
         if (players.some(player => player.id === c.peer)) {
            onlineVoiceReady.add(c.peer);
            maybeStartOnlineQuestion(onlineDeck[onlineQuestionIndex]?.q || '');
         }
         return;
      }
      if (m.type === 'answer' && onlineHost && onlineGame && m.index === onlineQuestionIndex) {
         if (players.some(p => p.id === c.peer) && !Object.prototype.hasOwnProperty.call(onlineAnswers, c.peer)) {
            const reportedElapsed = Math.max(0, Number(m.elapsedMs) || 0);
            // L'instant de validation est converti sur l'horloge de l'hôte.
            // Le temps écoulé reste la référence d'affichage, l'instant absolu
            // sert au classement et au contrôle strict de l'échéance.
            const clientAnsweredAt = Number(m.clientAnsweredAt);
            const absoluteAt = Number.isFinite(clientAnsweredAt)
               ? clientAnsweredAt + (peerClockOffsets[c.peer] || 0)
               : (onlineStartEpochByPlayer[c.peer] || Date.now()) + reportedElapsed;
            const startAt = onlineStartEpochByPlayer[c.peer];
            const elapsed = Number.isFinite(startAt) ? Math.max(0, absoluteAt - startAt) : reportedElapsed;
            const lateForFirstCorrect = advanceRule === 'firstCorrect'
               && fastestCorrectAtHostMs !== null
               && absoluteAt > fastestCorrectAtHostMs;
            onlineAnswers[c.peer] = lateForFirstCorrect ? -1 : Number(m.choice);
            onlineAnswerTimes[c.peer] = elapsed;
            onlineAnswerAbsTimes[c.peer] = absoluteAt;
            onlineAnswerOrder.push(c.peer);
            if (!lateForFirstCorrect && Number(m.choice) === onlineDeck[onlineQuestionIndex]?.a) setFirstCorrectCutoff(c.peer, Number.isFinite(startAt) ? absoluteAt - startAt : elapsed);
            broadcastAnswerProgress();
            maybeFinishOnlineQuestion();
         }
         return;
      }
      if (m.type === 'rematchRequest' && onlineHost) {
         $('feedback')?._showHostRematchDecision?.(m.kind === 'belle' ? 'belle' : 'revenge', m.requester || 'Un joueur', c.peer);
         return;
      }
      if (m.type === 'rematchOffer' && !onlineHost) {
         if (m.requesterPeer && m.requesterPeer === onlinePlayerId) { if ($('rematchStatus')) $('rematchStatus').textContent = 'L’hôte a accepté ta demande. La partie suivante se prépare.'; return; }
         const incoming = $('rematchIncoming');
         if (incoming) {
            incoming.innerHTML = `<p>${escapeHtml(m.requester || 'Un joueur')} propose ${m.kind === 'belle' ? 'une belle' : 'une revanche'} !</p><div class="rematch-choice"><button class="btn" id="acceptRematch">Accepter</button><button class="btn soft" id="declineRematch">Décliner</button></div>`;
            $('acceptRematch').onclick = () => { c.send({ type: 'rematchVote', accepted: true, kind: m.kind }); $('rematchStatus').textContent = 'Tu as accepté. En attente du lancement…'; $('acceptRematch').disabled = true; $('declineRematch').disabled = true; };
            $('declineRematch').onclick = () => { c.send({ type: 'rematchVote', accepted: false, kind: m.kind }); $('rematchStatus').textContent = 'Tu as décliné la proposition.'; $('acceptRematch').disabled = true; $('declineRematch').disabled = true; };
         }
         return;
      }
      if (m.type === 'rematchDeclined' && !onlineHost) {
         if ($('rematchStatus')) $('rematchStatus').textContent = 'La proposition a été déclinée.';
         return;
      }
      if (m.type === 'rematchVote' && onlineHost) {
         if (m.accepted) {
            $('rematchStatus') && ($('rematchStatus').textContent = 'Revanche acceptée !');
            if (!$('startRematch')) $('rematchIncoming')?.insertAdjacentHTML('beforeend', '<button class="btn full" id="startRematch">Démarrer la partie suivante</button>');
            $('startRematch').onclick = startOnlineRematch;
         } else if ($('rematchStatus')) $('rematchStatus').textContent = 'Un joueur a refusé.';
         return;
      }
      if (m.type === 'rejected') {
         $('netStatus').textContent = m.reason || 'Impossible de rejoindre ce salon.';
         return;
      }
      if (m.type === 'joined' && !onlineHost) {
         roomRole = 'guest'; onlineGame = false; onlinePlayerId = peer.id;
         players = (m.players || []).map(p => ({ ...p }));
         $('netStatus').textContent = 'Tu as bien rejoint le salon.';
         $('roomLobbyPanel') && ($('roomLobbyPanel').hidden = false);
         $('roomLobbyNotice') && ($('roomLobbyNotice').textContent = 'Tu as rejoint le salon. L’hôte peut démarrer la partie.');
         $('startLocal').style.display = 'none'; $('createOnline').style.display = 'none'; $('joinRoomWrap').style.display = 'none';
         window.DQFriends?.renderRoomLobby?.(supabaseRoomId, players);
         if (supabaseRoomId && window.DQSupabase?.client) {
            window.DQSupabase.client.auth.getUser().then(({data}) => {
               if (data?.user) window.DQSupabase.client.rpc('set_room_peer_id', {
               p_room_id: supabaseRoomId, p_peer_id: peer?.id || onlinePlayerId
            }).then(() => {});
            });
         }
         $('joinRoomWrap').style.display = 'none'; $('createOnline').style.display = 'none'; $('startLocal').style.display = 'none';
         updateOnlineRosterUI('En attente du lancement par l’hôte');
         return;
      }
      if (m.type === 'roster' && !onlineHost) {
         players = (m.players || []).map(p => ({ ...p }));
         if (m.departed?.name) {
            $('netStatus').textContent = `${m.departed.name} a quitté le salon.`;
            if (onlineGame && $('turnLabel')) $('turnLabel').textContent = `${m.departed.name} a quitté le salon · La partie continue.`;
         }
         updateOnlineRosterUI('En attente du lancement par l’hôte');
         window.DQFriends?.renderRoomLobby?.(supabaseRoomId, players); return;
      }
      if (m.type === 'roomStopped' && !onlineHost) {
         showRoomStopped(m.reason || 'L’hôte a arrêté le salon.');
         return;
      }
      if (m.type === 'gameStart' && !onlineHost) {
         players = (m.players || []).map(p => ({ ...p }));
         advanceRule = m.advanceRule || 'firstCorrect'; teamScoringRule = m.teamScoringRule || 'firstCorrect';
         onlineTeamMode = !!m.teamMode; onlineTeamScores = m.teamScores || [0, 0]; onlineTeamNames = m.teamNames || onlineTeamNames;
         onlineDeck = m.deck || []; onlineQuestionIndex = 0; window.onlineHostVoiceId = m.voiceId || ''; onlineGame = true;
         $('netStatus').textContent = 'La partie commence !'; enterOnlineGame(); return;
      }
      if (m.type === 'questionRead' && !onlineHost && m.index === onlineQuestionIndex) {
         // Chaque invité active ses réponses uniquement après avoir entendu
         // l'intégralité de la question puis le Top sur son propre appareil.
         beginLocalAnswerWindow(String(m.text || ''));
         return;
      }
      if (m.type === 'answerCutoff' && !onlineHost && m.index === onlineQuestionIndex) {
         // L'échéance est absolue sur l'horloge hôte, puis convertie localement.
         // L'hôte contrôle à nouveau l'horodatage de chaque réponse reçue.
         const localCutoff = Number(m.cutoffHostMs) - hostClockOffsetMs;
         startFirstCorrectCountdown(Number(m.cutoffHostMs));
         const remaining = Math.max(0, localCutoff - Date.now());
         if (onlineQuestionTimer) clearTimeout(onlineQuestionTimer);
         onlineQuestionTimer = setTimeout(() => { if (!locked) submitOnlineAnswer(-1); }, remaining);
         return;
      }
      if (m.type === 'answerProgress' && !onlineHost && m.index === onlineQuestionIndex) {
         const lines = (m.answered || []).map(item => {
            const seconds = Number.isFinite(Number(item.elapsedMs)) ? ` · ${(Number(item.elapsedMs) / 1000).toFixed(2).replace('.', ',')} s` : '';
            const picked = Number.isInteger(item.choice) && item.choice >= 0 ? ` · Réponse : ${escapeHtml(onlineDeck[onlineQuestionIndex]?.opts?.[item.choice] || '')}` : '';
            return `${escapeHtml(item.name)}${seconds}${picked}`;
         });
         if (lines.length) {
            const timeoutText = onlineLocalTimedOut ? 'Temps écoulé. ' : '';
            $('feedback').className = 'feedback';
            $('feedback').innerHTML = `${timeoutText}Joueurs ayant répondu (${lines.length}/${m.total}) :<br>${lines.join('<br>')}`;
         }
         return;
      }
      if (m.type === 'questionResult' && !onlineHost && m.index === onlineQuestionIndex) {
         showOnlineResult(m); return;
      }
      if (m.type === 'nextQuestion' && !onlineHost) {
         onlineQuestionIndex = m.index; renderOnlineQuestion(); return;
      }
      if (m.type === 'gameFinished' && !onlineHost) {
         players = (m.players || players).map(p => ({ ...p })); onlineTeamMode = !!m.teamMode;
         onlineTeamScores = m.teamScores || onlineTeamScores; onlineTeamNames = m.teamNames || onlineTeamNames; onlineSeriesWins = m.seriesWins || onlineSeriesWins; finishOnlineGame(); return;
      }
   }
   // Pont entre les invitations Supabase et le transport PeerJS déjà utilisé par le jeu.
   window.DQOnline = {
      currentMode: () => activeGameMode,
      currentRoster: () => onlineRosterData(),
      roomInfo: () => peer && onlineHost && supabaseRoomId ? ({ peerId: peer.id, roomCode: roomId.toUpperCase(), supabaseRoomId, gameMode: activeGameMode, topicId: selectedTopic }) : null,
      kickRoomPlayer: peerId => {
         const connection = connections.find(item => item.peer === peerId);
         if (connection) { try { connection.close(); } catch (_) {} }
      },
      acceptInvite: async invitation => {
         activeGameMode = invitation.game_mode || 'multiplayer';
         supabaseRoomId = invitation.room_id || null;
         onlineRoomStopped = false;
         selectedTopic = invitation.topic_id || selectedTopic;
         if ($('challengePlayMode') && activeGameMode === 'challenge') $('challengePlayMode').value = 'online';
         const localProfile = (() => { try { return JSON.parse(localStorage.getItem('player_profile_v1') || '{}'); } catch (_) { return {}; } })();
         $('onlinePlayerName').value = localProfile.name || $('onlinePlayerName').value || 'Joueur';
         show('setup'); updateSetupActions(); window.DQFriends?.renderModeInvitations?.(activeGameMode);
         $('roomLobbyPanel') && ($('roomLobbyPanel').hidden = false);
         if (!invitation.room_code) throw new Error('Cette invitation ne contient pas de code de salon valide.');
         connectToRoom(invitation.room_code);
      }
   };
   $('createOnline').onclick = async () => {
      if (!selectedTopic) { $('netStatus').textContent = 'Choisis une thématique avant de créer le salon.'; return }
      if (!window.Peer) { $('netStatus').textContent = 'Connexion réseau indisponible. Recharge la page avec Internet.'; return }
      const name = $('onlinePlayerName').value.trim();
      if (!name) { $('netStatus').textContent = 'Choisis ton pseudo avant de créer le salon.'; $('onlinePlayerName').focus(); return }
      if (peer) { try { peer.destroy() } catch (e) { } }
      onlineTeamMode = $('teamMode').value === 'teams';
      onlineTeamNames = [$('teamA').value.trim() || 'Équipe A', $('teamB').value.trim() || 'Équipe B'];
      onlineTeamScores = [0, 0];
      const hostUser = await window.DQSupabase?.user?.(); players = [{ id: '', userId: hostUser?.id || null, name, ...profileAvatarIdentity(), score: 0, team: 0 }]; connections = []; supabaseRoomId = null; onlineRoomStopped = false; onlineHost = true; onlineGame = false; roomRole = 'host';
      saveMultiIdentity(name);
      $('netStatus').textContent = 'Création du salon…'; $('createOnline').style.display = 'none'; $('joinRoomWrap').style.display = 'none'; $('startLocal').style.display = 'none';
      $('onlineRoster').style.display = 'block'; $('onlineRoster').textContent = 'Création du salon…';
      peer = new Peer('drolequizz-' + Math.random().toString(36).slice(2, 8), PEER_OPTS);
      peer.on('open', id => {
         onlinePlayerId = id; players[0].id = id; roomId = id.replace('drolequizz-', '');
         $('netStatus').textContent = 'Salon créé. Choisis comment inviter tes joueurs.';
         updateOnlineRosterUI(); $('hostStart').style.display = 'block';
         const sharePanel = $('roomSharePanel');
         if (sharePanel) {
            sharePanel.hidden = false;
            $('shareRoomCode').textContent = roomId.toUpperCase();
            $('copyRoomCode')?.addEventListener('click', () => navigator.clipboard?.writeText(roomId.toUpperCase()));
            $('copyOwnFriendCode')?.addEventListener('click', () => {
               const friendCode = $('myFriendCode')?.textContent || '';
               if (friendCode && friendCode !== '—' && friendCode !== 'Code en création') navigator.clipboard?.writeText(friendCode);
               else $('netStatus').textContent = 'Connecte-toi à ton compte pour disposer de ton code ami.';
            });
         }
         // Enregistre le salon pour que les invitations privées puissent le référencer.
         (async () => {
            const db = window.DQSupabase?.client;
            const user = await window.DQSupabase?.user?.();
            if (!db || !user) { $('netStatus').textContent = 'Salon prêt. Connecte-toi à ton compte pour inviter tes amis directement.'; return; }
            const { data, error } = await db.from('game_rooms').insert({ room_code: roomId.toUpperCase(), game_mode: activeGameMode, host_id: user.id, topic_id: selectedTopic, status: 'waiting', max_players: activeGameMode === 'challenge' ? 2 : 8 }).select('id').single();
            if (error) { $('netStatus').textContent = 'Salon prêt, mais invitations entre amis indisponibles : ' + error.message; return; }
            supabaseRoomId = data.id;
            window.dispatchEvent(new CustomEvent('dq-room-ready'));
            window.DQFriends?.renderRoomLobby?.(supabaseRoomId, players);
         })();
      });
      peer.on('connection', c => {
         c.on('data', m => handleOnlineData(c, m));
         c.on('open', () => c.send({ type: 'clockPing', hostSentAt: Date.now() }));
         c.on('close', () => {
            connections = connections.filter(x => x !== c);
            handleRoomMemberLeft(c.peer);
         });
         c.on('error', () => { $('netStatus').textContent = 'Une connexion avec un joueur a échoué.' });
      });
      peer.on('error', err => { $('netStatus').textContent = 'Erreur de salon : ' + (err.type || 'connexion') });
   };
   async function connectToRoom(codeOverride) {
      const code = String(codeOverride || $('roomCode').value).trim().toLowerCase(), name = $('onlinePlayerName').value.trim();
      if (!window.Peer) { $('netStatus').textContent = 'Connexion réseau indisponible. Recharge la page avec Internet.'; return }
      if (!name) { $('netStatus').textContent = 'Choisis ton pseudo avant de rejoindre le salon.'; $('onlinePlayerName').focus(); return }
      if (!code) { $('netStatus').textContent = 'Saisis le code du salon.'; return }
      if (peer) { try { peer.destroy() } catch (e) { } }
      const joiningUser = await window.DQSupabase?.user?.();
      if (joiningUser && window.DQSupabase?.client) {
         const joinedRoom = await window.DQSupabase.client.rpc('join_room_by_code', { p_room_code: code.toUpperCase() });
         if (joinedRoom.error) { $('netStatus').textContent = joinedRoom.error.message; return; }
         supabaseRoomId = joinedRoom.data;
      }
      $('netStatus').textContent = 'Connexion au salon…';
      peer = new Peer(undefined, PEER_OPTS);
      let acknowledged = false;
      const timeout = setTimeout(() => { if (!acknowledged) $('netStatus').textContent = 'Aucune réponse du salon. Vérifie le code ou demande à l’hôte de recréer le salon.' }, 12000);
      peer.on('open', () => {
         onlinePlayerId = peer.id;
         const c = peer.connect('drolequizz-' + code, { reliable: true }); connections = [c];
         c.on('open', async () => { const identity = profileAvatarIdentity(); c.send({ type: 'join', name, ...identity, userId: joiningUser?.id || null }); saveMultiIdentity(name) });
         c.on('data', m => { handleOnlineData(c, m); if (m.type === 'joined') { acknowledged = true; clearTimeout(timeout) } });
         c.on('close', () => {
            if (onlineGame && !onlineRoomStopped) showRoomStopped('La connexion avec le salon a été interrompue. L’hôte a peut-être quitté la partie.');
            else $('netStatus').textContent = 'La connexion au salon est fermée.';
         });
         c.on('error', () => { clearTimeout(timeout); $('netStatus').textContent = 'Impossible de rejoindre ce salon. Vérifie le code.' });
      });
      peer.on('error', err => { clearTimeout(timeout); $('netStatus').textContent = 'Connexion impossible : ' + (err.type || 'erreur réseau') });
   };
   $('joinOnline').onclick = () => connectToRoom();

   $('hostStart').onclick = () => {
      const minPlayers = 2;
      if (!onlineHost || players.length < minPlayers) { $('netStatus').textContent = `Il faut au moins ${minPlayers} joueurs dans le salon pour démarrer.`; return }
      advanceRule = $('advanceRule').value; teamScoringRule = $('teamScoreRule').value;
      onlineTeamMode = $('teamMode').value === 'teams';
      onlineTeamNames = [$('teamA').value.trim() || 'Équipe A', $('teamB').value.trim() || 'Équipe B']; onlineTeamScores = [0, 0];
      onlineDeck = buildDeck(Number($('questionCount').value) || window.QuizConfig.questions, selectedTopic); onlineQuestionIndex = 0;
      players.forEach((player, index) => { player.score = 0; player.team = onlineTeamMode ? index % 2 : 0 });
      const msg = { type: 'gameStart', deck: onlineDeck, players: onlineRosterData(), advanceRule, teamScoringRule, teamMode: onlineTeamMode, teamScores: onlineTeamScores, teamNames: onlineTeamNames, voiceId: window.QuizVoice ? window.QuizVoice.voiceId() : '' };
      broadcastOnline(msg); if (supabaseRoomId && window.DQSupabase?.client) window.DQSupabase.client.from('game_rooms').update({ status: 'playing', started_at: new Date().toISOString() }).eq('id', supabaseRoomId).then(() => {}); $('netStatus').textContent = 'La partie est lancée !'; enterOnlineGame();
   };
   $('quit').onclick = async () => {
      const db = window.DQSupabase?.client;
      if (onlineHost && peer) {
         broadcastOnline({ type: 'roomStopped', reason: 'L’hôte a quitté le salon. La partie est terminée.' });
         if (db && supabaseRoomId) await db.from('game_rooms').update({status:'cancelled',finished_at:new Date().toISOString()}).eq('id',supabaseRoomId);
      } else if (db && supabaseRoomId) {
         const {data:{user}} = await db.auth.getUser();
         if (user) await db.from('room_members').update({member_status:'left',left_at:new Date().toISOString()}).eq('room_id',supabaseRoomId).eq('user_id',user.id);
      }
      if (peer) peer.destroy(); peer = null; connections = []; players = []; onlineHost = false; onlineGame = false; roomRole = 'local'; supabaseRoomId = null; show('home');
   };
})();