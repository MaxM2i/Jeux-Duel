const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const context = { window: {}, console: { log() {}, warn() {} } };
vm.createContext(context);
for (const file of ['assets/js/config.js', 'assets/js/exercises.js', 'assets/js/gallery-player.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}
const C = context.window.MathRushConfig;
const E = context.window.MathRushExercises;
assert.ok(context.window.MathRushGalleryPlayer?.render, 'renderer interactif absent');
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const shuffle = values => [...values].sort(() => Math.random() - .5);
let generated = 0;
for (const category of C.MATH_CATEGORIES.filter(item => item.id !== 'mixed')) {
  for (const model of C.EXERCISE_MODELS.filter(item => item.enabled !== false && (item.categoryIds || item.modes || []).includes(category.id))) {
    const weights = C.EXERCISE_MODELS.map(item => item.weight);
    C.EXERCISE_MODELS.forEach(item => { item.weight = item.id === model.id ? Math.max(1, Number(item.weight) || 1) : 0; });
    let exercise = null;
    try {
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = E.createSoloExercise(category.id, 2, rand, shuffle, 'solo');
        if (candidate?.modelId === model.id) { exercise = candidate; break; }
      }
    } finally {
      C.EXERCISE_MODELS.forEach((item, index) => { item.weight = weights[index]; });
    }
    assert.ok(exercise, `exercice non généré : ${category.id}/${model.id}`);
    assert.ok(exercise.type, `type absent : ${model.id}`);
    assert.ok(exercise.ans !== undefined && exercise.ans !== null, `réponse absente : ${model.id}`);
    generated++;
  }
}
for (const page of ['ecrans.html', 'ecrans_par_categories.html']) {
  const html = fs.readFileSync(page, 'utf8');
  assert.ok(html.includes('assets/js/gallery-player.js'), `${page} ne charge pas le renderer`);
  assert.ok(html.includes('P.render('), `${page} n'utilise pas le renderer`);
  assert.ok(html.includes('assets/css/mathrush.css'), `${page} ne charge pas le CSS du jeu`);
}
console.log(`Galeries MathRush : ${generated} combinaisons catégorie/modèle générables vérifiées.`);
