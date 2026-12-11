import { CONFIG } from './config.js';

// Web Audio, а не <audio>: на iOS у <audio> не змінюється гучність (немає плавних переходів),
// а loop дає чутну паузу на стику.
const MUTE_KEY = 'pereval_muted';
const FADE = 1.5;          // сек, перехід між ембієнтами
const AMBIENT_VOL = 0.5;
const SFX_VOL = 0.7;
const SFX = { click: 'audio/sfx_click.mp3', choice: 'audio/sfx_choice.mp3', page: 'audio/sfx_page.mp3', reveal: 'audio/sfx_reveal.mp3', ending: 'audio/sfx_ending.mp3', chapter: 'audio/sfx_chapter.mp3', cry: 'audio/sfx_cry.mp3' };

let ctx = null;
let master = null;
let ambient = null;        // { path, src?, gain? }
let wanted;                // ембієнт, запитаний ще до першого дотику
let muted = localStorage.getItem(MUTE_KEY) === '1';
const buffers = new Map(); // url -> Promise<AudioBuffer | null>

function load(path) {
  const url = CONFIG.ASSET_PATH + path;
  if (!buffers.has(url)) {
    buffers.set(url, fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => null)); // файлу ще немає — просто тиша
  }
  return buffers.get(url);
}

// Браузери (і Telegram WebView) дозволяють звук лише після жесту користувача.
function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
    Object.values(SFX).forEach(load);
    if (wanted) playAmbient(wanted);
  }
  if (ctx.state !== 'running' && !document.hidden) resume();
}

const pause = () => ctx?.suspend();

// Після згортання iOS/Telegram часто лишає контекст «interrupted» назавжди.
// Тоді будуємо його заново (буфери вже декодовані — береться з кешу) і знову вмикаємо ембієнт.
function resume() {
  if (!ctx || document.hidden) return;
  ctx.resume().catch(() => {});
  setTimeout(() => {
    if (!ctx || document.hidden || ctx.state === 'running') return;
    const path = ambient?.path ?? wanted;
    try { ctx.close(); } catch {}
    ctx = null; ambient = null; buffers.clear();
    wanted = path;
    unlock(); // спрацює одразу або на наступному дотику
  }, 400);
}

export function initAudio() {
  for (const ev of ['pointerdown', 'touchend', 'keydown']) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
  window.addEventListener('pageshow', resume);
  window.addEventListener('focus', resume);
  // Telegram 8.0+: міні-апку згорнули / повернули.
  const tg = window.Telegram?.WebApp;
  tg?.onEvent?.('deactivated', pause);
  tg?.onEvent?.('activated', resume);
}

function fadeOut(track) {
  if (!track?.src) return;
  const t = ctx.currentTime;
  track.gain.gain.cancelScheduledValues(t);
  track.gain.gain.setValueAtTime(track.gain.gain.value, t);
  track.gain.gain.linearRampToValueAtTime(0, t + FADE);
  track.src.stop(t + FADE + 0.05);
}

// MP3-кодер додає тишу на початку й у кінці — без обрізання цикл «клацає» на стику.
function trimSilence(buf) {
  const d = buf.getChannelData(0);
  const max = Math.min(d.length >> 2, buf.sampleRate / 2);
  let a = 0;
  let b = d.length - 1;
  while (a < max && Math.abs(d[a]) < 1e-4) a++;
  while (d.length - 1 - b < max && Math.abs(d[b]) < 1e-4) b--;
  return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
}

/** path: 'audio/x.mp3' — грати; null — тиша; undefined — лишити поточний. */
export async function playAmbient(path) {
  if (path === undefined) return;
  wanted = path;
  if (!ctx || ambient?.path === path) return;
  fadeOut(ambient);
  ambient = path ? { path } : null;
  if (!path) return;

  const buf = await load(path);
  if (!buf || ambient?.path !== path) return; // поки вантажили, сцена вже інша
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  [src.loopStart, src.loopEnd] = trimSilence(buf);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(AMBIENT_VOL, ctx.currentTime + FADE);
  src.connect(gain).connect(master);
  src.start(0, src.loopStart);
  Object.assign(ambient, { src, gain });
}

export async function sfx(name) {
  if (!ctx || muted || !SFX[name]) return;
  const buf = await load(SFX[name]);
  if (!buf) return;
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = SFX_VOL;
  src.buffer = buf;
  src.connect(gain).connect(master);
  src.start();
}

export const isMuted = () => muted;

export function toggleMuted() {
  muted = !muted;
  localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.08);
  return muted;
}
