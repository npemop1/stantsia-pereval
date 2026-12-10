import { CONFIG } from './config.js';
import { loadManifest, getScene, actTitle, newState, meetsRequires, isHidden, chanceOf, applyChoice, canChoose, redirectOf, fixState, choiceHints, professionLabel, statsMeta } from './engine.js';
import { initTelegram, haptic, buyWithStars, testPayments } from './tg.js';
import { icon } from './icons.js';
import { initAudio, playAmbient, sfx, isMuted, toggleMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
let state;
let currentAct = null;
let currentBg;
let bgLayer = 0;
let busy = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const save = () => localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(state));
function load() {
  try { return JSON.parse(localStorage.getItem(CONFIG.SAVE_KEY)); } catch { return null; }
}

/** Стати; prev — значення до вибору, щоб підсвітити зміни. */
function renderStats(prev) {
  const meta = statsMeta();
  $('stats').innerHTML = Object.entries(meta).filter(([, m]) => m.hud !== false).map(([k, m]) => {
    const v = state.stats[k];
    const d = prev ? v - (prev[k] ?? v) : 0;
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
    // Підозру не показуємо числом: лише око, що червоніє (рівні 0–3).
    const eye = m.hud === 'eye';
    const delta = d ? `<b class="delta">${d > 0 ? '+' : '−'}${eye ? '' : Math.abs(d)}</b>` : '';
    const val = eye ? '' : `<i>${v}${m.hud === 'money' ? ` <small>${state.currency}</small>` : ''}</i>`;
    const lv = eye ? ` lv${v >= 8 ? 3 : v >= 5 ? 2 : v >= 2 ? 1 : 0}` : '';
    return `<span class="stat ${k} ${cls}${lv}" title="${m.label}">${icon(k)}${val}${delta}</span>`;
  }).join('');
  const role = state.title || (state.profession === 'none' ? '' : professionLabel(state.profession));
  const prof = role ? `<span class="prof">${icon('briefcase')}<span class="role">${role}</span></span>` : '';
  $('badge').innerHTML = prof + (testPayments ? '<span class="test">TEST</span>' : '');
}

// Два шари фону: новий проявляється поверх старого. Повертає true, якщо картинка змінилась.
function setBackground(src) {
  if (src === currentBg) return Promise.resolve(false);
  currentBg = src;
  const layers = [$('bg'), $('bg2')];
  if (!src) { layers.forEach((l) => l.classList.remove('show')); return Promise.resolve(true); }
  const url = CONFIG.ASSET_PATH + src;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (currentBg !== src) return resolve(false);
      bgLayer ^= 1;
      layers[bgLayer].style.backgroundImage = `url("${url}")`;
      layers[bgLayer].classList.add('show');
      layers[bgLayer ^ 1].classList.remove('show');
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

async function curtainIn(title) {
  const [kicker, ...rest] = title.split('. ');
  $('curtain').innerHTML = rest.length ? `<small>${kicker}</small><span>${rest.join('. ')}</span>` : `<span>${title}</span>`;
  $('curtain').classList.add('show');
  await wait(2200);
}

function setCharacter(src) {
  const el = $('character');
  if (!src) { el.hidden = true; el.removeAttribute('src'); return; }
  el.onerror = () => { el.hidden = true; }; // зображення ще не згенероване
  el.onload = () => { el.hidden = false; };
  el.src = CONFIG.ASSET_PATH + src;
}

/** intro = true — показати заставку акту навіть без зміни акту (нова гра). */
async function show(id, prevStats, intro = false) {
  if (id === 'END') { state = newState(); save(); return show(state.sceneId, null, true); }
  const scene = await getScene(id);
  const jump = redirectOf(scene, state);
  if (jump) return show(jump, prevStats, intro);
  state.sceneId = id;
  save();

  const act = actTitle(id);
  const newAct = intro || (currentAct !== null && act !== currentAct);
  currentAct = act;
  $('app').classList.add('leaving');
  if (newAct) await curtainIn(act);

  const bgChanged = setBackground(scene.bg);
  playAmbient(scene.ambient);
  setCharacter(scene.character);
  $('speaker').hidden = !scene.speaker;
  $('speaker').textContent = scene.speaker || '';
  $('text').textContent = scene.text;
  renderStats(prevStats);

  setCollapsed(false);
  $('dialog').scrollTop = 0;
  $('dialog').classList.remove('scrolled');

  const box = $('choices');
  box.innerHTML = '';
  if (state.stats.health <= 0) {
    $('speaker').hidden = true;
    $('text').textContent = 'Здоров\'я вичерпано. Твоя історія на Перевалі обірвалася.';
    box.append(card({ text: 'Почати спочатку', nextSceneId: 'END' }, true, 0));
    return;
  }
  scene.choices.filter((c) => !isHidden(c, state))
    .forEach((c, i) => box.append(card(c, canChoose(c, state), i)));
  await reveal(bgChanged, newAct);
}

// Діалог повертається, коли нова картинка вже почала проявлятися.
async function reveal(bgChanged, newAct) {
  if (newAct) { await bgChanged; $('curtain').classList.remove('show'); await wait(900); }
  else if (await bgChanged) await wait(650);
  const dialog = $('dialog');
  dialog.classList.remove('enter'); void dialog.offsetWidth; dialog.classList.add('enter');
  $('app').classList.remove('leaving');
}

function card(choice, enabled, i) {
  const meta = statsMeta();
  const b = document.createElement('button');
  b.className = 'choice' + (enabled ? '' : ' locked') + (choice.premium ? ' premium' : '');
  b.style.setProperty('--i', i);
  const { fx, req } = choiceHints(choice);
  const owned = choice.premium && state.purchases.includes(choice.premium.product);

  const chips = fx.map(({ stat, delta }) => {
    const m = meta[stat];
    // Для підозри «погано» — це ріст; число не показуємо.
    const good = m.hud === 'eye' ? delta < 0 : delta > 0;
    const num = m.hud === 'eye' ? '' : Math.abs(delta) + (m.hud === 'money' ? ' ' + state.currency : '');
    return `<span class="chip ${good ? 'pos' : 'neg'}">${icon(stat)}<span>${delta > 0 ? '+' : '−'}${num}</span><em>${m.label}</em></span>`;
  });
  const reqText = req.map((r) => (r.profession ? r.profession.join(' / ') : `${meta[r.stat].label} ≥ ${r.value}`)).join(' · ');
  if (reqText) chips.unshift(`<span class="chip req ${enabled ? 'ok' : ''}">${icon(enabled ? 'check' : 'lock')}${reqText}</span>`);
  if (choice.chance) chips.push(`<span class="chip chance">Шанс ${Math.round(chanceOf(choice, state) * 100)}%</span>`);
  if (choice.premium && !owned) chips.push(`<span class="chip gold">${icon('star')}${choice.premium.stars}</span>`);

  b.innerHTML = `<span class="stub">${enabled ? ROMAN[i] || i + 1 : icon('lock')}</span>
    <span class="body"><span class="label">${choice.text}</span>${chips.length ? `<span class="chips">${chips.join('')}</span>` : ''}</span>`;
  b.disabled = !enabled;
  b.onclick = () => choose(choice, b);
  return b;
}

async function choose(choice, btn) {
  if (busy) return;
  haptic();
  sfx('choice');
  if (choice.premium && !state.purchases.includes(choice.premium.product)) {
    btn.disabled = true;
    const status = await buyWithStars(choice.premium.product, choice.premium.stars);
    btn.disabled = false;
    if (status !== 'paid') return;
    state.purchases.push(choice.premium.product);
  }
  busy = true;
  btn.classList.add('picked');
  $('app').classList.add('leaving');
  const prev = { ...state.stats };
  applyChoice(choice, state);
  await wait(450); // інші вибори гаснуть, діалог іде вниз
  try { await show(state.sceneId, prev); } finally { busy = false; }
}

function openMenu() {
  const modal = $('modal');
  modal.innerHTML = `<div class="modal-box">
      <div class="modal-title">Меню</div>
      <button data-a="close" class="pay">Продовжити</button>
      <button data-a="restart">Нова гра</button>
    </div>`;
  modal.hidden = false;
  modal.onclick = (e) => {
    const a = e.target.dataset?.a;
    if (!a && e.target !== modal) return;
    modal.hidden = true; modal.onclick = null;
    if (a === 'restart') { state = newState(); save(); show(state.sceneId, null, true); }
  };
}

function renderSoundBtn() {
  const off = isMuted();
  $('soundBtn').innerHTML = icon(off ? 'mute' : 'sound');
  $('soundBtn').setAttribute('aria-label', off ? 'Увімкнути звук' : 'Вимкнути звук');
  $('soundBtn').classList.toggle('off', off);
}

function setCollapsed(on) {
  $('app').classList.toggle('collapsed', on);
  $('toggleBtn').setAttribute('aria-label', on ? 'Розгорнути діалог' : 'Згорнути діалог');
}

function applyTheme() {
  const t = new URLSearchParams(location.search).get('theme') ?? CONFIG.THEME;
  if (t) { $('theme-css').href = `src/css/themes/${t}.css`; document.body.dataset.theme = t; }
}

(async function start() {
  applyTheme();
  $('dialog').addEventListener('scroll', (e) => e.target.classList.toggle('scrolled', e.target.scrollTop > 4), { passive: true });
  initAudio();
  renderSoundBtn();
  $('soundBtn').onclick = () => { toggleMuted(); renderSoundBtn(); sfx('click'); };
  $('menuBtn').onclick = () => { sfx('click'); openMenu(); };
  $('toggleBtn').onclick = (e) => { e.stopPropagation(); haptic(); sfx('click'); setCollapsed(!$('app').classList.contains('collapsed')); };
  // У згорнутому режимі тап по картинці повертає діалог.
  $('app').addEventListener('click', (e) => {
    if ($('app').classList.contains('collapsed') && !e.target.closest('.hud, .panel, .modal')) setCollapsed(false);
  });
  initTelegram();
  await loadManifest();
  const saved = new URLSearchParams(location.search).has('reset') ? null : load();
  state = saved ? fixState(saved) : newState();
  try { await show(state.sceneId, null, !saved); }
  catch (e) { console.error(e); state = newState(); await show(state.sceneId, null, true); }
})();
