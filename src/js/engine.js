import { CONFIG } from './config.js';

let manifest;
const acts = {}; // file -> {id: scene}
const titles = {}; // file -> назва акту

export async function loadManifest() {
  manifest = await (await fetch(CONFIG.DATA_PATH + 'manifest.json')).json();
  return manifest;
}

function actFor(id) {
  const act = manifest.acts.find((a) => id.startsWith(a.prefix));
  if (!act) throw new Error(`Немає акту для сцени ${id}`);
  return act;
}

/** Назва акту; доступна після getScene(id). */
export const actTitle = (id) => titles[actFor(id).file] || '';

/** Лінива підвантажка: файл акту вантажиться лише коли потрібна його сцена. */
export async function getScene(id) {
  const act = actFor(id);
  if (!acts[act.file]) {
    const data = await (await fetch(CONFIG.DATA_PATH + act.file)).json();
    acts[act.file] = Object.fromEntries(data.scenes.map((s) => [s.id, s]));
    titles[act.file] = data.title;
  }
  const scene = acts[act.file][id];
  if (!scene) throw new Error(`Сцену ${id} не знайдено`);
  return scene;
}

export function newState() {
  const stats = {};
  for (const [k, v] of Object.entries(manifest.stats)) stats[k] = v.start ?? 0;
  return { sceneId: manifest.start, stats, profession: 'none', title: '', flags: [], purchases: [] };
}

export function meetsRequires(req, st) {
  if (!req) return true;
  return Object.entries(req).every(([k, v]) => {
    if (k === 'profession') return [].concat(v).includes(st.profession);
    if (k === 'flags') return v.every((f) => st.flags.includes(f));
    if (k === 'notFlags') return !v.some((f) => st.flags.includes(f));
    return (st.stats[k] ?? 0) >= v;
  });
}

/** Вибори з умовою на прапорці — таємні: якщо умова не виконана, їх не видно взагалі. */
export function isHidden(choice, st) {
  const r = choice.requires;
  if (!r || (!r.flags && !r.notFlags)) return false;
  return !meetsRequires({ flags: r.flags || [], notFlags: r.notFlags || [] }, st);
}

export function applyChoice(choice, st) {
  const [min, max] = manifest.statRange;
  for (const [k, d] of Object.entries(choice.effects || {})) {
    st.stats[k] = Math.min(max, Math.max(min, (st.stats[k] ?? 0) + d));
  }
  if (choice.setProfession) st.profession = choice.setProfession;
  if (choice.setTitle !== undefined) st.title = choice.setTitle; // посада: «Суддя», «Поручник»…
  for (const f of choice.setFlags || []) if (!st.flags.includes(f)) st.flags.push(f);
  st.sceneId = choice.nextSceneId;
}

/** Підказки на кнопці: ефекти [{stat, delta}] і умови [{stat, value} | {profession: [..]}]. Приховані flags не показуються. */
export function choiceHints(choice) {
  const fx = Object.entries(choice.effects || {}).map(([stat, delta]) => ({ stat, delta }));
  const req = Object.entries(choice.requires || {})
    .filter(([k]) => k !== 'flags' && k !== 'notFlags')
    .map(([k, v]) => (k === 'profession'
      ? { profession: [].concat(v).map((p) => manifest.professions[p]) }
      : { stat: k, value: v }));
  return { fx, req };
}

export const professionLabel = (p) => manifest.professions[p] ?? p;
export const statsMeta = () => manifest.stats;
