// Трейлер платної гілки: чотири кадри з підписами, а в кінці афіша з описом і цінами.
// Дані — src/data/trailers.json (без спойлерів: файл публічний). Картинки й звуки ті самі, що в грі.
import { CONFIG } from './config.js';
import { playAmbient, playMusic, sfx, cutSfx, nowPlaying } from './audio.js';
import { stopRhythm } from './rhythm.js';

const SEEN_KEY = 'pereval_trailers_v1'; // уже бачені: далі одразу афіша, трейлер — за кнопкою
const seenList = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } };
const url = (bg) => `${CONFIG.ASSET_PATH}backgrounds/${bg}.webp`;
const readTime = (text) => 900 + 290 * text.split(/\s+/).length; // мс: час прочитати підпис
const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);

let all;
export async function trailerFor(product) {
  all ??= fetch(CONFIG.DATA_PATH + 'trailers.json').then((r) => r.json()).catch(() => { all = null; return {}; }); // без зв'язку — звичайне вікно
  return (await all)?.[product];
}

export const duration = (n) => (n >= 55 ? 'близько години' : n >= 20 ? `близько ${Math.round(n / 5) * 5} хвилин` : `близько ${n} ${plural(n, 'хвилини', 'хвилин', 'хвилин')}`);
export const facts = (t) => [`${t.scenes} ${plural(t.scenes, 'сцена', 'сцени', 'сцен')}`, duration(t.min), t.own ? 'Свої фінали' : 'Далі знову основна історія'];

function preload(bg) {
  const img = new Image();
  img.src = url(bg);
  return img.decode().catch(() => {});
}

/** Показує трейлер, потім афішу. offers: HTML кнопок з data-i; повертає data-i натиснутої або undefined. */
export function playTrailer(product, t, offers, host = document.getElementById('app')) {
  const box = document.createElement('div');
  box.className = 'trailer';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', t.title);
  box.innerHTML = `<div class="tr-pic"></div><div class="tr-pic"></div><div class="tr-shade"></div>
    <div class="tr-bars">${t.frames.map(() => '<i></i>').join('')}</div>
    <button class="tr-skip" type="button">Пропустити</button>
    <div class="tr-cap"><small>${t.when}</small><p></p></div>
    <div class="tr-end" hidden>
      <small>${t.when}</small><h2>${t.title}</h2><p>${t.about}</p>
      <ul>${facts(t).map((f) => `<li>${f}</li>`).join('')}</ul>
      <div class="tr-offers">${offers}</div>
      <button class="tr-again" type="button">Дивитися трейлер</button>
    </div>`;
  const $ = (s) => box.querySelector(s);
  const pics = box.querySelectorAll('.tr-pic');
  const bars = box.querySelectorAll('.tr-bars i');
  const was = nowPlaying();
  let layer = 0;
  let at = -1;
  let timer;
  let run = 0;

  const picture = (bg) => {
    layer ^= 1;
    pics[layer].style.backgroundImage = `url(${url(bg)})`;
    pics[layer].classList.remove('on');
    void pics[layer].offsetWidth; // наїзд камери щоразу з початку
    pics[layer].classList.add('on');
    pics[layer ^ 1].classList.remove('on');
  };

  async function frame(i) {
    const mine = ++run;
    clearTimeout(timer);
    if (i >= t.frames.length) return poster();
    const f = t.frames[i];
    if (t.frames[i + 1]) preload(t.frames[i + 1].bg);
    await Promise.race([preload(f.bg), new Promise((r) => setTimeout(r, 4000))]);
    if (mine !== run || !box.isConnected) return;
    at = i;
    picture(f.bg);
    const ms = readTime(f.text);
    bars.forEach((b, k) => { b.className = k < i ? 'done' : k === i ? 'run' : ''; b.style.animationDuration = `${ms}ms`; });
    const p = $('.tr-cap p');
    p.textContent = f.text;
    $('.tr-cap').classList.remove('show');
    void p.offsetWidth;
    $('.tr-cap').classList.add('show');
    cutSfx();
    if (f.sfx) sfx(f.sfx);
    timer = setTimeout(() => frame(i + 1), ms);
  }

  function poster() {
    run++;
    clearTimeout(timer);
    const list = seenList();
    if (!list.includes(product)) try { localStorage.setItem(SEEN_KEY, JSON.stringify([...list, product])); } catch { /* сховище повне — не біда */ }
    const last = t.frames[t.frames.length - 1].bg;
    if (at !== t.frames.length - 1) picture(last);
    at = t.frames.length;
    box.classList.add('ended');
    $('.tr-end').hidden = false;
  }

  function start() {
    box.classList.remove('ended');
    $('.tr-end').hidden = true;
    playAmbient(null);
    playMusic(`audio/music_${t.music}.mp3`);
    frame(0);
  }

  host.append(box);
  if (seenList().includes(product)) poster(); else start();

  return new Promise((resolve) => {
    const close = (v) => {
      run++;
      clearTimeout(timer);
      cutSfx(); stopRhythm();
      playAmbient(was.ambient); playMusic(was.music);
      document.removeEventListener('keydown', onKey);
      box.remove();
      resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box.onclick = (e) => {
      const b = e.target.closest('button');
      if (b?.matches('.tr-skip')) return poster();
      if (b?.matches('.tr-again')) return start();
      if (b) return close(b.dataset.i);
      if (!box.classList.contains('ended')) frame(at + 1); // дотик по картинці — наступний кадр
    };
  });
}
