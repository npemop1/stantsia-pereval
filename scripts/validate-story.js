#!/usr/bin/env node
// Перевірка цілісності сюжету без читання JSON вручну.
// Використання: node scripts/validate-story.js [--strict]   (--strict: відсутні зображення = помилки)
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'src/data');
const ASSETS = path.join(ROOT, 'public/assets');
const STRICT = process.argv.includes('--strict');

const errors = [];
const warnings = [];
const missingImages = new Map(); // path -> [sceneIds] (зображення й аудіо)
const SFX_FILES = ['audio/sfx_click.mp3', 'audio/sfx_choice.mp3'];
const scenes = new Map(); // id -> {scene, file}
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { err(`${path.relative(ROOT, file)}: не читається JSON — ${e.message}`); return null; }
}

const manifest = readJson(path.join(DATA, 'manifest.json'));
if (!manifest) finish();

const STATS = new Set(Object.keys(manifest.stats || {}));
const PROFS = new Set(Object.keys(manifest.professions || {}));
const REQ_EXTRA = new Set(['profession', 'flags', 'notFlags', 'top', 'maxSuspicion', 'maxHealth']);
const CHOICE_KEYS = new Set(['text', 'nextSceneId', 'effects', 'requires', 'setProfession', 'setTitle', 'setFlags', 'premium', 'chance', 'currency', 'hideLocked', 'key', 'correct', 'result', 'failResult', 'failEffects', 'failFlags']);
const GAMES = new Set(['breath', 'note', 'operation', 'lungs', 'bandage', 'shooting', 'cross', 'handwriting', 'scales', 'lift', 'firebox']);
const SCENE_KEYS = new Set(['id', 'bg', 'character', 'ambient', 'speaker', 'text', 'choices', 'redirect', 'pages', 'date', 'title', 'hud', 'exam', 'sfx', 'music', 'fx', 'hit', 'textBg', 'textCharacter', 'textSfx', 'sfxAt', 'textSfxAt', 'textMusic', 'textFx', 'textAmbient', 'textDate', 'textAgain']);

for (const act of manifest.acts || []) {
  const file = path.join(DATA, act.file);
  if (!fs.existsSync(file)) { err(`manifest: файл акту ${act.file} не існує`); continue; }
  const data = readJson(file);
  if (!data) continue;
  if (!Array.isArray(data.scenes)) { err(`${act.file}: немає масиву "scenes"`); continue; }
  for (const s of data.scenes) {
    const where = `${act.file}:${s.id || '?'}`;
    if (!s.id) { err(`${act.file}: сцена без id`); continue; }
    if (scenes.has(s.id)) err(`${where}: дублікат id (також у ${scenes.get(s.id).file})`);
    if (!s.id.startsWith(act.prefix)) err(`${where}: id має починатися з "${act.prefix}"`);
    scenes.set(s.id, { scene: s, file: act.file });
    for (const k of Object.keys(s)) if (!SCENE_KEYS.has(k)) warn(`${where}: невідоме поле сцени "${k}"`);
    if (!s.text) err(`${where}: порожній text`);
    // Файли: сама сцена, її сторінки й рядки-наслідки виборів.
    const holders = [s, ...(s.pages || []), ...(s.choices || []).flatMap((c) => [...(c.result || []), ...(c.failResult || [])])];
    // sfxAt — слова, після яких грає звук: мають бути в тому тексті, що на екрані
    const first = s.pages?.length ? s.pages[0].text || s.pages[0] : s.text;
    for (const h of holders) if (h.sfxAt && !(h === s ? first : h.text).includes(h.sfxAt)) err(`${where}: sfxAt «${h.sfxAt}» — таких слів у тексті нема`);
    if (s.textSfxAt && !s.text.includes(s.textSfxAt)) err(`${where}: textSfxAt «${s.textSfxAt}» — таких слів у тексті нема`);
    for (const h of holders) {
      if (typeof h !== 'object') continue;
      for (const key of ['bg', 'character', 'ambient', 'textBg', 'textCharacter']) {
        if (!h[key]) continue;
        if (!fs.existsSync(path.join(ASSETS, h[key]))) {
          const list = missingImages.get(h[key]) || [];
          list.push(s.id);
          missingImages.set(h[key], list);
        }
      }
    }
  }
}

if (!scenes.has(manifest.start)) err(`manifest: стартова сцена "${manifest.start}" не існує`);

function checkStats(obj, where, label) {
  for (const k of Object.keys(obj || {})) {
    if (STATS.has(k)) {
      if (typeof obj[k] !== 'number') err(`${where}: ${label}.${k} має бути числом`);
    } else if (!(label === 'requires' && REQ_EXTRA.has(k))) {
      err(`${where}: невідомий стат "${k}" у ${label} (дозволені: ${[...STATS].join(', ')}${label === 'requires' ? ', profession, flags, notFlags, top, maxSuspicion, maxHealth' : ''})`);
    }
    if (k === 'top' && !['resilience', 'influence', 'humanity', 'wits'].includes(obj[k])) err(`${where}: requires.top — одна з чотирьох рис`);
  }
}

for (const [id, { scene, file }] of scenes) {
  const choices = scene.choices || [];
  if (!choices.length) err(`${file}:${id}: немає choices`);
  let free = 0;
  choices.forEach((c, i) => {
    const where = `${file}:${id} choice#${i + 1}`;
    for (const k of Object.keys(c)) if (!CHOICE_KEYS.has(k)) warn(`${where}: невідоме поле "${k}"`);
    if (!c.text) err(`${where}: порожній text`);
    if (!c.nextSceneId) err(`${where}: немає nextSceneId`);
    else if (c.nextSceneId !== 'END' && c.nextSceneId !== 'RETURN' && !c.nextSceneId.startsWith('pd:') && !scenes.has(c.nextSceneId)) err(`${where}: nextSceneId "${c.nextSceneId}" не існує`);
    checkStats(c.effects, where, 'effects');
    checkStats(c.failEffects, where, 'failEffects');
    checkStats(c.requires, where, 'requires');
    const rp = c.requires && c.requires.profession;
    if (rp !== undefined) for (const p of [].concat(rp)) if (!PROFS.has(p)) err(`${where}: невідомий фах "${p}"`);
    if (c.setProfession !== undefined && !PROFS.has(c.setProfession)) err(`${where}: невідомий фах "${c.setProfession}"`);
    for (const key of ['flags', 'notFlags']) if (c.requires && c.requires[key] && !Array.isArray(c.requires[key])) err(`${where}: requires.${key} має бути масивом`);
    if (c.setFlags && !Array.isArray(c.setFlags)) err(`${where}: setFlags має бути масивом`);
    if ((c.failFlags || c.failEffects) && !c.chance) warn(`${where}: failFlags/failEffects без chance нічого не роблять`);
    if (c.chance) {
      const ch = c.chance;
      if (typeof ch.base !== 'number' || ch.base < 0 || ch.base > 1) err(`${where}: chance.base має бути числом 0..1`);
      if (!ch.fail || (ch.fail !== 'END' && !scenes.has(ch.fail))) err(`${where}: chance.fail "${ch.fail}" не існує`);
      for (const k of Object.keys(ch.bonus || {})) if (!STATS.has(k)) err(`${where}: chance.bonus — невідомий стат "${k}"`);
    }
    if (c.premium) {
      if (!c.premium.product) err(`${where}: premium без product`);
      if (!Number.isInteger(c.premium.stars) || c.premium.stars < 1) err(`${where}: premium.stars має бути цілим ≥ 1`);
      if (!manifest.sets.all.items.includes(c.premium.product)) err(`${where}: гілки "${c.premium.product}" нема в manifest.sets.all`);
    }
    if (c.currency && (typeof c.currency.name !== 'string' || typeof c.currency.rate !== 'number')) err(`${where}: currency має бути {name, rate}`);
    if (!c.requires && !c.premium) free++;
  });
  (scene.pages || []).forEach((pg, i) => {
    if (typeof pg !== 'string' && typeof pg.text !== 'string') err(`${file}:${id} pages#${i + 1}: має бути рядком або {text, requires?, sfx?}`);
    if (pg.game && !GAMES.has(pg.game)) err(`${file}:${id} pages#${i + 1}: невідома міні-гра "${pg.game}"`);
    if (pg.requires) checkStats(pg.requires, `${file}:${id} pages#${i + 1}`, 'requires');
  });
  (scene.redirect || []).forEach((r, i) => {
    const where = `${file}:${id} redirect#${i + 1}`;
    if (!r.to || (r.to !== 'END' && !scenes.has(r.to))) err(`${where}: to "${r.to}" не існує`);
    checkStats(r.requires, where, 'requires');
  });
  if (choices.length && !free) warn(`${file}:${id}: усі вибори мають умови/оплату — гравець може застрягти`);
}

for (const id of Object.keys(manifest.endings || {})) if (id !== 'HEALTH' && !id.startsWith('pd:') && !scenes.has(id)) err(`manifest.endings: сцени "${id}" не існує`);
for (const [id, { scene, file }] of scenes) if (/Кінець\./.test(scene.text) && !(manifest.endings || {})[id]) warn(`${file}:${id}: схожа на фінал, але немає в manifest.endings`);

// Меню «Загадки»: сцени існують, прапорці хтось ставить, ключі кроків не збігаються (за ними зберігається знайдене)
const setFlags = new Set();
for (const { scene } of scenes.values()) for (const h of [...(scene.choices || []), ...(scene.pages || [])]) for (const f of [...(h.setFlags || []), ...(h.failFlags || []), ...(h.good ? [h.good] : []), ...(h.caught ? [h.caught] : [])]) setFlags.add(f);
// Трейлери платних гілок: у кожної гілки свій, чотири кадри, картинки й звуки на місці.
const trailers = readJson(path.join(DATA, 'trailers.json')) || {};
for (const p of manifest.sets.all.items) if (!trailers[p]) err(`trailers.json: нема трейлера гілки "${p}"`);
for (const [p, t] of Object.entries(trailers)) {
  const where = `trailers.json:${p}`;
  if (!manifest.sets.all.items.includes(p)) err(`${where}: такої гілки нема в manifest.sets.all`);
  if (!t.title || !t.when || !t.about || !t.scenes || !t.min) err(`${where}: потрібні title, when, about, scenes, min`);
  if (t.frames?.length !== 4) err(`${where}: має бути 4 кадри`);
  for (const f of t.frames || []) {
    if (!f.text) err(`${where}: кадр без підпису`);
    for (const file of [`backgrounds/${f.bg}.webp`, f.sfx && `audio/sfx_${f.sfx}.mp3`, `audio/music_${t.music}.mp3`]) if (file && !fs.existsSync(path.join(ASSETS, file))) err(`${where}: нема файлу ${file}`);
  }
}

const riddles = readJson(path.join(DATA, 'riddles.json')) || [];
for (const r of riddles) {
  const keys = new Set();
  if (!r.id || !r.q || !r.lost) err(`riddles.json:${r.id || '?'}: потрібні id, q, lost`);
  if (!r.steps?.some((s) => s.answer)) err(`riddles.json:${r.id}: нема кроку з answer`);
  (r.steps || []).forEach((s, i) => {
    const where = `riddles.json:${r.id} steps#${i + 1}`;
    const at = [s.at || []].flat();
    if (!s.text) err(`${where}: порожній text`);
    if (!at.length && !s.requires?.flags) err(`${where}: потрібне at або requires.flags`);
    for (const id of at) if (!scenes.has(id)) err(`${where}: сцени "${id}" не існує`);
    for (const f of [...(s.requires?.flags || []), ...(s.requires?.notFlags || [])]) if (!setFlags.has(f)) err(`${where}: прапорця "${f}" ніхто не ставить`);
    const key = [...at.slice(0, 1), ...(s.requires?.flags || [])].join('+'); // той самий, що stepKey в engine.js
    if (keys.has(key)) err(`${where}: ключ "${key}" уже є в цій загадці`);
    keys.add(key);
  });
}

// Досяжність від стартової сцени
const seen = new Set();
const stack = [manifest.start];
while (stack.length) {
  const id = stack.pop();
  if (seen.has(id) || !scenes.has(id)) continue;
  seen.add(id);
  for (const c of scenes.get(id).scene.choices || []) {
    if (c.nextSceneId) stack.push(c.nextSceneId);
    if (c.chance?.fail) stack.push(c.chance.fail);
  }
  for (const r of scenes.get(id).scene.redirect || []) stack.push(r.to);
}
for (const id of scenes.keys()) if (!seen.has(id)) warn(`${scenes.get(id).file}:${id}: недосяжна сцена`);

for (const f of SFX_FILES) if (!fs.existsSync(path.join(ASSETS, f))) missingImages.set(f, ['звук інтерфейсу']);

if (missingImages.size) {
  const lines = [...missingImages].map(([p, ids]) => `public/assets/${p}  (${ids.join(', ')})`);
  (STRICT ? err : warn)(`Немає файлів графіки/звуку (${missingImages.size}):\n    ${lines.join('\n    ')}`);
}

finish();

function finish() {
  for (const w of warnings) console.log(`⚠️  ${w}`);
  for (const e of errors) console.log(`❌ ${e}`);
  console.log(`\nСцен: ${scenes.size} · помилок: ${errors.length} · попереджень: ${warnings.length} · бракує файлів: ${missingImages.size}`);
  process.exit(errors.length ? 1 : 0);
}
