import { CONFIG } from './config.js';
import { paidContent } from './tg.js';

let manifest;
let riddles = [];
const acts = {}; // file -> {id: scene}
const titles = {}; // file -> назва акту
const epigraphs = {}; // file -> епіграф заставки

export async function loadManifest() {
  [manifest, riddles] = await Promise.all([
    fetch(CONFIG.DATA_PATH + 'manifest.json').then((r) => r.json()),
    fetch(CONFIG.DATA_PATH + 'riddles.json').then((r) => r.json()).catch(() => []), // без загадок гра йде далі
  ]);
  return manifest;
}

function actFor(id) {
  const act = manifest.acts.find((a) => id.startsWith(a.prefix));
  if (!act) throw new Error(`Немає акту для сцени ${id}`);
  return act;
}

/** Номер акту сцени за порядком у manifest. */
export const actIndex = (id) => manifest.acts.indexOf(actFor(id));

// Платна гілка — свій «акт» із власною назвою й епіграфом (поля title/epigraph у файлі товару).
const actKey = (id) => (id.startsWith('pd:') ? id.split(':', 2).join(':') : actFor(id).file);

/** Назва акту; доступна після getScene(id). */
export const actTitle = (id) => titles[actKey(id)] || '';
export const actEpigraph = (id) => epigraphs[actKey(id)] || '';

/** Лінива підвантажка: файл акту вантажиться лише коли потрібна його сцена. */
export async function getScene(id) {
  if (id.startsWith('pd:')) return paidScene(id);
  const act = actFor(id);
  if (!acts[act.file]) {
    const data = await (await fetch(CONFIG.DATA_PATH + act.file)).json();
    acts[act.file] = Object.fromEntries(data.scenes.map((s) => [s.id, s]));
    titles[act.file] = data.title;
    epigraphs[act.file] = data.epigraph || '';
  }
  const scene = acts[act.file][id];
  if (!scene) throw new Error(`Сцену ${id} не знайдено`);
  return scene;
}

// Платні гілки живуть на сервері (приватний репо), id сцен 'pd:<товар>:<назва>'.
const paid = {}; // товар -> {id: scene}
async function paidScene(id) {
  const product = id.split(':')[1];
  if (!paid[product]) {
    // ?paiddev — локальна перевірка: файл з приватного репо, покладений у paid-dev/ (не комітиться).
    const data = (await paidContent(product)) || (new URLSearchParams(location.search).has('paiddev')
      ? await fetch(`paid-dev/${product}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null);
    if (data?.scenes) {
      paid[product] = Object.fromEntries(data.scenes.map((s) => [s.id, s]));
      titles['pd:' + product] = data.title || '';
      epigraphs['pd:' + product] = data.epigraph || '';
    }
  }
  // Не куплено, сервер недоступний або гілка ще пишеться — показуємо «Далі буде».
  return paid[product]?.[id] || { id, text: 'Продовження у роботі.', choices: [] };
}

export function newState() {
  const stats = {};
  for (const [k, v] of Object.entries(manifest.stats)) stats[k] = v.start ?? 0;
  return { sceneId: manifest.start, stats, xp: xpFrom(stats), used: {}, profession: 'none', title: '', flags: [], purchases: [], currency: manifest.currency, known: [], riddles: {}, page: 0 };
}

/** Старі збереження: дописати стати й валюту, яких тоді ще не було. */
export function fixState(st) {
  const fresh = newState();
  st.stats = { ...fresh.stats, ...st.stats };
  st.xp = st.xp || xpFrom(st.stats); // риси тоді росли по одному очку: рівень лишаємо, далі росте за новими правилами
  st.used = st.used || {};
  st.currency = st.currency || fresh.currency;
  st.known = st.known || Object.keys(fresh.stats); // старі збереження бачать усе одразу
  st.page = st.page || 0;
  return st;
}

// Чотири риси ростуть дедалі повільніше: st.xp збирає сирі очки з effects, а st.stats тримає рівень 1–10.
// manifest.growth[i] — скільки очок треба для рівня i + 1.
const TRAITS = ['resilience', 'influence', 'humanity', 'wits'];
export const isTrait = (k) => TRAITS.includes(k);
// Своя шкала риси — stats.<риса>.growth (Вплив росте швидше: нагод для нього в сюжеті менше).
const growthOf = (k) => manifest.stats[k]?.growth || manifest.growth;
const levelOf = (k, xp) => growthOf(k).filter((need) => xp >= need).length;
const stepOf = (k, level) => (growthOf(k)[level] ?? growthOf(k)[level - 1]) - growthOf(k)[level - 1] || 10;
function xpFrom(stats) {
  return Object.fromEntries(TRAITS.map((k) => [k, growthOf(k)[Math.max(0, Math.min(10, stats[k]) - 1)]]));
}
function addTrait(st, k, d) {
  const top = growthOf(k).at(-1);
  if (d > 0) st.xp[k] = Math.min(top, st.xp[k] + d);
  // Втратити легше, ніж набути: кожен мінус забирає третину рівня.
  for (; d < 0; d++) st.xp[k] = Math.max(0, st.xp[k] - Math.max(1, stepOf(k, levelOf(k, st.xp[k])) / 3));
  st.stats[k] = levelOf(k, st.xp[k]);
}
/** Скільки пройдено до наступного рівня, 0..1. */
export function traitProgress(st, k) {
  const lv = levelOf(k, st.xp[k]);
  return lv >= 10 ? 1 : (st.xp[k] - growthOf(k)[lv - 1]) / stepOf(k, lv);
}
/** Риси від найсильнішої до найслабшої. */
export const traitsByStrength = (st) => [...TRAITS].sort((a, b) => st.stats[b] - st.stats[a] || traitProgress(st, b) - traitProgress(st, a));

/** Новий акт: риси знов можуть виручити, а герой за проміжок між актами трохи оклигав. */
export function enterAct(st, id) {
  if (id.startsWith('pd:')) return;
  const n = manifest.acts.indexOf(actFor(id));
  if (n <= (st.actNo ?? -1)) return;
  st.actNo = n;
  st.used = {};
  st.stats.health = Math.max(4, st.stats.health);
}

/** Риса спрацювала сама: рахуємо, скільки разів за акт, і кажемо про це гравцеві. */
function helped(st, k, note = 'help') {
  st.used[k] = (st.used[k] || 0) + 1;
  st.notices.push({ stat: k, text: manifest.stats[k][note] });
}

/** Межі стату: свої min/max з manifest або загальний statRange. */
function limits(k) {
  const [min, max] = manifest.statRange;
  const m = manifest.stats[k] || {};
  return [m.min ?? min, m.max ?? max];
}

/** Вибір доступний: виконані умови і вистачає грошей на витрату. */
export function canChoose(choice, st) {
  const cost = -(choice.effects?.money ?? 0);
  return meetsRequires(choice.requires, st) && (cost <= 0 || st.stats.money >= cost);
}

/** Сцена може одразу перекинути далі, якщо виконано умову (напр. підозра ≥ 8 → арешт). */
export function redirectOf(scene, st) {
  return (scene.redirect || []).find((r) => meetsRequires(r.requires, st));
}

export function meetsRequires(req, st) {
  if (!req) return true;
  return Object.entries(req).every(([k, v]) => {
    if (k === 'profession') return [].concat(v).includes(st.profession);
    if (k === 'flags') return v.every((f) => st.flags.includes(f));
    if (k === 'notFlags') return !v.some((f) => st.flags.includes(f));
    if (k === 'top') return traitsByStrength(st)[0] === v;
    if (k === 'maxSuspicion') return st.stats.suspicion <= v;
    if (k === 'maxHealth') return st.stats.health <= v; // сторінки про виснаженого героя
    return (st.stats[k] ?? 0) >= v;
  });
}

/** Посада на вході в сцену: рядок або [{requires?, text}] — перше правило, що підходить. */
export function applyTitle(scene, st) {
  if (!scene.title) return;
  const rule = [].concat(scene.title).find((r) => typeof r === 'string' || meetsRequires(r.requires, st));
  if (rule) st.title = rule.text || rule;
}

/** Нагадування після повернення: кадри від початку попередньої картинки до поточного місця (його ключ — key). */
export function recapOf(frames, key) {
  const past = [...frames];
  let bg = null;
  if (past.length && past[past.length - 1].k === key) ({ bg } = past.pop());
  let from = past.length;
  while (from && past[from - 1].bg === bg) from--; // те, що вже прочитано на поточній картинці
  if (!from) return past.slice(-4); // іншої картинки в пам'яті нема
  const prev = past[from - 1].bg;
  const end = from;
  while (from && past[from - 1].bg === prev) from--;
  return past.slice(Math.max(from, end - 4)); // з попередньої картинки — щонайбільше чотири останні тексти
}

/** Вибори з умовою на прапорці — таємні: якщо умова не виконана, їх не видно взагалі. */
export function isHidden(choice, st) {
  const r = choice.requires;
  if (!r) return false;
  if (choice.hideLocked) return !meetsRequires(r, st); // вибір не для цієї лінії — не показувати навіть замкненим
  if (!r.flags && !r.notFlags) return false;
  return !meetsRequires({ flags: r.flags || [], notFlags: r.notFlags || [] }, st);
}

/** Шанс успіху 0..1: base + бонуси за стати (за кожне очко) і за прапорці (вишкіл тощо). */
export function chanceOf(choice, st) {
  const c = choice.chance;
  if (!c) return 1;
  let p = c.base;
  for (const [k, per] of Object.entries(c.bonus || {})) p += (st.stats[k] ?? 0) * per;
  for (const [f, add] of Object.entries(c.bonusFlags || {})) if (st.flags.includes(f)) p += add;
  const h = st.stats.health ?? 5;
  p += h < 5 ? (h - 5) * 0.03 : (h - 5) * 0.02; // виснажений: −3% за очко нижче 5, міцний: +2% за очко вище
  return Math.min(0.95, Math.max(0.3, p));
}

export function applyChoice(choice, st) {
  st.notices = [];
  const p = chanceOf(choice, st); // рахуємо до зміни статів
  let lucky = Math.random() < p;
  // Людяність: раз на акт невдачу перекидаємо, бо поруч той, кому герой колись допоміг.
  if (!lucky && st.stats.humanity >= 6 && !st.used.humanity && Math.random() < p) { lucky = true; helped(st, 'humanity'); }
  // Провал кидка може мати свої наслідки: failEffects / failFlags замість effects / setFlags.
  const effects = (!lucky && choice.failEffects) || choice.effects || {};
  const flags = (!lucky && choice.failFlags) || choice.setFlags || [];
  const { resilience, wits } = st.stats;
  for (let [k, d] of Object.entries(effects)) {
    if (isTrait(k)) { addTrait(st, k, d); continue; }
    // Стійкість бере на себе втрату здоров'я: від 5 раз на акт, від 8 двічі.
    if (k === 'health' && d < 0 && (st.used.resilience || 0) < (resilience >= 8 ? 2 : resilience >= 5 ? 1 : 0)) { helped(st, 'resilience'); continue; }
    if (k === 'suspicion' && d >= 2 && wits >= 6) { d--; if (!st.used.wits) helped(st, 'wits'); }
    const [min, max] = limits(k);
    st.stats[k] = Math.min(max, Math.max(min, (st.stats[k] ?? 0) + d));
  }
  // Здоров'я саме не вбиває: смерть буває лише сюжетна (кидок chance). Але кволому гірше в кожному кидку.
  if (st.stats.health < 1) st.stats.health = 1;
  if (choice.currency && st.currency !== choice.currency.name) { // нова влада — нові гроші за поганим курсом (лише раз)
    const old = st.stats.money;
    st.stats.money = Math.floor(old * choice.currency.rate);
    if (old && st.known.includes('money')) {
      st.notices.push({ stat: 'money', text: manifest.stats.money.changed.replace('{old}', `${old} ${st.currency}`).replace('{new}', `${st.stats.money} ${choice.currency.name}`) });
    }
    st.currency = choice.currency.name;
    if (st.stats.suspicion > 1) { st.stats.suspicion = Math.floor(st.stats.suspicion / 2); st.notices.push({ stat: 'suspicion', text: manifest.stats.suspicion.reset }); }
  }
  // Вплив: раз на акт, перш ніж прийдуть з арештом, хтось замовляє за героя слово.
  if (st.stats.suspicion >= 8 && st.stats.influence >= 6 && !st.used.influence) { st.stats.suspicion = 6; helped(st, 'influence'); }
  if (choice.setProfession) st.profession = choice.setProfession;
  if (choice.setTitle !== undefined) st.title = choice.setTitle; // посада: «Суддя», «Поручник»…
  for (const f of flags) if (!st.flags.includes(f)) st.flags.push(f);
  // Стат з'являється на панелі, щойно вперше змінився: гра знайомить з ними поступово.
  st.revealed = Object.keys(effects).filter((k) => !st.known.includes(k) && manifest.stats[k]?.hud !== false);
  st.known.push(...st.revealed);
  st.page = 0;
  st.sceneId = lucky ? choice.nextSceneId : choice.chance.fail;
  return lucky;
}

/** Підказки на кнопці: ефекти [{stat, delta}] і умови [{stat, value} | {profession: [..]}]. Приховані flags не показуються. */
export function choiceHints(choice) {
  const fx = Object.entries(choice.effects || {}).map(([stat, delta]) => ({ stat, delta }));
  const req = Object.entries(choice.requires || {})
    .filter(([k]) => k !== 'flags' && k !== 'notFlags' && k !== 'top')
    .map(([k, v]) => (k === 'profession'
      ? { profession: [].concat(v).map((p) => manifest.professions[p]) }
      : { stat: k, value: v }));
  return { fx, req };
}

export const professionLabel = (p) => manifest.professions[p] ?? p;
export const statsMeta = () => manifest.stats;
export const endingsMeta = () => manifest.endings || {};
/** Набори платних гілок: за фахом героя і all — уся гра. */
export const paidSets = () => manifest.sets;
export const isDeadEnding = (id) => (manifest.deadEndings || []).includes(id);
export const endingHints = () => manifest.endingHints || {};

/** Меню «Загадки» (riddles.json). Крок загадки: зачіпка або відповідь (answer), яку гравець щойно прочитав. */
export const riddlesMeta = () => riddles;
export const stepScenes = (s) => [s.at || []].flat();
export const stepKey = (s) => [...stepScenes(s).slice(0, 1), ...(s.requires?.flags || [])].join('+');
export const stepMet = (s, sceneId, st) => (!s.at || stepScenes(s).includes(sceneId)) && meetsRequires(s.requires, st);
// Фони, де вже намальовані люди: портрет поверх них дублює обличчя — не показуємо.
const bgName = (bg) => (bg || '').split('/').pop().replace(/\.\w+$/, '');
export const isCrowdBg = (bg) => (manifest.crowdBg || []).includes(bgName(bg));
/** З якого боку фону вільно для портрета; null — ніде: людина там уже намальована або закрила б головне. */
export const portraitSide = (bg) => (manifest.portraitHide || []).includes(bgName(bg)) ? null : (manifest.portraitRight || []).includes(bgName(bg)) ? 'right' : 'left';
const relationsMeta = () => manifest.relations || {};

const isDead = (r, st) => [r.dead || []].flat().some((f) => st.flags.includes(f));

/** Хто з людей помітить цей вибір: [{name, delta}] за прапорцями з manifest.relations. */
export function choiceRelations(choice, st) {
  return Object.values(relationsMeta()).filter((r) => !isDead(r, st)).map((r) => ({
    name: r.name,
    delta: (choice.setFlags || []).reduce((s, f) => s + (r.flags[f] || 0), 0),
  })).filter((r) => r.delta);
}

/** Вага вибору для підсумку акту: поворот сюжету (`key` у сцені) > фах > люди, ризик, посада. */
export function choiceWeight(c) {
  if (c.text === 'Далі') return 0; // перехід, а не рішення
  const people = Object.values(relationsMeta()).reduce((s, r) => s + (c.setFlags || []).reduce((a, f) => a + Math.abs(r.flags[f] || 0), 0), 0);
  return (c.key ? 20 : 0) + (c.setProfession ? 20 : 0) + (c.setTitle ? 4 : 0) + (c.chance ? 3 : 0) + (c.setFlags?.length ? 2 : 0) + Math.min(people, 4)
    + Object.values(c.effects || {}).filter((v) => Math.abs(v) > 1).length;
}

/** Стосунки для меню: лише люди, з якими вже щось сталося. */
export function relationsOf(st) {
  const flags = st.flags || [];
  return Object.values(relationsMeta()).filter((r) => flags.some((f) => f in r.flags)).map((r) => {
    const score = flags.reduce((s, f) => s + (r.flags[f] || 0), 0);
    let word = score <= -3 ? 'Ворожнеча' : score < 0 ? 'Холодно' : score <= 2 ? (r.kin ? 'Рідні' : 'Знайомі') : score <= 4 ? 'Близькі' : r.kin ? 'Найрідніші' : 'Нерозлучні';
    if (r.love && flags.includes(r.love) && score > 0) word = 'Кохання';
    if (isDead(r, st)) word = 'Загинув';
    return { name: r.name, score, word };
  });
}
