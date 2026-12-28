import { hapticLevel, impact } from './tg.js';

// Ритм вібрації для подій: [мс від початку звуку, сила]. Час знято зі справжніх файлів audio/sfx_<ключ>.mp3:
// замінив звук — звір удари. Сила: soft — глухо, rigid — різко, light/medium/heavy — від легкого до сильного.
const every = (step, n, type, from = 0) => Array.from({ length: n }, (_, i) => [from + i * step, type]);
const RHYTHMS = {
  // Колесо проходить стик рейок: та-дам… та-дам…, далі тихіше.
  train: [[300, 'medium'], [450, 'rigid'], [1250, 'medium'], [1400, 'rigid'], [2200, 'medium'], [2350, 'rigid'], [3150, 'soft'], [3300, 'soft'], [4100, 'light'], [4250, 'light']],
  clank: [[0, 'rigid'], [550, 'light']],
  // Війна
  explosion: [[0, 'heavy'], [90, 'heavy'], [200, 'heavy'], [380, 'medium'], [600, 'medium'], [900, 'soft'], [1250, 'soft'], [1650, 'light']],
  cannon: [[50, 'heavy'], [150, 'heavy'], [350, 'soft'], [600, 'soft'], [900, 'light']],
  mortar: [[1400, 'heavy'], [1500, 'heavy'], [1700, 'soft'], [1950, 'light']],
  katyusha: every(350, 10, 'heavy', 200),
  shot: [[0, 'heavy'], [110, 'light']],
  volley: [[200, 'heavy'], [290, 'rigid'], [380, 'heavy'], [600, 'soft']],
  mg: [0, 100, 200, 450, 550, 650, 800, 900, 1000].map((t) => [t, 'rigid']),
  bullets: [150, 550, 800, 1200].map((t) => [t, 'rigid']),
  tank: every(130, 16, 'soft', 100),
  // Двері, удари
  knock: [[0, 'medium'], [200, 'medium'], [450, 'heavy']],
  door_cell: [[1150, 'heavy'], [1300, 'medium'], [1600, 'light']],
  door_slam: [[150, 'heavy'], [260, 'light']],
  axe: [[0, 'heavy'], [1650, 'heavy'], [2800, 'medium']],
  lash: [750, 1900, 3300, 4300, 5750, 6900].map((t) => [t, 'rigid']),
  // Кроки, час, зв'язок
  boots: [200, 950, 1600, 2200, 3000, 3650].map((t) => [t, 'soft']),
  horse: [1600, 2000, 2600, 3150, 3700].flatMap((t) => [[t, 'light'], [t + 130, 'light']]),
  clock: [0, 1000, 2000, 3000, 4000].map((t) => [t, 'light']),
  telegraph: [0, 150, 400, 550, 650, 850, 1100, 1300, 1400, 1650].map((t) => [t, 'light']),
  bell: [[50, 'medium'], [350, 'soft'], [700, 'light']],
  // Без звуку
  shake: [[0, 'heavy'], [90, 'medium'], [200, 'heavy'], [330, 'light']],
  heart: [0, 900, 1750, 2550].flatMap((t) => [[t, 'medium'], [t + 170, 'soft']]), // тук-тук, трохи частішає
};
const STRONGER = { light: 'medium', soft: 'medium', medium: 'heavy', rigid: 'heavy', heavy: 'heavy' };

let timers = [];
let until = 0; // коли скінчиться те, що вже грає
export function stopRhythm() { timers.forEach(clearTimeout); timers = []; until = 0; }

/** Відбити ритм події. yieldTo — не перебивати ритм, що вже йде (трус екрана разом із вибухом). */
export function rhythm(name, yieldTo = false) {
  const beats = RHYTHMS[name];
  if (!beats || !hapticLevel() || (yieldTo && performance.now() < until)) return;
  stopRhythm();
  until = performance.now() + beats.at(-1)[0];
  const strong = hapticLevel() === 2;
  timers = beats.map(([ms, type]) => setTimeout(() => document.hidden || impact(strong ? STRONGER[type] : type), ms));
}
