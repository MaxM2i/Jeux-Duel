
      (() => {
         const $ = id => document.getElementById(id), rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a, shuffle = a => a.sort(() => Math.random() - .5);
         const screens = ['home', 'pathScreen', 'solo', 'duelSetup', 'duel', 'localMath', 'questsScreen', 'reviewScreen', 'duoGogo', 'profileScreen'];
         function show(id) { screens.forEach(s => $(s).classList.toggle('active', s === id)); window.scrollTo(0, 0); }
         // Feedback central : affiche les points gagnés puis rejoint visuellement la jauge.
         let answerToastTimer=null, answerToastAnimationTimer=null;
         function showAnswerToast(message,kind='good',meta={}){
            let toast=$('mathAnswerToast');
            if(!toast){toast=document.createElement('div');toast.id='mathAnswerToast';toast.className='math-answer-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');document.body.appendChild(toast);}
            clearTimeout(answerToastTimer);clearTimeout(answerToastAnimationTimer);
            const pointsLine=meta.points!==undefined?`<span class="toast-points">${meta.points} pts réponse${meta.speedPoints!==undefined?` · +${meta.speedPoints} pts rapidité`:''}</span>`:'';
            const stars=meta.stars?`<span class="toast-stars">${'★'.repeat(meta.stars)}</span>`:'';
            toast.className=`math-answer-toast ${kind}`;toast.innerHTML=`<span class="toast-message">${message}</span>${pointsLine}${stars}`;
            toast.hidden=false;toast.style.transition='';toast.style.left='50%';toast.style.top='50%';toast.style.transform='translate(-50%,-50%) scale(.96)';toast.style.opacity='';
            requestAnimationFrame(()=>toast.classList.add('visible'));
            const travel=()=>{
               const target=$('soloProgress')||$('gogoProgressFill')||$('homeProgress')||$('soloPoints');
               if(!target||!toast.isConnected)return;
               const a=toast.getBoundingClientRect(),b=target.getBoundingClientRect();
               const dx=b.left+b.width/2-a.left-a.width/2,dy=b.top+b.height/2-a.top-a.height/2;
               // Animation longue et lisible : le feedback reste d'abord 3 s au centre, puis voyage vers la jauge.
               toast.style.transition='transform 1050ms cubic-bezier(.18,.72,.22,1), opacity 1050ms ease';
               toast.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.18)`;toast.style.opacity='0';
               answerToastAnimationTimer=setTimeout(()=>{toast.classList.remove('visible');toast.hidden=true;toast.style.opacity='';},1080);
            };
            // 3 000 ms de lecture avant le déplacement vers la jauge.
            answerToastTimer=setTimeout(travel,3000);
         }
         document.addEventListener('click',event=>{
            const button=event.target.closest?.('#soloValidate,#duelContinue,#mathNextLocal');const toast=$('mathAnswerToast');
            if(button&&toast&&!toast.hidden&&toast.classList.contains('visible')){
               clearTimeout(answerToastTimer);const target=$('soloProgress')||$('gogoProgressFill')||$('homeProgress')||$('soloPoints');
               if(target){const a=toast.getBoundingClientRect(),b=target.getBoundingClientRect(),dx=b.left+b.width/2-a.left-a.width/2,dy=b.top+b.height/2-a.top-a.height/2;// Un appui sur Continuer accélère le déplacement au lieu d'attendre la fin du feedback.
               toast.style.transition='transform 190ms cubic-bezier(.2,.8,.2,1),opacity 190ms ease';toast.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.15)`;toast.style.opacity='0';answerToastAnimationTimer=setTimeout(()=>{toast.hidden=true;toast.classList.remove('visible');toast.style.opacity='';},210);}
            }
         },true);
         const answerFeedbackObserver=new MutationObserver(records=>{
            const nodes=new Set(records.map(record=>record.target.nodeType===1?record.target:record.target.parentElement).filter(Boolean));
            nodes.forEach(node=>{
               const feedback=node.closest?.('.feedback');
               if(!feedback||feedback.id==='gogoFeedback')return;
               if(!feedback.classList.contains('show')){delete feedback.dataset.lastToast;return;}
               const message=(feedback.textContent||'').trim();if(!message||feedback.dataset.lastToast===message)return;
               feedback.dataset.lastToast=message;
               const kind=feedback.classList.contains('good')?'good':feedback.classList.contains('bad')?'bad':'near';
               showAnswerToast(message,kind,{points:feedback.dataset.points,speedPoints:feedback.dataset.speedPoints,stars:Number(feedback.dataset.stars)||0});
            });
         });
         answerFeedbackObserver.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class']});
         document.querySelectorAll('[data-home]').forEach(b => b.onclick = () => show('home'));
         let saved = JSON.parse(localStorage.getItem('mathrush_app_save') || '{}');
         const GAME_RULES = MathRushConfig.GAME_RULES || {EXERCISES_PER_SESSION:15,POINTS_CORRECT_ANSWER:100,STREAK_BONUS_PER_ANSWER:5,STREAK_BONUS_CAP:40,RESCUE_MIN_STREAK:20,RESCUE_POINT_COST:50,SPEED_BONUS_MAX:50,SPEED_BONUS_PER_SECOND:5,SPEED_STAR_THRESHOLDS_SECONDS:[2,4,6,8,10]};
         let section = saved.section || 1, level = saved.level || 1, points = saved.points || 0, done = saved.done || [], errors = saved.errors || [], soloLessons=saved.soloLessons||0, highScoreLessons=saved.highScoreLessons||0,friendGames=saved.friendGames||0,soloModeStats=saved.soloModeStats||{}, lifetimeBestStreak=saved.lifetimeBestStreak||0, currentGlobalStreak=Math.max(0,Number(saved.currentGlobalStreak)||0), rescueCount=Math.max(0,Number(saved.rescueCount)||0), rapidityStats=saved.rapidityStats||{totalMs:0,count:0,fastestMs:0,slowestMs:0,bonusPoints:0};
         function createTimingStats(){return{totalMs:0,count:0,fastestMs:0,slowestMs:0,bonusPoints:0};}
         // Récompense continue : 50 points à 0 s, puis 5 points de moins par seconde. Les étoiles suivent des seuils stricts.
         function getSpeedReward(elapsedMs){const seconds=Math.max(0,Number(elapsedMs)||0)/1000;const thresholds=GAME_RULES.SPEED_STAR_THRESHOLDS_SECONDS||[2,4,6,8,10];const stars=thresholds.findIndex(limit=>seconds<limit);const awardedStars=stars<0?0:thresholds.length-stars;const bonus=awardedStars?Math.max(0,Math.min(GAME_RULES.SPEED_BONUS_MAX,Math.round(GAME_RULES.SPEED_BONUS_MAX-seconds*GAME_RULES.SPEED_BONUS_PER_SECOND))):0;return{stars:awardedStars,bonus};}
         function recordTiming(stats,elapsedMs,bonus=0){if(!stats)return;const ms=Math.max(0,Number(elapsedMs)||0),priorCount=stats.count||0;stats.totalMs=(stats.totalMs||0)+ms;stats.count=priorCount+1;stats.fastestMs=priorCount?Math.min(stats.fastestMs,ms):ms;stats.slowestMs=priorCount?Math.max(stats.slowestMs||0,ms):ms;stats.bonusPoints=(stats.bonusPoints||0)+Math.max(0,Number(bonus)||0);}
         function formatDurationMs(ms){if(!Number.isFinite(ms)||ms<=0)return '—';return `${(ms/1000).toFixed(1).replace('.',',')} s`;}
         function timingSummaryHtml(stats,label='Temps de réponse'){const count=stats?.count||0,avg=count?stats.totalMs/count:0;return `<section class="timing-summary"><h3>${label}</h3><div class="timing-summary-grid"><div><small>Moyenne / réponse</small><b>${count?formatDurationMs(avg):'—'}</b></div><div><small>Plus rapide</small><b>${count?formatDurationMs(stats.fastestMs):'—'}</b></div><div><small>Plus lente</small><b>${count?formatDurationMs(stats.slowestMs):'—'}</b></div><div><small>Bonus de rapidité cumulé</small><b>+${stats?.bonusPoints||0} pts</b></div></div></section>`;}
         function mergeTimingStats(target,source){if(!source||!source.count)return;target.totalMs+=source.totalMs||0;target.count+=source.count||0;target.fastestMs=target.fastestMs?Math.min(target.fastestMs,source.fastestMs||Infinity):(source.fastestMs||0);target.slowestMs=Math.max(target.slowestMs,source.slowestMs||0);target.bonusPoints+=source.bonusPoints||0;}
         let soloMathMode=saved.soloMathMode||'mixed';
         let modeProgress = saved.modeProgress && typeof saved.modeProgress === 'object' ? saved.modeProgress : {};
         function ensureModeTrack(mode) {
            if (!modeProgress[mode]) {
               modeProgress[mode] = mode === 'mixed'
                  ? { section: saved.section || 1, level: saved.level || 1, done: Array.isArray(saved.done) ? [...saved.done] : [] }
                  : { section: 1, level: 1, done: [] };
            }
            const track = modeProgress[mode];
            track.section = Math.max(1, Math.min(MathRushConfig.SECTIONS, Number(track.section) || 1));
            track.level = Math.max(1, Math.min(MathRushConfig.LEVELS_PER_SECTION, Number(track.level) || 1));
            track.done = Array.isArray(track.done) ? track.done : [];
            return track;
         }
         function loadModeTrack() {
            const track = ensureModeTrack(soloMathMode);
            section = track.section; level = track.level; done = track.done;
         }
         loadModeTrack();
         let exIndex = 0, streak = currentGlobalStreak, best = currentGlobalStreak, correctCount = 0, exercise = null, choice = null, locked = false, startTime = 0, soloSessionStats=createTimingStats(), rescuePending=false, rescueActive=false;
         let soloSeenQuestionKeys = new Set();
         function soloQuestionKey(ex) {
            // Empêche de reproposer visuellement le même exercice dans une même leçon,
            // même si l'ordre des réponses change.
            return JSON.stringify([ex.type,ex.mode,ex.prompt,ex.a,ex.b,ex.op,ex.type==='baseTen'?ex.ans:null,ex.number,ex.unit,ex.expression,ex.pct,ex.base,ex.seq,ex.vals,ex.x,ex.y,ex.total,ex.left,ex.right,ex.lowerA,ex.lowerB,ex.rows]);
         }
         function persist() {
            modeProgress[soloMathMode] = { section, level, done: [...done] };
            localStorage.setItem('mathrush_app_save', JSON.stringify({
               section, level, points, done, errors, soloLessons, highScoreLessons,
               friendGames, soloMathMode, soloModeStats, modeProgress, lifetimeBestStreak, currentGlobalStreak, rescueCount, rapidityStats
            }));
            $('totalPoints').textContent = points;
            // Le bandeau supérieur est la référence globale : il doit suivre la série
            // persistée, même lorsque le joueur quitte le parcours solo.
            const topStreak = $('topStreak');
            if (topStreak) topStreak.textContent = String(currentGlobalStreak);
            $('homeProgress').textContent = `Section ${section} · Niveau ${level} · ${MathRushConfig.MODES.find(mode => mode.id === soloMathMode)?.label || 'Parcours'}`;
         }
         function difficultyRank() { return MathRushProgression.difficultyFor(section, level); }
         function makeMath() {
            const d = difficultyRank(); let a, b, op, ans;
            // Progression douce : additions/soustractions sans retenue au début,
            // puis tables familières (2, 3, 4, 5 et 10). Aucun décimal.
            if (d === 0) {
               op = Math.random() < .7 ? '+' : '×';
               if (op === '+') { a = rand(1, 5); b = rand(1, 5); ans = a+b; }
               else { a = [2,5,10][rand(0,2)]; b = rand(2,5); ans=a*b; }
            } else if (d <= 2) {
               op = Math.random() < .58 ? '+' : '×';
               if (op === '+') { a = rand(1, 10); b = rand(1, Math.min(10, 20-a)); ans = a+b; }
               else { a = [2,3,4,5,10][rand(0,4)]; b = rand(2,5); ans=a*b; }
            } else if (d <= 4) {
               op = ['+','−','×'][rand(0,2)];
               if(op==='+'){a=[10,20,30,40,50][rand(0,4)];b=[5,10,20,30][rand(0,3)];ans=a+b;}
               else if(op==='−'){a=[20,30,40,50,60,80,100][rand(0,6)];b=[5,10,20,30][rand(0,3)];if(b>a)b=10;ans=a-b;}
               else {a=[2,3,4,5,10][rand(0,4)];b=rand(2,10);ans=a*b;}
            } else {
               op=['+','−','×'][rand(0,2)];
               if(op==='+'){a=rand(2,12)*10;b=rand(1,8)*10;ans=a+b;}
               else if(op==='−'){a=rand(3,15)*10;b=rand(1,a/10-1)*10;ans=a-b;}
               else {a=[2,3,4,5,10][rand(0,4)];b=rand(2,12);ans=a*b;}
            }
            return {a,b,op,ans};
         }

         function makeVisualExercise(type) {
            if (type === 'percent') {
               const pct = [5, 10, 20, 25, 50][rand(0, 4)], base = [20, 40, 60, 80, 100, 200][rand(0, 5)], ans = base * pct / 100;
               const opts = shuffle([...new Set([ans, ans + Math.max(1, base / 20), Math.max(0, ans - Math.max(1, base / 20)), ans * 2])]).slice(0, 4);
               return { type, pct, base, ans, opts };
            }
            if (type === 'model') {
               const start = rand(2, 8), step = [1,2,5][rand(0,2)], fmt = n => String(n);
               const vals = [0, 1, 2].map(i => start + i * step), ans = start + 3 * step;
               const wrong = [ans + step, ans - step, ans + 2 * step];
               return { type, vals, ans, opts: shuffle([ans, ...wrong]).map(fmt), displayVals: vals.map(fmt), displayAns: fmt(ans) };
            }
            if (type === 'factors') {
               const factors = [2, 3, 5, 7], a = factors[rand(0, 3)], b = factors[rand(0, 3)], c = factors[rand(0, 3)], missing = [a, b, c][rand(0, 2)];
               const known = [a, b, c].filter((v, i) => i !== [a, b, c].indexOf(missing));
               return { type, a, b, c, missing, known, ans: missing, opts: shuffle([...new Set([missing, missing + 1, missing + 2, Math.max(2, missing - 1)])]) };
            }
            if (type === 'equation') {
               const target = [12, 15, 18, 20, 24, 30, 36][rand(0, 6)], pairs = [];
               for (let a = 2; a <= 9; a++)if (target % a === 0) pairs.push([a, target / a]);
               const pair = pairs[rand(0, pairs.length - 1)], good = `${pair[0]} × ${pair[1]}`;
               const opts = shuffle([good, `${target} ÷ 2`, `${Math.max(1, pair[0] - 1)} × ${pair[1]}`, `${pair[0]} + ${pair[1]}`]);
               return { type, target, ans: good, opts };
            }
         }
         const SOLO_MATH_MODES = MathRushConfig.MODES;
         // Les sélecteurs Défi et Multijoueur sont générés depuis le catalogue :
         // toute évolution de config.js est automatiquement répercutée ici.
         function renderSharedMathModeCards(containerId, selectedId, onSelect) {
            const container = $(containerId);
            if (!container) return;
            const modes = (window.MathRushConfig && Array.isArray(MathRushConfig.MODES)) ? MathRushConfig.MODES : [];
            if (!modes.length) {
               container.innerHTML = '<p class="small-note mode-load-error">Les types d’exercices n’ont pas pu être chargés. Recharge la page.</p>';
               return;
            }
            container.classList.add('math-mode-grid');
            container.innerHTML = modes.map(mode =>
               `<button class="mode-card${mode.id === selectedId ? ' selected' : ''}" type="button" aria-pressed="${mode.id === selectedId}" data-math-mode="${escapeHtml(mode.id)}"><span class="mode-mark">${escapeHtml(mode.mark || '?')}</span><strong>${escapeHtml(mode.label)}</strong><small>${escapeHtml(mode.description || '')}</small></button>`
            ).join('');
            container.querySelectorAll('[data-math-mode]').forEach(button => {
               button.addEventListener('click', () => {
                  const id = button.dataset.mathMode;
                  container.querySelectorAll('.mode-card').forEach(card => {
                     const active = card === button;
                     card.classList.toggle('selected', active);
                     card.setAttribute('aria-pressed', String(active));
                  });
                  onSelect(id);
               });
            });
         }

         function makeMath() { return MathRushExercises.makeMath(difficultyRank()); }
         function makeVisualExercise(type) { return MathRushExercises.makeVisualExercise(type, rand, shuffle); }
         function makeSoloModeExercise(selectedMode) {
            return MathRushExercises.createSoloExercise(selectedMode, difficultyRank(), rand, shuffle, 'solo');
         }
         function mathStrategy(a,b,op){if(op==='×'&&b===5)return `Astuce ×5 : calcule ${a} × 10, puis divise par 2.`;if(op==='×'&&b===9)return `Astuce ×9 : calcule ${a} × 10, puis enlève ${a}.`;if(op==='×'&&b===10)return `Astuce ×10 : ajoute un zéro à ${a}.`;if(op==='+'&&b%10===0)return `Astuce : ajoute les dizaines en premier (${a} + ${b}).`;if(op==='−'&&b%10===0)return `Astuce : enlève les dizaines en premier.`;return 'Astuce : compte par bonds et repère les multiples pour calculer plus vite.';}
         function buildExercise() {
            return makeSoloModeExercise(soloMathMode);
         }
         // Modèle de curseur intégré au code : coller l'objet exporté dans config.js (CURSOR_MODEL).
         function applyConfiguredCursorModel(ex){
            const model=MathRushConfig.CURSOR_MODEL;
            if(!model||!['commonSlider','slider','line'].includes(ex.type))return ex;
            const answer=Number(ex.ans),requestedMin=Number(model.min),requestedMax=Number(model.max);
            if(Number.isFinite(requestedMin)&&Number.isFinite(requestedMax)&&requestedMax>requestedMin){ex.min=Math.min(requestedMin,answer);ex.max=Math.max(requestedMax,answer);}
            const customTicks=Array.isArray(model.ticks)?model.ticks.map(Number).filter(v=>Number.isFinite(v)&&v>=ex.min&&v<=ex.max):[];
            ex.ticks=customTicks.length?[...new Set([ex.min,...customTicks,ex.max])].sort((a,b)=>a-b):(ex.ticks||[ex.min,ex.max]);
            ex.cursorStartValue=Number.isFinite(Number(model.startValue))?Math.min(ex.max,Math.max(ex.min,Number(model.startValue))):Math.min(ex.max,Math.max(ex.min,Number(ex.ans)||ex.min));
            const wantedStep=Number(model.step)>0?Number(model.step):(ex.step||1);const aligned=Math.abs(((answer-ex.min)/wantedStep)-Math.round((answer-ex.min)/wantedStep))<1e-8;ex.cursorStep=aligned?wantedStep:(ex.step||1);ex.step=ex.cursorStep;ex.cursorModel=model;return ex;
         }
         function renderCursorScale(range, ticksHost, valueHost, ticks, min, max, currentValue) {
            if(!range||!ticksHost)return;
            const span=Math.max(1,Number(max)-Number(min));
            const thumb=Number(getComputedStyle(range).getPropertyValue('--cursor-thumb-size').replace('px',''))||28;
            ticksHost.style.position='relative';ticksHost.style.height='24px';ticksHost.innerHTML=(ticks||[]).map(n=>{
               const ratio=Math.max(0,Math.min(1,(Number(n)-Number(min))/span));
               const left=`calc(${thumb/2}px + ${ratio*100}% - ${ratio*thumb}px)`;
               return `<span style="position:absolute;left:${left};transform:translateX(-50%);white-space:nowrap">${n}</span>`;
            }).join('');
            if(valueHost){const ratio=Math.max(0,Math.min(1,(Number(currentValue)-Number(min))/span));const travel=Math.max(0,range.clientWidth-thumb);valueHost.style.position='absolute';valueHost.style.left=Math.max(0,Math.min(range.parentElement.clientWidth-valueHost.offsetWidth,range.offsetLeft+thumb/2+ratio*travel-valueHost.offsetWidth/2))+'px';valueHost.style.top='0';}
         }
         function bindCursorScale(range,ticksHost,valueHost,ticks,min,max){
            const update=()=>{if(valueHost)valueHost.textContent=String(range.value);renderCursorScale(range,ticksHost,valueHost,ticks,min,max,range.value)};
            range.addEventListener('input',update);window.addEventListener('resize',update);requestAnimationFrame(update);return update;
         }
         function styleSoloCursor(input,model){if(!input||!model)return;input.style.setProperty('--cursor-thumb-size',(Number(model.thumbSize)||28)+'px');input.style.setProperty('--cursor-track-size',(Number(model.trackSize)||10)+'px');input.style.setProperty('--cursor-color',model.color||'#4778ed');const value=input.previousElementSibling;if(value&&value.classList.contains('range-value'))value.hidden=model.showValue===false;}
         function startSolo() { loadModeTrack(); show('solo'); exIndex = 0; streak = currentGlobalStreak; best = currentGlobalStreak; correctCount = 0; rescuePending=false; rescueActive=false; soloSessionStats=createTimingStats(); soloSeenQuestionKeys=new Set(); renderSolo(); }
         function renderSolo() {
            locked = false; choice = null;
            let candidate=null, candidateKey='';
            for(let attempt=0;attempt<35;attempt++){
               candidate=applyConfiguredCursorModel(buildExercise());candidateKey=soloQuestionKey(candidate);
               if(!soloSeenQuestionKeys.has(candidateKey))break;
            }
            exercise=candidate;soloSeenQuestionKeys.add(candidateKey);startTime = Date.now();
            $('soloHelpPanel').hidden=true;$('soloHelpText').textContent='';
            $('soloLabel').textContent = `Section ${section} · Niveau ${level}`; $('soloCount').textContent = `Exercice ${exIndex + 1} / ${GAME_RULES.EXERCISES_PER_SESSION}`; $('soloProgress').style.width = (exIndex / GAME_RULES.EXERCISES_PER_SESSION * 100) + '%';
            $('soloPoints').textContent = '⭐ ' + points; $('soloStreak').textContent = '🔥 ' + currentGlobalStreak; $('soloFeedback').className = 'feedback'; $('soloFeedback').innerHTML = ''; $('soloRescuePanel').hidden=true; $('soloValidate').textContent = 'Valider'; $('soloValidate').disabled = true; $('soloValidate').style.display=''; $('soloSkip').style.display='';
            const q = $('soloQuestion');
            const priorTip=document.getElementById('soloStrategy');if(priorTip)priorTip.remove();if(exercise.op){const tip=document.createElement('div');tip.id='soloStrategy';tip.className='strategy-tip';tip.textContent=mathStrategy(exercise.a,exercise.b,exercise.op);q.before(tip);}
            if(exercise.type==='pairmatch'){renderSoloPairs(q);return;}
            if(exercise.type==='touchEquivalent'){
               const kind=exercise.presentationId||'blue-blocks';
               const max=kind==='square-100'?200:kind==='square-bar'?20:kind==='pie-chart'?(exercise.touchParts||5):12;
               const visual=count=>{
                 const n=Math.max(0,Math.min(max,Number(count)||0));
                 if(kind==='square-100')return `<span class="eq-square100-stack">${Array.from({length:Math.max(1,Math.ceil(n/100))},(_,u)=>`<span class="eq-square100" style="--unit-index:${u};margin-top:${u===0?0:-75}px;margin-left:${u===0?0:15}px">${Array.from({length:100},(_,i)=>`<i class="${u*100+i<n?'on':''}"></i>`).join('')}</span>`).join('')}</span>`;
                 if(kind==='square-bar')return `<span class="eq-squarebar-stack">${Array.from({length:Math.max(1,Math.ceil(n/10))},(_,u)=>`<span class="eq-squarebar" style="--unit-index:${u}">${Array.from({length:10},(_,i)=>`<i class="${u*10+i<n?'on':''}"></i>`).join('')}</span>`).join('')}</span>`;
                 if(kind==='pie-chart'){const parts=exercise.touchParts||5,filled=Math.min(parts,Math.round(n/max*parts));return `<span class="eq-pie" style="--parts:${parts};--filled:${filled};background:conic-gradient(#2588ed 0 ${filled/parts*100}%,#fff ${filled/parts*100}% 100%)"></span>`;}
                 return `<span class="eq-blueblocks">${Array.from({length:Math.min(12,n)},()=>'<i></i>').join('')}</span>`;
               };
               q.innerHTML=`<div class="visual-prompt"><small>${escapeHtml(exercise.prompt)}</small><div class="equivalent-visual-choices">${exercise.opts.map(n=>{const label=kind==='pie-chart'?`${n}/${max}`:kind==='square-100'?(exercise.mode==='fractions'?`${n}/100`:exercise.mode==='percentages'?`${n}%`:''):kind==='square-bar'?(exercise.mode==='fractions'?`${n*10}/100`:exercise.mode==='percentages'?`${n*10}%`:''):'';return `<button class="choice equivalent-visual-choice" data-v="${n}">${visual(n)}${label?`<b>${label}</b>`:''}</button>`;}).join('')}</div></div>`;
               q.querySelectorAll('.equivalent-visual-choice').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if(exercise.type==='touchModel' || exercise.type==='touchFillQuestion'){
               const filling=exercise.touchMode==='fill';
               q.innerHTML=`<div class="visual-prompt"><small>${escapeHtml(exercise.prompt)}</small>${touchModelHtml(exercise,filling)}</div>`;
               if(filling){choice=0;$('soloValidate').disabled=true;bindTouchModel(q,count=>{if(locked)return;choice=count;$('soloValidate').disabled=count===0;});}
               else{q.insertAdjacentHTML('beforeend',`<div class="choices visual-choices">${exercise.opts.map((n,i)=>`<button class="choice" data-v="${n}">${escapeHtml(exercise.displayOpts[i])}</button>`).join('')}</div>`);q.querySelectorAll('.choice').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));}
            } else if(exercise.type==='exponent'){
               q.innerHTML=`<div class="visual-prompt"><small>Les exposants</small><div class="visual-equation">${exercise.prompt}</div></div><div class="choices visual-choices">${exercise.opts.map(n=>`<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('.choice').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if (exercise.type === 'commonSlider') {
               q.innerHTML = `<div class="visual-prompt"><small>Sélectionne le ${exercise.label}</small><div class="visual-equation">${exercise.expression||`${exercise.a} , ${exercise.b}`}</div></div><div class="cursor-scale-wrap"><div class="range-value" id="rangeValue">?</div><input id="soloRange" class="range" type="range" min="${exercise.min}" max="${exercise.max}" step="${exercise.cursorStep||exercise.step}" value="${Math.min(exercise.max, Math.max(exercise.min, exercise.cursorStartValue??exercise.ticks[1]))}"><div class="ticks" id="soloTicks"></div></div>`;
               const range=$('soloRange'),value=$('rangeValue');
               range.addEventListener('input', e => { choice = Number(e.currentTarget.value); $('soloValidate').disabled = false; updateCursor(); });
               styleSoloCursor(range,exercise.cursorModel); const updateCursor=bindCursorScale(range,$('soloTicks'),value,exercise.ticks,exercise.min,exercise.max,range.value);
            } else if (['slider', 'line'].includes(exercise.type)) {
               q.innerHTML = `<div class="question"><small>${exercise.type === 'line' ? 'Place le résultat sur la droite graduée' : 'Estime le résultat'}</small>${exercise.a} ${exercise.op} ${exercise.b} = ?</div><div class="cursor-scale-wrap"><div class="range-value" id="rangeValue">?</div><input id="soloRange" class="range" type="range" min="${exercise.min}" max="${exercise.max}" step="${exercise.cursorStep||1}" value="${exercise.cursorStartValue??rand(exercise.min, exercise.max)}"><div class="ticks" id="soloTicks"></div></div><p class="small-note">Le nombre choisi reste caché jusqu'à validation.</p>`;
               const range=$('soloRange'),value=$('rangeValue');
               range.addEventListener('input', e => { choice = Number(e.currentTarget.value); $('soloValidate').disabled = false; updateCursor(); });
               styleSoloCursor(range,exercise.cursorModel); const updateCursor=bindCursorScale(range,$('soloTicks'),value,exercise.ticks,exercise.min,exercise.max,range.value);
            } else if (exercise.type === 'choice') {
               q.innerHTML = `<div class="question"><small>${exercise.subLabel || (exercise.mode==='complex'?'Résous le calcul en respectant les priorités':'Choisis la bonne réponse')}</small>${exercise.prompt||`${exercise.a} ${exercise.op} ${exercise.b} = ?`}</div><div class="choices">${exercise.opts.map(n => `<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b => b.onclick = () => selectSolo(Number(b.dataset.v), b));
            } else if (exercise.type === 'fill') {
               q.innerHTML = `<div class="question"><small>Complète le calcul</small>${exercise.a} ${exercise.op} ${exercise.b} = ?</div><input class="answer-input" id="fillValue" type="number" inputmode="numeric" placeholder="?">`;
               $('fillValue').oninput = e => { choice = e.target.value === '' ? null : Number(e.target.value); $('soloValidate').disabled = choice === null; };
            } else if (exercise.type === 'pattern') {
               const options = exercise.opts || shuffle([exercise.ans, exercise.ans + 2, exercise.ans + 5, Math.max(0, exercise.ans - 3)]);
               q.innerHTML = `<div class="question"><small>Quel nombre vient ensuite ?</small>${exercise.seq.join(' · ')} · ?</div><div class="choices">${options.map(n => `<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b => b.onclick = () => selectSolo(Number(b.dataset.v), b));
            } else if (exercise.type === 'round') {
               const unitLabel=exercise.unit===100?'la centaine':'la dizaine';
               q.innerHTML=`<div class="question"><small>Arrondis ${unitLabel}</small><div class="round-number">${exercise.number}</div><p>Quel est le nombre arrondi à ${exercise.unit===100?'la centaine':'la dizaine'} la plus proche ?</p></div><div class="strategy-tip">${exercise.tip}</div><div class="choices visual-choices">${exercise.opts.map(n=>`<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if (exercise.type === 'coordinates') {
               q.innerHTML=`<div class="visual-prompt"><small>Lis le repère</small>${exercise.visual}<div class="equation-slots">${exercise.prompt}</div></div><div class="choices visual-choices">${exercise.opts.map(value=>`<button class="choice" data-v="${value}">${value}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(button=>button.onclick=()=>selectSolo(button.dataset.v,button));
            } else if (exercise.type === 'percent') {
               const bars = Array.from({ length: 10 }, (_, i) => `<i class="${i < exercise.pct / 10 ? 'on' : ''}"></i>`).join('');
               q.innerHTML = `<div class="visual-prompt"><small>Calcule le pourcentage</small><div class="visual-equation">${exercise.pct}% <em>×</em> ${exercise.base} <em>=</em> ?</div><div class="percent-model">${bars}</div></div><div class="choices visual-choices">${exercise.opts.map(n => `<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b => b.onclick = () => selectSolo(Number(b.dataset.v), b));
            } else if (exercise.type === 'model') {
               q.innerHTML = `<div class="visual-prompt"><small>Suis le modèle</small><div class="model-grid"><div>${exercise.displayVals[0]} <em>+ ${Number((exercise.vals[1] - exercise.vals[0]).toFixed(2)).toLocaleString('fr-FR')}</em></div><div>${exercise.displayVals[1]}</div><div>${exercise.displayVals[1]} <em>+ ${Number((exercise.vals[1] - exercise.vals[0]).toFixed(2)).toLocaleString('fr-FR')}</em></div><div>${exercise.displayVals[2]}</div><div>${exercise.displayVals[2]} <em>+ ${Number((exercise.vals[1] - exercise.vals[0]).toFixed(2)).toLocaleString('fr-FR')}</em></div><div class="missing-cell">?</div></div></div><div class="choices visual-choices">${exercise.opts.map((n, i) => `<button class="choice" data-v="${n}" data-index="${i}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b => b.onclick = () => selectSolo(b.dataset.v, b));
            } else if (exercise.type === 'factors') {
               q.innerHTML = `<div class="visual-prompt"><small>Complète avec les facteurs manquants</small><div class="factor-tree"><div class="factor-total">${exercise.a * exercise.b * exercise.c}</div><div class="factor-branches"><span>?</span><span>${exercise.known[0]} × ${exercise.known[1]}</span></div></div></div><div class="choices visual-choices">${exercise.opts.map(n => `<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b => b.onclick = () => selectSolo(Number(b.dataset.v), b));
            } else if (exercise.type === 'equation') {
               q.innerHTML = `<div class="visual-prompt"><small>Complète l'équation</small><div class="visual-equation">${exercise.target} <em>=</em> <strong>?</strong></div><div class="equation-slots">Choisis une expression qui donne ${exercise.target}</div></div><div class="choices visual-choices">${exercise.opts.map(n => `<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b => b.onclick = () => selectSolo(b.dataset.v, b));
            } else if (exercise.type === 'factorTree') {
               const missing=exercise.missingTarget||'left';
               const leftLabel=missing==='left'?'?':exercise.left,rightLabel=missing==='right'?'?':exercise.right,lowerALabel=missing==='lowerA'?'?':exercise.lowerA,lowerBLabel=missing==='lowerB'?'?':exercise.lowerB;
               const treeClass=`factor-tree-visual tree-${exercise.treeVariant||'multiplication'} arrow-${exercise.arrowDirection||'down'}`;
               q.innerHTML = `<div class="visual-prompt"><small>${exercise.treeVariant==='division'?'Complète les divisions de l’arbre':exercise.treeVariant==='combined'?'Complète cet arbre mixte':'Décompose le nombre en facteurs'}</small><div class="${treeClass}"><div class="factor-node">${exercise.total}</div><div class="factor-tree-branch"></div><small class="tree-equation">${exercise.treeParentEquation||''}</small><div class="factor-tree-row"><div class="factor-node ${leftLabel==='?'?'missing-cell':''}">${leftLabel}</div><div class="factor-node ${rightLabel==='?'?'missing-cell':''}">${rightLabel}</div></div><div class="factor-tree-branch short"></div><small class="tree-equation">${exercise.treeLowerEquation||''}</small><div class="factor-tree-row compact"><div class="factor-node ${lowerALabel==='?'?'missing-cell':''}">${lowerALabel}</div><div class="factor-node ${lowerBLabel==='?'?'missing-cell':''}">${lowerBLabel}</div></div><small class="tree-operation-label">${exercise.treeVariant==='division'?'÷':'×'} · flèches ${exercise.arrowDirection==='up'?'vers le haut':'vers le bas'}</small></div></div><div class="choices visual-choices">${exercise.opts.map(n=>`<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if (exercise.type === 'ppcmChoice') {
               q.innerHTML = `<div class="visual-prompt"><small>Plus petit commun multiple</small><div class="visual-equation">${exercise.a} et ${exercise.b}</div><p>Quel est leur PPCM ?</p></div><div class="choices visual-choices">${exercise.opts.map(n=>`<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if (exercise.type === 'roundingTable') {
               q.innerHTML = `<div class="visual-prompt"><small>${exercise.prompt}</small>${exercise.visual||''}<div class="rounding-table"><div>${(exercise.tableHeaders||['Élément','Valeur']).map(h=>`<b>${h}</b>`).join('')}</div>${exercise.rows.map((row,index)=>`<div class="${index===(Number.isInteger(exercise.targetRow)?exercise.targetRow:exercise.rows.length-1)?'target-row':''}">${(row.cells||[row.expression||row.number,row.rounded]).map(cell=>`<span class="${index===(Number.isInteger(exercise.targetRow)?exercise.targetRow:exercise.rows.length-1)&&cell==='?'?'missing-cell':''}">${cell}</span>`).join('')}</div>`).join('')}</div></div><div class="choices visual-choices">${exercise.opts.map(n=>`<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(b.dataset.v,b));
            } else if (exercise.type === 'baseTenRounding') {
               const blocks=value=>`<span class="base-ten-choice-blocks">${Array.from({length:Math.max(0,Math.min(10,value/100))},()=>'<i class="base-ten-hundred"></i>').join('')}</span>`;
               q.innerHTML=`<div class="visual-prompt"><small>Arrondis à la centaine près</small><div class="round-number">${exercise.number}</div></div><div class="choices visual-choices base-ten-rounding-choices">${exercise.opts.map(value=>`<button class="choice base-ten-choice" data-v="${value}">${blocks(value)}<b>${value}</b></button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if (exercise.type === 'baseTen') {
               const blocks=count=>`<span class="count-blocks" aria-label="${count} blocs bleus">${Array.from({length:count},()=>'<i class="count-blue-block"></i>').join('')}</span>`;
               q.innerHTML = `<div class="visual-prompt count-blocks-prompt"><small>Choisis la représentation qui contient ce nombre de blocs bleus</small><strong class="count-target">${exercise.ans}</strong></div><div class="choices visual-choices count-blocks-choices">${exercise.opts.map(n=>`<button class="choice count-block-choice" data-v="${n}">${blocks(n)}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            } else if (exercise.type === 'missingBox') {
               q.innerHTML = `<div class="visual-prompt"><small>Complète le calcul</small><div class="visual-equation">${exercise.prompt}</div></div><div class="choices visual-choices">${exercise.opts.map(n=>`<button class="choice" data-v="${n}">${n}</button>`).join('')}</div>`;
               q.querySelectorAll('button').forEach(b=>b.onclick=()=>selectSolo(Number(b.dataset.v),b));
            }
         }
         function soloExerciseExplanation(){
            if(!exercise)return 'Lis la consigne, repère les nombres utiles puis choisis ou saisis ta réponse.';
            if(exercise.type==='touchModel')return `Le modèle ${exercise.presentationId} représente ${exercise.contentLabel}. ${['number-value','basic-operation','multi-step-operation','multiplication-product','exact-division','power-operation'].includes(exercise.contentId)?'Chaque élément bleu compte pour une unité du résultat.':'Chaque élément bleu représente une part du tout.'} Compte les éléments bleus pour retrouver la valeur.`;
            if(exercise.type==='exponent')return exercise.questionKind==='base'?`Cherche quel nombre multiplié par lui-même ${exercise.exponent} fois donne ${exercise.result}.`:exercise.questionKind==='exponent'?`Combien de fois faut-il multiplier ${exercise.base} par lui-même pour obtenir ${exercise.result} ?`:`Une puissance ${exercise.base} puissance ${exercise.exponent} signifie multiplier ${exercise.base} par lui-même ${exercise.exponent} fois.`;
            if(exercise.mode==='coordinates')return `Un point se lit dans l’ordre (x ; y) : x indique la position horizontale, puis y la position verticale. Échelle : chaque carreau représente 1 unité. Les axes commencent à 0 et vont jusqu’à ${exercise.coordinateMax||'la valeur maximale indiquée'} ; lis d’abord x, puis y.`;
            if(exercise.mode==='percentages'||exercise.type==='percent')return `Un pourcentage signifie « sur 100 ». ${exercise.pct}% correspond à ${exercise.pct}/100 : multiplie ${exercise.base} par ${exercise.pct}, puis divise par 100.`;
            if(exercise.mode==='common-multiples'&&!['factorTree','ppcmChoice','factors'].includes(exercise.type))return `Le ${exercise.askPpcm?'PPCM':'PGCD'} compare les multiples ou les diviseurs de ${exercise.a} et ${exercise.b}. ${exercise.askPpcm?'Cherche le plus petit nombre présent dans les deux listes de multiples.':'Cherche le plus grand nombre qui divise les deux nombres sans reste.'}`;
            if(exercise.type==='factorTree')return exercise.treeVariant==='division'?`Lis les flèches de division : ${exercise.treeParentEquation}, puis ${exercise.treeLowerEquation}.`:exercise.treeVariant==='combined'?`L’arbre combine les deux opérations : ${exercise.treeParentEquation}, puis ${exercise.treeLowerEquation}.`:`Un arbre de multiplication conserve le même produit : ${exercise.treeParentEquation}, puis ${exercise.treeLowerEquation}.`;
            if(exercise.type==='ppcmChoice')return `Écris les multiples de ${exercise.a} et de ${exercise.b}. Le PPCM est le premier multiple commun aux deux listes.`;
            if(exercise.type==='roundingTable'){if(exercise.mode==='rounding')return `Pour chaque ligne, calcule d'abord la différence, puis arrondis-la à la dizaine ou à la centaine demandée. Sur la dernière ligne, ${exercise.rows[2].expression} donne ${exercise.rows[2].difference} avant arrondi.`;if(exercise.mode==='fractions')return 'Pour additionner des fractions de même dénominateur, conserve le dénominateur et additionne les numérateurs. Pour une équivalence, multiplie le numérateur et le dénominateur par le même nombre.';if(exercise.mode==='exponents')return 'La base est le nombre répété et l’exposant indique combien de fois il est multiplié par lui-même.';if(exercise.mode==='percentages')return 'Un pourcentage est une proportion sur 100. Pour calculer une part, multiplie la valeur de référence par le pourcentage puis divise par 100.';if(exercise.mode==='coordinates')return 'Lis la coordonnée horizontale x puis la coordonnée verticale y.';return `Lis les données du tableau et applique l’opération indiquée : ${exercise.prompt}`;}
            if(exercise.type==='baseTenRounding')return `Compare ${Math.floor(exercise.number/100)*100} et ${Math.ceil(exercise.number/100)*100}, puis choisis la centaine la plus proche.`;
            if(exercise.type==='baseTen')return `Compte les petits blocs bleus dans chaque proposition. Choisis celle qui en contient exactement ${exercise.ans}.`;
            if(exercise.type==='missingBox')return exercise.hint||'Utilise le calcul inverse pour retrouver la valeur manquante.';
            if(exercise.type==='round')return `Pour arrondir ${exercise.number}, regarde le chiffre juste à droite du rang demandé. S’il vaut 5 ou plus, on arrondit vers le haut ; sinon vers le bas.`;
            if(exercise.type==='pattern')return `Compare les écarts entre les nombres de la suite. La même règle doit permettre de passer d’un terme au suivant.`;
            if(exercise.type==='model')return 'Observe de combien le nombre augmente à chaque étape, puis applique exactement le même écart à la dernière case.';
            if(exercise.type==='factors')return 'Les facteurs sont les nombres que l’on multiplie entre eux. Le produit des facteurs doit rester égal au nombre total.';
            if(exercise.type==='equation')return `Teste chaque expression en effectuant le calcul : une seule donne exactement ${exercise.target}.`;
            if(exercise.type==='commonSlider')return exercise.expression?`Calcule ${exercise.expression}, en faisant attention au signe négatif, puis place le résultat sur la règle.`:`Déplace le curseur vers le ${exercise.label} de ${exercise.a} et ${exercise.b}. Les graduations indiquent l’échelle des valeurs possibles.`;
            if(exercise.type==='pairmatch')return 'Associe chaque calcul à son résultat. Une paire est validée lorsque les deux cartes correspondent.';
            if(exercise.op)return `Effectue l’opération ${exercise.a} ${exercise.op} ${exercise.b}. ${exercise.op==='×'?'Tu peux décomposer un facteur ou utiliser les tables.':exercise.op==='−'?'Retire d’abord les dizaines, puis les unités.':'Additionne les dizaines et les unités sans les mélanger.'}`;
            return 'Repère la règle ou l’opération demandée, puis vérifie ton résultat avant de valider.';
         }
         function soloExerciseHint(){
            if(!exercise)return 'Commence par repérer ce que la consigne te demande.';
            if(exercise.mode==='coordinates')return `Lis d’abord l’axe horizontal (x), puis l’axe vertical (y). Le point est à ${exercise.x} carreaux vers la droite et ${exercise.y} vers le haut.`;
            if(exercise.type==='touchModel')return `Compte les éléments bleus. ${['number-value','basic-operation','multi-step-operation','multiplication-product','exact-division','power-operation'].includes(exercise.contentId)?'Chaque élément vaut une unité du résultat.':'Chaque élément représente une part de la totalité.'}`;
            if(exercise.type==='exponent')return exercise.questionKind==='base'?`Teste les bases possibles à la puissance ${exercise.exponent} jusqu’à obtenir ${exercise.result}.`:exercise.questionKind==='exponent'?`Multiplie ${exercise.base} par lui-même jusqu’à atteindre ${exercise.result}.`:`Multiplie ${exercise.base} par lui-même ${exercise.exponent} fois.`;
            if(exercise.type==='percent'||exercise.mode==='percentages')return `${exercise.pct}% de ${exercise.base} : commence par calculer 10% (= ${exercise.base/10}), puis adapte ce résultat au pourcentage demandé.`;
            if(exercise.type==='factorTree')return `Commence par multiplier les deux facteurs du bas : ${exercise.lowerA} × ${exercise.lowerB}.`;
            if(exercise.type==='ppcmChoice')return `Commence par écrire les premiers multiples de ${exercise.a} et de ${exercise.b}.`;
            if(exercise.type==='roundingTable'){if(exercise.mode==='rounding')return `Calcule ${exercise.rows[2].expression}, puis arrondis le résultat à la ${exercise.unit===10?'dizaine':'centaine'} la plus proche.`;if(exercise.mode==='fractions')return 'Repère le dénominateur commun avant de faire l’opération.';if(exercise.mode==='exponents')return 'Commence par multiplier la base par elle-même.';if(exercise.mode==='percentages')return 'Commence par trouver 10 % ou 1 % de la valeur de référence.';if(exercise.mode==='coordinates')return 'Lis x sur l’axe horizontal et y sur l’axe vertical.';return 'Repère les nombres et l’opération, puis calcule une étape à la fois.';}
            if(exercise.type==='baseTenRounding')return `Regarde les deux derniers chiffres de ${exercise.number} : s'ils sont inférieurs à 50, arrondis vers le bas ; sinon vers le haut.`;
            if(exercise.type==='baseTen')return `Le nombre cible est ${exercise.ans}. Il faut compter les blocs bleus un par un et comparer les deux propositions.`;
            if(exercise.type==='missingBox')return exercise.hint||'Repère l’opération et utilise le calcul inverse pour retrouver la valeur manquante.';
            if(exercise.type==='round')return `Le chiffre des unités est ${String(exercise.number).slice(-1)}. Il te dit s’il faut arrondir vers le haut ou vers le bas.`;
            if(exercise.type==='pattern')return `Regarde l’écart entre ${exercise.seq[0]} et ${exercise.seq[1]} : retrouve cet écart dans la suite.`;
            if(exercise.type==='model')return `L’écart entre les deux premiers nombres est ${exercise.vals[1]-exercise.vals[0]}. Ajoute le même écart au dernier nombre affiché.`;
            if(exercise.type==='factors')return `Les facteurs déjà connus sont ${exercise.known.join(' et ')}. Leur produit doit compléter le total affiché.`;
            if(exercise.type==='equation')return `Cherche une multiplication dont le résultat est ${exercise.target}.`;
            if(exercise.askPpcm)return `Écris les premiers multiples de ${exercise.a} et de ${exercise.b} : compare les deux listes.`;
            if(exercise.mode==='common-multiples')return `Liste les diviseurs de ${exercise.a} et de ${exercise.b}, puis cherche le plus grand en commun.`;
            if(exercise.op==='×')return `Décompose ${exercise.a} ou ${exercise.b} en nombres plus faciles à multiplier.`;
            if(exercise.op==='−')return `Commence par enlever les dizaines, puis termine avec les unités.`;
            if(exercise.op==='+')return `Additionne séparément les dizaines et les unités.`;
            return 'Élimine les réponses impossibles en estimant le résultat avant de calculer précisément.';
         }
         $('soloExplain').onclick=()=>{$('soloHelpText').textContent=soloExerciseExplanation();$('soloHelpPanel').hidden=false;$('soloHelpPanel').scrollIntoView({block:'nearest',behavior:'smooth'});};
         $('soloHint').onclick=()=>{$('soloHelpText').textContent=soloExerciseHint();$('soloHelpPanel').hidden=false;$('soloHelpPanel').scrollIntoView({block:'nearest',behavior:'smooth'});};
         $('soloHelpClose').onclick=()=>{$('soloHelpPanel').hidden=true;$('soloHelpText').textContent='';};
         let soloPairSelection=[],soloPairCount=0;function renderSoloPairs(q){soloPairSelection=[];soloPairCount=0;const deck=shuffle([...exercise.pairs.map((p,i)=>({key:i,kind:'calc',text:p.label})),...exercise.pairs.map((p,i)=>({key:i,kind:'answer',text:String(p.value)}))]);q.innerHTML=`<div class="question"><small>Appuie sur les paires</small>Associe chaque calcul à son résultat</div><div class="pair-grid">${deck.map((c,i)=>`<button class="pair-card" data-key="${c.key}" data-kind="${c.kind}">${c.text}</button>`).join('')}</div><p class="small-note">Observe les multiples : ×5 finit par 0 ou 5, ×10 ajoute un zéro.</p>`;q.querySelectorAll('.pair-card').forEach(b=>b.onclick=()=>{if(locked||b.disabled||b.classList.contains('selected'))return;b.classList.add('selected');soloPairSelection.push(b);if(soloPairSelection.length===2){const [a,c]=soloPairSelection;if(a.dataset.key===c.dataset.key&&a.dataset.kind!==c.dataset.kind){a.classList.add('matched','answer-correct');c.classList.add('matched','answer-correct');a.disabled=c.disabled=true;soloPairCount++;$('soloFeedback').className='feedback show good';$('soloFeedback').textContent=`Bonne paire ! ${soloPairCount}/4`;if(soloPairCount===4){choice=1;exercise.ans=1;$('soloValidate').disabled=false;validateSolo();}}else setTimeout(()=>{a.classList.remove('selected');c.classList.remove('selected');},450);soloPairSelection=[];}});}
         function selectSolo(v, b) { if (locked) return; choice = v; document.querySelectorAll('#soloQuestion .choice').forEach(x => x.classList.remove('selected')); b.classList.add('selected'); $('soloValidate').disabled = false; }
         function validateSolo() {
            if (locked || choice === null) return; locked = true;
            const target = exercise.ans;
            // Les options du modèle sont des nombres formatés à la française (« 5,7 ») : on convertit avant de comparer.
            let diff;
            if (typeof target === 'number') {
               const parsed = Number(String(choice).replace(/[\s\u00a0]/g, '').replace(',', '.'));
               diff = isNaN(parsed) ? 1 : Math.abs(parsed - target);
            } else diff = String(choice) === String(target) ? 0 : 1;
            const elapsedMs=Math.max(0,Date.now()-startTime), slider = ['slider', 'line', 'commonSlider'].includes(exercise.type), exact = diff === 0, near = ['slider', 'line'].includes(exercise.type) && diff > 0 && diff <= Math.max(1, target * .1), speedReward=getSpeedReward(elapsedMs), speed=speedReward.bonus;
            recordTiming(soloSessionStats,elapsedMs,exact?speed:0);recordTiming(rapidityStats,elapsedMs,exact?speed:0);
            const recordedModes=soloMathMode==='mixed'?[exercise.mode,'mixed']:[exercise.mode];recordedModes.forEach(mode=>{const modeStats=soloModeStats[mode]||(soloModeStats[mode]={played:0,correct:0,totalMs:0,responses:0,fastestMs:0,slowestMs:0,bonusPoints:0});modeStats.played++;if(exact)modeStats.correct++;recordTiming(modeStats,elapsedMs,exact?speed:0);});
            let gain = 0, answerPoints = 0, speedPoints = 0;
            if (exact) {
               answerPoints = GAME_RULES.POINTS_CORRECT_ANSWER + Math.min(GAME_RULES.STREAK_BONUS_CAP, streak * GAME_RULES.STREAK_BONUS_PER_ANSWER);
               speedPoints = speed; gain = answerPoints + speedPoints; streak++; currentGlobalStreak=streak; correctCount++; rescuePending=false; rescueActive=false;
            } else if (near) {
               gain = GAME_RULES.NEAR_ANSWER_BASE_POINTS + Math.round(GAME_RULES.NEAR_ANSWER_BONUS_MAX * (1 - diff / Math.max(1, target * .1))); answerPoints=gain;
            }
            const canRescue=!exact && !rescueActive && currentGlobalStreak >= GAME_RULES.RESCUE_MIN_STREAK;
            if(!exact && !canRescue){streak=0;currentGlobalStreak=0;rescuePending=false;rescueActive=false;}
            points += gain; best = Math.max(best, currentGlobalStreak); lifetimeBestStreak = Math.max(lifetimeBestStreak, currentGlobalStreak);
            if(!exact&&!near){errors.unshift({question:exercise.a!==undefined?`${exercise.a} ${exercise.op} ${exercise.b}`:exercise.type==='round'?`Arrondir ${exercise.number} à la dizaine/centaine la plus proche`:'Associer les calculs et leurs résultats',answer:target,tip:exercise.type==='round'?exercise.tip:exercise.a!==undefined?mathStrategy(exercise.a,exercise.b,exercise.op):'Revois les tables et les multiples pas à pas.'});errors=errors.slice(0,40);}
            rescuePending=canRescue; persist();
            const fb = $('soloFeedback'); fb.dataset.points=String(answerPoints); fb.dataset.speedPoints=String(speedPoints); fb.dataset.stars=String(exact?speedReward.stars:0); fb.className = 'feedback show ' + (exact ? 'good' : near ? 'near' : 'bad');
            // Si un rattrapage est proposé, le feedback reste volontairement neutre : aucune réponse n'est révélée.
            fb.innerHTML = exact ? `Bravo ! Réponse exacte : ${target}. <b>+${gain} points</b> ⭐` : near ? `Tout près ! La bonne réponse était ${target}. <b>+${gain} points</b> 🟠` : canRescue ? 'Réponse incorrecte. Ta partie est en pause : choisis comment continuer.' : `Pas tout à fait. La bonne réponse était <b>${target}</b>.`;
            if(canRescue){$('soloRescueExplanation').textContent=`Ta série de ${currentGlobalStreak} bonnes réponses est en jeu. Tu peux retenter immédiatement cet exercice pour −${GAME_RULES.RESCUE_POINT_COST} points, ou abandonner la série et découvrir la correction.`;$('soloRescuePanel').hidden=false;}
            if (slider) { $('rangeValue').textContent = `Ta réponse : ${choice}`; $('rangeValue').style.color = exact ? 'var(--green)' : near ? 'var(--orange)' : 'var(--red)'; $('soloRange').disabled = true; }
            $('soloValidate').disabled = canRescue; $('soloStreak').textContent='🔥 '+currentGlobalStreak; $('soloValidate').textContent = exIndex === GAME_RULES.EXERCISES_PER_SESSION-1 ? 'Terminer le niveau' : 'Continuer';
            // Amener l'action suivante dans la zone visible sans enfermer le contenu dans un scroll interne.
            requestAnimationFrame(() => $('soloValidate').scrollIntoView({block:'nearest',behavior:'smooth'}));
         }
         // Le rattrapage réactive les contrôles de la même question sans regénérer l'exercice.
         $('soloRescuePanel').addEventListener('click', event => {
            if(event.target.closest('#rescueStreakBtn')){
               if(!rescuePending)return;points=Math.max(0,points-GAME_RULES.RESCUE_POINT_COST);$('soloPoints').textContent='⭐ '+points;rescuePending=false;rescueActive=true;locked=false;choice=null;startTime=Date.now();
               $('soloRescuePanel').hidden=true;$('soloFeedback').className='feedback';$('soloFeedback').innerHTML='';$('soloValidate').disabled=true;$('soloValidate').textContent='Valider';
               $('soloQuestion').querySelectorAll('.choice').forEach(button=>{button.disabled=false;button.classList.remove('selected');});
               const range=$('soloRange');if(range){range.disabled=false;$('rangeValue').textContent='?';$('rangeValue').style.color='';choice=null;}
               const fill=$('fillValue');if(fill)fill.value='';
               $('soloStreak').textContent='🔥 '+currentGlobalStreak;rescueCount++;persist();return;
            }
            if(event.target.closest('#breakStreakBtn')){rescuePending=false;rescueActive=false;streak=0;currentGlobalStreak=0;persist();$('soloStreak').textContent='🔥 0';$('soloRescuePanel').hidden=true;$('soloFeedback').innerHTML='Série terminée. La bonne réponse était <b>'+String(exercise.ans)+'</b>.';$('soloValidate').disabled=false;$('soloValidate').textContent=exIndex===GAME_RULES.EXERCISES_PER_SESSION-1?'Terminer le niveau':'Continuer';}
         });
         function nextSolo() {
            if (!locked) return;
            if (rescuePending) return; if (exIndex < GAME_RULES.EXERCISES_PER_SESSION-1) { exIndex++; renderSolo(); return; }
            const key = `${section}-${level}`; if (!done.includes(key)) done.push(key); soloLessons++;if(correctCount>=GAME_RULES.HIGH_SCORE_MIN_CORRECT)highScoreLessons++;
            if (level < MathRushConfig.LEVELS_PER_SECTION) level++; else if (section < MathRushConfig.SECTIONS) { section++; level = 1; }
            persist(); renderPath(); $('soloQuestion').innerHTML = `<div class="summary"><div class="big">🏆</div><h2>Niveau terminé !</h2><p>Tu as terminé les ${GAME_RULES.EXERCISES_PER_SESSION} exercices.</p><p><b>${points} points</b> · ${correctCount} bonnes réponses</p><div class="streak-finish-summary"><b>🔥 Série actuelle : ${currentGlobalStreak} bonnes réponses</b><p>Record personnel : ${lifetimeBestStreak} · Rattrapages utilisés : ${rescueCount}</p><small>Rattrapage disponible dès ${GAME_RULES.RESCUE_MIN_STREAK} bonnes réponses · coût : ${GAME_RULES.RESCUE_POINT_COST} points.</small></div>${timingSummaryHtml(soloSessionStats)}<button class="btn btn-main full" id="nextLevel">Continuer le parcours</button><button class="btn btn-soft full" id="reviewFromEnd">Revoir mes erreurs</button><button class="btn btn-soft full" id="soloBackHome">Retour à l’accueil du parcours solo</button></div>`;
            $('soloFeedback').className = 'feedback'; $('soloValidate').style.display = 'none'; $('soloSkip').style.display = 'none';
            $('nextLevel').onclick = () => { $('soloValidate').style.display = ''; $('soloSkip').style.display = ''; startSolo(); };$('reviewFromEnd').onclick=()=>{renderReview();show('reviewScreen');};$('soloBackHome').onclick=()=>show('pathScreen');
         }
         function renderPath() {
            loadModeTrack();
            $('journeyStars').textContent = points;
            $('journeyLevel').textContent = level;
            $('journeyStreak').textContent = currentGlobalStreak;
            $('levelList').innerHTML = '';
            $('soloMathModes').innerHTML = SOLO_MATH_MODES.map(mode =>
               `<button class="mode-card math-mode-card ${mode.id===soloMathMode?'selected':''}" type="button" data-solo-math-mode="${mode.id}">
                  <span class="mode-mark">${mode.mark}</span><strong>${mode.label}</strong><small>${mode.description}</small>
               </button>`
            ).join('');
            $('soloMathModes').querySelectorAll('[data-solo-math-mode]').forEach(button => button.onclick = () => {
               soloMathMode = button.dataset.soloMathMode;
               loadModeTrack();
               persist();
               renderPath();
            });

            const milestones = MathRushProgression.getMilestones(soloMathMode, ensureModeTrack(soloMathMode));
            $('modeJourneySteps').innerHTML = milestones.map(step => `
               <article class="mode-step ${step.done ? 'is-done' : step.current ? 'is-current' : ''}">
                  <span class="mode-step-icon">${step.done ? '✓' : step.number}</span>
                  <div><strong>${step.title}</strong><small>${step.description}</small></div>
                  <span class="mode-step-range">${step.range}</span>
               </article>`).join('');

            for (let n = 1; n <= MathRushConfig.LEVELS_PER_SECTION; n++) {
               const button = document.createElement('button');
               const isDone = done.includes(`${section}-${n}`);
               const open = n <= level;
               button.className = 'level-node ' + (isDone ? 'done' : open ? 'open' : '');
               button.disabled = !open;
               button.textContent = (isDone ? '✓ ' : '') + n;
               button.setAttribute('aria-label', `Étape ${n}${isDone ? ', terminée' : open ? ', accessible' : ', verrouillée'}`);
               button.onclick = () => { level = n; persist(); startSolo(); };
               $('levelList').appendChild(button);
            }
         }
         const playerProfile=window.PlayerProfile.mount({homeAvatar:$('homeAvatar'),preview:$('profileAvatarPreview'),displayName:$('profileDisplayName'),nameInput:$('profileName'),grid:$('avatarGrid'),uploadButton:$('chooseAvatar'),fileInput:$('avatarFile'),uploadStatus:$('avatarStatus'),saveButton:$('saveProfile')});
         function profileAvatarUrl(profile){return profile.avatar==='custom'&&profile.customAvatar?profile.customAvatar:`../assets/avatar/${encodeURIComponent(String(profile.avatar||'08d694a0343943d7d0b58c1a9c17b525.jpg').replace(/^assets\/avatar\//,''))}`;}
         function renderDuelIdentity(opponent={name:'Adversaire',avatar:'3d-rendering-cartoon-man-beach.jpg'}){
            const profile=playerProfile.getProfile();$('duelMyName').textContent=profile.name;$('duelMyAvatar').src=profileAvatarUrl(profile);
            $('duelOpponentName').textContent=opponent.name||'Adversaire';$('duelOpponentAvatar').src=profileAvatarUrl(opponent);
         }
         function renderProfile(){
            playerProfile.render();
            $('profilePoints').textContent=points;$('profileLessons').textContent=soloLessons;$('profileLevel').textContent=`${section}.${level}`;
            $('profileErrors').textContent=errors.length;$('profileStreak').textContent=lifetimeBestStreak;const rapidAvg=rapidityStats.count?formatDurationMs(rapidityStats.totalMs/rapidityStats.count):'—';const speedNode=$('profileSpeed');if(speedNode)speedNode.textContent=rapidAvg;$('profileGogo').textContent=Number(localStorage.getItem('mathrush_gogo_best')||0);
            $('profileModeStats').innerHTML=SOLO_MATH_MODES.map(mode=>{const stat=soloModeStats[mode.id]||{played:0,correct:0,responses:0,totalMs:0},accuracy=stat.played?Math.round(stat.correct/stat.played*100):0,avg=stat.count?formatDurationMs(stat.totalMs/stat.count):'—';return`<div><span>${mode.label}</span><b>${stat.correct}/${stat.played} · ${accuracy}% · ${avg}/rép.</b></div>`;}).join('');
            const trophyMetrics = {
               points, soloLessons, highScoreLessons, gogoBest: Number(localStorage.getItem('mathrush_gogo_best') || 0),
               section, level, errors: errors.length, bestStreak: lifetimeBestStreak, modeStats: soloModeStats
            };
            const badges = MathRushAchievements.getUnlocked(trophyMetrics);
            $('profileBadges').innerHTML = badges.length
               ? badges.map(trophy => `<span class="profile-badge" title="${trophy.description}">${trophy.icon} ${trophy.title}</span>`).join('')
               : '<p class="small-note">Tes premiers trophées apparaîtront au fil de tes parties.</p>';
         }
         $('goProfile').onclick=()=>{renderProfile();show('profileScreen');};
         $('toggleAvatarChoices').onclick=()=>{const panel=$('avatarChoicesPanel'),open=panel.hidden;panel.hidden=!open;$('toggleAvatarChoices').textContent=open?'Masquer le choix de l’avatar':'Afficher le choix de l’avatar';$('toggleAvatarChoices').setAttribute('aria-expanded',String(open));};
         $('goQuests').onclick=()=>{renderQuests();show('questsScreen');};$('pathQuests').onclick=()=>{renderQuests();show('questsScreen');};$('openReview').onclick=()=>{renderReview();show('reviewScreen');};$('goDuoGogo').onclick=()=>{show('duoGogo');if(!restorePausedGogo()){gogoLevel=gogoUnlockedLevel();renderSharedMathModeCards('gogoMathModes',gogoMathMode,setGogoMode);renderGogoLevels();resetGogo();}};$('goSolo').onclick = () => { renderPath(); show('pathScreen'); }; $('goDuel').onclick = () => { renderDuelIdentity(); updateDuelSetupMode(); renderSharedMathModeCards('duelMathModes',duelMathMode,id=>{duelMathMode=id;}); show('duelSetup'); }; $('seePath').onclick = () => { renderPath(); show('pathScreen'); };
         $('soloValidate').onclick = () => locked ? nextSolo() : validateSolo();
         $('soloSkip').onclick = () => { if (!locked) { streak=0;currentGlobalStreak=0;rescuePending=false;rescueActive=false;persist();$('soloStreak').textContent='🔥 0';if (exIndex < GAME_RULES.EXERCISES_PER_SESSION-1) { exIndex++; renderSolo(); } else {locked=true;nextSolo();} } };
         function renderQuests(){const items=[{title:'Termine 3 leçons',n:Math.min(3,soloLessons),goal:3},{title:'Obtiens au moins 90 % dans 3 leçons',n:Math.min(3,highScoreLessons),goal:3},{title:'Trouve 10 paires dans Duo à gogo',n:Math.min(10,Number(localStorage.getItem('mathrush_gogo_best')||0)),goal:10},{title:'Lance une partie avec un ami',n:Math.min(1,friendGames),goal:1}];$('questList').innerHTML=items.map(x=>`<div class="quest-row"><b>${x.title}</b><div class="quest-progress"><i style="width:${x.n/x.goal*100}%"></i></div><small>${x.n}/${x.goal}</small></div>`).join('');$('pathQuestPreview').innerHTML=items.slice(0,2).map(x=>`<div class="quest-preview">${x.title}<b>${x.n}/${x.goal}</b></div>`).join('');}
         function renderReview(){$('reviewList').innerHTML=errors.length?errors.map((e,i)=>`<div class="review-item"><b>${i+1}. ${e.question}</b><p>Réponse : <strong>${e.answer}</strong></p><small>${e.tip}</small></div>`).join(''):'<div class="strategy-tip">Aucune erreur enregistrée. Continue comme ça !</div>';$('reviewPractice').disabled=!errors.length;}
         $('reviewBack').onclick=()=>{renderPath();show('pathScreen');};$('reviewPractice').onclick=()=>{if(!errors.length)return;let idx=0;const ask=()=>{const e=errors[idx%errors.length];$('reviewList').innerHTML=`<div class="review-item"><b>${e.question}</b><small>${e.tip}</small></div><input class="field" id="reviewTry" inputmode="numeric" placeholder="Ta réponse"><button class="btn btn-main full" id="reviewCheck">Vérifier</button><p id="reviewResult"></p>`;$('reviewCheck').onclick=()=>{const ok=String($('reviewTry').value).trim()===String(e.answer);$('reviewResult').textContent=ok?'Bravo, tu as corrigé cette erreur !':`Pas encore : la réponse est ${e.answer}. Relis l’astuce puis réessaie.`;$('reviewResult').className=ok?'good':'bad';if(ok){errors.splice(idx%errors.length,1);persist();setTimeout(()=>{if(errors.length){idx++;ask();}else renderReview();},650);}};};ask();};
         let gogoTimer=null,gogoRemaining=90,gogoPairs=0,gogoBusy=false,gogoTarget=24,gogoQueue=[],gogoSelected=[],gogoIntroduced=new Set(),gogoAllPairs=[],gogoRecentMatchedPairs=[],gogoLevel=1,gogoStartedAt=0,gogoElapsedMs=0,gogoResumeAt=0,gogoPaused=false,gogoMathMode='quick',gogoTimingStats=createTimingStats(),gogoLastPairAt=0;
         const GOGO_PROGRESS_KEY='mathrush_gogo_progress_v2';
         const GOGO_PAUSE_KEY='mathrush_gogo_paused_v1';
         function readGogoProgress(){try{return JSON.parse(localStorage.getItem(GOGO_PROGRESS_KEY)||'{}');}catch(_){return {};}}
         function saveGogoProgress(){const progress=readGogoProgress();progress[gogoMathMode]=Math.max(1,Number(progress[gogoMathMode]||1));localStorage.setItem(GOGO_PROGRESS_KEY,JSON.stringify(progress));}
         function gogoUnlockedLevel(){return Math.max(1,Number(readGogoProgress()[gogoMathMode]||1));}
         function formatGogoTime(seconds){return `${Number(seconds).toFixed(1).replace('.',',')} s`; }
         function renderGogoLevels(){const unlocked=gogoUnlockedLevel();$('gogoLevelList').innerHTML=Array.from({length:unlocked},(_,i)=>{const level=i+1;const record=Number(localStorage.getItem(`mathrush_gogo_time_${gogoMathMode}_${level}`)||0);return `<button type="button" class="gogo-level${level===gogoLevel?' selected':''}" data-gogo-level="${level}"><b>Niveau ${level}</b><small>${record?`Record : ${formatGogoTime(record)}`:'À découvrir'}</small></button>`;}).join('');$('gogoLevelList').querySelectorAll('[data-gogo-level]').forEach(button=>button.onclick=()=>{gogoLevel=Number(button.dataset.gogoLevel);renderGogoLevels();resetGogo();});}
         function setGogoMode(mode){gogoMathMode=mode;gogoLevel=gogoUnlockedLevel();renderGogoLevels();resetGogo();}
         function resetGogo(){
            localStorage.removeItem(GOGO_PAUSE_KEY);clearInterval(gogoTimer);gogoTimer=null;gogoRemaining=90;gogoPairs=0;gogoBusy=false;gogoQueue=[];gogoSelected=[];gogoIntroduced=new Set();gogoRecentMatchedPairs=[];gogoPaused=false;gogoElapsedMs=0;gogoResumeAt=0;gogoTimingStats=createTimingStats();gogoLastPairAt=Date.now();
            const target=24+Math.min(16,(gogoLevel-1)*2),seconds=Math.max(45,90-(gogoLevel-1)*4);gogoRemaining=seconds;gogoTarget=target;$('gogoTime').textContent=String(seconds);$('gogoScore').textContent='0';$('gogoTarget').textContent=String(target);$('gogoDifficulty').textContent=`Niveau ${gogoLevel}`;
            $('gogoProgressFill').style.width='0%';['gogoStar1','gogoStar2','gogoStar3'].forEach(id=>$(id).classList.remove('earned'));
            $('gogoFeedback').className='feedback';$('gogoFeedback').textContent='';$('gogoStart').style.display='block';$('gogoBoard').innerHTML='';$('gogoSetupControls').hidden=false;$('gogoGamePanel').hidden=false;$('gogoResultPanel').hidden=true;$('gogoPausePanel').hidden=true;$('gogoPause').hidden=true;$('duoGogo').classList.remove('gogo-playing');
         }
         function makeGogoPairs(count){
            const pairs=[],seen=new Set(),rank=Math.max(0,Math.min(6,Math.floor((gogoLevel-1)/2)-1));
            let attempts=0;
            while(pairs.length<count&&attempts<count*30){
               attempts++;
               const exercise=window.MathRushExercises.createSoloExercise(gogoMathMode,rank,rand,shuffle,'gogo');
               // Duo à gogo doit respecter strictement la catégorie sélectionnée.
               // Certains modèles legacy peuvent remonter avec un type incompatible :
               // on les écarte plutôt que d'afficher un énoncé d'une autre matière.
               if(!exercise || (gogoMathMode!=='mixed' && exercise.mode && exercise.mode!==gogoMathMode))continue;
               // Les tableaux n'ont pas leur représentation complète dans les cartes Duo :
               // on ne les transforme jamais en simple intitulé trompeur.
               if(exercise.type==='roundingTable')continue;
               if(gogoMathMode!=='rounding' && exercise.type==='baseTenRounding')continue;
               if(String(exercise.prompt||'').includes('undefined'))continue;
               let label=exercise.prompt;
               let resultText=String(exercise.ans);
               if(exercise.type==='factorTree')label=`Décompose ${exercise.total} en facteurs`;
               if(exercise.type==='ppcmChoice')label=`Plus petit multiple commun de ${exercise.a} et ${exercise.b}`;
               if(exercise.type==='baseTenRounding')label=`Arrondis ${exercise.number} à la centaine près`;
               if(exercise.type==='baseTen')label=`Trouve la carte qui contient ${exercise.ans} blocs bleus`; 
               if(exercise.type==='missingBox')label=exercise.prompt;
               if(exercise.type==='pattern')label=`Suite : ${exercise.seq.join(' · ')} · ?`;
               if(exercise.type==='model')label=`Complète le modèle ${exercise.displayVals.join(' · ')} · ?`;
               if(exercise.type==='factors')label=`Facteurs de ${exercise.a*exercise.b*exercise.c} : ?`;
               if(exercise.type==='equation')label=`Expression égale à ${exercise.target} : ?`;
               let visual='';
               if(exercise.type==='touchModel'){label=`Observe ${exercise.contentLabel} sur le modèle`;resultText=exercise.answerLabel||String(exercise.ans);visual=touchModelHtml(exercise,false);}
               if(exercise.type==='exponent'){label=exercise.prompt;resultText=String(exercise.ans);}
               if(exercise.mode==='coordinates' && Number.isFinite(exercise.x) && Number.isFinite(exercise.y)){label=`(${exercise.x} ; ${exercise.y})`;resultText=`x = ${exercise.x} · y = ${exercise.y}`;}
               if(exercise.mode==='percentages'&&exercise.type!=='touchModel'){label=`${exercise.pct} % de ${exercise.base}`;resultText=String(Number(exercise.ans.toFixed(2))); }
               if(!label&&exercise.type==='round')label=`Arrondis ${exercise.number} à la ${exercise.unit===10?'dizaine':exercise.unit===100?'centaine':'millier'} près`;
               if(!label&&exercise.mode==='percentages')label=`${exercise.pct} % de ${exercise.base}`;
               if(!label&&exercise.type==='commonSlider')label=exercise.expression?`Place ${exercise.expression} sur la règle graduée`:`${exercise.label} de ${exercise.a} et ${exercise.b}`;
               if(!label)label=`${exercise.mode} : ${exercise.a??''} ${exercise.op??''} ${exercise.b??''} = ?`;
               const result=resultText,key=`${label}|${result}`;
               if(seen.has(key))continue;
               // La clé de correspondance suit la réponse réellement affichée,
               // notamment après formatage des pourcentages et des coordonnées.
               const matchValue=exercise.mode==='coordinates'?`coord-${exercise.x}-${exercise.y}`:resultText;
               seen.add(key);pairs.push({id:pairs.length,label,result,matchValue,mode:exercise.mode,visual});
            }
            // Repli sûr si un mode produit trop peu d'énoncés distincts.
            while(pairs.length<count){const a=rand(2,12),b=rand(2,12),label=`${a} × ${b} = ?`,result=String(a*b),key=`${label}|${result}`;if(!seen.has(key)){seen.add(key);pairs.push({id:pairs.length,label,result,matchValue:result,mode:'quick',visual:''});}}
            return shuffle(pairs);
         }
         function updateGogoProgress(){
            const pct=Math.min(100,gogoPairs/gogoTarget*100);$('gogoProgressFill').style.width=pct+'%';
            [1,2,3].forEach(n=>{if(gogoPairs>=Math.ceil(gogoTarget*n/3))$('gogoStar'+n).classList.add('earned');else $('gogoStar'+n).classList.remove('earned');});
         }
         function makeGogoCard(c){
            const b=document.createElement('button');b.className='gogo-card';b.dataset.pair=String(c.pair);b.dataset.kind=c.kind;b.dataset.matchValue=String(c.matchValue??'');if(c.kind==='calc'&&c.visual){b.innerHTML=`<span>${escapeHtml(c.text)}</span>${c.visual}`;}else b.textContent=c.text;b.onclick=()=>selectGogoCard(b);return b;
         }
         function makeGogoSlot(card){
            const slot=document.createElement('div');slot.className='gogo-slot';
            if(card)slot.appendChild(makeGogoCard(card));
            return slot;
         }
         function gogoCardFor(pair,kind){
            return {pair:String(pair.id),kind,matchValue:String(pair.matchValue??pair.result),text:kind==='calc'?pair.label:(Number.isFinite(Number(pair.result))?Number(pair.result).toLocaleString('fr-FR'):String(pair.result)),visual:''};
         }
         function drawGogoBoard(){
            const board=$('gogoBoard');board.innerHTML='';
            const first=gogoQueue.splice(0,4);
            let cards;
            if(gogoLevel<=3){
               // Aux premiers niveaux : calculs dans la colonne gauche,
               // réponses dans la colonne droite. Les deux colonnes sont mélangées indépendamment.
               const calculations=shuffle(first.map(pair=>gogoCardFor(pair,'calc')));
               const results=shuffle(first.map(pair=>gogoCardFor(pair,'result')));
               cards=calculations.flatMap((card,index)=>[card,results[index]]);
            }else{
               cards=shuffle(first.flatMap(pair=>[gogoCardFor(pair,'calc'),gogoCardFor(pair,'result')]));
            }
            cards.forEach(card=>{gogoIntroduced.add(`${card.pair}:${card.kind}`);board.appendChild(makeGogoSlot(card));});
            syncGogoQueue();
         }
         function syncGogoQueue(){
            while(gogoQueue.length){
               const id=String(gogoQueue[0].id);
               if(gogoIntroduced.has(`${id}:calc`)&&gogoIntroduced.has(`${id}:result`))gogoQueue.shift();
               else break;
            }
         }
         function gogoReplacementCandidates(){
            syncGogoQueue();
            const board=$('gogoBoard');
            const visiblePairs=new Set(Array.from(board.querySelectorAll('.gogo-card')).map(card=>card.dataset.pair));
            const partial=Array.from(visiblePairs).filter(id=>
               gogoIntroduced.has(`${id}:calc`)!==gogoIntroduced.has(`${id}:result`)
            );
            const upcoming=gogoQueue.slice(0,2).map(pair=>String(pair.id));
            const allowed=new Set([...partial,...upcoming]);
            const candidates=[];
            allowed.forEach(id=>{
               const pair=gogoQueue.find(item=>String(item.id)===id)||gogoAllPairs.find(item=>String(item.id)===id);
               if(!pair)return;
               ['calc','result'].forEach(kind=>{
                  const key=`${id}:${kind}`;
                  if(!gogoIntroduced.has(key))candidates.push(gogoCardFor(pair,kind));
               });
            });
            return candidates;
         }
         function refillGogoSlots(slots){
            const empty=shuffle(slots.filter(slot=>slot&&slot.isConnected&&!slot.querySelector('.gogo-card')));
            const usedPairs=new Set();
            empty.forEach(slot=>{
               let candidates=gogoReplacementCandidates();
               if(!candidates.length)return;
               // Si deux cases sont à remplir, privilégie deux duos différents pour ne pas
               // faire apparaître systématiquement les deux éléments d'une même paire ensemble.
               const diversified=candidates.filter(card=>!usedPairs.has(card.pair));
               if(diversified.length)candidates=diversified;
               const card=candidates[Math.floor(Math.random()*candidates.length)];
               gogoIntroduced.add(`${card.pair}:${card.kind}`);usedPairs.add(card.pair);
               slot.replaceChildren(makeGogoCard(card));
            });
            syncGogoQueue();
         }
         function addGogoPair(slots){
            refillGogoSlots(slots||Array.from($('gogoBoard').children).filter(slot=>!slot.querySelector('.gogo-card')));
         }
         function selectGogoCard(b){
            if(gogoPaused||gogoBusy||gogoPairs>=gogoTarget||b.disabled||b.classList.contains('matched')||gogoRemaining<=0)return;
            // Un second clic sur la même carte annule simplement sa sélection.
            if(b.classList.contains('selected')){b.classList.remove('selected');gogoSelected=gogoSelected.filter(card=>card!==b);return;}
            b.classList.add('selected');gogoSelected.push(b);
            if(gogoSelected.length!==2)return;
            gogoBusy=true;const [a,c]=gogoSelected;
            const valueA=String(a.dataset.matchValue),valueC=String(c.dataset.matchValue);
            const numericA=Number(valueA),numericC=Number(valueC);
            const sameValue=Number.isFinite(numericA)&&Number.isFinite(numericC)?numericA===numericC:valueA===valueC;
            // Les deux cartes d'un même duo partagent un identifiant immuable.
            // On l'accepte directement (même si le résultat est formaté ou non numérique) ;
            // entre deux duos différents, on autorise aussi les résultats mathématiques égaux.
            const samePair=String(a.dataset.pair)===String(c.dataset.pair);
            const isCalcResult=a.dataset.kind!==c.dataset.kind&&(samePair||sameValue);
            if(isCalcResult){
               const pairElapsed=Date.now()-(gogoLastPairAt||Date.now());recordTiming(gogoTimingStats,pairElapsed,0);recordTiming(rapidityStats,pairElapsed,0);gogoLastPairAt=Date.now();
               a.classList.add('matched');c.classList.add('matched');
               a.disabled=true;c.disabled=true;
               // Ne conserver visuellement que les 8 dernières paires trouvées.
               const matchedPairId=String(a.dataset.pair);
               gogoRecentMatchedPairs=gogoRecentMatchedPairs.filter(id=>String(id)!==matchedPairId);
               gogoRecentMatchedPairs.push(matchedPairId);
               while(gogoRecentMatchedPairs.length>8){
                  const expiredPair=gogoRecentMatchedPairs.shift();
                  Array.from($('gogoBoard').children).forEach(slot=>{
                     const card=slot.querySelector('.gogo-card');
                     if(card&&card.classList.contains('matched')&&String(card.dataset.pair)===String(expiredPair))slot.remove();
                  });
               }
               $('gogoFeedback').className='feedback';$('gogoFeedback').textContent='';
               // Les paires trouvées restent sur le plateau, grisées et désactivées.
               // On ajoute deux nouvelles cartes au lieu de recycler les emplacements.
               gogoPairs++;$('gogoScore').textContent=gogoPairs;updateGogoProgress();gogoSelected=[];gogoBusy=false;
               const completedAt=gogoPairs>=gogoTarget?Date.now():0;
               if(completedAt&&gogoTimer){gogoElapsedMs+=Math.max(0,completedAt-gogoResumeAt);clearInterval(gogoTimer);gogoTimer=null;}
               setTimeout(()=>{
                  if(completedAt){finishGogo(true,completedAt);return;}
                  if(gogoRemaining>0){
                     const board=$('gogoBoard');
                     let newSlots;
                     if(gogoLevel<=3){
                        // Une nouvelle carte-calcul à gauche et une carte-réponse à droite.
                        newSlots=[makeGogoSlot(null),makeGogoSlot(null)];
                        board.appendChild(newSlots[0]);board.appendChild(newSlots[1]);
                        const candidates=gogoReplacementCandidates();
                        const calc=candidates.filter(card=>card.kind==='calc');
                        const result=candidates.filter(card=>card.kind==='result');
                        const pickCard=list=>list.length?list[Math.floor(Math.random()*list.length)]:null;
                        const left=pickCard(calc);
                        const otherResults=result.filter(card=>!left||card.pair!==left.pair);
                        const right=pickCard(otherResults.length?otherResults:result);
                        if(left){gogoIntroduced.add(`${left.pair}:${left.kind}`);newSlots[0].replaceChildren(makeGogoCard(left));}
                        if(right){gogoIntroduced.add(`${right.pair}:${right.kind}`);newSlots[1].replaceChildren(makeGogoCard(right));}
                        syncGogoQueue();
                     }else{
                        newSlots=[makeGogoSlot(null),makeGogoSlot(null)];
                        board.appendChild(newSlots[0]);board.appendChild(newSlots[1]);
                        refillGogoSlots(newSlots);
                     }
                  }
               },650);
            }else{
               a.classList.add('answer-wrong');c.classList.add('answer-wrong');$('gogoFeedback').className='feedback';$('gogoFeedback').textContent='';
               setTimeout(()=>{a.classList.remove('selected','answer-wrong');c.classList.remove('selected','answer-wrong');gogoSelected=[];gogoBusy=false;},1100);
            }
         }
         function runGogoClock(){
            clearInterval(gogoTimer);gogoResumeAt=Date.now();gogoTimer=setInterval(()=>{gogoRemaining--;$('gogoTime').textContent=gogoRemaining;if(gogoRemaining<=0)finishGogo(false);},1000);
         }
         function savePausedGogo(){
            const board=Array.from($('gogoBoard').children).map(slot=>{const card=slot.querySelector('.gogo-card');return card?{pair:card.dataset.pair,kind:card.dataset.kind,matchValue:card.dataset.matchValue,text:card.textContent,matched:card.classList.contains('matched')}:null;});
            localStorage.setItem(GOGO_PAUSE_KEY,JSON.stringify({mode:gogoMathMode,level:gogoLevel,remaining:gogoRemaining,pairs:gogoPairs,target:gogoTarget,elapsed:gogoElapsedMs,timing:gogoTimingStats,lastPairAt:gogoLastPairAt,allPairs:gogoAllPairs,queue:gogoQueue,introduced:[...gogoIntroduced],recentMatchedPairs:gogoRecentMatchedPairs,board}));
         }
         function restorePausedGogo(){
            let state;try{state=JSON.parse(localStorage.getItem(GOGO_PAUSE_KEY)||'null');}catch(_){state=null;}
            if(!state||!Array.isArray(state.board)||!state.board.length)return false;
            gogoMathMode=state.mode||'quick';gogoLevel=Number(state.level)||1;gogoRemaining=Number(state.remaining)||1;gogoPairs=Number(state.pairs)||0;gogoTarget=Number(state.target)||24;gogoElapsedMs=Number(state.elapsed)||0;gogoTimingStats=state.timing||createTimingStats();gogoLastPairAt=Date.now();gogoAllPairs=Array.isArray(state.allPairs)?state.allPairs:[];gogoQueue=Array.isArray(state.queue)?state.queue:[];gogoIntroduced=new Set(state.introduced||[]);gogoRecentMatchedPairs=Array.isArray(state.recentMatchedPairs)?state.recentMatchedPairs.slice(-8):[...new Set((state.board||[]).filter(card=>card&&card.matched).map(card=>String(card.pair)))].slice(-8);gogoSelected=[];gogoBusy=false;gogoPaused=true;
            renderSharedMathModeCards('gogoMathModes',gogoMathMode,setGogoMode);renderGogoLevels();$('gogoTime').textContent=String(gogoRemaining);$('gogoScore').textContent=String(gogoPairs);$('gogoTarget').textContent=String(gogoTarget);$('gogoDifficulty').textContent=`Niveau ${gogoLevel}`;$('gogoProgressFill').style.width=`${Math.min(100,gogoPairs/gogoTarget*100)}%`;
            [1,2,3].forEach(n=>$(`gogoStar${n}`).classList.toggle('earned',gogoPairs>=Math.ceil(gogoTarget*n/3)));
            $('gogoBoard').innerHTML='';state.board.forEach(card=>{const slot=document.createElement('div');slot.className='gogo-slot';if(card){const b=makeGogoCard(card);if(card.matched){b.classList.add('matched');b.disabled=true;}slot.appendChild(b);} $('gogoBoard').appendChild(slot);});
            $('gogoSetupControls').hidden=true;$('gogoStart').style.display='none';$('gogoGamePanel').hidden=false;$('gogoResultPanel').hidden=true;$('gogoPausePanel').hidden=false;$('gogoBoard').hidden=true;$('gogoPause').hidden=true;$('duoGogo').classList.add('gogo-playing');return true;
         }
         function pauseGogo(){
            if(gogoPaused||!gogoTimer)return;
            gogoElapsedMs+=Date.now()-gogoResumeAt;clearInterval(gogoTimer);gogoTimer=null;gogoPaused=true;savePausedGogo();
            $('gogoPausePanel').hidden=false;$('gogoBoard').hidden=true;$('gogoPause').hidden=true;
         }
         function resumeGogo(){
            if(!gogoPaused)return;
            gogoPaused=false;$('gogoPausePanel').hidden=true;$('gogoBoard').hidden=false;$('gogoPause').hidden=false;runGogoClock();
         }
         function startGogo(){
            resetGogo();$('duoGogo').classList.add('gogo-playing');$('gogoSetupControls').hidden=true;$('gogoStart').style.display='none';$('gogoPause').hidden=false;gogoStartedAt=Date.now();gogoElapsedMs=0;gogoTimingStats=createTimingStats();gogoLastPairAt=Date.now();
            gogoAllPairs=makeGogoPairs(gogoTarget);gogoQueue=[...gogoAllPairs];drawGogoBoard();runGogoClock();
         }
         function finishGogo(completed,finishedAt=Date.now()){
            if(!$('gogoResultPanel').hidden)return;localStorage.removeItem(GOGO_PAUSE_KEY);
            if(gogoTimer)gogoElapsedMs+=Math.max(0,finishedAt-gogoResumeAt);
            clearInterval(gogoTimer);gogoTimer=null;gogoPaused=false;gogoBusy=true;$('gogoPausePanel').hidden=true;$('gogoPause').hidden=true;$('gogoBoard').hidden=false;$('gogoBoard').querySelectorAll('button').forEach(b=>b.disabled=true);
            const elapsed=Math.max(0,Math.round(gogoElapsedMs/100)/10);
            // Le temps non consommé devient un bonus de fin de niveau (10 points par seconde restante).
            const remainingTimeBonus=completed?Math.max(0,gogoRemaining)*GAME_RULES.GOGO_REMAINING_SECOND_BONUS:0;
            if(remainingTimeBonus){points+=remainingTimeBonus;}
            const best=Math.max(gogoPairs,Number(localStorage.getItem('mathrush_gogo_best')||0));localStorage.setItem('mathrush_gogo_best',best);
            const timeKey=`mathrush_gogo_time_${gogoMathMode}_${gogoLevel}`;const previousTime=Number(localStorage.getItem(timeKey)||0);
            const improved=completed&&(!previousTime||elapsed<previousTime);
            if(improved)localStorage.setItem(timeKey,String(elapsed));
            let unlockedLevel=gogoUnlockedLevel();
            if(completed){const progress=readGogoProgress();progress[gogoMathMode]=Math.max(Number(progress[gogoMathMode]||1),gogoLevel+1);localStorage.setItem(GOGO_PROGRESS_KEY,JSON.stringify(progress));unlockedLevel=Math.max(unlockedLevel,gogoLevel+1);}
            const stars=gogoPairs>=Math.ceil(gogoTarget*2/3)?3:gogoPairs>=Math.ceil(gogoTarget/3)?2:gogoPairs>0?1:0;
            ['gogoStar1','gogoStar2','gogoStar3'].forEach((id,i)=>$(id).classList.toggle('earned',i<stars));
            let timeMessage=`Temps effectué : ${formatGogoTime(elapsed)}.`;
            if(completed){
               if(!previousTime)timeMessage+=` Premier temps enregistré !`;
               else if(improved)timeMessage+=` Nouveau record : tu gagnes ${formatGogoTime(previousTime-elapsed)} sur ton ancien temps de ${formatGogoTime(previousTime)} !`;
               else timeMessage+=` Ton record est toujours de ${formatGogoTime(previousTime)} (écart : ${formatGogoTime(elapsed-previousTime)}).`;
            }
            const resultTitle=completed?'🎉 Bravo, niveau réussi !':'⏱️ Niveau non terminé';
            const resultDetails=completed?`Tu as trouvé les ${gogoPairs}/${gogoTarget} paires. ${'⭐'.repeat(stars)}`:`Tu as trouvé ${gogoPairs}/${gogoTarget} paires. Encore un petit effort !`;
            const unlockMessage=completed?`<p class="gogo-unlocked">🔓 Niveau ${unlockedLevel} débloqué !</p>`:'';
            $('gogoFeedback').className='feedback';$('gogoFeedback').textContent='';
            $('gogoGamePanel').hidden=true;
            $('gogoResultPanel').hidden=false;
            $('gogoResultContent').innerHTML=`<div class="gogo-result-card ${completed?'success':'retry'}"><div class="gogo-result-icon">${completed?'🏆':'💪'}</div><h3>${resultTitle}</h3><p>${resultDetails}</p>${unlockMessage}<p class="gogo-time-result">${timeMessage}</p><div class="gogo-time-bonus"><small>Bonus grâce au temps restant</small><strong>+${remainingTimeBonus} points</strong><p>${completed?`${gogoRemaining} seconde(s) restantes × ${GAME_RULES.GOGO_REMAINING_SECOND_BONUS} points`:'Bonus accordé uniquement en cas de réussite'}</p></div></div>`;
            $('gogoImprove').style.display='block';$('gogoImprove').textContent=completed?'Rejouer pour améliorer mon temps':'Réessayer ce niveau';
            $('gogoNext').style.display=completed?'block':'none';$('gogoNext').textContent=`Niveau ${unlockedLevel} : plus difficile`;
            persist();renderGogoLevels();renderQuests();
         }
         $('gogoStart').onclick=startGogo;
         $('gogoPause').onclick=pauseGogo;
         $('gogoResume').onclick=resumeGogo;
         $('gogoStopPaused').onclick=()=>{resetGogo();gogoLevel=gogoUnlockedLevel();renderSharedMathModeCards('gogoMathModes',gogoMathMode,setGogoMode);renderGogoLevels();show('duoGogo');};
         $('gogoChangePaused').onclick=()=>{resetGogo();gogoLevel=gogoUnlockedLevel();renderSharedMathModeCards('gogoMathModes',gogoMathMode,setGogoMode);renderGogoLevels();};
         $('gogoImprove').onclick=()=>startGogo();
         $('gogoNext').onclick=()=>{gogoLevel=Math.min(gogoUnlockedLevel(),gogoLevel+1);renderGogoLevels();startGogo();};
         $('gogoQuit').onclick=()=>{resetGogo();gogoLevel=gogoUnlockedLevel();renderSharedMathModeCards('gogoMathModes',gogoMathMode,setGogoMode);renderGogoLevels();show('duoGogo');};
         /* DUEL : le serveur logique est l'hôte. Le premier joueur qui donne la bonne réponse clôt la manche des deux côtés. */
         /* Réseau : STUN pour la découverte directe + TURN (Open Relay Project, gratuit) en relais de secours.
            Sans TURN, deux smartphones en 4G/5G derrière des NAT stricts ne parviennent souvent pas à se connecter. */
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
         let peer = null, conn = null, role = null, duelDiff = 2, round = 0, roundTarget = 10, duelMy = 0, duelOpp = 0, duelQ = null, roundEnded = false, answeredThisRound = false, duelLive = false, rematchPending = false, opponentLeft = false, duelAdvanceRule = 'firstCorrect', duelMathMode = 'quick', duelHostAnswered = null, duelGuestAnswered = null, duelFirstCorrectSide = null;
         let duelOpponentUserId = null, duelOpponentName = 'Adversaire', duelMatchKind = 'duel', duelResultSaved = false, pendingRematchKind = 'revenge';
         const netStatus = t => $('networkStatus').textContent = t;
         const FRIENDS_KEY = 'mathrush_friends_v1';
         function getFriends() { try { return JSON.parse(localStorage.getItem(FRIENDS_KEY) || '[]'); } catch (e) { return []; } }
         function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
         // Adaptateur de présentation tactile : le contenu (fraction, pourcentage, décimal)
         // est transmis séparément du modèle graphique choisi.
         function touchUnitLabel(ex,kind){
            const generic=['number-value','basic-operation','multi-step-operation','multiplication-product','exact-division','power-operation'].includes(ex.contentId);
            if(generic)return kind==='square-100'?'1 unité par case':kind==='square-bar'?'10 unités par barre':kind==='pie-chart'?'1 part du camembert':'1 unité par case';
            if(kind==='square-100')return ex.contentId==='decimal-value'?'0,01 par case':ex.categoryId==='fractions'?'1/100 par case':'1 % par case';
            if(kind==='square-bar')return ex.contentId==='decimal-value'?'0,1 par barre':ex.categoryId==='fractions'?'10/100 par barre':'10 % par barre';
            if(kind==='pie-chart')return ex.contentId==='decimal-value'?`1/${ex.touchParts||8} par part`:ex.categoryId==='fractions'?`1/${ex.touchParts||8} par part`:`${Math.round(100/(ex.touchParts||8))} % par part`;
            return '1/9 par case';
         }
         function touchModelHtml(ex, editable=false){
            const kind=ex.presentationId||'square-100',unitSize=kind==='square-100'?100:kind==='square-bar'?10:kind==='pie-chart'?Math.max(2,Math.min(8,Number(ex.touchParts)||8)):9;
            const target=Math.max(0,Math.round(Number(ex.touchTarget)||0));
            // En lecture, un carré-bar complet contient 10 barres de 10 unités.
            // 30 unités = 3 barres colorées dans un seul carré-bar, pas 3 carrés-bar.
            const barReadMode=kind==='square-bar'&&!editable;
            const units=barReadMode?Math.max(1,Math.ceil(target/100)):Math.max(1,Math.ceil(target/unitSize));
            const total=barReadMode?units*10:units*unitSize;
            const filled=editable?0:barReadMode?Math.min(total,Math.ceil(target/10)):Math.min(total,target);
            const unitLabel=touchUnitLabel(ex,kind);
            const title=kind==='square-100'?'Carré 100':kind==='square-bar'?'Carré barré':kind==='pie-chart'?'Camembert':'Carré 9';
            const rawTemplate=String(ex.contentTemplate||'{contentLabel}');const contentText=rawTemplate.replace(/\{(contentLabel|expression|answerLabel|categoryId)\}/g,(_,key)=>String(ex[key]??''));const content=`<div class="touch-content">${escapeHtml(contentText||ex.contentLabel||ex.expression||'')}</div>`;const design=ex.modelDesign||{};const designStyle=`--touch-fill:${design.fillColor||'#20a9e9'};--touch-empty:${design.emptyColor||'#ffffff'};--touch-border:${design.borderColor||'#cbd5e1'};--touch-border-width:${Number(design.borderWidth??2)}px;--touch-gap:${Number(design.gap??2)}px;--touch-radius:${Number(design.radius??7)}px;--touch-separator-width:${Number(design.separatorWidth??2)};--touch-border-style:${design.borderStyle||'solid'};--touch-border-dash:${design.borderStyle==='dashed'?'4 3':design.borderStyle==='dotted'?'1 3':'none'};--touch-shadow:${design.shadow==='strong'?'0 8px 24px rgba(20,40,70,.22)':design.shadow==='soft'?'0 3px 12px rgba(20,40,70,.12)':'none'};`;const size=Number(design.size||100);
            const cell=(index,cls='touch-cell')=>editable?`<button type="button" class="${cls} ${index<filled?'on':''}" data-touch-index="${index}" aria-label="Élément ${index+1}"></button>`:`<i class="${cls} ${index<filled?'on':''}"></i>`;
            let visual='';
            if(kind==='square-100'){
               visual=`<div class="touch-units touch-units-100" data-touch-kind="cells">${Array.from({length:units},(_,u)=>`<div class="touch-square-100" style="--unit-index:${u};margin-top:${-u*250}px;margin-left:${u===0?0:u*30}px" aria-label="Carré 100 numéro ${u+1}">${Array.from({length:100},(_,i)=>cell(u*100+i)).join('')}</div>`).join('')}</div>`;
            }else if(kind==='square-bar'){
               visual=`<div class="touch-units touch-units-bar" data-touch-kind="cells">${Array.from({length:units},(_,u)=>`<div class="touch-square-bar" style="--unit-index:${u};z-index:${units-u};margin-top:${u===0?0:-98}px;margin-left:${u===0?0:u*30}px" aria-label="Carré barré ${u+1}, 10 barres de 10 unités">${Array.from({length:10},(_,i)=>cell(u*10+i,'touch-bar-cell')).join('')}</div>`).join('')}</div>`;
            }else if(kind==='square-9'){
               visual=`<div class="touch-square-9" data-touch-kind="cells">${Array.from({length:9},(_,i)=>cell(i)).join('')}</div>`;
            }else{
               const parts=unitSize,segments=Array.from({length:parts},(_,i)=>`${i<filled?'#3188f5':'#e7edf5'} ${i/parts*100}% ${(i+1)/parts*100}%`).join(',');
               visual=`<div class="touch-pie-stack" data-touch-kind="pie">${Array.from({length:units},(_,u)=>{const start=u*parts,n=Math.max(0,Math.min(parts,filled-start));const stops=Array.from({length:parts},(_,i)=>`${i<n?'var(--touch-fill,#20a9e9)':'var(--touch-empty,#ffffff)'} ${i/parts*100}% ${(i+1)/parts*100}%`).join(',');const separators=Array.from({length:parts},(_,i)=>`<line x1="50" y1="50" x2="50" y2="3" transform="rotate(${i*360/parts} 50 50)" />`).join('');return `<div class="touch-pie" data-pie-unit="${u}" data-parts="${parts}" style="--touch-parts:${parts};background-image:conic-gradient(${stops})"><svg class="touch-pie-segment-lines" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48.5"/><g>${separators}</g></svg></div>`;}).join('')}</div>`;
            }
            const countText=editable?`0 / ${total} · ${unitLabel}`:barReadMode?`${filled} / ${total} barres · 10 unités par barre`:'Combien d’unités sont représentées ?';
            return `<section class="touch-model" style="${designStyle}--touch-size:${size/100}" data-touch-model="${kind}" data-unit-size="${unitSize}" data-unit-label="${escapeHtml(unitLabel)}" data-touch-layout="${design.layout||'auto'}"><small>${title} · ${editable?'glisse le doigt pour remplir':'modèle déjà rempli'}</small>${!editable&&ex.contentSlot==='inside'?`<div class="touch-visual-wrap">${visual}${content}</div>`:ex.contentSlot==='hidden'?visual:content+visual}<div class="touch-count" aria-live="polite">${countText}</div></section>`;
         }
         function bindTouchModel(host, onCount){
            const model=host.querySelector('[data-touch-model]');if(!model)return;
            const kind=model.dataset.touchModel,total=kind==='square-100'?100:kind==='square-bar'?10:kind==='pie-chart'?Math.max(2,Math.min(8,Number(model.querySelector('[data-parts]')?.dataset.parts)||8)):9;
            const selected=new Set();let drawing=false,drawValue=true;const pies=[...model.querySelectorAll('.touch-pie')];
            const paint=()=>{
               model.querySelectorAll('[data-touch-index]').forEach(button=>{const on=selected.has(Number(button.dataset.touchIndex));button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));});
               pies.forEach((pie,u)=>{const parts=Number(pie.dataset.parts)||total,start=u*parts;const stops=Array.from({length:parts},(_,i)=>`${selected.has(start+i)?'var(--touch-fill,#3188f5)':'var(--touch-empty,#e7edf5)'} ${i/parts*100}% ${(i+1)/parts*100}%`);pie.style.backgroundImage=`repeating-conic-gradient(var(--touch-border,#9aa8bb) 0deg 1.5deg,transparent 1.5deg ${360/parts}deg),conic-gradient(${stops.join(',')})`;});
               const count=model.querySelector('.touch-count');if(count)count.textContent=`${selected.size} / ${model.querySelectorAll('[data-touch-index]').length||total} · ${model.dataset.unitLabel||'unité'}`;
               onCount(selected.size);
            };
            const apply=(index)=>{if(index<0)return;if(drawValue)selected.add(index);else selected.delete(index);paint();};
            model.addEventListener('pointerdown',event=>{const cell=event.target.closest('[data-touch-index]');if(cell){event.preventDefault();drawing=true;const index=Number(cell.dataset.touchIndex);drawValue=!selected.has(index);apply(index);}});
            model.addEventListener('pointerover',event=>{if(!drawing)return;const cell=event.target.closest('[data-touch-index]');if(cell)apply(Number(cell.dataset.touchIndex));});
            window.addEventListener('pointermove',event=>{if(!drawing)return;const hit=document.elementFromPoint(event.clientX,event.clientY);const cell=hit?.closest?.('[data-touch-index]');if(cell&&model.contains(cell)){apply(Number(cell.dataset.touchIndex));return;}const pie=hit?.closest?.('.touch-pie');if(pie&&model.contains(pie)){const r=pie.getBoundingClientRect(),x=event.clientX-r.left-r.width/2,y=event.clientY-r.top-r.height/2;const angle=(Math.atan2(y,x)*180/Math.PI+90+360)%360,parts=Number(pie.dataset.parts)||total;apply(Number(pie.dataset.pieUnit||0)*parts+Math.floor(angle/360*parts));}});
            const stop=()=>{drawing=false;};window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
            pies.forEach(pie=>{
               const mark=event=>{const r=pie.getBoundingClientRect(),x=event.clientX-r.left-r.width/2,y=event.clientY-r.top-r.height/2;let angle=(Math.atan2(y,x)*180/Math.PI+90+360)%360;const parts=Number(pie.dataset.parts)||total,i=Math.floor(angle/360*parts),index=Number(pie.dataset.pieUnit||0)*parts+i;apply(index);};
               pie.addEventListener('pointerdown',event=>{event.preventDefault();drawing=true;const r=pie.getBoundingClientRect(),x=event.clientX-r.left-r.width/2,y=event.clientY-r.top-r.height/2;let angle=(Math.atan2(y,x)*180/Math.PI+90+360)%360;const i=Math.floor(angle/360*(Number(pie.dataset.parts)||total));drawValue=!selected.has(Number(pie.dataset.pieUnit||0)*(Number(pie.dataset.parts)||total)+i);mark(event);});
               pie.addEventListener('pointermove',event=>{if(drawing)mark(event);});
            });
         }

         function renderFriends() {
            const box = $('friendsList'); if (!box) return; const a = getFriends();
            if (!a.length) { box.textContent = 'Aucun ami enregistré pour le moment.'; return; }
            box.innerHTML = a.map((f, i) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)"><span><b>${escapeHtml(f.name)}</b><br><small>${escapeHtml(f.code)}</small></span><span style="display:flex;gap:5px"><button class="iconbtn" data-friend-join="${i}">Jouer</button><button class="iconbtn" data-friend-del="${i}">×</button></span></div>`).join('');
            box.querySelectorAll('[data-friend-join]').forEach(b => b.onclick = () => joinFriend(getFriends()[Number(b.dataset.friendJoin)].code));
            box.querySelectorAll('[data-friend-del]').forEach(b => b.onclick = () => { const a = getFriends(); a.splice(Number(b.dataset.friendDel), 1); localStorage.setItem(FRIENDS_KEY, JSON.stringify(a)); renderFriends(); });
         }
         function addCurrentOpponent() {
            if (!conn || !conn.peer) { alert('Code de salon indisponible.'); return; }
            const opponentId = conn.peer;
            const code = String(opponentId || '').replace(/^mathrush-/, '').toUpperCase();
            const name = prompt('Nom de cet ami :', 'Mon ami'); if (name === null) return;
            const a = getFriends().filter(f => f.code.toLowerCase() !== code.toLowerCase()); a.push({ name: name.trim() || 'Mon ami', code });
            localStorage.setItem(FRIENDS_KEY, JSON.stringify(a)); renderFriends();
            const myId = peer && peer.id ? peer.id : '';
            if (conn.open && myId) conn.send({ type: 'friendAdded', fromId: myId, fromName: 'Ton adversaire' });
            alert('Ami enregistré ! Ton adversaire a été averti et peut t’ajouter en retour.');
         }
         function makeDuelChoiceQuestion(type,prompt,answer,distractors,visual=''){
            const correct=String(answer);
            const uniqueDistractors=[...new Set((distractors||[]).map(String).filter(value=>value!==correct))];
            const options=shuffle([correct,...uniqueDistractors.slice(0,3)]).map(String);
            return{choiceBased:true,type,prompt,visual,opts:options,answerIndex:options.indexOf(correct),ans:correct};
         }
         function duelQuestion(gameContext='duel') {
            const modes=MathRushConfig.MODES.filter(mode=>mode.id!=='mixed').map(mode=>mode.id);
            const type=duelMathMode==='mixed'?modes[rand(0,modes.length-1)]:duelMathMode;
            const generated=MathRushExercises.createSoloExercise(type,Math.max(0,duelDiff-1),rand,shuffle,gameContext);
            const answer=String(generated.ans);
            let prompt=generated.prompt||'';
            let visual=generated.visual||'';
            if(generated.type==='touchModel'){
               const filling=generated.touchMode==='fill';
               prompt=generated.prompt;
               visual=touchModelHtml(generated,filling);
               if(filling)return{choiceBased:true,touchModel:generated,touchFill:true,type:generated.mode,prompt,visual,opts:[String(generated.ans)],answerIndex:generated.ans,ans:String(generated.ans)};
               const options=generated.displayOpts.map(String);
               return{choiceBased:true,touchModel:generated,touchFill:false,type:generated.mode,prompt,visual,opts:options,answerIndex:generated.opts.indexOf(generated.ans),ans:String(generated.ans)};
            }
            if(generated.type==='exponent')prompt=generated.prompt;
            else if(generated.type==='commonSlider')prompt=generated.expression?`Place le résultat de ${generated.expression} sur la règle graduée.`:`Place le résultat de ${generated.a} + ${generated.b} sur la règle graduée.`;
            else if(generated.type==='round')prompt=`Arrondis ${generated.number} à la ${generated.unit===10?'dizaine':generated.unit===100?'centaine':'millier'} la plus proche.`;
            else if(generated.type==='roundingTable'){
               prompt=generated.prompt;
               visual=`${generated.visual||''}<div class="rounding-table"><div>${(generated.tableHeaders||['Élément','Valeur']).map(h=>`<b>${h}</b>`).join('')}</div>${generated.rows.map(row=>`<div>${(row.cells||[row.expression||row.number,row.rounded]).map(cell=>`<span>${cell}</span>`).join('')}</div>`).join('')}</div>`;
            } else if(generated.type==='factorTree'){
               prompt=generated.treeVariant==='division'?`Complète les divisions de l’arbre de ${generated.total}.`:generated.treeVariant==='combined'?`Complète l’arbre qui combine multiplications et divisions de ${generated.total}.`:`Complète l'arbre de facteurs de ${generated.total}.`;
               visual=`<div class="factor-tree-visual tree-${generated.treeVariant||'multiplication'} arrow-${generated.arrowDirection||'down'}"><div class="factor-node">${generated.total}</div><div class="factor-tree-branch"></div><small class="tree-equation">${generated.treeParentEquation||''}</small><div class="factor-tree-row"><div class="factor-node ${generated.missingTarget==='left'?'missing-cell':''}">${generated.missingTarget==='left'?'?':generated.left}</div><div class="factor-node ${generated.missingTarget==='right'?'missing-cell':''}">${generated.missingTarget==='right'?'?':generated.right}</div></div><div class="factor-tree-branch short"></div><small class="tree-equation">${generated.treeLowerEquation||''}</small><div class="factor-tree-row compact"><div class="factor-node ${generated.missingTarget==='lowerA'?'missing-cell':''}">${generated.missingTarget==='lowerA'?'?':generated.lowerA}</div><div class="factor-node ${generated.missingTarget==='lowerB'?'missing-cell':''}">${generated.missingTarget==='lowerB'?'?':generated.lowerB}</div></div></div>`;
            } else if(generated.type==='ppcmChoice')prompt=`Sélectionne le plus petit commun multiple de ${generated.a} et ${generated.b}.`;
            else if(generated.type==='baseTenRounding'){prompt=`Arrondis ${generated.number} à la centaine près.`;const low=Math.floor(generated.number/100)*100,high=low+100,drawBlocks=value=>`<div class="base-ten-rounding-card"><b>${value}</b><span>${Array.from({length:Math.min(5,value/100)},(_,u)=>`<i class="base-ten-hundred" style="--unit-index:${u};margin-top:${u===0?0:u*5}px;margin-left:${u===0?0:-60}px"></i>`).join('')}</span></div>`;visual=`<div class="base-ten-rounding-preview">${drawBlocks(low)}${drawBlocks(high)}</div>`;}
            else if(generated.type==='baseTen'){
               prompt=`Choisis la représentation qui contient ${generated.ans} blocs bleus.`;
               visual=`<div class="count-target">${generated.ans}</div>`;
            } else if(generated.type==='missingBox')prompt=generated.prompt;
            else if(generated.type==='pattern')prompt=`Quel nombre vient ensuite ? ${generated.seq.join(' · ')} · ?`;
            else if(generated.type==='model'){prompt='Observe le modèle et trouve la valeur manquante.';visual=`<div class="model-grid"><div>${generated.displayVals[0]}</div><div>${generated.displayVals[1]}</div><div>${generated.displayVals[2]}</div><div class="missing-cell">?</div></div>`;}
            else if(generated.type==='factors'){prompt=`Complète les facteurs de ${generated.a*generated.b*generated.c}.`;visual=`<div class="factor-tree-visual"><div class="factor-node">${generated.a*generated.b*generated.c}</div><div class="factor-tree-row"><div class="factor-node missing-cell">?</div><div class="factor-node">${generated.known[0]} × ${generated.known[1]}</div></div></div>`;}
            else if(generated.type==='equation'){prompt=`Quelle expression donne ${generated.target} ?`;}
            else if(generated.type==='percent')prompt=`Combien font ${generated.pct} % de ${generated.base} ?`;
            else if(generated.type==='coordinates'){prompt=generated.prompt;visual+=`<details class="coordinate-help"><summary>? Comprendre</summary><p>Échelle : chaque carreau représente 1 unité. Les axes vont de 0 à ${generated.coordinateMax}. Lis d’abord x (horizontal), puis y (vertical).</p></details>`;}
            else if(!prompt)prompt=`${generated.a??''} ${generated.op??''} ${generated.b??''} = ?`;
            let distractors=(generated.opts||[]).map(String).filter(value=>value!==answer);
            if(generated.type==='baseTen'){
               const options=shuffle([answer,...distractors].slice(0,2));
               return{choiceBased:true,type:generated.type,prompt,visual,opts:options,answerIndex:options.indexOf(answer),ans:answer};
            }
            const fallbacks=[String(Number(answer)+2),String(Math.max(0,Number(answer)-2)),String(Number(answer)+5),String(Number(answer)+10)];
            for(const value of fallbacks){if(distractors.length>=3)break;if(value!==answer&&!distractors.includes(value))distractors.push(value);}
            return makeDuelChoiceQuestion(type,prompt,answer,distractors,visual);
         }

         let duelMode = 'calc', burgerDeck = [], hostWrong = false, guestWrong = false;
         let localDuelMode=false,localDuelRound=0,localDuelTurn=0,localDuelPlayers=[],localDuelAnswers=[],localDuelRule='firstCorrect',localDuelHandoff=false,duelTurnSide='host',duelAnsweredSides=[],duelSessionStats=createTimingStats(),localDuelSessionStats=createTimingStats(),duelQuestionStartedAt=0;
         function updateDuelSetupMode(){
            const online=$('duelPlayMode').value==='online';
            $('onlineDuelSetup').style.display=online?'block':'none';$('localDuelSetup').style.display=online?'none':'block';
            const profile=playerProfile.getProfile();$('localDuelOpponent').value=$('localDuelOpponent').value||'Joueur 2';
            renderDuelIdentity({name:'Adversaire',avatar:'3d-rendering-cartoon-man-beach.jpg'});
         }
         $('duelPlayMode').onchange=updateDuelSetupMode;
         $('startLocalDuel').onclick=()=>{
            localDuelMode=true;localDuelSessionStats=createTimingStats();duelDiff=Number($('difficulty').value);duelMathMode=duelMathMode||'quick';roundTarget=10;duelMy=0;duelOpp=0;localDuelRound=1;localDuelTurn=0;
            localDuelRule=$('duelPlayMode').value==='local'?$('localDuelRule').value:$('duelAdvanceRule').value;localDuelAnswers=[];localDuelHandoff=false;role=null;conn=null;
            const profile=playerProfile.getProfile();
            localDuelPlayers=[{name:profile.name||'Joueur 1',avatar:profile.avatar,customAvatar:profile.customAvatar||''},{name:$('localDuelOpponent').value.trim()||'Joueur 2',avatar:'3d-rendering-cartoon-man-beach.jpg',customAvatar:''}];
            renderDuelIdentity(localDuelPlayers[1]);$('duelResult').style.display='none';$('duelActions').style.display='none';renderLocalDuelAttempt();show('duel');
         };
         renderSharedMathModeCards('duelMathModes',duelMathMode,id=>{duelMathMode=id;});
         function burgerQuestion() {
            const item = burgerDeck[(round - 1) % burgerDeck.length];
            // Mélange de l'ordre des réponses pour que la bonne ne soit jamais au même endroit.
            const order = shuffle([...item.opts.keys()]);
            return { burger: true, cat: item.cat || 'SEL OU POIVRE', text: item.q, opts: order.map(i => item.opts[i]), ansIdx: order.indexOf(item.a) };
         }
         function updateDuelScore() { $('myScore').textContent = duelMy; $('opScore').textContent = duelOpp; }
         function renderDuelQuestion(q) {
            duelQ = q; duelQuestionStartedAt=Date.now(); roundEnded = false; answeredThisRound = false; hostWrong = false; guestWrong = false; duelHostAnswered = null; duelGuestAnswered = null; duelFirstCorrectSide = null; $('duelRoundLabel').textContent = `Manche ${round} / 10`; $('duelCountdown').textContent = ''; $('duelFeedback').className = 'feedback'; $('duelFeedback').textContent = '';
            $('duelQuestion').innerHTML = q.touchModel ? `<div class="question"><small>${escapeHtml(q.prompt)}</small>${q.visual||''}</div>` : q.burger
               ? `<div class="burger-cat">${escapeHtml(q.cat)}</div><div class="burger-q">${escapeHtml(q.text)}</div>`
               : q.choiceBased ? `<div class="question"><small>${(MathRushConfig.MODES.find(mode=>mode.id===q.type)?.label)||'Exercice'}</small>${escapeHtml(q.prompt)}</div>${q.visual||''}`
               : `<div class="question"><small>Calcule le plus vite possible</small>${q.a} ${q.op} ${q.b} = ?</div>`;
            if(q.touchModel&&q.touchFill){$('duelOptions').innerHTML=`<button class="choice touch-submit" data-i="${q.answerIndex}" disabled>Valider la représentation</button>`;bindTouchModel($('duelQuestion'),count=>{const button=$('duelOptions').querySelector('button');if(button){button.dataset.i=String(count);button.disabled=count===0;}});}
            else $('duelOptions').innerHTML = q.opts.map((n, i) => q.burger ? `<button class="choice" data-i="${i}">${'ABCD'[i]} · ${escapeHtml(n)}</button>` : q.touchModel ? `<button class="choice" data-i="${i}">${escapeHtml(q.touchModel.displayOpts[i])}</button>` : q.type==='baseTen' ? `<button class="choice count-block-choice" data-i="${i}"><span class="count-blocks" aria-label="${Number(n)} blocs bleus">${Array.from({length:Number(n)},()=>'<i class=\"count-blue-block\"></i>').join('')}</span></button>` : `<button class="choice" data-i="${i}">${escapeHtml(n)}</button>`).join('');
            $('duelOptions').querySelectorAll('button').forEach(b => b.onclick = () => answerDuel(Number(b.dataset.i), b));
            updateDuelScore();
         }
         function renderLocalDuelAttempt(){
            round=localDuelRound;duelMy=localDuelPlayers[0].score||0;duelOpp=localDuelPlayers[1].score||0;
            renderDuelQuestion(duelQuestion());
            $('duelRoundLabel').textContent=`Manche ${localDuelRound} / ${roundTarget}`;
            $('duelCountdown').textContent='';$('duelActions').style.display='none';$('localDuelNext').style.display='none';
            const player=localDuelPlayers[localDuelTurn];$('duelMyName').textContent=player.name;
            $('duelMyAvatar').src=profileAvatarUrl(player);$('duelOpponentName').textContent=localDuelPlayers[1-localDuelTurn].name;
            $('duelOpponentAvatar').src=profileAvatarUrl(localDuelPlayers[1-localDuelTurn]);
         }
         function finishLocalDuelQuestion(){
            $('duelOptions').querySelectorAll('button').forEach(button=>{button.disabled=true;if(Number(button.dataset.i)===duelQ.answerIndex)button.style.border='2px solid #159b68';});
            $('duelFeedback').className='feedback show '+(localDuelAnswers.some(answer=>answer.correct)?'good':'bad');
            $('duelFeedback').textContent=`${localDuelAnswers.some(answer=>answer.correct)?'Bonne réponse !':'Aucune bonne réponse.'} Résultat : ${duelQ.touchModel?.answerLabel||duelQ.ans}.`;
            $('localDuelNext').textContent=localDuelRound===10?'Voir les résultats':'Question suivante';$('localDuelNext').style.display='block';localDuelHandoff=false;
         }
         function answerLocalDuel(value){
            if(answeredThisRound||roundEnded)return;
            answeredThisRound=true;const elapsed=Date.now()-duelQuestionStartedAt;recordTiming(localDuelSessionStats,elapsed,0);recordTiming(rapidityStats,elapsed,0);persist();const correct=value===duelQ.answerIndex;
            localDuelAnswers.push({player:localDuelTurn,correct,at:Date.now()});
            const player=localDuelPlayers[localDuelTurn];
            $('duelOptions').querySelectorAll('button').forEach(button=>button.disabled=true);$('duelQuestion').querySelectorAll('.touch-cell,.touch-bar,.touch-pie').forEach(control=>control.disabled=true);
            if(localDuelRule==='firstCorrect'){
               if(correct){player.score+=100;duelMy=localDuelPlayers[0].score;duelOpp=localDuelPlayers[1].score;updateDuelScore();roundEnded=true;finishLocalDuelQuestion();return;}
               if(localDuelAnswers.length===2){roundEnded=true;finishLocalDuelQuestion();return;}
            }else if(localDuelRule==='allAnswered'){
               if(localDuelAnswers.length===2){const right=localDuelAnswers.filter(a=>a.correct);right.forEach((a,i)=>{localDuelPlayers[a.player].score+=GAME_RULES.POINTS_CORRECT_ANSWER+(i===0?GAME_RULES.POINTS_FIRST_CORRECT_BONUS:0);if(i===0)localDuelSessionStats.bonusPoints+=GAME_RULES.POINTS_FIRST_CORRECT_BONUS;});duelMy=localDuelPlayers[0].score;duelOpp=localDuelPlayers[1].score;updateDuelScore();roundEnded=true;finishLocalDuelQuestion();return;}
            }else{
               if(correct){player.score+=100;duelMy=localDuelPlayers[0].score;duelOpp=localDuelPlayers[1].score;updateDuelScore();roundEnded=true;finishLocalDuelQuestion();return;}
               if(localDuelTurn===1){roundEnded=true;finishLocalDuelQuestion();return;}
            }
            $('duelFeedback').className='feedback show '+(correct?'good':'bad');
            $('duelFeedback').textContent=correct?'Bonne réponse enregistrée.':'Raté ! Cette réponse est enregistrée.';
            localDuelHandoff=true;$('localDuelNext').textContent='Joueur suivant';$('localDuelNext').style.display='block';
         }
         $('localDuelNext').onclick=()=>{
            if(localDuelHandoff){localDuelHandoff=false;localDuelTurn=1-localDuelTurn;renderLocalDuelAttempt();return;}
            if(localDuelRound>=roundTarget){duelSessionStats=localDuelSessionStats;localDuelMode=false;$('localDuelNext').style.display='none';showDuelSummary();$('duelActions').style.display='none';return;}
            localDuelRound++;localDuelTurn=0;localDuelAnswers=[];renderLocalDuelAttempt();
         };
         function startCountdown() {
            duelSessionStats=createTimingStats();
            show('duel'); $('duelResult').style.display = 'none'; $('duelActions').style.display = 'none'; $('duelOptions').innerHTML = ''; $('duelQuestion').innerHTML = '';
            let n = 3; $('duelCountdown').textContent = n;
            const t = () => { n--; if (n > 0) { $('duelCountdown').textContent = n; setTimeout(t, 1000); } else { $('duelCountdown').textContent = 'GO !'; setTimeout(() => { if (role === 'host') hostNext(); }, 500); } };
            setTimeout(t, 1000);
         }
         function hostNext() {
            if (round >= roundTarget) { endDuel(); return; }
            round++; duelQ = duelMode === 'burger' ? burgerQuestion() : duelQuestion(); conn.send({ type: 'question', round, q: duelQ, mode: duelMode }); renderDuelQuestion(duelQ);
         }
         function answerDuel(value, btn) {
            if(localDuelMode){answerLocalDuel(value);return;}
            if (roundEnded || answeredThisRound || !conn || !conn.open) return;
            const elapsed=Date.now()-duelQuestionStartedAt;recordTiming(duelSessionStats,elapsed,0);recordTiming(rapidityStats,elapsed,0);persist();
            const right = duelQ.burger ? value === duelQ.ansIdx : duelQ.choiceBased ? value === duelQ.answerIndex : value === duelQ.ans;
            answeredThisRound=true;$('duelOptions').querySelectorAll('button').forEach(b=>b.disabled=true);$('duelQuestion').querySelectorAll('.touch-cell,.touch-bar,.touch-pie').forEach(control=>control.disabled=true);
            if(duelAdvanceRule==='turns'){
               if(role==='host'){
                  if(right)closeRound('host');else{hostWrong=true;if(guestWrong)closeRound('draw');else{conn.send({type:'turnUpdate',next:'guest',wrong:'host'});$('duelFeedback').className='feedback show bad';$('duelFeedback').textContent='Raté ! Au tour de ton adversaire.';}}
               }else conn.send({type:'answer',right,rule:'turns'});
               return;
            }
            if(duelAdvanceRule==='allAnswered'){
               if(role==='host')recordDuelAnswer('host',right);
               else conn.send({type:'answer',right,rule:'allAnswered'});
               $('duelFeedback').className='feedback show near';$('duelFeedback').textContent='Réponse enregistrée. En attente de l’autre joueur…';return;
            }
            if(right){if(role==='host')closeRound('host');else conn.send({type:'answer',right:true,rule:'firstCorrect'});}
            else{
               if(role==='host'){hostWrong=true;$('duelFeedback').className='feedback show bad';$('duelFeedback').textContent='Raté ! Tu as consommé ta tentative.';if(guestWrong)closeRound('draw');}
               else{conn.send({type:'answer',right:false,rule:'firstCorrect'});$('duelFeedback').className='feedback show bad';$('duelFeedback').textContent='Raté ! Tu as consommé ta tentative.';}
            }
         }
         function recordDuelAnswer(side,right){
            if(side==='host')duelHostAnswered=right;else duelGuestAnswered=right;
            if(right&&duelFirstCorrectSide===null)duelFirstCorrectSide=side;
            if(duelHostAnswered!==null&&duelGuestAnswered!==null)closeRound('both');
         }
         function closeRound(winner) {
            if (roundEnded) return; roundEnded = true;$('duelQuestion').querySelectorAll('.touch-cell,.touch-bar,.touch-pie').forEach(control=>control.disabled=true);
            if(winner==='host')duelMy+=100;else if(winner==='guest')duelOpp+=100;else if(winner==='both'){if(duelHostAnswered)duelMy+=100;if(duelGuestAnswered)duelOpp+=100;if(duelFirstCorrectSide==='host')duelMy+=50;else if(duelFirstCorrectSide==='guest')duelOpp+=50;}
            const goodAnswer = duelQ.touchFill ? (duelQ.touchModel?.answerLabel||duelQ.ans) : duelQ.burger ? ` ${'ABCD'[duelQ.ansIdx]} — ${duelQ.opts[duelQ.ansIdx]}` : duelQ.choiceBased ? duelQ.opts[duelQ.answerIndex] : duelQ.ans;
            $('duelOptions').querySelectorAll('button').forEach(b => b.disabled = true);
            $('duelFeedback').className = 'feedback show ' + (winner === 'draw' ? 'near' : 'good');
            const resultMessage=winner==='host'?'Tu as trouvé en premier !':winner==='guest'?'Ton adversaire a trouvé en premier !':winner==='both'?`Réponses reçues. ${duelHostAnswered?'Tu marques 100 points.':'Tu ne marques pas de point.'} ${duelGuestAnswered?'Ton adversaire marque 100 points.':'Ton adversaire ne marque pas de point.'}`:duelQ.burger?'Manche terminée, personne n\'a trouvé !':'Manche terminée';
            $('duelFeedback').innerHTML = resultMessage + `<br>Bonne réponse : <b>${escapeHtml(String(goodAnswer))}</b>`;
            updateDuelScore();
            conn.send({ type: 'roundEnd', winner, firstCorrectSide:duelFirstCorrectSide, hostScore: role === 'host' ? duelMy : duelOpp, guestScore: role === 'guest' ? duelMy : duelOpp, answer: goodAnswer });
            if(winner==='both'&&duelFirstCorrectSide===role)duelSessionStats.bonusPoints+=50;
            if (role === 'host') setTimeout(hostNext, 2500);
         }
         async function saveMathRushFriendResult() {
            if (role !== 'host' || duelResultSaved || !duelOpponentUserId || !window.JeuxPlatform?.client) return;
            const me = await window.JeuxPlatform.getUser();
            if (!me) return;
            const p = playerProfile.getProfile();
            const { error } = await window.JeuxPlatform.client.rpc('save_mathrush_friend_match', {
               p_guest_id: duelOpponentUserId, p_host_score: duelMy, p_guest_score: duelOpp,
               p_host_name: p.name || 'Joueur', p_guest_name: duelOpponentName, p_match_kind: duelMatchKind
            });
            if (!error) { duelResultSaved = true; loadMathRushFriendHistory(); }
            else console.warn('Historique MathRush non enregistré :', error.message);
         }
         function endDuel() {
            duelLive = false;
            saveMathRushFriendResult().finally(() => {
               if (conn?.open) conn.send({ type: 'finish', hostScore: duelMy, guestScore: duelOpp });
               showDuelSummary();
            });
         }
         async function loadMathRushFriendHistory() {
            const box = $('mathrushFriendHistory');
            if (!box || !window.JeuxPlatform?.client) return;
            const me = await window.JeuxPlatform.getUser();
            if (!me) { box.innerHTML = '<p class="small-note">Connecte-toi pour retrouver ton historique.</p>'; return; }
            const { data, error } = await window.JeuxPlatform.client.rpc('get_mathrush_friend_history');
            if (error) { box.innerHTML = `<p class="small-note">${escapeHtml(error.message)}</p>`; return; }
            if (!(data || []).length) { box.innerHTML = '<p class="small-note">Aucun défi commun enregistré pour le moment.</p>'; return; }
            const totals = new Map();
            (data || []).forEach(row => {
               const item = totals.get(row.friend_id) || {name:row.friend_name,wins:0,losses:0,draws:0};
               if(row.my_score>row.friend_score)item.wins++; else if(row.my_score<row.friend_score)item.losses++; else item.draws++;
               totals.set(row.friend_id,item);
            });
            const standings = [...totals.values()].map(x=>`<div class="mathrush-history-row"><b>${escapeHtml(x.name)}</b><strong>${x.wins} victoire(s) · ${x.losses} défaite(s) · ${x.draws} nul(s)</strong><small>${x.wins>x.losses?'Tu mènes la confrontation':x.wins<x.losses?'Ton ami mène la confrontation':'Confrontation à égalité'}</small></div>`).join('');
            const matches = (data || []).map(row => {
               const result = row.my_score === row.friend_score ? 'Égalité' : row.my_score > row.friend_score ? 'Victoire' : 'Défaite';
               const kind = row.match_kind === 'belle' ? 'Belle' : row.match_kind === 'revenge' ? 'Revanche' : 'Défi';
               return `<div class="mathrush-history-row"><b>${escapeHtml(row.friend_name)}</b><span>${row.my_score} – ${row.friend_score}</span><small>${kind} · ${result} · ${new Date(row.played_at).toLocaleDateString('fr-FR')}</small></div>`;
            }).join('');
            box.innerHTML = `<h5>Confrontations</h5>${standings}<h5>Dernières parties</h5>${matches}`;
         }
         function showDuelSummary(message = '') {
            $('duelCountdown').textContent = ''; $('duelQuestion').innerHTML = ''; $('duelOptions').innerHTML = ''; $('duelResult').style.display = 'block'; $('duelActions').style.display = 'flex';
            const result = duelMy === duelOpp ? 'Égalité !' : duelMy > duelOpp ? 'Victoire !' : 'Cette fois, ton adversaire gagne';
            const won = duelMy > duelOpp, tied = duelMy === duelOpp;
            $('duelResult').className = 'summary competitive-result duel-finish-anim';
            $('duelResult').innerHTML = `<div class="finish-confetti" aria-hidden="true">${won?'🎉 ✨ 🏆 ✨ 🎉':tied?'🤝 ✨ 🤝':'💪 ⭐ 💫'}</div><div class="finish-medal">${message ? '👋' : tied ? '🤝' : won ? '🏆' : '💪'}</div><p class="finish-eyebrow">DÉFI TERMINÉ</p><h2>${message ? escapeHtml(message) : result}</h2><div class="finish-score-grid"><div><small>Ton score</small><strong>${duelMy}</strong></div><div><small>Adversaire</small><strong>${duelOpp}</strong></div></div><p class="finish-rounds">${round} manches jouées</p>${timingSummaryHtml(localDuelMode?localDuelSessionStats:duelSessionStats)}<button class="btn btn-soft full finish-menu-btn" id="duelBackHome" type="button">Retour à l’accueil du Défi</button>`;
            $('duelBackHome').onclick=()=>{show('duelSetup');$('duelResult').style.display='none';$('duelActions').style.display='none';};
         }
         function prepareRematch() {
            round = 0; duelMy = 0; duelOpp = 0; opponentLeft = false; rematchPending = false; duelResultSaved=false; roundEnded = false; answeredThisRound = false; hostWrong = false; guestWrong = false;
            if (role === 'host' && duelMode === 'burger') burgerDeck = buildBurgerDeck();
            $('duelFeedback').className = 'feedback'; $('duelFeedback').textContent = ''; updateDuelScore(); startCountdown();
         }
         function handleData(m) {
            if (m.type === 'ready' && role === 'host') { duelOpponentUserId=m.userId||null; duelOpponentName=m.name||'Adversaire'; renderDuelIdentity({name:m.name,avatar:m.avatar,customAvatar:m.customAvatar});netStatus('Adversaire connecté ! Départ dans 3 secondes.'); startCountdown(); }
            if (m.type === 'settings' && role === 'guest') { duelDiff = m.difficulty; duelMode = m.mode || 'calc'; duelMathMode=m.mathMode||'quick';roundTarget=m.roundTarget||10;duelAdvanceRule=m.advanceRule||'firstCorrect';renderDuelIdentity({name:m.hostName,avatar:m.hostAvatar,customAvatar:m.hostCustomAvatar});duelOpponentUserId=m.hostUserId||null;duelOpponentName=m.hostName||'Adversaire';round = 0; duelMy = 0; duelOpp = 0; netStatus('Paramètres reçus. Départ dans 3 secondes.'); updateDuelScore(); startCountdown(); }
            if (m.type === 'question' && role === 'guest') { round = m.round; if (m.mode) duelMode = m.mode; renderDuelQuestion(m.q); }
            if (m.type === 'answer' && role === 'host' && !roundEnded) {
               if(duelAdvanceRule==='allAnswered'){recordDuelAnswer('guest',!!m.right);return;}
               if(duelAdvanceRule==='turns'){
                  if(m.right)closeRound('guest');else{guestWrong=true;if(hostWrong)closeRound('draw');else conn.send({type:'turnUpdate',next:'host',wrong:'guest'});}
                  return;
               }
               if(m.right)closeRound('guest');else{guestWrong=true;if(hostWrong)closeRound('draw');}
            }
            if(m.type==='turnUpdate'&&!roundEnded){const myTurn=(role==='host'&&m.next==='host')||(role==='guest'&&m.next==='guest');answeredThisRound=!myTurn;$('duelOptions').querySelectorAll('button').forEach(b=>b.disabled=!myTurn);$('duelFeedback').className='feedback show bad';$('duelFeedback').textContent=myTurn?'Ton adversaire a raté. À toi de jouer !':'Raté ! C’est au tour de ton adversaire.';}
            if(m.type==='allAnsweredResult'&&role==='guest'&&!roundEnded){roundEnded=true;const good=duelQ.choiceBased?duelQ.opts[duelQ.answerIndex]:duelQ.ans;$('duelFeedback').className='feedback show '+(m.guestRight?'good':'bad');$('duelFeedback').textContent=`Les deux réponses sont enregistrées. ${m.guestRight?'Tu as trouvé !':'Tu n’as pas trouvé.'} Bonne réponse : ${good}`;}
            if (m.type === 'roundEnd' && role === 'guest') {
               if(m.winner==='both'&&m.firstCorrectSide==='guest')duelSessionStats.bonusPoints+=50;
               roundEnded = true; duelMy = m.guestScore; duelOpp = m.hostScore; updateDuelScore();
               $('duelOptions').querySelectorAll('button').forEach(b => b.disabled = true);
               $('duelFeedback').className = 'feedback show good'; $('duelFeedback').innerHTML = (m.winner === 'guest' ? 'Tu as trouvé en premier !' : m.winner === 'host' ? 'Ton adversaire a trouvé en premier !' : 'Manche terminée') + `<br>Bonne réponse : <b>${m.answer}</b>`;
            }
            if (m.type === 'finish' && role === 'guest') { duelMy = m.guestScore; duelOpp = m.hostScore; showDuelSummary(); }
            if (m.type === 'friendAdded') {
               const senderCode = String(m.fromId || '').replace(/^mathrush-/, '').toUpperCase();
               if (senderCode) {
                  const addBack = confirm('Ton adversaire vient de t’ajouter en ami ! Veux-tu l’ajouter en retour ?');
                  if (addBack) {
                     const nickname = prompt('Quel nom veux-tu lui donner ?', m.fromName || 'Mon ami');
                     if (nickname !== null) {
                        const list = getFriends().filter(f => f.code.toLowerCase() !== senderCode.toLowerCase());
                        list.push({ name: nickname.trim() || 'Mon ami', code: senderCode });
                        localStorage.setItem(FRIENDS_KEY, JSON.stringify(list)); renderFriends();
                        alert('Ami ajouté en retour ! Vous pourrez vous retrouver depuis vos listes d’amis.');
                     }
                  } else {
                     $('duelFeedback').className = 'feedback show near';
                     $('duelFeedback').textContent = 'Ton adversaire t’a ajouté en ami. Tu pourras l’ajouter plus tard depuis cette notification.';
                  }
               }
            }
            if (m.type === 'rematchRequest') {
               pendingRematchKind = m.kind === 'belle' ? 'belle' : 'revenge';
               const label = pendingRematchKind === 'belle' ? 'une belle' : 'une revanche';
               $('duelFeedback').className = 'feedback show near';
               $('duelFeedback').innerHTML = `Ton adversaire propose ${label}. <button type="button" class="btn btn-main" id="acceptMathRematch">Accepter</button> <button type="button" class="btn btn-soft" id="declineMathRematch">Décliner</button>`;
               $('acceptMathRematch').onclick=()=>{conn.send({type:'rematchAccept',kind:pendingRematchKind});duelMatchKind=pendingRematchKind;prepareRematch();};
               $('declineMathRematch').onclick=()=>{conn.send({type:'rematchDecline',kind:pendingRematchKind});$('duelFeedback').textContent='Tu as décliné la proposition.';};
            }
            if (m.type === 'rematchAccept' && rematchPending) { duelMatchKind=m.kind==='belle'?'belle':'revenge'; rematchPending=false; prepareRematch(); }
            if (m.type === 'rematchDecline') { rematchPending = false; $('duelFeedback').className = 'feedback show near'; $('duelFeedback').textContent = 'Ton adversaire a décliné la proposition.'; }
            if (m.type === 'abandon') { opponentLeft = true; rematchPending = false; $('duelFeedback').className = 'feedback show near'; $('duelFeedback').textContent = 'Ton adversaire a quitté le duel.'; showDuelSummary('Ton adversaire a quitté le duel.'); }
         }

         function wire(c) {
            conn = c; c.on('open', () => {
               netStatus('Connexion établie ! Préparation du duel…');
               const profile=playerProfile.getProfile();
               if (role === 'host') { window.JeuxPlatform?.getUser?.().then(u=>{conn?.send({ type: 'settings', difficulty: duelDiff, mode: duelMode, mathMode:duelMathMode, roundTarget, advanceRule:duelAdvanceRule, hostName:profile.name, hostAvatar:profile.avatar, hostCustomAvatar:profile.customAvatar||'', hostUserId:u?.id||null });}); startCountdown(); }
               else window.JeuxPlatform?.getUser?.().then(u=>conn?.send({ type: 'ready', name:profile.name, avatar:profile.avatar, customAvatar:profile.customAvatar||'', userId:u?.id||null }));
            }); c.on('data', handleData); c.on('close', () => { netStatus('La connexion avec ton adversaire a été interrompue.'); if ($('duel').classList.contains('active') && !opponentLeft) { $('duelFeedback').className = 'feedback show near'; $('duelFeedback').textContent = 'La connexion avec ton adversaire a été interrompue.'; } }); c.on('error', () => netStatus('Erreur de connexion au salon.'));
         }
         $('createRoom').onclick = () => {
            if (!window.Peer) { netStatus('Connexion réseau indisponible. Recharge la page avec Internet.'); return; }
            duelOpponentUserId=null;duelResultSaved=false;duelMatchKind='duel';duelDiff = Number($('difficulty').value); duelAdvanceRule=$('duelAdvanceRule').value;duelMathMode=duelMathMode||'quick';roundTarget=10; round = 0; duelMy = 0; duelOpp = 0; role = 'host'; hostWrong = false; guestWrong = false;
            if (duelMode === 'burger') burgerDeck = buildBurgerDeck();
            peer = new Peer('mathrush-' + Math.random().toString(36).slice(2, 8), PEER_OPTS);
            peer.on('open', id => netStatus(`Salon créé ! Partage ce code : ${id.replace('mathrush-', '').toUpperCase()}\nEn attente de ton adversaire…`));
            peer.on('connection', wire); peer.on('error', e => netStatus('Erreur réseau : ' + e.type + '. Essaie de recréer un salon.'));
         };
         $('joinRoom').onclick = () => {
            const code = $('joinCode').value.trim().toLowerCase(); duelOpponentUserId=null;duelResultSaved=false;duelMatchKind='duel'; if (!code) { netStatus('Entre le code du salon.'); return; }
            if (!window.Peer) { netStatus('Connexion réseau indisponible. Recharge la page avec Internet.'); return; }
            role = 'guest'; peer = new Peer(undefined, PEER_OPTS); peer.on('open', () => { netStatus('Tentative de connexion au salon… (quelques secondes selon le réseau)'); wire(peer.connect('mathrush-' + code)); }); peer.on('error', e => netStatus('Impossible de rejoindre : ' + e.type + '. Vérifie le code.'));
         };
         function leaveDuel() { if (conn && conn.open) { try { conn.send({ type: 'abandon' }); } catch (e) { } } const old = peer; peer = null; conn = null; show('home'); if (old) setTimeout(() => { try { old.destroy(); } catch (e) { } }, 350); }
         $('quitDuel').onclick = leaveDuel; $('abandon').onclick = leaveDuel; $('duelMenu').onclick = leaveDuel;
         function requestRematch(kind='revenge') {
            if (!conn || !conn.open) { $('duelFeedback').className = 'feedback show near'; $('duelFeedback').textContent = 'La connexion est fermée. Reviens au menu pour recréer un salon.'; return; }
            if (rematchPending) return;
            rematchPending = true; pendingRematchKind=kind; conn.send({ type: 'rematchRequest', kind });
            $('duelFeedback').className = 'feedback show near'; $('duelFeedback').textContent = `Demande de ${kind==='belle'?'belle':'revanche'} envoyée. En attente de ton adversaire…`;
         }
         function joinFriend(code) {
            duelOpponentUserId=null;duelResultSaved=false;duelMatchKind='duel';
            if (!window.Peer) { netStatus('Connexion réseau indisponible. Recharge la page avec Internet.'); return; }
            role = 'guest'; if (peer) { peer.destroy(); peer = null; } peer = new Peer(undefined, PEER_OPTS);
            peer.on('open', () => wire(peer.connect('mathrush-' + String(code).trim().toLowerCase())));
            peer.on('error', e => netStatus('Impossible de rejoindre : ' + e.type + '. Vérifie que ton ami est en ligne.'));
            show('duelSetup'); netStatus('Connexion à ton ami…');
         }
         $('rematch').onclick = () => requestRematch('revenge'); $('requestBelle')?.addEventListener('click',()=>requestRematch('belle'));
         $('addFriend').onclick = addCurrentOpponent;
         window.addEventListener('jeux-auth-changed',loadMathRushFriendHistory); window.addEventListener('jeux-profile-synced',loadMathRushFriendHistory); setTimeout(loadMathRushFriendHistory,900);
         $('homeProgress').textContent = `Section ${section} · Niveau ${level}`; $('totalPoints').textContent = points; renderPath(); renderFriends(); persist();

         // Multijoueur en ligne MathRush : 3 à 8 participants, trois règles de passage.
         const localMathScreen = $('localMath');
         if (localMathScreen) {
            const mathPlayers=[];
            let mathPeer=null,mathConnections=[],mathHost=false,mathOnlineId='',mathTurn=0,mathRound=1,mathLocalQuestion=null,mathLocalLocked=false,mathGameStarted=false,mathQuestionMode='quick',mathAdvanceRule='firstCorrect',mathAnswers={},mathTurnOrder=[],mathQuestionStartedAt=0,mathPlayerTiming={};
            renderSharedMathModeCards('mathRoomModes',mathQuestionMode,id=>{mathQuestionMode=id;});
            function setMathStatus(message){$('mathRoomStatus').textContent=message;}
            function mathIdentity(){const profile=playerProfile.getProfile();return{name:profile.name||'Joueur',avatar:profile.avatar,customAvatar:profile.customAvatar||''};}
            function renderMathRoster(){
               $('mathRoomRoster').style.display='block';
               $('mathRoomRoster').innerHTML=`Salon ${mathPlayers.length}/8 : ${mathPlayers.map(player=>`<img class="local-math-avatar" src="${profileAvatarUrl(player)}" alt=""> ${escapeHtml(player.name)}${$('mathTeamMode').value==='teams'?` · Équipe ${player.team+1}`:''}`).join(' · ')}`;
               $('mathHostStart').style.display=mathHost?'block':'none';$('mathHostStart').disabled=mathPlayers.length<3||mathGameStarted;
            }
            function broadcastMath(message){mathConnections.forEach(connection=>{if(connection.open)connection.send(message);});}
            function makeMathQuestion(){duelMathMode=mathQuestionMode;return duelQuestion('multiplayer');}
            function mathScores(){return mathPlayers.map(x=>`${$('mathTeamMode').value==='teams'?`Équipe ${x.team+1} · `:''}<img class="local-math-avatar" src="${profileAvatarUrl(x)}" alt=""> ${escapeHtml(x.name)} : <b>${x.score}</b> pts`).join(' · ');}
            function renderMathQuestion(){
               mathQuestionStartedAt=Date.now();
               const player=mathPlayers[mathTurn];if(!player)return;
               $('mathTurn').innerHTML=`Manche ${mathRound}/10 · ${mathAdvanceRule==='turns'?'Au tour de ':''}${mathAdvanceRule==='turns'?`<img class="local-math-avatar" src="${profileAvatarUrl(player)}" alt=""> ${escapeHtml(player.name)}`:'À vous de répondre'}`;
               $('mathLocalQuestion').textContent=mathLocalQuestion.prompt;$('mathLocalVisual').innerHTML=mathLocalQuestion.visual||'';
               if(mathLocalQuestion.touchModel&&mathLocalQuestion.touchFill){$('mathLocalOptions').innerHTML=`<button class="choice touch-submit" type="button" data-answer="0" disabled>Valider la représentation</button>`;bindTouchModel($('mathLocalVisual'),count=>{const button=$('mathLocalOptions').querySelector('button');if(button){button.dataset.answer=String(count);button.disabled=count===0;}});}
               else $('mathLocalOptions').innerHTML=mathLocalQuestion.opts.map((option,index)=>mathLocalQuestion.touchModel?`<button class="choice" type="button" data-answer="${index}">${escapeHtml(mathLocalQuestion.touchModel.displayOpts[index])}</button>`:mathLocalQuestion.type==='baseTen'?`<button class="choice count-block-choice" type="button" data-answer="${index}"><span class="count-blocks" aria-label="${Number(option)} blocs bleus">${Array.from({length:Number(option)},()=>'<i class=\"count-blue-block\"></i>').join('')}</span></button>`:`<button class="choice" type="button" data-answer="${index}">${escapeHtml(option)}</button>`).join('');
               const canAnswer=mathAdvanceRule==='turns'?player.id===mathOnlineId:!mathAnswers[mathOnlineId];
               $('mathLocalOptions').querySelectorAll('button').forEach(button=>{button.disabled=!canAnswer||mathLocalLocked||(mathLocalQuestion.touchFill&&Number(button.dataset.answer)===0);button.onclick=()=>submitMathAnswer(Number(button.dataset.answer));});if(!canAnswer||mathLocalLocked)$('mathLocalVisual').querySelectorAll('.touch-cell,.touch-bar,.touch-pie').forEach(control=>control.disabled=true);
               $('mathNextLocal').style.display='none';$('mathLocalScores').innerHTML=mathScores();
            }
            function renderMathResult(message){
               mathPlayers.splice(0,mathPlayers.length,...message.players);mathLocalLocked=true;
               $('mathLocalOptions').querySelectorAll('button').forEach(button=>{button.disabled=true;if(Number(button.dataset.answer)===message.answerIndex)button.style.border='2px solid #159b68';});$('mathLocalVisual').querySelectorAll('.touch-cell,.touch-bar,.touch-pie').forEach(control=>control.disabled=true);
               $('mathLocalFeedback').className='feedback show '+(message.correct?'good':'bad');$('mathLocalFeedback').textContent=message.feedback|| (message.correct?'Bonne réponse !':'Raté.');$('mathLocalScores').innerHTML=mathScores();
            }
            function submitMathAnswer(answerIndex){
               if(mathLocalLocked||!mathGameStarted)return;
               const elapsedMs=Math.max(0,Date.now()-mathQuestionStartedAt);recordTiming(rapidityStats,elapsedMs,0);persist();const payload={type:'mathAnswer',round:mathRound,answerIndex,elapsedMs};mathLocalLocked=true;
               $('mathLocalOptions').querySelectorAll('button').forEach(button=>button.disabled=true);$('mathLocalVisual').querySelectorAll('.touch-cell,.touch-bar,.touch-pie').forEach(control=>control.disabled=true);
               if(mathHost)applyMathAnswer(mathOnlineId,answerIndex,elapsedMs);else if(mathConnections[0]?.open)mathConnections[0].send(payload);
            }
            function applyMathAnswer(playerId,answerIndex,elapsedMs=0){
               if(!mathHost||!mathGameStarted)return;
               const playerIndex=mathPlayers.findIndex(player=>player.id===playerId);if(playerIndex<0||mathAnswers[playerId]!==undefined)return;
               if(mathAdvanceRule==='turns'&&playerIndex!==mathTurn)return;
               const correct=Number(answerIndex)===mathLocalQuestion.answerIndex;const responseMs=Math.max(0,Number(elapsedMs)||0);const timing=mathPlayerTiming[playerId]||(mathPlayerTiming[playerId]=createTimingStats());recordTiming(timing,responseMs,0);mathAnswers[playerId]={correct,at:Date.now(),answerIndex,elapsedMs:responseMs};
               const player=mathPlayers[playerIndex];
               if(mathAdvanceRule==='firstCorrect'){
                  if(correct){player.score+=GAME_RULES.POINTS_CORRECT_ANSWER;finishMathRound(playerId,answerIndex,`${player.name} a trouvé en premier ! +${GAME_RULES.POINTS_CORRECT_ANSWER} points`,true);return;}
                  const allDone=mathPlayers.every(p=>mathAnswers[p.id]!==undefined);
                  if(allDone){finishMathRound('',mathLocalQuestion.answerIndex,'Personne n’a trouvé. Question suivante.',false);return;}
                  broadcastMath({type:'mathAttempt',players:mathPlayers,playerId,correct:false,answerIndex});
                  if(playerId===mathOnlineId){$('mathLocalFeedback').className='feedback show bad';$('mathLocalFeedback').textContent='Raté ! Les autres joueurs peuvent encore répondre.';$('mathLocalScores').innerHTML=mathScores();}
                  return;
               }
               if(mathAdvanceRule==='allAnswered'){
                  broadcastMath({type:'mathAttempt',players:mathPlayers,playerId,correct,answerIndex});
                  if(mathPlayers.every(p=>mathAnswers[p.id]!==undefined)){
                     const winners=mathPlayers.filter(p=>mathAnswers[p.id].correct).sort((a,b)=>mathAnswers[a.id].at-mathAnswers[b.id].at);
                     winners.forEach((p,i)=>{p.score+=GAME_RULES.POINTS_CORRECT_ANSWER+(i===0?GAME_RULES.POINTS_FIRST_CORRECT_BONUS:0);if(i===0&&mathPlayerTiming[p.id])mathPlayerTiming[p.id].bonusPoints+=GAME_RULES.POINTS_FIRST_CORRECT_BONUS;});
                     finishMathRound(winners[0]?.id||'',mathLocalQuestion.answerIndex,winners.length?`${winners[0].name} reçoit le bonus de rapidité (+50 points).`:'Personne n’a trouvé.',!!winners.length);
                  }else if(playerId===mathOnlineId){$('mathLocalFeedback').className='feedback show near';$('mathLocalFeedback').textContent=correct?'Bonne réponse enregistrée. En attente des autres joueurs…':'Réponse enregistrée. En attente des autres joueurs…';}
                  return;
               }
               if(correct){player.score+=GAME_RULES.POINTS_CORRECT_ANSWER;finishMathRound(playerId,answerIndex,`${player.name} a trouvé ! +${GAME_RULES.POINTS_CORRECT_ANSWER} points`,true);return;}
               if(mathTurn<mathPlayers.length-1){mathTurn++;mathLocalLocked=false;broadcastMath({type:'mathTurn',players:mathPlayers,turn:mathTurn,wrongPlayer:player.name});renderMathQuestion();}
               else finishMathRound('',mathLocalQuestion.answerIndex,'Tous les joueurs ont répondu. Personne n’a trouvé.',false);
            }
            function finishMathRound(winnerId,answerIndex,feedback,correct){
               const result={type:'mathAnswerResult',players:mathPlayers,answerIndex,correct,feedback,winnerId,answer:mathLocalQuestion.touchFill?(mathLocalQuestion.touchModel?.answerLabel||mathLocalQuestion.ans):mathLocalQuestion.opts[mathLocalQuestion.answerIndex]};
               renderMathResult(result);$('mathNextLocal').style.display='block';$('mathNextLocal').textContent=mathRound===10?'Voir les résultats':'Question suivante';broadcastMath(result);
            }
            function handleMathData(connection,message){
               if(!message||typeof message!=='object')return;
               if(message.type==='mathJoin'&&mathHost&&mathGameStarted){connection.send({type:'mathRejected',reason:'La partie a déjà commencé.'});return;}
               if(message.type==='mathJoin'&&mathHost&&!mathGameStarted){
                  if(mathPlayers.length>=8){connection.send({type:'mathRejected',reason:'Le salon est complet (8 joueurs maximum).'});return;}
                  if(!mathPlayers.some(player=>player.id===connection.peer)){const team=$('mathTeamMode').value==='teams'?mathPlayers.length%2:mathPlayers.length;mathPlayers.push({id:connection.peer,name:String(message.name||'Joueur').slice(0,18),avatar:message.avatar,customAvatar:message.customAvatar||'',score:0,team});mathConnections.push(connection);}
                  connection.send({type:'mathJoined',players:mathPlayers});broadcastMath({type:'mathRoster',players:mathPlayers});renderMathRoster();setMathStatus(mathPlayers.length<3?'Il faut au moins 3 joueurs pour démarrer.':'Le salon est prêt.');return;
               }
               if(message.type==='mathRoster'&&!mathHost){mathPlayers.splice(0,mathPlayers.length,...message.players);renderMathRoster();return;}
               if(message.type==='mathJoined'&&!mathHost){mathPlayers.splice(0,mathPlayers.length,...message.players);renderMathRoster();setMathStatus('En attente du démarrage par l’hôte.');return;}
               if(message.type==='mathRejected'){setMathStatus(message.reason||'Connexion refusée.');return;}
               if(message.type==='mathAnswer'&&mathHost&&mathGameStarted){applyMathAnswer(connection.peer,message.answerIndex,message.elapsedMs);return;}
               if(message.type==='mathStart'&&!mathHost){mathPlayers.splice(0,mathPlayers.length,...message.players);mathGameStarted=true;mathRound=1;mathTurn=0;mathAdvanceRule=message.advanceRule||'firstCorrect';mathAnswers={};mathPlayerTiming={};mathLocalQuestion=message.question;$('mathRoomSetup').style.display='none';$('mathLocalPlay').style.display='block';renderMathQuestion();return;}
               if(message.type==='mathQuestion'&&!mathHost){mathRound=message.round;mathTurn=message.turn||0;mathAnswers={};mathLocalLocked=false;mathLocalQuestion=message.question;$('mathLocalFeedback').className='feedback';$('mathLocalFeedback').textContent='';renderMathQuestion();return;}
               if(message.type==='mathAttempt'&&!mathHost){mathPlayers.splice(0,mathPlayers.length,...message.players);mathAnswers[message.playerId]={correct:message.correct};$('mathLocalScores').innerHTML=mathScores();if(message.playerId===mathOnlineId){$('mathLocalFeedback').className='feedback show bad';$('mathLocalFeedback').textContent='Raté ! Les autres joueurs peuvent encore répondre.';}}
               if(message.type==='mathTurn'&&!mathHost){mathPlayers.splice(0,mathPlayers.length,...message.players);mathTurn=message.turn;mathLocalLocked=false;$('mathLocalFeedback').className='feedback show bad';$('mathLocalFeedback').textContent=`${message.wrongPlayer} s’est trompé. Au joueur suivant !`;renderMathQuestion();return;}
               if(message.type==='mathAnswerResult'&&!mathHost){renderMathResult(message);$('mathNextLocal').style.display='none';return;}
               if(message.type==='mathFinish'&&!mathHost){mathPlayers.splice(0,mathPlayers.length,...message.players);mathPlayerTiming=message.timings||{};finishMathGame();return;}
            }
            function finishMathGame(){
               mathGameStarted=false;$('mathCreateRoom').disabled=false;
               const ranked=[...mathPlayers].sort((a,b)=>b.score-a.score);
               const top=ranked.slice(0,3),rest=ranked.slice(3);
               $('mathLocalQuestion').textContent='';$('mathLocalVisual').innerHTML='';$('mathLocalOptions').innerHTML='';
               $('mathLocalFeedback').className='feedback';$('mathLocalFeedback').textContent='';
               $('mathLocalScores').innerHTML='';$('mathNextLocal').style.display='none';
               $('mathRoomSetup').style.display='none';$('mathLocalPlay').style.display='block';
               $('mathPodiumResult').style.display='block';persist();
               $('mathPodiumResult').innerHTML=`<div class="finish-confetti" aria-hidden="true">🎉 ✨ 🎊 🏆 🎊 ✨ 🎉</div><p class="finish-eyebrow">PARTIE MULTIJOUEUR TERMINÉE</p><h2>Le podium MathRush</h2><div class="podium-stage">${top.map((player,index)=>{const rank=ranked.findIndex(p=>p.score===player.score);const place=index===0?'first':index===1?'second':'third';return `<div class="podium-player podium-${place}" style="--podium-delay:${index*180}ms"><div class="podium-crown">${index===0?'👑':index===1?'🥈':'🥉'}</div><img src="${profileAvatarUrl(player)}" alt=""><strong>${escapeHtml(player.name)}</strong><b>${player.score} pts</b>${timingSummaryHtml(mathPlayerTiming[player.id]||createTimingStats(),'Rapidité · '+escapeHtml(player.name))}<span class="podium-block">${rank+1}</span></div>`;}).join('')}</div>${rest.length?`<div class="podium-rest"><h3>Classement</h3>${rest.map((player,index)=>{const st=mathPlayerTiming[player.id]||createTimingStats();return `<article class="podium-rest-player"><div><span>${index+4}. ${escapeHtml(player.name)}</span><b>${player.score} pts</b></div>${timingSummaryHtml(st,'Rapidité · '+escapeHtml(player.name))}</article>`;}).join('')}</div>`:''}<button class="btn btn-main full finish-menu-btn" id="mathBackToLobby" type="button">Retour au salon</button><button class="btn btn-soft full finish-menu-btn" id="mathBackHome" type="button">Retour à l’accueil du Multijoueur</button>`;
               $('mathPodiumResult').querySelector('#mathBackToLobby').onclick=()=>{$('mathPodiumResult').style.display='none';$('mathRoomSetup').style.display='block';$('mathLocalPlay').style.display='none';$('mathHostStart').style.display=mathHost?'block':'none';$('mathHostStart').disabled=mathPlayers.length<3;setMathStatus('Partie terminée. Tu peux créer un nouveau salon.');};$('mathPodiumResult').querySelector('#mathBackHome').onclick=()=>{show('home');$('mathPodiumResult').style.display='none';$('mathRoomSetup').style.display='block';$('mathLocalPlay').style.display='none';};
            }
            function nextMathQuestion(){if(!mathHost||!mathGameStarted)return;if(mathRound>=GAME_RULES.MULTIPLAYER_ROUNDS){broadcastMath({type:'mathFinish',players:mathPlayers,timings:mathPlayerTiming});finishMathGame();return;}mathRound++;mathTurn=0;mathAnswers={};mathLocalLocked=false;mathLocalQuestion=makeMathQuestion();$('mathLocalFeedback').className='feedback';$('mathLocalFeedback').textContent='';renderMathQuestion();broadcastMath({type:'mathQuestion',round:mathRound,turn:mathTurn,question:mathLocalQuestion});}
            $('goLocal').onclick=()=>{renderSharedMathModeCards('mathRoomModes',mathQuestionMode,id=>{mathQuestionMode=id;});show('localMath');$('mathRoomSetup').style.display='block';$('mathLocalPlay').style.display='none';$('mathPodiumResult').style.display='none';$('mathRoomRoster').style.display='none';$('mathHostStart').style.display='none';$('mathHostStart').disabled=true;$('mathCreateRoom').disabled=false;$('mathJoinCode').value='';const profile=playerProfile.getProfile();$('mathOnlineName').value=profile.name;setMathStatus('Un salon démarre à partir de 3 joueurs.');};
            $('localBack').onclick=()=>{if(mathPeer)mathPeer.destroy();mathPeer=null;mathConnections=[];mathHost=false;mathGameStarted=false;$('mathCreateRoom').disabled=false;show('home');};
            $('mathCreateRoom').onclick=()=>{if(!window.Peer){setMathStatus('Connexion réseau indisponible. Recharge la page avec Internet.');return;}if(mathPeer)mathPeer.destroy();mathPlayers.length=0;mathConnections=[];mathHost=true;mathGameStarted=false;const identity=mathIdentity();mathPlayers.push({...identity,id:'',score:0,team:0});setMathStatus('Création du salon…');$('mathCreateRoom').disabled=true;mathPeer=new Peer('mathrush-multi-'+Math.random().toString(36).slice(2,8));mathPeer.on('open',id=>{mathOnlineId=id;mathPlayers[0].id=id;setMathStatus(`Salon créé. Partage ce code : ${id.replace('mathrush-multi-','').toUpperCase()}`);renderMathRoster();});mathPeer.on('connection',connection=>{connection.on('data',message=>handleMathData(connection,message));connection.on('close',()=>{mathConnections=mathConnections.filter(item=>item!==connection);mathPlayers.splice(0,mathPlayers.length,...mathPlayers.filter(player=>player.id!==connection.peer));if(!mathGameStarted)renderMathRoster();});});mathPeer.on('error',error=>{setMathStatus('Erreur de salon : '+(error.type||'connexion'));$('mathCreateRoom').disabled=false;});};
            $('mathJoinRoom').onclick=()=>{const code=$('mathJoinCode').value.trim().toLowerCase();if(!code){setMathStatus('Saisis le code du salon.');return;}if(!window.Peer){setMathStatus('Connexion réseau indisponible. Recharge la page avec Internet.');return;}if(mathPeer)mathPeer.destroy();mathHost=false;mathGameStarted=false;const identity=mathIdentity();setMathStatus('Connexion au salon…');mathPeer=new Peer();mathPeer.on('open',id=>{mathOnlineId=id;const connection=mathPeer.connect('mathrush-multi-'+code,{reliable:true});mathConnections=[connection];connection.on('open',()=>connection.send({type:'mathJoin',...identity}));connection.on('data',message=>handleMathData(connection,message));connection.on('error',()=>setMathStatus('Impossible de rejoindre ce salon. Vérifie le code.'));});mathPeer.on('error',error=>setMathStatus('Connexion impossible : '+(error.type||'erreur réseau')));};
            $('mathHostStart').onclick=()=>{if(!mathHost||mathPlayers.length<3){setMathStatus('Il faut au moins 3 joueurs pour démarrer.');return;}mathAdvanceRule=$('mathAdvanceRuleMulti').value;mathPlayerTiming={};mathPlayers.forEach(player=>player.score=0);mathRound=1;mathTurn=0;mathAnswers={};mathLocalLocked=false;mathLocalQuestion=makeMathQuestion();mathGameStarted=true;$('mathPodiumResult').style.display='none';$('mathRoomSetup').style.display='none';$('mathLocalPlay').style.display='block';renderMathQuestion();broadcastMath({type:'mathStart',players:mathPlayers,question:mathLocalQuestion,advanceRule:mathAdvanceRule});setMathStatus('La partie est lancée.');};
            $('mathNextLocal').onclick=nextMathQuestion;
         }


         // Chaque bulle orange « Astuce » peut être fermée avec un X.
         const tipCloseObserver = new MutationObserver(() => {
            document.querySelectorAll('.strategy-tip,.gogo-tip').forEach(tip => {
               if (tip.querySelector(':scope > .tip-dismiss')) return;
               const close = document.createElement('button');
               close.type = 'button'; close.className = 'tip-dismiss'; close.textContent = 'X';
               close.setAttribute('aria-label', 'Fermer l’astuce');
               close.addEventListener('click', () => { tip.hidden = true; });
               tip.appendChild(close);
            });
         });
         tipCloseObserver.observe(document.body, {childList:true,subtree:true});
         document.querySelectorAll('.strategy-tip,.gogo-tip').forEach(tip => {
            if (tip.querySelector(':scope > .tip-dismiss')) return;
            const close=document.createElement('button');close.type='button';close.className='tip-dismiss';close.textContent='X';close.setAttribute('aria-label','Fermer l’astuce');close.addEventListener('click',()=>{tip.hidden=true;});tip.appendChild(close);
         });

      })();
   