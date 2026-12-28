import { CONFIG } from './config.js';
import { loadManifest, getScene, actIndex, actTitle, actEpigraph, newState, meetsRequires, isHidden, chanceOf, applyChoice, enterAct, isTrait, traitProgress, traitsByStrength, canChoose, recapOf, redirectOf, applyTitle, fixState, choiceHints, professionLabel, statsMeta, isDeadEnding, paidSets, endingsMeta, choiceRelations, choiceWeight, relationsOf, endingHints, riddlesMeta, stepScenes, stepKey, stepMet, isCrowdBg, portraitSide } from './engine.js';
import { initTelegram, haptic, hapticNote, hapticLevel, setHapticLevel, buyWithStars, testPayments, shareText, tg, isOwned, markOwned, restorePurchases } from './tg.js';
import { icon } from './icons.js';
import { breathGame, noteGame } from './minigame.js';
import { workGame } from './minigame-work.js';
import { initAudio, playAmbient, playMusic, volumes, setVolume, sfx, cutSfx, preloadSfx, isMuted, toggleMuted, setWarSounds } from './audio.js';
import { trailerFor, playTrailer } from './trailer.js';
import { rhythm, stopRhythm } from './rhythm.js';
import { setCues, textShown, textRead, clearCues } from './cues.js';

const $ = (id) => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
let state;
let currentAct = null;
let currentBg;
let bgLayer = 0;
let busy = false;
let newHere = false;
let snd = {}; // що зараз грає: { amb, mus }
let quiet = true; // запуск, заставка чи слот: звук сцени треба ввімкнути заново, навіть посеред наслідку вибору
let entered = null; // id сцени, яку вже показали (для звуку й удару при вході) // «Нова гра+» у поточній сцені
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Відкриті фінали живуть окремо від збереження: нова гра їх не стирає.
const ENDINGS_KEY = 'pereval_endings_v1';
const openedEndings = () => { try { return JSON.parse(localStorage.getItem(ENDINGS_KEY)) || []; } catch { return []; } };
function markEnding(id) {
  const list = openedEndings();
  if (!list.includes(id)) { list.push(id); localStorage.setItem(ENDINGS_KEY, JSON.stringify(list)); }
  if (state.iron) {
    const iron = ironEndings();
    if (!iron.includes(id)) { iron.push(id); localStorage.setItem(IRON_ENDINGS_KEY, JSON.stringify(iron)); }
  }
  if (isReal()) {
    const real = realEndings();
    if (!real.includes(id)) { real.push(id); localStorage.setItem(REAL_ENDINGS_KEY, JSON.stringify(real)); }
  }
}
// Режими: «Історія» (підказки, вільний крок назад) і «Реалістичний» (іспити-квізи, без підказок, крок назад за зірки).
const REAL_ENDINGS_KEY = 'pereval_endings_real_v1';
const realEndings = () => { try { return JSON.parse(localStorage.getItem(REAL_ENDINGS_KEY)) || []; } catch { return []; } };
// «Залізний» — прапорець поверх будь-якого режиму: одне збереження, без кроку назад і слотів.
const IRON_ENDINGS_KEY = 'pereval_endings_iron_v1';
const ironEndings = () => { try { return JSON.parse(localStorage.getItem(IRON_ENDINGS_KEY)) || []; } catch { return []; } };
let ironPick = false; // перемикач на екрані вибору режиму
let loadKey = ''; // слот, який чекає підтвердження
// «Нова гра+»: які вибори гравець уже пробував (у всіх проходженнях). Після першого фіналу нові позначаються.
const SEEN_KEY = 'pereval_seen_v1';
const seen = new Set((() => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } })());
const seenId = (sceneId, c) => sceneId + '|' + c.text;
function markSeen(sceneId, c) {
  const k = seenId(sceneId, c);
  if (seen.has(k)) return;
  seen.add(k);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch { /* сховище повне — не біда */ }
}
const ngPlus = () => ui.ngp !== false && openedEndings().length > 0;
// Загадки. У меню — лише те, що гравець прочитав у теперішній грі (state.riddles: {id загадки: [ключі кроків]}).
// Окремо від збереження пам'ятаємо знайдене в усіх проходженнях: таку відповідь меню показує тільки на дотик.
const RIDDLES_KEY = 'pereval_riddles_v2';
localStorage.removeItem('pereval_riddles_v1'); // перша версія тягла відповіді зі старих проходжень
const known = (() => { try { return JSON.parse(localStorage.getItem(RIDDLES_KEY)) || {}; } catch { return {}; } })();
const mine = () => (state.riddles ??= riddlesFromPast());
const stepsIn = (r, book) => r.steps.filter((s) => book[r.id]?.includes(stepKey(s)));
const isSolved = (r) => [...stepsIn(r, mine()), ...stepsIn(r, known)].some((s) => s.answer);
const solvedCount = () => riddlesMeta().filter(isSolved).length;
const addSteps = (book, r, steps) => { book[r.id] = [...new Set([...(book[r.id] || []), ...steps.map(stepKey)])]; };

// Сцену прочитано: одна підказка вгорі, навіть коли в тунелі розгадується три загадки одразу.
function riddleNews(id) {
  const news = [];
  for (const r of riddlesMeta()) {
    const met = r.steps.filter((s) => stepMet(s, id, state));
    const fresh = met.filter((s) => !stepsIn(r, mine()).includes(s) && !stepsIn(r, known).includes(s));
    if (fresh.some((s) => !s.quiet)) {
      const answer = fresh.some((s) => s.answer);
      const label = answer ? (isSolved(r) ? 'Ще одна відповідь' : 'Загадку розгадано') : mine()[r.id] ? 'Нова зачіпка' : 'Нова загадка';
      news.push({ answer, riddle: label, text: r.q });
    }
    if (met.length) { addSteps(mine(), r, met); addSteps(known, r, met); }
  }
  save();
  try { localStorage.setItem(RIDDLES_KEY, JSON.stringify(known)); } catch { /* сховище повне — не біда */ }
  const top = news.filter((n) => n.answer);
  const list = top.length ? top : news;
  if (list.length > 1) state.notices = [...(state.notices || []), { riddle: top.length ? `Розгадано загадок: ${list.length}` : 'Загадки', text: 'Подивися в меню.' }];
  else if (list.length) state.notices = [...(state.notices || []), list[0]];
}
// Гру почато ще до появи загадок. Точно пройдене — сцени з «Кроку назад»; для давніших актів беремо
// з усіх бачених сцен лише зачіпки: відповідь могла бути з іншого проходження.
function riddlesFromPast() {
  const book = {};
  const been = new Set((state.history || []).map((h) => JSON.parse(h).sceneId));
  const here = actIndex([...been, state.sceneId].filter((id) => !id.startsWith('pd:')).pop() ?? 'co_01');
  const before = new Set([...seen].map((k) => k.split('|')[0]).filter((id) => !id.startsWith('pd:') && actIndex(id) < here));
  for (const r of riddlesMeta()) {
    const steps = r.steps.filter((s) => meetsRequires(s.requires, state)
      && (!s.at || stepScenes(s).some((id) => been.has(id) || (!s.answer && before.has(id)))));
    if (steps.length) addSteps(book, r, steps);
  }
  return book;
}
const PRICES = { undo: 3, hint: 2 }; // ціни ще погоджуємо
const isReal = () => state?.mode === 'real';
// Нова гра в обраному режимі. В «Історії» іспитів нема, тож оцінки одразу максимальні (усі дороги відкриті).
function freshState(mode = 'story') {
  const st = newState();
  st.mode = mode;
  if (mode === 'real') st.flags.push('mode_real'); else st.stats.grade = 30;
  return st;
}
// Підказки статів на кнопках можна вимкнути в меню (для тих, хто хоче грати «наосліп»).
// Налаштування читання: розмір тексту й пауза на картинці перед текстом.
const UI_KEY = 'pereval_ui_v1';
const FS = [0.9, 1, 1.12, 1.25];
const PAUSES = [[2600, 'Довга'], [1300, 'Коротка'], [0, 'Без паузи']];
const ui = (() => { try { return { fs: 1, pause: 0, ...JSON.parse(localStorage.getItem(UI_KEY)) }; } catch { return { fs: 1, pause: 0 }; } })();
function applyUi() {
  document.documentElement.style.setProperty('--fs', FS[ui.fs]);
  setWarSounds(ui.war !== false);
  localStorage.setItem(UI_KEY, JSON.stringify(ui));
}
const HINTS_KEY = 'pereval_hints_off';
let hintsOff = localStorage.getItem(HINTS_KEY) === '1';
const BACK = { text: 'Крок назад: спробувати інакше', back: true };

const save = () => localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(state));

// Слоти: «auto» пише сама гра на початку кожного акту, 1–3 — гравець. У реалістичному режимі слотів нема.
const SLOTS_KEY = 'pereval_slots_v1';
const readSlots = () => { try { return JSON.parse(localStorage.getItem(SLOTS_KEY)) || {}; } catch { return {}; } };
function writeSlot(key) {
  const slots = readSlots();
  slots[key] = { ts: Date.now(), act: currentAct || '', date: state.date || '', title: state.title || '', st: state };
  try { localStorage.setItem(SLOTS_KEY, JSON.stringify(slots)); return true; } catch { return false; }
}
function slotLabel(sl) {
  if (!sl) return 'Порожньо';
  const d = new Date(sl.ts);
  const when = `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return [sl.act, sl.date, sl.title].filter(Boolean).join(' · ') + `<small>${when}</small>`;
}

// Журнал прочитаного: останні тексти й вибори (поза знімками «Кроку назад», щоб не роздувати збереження).
const LOG_MAX = 80;
function logPush(entry) {
  state.log = [...(state.log || []), entry].slice(-LOG_MAX);
}
// Останні показані кадри (теж поза знімками): з них складається нагадування після «Продовжити».
const FRAMES_MAX = 12;
const frameKey = () => state.sceneId + (state.res ? '|r' + state.res.i : '|' + state.page);
function framePush(frame) {
  const frames = state.frames || [];
  const last = frames[frames.length - 1];
  const shownAgain = last && last.k === frameKey() && !last.c;
  state.frames = [...(shownAgain ? frames.slice(0, -1) : frames), { k: frameKey(), a: currentAct || '', ...frame }].slice(-FRAMES_MAX);
  save();
}
const onTitleNow = () => !$('title').hidden && !$('title').classList.contains('out');
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function load() {
  try { return JSON.parse(localStorage.getItem(CONFIG.SAVE_KEY)); } catch { return null; }
}

/** Стати; prev — значення до вибору, щоб підсвітити зміни. */
function renderStats(prev) {
  const meta = statsMeta();
  $('stats').innerHTML = Object.entries(meta).filter(([k, m]) => m.hud !== false && (state.known || []).includes(k)).map(([k, m]) => {
    const v = state.stats[k];
    const d = prev ? v - (prev[k] ?? v) : 0;
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
    // Підозру не показуємо числом: лише око, що червоніє (рівні 0–3).
    const eye = m.hud === 'eye';
    // Риса підросла, але до нового рівня ще не дійшла: плюс без числа й довша риска під цифрою.
    const grew = !d && prev?.xp && isTrait(k) && state.xp[k] !== prev.xp[k] ? (state.xp[k] > prev.xp[k] ? 'up' : 'down') : '';
    const delta = grew ? `<b class="delta">${grew === 'up' ? '+' : '−'}</b>` : d ? `<b class="delta">${d > 0 ? '+' : '−'}${eye ? '' : Math.abs(d)}</b>` : '';
    const val = eye ? '' : `<i>${v}${m.hud === 'money' ? ` <small>${state.currency}</small>` : ''}</i>`;
    const bar = isTrait(k) ? `<u style="--p:${traitProgress(state, k)}"></u>` : '';
    const lv = eye ? ` lv${v >= 8 ? 3 : v >= 5 ? 2 : v >= 2 ? 1 : 0}` : '';
    return `<span class="stat ${k} ${cls || grew}${lv}" title="${m.label}">${icon(k)}${val}${bar}${delta}</span>`;
  }).join('');
  const role = state.title || (state.profession === 'none' ? '' : professionLabel(state.profession));
  const prof = role ? `<span class="prof">${icon('briefcase')}<span class="role">${role}</span></span>` : '';
  $('badge').innerHTML = prof + (state.iron ? '<span class="iron" title="Залізний режим">🔒</span>' : '') + (CONFIG.BETA ? '<span class="test">БЕТА</span>' : testPayments ? '<span class="test">TEST</span>' : '');
}

// Музика за настроєм: поле сцени `music` ("calm"|"tension"|"battle"|"sad"|"holiday"|null — тиша), інакше — за звуком місця.
// Сторінка pages може мати свій `music`, основний текст після прози — `textMusic`.
// Останній звук місця живе в state.amb: переживає перезапуск, слоти й «Крок назад».
const MOOD_BY_AMB = { home: 'calm', school: 'calm', station_1928: 'calm', mountains: 'calm', city: 'calm', office: 'tension', train: 'calm',
  bells: 'calm', battle: 'battle', hall: 'calm', tavern: 'calm', church: 'calm', hospital: 'tension', night: 'calm', river: 'calm', fire: 'calm',
  prison: 'tension', station_war: 'tension', forest: 'tension', rain: 'calm', wind: 'calm', tunnel: 'tension',
  village: 'calm', fair: 'calm', feast: 'calm', depot: 'calm', hall_adults: 'calm', cinema: 'calm',
  lecture_hall: 'calm', ballroom: 'calm', range: 'calm', airfield: 'calm', cab: 'calm', barracks: 'calm', deport_night: 'tension', aktion_night: 'tension',
  winter_night: 'calm', csarda: 'calm', dp_camp: 'calm', churchyard_vigil: 'calm', desert_camp: 'calm', frogs_river: 'calm', quarry: 'tension', steamer: 'calm', rink: 'calm', gym_hall: 'calm' };
// Сум і бій — лише коли сцена каже про це (music) або грає фон бою; вітер сам собою не горе.
// Без джазу: село, гори, ліс, церква, школа, зали (іспити й суди), тунель, потяг, депо, ярмарок, читальня, кіно в містечку.
const RURAL = new Set(['home', 'mountains', 'forest', 'fire', 'river', 'night', 'wind', 'rain', 'station_1928', 'bells', 'church', 'school', 'hall', 'hospital', 'tunnel',
  'train', 'village', 'fair', 'feast', 'depot', 'hall_adults', 'cinema', 'lecture_hall', 'range', 'airfield', 'cab', 'barracks', 'deport_night', 'aktion_night', 'winter_night', 'csarda',
  'dp_camp', 'churchyard_vigil', 'desert_camp', 'frogs_river', 'quarry', 'steamer', 'rink', 'gym_hall']);
const ambKey = (a) => (a || '').replace(/^.*ambient_|\.mp3$/g, '');
// Місто й установи після вересня 1939 — уже не джазовий Львів.
const warYears = () => { const y = +((state.date || '').match(/19\d\d/) || [0])[0]; return y > 1939 || (y === 1939 && /вер|жовт|лист|груд|осін/i.test(state.date)); };
const AMB_BY_BG = [
  // Дорослі зали (аудиторії, суди, читальня) — гомін дорослих, не дитячий клас.
  [/exam_(hall|desk)|courtroom|people_court|closed_trial|tribunal_hall|village_court|prosvita_hall|prosvita_xmas/, 'hall_adults'],
  [/lecture_hall|anatomy_theatre|tactics_classroom|seminar_room|ujk_hall/, 'lecture_hall'],
  [/cinema/, 'cinema'],
  [/depot_inside|depot_night|snowplow_depot/, 'depot'],
  [/^(.*\/)?fair_/, 'fair'],
  [/tavern|_cafe|cafe_|shapiro_tavern|jazz_lviv/, 'tavern'],
  [/christening_church|christmas_1942_church|bernardine/, 'church'],
  [/hospital|transfusion|operating_room|surgery_theatre|maternity|ordinator/, 'hospital'],
  [/kupala_night|pear_tree_night|poltava_garden|haivky/, 'night'],
  [/raft_|river_crossing|stream_bridge|chase_stream|jordan_ice/, 'river'],
  [/koliba|kolyba|stove_fire|upa_forest_camp|dugout|internment_xmas|stable_hussar/, 'fire'],
];
const ambByBg = (bg = '') => { const m = AMB_BY_BG.find(([rx]) => rx.test(bg)); return m ? `audio/ambient_${m[1]}.mp3` : undefined; };
function moodTrack(id, scene, amb, music) {
  let mood = music;
  if (mood === undefined) {
    if (endingsMeta()[id]) mood = 'sad';
    else if (/easter/.test(id)) mood = 'calm'; // Великдень — тихе фортепіано, не різдвяний «Щедрик»
    else if (/xmas|_ny|_x4\d/.test(id)) mood = 'holiday';
    else mood = MOOD_BY_AMB[ambKey(amb)] || 'calm';
  }
  // Село, гори, ліс: замість міського джазу — скрипка/фортепіано (calm) і віолончель (tension).
  // Тиша (ambient null) теж без джазу; місто воєнних років — теж.
  const k = ambKey(amb);
  if ((mood === 'calm' || mood === 'tension') && (!k || RURAL.has(k) || (mood === 'calm' && k !== 'tavern' && warYears()))) mood += '_rural';
  // Тривожне фортепіано (tension) — лише в місті й кабінетах; камера, бій, обстріл, станція війни — віолончель.
  else if (mood === 'tension' && !['office', 'city', 'tavern'].includes(k)) mood = 'tension_rural';
  return mood ? `audio/music_${mood}.mp3` : null;
}

// Підвантажуємо картинки сцен, куди можна піти звідси, поки гравець читає.
const preloaded = new Set();
function preloadImg(src) {
  if (!src) return;
  const url = CONFIG.ASSET_PATH + src;
  if (preloaded.has(url)) return;
  preloaded.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
}
function preloadScene(id, deep) {
  getScene(id).then((s) => {
    preloadImg(s.bg); preloadImg(s.textBg); preloadImg(s.character);
    [s.sfx, s.textSfx, ...(s.pages || []).map((p) => p?.sfx)].forEach((k) => k && preloadSfx(k));
    if (deep) (s.redirect || []).forEach((r) => preloadScene(r.to, false));
  }).catch(() => {});
}
function preloadNext(scene) {
  const ids = new Set((scene.choices || []).flatMap((c) => [c.nextSceneId, c.chance?.fail]).filter((x) => x && x !== 'END' && x !== 'RETURN'));
  (scene.choices || []).forEach((c) => (c.result || []).forEach((l) => l?.sfx && preloadSfx(l.sfx)));
  const go = () => ids.forEach((id) => preloadScene(id, true));
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 800);
}

// Два шари фону: новий проявляється поверх старого. Повертає true, якщо картинка змінилась.
function setBackground(src) {
  if (src === currentBg) return Promise.resolve(false);
  currentBg = src;
  $('dialog').classList.add('scenery'); // спершу сама картинка: ні тексту, ні кнопок, щоб дотик не проскочив рядок (знімає reveal)
  const layers = [$('bg'), $('bg2')];
  if (!src) { layers.forEach((l) => l.classList.remove('show')); return Promise.resolve(true); }
  const url = CONFIG.ASSET_PATH + src;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (currentBg !== src) return resolve(false);
      bgLayer ^= 1;
      layers[bgLayer].style.backgroundImage = `url("${url}")`;
      layers[bgLayer].style.setProperty("--dx", (Math.random() * 6 - 3).toFixed(1) + "%"); layers[bgLayer].style.setProperty("--dy", (Math.random() * 4 - 3).toFixed(1) + "%");
      layers[bgLayer].classList.add('show');
      layers[bgLayer ^ 1].classList.remove('show');
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

// Тривалості переходів зі style.css: зміна фону (.bg) і відкриття заставки акту (.curtain).
const BG_FADE = 1400;
const CURTAIN_OUT = 1600;
async function curtainIn(title, epigraph = '') {
  const [kicker, ...rest] = title.split('. ');
  $('curtain').innerHTML = (rest.length ? `<small>${kicker}</small><span>${rest.join('. ')}</span>` : `<span>${title}</span>`)
    + (epigraph ? `<em>${epigraph}</em>` : '');
  $('curtain').classList.add('show');
  sfx('chapter');
  await wait((epigraph ? 4200 : 2200) - BG_FADE);
}

// Коротка підказка, коли гравець уперше бачить новий стат.
function toast({ stat, text, riddle }, hold) {
  const m = statsMeta()[stat];
  const t = document.createElement('div');
  t.className = 'toast';
  if (!riddle) sfx('reveal'); // загадка — тихо, щоб не перебивати сцену
  t.innerHTML = `${icon(riddle ? 'riddle' : stat)}<span><b>${riddle || m.label}</b>${text || m.about || ''}</span>`;
  $('app').append(t);
  setTimeout(() => t.classList.add('out'), hold - 600);
  setTimeout(() => t.remove(), hold);
}

// Кілька нових статів одразу — підказки по черзі: в одному місці екрана вони налазили одна на одну.
let toastFree = 0;
function showToasts() {
  const list = [...(state.revealed || []).map((k) => ({ stat: k })), ...(state.notices || [])];
  const hold = list.length > 1 ? 3600 : 5800;
  for (const item of list) {
    const at = Math.max(Date.now() + 900, toastFree);
    toastFree = at + hold;
    setTimeout(() => toast(item, hold), at - Date.now());
  }
  state.revealed = [];
  state.notices = [];
}

/** Підпис мовця. Ховаємо, коли говорить оповідач: текст сам починається з імені («Батько дає…») або в ньому нема прямої мови. */
function showSpeaker(who, text) {
  const named = who && who.split(' ').some((w) => w.length > 3 && text?.startsWith(w.slice(0, -1)));
  const speech = /(^|\n)\s*—|«|^(Він|Вона) /.test(text || '');
  $('speaker').hidden = !who || named || !speech;
  $('speaker').textContent = who || '';
}

// Ефекти кадру: тло-частинки (snow | rain | ash | dust | none) і разові удари (shake | flash | boom).
// Без поля fx сніг/дощ підбираються за назвою фону.
let fxStop = null;
let fxKind = null;
function setFx(fx, bg = '') {
  let kind = Array.isArray(fx) ? fx[0] : fx;
  // Приміщення з «winter» у назві (кухня, кімната, вагон) — без снігу на екрані.
  if (kind === undefined && /attic|kitchen|room|carriage|goldman_home/.test(bg || '')) kind = null;
  if (kind === undefined) kind = /blizzard|snowdrift/.test(bg || '') ? 'blizzard' : /winter|snow|zamet|frost/.test(bg || '') ? 'snow' : /storm/.test(bg || '') ? 'storm' : /(^|[/_])rain/.test(bg || '') ? 'rain' : /autumn/.test(bg || '') ? 'leaves' : null;
  if (kind === 'none') kind = null;
  if (kind === fxKind) return;
  fxKind = kind;
  setDark(kind === 'dark' ? 1 : 0);
  fxStop?.(); fxStop = null;
  const c = $('fx');
  c.getContext('2d').clearRect(0, 0, c.width, c.height);
  if (kind && kind !== 'dark' && !matchMedia('(prefers-reduced-motion: reduce)').matches) fxStop = particles(c, kind);
}
// Темрява в кадрі: 1 — лампа згасла, 0 — видно все.
function setDark(v) { $('dark').style.opacity = v * 0.95; }
function hit(kind) {
  for (const k of [].concat(kind)) {
    if (k === 'shake' || k === 'boom') { $('app').classList.remove('shake'); void $('app').offsetWidth; $('app').classList.add('shake'); rhythm('shake', true); }
    if (k === 'flash' || k === 'boom') { $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); }
  }
}
function particles(canvas, kind) {
  const ctx = canvas.getContext('2d');
  let w, h, raf;
  const resize = () => { w = canvas.width = canvas.offsetWidth; h = canvas.height = canvas.offsetHeight; };
  resize(); addEventListener('resize', resize);
  const n = { snow: 110, blizzard: 220, rain: 160, storm: 240, ash: 60, dust: 45, leaves: 26 }[kind] || 60;
  const LEAF = ['rgba(214,150,40,.85)', 'rgba(190,90,30,.8)', 'rgba(230,190,70,.8)', 'rgba(150,70,25,.75)'];
  const ps = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2 + .5, s: Math.random() * .7 + .3, d: Math.random() * 6.28, c: LEAF[Math.floor(Math.random() * 4)] }));
  // Гроза: блискавка зі спалахом і громом раз на 7–16 секунд.
  let thunder = 0;
  const strike = () => { thunder = setTimeout(() => { hit('flash'); setTimeout(() => sfx('thunder', true), 300 + Math.random() * 900); strike(); }, 7000 + Math.random() * 9000); };
  if (kind === 'storm') strike();
  (function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const p of ps) {
      if (kind === 'leaves') {
        p.y += p.s * 1.1; p.d += .03; p.x += Math.sin(p.d) * 1.2 + .3;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.d * 2); ctx.scale(1, Math.abs(Math.cos(p.d * 1.5)) + .2);
        ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, 5 + p.r * 2, 2.5 + p.r, 0, 0, 6.28); ctx.fill(); ctx.restore();
      } else if (kind === 'rain' || kind === 'storm') {
        p.y += 9 + p.s * 6; p.x -= kind === 'storm' ? 4 : 1.5;
        ctx.strokeStyle = 'rgba(200,215,230,.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 2, p.y - 14 - p.r * 3); ctx.stroke();
      } else if (kind === 'ash' || kind === 'dust') {
        p.y -= p.s * .5; p.d += .01; p.x += Math.sin(p.d) * .4;
        ctx.fillStyle = kind === 'ash' ? 'rgba(255,150,70,.55)' : 'rgba(220,205,180,.25)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (kind === 'ash' ? .7 : 1.2), 0, 6.28); ctx.fill();
        if (p.y < -5) { p.y = h + 5; p.x = Math.random() * w; }
        continue;
      } else if (kind === 'blizzard') {
        p.y += p.s * 3 + 1; p.x -= 3 + p.s * 3; p.d += .02;
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill();
        if (p.x < -10) { p.x = w + 10; p.y = Math.random() * h; }
      } else {
        p.y += p.s; p.d += .01; p.x += Math.sin(p.d) * .35;
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill();
      }
      if (p.y > h + 10) { p.y = -10; p.x = Math.random() * (w + 40); }
    }
    raf = requestAnimationFrame(tick);
  })();
  return () => { cancelAnimationFrame(raf); clearTimeout(thunder); removeEventListener('resize', resize); };
}

// own = портрет задано там само або пізніше, ніж фон (сцена, сторінка, рядок наслідку).
// На фоні з натовпом ховаємо лише портрет, що «приїхав» з попереднього кадру.
// Портрет стоїть збоку, де на фоні вільно (portraitSide), і з'являється разом із текстом (showCharacter у reveal):
// нову картинку спершу видно цілою.
let character = null; // портрет кадру за сюжетом (навіть якщо на цьому фоні його не видно)
let portrait = ''; // що зараз на екрані: портрет + бік + фон
let portraitReady = Promise.resolve();
function setCharacter(src, own = true) {
  const el = $('character');
  if (!own && isCrowdBg(currentBg)) src = null;
  character = src || null;
  const side = portraitSide(currentBg);
  const next = src && side ? [src, side, currentBg].join('|') : '';
  if (next === portrait) return; // той самий — не смикати
  portrait = next;
  const wasVisible = el.classList.contains('in');
  el.classList.remove('in');
  portraitReady = (async () => {
    if (wasVisible) await wait(250); // попередній портрет тане
    if (portrait !== next) return;
    if (!next) { el.hidden = true; el.removeAttribute('src'); return; }
    el.src = CONFIG.ASSET_PATH + src;
    el.classList.toggle('right', side === 'right');
    try { await el.decode(); } catch { if (portrait === next) el.hidden = true; return; } // зображення ще не згенероване
    if (portrait === next) el.hidden = false;
  })();
}
async function showCharacter() {
  const now = portrait;
  await portraitReady;
  if (!now || portrait !== now) return;
  const el = $('character');
  void el.offsetWidth; // щоб поява почалася зі схованого стану
  el.classList.add('in');
}

/** Книжкова сторінка: з буквицею, крім реплік — інакше буквицею стає тире. */
function proseText(on) {
  const el = $('text');
  el.classList.toggle('prose', on);
  el.classList.toggle('line', on && el.textContent.startsWith('—'));
}

// «Продовжити»: гру відкриваємо на попередній картинці. Це лише перегляд: стан гри, вибори й показники не змінюються.
let recap = { list: [], i: 0 };
async function resume() {
  recap = { list: recapOf(state.frames || [], frameKey()), i: 0 };
  if (!recap.list.length) return show(state.sceneId, null, true);
  currentAct = null;
  return showRecap();
}
async function showRecap() {
  const f = recap.list[recap.i];
  if (!f) { // догортали до місця, де гравець зупинився
    if (state.res) return show(state.sceneId, null); // посеред наслідку: sceneId — уже наступна сцена або RETURN
    await getScene(state.sceneId);
    return show(state.sceneId, null, actTitle(state.sceneId) !== currentAct);
  }
  const newAct = f.a !== currentAct;
  currentAct = f.a;
  const curtain = newAct && !!f.a;
  if (curtain) { $('app').classList.add('leaving'); await curtainIn(f.a); }
  const bgChanged = setBackground(f.bg);
  setCharacter(f.ch, f.own);
  setFx(f.fx || 'none');
  if (curtain) { await bgChanged; await wait(BG_FADE); }
  playAmbient(f.amb); playMusic(f.mus);
  $('stats').style.visibility = f.noHud ? 'hidden' : '';
  $('date').textContent = f.d;
  document.body.dataset.season = seasonOf(f.d);
  $('recap').hidden = false;
  showSpeaker(f.s, f.t);
  document.querySelector('.narration').dataset.voice = voiceOf(f.s);
  $('text').textContent = f.t;
  proseText(f.prose);
  renderStats();
  setCollapsed(false);
  $('dialog').scrollTop = 0;
  const box = $('choices');
  box.innerHTML = '';
  if (f.c) {
    const was = document.createElement('div');
    was.className = 'recap-choice';
    was.textContent = `Твій вибір: ${f.c}`;
    box.append(was);
  }
  box.append(card({ text: 'Далі', page: true, recap: 1 }, true, 0));
  if (recap.i < recap.list.length - 1) box.append(card({ text: 'Одразу туди, де я зупинився', page: true, recap: recap.list.length }, true, 1));
  await reveal(bgChanged, curtain);
}

/** intro = true — показати заставку акту навіть без зміни акту (нова гра). */
async function show(id, prevStats, intro = false) {
  if (state.res) return showResult(prevStats);
  if (id === 'END') { const iron = state.iron; state = freshState(state.mode); state.iron = iron; save(); return show(state.sceneId, null, true); }
  // RETURN — повернутися зі спільної сцени (свята) туди, звідки гравця перекинуло.
  if (id === 'RETURN') {
    // Адреса повернення загубилась (старе збереження) — назад туди, де гравець був перед спільною сценою.
    id = state.ret || [...(state.history || [])].reverse().map((h) => JSON.parse(h)).find((h) => h.ret)?.ret;
    if (!id) throw new Error('Нема куди повертатися зі спільної сцени');
    state.ret = null;
  }
  const scene = await getScene(id);
  enterAct(state, id);
  const jump = redirectOf(scene, state);
  if (jump) {
    if (jump.ret) state.ret = id;
    return show(jump.to, prevStats, intro);
  }
  state.sceneId = id;
  const entering = entered !== id; // перший показ сцени (не перегортання сторінок)
  entered = id;
  applyTitle(scene, state);
  $('stats').style.visibility = scene.hud === false ? 'hidden' : ''; // історію веде вже не Андрій (епілог)
  if (scene.date) state.date = scene.date; // до автозбереження й музики: обидва дивляться на дату
  save();

  const act = actTitle(id);
  const newAct = intro || (currentAct !== null && act !== currentAct);
  // Платна гілка — вставка всередині акту: вхід у неї не кінець акту, повернення не початок.
  const paid = id.startsWith('pd:');
  const prevAct = state.mainAct || currentAct;
  const back = !intro && !paid && act === prevAct;
  currentAct = act;
  if (!paid) state.mainAct = act;
  $('app').classList.add('leaving');
  const curtain = newAct && !back;
  if (curtain) {
    if (!paid && !intro && prevAct && prevAct !== actTitle('co_01') && state.page === 0) await actSummary(prevAct); // флешфорвард — не акт
    if (!state.actStart) state.actStart = { ...state.stats };
    // «Продовжити» й завантажений слот — не початок акту: автозбереження не чіпаємо.
    if (!paid && !isReal() && !state.iron && state.page === 0 && (!intro || !(state.log || []).length)) writeSlot('auto');
    await curtainIn(act, actEpigraph(id));
  }

  // Сторінки прози перед сценою: читаються по одній, з кнопкою «Далі».
  // Сторінка може бути умовною {text, requires}: «відлуння» давніх виборів.
  const pageList = (scene.pages || []).filter((pg) => typeof pg === 'string' || meetsRequires(pg.requires, state));
  const pages = pageList.map((pg) => pg.text || pg);
  // Повернення в ту саму розмову (є textAgain): вступні сторінки вдруге не гортаємо.
  const again = state.again === id && !!scene.textAgain;
  if (again) state.page = pages.length;
  const reading = state.page < pages.length;
  // Сторінка може змінити фон, портрет (null — сховати) і ефект; зміна тримається до кінця сцени.
  const upto = pageList.slice(0, reading ? state.page + 1 : pageList.length).filter((p) => typeof p === 'object');
  const lastOf = (k, dflt) => { const p = upto.filter((x) => k in x).pop(); return p ? p[k] : dflt; };
  const lastAt = (k) => upto.map((x) => k in x).lastIndexOf(true); // -1 — задано на рівні сцени
  const pgDate = !reading && scene.textDate || lastOf('date'); // сторінка може посунути дату; основний текст — textDate або дата останньої сторінки
  if (pgDate) state.date = pgDate;
  // Основний текст після сторінок прози вертається до кадру сцени (або свого: textBg/textCharacter),
  // а не тягне фон і портрет з останньої сторінки.
  const bgNow = reading ? lastOf('bg', scene.bg) : scene.textBg || scene.bg || lastOf('bg'); // без bg сцени — фон останньої сторінки
  const chNow = reading ? lastOf('character', scene.character) : 'textCharacter' in scene ? scene.textCharacter : scene.character;
  const moved = bgNow !== currentBg;
  const bgChanged = setBackground(bgNow);
  setCharacter(chNow, !reading || lastAt('character') >= lastAt('bg'));
  // Погода сцени (fx) — лише поки на екрані її власний фон; сторінка може задати свою.
  // Основний текст зі своїм кадром (textBg) не тягне погоду зі сторінок; textFx — явна погода тексту.
  const fxNow = !reading ? ('textFx' in scene ? scene.textFx : bgNow === scene.bg ? scene.fx : undefined)
    : lastOf('fx', bgNow === scene.bg ? scene.fx : undefined);
  setFx(fxNow, bgNow);
  // Нова картинка й дата проступають ще під заставкою, інакше після неї на мить вертається старий кадр.
  if (curtain) {
    $('date').textContent = state.date || '';
    await bgChanged;
    await wait(BG_FADE);
  }
  const pgNow = reading ? pageList[state.page] : null;
  const who = reading ? (pgNow?.speaker || '') : scene.speaker;
  showSpeaker(who, reading ? pgNow?.text : scene.text);
  // «Голос» мовця: родина, друзі, влада — свій шрифт імені й свій колір рамки.
  document.querySelector('.narration').dataset.voice = voiceOf(who);
  // Сторінка може мати свій звук (sfx) і свій фон звуку (ambient, діє і далі в цій сцені).
  const pg = reading ? pageList[state.page] : null;
  const pgAmb = pageList.slice(0, reading ? state.page + 1 : pageList.length).filter((p) => typeof p === 'object' && 'ambient' in p).pop();
  // textAmbient — свій звук місця для основного тексту (сторінки були в хаті, текст — на пероні).
  // Основний текст: textAmbient > звук сцени > звук останньої сторінки (якщо сцена свого не має).
  const amb = !reading ? ('textAmbient' in scene ? scene.textAmbient : 'ambient' in scene ? scene.ambient : pgAmb?.ambient)
    : pgAmb ? pgAmb.ambient : scene.ambient;
  if (amb !== undefined) state.amb = amb;
  // Без поля ambient звук місця підбирається за фоном (зала, корчма, шпиталь…), інакше — останній заданий.
  const ambNow = amb !== undefined ? amb : (ambByBg(bgNow) || state.amb || null);
  playAmbient(ambNow);
  // Музика: сторінка > основний текст (textMusic) > сцена.
  const pgMus = upto.filter((x) => 'music' in x).pop();
  const mus = !reading ? ('textMusic' in scene ? scene.textMusic : 'music' in scene ? scene.music : pgMus?.music)
    : pgMus ? pgMus.music : scene.music;
  snd = { amb: ambNow, mus: moodTrack(id, scene, ambNow, mus) };
  playMusic(snd.mus);
  quiet = false;
  if (entering) cutSfx(); else if (moved) cutSfx(true);
  // textAgain — короткий рядок замість основного тексту, коли запитання повернуло гравця в ту саму сцену.
  const text = reading ? pages[state.page] : again ? scene.textAgain : scene.text;
  // Звуки: сцени (на вході), сторінки, основного тексту. Кожен чекає свого місця в тексті (cues.js).
  const queue = [];
  if (entering && state.page === 0 && scene.sfx) queue.push({ k: scene.sfx, at: scene.sfxAt });
  if (pg?.sfx) queue.push({ k: pg.sfx, at: pg.sfxAt });
  if (scene.textSfx && !reading && !again) queue.push({ k: scene.textSfx, at: scene.textSfxAt });
  // Трус і спалах — разом зі звуком, до якого належать; без звуку — одразу.
  const shake = pgNow?.hit || (entering && scene.hit);
  if (shake && queue.length) queue.at(-1).hit = () => hit(shake);
  else if (shake) hit(shake);
  setCues(queue, text);
  $('date').textContent = state.date || '';
  document.body.dataset.season = seasonOf(state.date);
  $('text').textContent = text;
  proseText(reading && !pgNow?.game);
  $('recap').hidden = true;
  framePush({ bg: bgNow, ch: chNow, own: !reading || lastAt('character') >= lastAt('bg'), fx: fxKind, ...snd,
    d: state.date || '', s: who, t: $('text').textContent, prose: reading, noHud: scene.hud === false });
  renderStats(prevStats);
  if (!reading) riddleNews(id);
  showToasts();

  setCollapsed(false);
  $('dialog').scrollTop = 0;
  $('dialog').classList.remove('scrolled');

  preloadNext(scene);
  const box = $('choices');
  box.innerHTML = '';
  if (reading) {
    const next = card({ text: 'Далі', page: true }, true, 0);
    if (pgNow?.game === 'breath') {
      box.append(breathGame({
        onLight: (v) => setDark(0.55 * (1 - v)),
        onDone: () => box.append(next),
        onSkip: () => { setDark(0); next.click(); },
      }));
    } else if (pgNow?.game === 'note') {
      // Учитель помітив записку: сторінка ставить прапорець `caught`, від нього залежить, що буде далі.
      box.append(noteGame({
        onDone: (caught) => {
          if (caught && pgNow.caught && !state.flags.includes(pgNow.caught)) { state.flags.push(pgNow.caught); save(); }
          box.append(next);
        },
        onSkip: () => next.click(),
      }));
    } else {
      // Гра про роботу: за вправність сторінка ставить прапорець `good`, від нього залежать репліки далі.
      const game = pgNow?.game && workGame(pgNow.game, {
        onDone: (good) => {
          if (good && pgNow.good && !state.flags.includes(pgNow.good)) { state.flags.push(pgNow.good); save(); }
          box.append(next);
        },
        onSkip: () => next.click(),
      }, pgNow.data);
      box.append(game || next);
    }
    return reveal(bgChanged, newAct);
  }
  const endings = endingsMeta();
  const canBack = !state.iron && (state.history || []).length > 0;
  // Недописана гілка: замість службового «у роботі» — чесне «далі буде».
  const stub = /у роботі/.test(scene.text);
  if (stub) {
    $('text').textContent = scene.text.replace(/\n*Продовження[^\n]*у роботі\.?/, '').trim();
    // Платні гілки всі написані: без оплати (бета) чи без зв'язку сервер їх просто не віддає.
    box.append(note(!id.startsWith('pd:') ? 'Далі буде. Ця гілка ще пишеться: спробуй інший вибір або інший шлях.'
      : testPayments ? 'Ця гілка готова, але в беті вона закрита. Вона відкриється, коли в грі запрацює справжня оплата. Поки що спробуй інший вибір.'
        : 'Гілка твоя, але зараз не завантажилась. Перевір зв\'язок, зроби крок назад і вибери її ще раз: платити вдруге не треба.', 'beta'));
  }
  if (endings[id]) { markEnding(id); hapticNote('warning'); setTimeout(() => sfx('ending'), 700); box.append(note(`Фінал «${endings[id]}»`)); if (scene.hud !== false) box.append(heroEnd(isDeadEnding(id))); }
  const list = scene.choices.filter((c) => !isHidden(c, state));
  // Позначаємо невипробуване лише там, де гравець уже бував (бачив хоч один вибір цієї сцени).
  newHere = ngPlus() && list.length > 1 && list.some((c) => seen.has(seenId(id, c)));
  list.forEach((c, i) => box.append(card(c, canChoose(c, state), i)));
  if (scene.exam && isReal() && state.hintShown !== id) box.append(card({ text: 'Підказка: яка відповідь правильна', hint: true }, true, list.length));
  if ((stub || endings[id]) && canBack) box.append(card(BACK, true, list.length));
  await reveal(bgChanged, newAct);
  // Ризикований вибір у страшну мить: чути, як калатає серце.
  if (!again && state.sceneId === id && list.some((c) => c.chance) && /battle|tension/.test(snd.mus)) rhythm('heart', true);
}

// Діалог повертається, коли нова картинка вже почала проявлятися.
// Нове місце: спершу кілька секунд лише картинка, потім текст. Дотик — показати текст одразу.
const sceneryMs = () => PAUSES[ui.pause][0];
function waitOrTap(ms) {
  return new Promise((r) => {
    const done = () => { clearTimeout(tm); $('app').removeEventListener('pointerdown', done); r(); };
    const tm = setTimeout(done, ms);
    $('app').addEventListener('pointerdown', done);
  });
}

async function reveal(bgChanged, newAct) {
  if (newAct) { await bgChanged; $('curtain').classList.remove('show'); await wait(CURTAIN_OUT); await waitOrTap(Math.max(0, sceneryMs() - CURTAIN_OUT)); }
  else if ((await bgChanged) && sceneryMs()) await waitOrTap(sceneryMs());
  showCharacter();
  const dialog = $('dialog');
  dialog.classList.replace('scenery', 'fresh'); // дотик, що показав текст, не має заодно натиснути кнопку
  setTimeout(() => dialog.classList.remove('fresh'), 450);
  dialog.classList.remove('enter'); void dialog.offsetWidth; dialog.classList.add('enter');
  $('app').classList.remove('leaving');
  textShown();
  moreBelow();
}

// Скільки варіантів сховано під нижнім краєм: напис «Ще 3 варіанти» лишається, поки гравець не догортає.
const MORE = { 1: 'Ще один варіант', 2: 'Ще два варіанти', 3: 'Ще три варіанти', 4: 'Ще чотири варіанти' };
function moreBelow() {
  const edge = $('dialog').getBoundingClientRect().bottom;
  const all = [...document.querySelectorAll('#choices .choice')];
  const cut = all.filter((b) => { const r = b.getBoundingClientRect(); return edge - r.top < r.height * 0.6; }).length;
  const el = $('more');
  el.classList.toggle('on', cut > 0);
  $('dialog').classList.toggle('cut', cut > 0);
  if (cut) el.firstElementChild.textContent = all.length === 1 ? 'Читати далі' : cut === all.length ? 'Варіанти нижче' : MORE[cut] || `Ще ${cut} варіантів`;
}

// Підсумок акту: що вирішив, з ким ти тепер, як змінився. Стати порівнюємо зі знімком на початку акту.
function actSummary(act) {
  const was = state.actStart || {};
  state.actStart = { ...state.stats };
  const picks = (state.picks || []).filter((e) => e.w);
  state.picks = [];
  // Найвагоміші рішення акту в тому порядку, як їх приймали.
  const shown = [...picks].sort((a, b) => b.w - a.w).slice(0, 7).sort((a, b) => picks.indexOf(a) - picks.indexOf(b));
  const meta = statsMeta();
  const diffs = Object.entries(state.stats)
    .filter(([k, v]) => was[k] !== undefined && v !== was[k] && meta[k] && meta[k].hud !== false && meta[k].hud !== 'eye' && meta[k].hud !== 'money' && (state.known || []).includes(k))
    .map(([k, v]) => `<span class="chip ${v > was[k] ? 'pos' : 'neg'}">${icon(k)}<span>${v > was[k] ? '+' : '−'}${Math.abs(v - was[k])}</span><em>${meta[k].label}</em></span>`);
  const rel = relationsOf(state);
  const [kicker, ...rest] = act.split('. ');
  const modal = $('modal');
  modal.innerHTML = `<div class="modal-box summary">
    <div class="modal-title">Кінець акту</div>
    <div class="sum-act">${rest.join('. ') || act}</div>
    ${shown.length ? `<div class="sum-h">Твої рішення</div><ul class="sum-list">${shown.map((e) => `<li>${esc(e.c)}</li>`).join('')}</ul>` : ''}
    ${diffs.length ? `<div class="sum-h">Ти змінився</div><div class="chips">${diffs.join('')}</div>` : ''}
    ${rel.length ? `<div class="sum-h">Люди поруч</div><ul class="endings-list rel-list">${rel.map((r) => `<li class="on"><span>${r.name}</span><b class="${r.score < 0 ? 'neg' : ''}">${r.word}</b></li>`).join('')}</ul>` : ''}
    <button data-a="go" class="pay">Далі</button>
  </div>`;
  modal.hidden = false;
  modal.scrollTop = 0; modal.firstElementChild.scrollTop = 0;
  sfx('chapter'); hapticNote('success');
  return new Promise((done) => {
    modal.onclick = (e) => {
      if (e.target.closest('[data-a]')?.dataset.a !== 'go') return;
      sfx('click'); modal.hidden = true; modal.onclick = null; done();
    };
  });
}

function note(text, cls = '') {
  const n = document.createElement('div');
  n.className = 'ending-note ' + cls;
  const total = Object.keys(endingsMeta()).length;
  n.innerHTML = `<b>${text}</b>` + (cls ? '' : `<span>Відкрито фіналів: ${openedEndings().filter((id) => id in endingsMeta()).length} / ${total}</span>`);
  return n;
}

// Ким став герой: за рисою, якою він найбільше відрізняється від інших героїв (norm у manifest), за найслабшою
// (якщо вона справді слабка) і найближчою людиною. Загиблому — свої рядки (strongDead, weakDead).
function heroEnd(dead) {
  const meta = statsMeta();
  const order = traitsByStrength(state);
  const last = order[order.length - 1];
  const over = (k) => state.stats[k] - meta[k].norm;
  const best = order.filter((k) => state.stats[k] >= 6).sort((a, b) => over(b) - over(a));
  if (!best.length) best.push(order[0]);
  const line = (k, w) => `<p>${(dead && meta[k][w + 'Dead']) || meta[k][w]}</p>`;
  const near = relationsOf(state).filter((r) => r.score > 0).sort((a, b) => b.score - a.score)[0];
  const n = document.createElement('div');
  n.className = 'hero-end';
  n.innerHTML = `<b>Яким ти став</b>${line(best[0], 'strong')}`
    + (best[1] && over(best[1]) >= 1 ? line(best[1], 'strong') : '')
    + (state.stats[last] <= 4 && !(last === 'influence' && state.stats.rank >= 3) ? line(last, 'weak') : '') // про забуте прізвище — не начальникові
    + (near ? `<p>Найближча людина: ${near.name}.</p>` : '')
    + `<div class="hero-end-traits">${order.map((k) => `<span>${icon(k)}${meta[k].label} ${state.stats[k]}</span>`).join('')}</div>`;
  return n;
}

function card(choice, enabled, i) {
  const meta = statsMeta();
  const b = document.createElement('button');
  b.className = 'choice' + (enabled ? '' : ' locked') + (choice.premium ? ' premium' : '');
  b.style.setProperty('--i', i);
  const { fx, req } = choiceHints(choice);
  const owned = choice.premium && (state.purchases.includes(choice.premium.product) || isOwned(choice.premium.product));

  // Посада й хабарі в HUD не показані, тож і на кнопці без пояснення лише збивають.
  const chips = (hintsOff || isReal() ? [] : fx).filter(({ stat }) => meta[stat].hud !== false).map(({ stat, delta }) => {
    const m = meta[stat];
    // Для підозри «погано» — це ріст; число не показуємо.
    const good = m.hud === 'eye' ? delta < 0 : delta > 0;
    const num = m.hud === 'eye' ? '' : (isTrait(stat) ? '' : Math.abs(delta)) + (m.hud === 'money' ? ' ' + state.currency : '');
    return `<span class="chip ${good ? 'pos' : 'neg'}">${icon(stat)}<span>${(delta > 0 ? '+' : '−').repeat(isTrait(stat) && Math.abs(delta) > 1 ? 2 : 1)}${num}</span><em>${m.label}</em></span>`;
  });
  // В «Історії» іспитів нема, тож умова за оцінками завжди виконана: не показуємо.
  const reqText = req.filter((r) => r.stat !== 'grade' || isReal()).map((r) => (r.profession ? r.profession.join(' / ') : r.stat === 'maxSuspicion' ? 'Доки не під підозрою' : `${meta[r.stat].label} ≥ ${r.value}`)).join(' · ');
  if (reqText) chips.unshift(`<span class="chip req ${enabled ? 'ok' : ''}">${icon(enabled ? 'check' : 'lock')}${reqText}</span>`);
  choiceRelations(choice, state).forEach(({ name, delta }) => chips.push(
    `<span class="chip rel ${delta > 0 ? 'pos' : 'neg'}">${icon('bond')}<span>${name} ${delta > 0 ? 'запам\'ятає' : 'не забуде'}</span></span>`));
  if (choice.chance && !hintsOff && !isReal()) chips.push(`<span class="chip chance">Шанс ${Math.round(chanceOf(choice, state) * 100)}%</span>`);
  if (choice.premium && !owned) chips.push(`<span class="chip gold">${icon('star')}${choice.premium.stars}</span>`);
  if ((choice.back && isReal()) || choice.hint) chips.push(`<span class="chip gold">${icon('star')}${choice.hint ? PRICES.hint : PRICES.undo}</span>`);
  if (newHere && !choice.page && !choice.back && !choice.hint && !seen.has(seenId(state.sceneId, choice))) chips.unshift('<span class="chip new">нове</span>');
  if (choice.correct && state.hintShown === state.sceneId) { b.classList.add('hinted'); chips.unshift('<span class="chip pos">Правильна відповідь</span>'); }

  b.innerHTML = `<span class="stub">${enabled ? ROMAN[i] || i + 1 : icon('lock')}</span>
    <span class="body"><span class="label">${choice.text}</span>${chips.length ? `<span class="chips">${chips.join('')}</span>` : ''}</span>`;
  b.disabled = !enabled;
  b.onclick = () => choose(choice, b);
  return b;
}

async function paidBack() {
  if (isReal() && await buyWithStars('undo', PRICES.undo) !== 'paid') return false;
  await stepBack();
  return true;
}

function stepBack() {
  const prev = JSON.parse(state.history.pop());
  prev.history = state.history;
  // Журнал: прибрати записи від останнього вибору.
  const log = state.log || [];
  const cut = log.map((e) => !!e.c).lastIndexOf(true);
  prev.log = cut >= 0 ? log.slice(0, cut) : log;
  const frames = state.frames || [];
  prev.frames = frames.slice(0, Math.max(0, frames.map((f) => !!f.c).lastIndexOf(true)));
  prev.purchases = state.purchases; // куплене не відкочується
  prev.mode = state.mode; // режим теж не відкочується: з «Історії» назад у реалістичний не можна
  if (prev.mode !== 'real') prev.flags = prev.flags.filter((f) => f !== 'mode_real');
  state = fixState(prev);
  save();
  return show(state.sceneId, null);
}

// Що купити: саму гілку, усі гілки свого героя (коли шлях уже вибрано) чи всю гру. Перед цінами — трейлер гілки.
async function pickOffer({ text, premium: { product, stars } }) {
  const trailer = await trailerFor(product);
  const sets = paidSets();
  const hero = /^(pr_|a0_|a1_)/.test(state.sceneId) ? null : sets[state.profession];
  const offers = [{ product, stars, title: trailer?.title || text, items: [] },
    // Набір, у якому лишилося докупити менше, ніж він коштує (гілка зазвичай 100), не пропонуємо.
    ...[hero, sets.all].filter((s) => s?.items.includes(product) && s.items.filter((p) => !isOwned(p)).length * 100 > s.stars)];
  if (offers.length === 1 && !trailer) return offers[0];
  const about = (s) => (s === sets.all ? `Усі ${s.items.length} платних гілок, за всіх героїв` : `Гілок: ${s.items.length}. Усе, що може трапитися твоєму героєві`);
  const buttons = `${offers.map((o, i) => `<button data-i="${i}" class="mode-opt"><b>${i ? o.title : trailer ? 'Відкрити гілку' : 'Лише ця гілка'}<span class="chip gold">${icon('star')}${o.stars}</span></b>${i ? `<small>${about(o)}</small>` : ''}</button>`).join('')}
    <p class="muted">Куплене лишається назавжди, і в новій грі теж.</p>
    <button data-i="no" class="ghost">Не зараз</button>`;
  if (trailer) return offers[await playTrailer(product, trailer, buttons)];
  const modal = $('modal');
  modal.innerHTML = `<div class="modal-box offers">
    <div class="modal-title">Платна гілка</div>
    ${buttons}
  </div>`;
  modal.dataset.view = 'offers';
  modal.hidden = false;
  return new Promise((resolve) => {
    modal.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b && e.target !== modal) return;
      modal.hidden = true;
      modal.onclick = null;
      resolve(offers[b?.dataset.i]);
    };
  });
}

async function choose(choice, btn) {
  if (busy) return;
  stopRhythm();
  haptic(choice.page || choice.res ? 'light' : choice.key || choice.setProfession || choice.chance ? 'heavy' : 'medium');
  textRead(choice.page || choice.res);
  sfx(choice.page || choice.res ? 'page' : 'choice');
  if (choice.res) { // наступний рядок наслідку або вже нова сцена
    busy = true; $('dialog').classList.add('turn'); await wait(280);
    logPush({ t: $('text').textContent });
    state.res.i++;
    if (state.res.i >= state.res.lines.length) state.res = null;
    try { await show(state.sceneId, null); } finally { busy = false; $('dialog').classList.remove('turn'); }
    return;
  }
  if (choice.recap) { // нагадування: наступний кадр або одразу поточне місце
    busy = true; $('dialog').classList.add('turn'); await wait(280);
    recap.i += choice.recap;
    try { await showRecap(); } finally { busy = false; $('dialog').classList.remove('turn'); }
    return;
  }
  if (choice.page) { // перегорнути сторінку без зміни сцени
    busy = true; $('dialog').classList.add('turn'); await wait(280);
    logPush({ t: $('text').textContent });
    state.page++;
    try { await show(state.sceneId, null); } finally { busy = false; $('dialog').classList.remove('turn'); }
    return;
  }
  if (choice.back) {
    if (isReal() && await buyWithStars('undo', PRICES.undo) !== 'paid') return;
    busy = true; $('app').classList.add('leaving'); await wait(300);
    try { await stepBack(); } finally { busy = false; }
    return;
  }
  if (choice.hint) {
    if (await buyWithStars('hint', PRICES.hint) !== 'paid') return;
    state.hintShown = state.sceneId; save();
    return show(state.sceneId, null);
  }
  if (choice.premium && !state.purchases.includes(choice.premium.product)) {
    if (!isOwned(choice.premium.product)) {
      const offer = await pickOffer(choice);
      if (!offer) return;
      btn.disabled = true;
      const status = await buyWithStars(offer.product, offer.stars, offer.title);
      btn.disabled = false;
      if (status !== 'paid') return;
      [offer.product, ...offer.items].forEach(markOwned);
    }
    state.purchases.push(choice.premium.product);
  }
  busy = true;
  btn.classList.add('picked');
  $('app').classList.add('leaving');
  const scene0 = state.sceneId;
  const prev = { ...state.stats, xp: { ...state.xp } };
  const { history = [], log = [], frames = [], ...snap } = state;
  const before = JSON.stringify(snap);
  state.history = state.iron ? [] : [...history, before].slice(-30);
  markSeen(state.sceneId, choice);
  state.frames = frames.map((f, i) => (i === frames.length - 1 ? { ...f, c: choice.text } : f));
  logPush({ s: $('speaker').hidden ? '' : $('speaker').textContent, t: $('text').textContent, c: choice.text, a: currentAct, m: state.mainAct });
  const talk = choice.nextSceneId === state.sceneId && !choice.key; // запитання в розмові, після якого вертаєшся туди ж
  state.picks = [...(state.picks || []), { c: choice.text, w: talk ? 0 : choiceWeight(choice) }]; // для підсумку акту: журнал короткий, початок акту з нього випадає
  const lucky = applyChoice(choice, state);
  state.again = state.sceneId === scene0 ? scene0 : null;
  // Наслідок вибору: кілька рядків на тому ж кадрі, перш ніж нова сцена.
  const res = ((lucky ? choice.result : choice.failResult) || []).filter((r) => typeof r === 'string' || meetsRequires(r.requires, state));
  if (res.length) state.res = { lines: res, i: 0, snd, bg: currentBg, fx: fxKind, character };
  if (!lucky) setTimeout(() => hapticNote('error'), 250); // окремо від поштовху самого вибору
  await wait(450); // інші вибори гаснуть, діалог іде вниз
  try { await show(state.sceneId, prev); }
  catch (err) {
    // Сцена не відкрилась (нема зв'язку або дірка в сюжеті): вертаємо гравця до вибору, нічого не губимо.
    console.error(err);
    state = fixState({ ...JSON.parse(before), history, log, frames });
    save();
    await show(state.sceneId, null).catch(() => {});
    $('choices').prepend(note(navigator.onLine === false
      ? 'Немає зв\'язку. Перевір інтернет і спробуй ще раз.'
      : 'Ця сторінка не відкрилась. Спробуй ще раз або обери інше.', 'beta'));
  } finally { busy = false; $('app').classList.remove('leaving'); }
}

// Сторінка наслідку: той самий кадр (або свій bg/character), текст, «Далі». Останній «Далі» — у нову сцену.
async function showResult(prevStats) {
  const r = state.res;
  const line = r.lines[r.i];
  const obj = typeof line === 'object' ? line : {};
  save();
  // Кадр наслідку тримається до кінця наслідків: новий фон — нова погода (за назвою фону).
  if (obj.bg && obj.bg !== r.bg) { r.bg = obj.bg; r.fx = undefined; r.own = 'character' in obj; }
  if ('fx' in obj) r.fx = obj.fx;
  const bgChanged = setBackground(r.bg);
  if ('character' in obj) { r.character = obj.character; r.own = true; }
  setCharacter(r.character, r.own !== false);
  setFx(r.fx, r.bg);
  const shake = obj.hit && (() => hit(obj.hit));
  if (shake && !obj.sfx) shake();
  setCues(obj.sfx ? [{ k: obj.sfx, at: obj.sfxAt, hit: shake }] : [], obj.text || line, 300);
  // Рядок наслідку може змінити звук місця, музику й дату (діють і на наступних рядках; нова сцена бере своє).
  if (quiet) { // гру відкрили посеред наслідку: вертаємо звук, що грав
    const was = r.snd || { amb: state.amb ?? null, mus: moodTrack(state.sceneId, null, state.amb) };
    playAmbient(was.amb); playMusic(was.mus);
    quiet = false;
  }
  if ('ambient' in obj) { state.amb = obj.ambient; playAmbient(obj.ambient); r.snd = { ...r.snd, amb: obj.ambient }; }
  if ('ambient' in obj || 'music' in obj) {
    const mus = moodTrack(state.sceneId, null, state.amb, 'music' in obj ? obj.music : undefined);
    playMusic(mus); r.snd = { ...r.snd, mus };
  }
  save();
  if (obj.date) { state.date = obj.date; $('date').textContent = obj.date; document.body.dataset.season = seasonOf(obj.date); }
  showSpeaker(obj.speaker, obj.text || line);
  document.querySelector('.narration').dataset.voice = voiceOf(obj.speaker);
  $('text').textContent = obj.text || line;
  proseText(true);
  $('recap').hidden = true;
  framePush({ bg: r.bg, ch: r.character, own: r.own !== false, fx: fxKind, ...(r.snd || snd),
    d: state.date || '', s: obj.speaker, t: $('text').textContent, prose: true, noHud: $('stats').style.visibility === 'hidden' });
  renderStats(prevStats);
  showToasts();
  setCollapsed(false);
  $('dialog').scrollTop = 0;
  const box = $('choices');
  box.innerHTML = '';
  box.append(card({ text: 'Далі', res: true }, true, 0));
  await reveal(bgChanged, false);
}

// Лише ті загадки, на які гравець уже натрапив. На фіналі нерозгадані кажуть, де шукати наступного разу.
function riddlesHtml() {
  const all = riddlesMeta();
  const p = (s) => `<p class="${s.answer ? 'answer' : ''}">${s.text}</p>`;
  const open = all.filter((r) => mine()[r.id] || isSolved(r));
  if (!open.length) return '<p>Поки що жодної. Загадка з\'явиться тут сама, щойно ти на неї натрапиш.</p>';
  const left = all.length - open.length;
  return `<div class="riddle-list">${open.map((r) => {
    const steps = stepsIn(r, mine());
    const earlier = stepsIn(r, known).filter((s) => s.answer && !steps.includes(s));
    return `<details class="${isSolved(r) ? 'on' : ''}"><summary>${r.q}</summary>
      ${steps.map(p).join('')}
      ${earlier.length ? `<details class="earlier"><summary>Відповідь з іншого проходження</summary>${earlier.map(p).join('')}</details>` : ''}
      ${!isSolved(r) && endingsMeta()[state.sceneId] ? `<p class="lost">${r.lost}</p>` : ''}</details>`;
  }).join('')}</div>${left ? `<p class="muted">Ще не трапилося: ${left}</p>` : ''}`;
}

// Проба вібрації в Налаштуваннях: кожен дотик до рівня дає наступну.
const SAMPLES = [['train', 'стукіт коліс'], ['heart', 'серце'], ['explosion', 'вибух'], ['knock', 'стук у двері']];
let sample = -1;
function openMenu(view = 'main') {
  if (view !== 'settings') sample = -1;
  const modal = $('modal');
  const same = !modal.hidden && modal.dataset.view === view; // перемкнули налаштування: без повторної появи
  const endings = endingsMeta();
  const opened = openedEndings().filter((id) => id in endings); // старі збереження могли мати прибраний фінал
  const total = Object.keys(endings).length;
  modal.innerHTML = view === 'endings'
    ? `<div class="modal-box">
      <div class="modal-title">Фінали · ${opened.length} / ${total}</div>
      <ul class="endings-list">${Object.entries(endings).map(([id, t]) =>
        `<li class="${opened.includes(id) ? 'on' : ''}">${opened.includes(id) ? t + (realEndings().includes(id) ? ' <b class="real-star">★</b>' : '') + (ironEndings().includes(id) ? ' <b class="real-star">🔒</b>' : '') : 'Ще не відкрито'}</li>`).join('')}</ul>
      <button data-a="main">Назад</button>
    </div>`
    : view === 'riddles'
    ? `<div class="modal-box">
      <div class="modal-title">Загадки · ${solvedCount()} / ${riddlesMeta().length}</div>
      ${riddlesHtml()}
      <button data-a="main">Назад</button>
    </div>`
    : view === 'rel'
    ? `<div class="modal-box">
      <div class="modal-title">Стосунки</div>
      <ul class="endings-list rel-list">${relationsOf(state).map((r) =>
        `<li class="on"><span>${r.name}</span><b class="${r.score < 0 ? 'neg' : ''}">${r.word}</b></li>`).join('') || '<li>Поки що ти ні з ким не зблизився.</li>'}</ul>
      <button data-a="main">Назад</button>
    </div>`
    : view === 'hero'
    ? `<div class="modal-box">
      <div class="hero-card"><img id="heroImg" alt="">
        <div><b>Андрій Мельничук</b><span>${state.title || (state.profession && state.profession !== 'none' ? professionLabel(state.profession) : 'Син стрілочника')}</span><span>${state.date || ''}</span><span>Народився у вересні 1916-го, у льоху, під гарматами.</span></div></div>
      <ul class="traits">${traitsByStrength(state).filter((k) => state.known.includes(k)).map((k) => { const m = statsMeta()[k], v = state.stats[k];
        return `<li class="${v >= m.helpAt ? 'on' : ''}">${icon(k)}<span><b>${m.label} ${v}</b>${m.does}${v >= m.helpAt ? '' : ` <i>Від ${m.helpAt}.</i>`}</span></li>`; }).join('')}</ul>
      <button data-a="main">Назад</button>
    </div>`
    : view === 'mode'
    ? `<div class="modal-box">
      <div class="modal-title">Як грати?</div>
      <button data-a="mode_story" class="mode-opt"><b>Історія</b><small>Просто обираєш свій шлях. На кнопках видно, що змінить вибір, і шанси. Крок назад безкоштовний.</small></button>
      <button data-a="mode_real" class="mode-opt"><b>Реалістичний</b><small>Іспити-квізи в університеті й школі. Наслідки вибору сховані, шансів не видно. Рішення остаточні: крок назад лише за зірки. Фінали отримують ★.</small></button>
      <button data-a="iron" class="mode-opt iron ${ironPick ? 'on' : ''}"><b>${ironPick ? '🔒 ' : ''}Залізний: ${ironPick ? 'увімкнено' : 'вимкнено'}</b><small>Додається до будь-якого режиму. Одне збереження, кроку назад нема зовсім. Що обрав, те й живеш. Фінали отримують 🔒.</small></button>
      <p class="muted">З реалістичного можна перейти на історію посеред гри. Навпаки — ні.</p>
      <button data-a="${onTitleNow() ? 'close' : 'main'}">Назад</button>
    </div>`
    : view === 'easywarn'
    ? `<div class="modal-box warn">
      <div class="modal-title">⚠ Перейти на режим «Історія»?</div>
      <p><b>Повернутися до реалістичного режиму в цьому проходженні буде неможливо.</b></p>
      <p>Іспити стануть простим вибором, з'являться підказки й шанси, а фінали цього проходження вже не отримають ★.</p>
      <button data-a="toeasy" class="danger">Так, перейти назавжди</button>
      <button data-a="main" class="pay">Ні, лишаюся в реалістичному</button>
    </div>`
    : view === 'loadwarn'
    ? `<div class="modal-box warn">
      <div class="modal-title">Завантажити збереження?</div>
      <p>Зараз іде гра в режимі «${state.iron ? 'Залізний' : 'Реалістичний'}». Вона має лише одне збереження, і воно зникне назавжди.</p>
      <button data-a="get_${loadKey}" class="danger">Так, завантажити</button>
      <button data-a="saves" class="pay">Ні, лишити</button>
    </div>`
    : view === 'saves'
    ? `<div class="modal-box">
      <div class="modal-title">Збереження</div>
      <ul class="slot-list">${['auto', '1', '2', '3'].map((k) => {
        const sl = readSlots()[k];
        return `<li><div class="slot-name">${k === 'auto' ? 'Автозбереження' : 'Слот ' + k}</div><div class="slot-info">${slotLabel(sl)}</div>
          <div class="slot-btns">${k !== 'auto' && !onTitleNow() ? `<button data-a="put_${k}">${sl ? 'Перезаписати' : 'Зберегти'}</button>` : ''}${sl ? `<button data-a="get_${k}" class="pay">Завантажити</button>` : ''}</div></li>`;
      }).join('')}</ul>
      <p class="muted">Автозбереження гра робить сама на початку кожного акту.</p>
      <button data-a="${onTitleNow() ? 'close' : 'main'}">Назад</button>
    </div>`
    : view === 'log'
    ? `<div class="modal-box">
      <div class="modal-title">Журнал</div>
      <div class="log-list" id="logList">${(state.log || []).map((e) => `<div class="log-item">${e.s ? `<b>${esc(e.s)}</b>` : ''}<p>${esc(e.t)}</p>${e.c ? `<div class="log-choice">→ ${esc(e.c)}</div>` : ''}</div>`).join('') || '<p class="muted">Тут з\'являться прочитані сторінки й твої вибори.</p>'}</div>
      <button data-a="main">Назад</button>
    </div>`
    : view === 'settings'
    ? `<div class="modal-box">
      <div class="modal-title">Налаштування</div>
      <div class="set-row"><span>Розмір тексту</span><div class="seg">${FS.map((_, i) => `<button data-a="fs_${i}" class="${ui.fs === i ? 'on' : ''}" style="font-size:${12 + i * 2}px">А</button>`).join('')}</div></div>
      <div class="set-row"><span>Пауза на картинці перед текстом</span><div class="seg">${PAUSES.map(([, l], i) => `<button data-a="pause_${i}" class="${ui.pause === i ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      ${[['music', 'Музика'], ['amb', 'Звуки місця'], ['sfx', 'Ефекти']].map(([k, l]) =>
        `<label class="set-row"><span>${l}</span><input type="range" min="0" max="100" step="5" data-v="${k}" value="${Math.round(volumes()[k] * 100)}"></label>`).join('')}
      <button data-a="war">Звуки війни (вибухи, постріли, сирени): ${ui.war === false ? 'вимкнено' : 'увімкнено'}</button>
      ${openedEndings().length ? `<button data-a="ngp">Нова гра+ (позначка «нове»): ${ui.ngp === false ? 'вимкнено' : 'увімкнено'}</button>` : ''}
      <div class="set-row"><span>Вібрація</span><div class="seg">${['Без неї', 'Звичайна', 'Сильна'].map((l, i) => `<button data-a="haptic_${i}" class="${hapticLevel() === i ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      ${hapticLevel() ? `<p class="muted">${sample < 0 ? 'Торкнися рівня, щоб відчути пробу: колеса, серце, вибух, стук у двері.' : `Проба: ${SAMPLES[sample][1]}. Торкнися ще раз, буде ${SAMPLES[(sample + 1) % SAMPLES.length][1]}.`}</p>` : ''}
      ${tg?.platform === 'ios' && hapticLevel() ? '<p class="muted">Якщо телефон мовчить, відкрий на iPhone «Параметри», «Доступність», «Дотик» і ввімкни «Вібрація».</p>' : ''}
      ${isReal() ? '' : `<button data-a="hints">Підказки статів: ${hintsOff ? 'вимкнено' : 'увімкнено'}</button>`}
      <p class="set-sample">Сніг ліг на колію ще звечора, і стрілочник Мельничук довго стояв на ґанку, курив і слухав, чи не йде товарний.</p>
      <p class="muted">Спів на Великдень: парафія св. Михаїла, Вунсокет, США; запис о. Ентоні Перкінса (archive.org), ліцензія CC BY 2.5, уривок зведено з іншими звуками.</p>
      <p class="muted">Купальські пісні: село Осівка на Житомирщині, 2006 рік; запис Олега Коробова (Вікісховище), ліцензія CC BY-SA 4.0, два уривки вирівняно за гучністю.</p>
      <button data-a="${onTitleNow() ? 'close' : 'main'}">Назад</button>
    </div>`
    : view === 'bug'
    ? `<div class="modal-box">
      <div class="modal-title">Що сталося?</div>
      <textarea id="bugText" rows="5" placeholder="Напиши, що не так: помилка, незрозуміло, нудно, гарно…"></textarea>
      <p class="muted">Ми додамо, де ти зараз у грі, щоб легше знайти це місце.</p>
      <p id="bugNote" hidden></p>
      <button data-a="bugsend" class="pay">Надіслати</button>
      <button data-a="main">Назад</button>
    </div>`
    : view === 'confirm'
    ? `<div class="modal-box">
      <div class="modal-title">Почати заново?</div>
      <p>Поточне проходження зникне. Відкриті фінали лишаться.</p>
      <button data-a="restart" class="pay">Так, нова гра</button>
      <button data-a="main">Ні</button>
    </div>`
    : `<div class="modal-box">
      <div class="modal-title">Меню</div>
      <button data-a="close" class="pay">Продовжити</button>
      ${(state.history || []).length && !state.iron ? `<button data-a="back">Крок назад${isReal() ? ` · ⭐${PRICES.undo}` : ''}</button>` : ''}
      <button data-a="log">Журнал</button>
      ${isReal() || state.iron ? '' : '<button data-a="saves">Збереження</button>'}
      <button data-a="hero">Герой</button>
      <button data-a="rel">Стосунки</button>
      <button data-a="riddles">Загадки · ${solvedCount()} / ${riddlesMeta().length}</button>
      <button data-a="endings">Фінали · ${opened.length} / ${total}</button>
      <button data-a="settings">Налаштування</button>
      ${CONFIG.BETA ? '<button data-a="bug">Повідомити про помилку</button>' : ''}
      ${isReal() ? '<button data-a="easywarn">Режим: реалістичний · перейти на «Історію»</button>' : ''}
      <button data-a="home">На головний екран</button>
      <button data-a="confirm">Нова гра</button>
    </div>`;
  modal.hidden = false;
  modal.dataset.view = view;
  if (same) modal.firstElementChild.style.animation = 'none'; else modal.scrollTop = 0;
  if (view === 'hero') {
    const srcs = heroPortraits(); const img = $('heroImg');
    img.onerror = () => { srcs.shift(); if (srcs.length) img.src = srcs[0]; else img.hidden = true; };
    img.src = srcs[0];
  }
  modal.oninput = (e) => {
    const k = e.target.dataset?.v;
    if (k) setVolume(k, e.target.value / 100);
  };
  modal.onchange = (e) => { if (e.target.dataset?.v === 'sfx') sfx('choice'); };
  if (view === 'log') { const l = $('logList'); l.scrollTop = l.scrollHeight; }
  modal.onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a && e.target !== modal) return;
    sfx('click');
    if (a === 'hints') {
      hintsOff = !hintsOff;
      localStorage.setItem(HINTS_KEY, hintsOff ? '1' : '0');
      if (!onTitleNow()) show(state.sceneId, null); // перемалювати кнопки
      return openMenu('settings');
    }
    if (a === 'war') {
      ui.war = ui.war === false; applyUi();
      return openMenu('settings');
    }
    if (a === 'ngp') {
      ui.ngp = ui.ngp === false; applyUi();
      if (!onTitleNow()) show(state.sceneId, null);
      return openMenu('settings');
    }
    if (a === 'bugsend') {
      const where = [`Сцена: ${state.sceneId}`, state.date, state.title, `режим: ${state.mode}${state.iron ? '+залізний' : ''}`,
        `${CONFIG.VERSION}`, tg ? `${tg.platform} ${tg.version}` : navigator.platform].filter(Boolean).join(' · ');
      shareText(`«Станція Перевал», відгук:\n${$('bugText').value.trim() || '(без опису)'}\n\n${where}`).then((r) => {
        const n = $('bugNote');
        if (!n || r === 'shared') return;
        n.hidden = false;
        n.textContent = r === 'copied' ? 'Скопійовано. Встав це в повідомлення авторові гри.' : 'Не вдалося скопіювати. Виділи текст і скопіюй його вручну.';
      });
      return;
    }
    if (a?.startsWith('haptic_')) {
      setHapticLevel(+a.slice(7));
      sample = (sample + 1) % SAMPLES.length;
      stopRhythm(); rhythm(SAMPLES[sample][0]);
      return openMenu('settings');
    }
    if (a?.startsWith('fs_') || a?.startsWith('pause_')) {
      const [k, v] = a.split('_'); ui[k] = +v; applyUi();
      return openMenu('settings');
    }
    const onTitle = !$('title').hidden && !$('title').classList.contains('out');
    if (onTitle && (a === 'main' || (!a && e.target === modal))) { modal.hidden = true; return; }
    if (['endings', 'riddles', 'confirm', 'main', 'rel', 'hero', 'easywarn', 'saves', 'log', 'settings', 'bug'].includes(a)) return openMenu(a);
    if (a?.startsWith('put_')) { writeSlot(a.slice(4)); return openMenu('saves'); }
    if (a?.startsWith('get_')) {
      // «Залізний» і «Реалістичний» слотів не мають: завантаження стерло б їх без попередження.
      if (view !== 'loadwarn' && (state.iron || isReal()) && state.sceneId !== 'co_01') { loadKey = a.slice(4); return openMenu('loadwarn'); }
      const sl = readSlots()[a.slice(4)];
      modal.hidden = true; modal.onclick = null;
      if (onTitle) leaveTitle();
      state = fixState(JSON.parse(JSON.stringify(sl.st)));
      quiet = true;
      save(); show(state.sceneId, null, true);
      return;
    }
    if (a === 'restart') return openMenu('mode');
    if (a === 'iron') { ironPick = !ironPick; return openMenu('mode'); }
    if (!a && view === 'mode') return; // режим треба вибрати
    modal.hidden = true; modal.onclick = null;
    if (a === 'mode_story' || a === 'mode_real') {
      if (onTitle) leaveTitle();
      state = freshState(a === 'mode_real' ? 'real' : 'story');
      if (ironPick) state.iron = true;
      save(); show(state.sceneId, null, true);
    }
    if (a === 'toeasy') {
      state.mode = 'story'; state.wasReal = true; state.stats.grade = 30;
      state.flags = state.flags.filter((f) => f !== 'mode_real');
      save(); show(state.sceneId, null);
    }
    if (a === 'home') goHome();
    if (a === 'back' && !busy) paidBack();
  };
}

function renderSoundBtn() {
  const off = isMuted();
  for (const b of [$('soundBtn'), $('titleSoundBtn')]) {
    b.innerHTML = icon(off ? 'mute' : 'sound');
    b.setAttribute('aria-label', off ? 'Увімкнути звук' : 'Вимкнути звук');
    b.classList.toggle('off', off);
  }
}

function setCollapsed(on) {
  $('app').classList.toggle('collapsed', on);
  $('toggleBtn').setAttribute('aria-label', on ? 'Розгорнути діалог' : 'Згорнути діалог');
}

const VOICES = [
  ['family', /^(Мама|Батько|Тато|Ганнуся|Дід Юра)$/],
  ['friend', /Стефко|Петрусь|Ліна|Зося|Тадек|Ярина|Гольдман|Гофман|Остап|Кузьмич|Казьо|Юрко|Мар'ян|Славко|Ірена|Давид|Зенек|Вітек|Олесь|Вуйко Дмитро|Митро Кишка|Пані Ядзя|Горпина|Ваня|Ніна Кравченко|Іван Гуцуляк|Микола Пташник|Соломія|Катя|Мойше|Оксана|Попадюк/],
  ['power', /Сєдов|Гриценко|Директор|Лукасевич|Слідчий|Сабо|Ружицький|Рубцова|Капрал|Фельдфебель|Сержант|Професор|Політрук|Офіцер|Командир|Голова суду|Ад'ютант|Абрагамович|Островський|Писар|Возняк|Доцент|Асистент|Радник|Педель|Суддя|Майор|Капітан|Поручник|Хорунжий|Полковник|Комісар|Капітонов|Ріхтер|Гауптман|Вайгль/],
];
const voiceOf = (name) => (name ? (VOICES.find(([, re]) => re.test(name))?.[0] || 'other') : '');

// Шрифт тексту: CONFIG.FONT або ?font=lora (для порівняння варіантів).
const FONTS = {
  cormorant: 'Cormorant Garamond:wght@500;600;700', lora: 'Lora:ital,wght@0,400;0,500;0,600;1,400',
  ebgaramond: 'EB Garamond:ital,wght@0,400;0,500;0,600;1,400', literata: 'Literata:ital,opsz,wght@0,7..72,400;0,7..72,500;0,7..72,600;1,7..72,400',
  ptserif: 'PT Serif:ital,wght@0,400;0,700;1,400', alegreya: 'Alegreya:ital,wght@0,400;0,500;0,700;1,400', spectral: 'Spectral:ital,wght@0,400;0,500;0,600;1,400',
};
function applyTheme() {
  const q = new URLSearchParams(location.search);
  const t = q.get('theme') ?? CONFIG.THEME;
  if (t) { $('theme-css').href = `src/css/themes/${t}.css`; document.body.dataset.theme = t; }
  // Скін поверх теми: amber (тепле скло) | light (тепле й легке, менше закриває картинку).
  const s = q.get('skin') ?? CONFIG.SKIN;
  if (s) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `src/css/skins/${s}.css`; document.head.append(l); document.body.dataset.skin = s; }
  const f = q.get('font') ?? CONFIG.FONT;
  if (f && FONTS[f]) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${FONTS[f].replace(/ /g, '+')}&display=swap`;
    document.head.append(l);
    document.documentElement.style.setProperty('--read', `"${FONTS[f].split(':')[0]}", Georgia, serif`);
    document.body.dataset.font = f;
  }
}

(async function start() {
  applyTheme();
  applyUi();
  $('dialog').addEventListener('scroll', (e) => { e.target.classList.toggle('scrolled', e.target.scrollTop > 4); moreBelow(); }, { passive: true });
  new ResizeObserver(moreBelow).observe($('dialog'));
  new ResizeObserver(moreBelow).observe($('choices')); // «Далі» після міні-гри, більший шрифт
  $('more').onclick = (e) => { e.stopPropagation(); haptic(); $('dialog').scrollTo({ top: $('dialog').scrollHeight, behavior: 'smooth' }); };
  initAudio();
  setWarSounds(ui.war !== false);
  renderSoundBtn();
  $('soundBtn').onclick = $('titleSoundBtn').onclick = () => { toggleMuted(); renderSoundBtn(); sfx('click'); };
  $('menuBtn').onclick = () => { sfx('click'); openMenu(); };
  $('toggleBtn').onclick = (e) => { e.stopPropagation(); haptic(); sfx('click'); setCollapsed(!$('app').classList.contains('collapsed')); };
  // У згорнутому режимі тап по картинці повертає діалог.
  $('app').addEventListener('click', (e) => {
    if ($('app').classList.contains('collapsed') && !e.target.closest('.hud, .panel, .modal')) setCollapsed(false);
  });
  initTelegram();
  restorePurchases(); // у фоні, гру не затримує
  // Офлайн: service worker кешує код, сюжет і переглянуті картинки.
  if ('serviceWorker' in navigator && !new URLSearchParams(location.search).has('nosw')) navigator.serviceWorker.register('sw.js').catch(() => {});
  await loadManifest();
  const saved = new URLSearchParams(location.search).has('reset') ? null : load();
  state = saved ? fixState(saved) : freshState();
  if (state.mode !== 'real') state.stats.grade = 30; // старі збереження — це «Історія»
  titleScreen(saved);
})();

// Заставка: сніг над Перевалом і меню. Перший дотик заодно «будить» звук у браузері.
function titleScreen(saved) {
  const stopSnow = snow($('snow'));
  const opened = openedEndings().filter((id) => id in endingsMeta()).length;
  const total = Object.keys(endingsMeta()).length;
  const cont = saved && (saved.sceneId !== 'co_01' || saved.page > 0);
  $('titleBtns').innerHTML = (cont
    ? `<button data-t="continue" class="main">Продовжити<small>${[state.date, state.title].filter(Boolean).join(' · ')}</small></button>
       <button data-t="new">Нова гра</button>`
    : '<button data-t="new" class="main">Почати історію</button>')
    + (Object.keys(readSlots()).length ? '<button data-t="saves">Збереження</button>' : '')
    + '<button data-t="settings">Налаштування</button>'
    + (Object.keys({ ...mine(), ...known }).length ? `<button data-t="riddles">Загадки · ${solvedCount()} / ${riddlesMeta().length}</button>` : '')
    + (opened ? `<button data-t="endings">Фінали · ${opened} / ${total}</button>` : '');
  $('titleBtns').onclick = async (e) => {
    const a = e.target.closest('button')?.dataset.t;
    if (!a) return;
    sfx('click'); haptic();
    if (['endings', 'riddles', 'saves', 'settings'].includes(a)) return openMenu(a);
    if (a === 'new' && cont) return openMenu('confirm');
    if (a === 'new') return openMenu('mode');
    leaveTitle(stopSnow);
    try { await (a === 'continue' ? resume() : show(state.sceneId, null, true)); }
    catch (err) { console.error(err); state = newState(); await show(state.sceneId, null, true); }
  };
  titleScreen.stop = stopSnow;
  playMusic('audio/music_title.mp3');
}

function leaveTitle(stopSnow = titleScreen.stop) {
  $('title').classList.add('out');
  playMusic(null);
  leaveTitle.timer = setTimeout(() => { stopSnow?.(); $('title').hidden = true; }, 1300);
}

// З гри на заставку: прогрес уже збережено, «Продовжити» поверне в ту саму сцену.
async function goHome() {
  while (busy) await wait(100); // сцена ще проявляється — інакше її звук наздожене заставку
  clearTimeout(leaveTitle.timer);
  titleScreen.stop?.();
  save();
  clearCues(); cutSfx(); playAmbient(null); setFx('none'); quiet = true;
  delete document.body.dataset.season;
  $('title').hidden = false; void $('title').offsetWidth;
  $('title').classList.remove('out');
  titleScreen(state);
}

function snow(canvas) {
  const ctx = canvas.getContext('2d');
  let w, h, raf;
  const resize = () => { w = canvas.width = canvas.offsetWidth; h = canvas.height = canvas.offsetHeight; };
  resize(); addEventListener('resize', resize);
  const flakes = Array.from({ length: 90 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2.2 + .4, s: Math.random() * .6 + .25, d: Math.random() * 6.28 }));
  (function tick() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (const f of flakes) {
      f.y += f.s; f.d += .01; f.x += Math.sin(f.d) * .35;
      if (f.y > h) { f.y = -4; f.x = Math.random() * w; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.28); ctx.fill();
    }
    raf = requestAnimationFrame(tick);
  })();
  return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
}

// Портрет героя залежить від віку, фаху й того, куди його закинуло. Немає файлу — береться наступний.
function heroPortraits() {
  const id = state.sceneId || '';
  const f = new Set(state.flags || []);
  const prof = state.profession;
  const byProf = { lawyer: 'andriy_lawyer', medic: 'andriy_medic', military: 'andriy_officer', none: 'andriy_student' };
  // Посада важливіша за фах: голова суду, трибунал, червоноармієць — кожен має свій вигляд.
  const LOOKS = [
    [/Голова|Народний суддя/, 'andriy_court_head'], [/Прокурор|прокурора/, 'andriy_prosecutor'],
    [/трибунал/, 'andriy_tribunal'], [/Червоноармієць|РСЧА/, 'andriy_redarmy'], [/^Лейтенант/, 'andriy_lieutenant44'],
    [/Стрілець-доброволець|^Доброволець|Мобілізований/, 'andriy_volunteer'], [/штабу|Двійки|Командир взводу|Курсант/, 'andriy_staff'],
    [/Підпоручник-лікар|шпиталю/, 'andriy_army_doctor'], [/Полонений|Інтернований/, 'andriy_pow'],
    [/Перекладач|Секретар/, 'andriy_interpreter'], [/Залізничник|Робітник депо|станції|Кочегар|Машиніст/, 'andriy_railway'], [/Сотенний|Хорунжий|Підпільник/, 'andriy_forest'],
    [/^Провідник/, 'andriy_evader'],
  ];
  const look = LOOKS.find(([re]) => re.test(state.title || ''));
  let list;
  if (/^(pr_|a0_)/.test(id)) list = ['andriy_kid'];
  else if (id.startsWith('a1_')) list = ['andriy_gymnasist', 'andriy_student'];
  else if (id.startsWith('a2_')) list = [byProf[prof]];
  else {
    list = [];
    if (/^a6_(germany|dp|dead_germany|end_dp)/.test(id)) list.push('andriy_ost');
    if (f.has('forest44') || f.has('in_upa43')) list.push('andriy_forest');
    if (f.has('front44')) list.push('andriy_soldier');
    if (prof === 'none') list.push('andriy_evader');
    list.push(byProf[prof]);
  }
  if (look && !/^(pr_|a0_|a1_)/.test(id)) list.unshift(look[1]);
  return [...list, 'andriy_student'].filter(Boolean).map((n) => `${CONFIG.ASSET_PATH}characters/${n}.webp`);
}

// Пора року з дати сцени — від неї колір інтерфейсу (скін light).
function seasonOf(date = '') {
  if (/Зима|Грудень|Січень|Лютий|Різдво|Святвечір|Новий рік/.test(date)) return 'winter';
  if (/Осінь|Вересень|Жовтень|Листопад/.test(date)) return 'autumn';
  if (/Весна|Літо|Березень|Квітень|Травень|Червень|Липень|Серпень|Великдень/.test(date)) return 'summer';
  return 'autumn';
}
