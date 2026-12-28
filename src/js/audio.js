import { CONFIG } from './config.js';
import { rhythm } from './rhythm.js';

// Web Audio, а не <audio>: на iOS у <audio> не змінюється гучність (немає плавних переходів),
// а loop дає чутну паузу на стику.
const MUTE_KEY = 'pereval_muted';
const FADE = 1.5;          // сек, перехід між ембієнтами
const AMBIENT_VOL = 0.35;
const AMB_HOLD = 7;        // сек: на вході в сцену звук місця повний, далі стишується до AMB_BED — не заважає читати
const AMB_BED = 0.1;       // тихий фон до кінця сцени (рішення користувача 19.12: не глушити до нуля)
const SFX_VOL = 0.45;
const SFX_GAP = 1.5;       // сек: сюжетні звуки не налазять один на одного
const MOOD_VOL = 0.35;     // музика настрою тиха, фоном під читання
const TITLE_VOL = 0.6;     // тема заставки трохи гучніша, але без провалу після «Почати»
const SFX = { click: 'audio/sfx_click.mp3', choice: 'audio/sfx_choice.mp3', page: 'audio/sfx_page.mp3', reveal: 'audio/sfx_reveal.mp3', ending: 'audio/sfx_ending.mp3', chapter: 'audio/sfx_chapter.mp3', cry: 'audio/sfx_cry.mp3',
  whistle: 'audio/sfx_whistle.mp3', siren: 'audio/sfx_siren.mp3', bell: 'audio/sfx_bell.mp3',
  clank: 'audio/sfx_clank.mp3', cry_church: 'audio/sfx_cry_church.mp3', carol: 'audio/sfx_carol.mp3' };
// Решта звуків: ключ = файл audio/sfx_<ключ>.mp3 (поки файлу нема — просто тиша).
['flag', 'rooster', 'explosion', 'shot', 'mg', 'cannon', 'plane', 'tank', 'engine', 'thunder', 'knock', 'dogs', 'applause', 'whisper', 'laugh', 'crowd', 'glass',
  'train', 'brakes', 'sleigh', 'horse', 'trembita', 'accordion', 'violin', 'orchestra', 'gramophone', 'radio', 'typewriter', 'telegraph', 'phone',
  'clock', 'fire', 'axe', 'chalk', 'door_cell', 'cough', 'water', 'wind', 'pen', 'coins', 'steps', 'whistle_mil',
  'whistle2', 'tinnitus', 'tram_bell', 'steam', 'boots', 'door', 'pour', 'crowd_cheer', 'lash', 'bullets', 'piano2',
  'volley', 'katyusha', 'victory_whistles', 'stuka', 'mortar', 'hen', 'watch', 'bicycles', 'horse_neigh', 'steps_street', 'motorcycle', 'cart_runaway',
  'pistol_mag', 'jazz_band', 'radio_speech', 'harmonica', 'bombers_night', 'drymba', 'ski', 'march_song', 'mule', 'flare', 'wires_frost', 'carol2', 'breath_in', 'breath_out', 'hand_bell', 'chem_flash', 'glove',
  'door_slam', 'door_open', 'run_grass', 'laugh_one', 'laugh_kids', 'laugh_woman', 'waltz', 'mazurka', 'laugh_man', 'laugh_girl', 'kupala', 'kupala2'].forEach((k) => { SFX[k] = `audio/sfx_${k}.mp3`; });
const LOOPED = new Set(['click', 'choice', 'page', 'reveal', 'ending', 'chapter']); // ці вантажимо одразу, решту — коли знадобляться
export const SONGS = new Set(['carol', 'carol2', 'kupala', 'kupala2']); // співають: музика замовкає на весь їхній час
// Файли вирівняно до −18 LUFS (19.12). Гармата й вибух — майже самі баси, у динаміку телефона тихіші: трохи підсилюємо.
const SFX_GAIN = { cannon: 1.15, explosion: 1.1 };
// Фони записано з різною гучністю (хата −31 LUFS, дощ −16): вирівнюємо до −22, щоб дощ не глушив, а хату було чути.
const AMB_GAIN = { home: 2.2, winter_night: 1.8, fire: 1.7, range: 1.5, village: 1.4, churchyard_vigil: 1.4, cab: 1.5, tunnel: 1.3, hall_adults: 1.25, depot: 1.25,
  river: 0.85, prison: 0.8, wind: 0.75, mountains: 0.6, forest: 0.5, station_war: 0.5, rain: 0.45 };
// Де звук і є місцем, після витримки стишуємо менше: у будці паровоза має гуркотіти весь час, спів біля церкви має бути чутно.
// Юрбу — навпаки, більше: тихий гомін під текстом чується як шепіт.
const AMB_BEDS = { cab: 0.24, churchyard_vigil: 0.16, fair: 0.05, feast: 0.05 };

// Три гучності: музика (тема заставки), ембієнт, ефекти. 0..1, зберігаються між запусками.
const VOL_KEY = 'pereval_vol_v1';
const vol = (() => { try { return { music: 0.7, amb: 1, sfx: 1, ...JSON.parse(localStorage.getItem(VOL_KEY)) }; } catch { return { music: 0.7, amb: 1, sfx: 1 }; } })();
let busAmb = null;
let busMusic = null;
let busSfx = null;
let music = null;          // { path, src?, gain?, t0?, off? }
const musicPos = new Map(); // path -> де урвався трек: при поверненні настрою музика йде далі, а не з початку
let wantedMusic = null;

let ctx = null;
let master = null;
let ambient = null;        // { path, src?, gain? }
let wanted;                // ембієнт, запитаний ще до першого дотику
let asked;                 // що просила сцена (бій), навіть якщо «Звуки війни» вимкнено
let muted = localStorage.getItem(MUTE_KEY) === '1';
const buffers = new Map(); // url -> Promise<AudioBuffer | null>

function load(path) {
  const url = CONFIG.ASSET_PATH + path;
  if (!buffers.has(url)) {
    buffers.set(url, fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => { buffers.delete(url); return null; })); // нема файлу чи зв'язку — тиша, наступного разу пробуємо знову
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
    busAmb = bus(vol.amb); busMusic = bus(vol.music); busSfx = bus(vol.sfx);
    Object.entries(SFX).filter(([k]) => LOOPED.has(k)).forEach(([, p]) => load(p));
    if (wanted) playAmbient(wanted);
    if (wantedMusic) playMusic(wantedMusic);
  }
  if (ctx.state !== 'running' && !document.hidden) resume();
}

function bus(v) {
  const g = ctx.createGain();
  g.gain.value = v;
  g.connect(master);
  return g;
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
    const mpath = music?.path ?? wantedMusic;
    try { ctx.close(); } catch {}
    ctx = null; ambient = null; music = null; active.clear(); buffers.clear();
    lastSfx = -99; // годинник нового контексту йде з нуля: зі старим часом сюжетні звуки мовчали б хвилинами
    wanted = path; wantedMusic = mpath;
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

// Наростання до повної гучності, витримка, потім стишення до тихого фону.
function swell(gain, path) {
  const g = gain.gain, t = ctx.currentTime;
  const place = path.replace(/^.*ambient_|\.mp3$/g, '');
  const k = AMB_GAIN[place] || 1;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(AMBIENT_VOL * k, t + FADE);
  g.setValueAtTime(AMBIENT_VOL * k, t + FADE + AMB_HOLD);
  g.linearRampToValueAtTime((AMB_BEDS[place] || AMB_BED) * k, t + FADE + AMB_HOLD + 4);
}

/** path: 'audio/x.mp3' — грати; null — тиша; undefined — лишити поточний. */
export async function playAmbient(path) {
  if (path === undefined) return;
  asked = path;
  if (warOff && path?.includes('battle')) path = 'audio/ambient_wind.mp3'; // бій — лише вітер
  wanted = path;
  if (!ctx) return;
  if (ambient?.path === path) { if (ambient.gain) swell(ambient.gain, path); return; } // те саме місце — знову підняти
  fadeOut(ambient);
  ambient = path ? { path } : null;
  if (!path) return;

  const buf = await load(path);
  if (ambient?.path !== path) return; // поки вантажили, сцена вже інша
  if (!buf) { ambient = null; return; }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  [src.loopStart, src.loopEnd] = trimSilence(buf);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  swell(gain, path);
  src.connect(gain).connect(busAmb);
  src.start(0, src.loopStart);
  Object.assign(ambient, { src, gain });
}

/** Музика заставки: той самий принцип, що й ембієнт, але свій канал і гучність. null — затихнути. */
export async function playMusic(path) {
  wantedMusic = path;
  if (!ctx || music?.path === path) return;
  if (music?.src) {
    const { loopStart: a, loopEnd: b } = music.src;
    musicPos.set(music.path, a + ((music.off - a + ctx.currentTime - music.t0) % (b - a)));
  }
  fadeOut(music);
  music = path ? { path } : null;
  if (!path) return;
  const buf = await load(path);
  if (music?.path !== path) return;
  if (!buf) { music = null; return; }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  [src.loopStart, src.loopEnd] = trimSilence(buf);
  const off = musicPos.get(path) ?? src.loopStart;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(path.includes('title') ? TITLE_VOL : MOOD_VOL, ctx.currentTime + 2.5);
  src.connect(gain).connect(busMusic);
  src.start(0, off);
  Object.assign(music, { src, gain, t0: ctx.currentTime, off });
}

export const volumes = () => ({ ...vol });
export function setVolume(k, v) {
  vol[k] = v;
  localStorage.setItem(VOL_KEY, JSON.stringify(vol));
  const b = { music: busMusic, amb: busAmb, sfx: busSfx }[k];
  if (b) b.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}

let lastSfx = -99;
const active = new Set(); // сюжетні звуки, що ще звучать: { src, gain, t }
/** free — поза чергою (грім погоди не забирає місце в сюжетних звуків). */
export async function sfx(name, free = false) {
  if (!ctx || !SFX[name] || (warOff && WAR.has(name))) return;
  if (muted) { if (!free) rhythm(name); return; } // без звуку подію все одно чути рукою
  const ui = LOOPED.has(name);
  if (!ui && !free && ctx.currentTime - lastSfx < SFX_GAP) return;
  if (SONGS.has(name) && [...active].some((it) => it.song)) return; // ще співають — другий спів поверх не вмикаємо
  const buf = await load(SFX[name]);
  if (!buf) return;
  if (!ui && !free) {
    if (ctx.currentTime - lastSfx < SFX_GAP) return;
    lastSfx = ctx.currentTime;
  }
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = ui ? SFX_VOL * 0.6 : SFX_VOL * (SFX_GAIN[name] || 1);
  src.buffer = buf;
  src.connect(gain).connect(busSfx);
  src.start();
  if (!free) rhythm(name); // free — міні-ігри, там вібрує сам дотик
  if (ui) return;
  const item = { src, gain, t: ctx.currentTime, song: SONGS.has(name) };
  active.add(item);
  src.onended = () => active.delete(item);
  if (SONGS.has(name)) duck(buf.duration, 0); else duck(Math.min(buf.duration, 3));
}

/** Нова сцена: довгі хвости попередніх звуків (гармата, натовп, колядка) м'яко гасимо. songsOnly — лише спів: на сторінці інше місце. */
export function cutSfx(songsOnly = false) {
  if (!ctx) return;
  const t = ctx.currentTime;
  let song = false;
  for (const it of active) {
    if (songsOnly && !it.song) continue;
    if (t - it.t < 1.2) continue; // щойно почався — це звук нової сцени або наслідку
    it.gain.gain.cancelScheduledValues(t);
    it.gain.gain.setValueAtTime(it.gain.gain.value, t);
    it.gain.gain.linearRampToValueAtTime(0, t + 0.8);
    it.src.stop(t + 0.85);
    active.delete(it);
    song ||= it.song;
  }
  if (song && music?.gain) { // колядку урвано — музика вертається одразу, а не через весь її час
    const g = music.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(musicVol(), t + 2);
  }
}

// Під сюжетним звуком музика на мить стишується, щоб тихі звуки (стук, машинка) не тонули.
// Під колядкою — зовсім: дві мелодії разом звучать як шум.
const musicVol = () => (music.path.includes('title') ? TITLE_VOL : MOOD_VOL);
function duck(len, low = 0.5) {
  if (!music?.gain) return;
  const g = music.gain.gain, t = ctx.currentTime, full = musicVol();
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(full * low, t + (low ? 0.15 : 0.6));
  g.setValueAtTime(full * low, t + 0.6 + len);
  g.linearRampToValueAtTime(full, t + 2 + len);
}

/** Підвантажити звук наперед (сусідні сцени), щоб він не запізнювався на мобільному інтернеті. */
export function preloadSfx(name) {
  if (ctx && SFX[name]) load(SFX[name]);
}

// «Звуки війни» можна вимкнути в Налаштуваннях: для тих, кому вибухи й постріли важко чути.
const WAR = new Set(['explosion', 'shot', 'mg', 'cannon', 'siren', 'bullets', 'plane', 'tank',
  'volley', 'katyusha', 'stuka', 'mortar', 'pistol_mag', 'bombers_night']);
let warOff = false;
export function setWarSounds(on) {
  if (warOff === !on) return;
  warOff = !on;
  if (asked?.includes('battle')) playAmbient(asked); // перемкнути бій ↔ вітер одразу
}

/** Що грає зараз (або заграє після першого дотику): щоб вернути після трейлера. */
export const nowPlaying = () => ({ ambient: asked ?? null, music: wantedMusic });

export const isMuted = () => muted;

export function toggleMuted() {
  muted = !muted;
  localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.08);
  return muted;
}
