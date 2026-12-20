/* MathRush — générateurs d'exercices. Chaque générateur retourne un objet normalisé. */
(() => {
  'use strict';
  const pick = (items, rand) => items[rand(0, items.length - 1)];
  const unique = values => [...new Set(values)];

  function makeMath(difficultyRank, rand) {
    const d = window.MathRushConfig.DIFFICULTY[Math.max(0, Math.min(6, difficultyRank))];
    const op = pick(d.operations, rand);
    let a, b, ans;
    if (op === '+') {
      a = rand(1, Math.max(2, Math.floor(d.maxAdd / 2)));
      b = rand(1, Math.max(1, d.maxAdd - a));
      ans = a + b;
    } else if (op === '−') {
      a = rand(2, d.maxAdd);
      b = rand(1, a - 1);
      ans = a - b;
    } else {
      a = pick(d.tables, rand);
      b = rand(2, d.maxFactor);
      ans = a * b;
    }
    return { a, b, op, ans };
  }

  function makeVisualExercise(type, rand, shuffle, rank = 6) {
    if (type === 'percent') {
      const profile = window.MathRushConfig.DIFFICULTY[2];
      const pct = pick(profile.percentages, rand), base = pick(profile.bases, rand), ans = base * pct / 100;
      const delta = Math.max(1, base / 20);
      return { type, pct, base, ans, opts: shuffle(unique([ans, ans + delta, Math.max(0, ans - delta), ans * 2])) };
    }
    if (type === 'model') {
      const start = rand(2, 5), step = rank===0?pick([1,2],rand):pick([1, 2, 5], rand);
      const vals = [0, 1, 2].map(i => start + i * step), ans = start + 3 * step;
      return { type, vals, ans, opts: shuffle([ans, ans + step, ans - step, ans + 2 * step].map(String)), displayVals: vals.map(String), displayAns: String(ans) };
    }
    if (type === 'factors') {
      const factors = [2, 3, 5, 7], values = [pick(factors, rand), pick(factors, rand), pick(factors, rand)];
      const missingIndex = rand(0, 2), missing = values[missingIndex], known = values.filter((_, i) => i !== missingIndex);
      return { type, a: values[0], b: values[1], c: values[2], missing, known, ans: missing, opts: shuffle(unique([missing, missing + 1, missing + 2, Math.max(2, missing - 1)])) };
    }
    if (type === 'equation') {
      const target = pick(rank===0?[10,12,15,20]:rank<=2?[12,15,18,20,24]:[12, 15, 18, 20, 24, 30, 36], rand), pairs = [];
      for (let a = 2; a <= 9; a++) if (target % a === 0) pairs.push([a, target / a]);
      const pair = pick(pairs, rand), good = `${pair[0]} × ${pair[1]}`;
      return { type, target, ans: good, opts: shuffle([good, `${target} ÷ 2`, `${Math.max(1, pair[0] - 1)} × ${pair[1]}`, `${pair[0]} + ${pair[1]}`]) };
    }
    throw new Error(`Type d'exercice visuel inconnu : ${type}`);
  }

  function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
  function lcm(a, b) { return a / gcd(a, b) * b; }

  // Point d'entrée unique des exercices solo et des modes qui réutilisent le catalogue.
  // Chaque branche renvoie un objet normalisé : type, mode, consigne/visuel, réponse et choix éventuels.
  function createSoloExercise(selectedMode, difficultyRank, rand, shuffle, gameContext = 'solo') {
    const mode = selectedMode === 'mixed'
      ? pick(window.MathRushConfig.MODES.filter(item => item.id !== 'mixed').map(item => item.id), rand)
      : selectedMode;
    const rank = Math.max(0, Math.min(6, difficultyRank));
    const profile = window.MathRushConfig.DIFFICULTY[rank];
    const catalog = window.MathRushConfig.EXERCISE_MODELS || [];
    const presentationAllowed = (presentationId, contentId) => {
      const rules = window.MathRushConfig.PRESENTATION_RULES?.[presentationId];
      return !rules || (rules.categories.includes(mode) && rules.contents.includes(contentId) && (!rules.playModes?.length || rules.playModes.includes(gameContext)));
    };
    const modelHasAllowedContent = model => !model.contentIds?.length || model.contentIds.some(contentId => {
      const content = (window.MathRushConfig.CONTENT_GENERATORS || []).find(item => item.id === contentId);
      if (!content || !content.categories.includes(mode)) return false;
      return !model.presentationIds?.length || model.presentationIds.some(presentationId =>
        !(presentationId === 'pie-chart' && mode !== 'fractions') &&
        (window.MathRushConfig.PRESENTATION_COMPATIBILITY?.[contentId] || model.presentationIds).includes(presentationId) && presentationAllowed(presentationId, contentId));
    }) || model.type !== 'touchModel';
    const eligible = catalog.filter(model => model.enabled !== false && (model.categoryIds || model.modes).includes(mode) && (model.playModes || ['solo','duel','multiplayer','gogo']).includes(gameContext) && rank >= model.difficultyMin && rank <= model.difficultyMax && model.weight > 0 && modelHasAllowedContent(model));
    const totalWeight = eligible.reduce((sum, model) => sum + model.weight, 0);
    let selectedModel = null;
    if (totalWeight > 0) {
      let roll = rand(1, totalWeight);
      for (const model of eligible) { roll -= model.weight; if (roll <= 0) { selectedModel = model; break; } }
    }
    const modelId = selectedModel?.id || null;
    // Sélection des trois axes indépendants. Le type technique legacy reste le renderer
    // compatible actuel ; les métadonnées indépendantes pilotent désormais le catalogue.
    const categoryId = mode;
    const compatibleContents = (selectedModel?.contentIds || []).filter(id => {
      const item = (window.MathRushConfig.CONTENT_GENERATORS || []).find(x => x.id === id);
      return item && item.categories.includes(categoryId) && (!selectedModel?.presentationIds?.length || selectedModel.presentationIds.some(p =>
        (window.MathRushConfig.PRESENTATION_COMPATIBILITY?.[id] || selectedModel.presentationIds).includes(p) && presentationAllowed(p, id)));
    });
    const contentId = compatibleContents.length ? pick(compatibleContents, rand) : null;
    const compatiblePresentations = (selectedModel?.presentationIds || []).filter(id => {
      const allowedByGenerator = (window.MathRushConfig.PRESENTATION_COMPATIBILITY?.[contentId] || selectedModel?.presentationIds || []).includes(id);
      const rules = window.MathRushConfig.PRESENTATION_RULES?.[id];
      const allowedByLab = presentationAllowed(id, contentId);
      return allowedByGenerator && allowedByLab;
    });
    const presentationId = compatiblePresentations.length ? pick(compatiblePresentations, rand) : null;
    const modelMin = Number.isFinite(Number(selectedModel?.numberMin)) ? Number(selectedModel.numberMin) : 1;
    const modelMax = Number.isFinite(Number(selectedModel?.numberMax)) ? Number(selectedModel.numberMax) : 10000;
    const presentationDesign = window.MathRushConfig.PRESENTATION_DESIGNS?.[presentationId] || {};
    const tag = exercise => ({ ...exercise, modelId, categoryId, contentId, presentationId, contentTemplate:selectedModel?.contentTemplate||'{contentLabel}', contentSlot:exercise.contentSlot??selectedModel?.contentSlot??'above', modelDesign:{...(selectedModel?.design||{}),...presentationDesign} });

    // Contenus puissances et fractions : les présentations restent interchangeables.
    const tabexponentRendu=['\u2070','\u00B9','\u00B2','\u00B3','\u2074','\u2075','\u2076','\u2077','\u2078','\u2079'];
    
    if (selectedModel?.type === 'exponent') {
      const base = rand(2, rank <= 1 ? 6 : rank <= 3 ? 10 : 15);
      console.log("rank "+rank);
      console.log("difficultyRank "+difficultyRank);
      let exponent;
      if(base <3){
        exponent = rand(2, rank <= 1 ? 3 : rank <= 3 ? 4 : 5);
      }else if(base <6){
        exponent = rand(1, rank <= 3 ? 3 : rank <= 6 ? 4 : 5);
      }else{
        exponent = rand(1, rank <= 5 ? 2 : rank <= 10 ? 3 : 4);
      }
      
      const exponentRendu = tabexponentRendu[exponent] || `^${exponent}`;
      const result = Math.pow(base, exponent);
      const questionKind = pick(['result','result','base','exponent'],rand);
      console.log("base "+base);
      console.log("exponent "+exponent);
      console.log("result "+result);
      console.log("questionKind "+questionKind);
      let ans,prompt,contentLabel;
      if(questionKind==='base'){ans=base;prompt=`Trouve la base de  □${exponentRendu} = ${result}`;contentLabel=prompt;}
      else if(questionKind==='exponent'){ans=exponent;prompt=`Trouve l'exposant de ${base}^□ = ${result}`;contentLabel=prompt;}
      else{ans=result;prompt=`${base}${exponentRendu} = ?`;contentLabel=`${base}${exponentRendu}`;}
      const opts = shuffle(unique([ans, ans + 1, Math.max(1, ans - 1), questionKind==='result'?base*exponent:ans+2]));
      while (opts.length < 4) opts.push(ans + opts.length + 2);
      return tag({type:'exponent', mode, base, exponent, result, questionKind, ans, prompt, opts:opts.slice(0,4), contentLabel, expression:`${base}${exponentRendu}`});
    }
    if (selectedModel?.type === 'touchEquivalent') {
      const presentation = presentationId || 'blue-blocks';
      const max = presentation === 'square-100' ? 200 : presentation === 'square-bar' ? 20 : presentation === 'pie-chart' ? Math.max(2,Math.min(8,Number(presentationDesign.pieParts)||5)) : 12;
      const minimum = presentation === 'square-bar' ? 6 : 1;
      const answer = rand(minimum,max);
      const distractorPool = Array.from({length:max-minimum+1},(_,i)=>minimum+i).filter(value=>value!==answer);
      const distractor = distractorPool[rand(0,distractorPool.length-1)];
      const label = mode === 'fractions'
        ? (presentation === 'square-bar' ? `${answer*10}/100` : `${answer}/100`)
        : mode === 'percentages'
          ? (presentation === 'square-bar' ? `${answer*10}%` : `${answer}%`)
          : `${answer}`;
      return tag({type:'touchEquivalent',mode,ans:answer,opts:shuffle([answer,distractor]),touchTarget:answer,touchDenominator:max,touchParts:presentation==='pie-chart'?max:undefined,presentationId:presentation,contentLabel:label,prompt:`Quel modèle représente ${label} ?`,answerLabel:label,contentSlot:'above'});
    }
    if (['touchModel','touchFillQuestion'].includes(selectedModel?.type)) {
      const model = presentationId || 'square-100';
      const interaction=selectedModel?.touchInteraction||'random';
      const fillMode = selectedModel?.type==='touchFillQuestion' ? true : interaction==='fill' ? true : interaction==='read' ? false : rand(0,1)===0;
      let target, denominator, label, prompt, unit, contentLabel;
      const pieParts=Math.max(2,Math.min(8,Number(presentationDesign.pieParts||selectedModel?.design?.pieParts)||rand(2,8)));
      const capacity=model==='square-100'?(fillMode?55:200):model==='square-bar'?20:model==='pie-chart'?pieParts:8;
      if (contentId === 'ratio-proportion') {
        denominator=model==='square-100'?100:model==='square-bar'?100:model==='pie-chart'?capacity:9;
        target=rand(1,capacity);unit=model==='square-bar'?10:model==='pie-chart'?1:1;
        const part=target;
        const whole=model==='square-100'?100:model==='square-bar'?100:model==='pie-chart'?denominator:9;
        contentLabel=model==='square-bar'?`${part*10}:${whole-part*10}`:`${part}:${whole-part}`;label=`Représente le rapport ${contentLabel}`;
      } else if (['number-value','basic-operation','multi-step-operation','multiplication-product','exact-division','power-operation'].includes(contentId)) {
        denominator=model==='square-100'?100:model==='square-bar'?100:model==='pie-chart'?capacity:9;unit=model==='square-bar'?10:model==='pie-chart'?1:1;
        if(contentId==='number-value'){target=model==='square-bar'?(fillMode?rand(6,20):rand(1,30)*10):rand(1,capacity);contentLabel=String(model==='square-bar'&&fillMode?target*10:target);label=`Représente le nombre ${contentLabel}`;}
        else if(contentId==='basic-operation'){
          const op=pick(['+','−','×'],rand);let a,b;
          if(op==='+'){a=rand(1,Math.max(1,capacity-1));b=rand(1,Math.max(1,capacity-a));target=a+b;}
          else if(op==='−'){a=rand(2,capacity);b=rand(1,a-1);target=a-b;}
          else{a=rand(2,Math.max(2,Math.floor(Math.sqrt(capacity))));b=rand(2,Math.max(2,Math.floor(capacity/a)));target=a*b;}
          contentLabel=`${a} ${op} ${b}`;label=`Calcule ${contentLabel}`;
        } else if(contentId==='multi-step-operation'){
          const b=rand(1,Math.min(2,capacity-1)),c=rand(1,Math.max(1,Math.floor((capacity-1)/b))),a=rand(1,Math.max(1,capacity-b*c));
          target=a+b*c;contentLabel=`${a} + ${b} × ${c}`;label=`Calcule ${contentLabel}`;
        } else if(contentId==='multiplication-product'){
          const a=rand(2,Math.max(2,Math.floor(Math.sqrt(capacity)))),b=rand(2,Math.max(2,Math.floor(capacity/a)));target=a*b;contentLabel=`${a} × ${b}`;label=`Calcule ${contentLabel}`;
        } else if(contentId==='exact-division'){
          target=rand(1,capacity);const divisor=rand(2,5);contentLabel=`${target*divisor} ÷ ${divisor}`;label=`Calcule ${contentLabel}`;
        } else {
          const base=rand(1,capacity>=9?3:2),maxExp=Math.max(2,Math.floor(Math.log(capacity)/Math.log(base))),exp=rand(1,maxExp);target=Math.pow(base,exp);const expGlyph=tabexponentRendu[exp]||`^${exp}`;contentLabel=`${base}${expGlyph}`;label=`Calcule ${base}${expGlyph}`;
        }
      } else if (contentId === 'fraction-equivalence') {
        denominator=model==='square-100'?100:model==='square-bar'?100:model==='pie-chart'?capacity:9;
        const sourceDenominator=model==='square-100'?10:model==='square-bar'?20:model==='pie-chart'?(denominator%2===0?denominator/2:denominator):3;
        const factor=denominator/sourceDenominator;
        const sourceNumerator=rand(1,Math.max(1,Math.floor((model==='square-100'?200:model==='square-bar'?20:denominator)/factor)));
        target=sourceNumerator*factor;unit=model==='square-bar'||model==='pie-chart'?10:1;
        contentLabel=`${sourceNumerator}/${sourceDenominator} = ?/${denominator}`;
        label=`Trouve la fraction équivalente à ${sourceNumerator}/${sourceDenominator}`;
      } else if (contentId === 'fraction-operation') {
        denominator=model==='square-100'?100:model==='square-bar'?100:model==='pie-chart'?capacity:9;
        const maxNumerator=model==='square-100'?(fillMode?55:200):model==='square-bar'?20:model==='square-9'?8:denominator;
        const first=rand(1,Math.max(1,Math.floor(maxNumerator/2))),second=rand(1,Math.max(1,maxNumerator-first));
        target=first+second;unit=model==='square-bar'?10:1;
        contentLabel=model==='square-bar'?`${first*10}/100 + ${second*10}/100`:`${first}/${denominator} + ${second}/${denominator}`;
        label=`Calcule ${contentLabel}`;
      } else if (model === 'square-100') {
        denominator = 100; target = rand(1,fillMode?55:200); unit = 1;
        if (contentId === 'decimal-value') { target = fillMode ? rand(1,55) : rand(50,200); label = `${(target/100).toLocaleString('fr-FR')} = ? / 100`; contentLabel = `${(target/100).toLocaleString('fr-FR')}`; }
        else if (categoryId === 'fractions') { label = `Représente ${target}/100`; contentLabel = `${target}/100`; }
        else { label = `Représente ${target}%`; contentLabel = `${target}%`; }
      } else if (model === 'square-bar') {
        // 10 barres = 100 unités. Une barre vaut 10 unités ; jusqu'à 20 barres (200).
        denominator = 100; target = rand(6,20); unit = 10;
        if (contentId === 'decimal-value') { label = `Représente ${(target/10).toLocaleString('fr-FR')}`; contentLabel = (target/10).toLocaleString('fr-FR'); }
        else if (categoryId === 'fractions') { label = `Représente ${target*10}/100`; contentLabel = `${target*10}/100`; }
        else { label = `Représente ${target*10}%`; contentLabel = `${target*10}%`; }
      } else if (model === 'pie-chart') {
        denominator = capacity; target = rand(1,denominator); unit = 10;
        if (contentId === 'decimal-value') { label = `Quelle valeur est représentée ?`; contentLabel = `${(target/10).toLocaleString('fr-FR')}`; }
        else if (categoryId === 'fractions') { label = `Représente ${target}/${denominator}`; contentLabel = `${target}/${denominator}`; }
        else { label = `Représente ${target*10}%`; contentLabel = `${target*10}%`; }
      } else {
        denominator = 9; target = rand(1,8); unit = 1;
        label = categoryId === 'fractions' ? `Représente ${target}/9` : `Quelle fraction du carré est bleue ?`;
        contentLabel = `${target}/9`;
      }
      prompt = contentId==='number-value'
        ? (fillMode ? `Touche ${target} ${model==='square-bar'?'barres':'éléments'} pour représenter le nombre ${contentLabel}.` : 'Observe le modèle et trouve le nombre représenté.')
        : ['basic-operation','multi-step-operation','multiplication-product','exact-division','power-operation'].includes(contentId)
        ? (fillMode ? `Calcule ${contentLabel}, puis touche la bonne quantité.` : `Observe le modèle et trouve le résultat.`)
        : contentId === 'fraction-operation'
        ? (fillMode ? `Calcule ${contentLabel}, puis touche la bonne quantité.` : `Observe le modèle et trouve le résultat.`)
        : fillMode ? `Touche les éléments pour représenter ${contentLabel}.` : `Observe le modèle et trouve la valeur représentée.`;
      const formatTouchValue = value => contentId==='number-value' && model==='square-bar' ? String(fillMode?value*10:value) : ['number-value','basic-operation','multi-step-operation','multiplication-product','exact-division','power-operation'].includes(contentId) ? String(value) : model === 'square-100'
        ? (contentId === 'decimal-value' ? (value/100).toLocaleString('fr-FR') : categoryId === 'fractions' ? `${value}/100` : `${value}%`)
        : model === 'square-bar'
          ? (contentId === 'decimal-value' ? (value/10).toLocaleString('fr-FR') : categoryId === 'fractions' ? `${value*10}/100` : `${value*10}%`)
          : model === 'pie-chart'
            ? (contentId === 'decimal-value' ? (value/denominator).toLocaleString('fr-FR') : categoryId === 'fractions' ? `${value}/${denominator}` : `${Math.round(value/denominator*100)}%`)
            : `${value}/9`;
      const answerText = formatTouchValue(target);
      const numericAnswer = target;
      const maxAnswer=model==='square-100'?(fillMode?55:200):model==='square-bar'?20:denominator;
      // La bonne réponse est toujours réservée avant de tirer les distracteurs.
      // L'ancien shuffle(...).slice(0,4) pouvait éliminer la réponse correcte.
      const distractorPool = unique([target-1,target+1,target-2,target+2,0,maxAnswer,Math.floor(maxAnswer/2)])
        .filter(value => Number.isFinite(value) && value >= 0 && value <= maxAnswer && value !== target);
      const distractors = shuffle(distractorPool).slice(0,3);
      while (distractors.length < 3) {
        const candidate = Math.max(0, Math.min(maxAnswer, target + distractors.length + 1));
        if (candidate !== target && !distractors.includes(candidate)) distractors.push(candidate);
        else break;
      }
      const displayOpts = shuffle([target, ...distractors]).slice(0,4);
      const opts = displayOpts;
      return tag({type:selectedModel.type,mode,ans:numericAnswer,opts,displayOpts:opts.map(formatTouchValue),touchTarget:target,touchScale:unit,touchDenominator:denominator,touchMode:fillMode?'fill':'read',touchInteraction:interaction,presentationId:model,touchParts:model==='pie-chart'?denominator:undefined,touchUnitSize:model==='square-100'?100:model==='square-bar'?10:model==='pie-chart'?denominator:9,contentLabel,answerLabel:answerText,prompt,label,expression:contentLabel,contentSlot:fillMode?(selectedModel?.contentSlot||'above'):'hidden'});
    }

    // Variantes visuelles dédiées : elles sont réellement tirées dans les modes compatibles.
    if (selectedModel?.type === 'commonSlider') {
      let expression, ans, safeMin, safeMax;
      if (rank === 0) {
        // Tout premier palier : une opération courte, positive et immédiatement calculable.
        const examples = [{ expression:'2 × 5', ans:10 }, { expression:'10 + 10', ans:20 }, { expression:'2 × 10', ans:20 }, { expression:'5 + 5', ans:10 }];
        ({ expression, ans } = pick(examples, rand)); safeMin=0; safeMax=ans===10?20:40;
      } else if (rank <= 2) {
        const a=pick([2,3,4,5,10],rand), b=rand(2,5); ans=a*b; expression=`${a} × ${b}`; safeMin=0; safeMax=Math.max(20,Math.ceil(ans/10)*10+10);
      } else {
        let a=3,b=3,c=2,found=false;
        for(let attempt=0;attempt<80;attempt++){const sign=modelMax<=0?-1:modelMin>=0?1:(rand(0,1)?-1:1);a=rand(2,6)*sign;b=rand(2,6);c=rand(2,6);ans=a*b*c;if(ans>=modelMin&&ans<=modelMax){found=true;break;}}
        if(!found){ans=Math.min(modelMax,Math.max(modelMin,2));a=ans;b=1;c=1;}
        expression=`${a} × ${b} × ${c}`;const bound=Math.min(1000,Math.max(10,Math.abs(ans)*2));safeMin=-bound;safeMax=bound;
      }
      const span=safeMax-safeMin;
      const ticks=rank===0?[0,1,2,3,4].map(i=>Math.round(safeMax*i/4)):[safeMin,Math.round(safeMin+span*.25),Math.round(safeMin+span*.5),Math.round(safeMin+span*.75),safeMax];
      return tag({ type:'commonSlider', mode, expression, label:'résultat', ans, min:safeMin, max:safeMax, cursorStartValue:safeMin, step:1, ticks:[...new Set(ticks)] });
    }
    if (selectedModel?.type === 'factorTree') {
      const factors = [2,3,4,5,6,7,8]; let p=4,q=2,r=4,left=8,total=32;
      for(let attempt=0;attempt<80;attempt++){p=pick(factors,rand);q=pick(factors,rand);r=pick(factors,rand);left=p*q;total=left*r;if(total>=modelMin&&total<=modelMax)break;}
      if(total<modelMin||total>modelMax){p=4;q=2;r=4;left=8;total=32;}
      const treeRule=window.MathRushConfig.PRESENTATION_RULES?.['factor-tree']||{};
      const allowedVariants=treeRule.treeVariants?.length?treeRule.treeVariants:['multiplication','division','combined'];
      const treeVariant=pick(allowedVariants,rand);
      const arrowDirection=treeRule.arrowDirection||'down';
      const missingTarget=treeRule.missingTarget||'left';
      const ans=missingTarget==='right'?r:missingTarget==='lowerA'?p:missingTarget==='lowerB'?q:left;
      const shownLeft=missingTarget==='left'?'?':left,shownRight=missingTarget==='right'?'?':r,shownA=missingTarget==='lowerA'?'?':p,shownB=missingTarget==='lowerB'?'?':q;
      const treeParentEquation=treeVariant==='division'?`${total} ÷ ${shownRight} = ${shownLeft}`:`${total} = ${shownLeft} × ${shownRight}`;
      const treeLowerEquation=treeVariant==='multiplication'?`${shownLeft} = ${shownA} × ${shownB}`:`${shownLeft} ÷ ${shownA} = ${shownB}`;
      return tag({ type:'factorTree', mode, total, left, right:r, lowerA:p, lowerB:q, ans, treeVariant, arrowDirection, missingTarget, treeParentEquation, treeLowerEquation, opts:shuffle(unique([ans,ans+2,Math.max(2,ans-1),ans+5])) });
    }
    if (selectedModel?.type === 'ppcmChoice') {
      let a=2,b=3,ans=6;for(let attempt=0;attempt<80;attempt++){a=rand(2,rank<3?9:15);b=rand(2,rank<3?9:15);ans=lcm(a,b);if(ans>=modelMin&&ans<=modelMax)break;}
      return tag({ type:'ppcmChoice', mode, a, b, ans, opts:shuffle(unique([ans, ans+a, ans+b, Math.max(1,ans-gcd(a,b))])) });
    }
   if (selectedModel?.type === 'roundingTable') {
    let rows=[],tableHeaders=['Élément','Valeur'],ans,prompt,targetRow;
    const tableRule=window.MathRushConfig.PRESENTATION_RULES?.table||{};
    const targetCompatibility={rounding:['result','operand'],fractions:['result','operand','fraction'],percentages:['result','operand'],exponents:['result','base','exponent'],coordinates:['result','operand'],'common-multiples':['result','operand','operator'],'multiplication-division':['result','operand','operator'],quick:['result','operand','operator'],complex:['result','operand','operator']};
    const requestedTargets=tableRule.answerTargets?.length?tableRule.answerTargets:['result'];
    const contentTargetCompatibility={'decimal-value':['result'],'fraction-of':['result','fraction'],'fraction-equivalence':['result','operand'],'fraction-operation':['result','operand'],'ratio-proportion':['result','operand'],'power-operation':['result','base','exponent'],'point-read':['result','operand'],'point-place':['result','operand'],'segment-distance':['result']};
    const allowedTargets=requestedTargets.filter(target=>(targetCompatibility[mode]||['result']).includes(target)&&(!contentTargetCompatibility[contentId]||contentTargetCompatibility[contentId].includes(target)));
    const targetKind=pick(allowedTargets.length?allowedTargets:['result'],rand);
    const makeChoices=(answer,step=1)=>shuffle(unique([answer,answer+step,Math.max(0,answer-step),answer+2*step]));
    const level=2;
    const min=level*5,max=level*10;
    const makeSuite=(hi=max)=>{
      const start=rand(1,Math.max(1,hi-2));
      const step=rand(1,Math.max(1,Math.floor((hi-start)/2)));
      return [start,start+step,start+2*step];
    };

    if(mode==='rounding'){
      const unit=rank>=4?100:10;
      const op=['+','-','×'][rand(0,2)];
      targetRow=rand(0,2);
      const suite=makeSuite();
      const fixed=rand(1,max);
      const divisor=rand(2,Math.max(2,max));
      const multiplier=rand(2,Math.max(2,Math.floor(max/suite[2])));
      rows=suite.map((v,i)=>{
        let a,b,exact;
        if(op==='+'){a=fixed;b=v;exact=a+b;}
        else if(op==='-'){b=fixed;a=b+v;exact=a-b;}
        else if(op==='×'){a=multiplier;b=v;exact=a*b;}
        else{b=divisor;a=b*v;exact=a/b;}
        const rounded=Math.round(exact/unit)*unit;
        const expression=`${a} ${op} ${b}`;
        return {a,b,op,expression,exact,rounded,cells:[
          i===targetRow&&targetKind==='operand'?`? ${op} ${b}`:expression,
          i===targetRow&&targetKind!=='operand'?'?':String(rounded)
        ]};
      });
      ans=targetKind==='operand'?rows[targetRow].a:rows[targetRow].rounded;
      tableHeaders=['Calcul','Résultat arrondi'];
      prompt=`Effectue chaque calcul, arrondis-le à la ${unit===10?'dizaine':'centaine'} près, puis complète le tableau.`;
    } else if(mode==='fractions'){
      const den=pick([1,2,3,4,5,6,8,9,10],rand);
      if(contentId==='fraction-equivalence'){
        const a=rand(1,den-2);
        ans=a*2;
        rows=[
          {cells:[`${a}/${den}`,'Fraction initiale (×1)']},
          {cells:[`${a*3}/${den*3}`,'Fraction équivalente (×3)']},
          {cells:[`?/${den*2}`,'Fraction équivalente (×2)']}
        ];
        prompt='Trouve le numérateur manquant.';
      } else if(contentId==='fraction-of'){
        const a=rand(1,den-1);
        ans=`${a}/${den}`;
        rows=[{cells:[String(den),'Nombre de parts égales']},{cells:[String(a),'Parts sélectionnées']},{cells:['Fraction représentée','?']}];
        prompt='Lis le tableau et retrouve la fraction représentée.';
      } else if(contentId==='decimal-value'){
        const a=rand(1,den-1);
        const value=Number((a/den).toFixed(2));
        ans=value.toLocaleString('fr-FR');
        rows=[{cells:[`${a}/${den}`,'Fraction']},{cells:['Valeur décimale','?']},{cells:['Arrondi au centième','2 chiffres']}];
        prompt='Convertis la fraction en nombre décimal.';
      } else {
        const a=rand(1,den-2);
        const b=rand(1,Math.max(1,Math.floor((den-a)/2)));
        ans=targetKind==='operand'?b:`${a+2*b}/${den}`;
        rows=[
          {cells:[`${a}/${den}`,'Fraction de départ']},
          {cells:[`${a+b}/${den}`,'Fraction suivante']},
          {cells:[targetKind==='operand'?`${a+b}/${den} + ?/${den}`:`${a+b}/${den} + ${b}/${den}`,'?']}
        ];
        prompt='Additionne les fractions de même dénominateur pour compléter.';
      }
      tableHeaders=['Fraction / opération','Information'];
    } else if(mode==='percentages'){
      const base=pick([20,40,60,80,100,200],rand);
      if(contentId==='ratio-proportion'){
        const pct=pick([10,20,25,40,50,60,75],rand);
        const other=100-pct;
        ans=targetKind==='operand'?pct:`${pct}:${other}`;
        rows=[
          {cells:[targetKind==='operand'?'?':`${pct}%`,'Part A']},
          {cells:[`${other}%`,'Part B']},
          {cells:[targetKind==='operand'?`? : ${other}%`:'Rapport A : B','?']}
        ];
        prompt='Retrouve le rapport entre les deux parts.';
        tableHeaders=['Donnée','Rôle'];
      } else {
        const stepPct=5*rand(1,3);
        const startPct=5*rand(1,Math.floor((100-2*stepPct)/5));
        const pcts=[startPct,startPct+stepPct,startPct+2*stepPct];
        const val=p=>base*p/100;
        ans=targetKind==='operand'?pcts[2]:val(pcts[2]);
        rows=[
          {cells:[`${pcts[0]} % de ${base}`,String(val(pcts[0]))]},
          {cells:[`${pcts[1]} % de ${base}`,String(val(pcts[1]))]},
          {cells:[targetKind==='operand'?`? % de ${base}`:`${pcts[2]} % de ${base}`,'?']}
        ];
        prompt='Appuie-toi sur les premières lignes pour compléter.';
        tableHeaders=['Calcul','Valeur'];
      }
    } else if(mode==='exponents'){
      const base=rand(1,5);
      const tabexp=[[1,2,3],[2,3,4]];
      const tabexpRendu=[['\u00B9','\u00B2','\u00B3'],['\u00B2','\u00B3','\u2074']];
      const randexp=rand(0,1);
      const exps=[tabexp[randexp],tabexpRendu[randexp]];
      ans=targetKind==='base'?base:targetKind==='exponent'?exps[0][2]:Math.pow(base,exps[0][2]);
      rows=[
        {cells:[`${base}${exps[1][0]}`,String(Math.pow(base,exps[0][0]))]},
        {cells:[`${base}${exps[1][1]}`,String(Math.pow(base,exps[0][1]))]},
        {cells:[`${targetKind==='base'?'?':base}${targetKind==='exponent'?'?':exps[1][2]}`,'?']}
      ];
      tableHeaders=['Élément','Valeur'];
      prompt="Observe et complète le tableau.";
    } else if(mode==='coordinates'){
      const stepC=rand(1,Math.max(1,Math.floor(max/4)));
      const x=rand(1,Math.max(1,max-2*stepC));
      const y=rand(1,max);
      const mode2= rand(0,2);
      if(mode2===0){
        ans=y;
        rows=[
          {cells:targetKind==='operand'?[`(${x+stepC*2} ; ${y})`,`x = ${x+stepC*2}`]:[`(${x} ; ${y+stepC*2})`, `y = ${y+stepC*2}`]},
          {cells:targetKind==='operand'?[`(${x+stepC} ; ${y})`,`x = ${x+stepC}`]:[`(${x} ; ${y+stepC})`,`y = ${y+stepC}`]},
          {cells:targetKind==='operand'?[`(${x} ; ${y})`,` x = ?`]:[`(${x} ; ${y})`,` y = ?`]}
        ];
        tableHeaders=['Repère','Réponse'];
      } else if(mode2===1){
        ans=x;
        rows=[
          {cells:[`(${x} ; ${y+stepC*2})`, `y = ${y+stepC*2}`]},
          {cells:[`(${x+stepC} ; ${y})`, `x = ${x+stepC}`]},
          {cells:[`(${x} ; ${y})`,` x = ?`]}
        ];
        tableHeaders=['Repère','Réponse'];
      }else{
        ans=targetKind==='operand'?x:`(${x} ; ${y})`;
        rows=[
          {cells:['Abscisse de B',`x = ${x+stepC} = x de A + ${stepC}`]},
          {cells:['Ordonnée de A',`y = ${y}`]},
          {cells:['Coordonnées de A',targetKind==='operand'?`(? ; ${y})`:'?']}
        ];
        tableHeaders=['Repère','Information'];
      }
      
      prompt="Retrouve les coordonnées.";
    } else {
      if(mode==='common-multiples'){
        const a=rand(2,Math.min(12,max)),b=rand(2,Math.min(12,max));
        const ajout=rand(1,Math.max(1,Math.floor((max-Math.max(a,b))/2)));
        let op,ans2,ans3;
        if(contentId==='common-multiple'){
          ans=lcm(a,b);
          ans2=lcm(a+ajout,b);
          ans3=lcm(a+ajout*2,b);
          op='PPCM';
        }else{
          ans=gcd(a,b);
          ans2=gcd(a+ajout,b);
          ans3=gcd(a+ajout*2,b);
          op='PGCD';
        }
        console.log(`a=${a}, b=${b}, ajout=${ajout}, ans=${ans}`);
        rows=[
          {cells:[targetKind==='operand'?'?':String(a+ajout*2+','+b),String(ans3)]},
          {cells:[String(a+ajout+','+b),String(ans2)]},
          {cells:[targetKind==='operator'?`${a} ? ${b}`:targetKind==='operand'?`? ${op} ${b}`:`${a},${b}`,'?']}
        ];
        tableHeaders=['Calcul / donnée',`${op=='PPCM'?'Plus petit multiple commun':'Plus grand diviseur commun'}`];
        prompt=`Trouve le ${op=='PPCM'?'plus petit multiple commun':'plus grand diviseur commun'}`;
      } else if(mode==='multiplication-division'){
        if(contentId==='exact-division'){
          const divisor=rand(2,Math.min(9,max));
          const q=makeSuite();
          ans=targetKind==='operand'?divisor*q[2]:q[2];
          rows=[
            {cells:[`${divisor*q[0]} ÷ ${divisor}`,String(q[0])]},
            {cells:[`${divisor*q[1]} ÷ ${divisor}`,String(q[1])]},
            {cells:[targetKind==='operator'?`${divisor*q[2]} ? ${divisor}`:targetKind==='operand'?`? ÷ ${divisor}`:`${divisor*q[2]} ÷ ${divisor}`,'?']}
          ];
          prompt='Complète le tableau.';
        } else {
          const bMul=rand(2,Math.min(12,max));
          const hiA=Math.max(2,Math.floor(max/bMul));
          const start=rand(2,Math.max(2,hiA-2));
          const stepA=rand(1,Math.max(1,Math.floor((hiA-start)/2)));
          const as=[start,start+stepA,start+2*stepA];
          ans=targetKind==='operand'?as[2]:as[2]*bMul;
          rows=[
            {cells:[`${as[0]} × ${bMul}`,String(as[0]*bMul)]},
            {cells:[`${as[1]} × ${bMul}`,String(as[1]*bMul)]},
            {cells:[targetKind==='operator'?`${as[2]} ? ${bMul}`:targetKind==='operand'?`? × ${bMul}`:`${as[2]} × ${bMul}`,'?']}
          ];
          prompt='Complète le tableau.';
        }
        tableHeaders=['Calcul','Résultat'];
      } else {
        const op=pick(['+','−','×'],rand);
        const as=makeSuite(),bs=makeSuite();
        const calc=(a,b)=>op==='+'?a+b:op==='−'?Math.abs(a-b):a*b;
        let c=0,suffix='';
        if(mode==='complex'){c=rand(1,9);suffix=` + ${c}`;}
        const res=as.map((a,i)=>calc(a,bs[i])+c);
        ans=res[2];
        if(targetKind==='operand')ans=as[2];
        else if(targetKind==='operator')ans=mode==='complex'?`(${op})${suffix}`:op;
        rows=[
          {cells:[`${as[0]} ${op} ${bs[0]}${suffix}`,String(res[0])]},
          {cells:[`${as[1]} ${op} ${bs[1]}${suffix}`,String(res[1])]},
          {cells:[targetKind==='operator'?`${as[2]} ? ${bs[2]}${suffix}`:targetKind==='operand'?`? ${op} ${bs[2]}${suffix}`:`${as[2]} ${op} ${bs[2]}${suffix}`,'?']}
        ];
        prompt='Complète le tableau.';
        tableHeaders=['Calcul','Résultat'];
      }
    }
      const step=typeof ans==='number'?Math.max(1,Math.round(Math.abs(ans)*.1)):1;
      // Distracteurs textuels variés : toujours distincts de la bonne réponse,
      // sans doublons, et avec trois propositions au minimum.
      const answerText=String(ans).trim();
      const stringDistractors=[];
      const addStringDistractor=value=>{
        const candidate=String(value).trim();
        if(candidate && candidate!==answerText && !stringDistractors.includes(candidate)) stringDistractors.push(candidate);
      };
      if(mode==='fractions' && answerText.includes('/')) {
        const [numText,denText]=answerText.split('/');
        const numerator=Number(numText), denominator=Number(denText);
        if(Number.isFinite(numerator)&&Number.isFinite(denominator)&&denominator>0) {
          [numerator-2,numerator-1,numerator+1,numerator+2,1,2,3,denominator-1].forEach(n=>{
            if(n>=0 && n<=denominator*2) addStringDistractor(`${n}/${denominator}`);
          });
          // Si le dénominateur est trop petit (ex. /1), varier aussi
          // les dénominateurs pour garantir trois réponses distinctes.
          [2,3,4,5,6,8,10,denominator+1,denominator+2].forEach(den=>{
            [1,2,Math.max(1,Math.floor(den/2)),den-1].forEach(num=>{
              if(num>=0 && num<=den) addStringDistractor(`${num}/${den}`);
            });
          });
          for(let tries=0;stringDistractors.length<3&&tries<30;tries++) {
            const den=rand(2,12), n=rand(0,den);
            addStringDistractor(`${n}/${den}`);
          }
        }
      } else if(mode==='coordinates') {
        const match=answerText.match(/\(?\s*(-?\d+)\s*;\s*(-?\d+)\s*\)?/);
        const x=match?Number(match[1]):null, y=match?Number(match[2]):null;
        const coordMax=Math.max(2,Number(max)||10);
        [[x===null?1:x+1,y===null?2:y],[x===null?2:x,y===null?1:y+1],[rand(1,coordMax),rand(1,coordMax)],[rand(1,coordMax),rand(1,coordMax)],[rand(1,coordMax),rand(1,coordMax)]]
          .forEach(([a,b])=>addStringDistractor(`(${a} ; ${b})`));
      } else if(mode==='percentages' && answerText.includes(':')) {
        for(let tries=0;stringDistractors.length<3&&tries<40;tries++) {
          const first=rand(1,99);
          addStringDistractor(`${first}:${100-first}`);
        }
        [10,20,25,30,40,50,60,70,75,80,90].forEach(first=>addStringDistractor(`${first}:${100-first}`));
      } else if(contentId==='decimal-value' || /,|\./.test(answerText)) {
        const numeric=Number(answerText.replace(',','.'));
        ['0,25','0,5','0,75','1,25','1,5','1,75','2,5','0,1','0,2','0,3','0,4','0,6','0,8']
          .forEach(addStringDistractor);
        if(Number.isFinite(numeric)) {
          [numeric-0.2,numeric-0.1,numeric+0.1,numeric+0.2,numeric*2].filter(n=>n>=0)
            .forEach(n=>addStringDistractor(n.toLocaleString('fr-FR',{maximumFractionDigits:2})));
        }
      } else {
        const operatorMatch=answerText.match(/^\((.)\)(.*)$/);
        if(operatorMatch) {
          ['+','−','×','÷'].forEach(op=>addStringDistractor(`(${op})${operatorMatch[2]}`));
        }
        ['+','−','×','÷','1','2','3','4','5','6','7','8','9','10']
          .forEach(addStringDistractor);
      }
      // Complète avec des valeurs sûres si une famille a peu de candidats.
      for(let tries=0;stringDistractors.length<3&&tries<60;tries++) {
        if(mode==='fractions' && answerText.includes('/')) {
          const den=Number(answerText.split('/')[1])||10;
          addStringDistractor(`${rand(0,den*2)}/${den}`);
        } else if(mode==='percentages' && answerText.includes(':')) {
          const n=rand(1,99); addStringDistractor(`${n}:${100-n}`);
        } else if(mode==='coordinates') {
          addStringDistractor(`(${rand(1,Math.max(2,max))} ; ${rand(1,Math.max(2,max))})`);
        } else {
          addStringDistractor(String(rand(0,100)));
        }
      }
      const opts=typeof ans==='number'?makeChoices(ans,step):shuffle([ans,...stringDistractors.slice(0,3)]);
      const visual=mode==='coordinates'?`<div class=\"coordinate-grid\" style=\"--coord-x:${typeof ans==='string'?Number(ans.match(/\\d+/)?.[0]||3)*10:30}%;--coord-y:35%\"><i class=\"coordinate-point\"></i></div>`:undefined;
      return tag({type:'roundingTable',mode,unit:mode==='rounding'?(rank>=4?100:10):undefined,rows,tableHeaders,ans,opts,prompt,tableContentId:contentId,targetKind,targetRow,visual});
    }
    if (selectedModel?.type === 'baseTen') {
      // Association visuelle : le nombre cible est affiché, le joueur choisit
      // entre deux cartes celle qui contient exactement autant de blocs bleus.
      const difficultyCap = [10,12,15,18,20,24,30][Math.max(0,Math.min(6,rank))];
      const min = Math.max(1,Math.ceil(modelMin));
      const max = Math.max(min,Math.min(difficultyCap,Math.floor(modelMax)));
      const ans = rand(min,max);
      const candidates = unique([ans-1,ans+1,ans-2,ans+2,ans===1?3:ans-3]).filter(n=>n>=1&&n<=max+2&&n!==ans);
      const distractor = candidates.length ? pick(candidates,rand) : (ans===1?2:ans-1);
      return tag({ type:'baseTen', mode, ans, opts:shuffle([ans,distractor]), numberMin:min, numberMax:max });
    }
    if (selectedModel?.type === 'baseTenRounding') {
      const number=rand(Math.max(101,modelMin),Math.min(999,modelMax)),ans=Math.round(number/100)*100;
      return tag({type:'baseTenRounding',mode,number,ans,opts:shuffle(unique([ans,Math.max(0,ans-100),ans+100]))});
    }
    if (selectedModel?.type === 'missingBox') {
      // Même composant « case à compléter », mais contenu adapté à la catégorie.
      // Une seule valeur numérique est masquée par exercice ; le moteur historique
      // de validation du jeu attend encore une réponse unique.
      let prompt, ans, hint;
      if (mode === 'complex') {
        const a=rand(2,rank<3?6:12), b=rand(2,rank<3?5:10), c=rand(1,rank<3?8:20);
        const total=a*b+c;
        if (rand(0,1)===0) { prompt=`${a} × □ + ${c} = ${total}`; ans=b; hint=`Trouve d'abord le nombre qui, multiplié par ${a}, donne ${total-c}.`; }
        else { prompt=`${a} × ${b} + ${c} = □`; ans=total; hint=`Respecte les priorités : commence par ${a} × ${b}, puis ajoute ${c}.`; }
      } else if (mode === 'rounding') {
        const unit=pick(profile.roundingUnits,rand), number=rand(10,99)*unit+rand(1,Math.max(1,Math.floor(unit/2)));
        ans=Math.round(number/unit)*unit; prompt=`${number} arrondi à la ${unit===10?'dizaine':unit===100?'centaine':'millier'} = □`;
        hint=`Repère le chiffre juste après le rang des ${unit===10?'dizaines':unit===100?'centaines':'milliers'}.`;
      } else if (mode === 'percentages') {
        const pct=pick([10,20,25,50],rand), base=100, value=base*pct/100;
        if(rand(0,1)===0){prompt=`${pct}% de ${base} = □`;ans=value;hint=`${pct}% signifie ${pct} sur 100.`;}
        else {prompt=`□% de ${base} = ${value}`;ans=pct;hint=`Sur une base de 100, le pourcentage correspond directement à la part.`;}
      } else if (mode === 'common-multiples') {
        const a=rand(2,rank<3?9:15), b=rand(2,rank<3?9:15), askPpcm=rand(0,1)===0;
        ans=askPpcm?lcm(a,b):gcd(a,b);
        prompt=`${askPpcm?'PPCM':'PGCD'} de ${a} et ${b} = □`;
        hint=askPpcm?'Cherche le plus petit multiple présent dans les deux listes.':'Cherche le plus grand nombre qui divise les deux nombres sans reste.';
      } else if (mode === 'multiplication-division') {
        const a=pick(profile.tables,rand), b=rand(2,Math.max(3,profile.maxFactor)), product=a*b;
        if(rand(0,1)===0){prompt=`${a} × □ = ${product}`;ans=b;}
        else {prompt=`${product} ÷ ${a} = □`;ans=b;}
        hint=`Utilise l'opération inverse pour retrouver le nombre manquant.`;
      } else {
        const op=pick(['+','−','×'],rand);
        let a,b,result;
        if(op==='+'){a=rand(2,Math.min(30,profile.maxAdd));b=rand(2,Math.min(20,profile.maxAdd));result=a+b;}
        else if(op==='−'){a=rand(4,Math.min(50,profile.maxAdd));b=rand(1,a-1);result=a-b;}
        else {a=pick(profile.tables,rand);b=rand(2,Math.max(3,profile.maxFactor));result=a*b;}
        const target=rand(0,1);
        if(target===0){prompt=`${a} ${op} ${b} = □`;ans=result;}
        else if(op==='+'){prompt=`${a} + □ = ${result}`;ans=b;}
        else if(op==='−'){prompt=`${a} − □ = ${result}`;ans=b;}
        else {prompt=`□ × ${b} = ${result}`;ans=a;}
        hint=`Repère l'opération et utilise le calcul inverse si un nombre manque.`;
      }
      const opts=shuffle(unique([ans,ans+1,Math.max(0,ans-1),ans+2]).filter(Number.isFinite));
      while(opts.length<4)opts.push(ans+opts.length+2);
      return tag({type:'missingBox',mode,ans,prompt,opts,hint,missingKind:'number-or-result'});
    }
    if (selectedModel?.type === 'model' || selectedModel?.type === 'factors' || selectedModel?.type === 'equation') {
      return tag({ ...makeVisualExercise(selectedModel.type,rand,shuffle,rank), mode });
    }
    if (selectedModel?.type === 'pattern') {
      const start=rand(2,rank===0?10:Math.max(4,Math.min(40,profile.maxAdd))),step=pick(rank===0?[1,2]:[2,3,4,5,10],rand),seq=[start,start+step,start+step*2];
      const ans=start+step*3;return tag({type:'pattern',mode,seq,ans,opts:shuffle(unique([ans,ans+step,ans+step*2,Math.max(0,ans-step)]))});
    }
    if (selectedModel?.type === 'round') {
      const unit=pick(profile.roundingUnits,rand),levelCap=rank===0?10:rank===1?20:rank===2?50:99,low=Math.max(2,Math.ceil(modelMin/unit)),high=Math.max(low,Math.min(levelCap,Math.floor(modelMax/unit))),base=rand(low,high)*unit;
      let offset=rand(-Math.floor(unit/2)+1,Math.floor(unit/2)-1);if(offset===0)offset=1;
      const number=Math.max(1,base+offset),ans=Math.round(number/unit)*unit;
      return tag({type:'round',mode,number,unit,ans,opts:shuffle(unique([ans,Math.max(0,ans-unit),ans+unit,ans+unit*2])),tip:`Arrondis à la ${unit===10?'dizaine':unit===100?'centaine':'millier'} la plus proche.`});
    }
    if (selectedModel?.type === 'coordinates') {
      const coordinateMax=Math.max(1,Math.min(profile.coordinateMax,modelMax)),coordinateMin=Math.max(1,Math.min(coordinateMax,modelMin));
      const x=rand(coordinateMin,coordinateMax),y=rand(coordinateMin,coordinateMax),label=['A','B','C','D'][rand(0,3)],answer=`(${x} ; ${y})`;
      const ticks=Array.from(new Set([0,Math.ceil(coordinateMax/2),coordinateMax]));
      const tickMarkup=ticks.map(value=>`<span class="coord-tick coord-x-tick" style="left:${value/coordinateMax*100}%">${value}</span>${value?`<span class="coord-tick coord-y-tick" style="bottom:${value/coordinateMax*100}%">${value}</span>`:''}`).join('')+'<span class="coord-axis-x">x</span><span class="coord-axis-y">y</span>';
      const visual=`<div class="coordinate-wrap"><div class="coordinate-plane" style="--coord-max:${coordinateMax};--coord-x:${x/coordinateMax*100}%;--coord-y:${y/coordinateMax*100}%" role="img" aria-label="Repère gradué de 0 à ${coordinateMax}, chaque carreau vaut 1 unité. Point ${label} placé en ${x}, ${y}"><span class="coordinate-point">${label}</span>${tickMarkup}</div></div>`;
      return tag({type:'coordinates',mode,x,y,coordinateMax,prompt:`Quelles sont les coordonnées du point ${label} ?`,visual,ans:answer,opts:shuffle(unique([answer,`(${Math.max(0,x-1)} ; ${y})`,`(${x+1} ; ${y})`,`(${x} ; ${y+1})`]))});
    }
    if (selectedModel?.type === 'percent') {
      const bases=profile.bases.filter(value=>value>=modelMin&&value<=modelMax),base=pick(bases.length?bases:[Math.min(modelMax,Math.max(modelMin,profile.bases[0]))],rand),pct=pick(profile.percentages,rand),ans=base*pct/100,delta=Math.max(1,base/20);
      return tag({type:'percent',mode,pct,base,ans,opts:shuffle(unique([ans,ans+delta,Math.max(0,ans-delta),ans*2]))});
    }

    if (mode === 'quick') {
      const question = makeMath(difficultyRank, rand), answer = question.ans;
      return tag({ ...question, type: 'choice', mode, prompt: `${question.a} ${question.op} ${question.b} = ?`, ans: answer,
        opts: shuffle(unique([answer, answer + 2, Math.max(0, answer - 2), answer + 5])) });
    }
    if (mode === 'complex') {
      const a = rand(...profile.complexA), b = rand(...profile.complexB), c = rand(...profile.complexC), answer = a * b + c;
      return tag({ type: 'choice', mode, prompt: `${a} × ${b} + ${c} = ?`, ans: answer,
        opts: shuffle(unique([answer, answer + a, Math.max(0, answer - a), answer + a * 2])) });
    }
    if (mode === 'rounding') {
      const unit = pick(profile.roundingUnits, rand), base = rand(2, 99) * unit;
      let offset = rand(-Math.floor(unit / 2) + 1, Math.floor(unit / 2) - 1);
      if (offset === 0) offset = 1;
      const number = Math.max(1, base + offset), answer = Math.round(number / unit) * unit;
      return tag({ type: 'round', mode, number, unit, ans: answer,
        opts: shuffle(unique([answer, Math.max(0, answer - unit), answer + unit, answer + unit * 2])),
        tip: `Arrondis à la ${unit === 10 ? 'dizaine' : unit === 100 ? 'centaine' : 'millier'} la plus proche.` });
    }
    // COORDONNÉES : x/y sont des unités du repère ; le visuel et la réponse partagent les mêmes valeurs.
    if (mode === 'coordinates') {
      const coordinateMax = profile.coordinateMax;
      const x = rand(1, coordinateMax), y = rand(1, coordinateMax), label = ['A', 'B', 'C', 'D'][rand(0, 3)], answer = `(${x} ; ${y})`;
      const ticks = Array.from(new Set([0, Math.ceil(coordinateMax / 2), coordinateMax]));
      const tickMarkup = ticks.map(value => `<span class="coord-tick coord-x-tick" style="left:${value / coordinateMax * 100}%">${value}</span>${value ? `<span class="coord-tick coord-y-tick" style="bottom:${value / coordinateMax * 100}%">${value}</span>` : ''}`).join('') + '<span class="coord-axis-x">x</span><span class="coord-axis-y">y</span>';
      const visual = `<div class="coordinate-wrap"><div class="coordinate-plane" style="--coord-max:${coordinateMax};--coord-x:${x / coordinateMax * 100}%;--coord-y:${y / coordinateMax * 100}%" role="img" aria-label="Repère gradué de 0 à ${coordinateMax}, chaque carreau vaut 1 unité. Point ${label} placé en ${x}, ${y}"><span class="coordinate-point">${label}</span>${tickMarkup}</div></div>`;
      return tag({ type: 'coordinates', mode, x, y, coordinateMax, prompt: `Quelles sont les coordonnées du point ${label} ?`, visual, ans: answer,
        opts: shuffle(unique([answer, `(${Math.max(0, x - 1)} ; ${y})`, `(${x + 1} ; ${y})`, `(${x} ; ${y + 1})`])) });
    }
    // Le modèle PGCD dédié force bien une question de diviseurs communs.
    if (selectedModel?.type === 'pgcdChoice') {
      const a=rand(4,rank<3?12:24),b=rand(4,rank<3?12:24),ans=gcd(a,b);
      return tag({type:'choice',mode,askPpcm:false,a,b,ans,prompt:`Sélectionne le plus grand diviseur commun  de ${a} et ${b}.`,subLabel:'PGCD',opts:shuffle(unique([ans,ans+1,Math.max(1,ans-1),ans+2]))});
    }
    // PPCM/PGCD : une partie des tirages utilise un curseur (commonSlider), le reste des choix.
    if (mode === 'common-multiples') {
      const limit = difficultyRank <= 1 ? 6 : difficultyRank <= 3 ? 10 : difficultyRank <= 5 ? 12 : 15;
      const a = rand(2, limit), b = rand(2, limit), askPpcm = Math.random() < 0.62;
      const answer = askPpcm ? lcm(a, b) : gcd(a, b);
      const label = askPpcm ? 'plus petit multiple commun ' : 'plus grand diviseur commun ';
      const wrong = unique([answer + Math.max(1, Math.min(a, b)), Math.max(1, answer - Math.max(1, gcd(a, b))), answer * 2]).filter(n => n !== answer);
      const opts = shuffle([answer, ...wrong].slice(0, 3));
      if (Math.random() < 0.45) {
        const max = Math.max(answer + Math.max(a, b) * 2, 12);
        const step = max <= 30 ? 1 : 2;
        const ticks = [0, Math.round(max / 4 / step) * step, Math.round(max / 2 / step) * step, Math.round(max * 3 / 4 / step) * step, max];
        return tag({ type: 'commonSlider', mode, a, b, askPpcm, label, ans: answer, min: 0, max, step, ticks: [...new Set(ticks)] });
      }
      while (opts.length < 3) opts.push(answer + opts.length + 3);
      return tag({ type: 'choice', mode, prompt: `Sélectionne le ${label} de ${a} et ${b}.`, subLabel: askPpcm ? 'PPCM' : 'PGCD', ans: answer, opts });
    }
    if (mode === 'multiplication-division') {
      const d = window.MathRushConfig.DIFFICULTY[Math.max(0, Math.min(6, difficultyRank))];
      const useDivision = Math.random() < 0.5;
      let a, b, op, answer;
      if (useDivision) { b = pick(d.tables, rand); answer = rand(2, Math.max(3, d.maxFactor)); a = b * answer; op = '÷'; }
      else { a = pick(d.tables, rand); b = rand(2, Math.max(3, d.maxFactor)); answer = a * b; op = '×'; }
      const delta = Math.max(1, Math.min(10, Math.ceil(answer * 0.2)));
      const opts = shuffle(unique([answer, answer + delta, Math.max(0, answer - delta), answer + delta * 2]));
      return tag({ type: 'choice', mode, prompt: `${a} ${op} ${b} = ?`, subLabel: useDivision ? 'Division' : 'Multiplication', a, b, op, ans: answer, opts });
    }
    // POURCENTAGES : ans reste numérique pour que validation et affichage comparent la même valeur.
    if (mode === 'percentages') {
      const pct = pick(profile.percentages, rand), base = pick(profile.bases, rand), ans = base * pct / 100, delta = Math.max(1, base / 20);
      return tag({ type: 'percent', mode, pct, base, ans, opts: shuffle(unique([ans, ans + delta, Math.max(0, ans - delta), ans * 2])) });
    }
    throw new Error(`Mode solo inconnu : ${mode}`);
  }

  window.MathRushExercises = Object.freeze({ makeMath, makeVisualExercise, createSoloExercise, gcd, lcm });
})();
