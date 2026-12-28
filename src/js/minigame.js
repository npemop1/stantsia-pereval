// Міні-ігри на сторінках прози (поле сторінки `game`). Програти не можна: гра лише дає час побути в сцені.
import { haptic } from './tg.js';
import { sfx, cutSfx } from './audio.js';

const BREATHS = 5;
const IN_MS = 2600;   // за скільки коло доростає до обода, якщо тримати
const OUT_MS = 1700;  // видих
const START = 0.5;    // найменше коло
const EARLY = 0.82;   // відпустив раніше — подих вийшов короткий
const LATE = 1.1;     // перетримав — далі коло саме йде на видих
const WORDS = {
  even: ['Рівно.', 'Так.', 'Ще раз так само.'],
  early: ['Зарано. Нічого, ще раз.', 'Коротко. Дихай глибше.'],
  late: ['Задовго. Видихай.'],
  shot: ['Далеко. Не слухай, дихай.'],
};

/**
 * «Дихати разом»: тримаєш палець — вдих, коло росте; відпускаєш біля обода — видих.
 * onLight(0..1) — скільки світла повернулося в льох; onDone — усі подихи зроблено; onSkip — «Пропустити».
 */
export function breathGame({ onLight, onDone, onSkip }) {
  const root = document.createElement('div');
  root.className = 'breath';
  root.innerHTML = `
    <button type="button" class="breath-pad" aria-label="Тримай, поки вдих. Відпусти на видиху.">
      <span class="breath-rim"></span><span class="breath-core"></span><span class="breath-word">Тримай</span>
    </button>
    <div class="breath-dots">${'<i></i>'.repeat(BREATHS)}</div>
    <p class="breath-tip" aria-live="polite">Тримай палець на колі, поки мама вдихає. Доросте до обода — відпусти.</p>
    <button type="button" class="breath-skip">Пропустити</button>`;
  const pad = root.querySelector('.breath-pad');
  const core = root.querySelector('.breath-core');
  const word = root.querySelector('.breath-word');
  const tip = root.querySelector('.breath-tip');
  const dots = root.querySelectorAll('.breath-dots i');
  let phase = 'rest'; // rest | in | out | done
  let size = START;
  let from = START;
  let t0 = 0;
  let count = 0;
  let even = 0;

  const draw = () => { core.style.transform = `scale(${size})`; };
  const say = (kind) => { const w = WORDS[kind]; tip.textContent = w[count % w.length]; };
  draw();
  onLight(0);

  function frame(now) {
    if (!root.isConnected || phase === 'rest' || phase === 'done') return; // сторінку перегорнули — гра спиняється сама
    if (phase === 'in') {
      size = START + (1 - START) * (now - t0) / IN_MS;
      root.classList.toggle('ripe', size >= EARLY);
      if (size >= LATE) exhale('late');
    } else {
      const p = Math.min(1, (now - t0) / OUT_MS);
      size = from + (START - from) * p * (2 - p);
      if (p === 1) return settle();
    }
    draw();
    requestAnimationFrame(frame);
  }

  function inhale() {
    if (phase !== 'rest') return;
    phase = 'in'; t0 = performance.now();
    word.textContent = 'Вдих';
    haptic();
    sfx('breath_in', true);
    requestAnimationFrame(frame);
  }

  function exhale(kind) {
    if (phase !== 'in') return;
    phase = 'out'; t0 = performance.now(); from = size;
    root.classList.remove('ripe');
    word.textContent = 'Видих';
    cutSfx();
    sfx('breath_out', true);
    dots[count].className = kind === 'even' ? 'on even' : 'on';
    if (kind === 'even') { even++; haptic('medium'); }
    say(kind);
    count++;
    onLight(count / BREATHS);
    // Посеред гри за горою ще раз б'є гармата: чи не зіб'єшся.
    if (count === 3) setTimeout(() => { if (root.isConnected && phase !== 'done') { sfx('cannon'); tip.textContent = WORDS.shot[0]; } }, 700);
  }

  function settle() {
    size = START; draw();
    if (count < BREATHS) { phase = 'rest'; word.textContent = 'Тримай'; return; }
    phase = 'done';
    word.textContent = '';
    pad.disabled = true;
    root.classList.add('over');
    tip.textContent = even >= 3 ? 'Мама дихає рівно, і ти з нею.' : 'Подих збивається, але мама тримається. І ти з нею.';
    root.querySelector('.breath-skip').remove();
    onDone();
  }

  const release = () => exhale(size >= EARLY ? 'even' : 'early');
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture?.(e.pointerId); inhale(); });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  pad.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) inhale(); } });
  pad.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); release(); } });
  pad.addEventListener('blur', release);
  root.querySelector('.breath-skip').onclick = onSkip;
  return root;
}

const DESKS = 5;
const PASS_MS = 1300;          // скільки тримати, щоб записка дійшла до наступної парти
const WRITE_MS = [1700, 3200]; // вчитель пише на дошці
const WARN_MS = 650;           // крейда спинилась: ще можна сховати
const LOOK_MS = [1200, 1900];  // дивиться на клас

/**
 * «Передати записку»: тримаєш палець — записка йде по партах; учитель обертається — відпускаєш.
 * Не встиг — записка вертається на попередню парту. onDone — дійшла; onSkip — «Пропустити».
 */
export function noteGame({ onDone, onSkip }) {
  const root = document.createElement('div');
  root.className = 'breath note-game';
  root.innerHTML = `
    <div class="note-teacher" aria-live="polite">Пише на дошці</div>
    <div class="note-row">${'<i></i>'.repeat(DESKS)}<b></b></div>
    <button type="button" class="note-pad" aria-label="Тримай, поки вчитель пише. Відпусти, коли крейда спиниться.">Тримай</button>
    <p class="breath-tip">Тримай, поки він пише. Крейда спинилася — відпусти.</p>
    <button type="button" class="breath-skip">Пропустити</button>`;
  const teacher = root.querySelector('.note-teacher');
  const slip = root.querySelector('.note-row b');
  const pad = root.querySelector('.note-pad');
  const tip = root.querySelector('.breath-tip');
  const desks = root.querySelectorAll('.note-row i');
  const between = ([a, b]) => a + Math.random() * (b - a);
  let state = 'write'; // write | warn | look
  let until = 0;
  let last = 0;
  let pos = 0;         // 0 — перша парта, DESKS - 1 — твоя
  let held = false;
  let caught = 0;
  let over = false;

  const draw = () => {
    slip.style.left = `${10 + 80 * pos / (DESKS - 1)}%`;
    desks.forEach((d, i) => d.classList.toggle('on', i <= pos + 0.02));
  };

  function turn(to, now) {
    state = to;
    root.dataset.teacher = to;
    until = now + (to === 'write' ? between(WRITE_MS) : to === 'warn' ? WARN_MS : between(LOOK_MS));
    teacher.textContent = { write: 'Пише на дошці', warn: 'Крейда спинилася…', look: 'Дивиться на клас' }[to];
    if (to === 'write') sfx('chalk', true); else cutSfx();
  }

  function frame(now) {
    if (!root.isConnected || over) return; // сторінку перегорнули — гра спиняється сама
    const dt = Math.min(Math.max(now - last, 0), 100);
    last = now;
    if (now >= until) turn({ write: 'warn', warn: 'look', look: 'write' }[state], now);
    if (held && state === 'look') {
      held = false;
      caught++;
      pos = Math.max(0, Math.ceil(pos) - 1);
      root.classList.add('caught');
      setTimeout(() => root.classList.remove('caught'), 500);
      haptic('medium');
      tip.textContent = caught === 1 ? 'Помітив рух. Записку сховали під парту.' : 'Знову. Чекай, поки візьметься за крейду.';
    } else if (held) {
      pos = Math.min(DESKS - 1, pos + dt / PASS_MS);
      if (pos === DESKS - 1) return finish();
    }
    root.classList.toggle('held', held);
    draw();
    requestAnimationFrame(frame);
  }

  function finish() {
    over = true;
    draw();
    cutSfx();
    haptic();
    sfx('page', true);
    root.classList.add('over');
    tip.textContent = caught ? 'Дійшла. Трохи пом\'ята, але дійшла.' : 'Дійшла. Ніхто й оком не повів.';
    teacher.remove();
    pad.remove();
    root.querySelector('.breath-skip').remove();
    onDone(caught > 0);
  }

  // Час іде з першого дотику: доки гравець роздивляється картинку, вчитель спокійно пише.
  const press = () => {
    held = true;
    if (last) return;
    last = performance.now();
    turn('write', last);
    requestAnimationFrame(frame);
  };
  const release = () => { held = false; };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture?.(e.pointerId); press(); });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  pad.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) press(); } });
  pad.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); release(); } });
  pad.addEventListener('blur', release);
  root.querySelector('.breath-skip').onclick = () => { cutSfx(); onSkip(); };
  draw();
  return root;
}
