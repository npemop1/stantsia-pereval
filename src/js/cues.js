import { sfx, preloadSfx, SONGS } from './audio.js';
import { cueAt } from './sfx-words.js';

// Сюжетний звук чекає, поки гравець дочитає до свого місця в тексті.
// Темп читання в кожного свій: гра міряє, за скільки гравець гортає сторінки з «Далі».
const PACE_KEY = 'pereval_pace_v1';
const START = 400;   // мс: поки око знайде перший рядок
const GAP = 1600;    // мс між двома звуками, щоб не злипалися
let pace = Number(localStorage.getItem(PACE_KEY)) || 18; // знаків за секунду

let text = '';
let shownAt = 0;     // коли з'явився текст; 0 — ще лише картинка
let lastAt = -GAP;
let waiting = [];    // звуки, прив'язані до слів: { k, pos, hit, due, timer }
let timers = [];     // звуки картинки

const now = () => performance.now();
function play(cue) {
  if (document.hidden) return;
  lastAt = now();
  sfx(cue.k);
  cue.hit?.();
}

export function clearCues() {
  [...timers, ...waiting.map((c) => c.timer)].forEach(clearTimeout);
  timers = []; waiting = []; shownAt = 0; text = '';
}

/** Нова сторінка. cues: [{ k, at?, hit? }] — звук, після яких слів грати, трус чи спалах разом із ним. */
export function setCues(cues, newText, delay = 700) {
  clearCues();
  text = newText;
  let t = Math.max(now() + delay, lastAt + GAP);
  for (const c of cues) {
    const pos = cueAt(c.k, text, c.at);
    if (pos === null) { timers.push(setTimeout(play, t - now(), c)); t += GAP; }
    else { preloadSfx(c.k); waiting.push({ ...c, pos }); }
  }
}

/** Текст з'явився на екрані: від цієї миті рахуємо читання. */
export function textShown() {
  shownAt = now();
  let free = Math.max(shownAt, lastAt + GAP);
  for (const c of waiting.sort((a, b) => a.pos - b.pos)) {
    c.due = Math.max(shownAt + START + (c.pos / pace) * 1000, free);
    free = c.due + GAP;
    c.timer = setTimeout(() => { waiting = waiting.filter((x) => x !== c); play(c); }, c.due - shownAt);
  }
}

/** Гравець натиснув кнопку. onlyNext — на сторінці було саме «Далі»: за нею видно темп читання. */
export function textRead(onlyNext) {
  if (!shownAt) return clearCues();
  const t = now(), read = t - shownAt - START, length = text.length;
  // Читав швидше, ніж ми гадали: звук грає на перегортанні (крім співу: він довгий і зайшов би в нову сцену).
  // Проклацав не читаючи — не грає зовсім.
  const late = waiting.find((c) => !SONGS.has(c.k) && read > (c.due - shownAt) / 2);
  clearCues();
  if (late) play({ k: late.k });
  const v = length / (read / 1000);
  // Відійшов від телефона або проклацав — не рахуємо. Темп понад 45 задає лише qa-walk, його не чіпаємо.
  if (onlyNext && length > 80 && v > 8 && v < 45 && pace <= 45) {
    pace += (v - pace) * 0.3;
    localStorage.setItem(PACE_KEY, pace.toFixed(1));
  }
}
