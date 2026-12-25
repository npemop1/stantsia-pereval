// Міні-ігри про роботу (акт 2). Програти не можна: вправність лише міняє кілька реплік після гри
// (сторінка має `good`: назва прапорця, який ставиться за добру роботу).
import { haptic } from './tg.js';
import { sfx } from './audio.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Спільна рамка: поле, кнопка (якщо є), підказка, «Пропустити». finish() лишає на екрані підсумок. */
function shell(kind, { field, button, label, tip }, { onDone, onSkip }) {
  const root = document.createElement('div');
  root.className = `breath work-game wg-${kind}`;
  root.innerHTML = `${field}
    ${button ? `<button type="button" class="note-pad wg-act">${button}</button>` : ''}
    <p class="breath-tip" aria-live="polite">${tip}</p>
    <button type="button" class="breath-skip">Пропустити</button>`;
  const g = {
    root,
    over: false,
    $: (q) => root.querySelector(q),
    all: (q) => [...root.querySelectorAll(q)],
    say: (t) => { root.querySelector('.breath-tip').textContent = t; },
    finish(text, good) {
      if (g.over) return;
      g.over = true;
      haptic(good ? 'medium' : 'light');
      g.say(text);
      root.classList.add('over');
      root.querySelector('.wg-act')?.remove();
      root.querySelector('.breath-skip').remove();
      onDone(good);
    },
    /** Кадри йдуть, доки сторінка на екрані й гра триває. step(dt, now) у мілісекундах. */
    loop(step) {
      let last = performance.now();
      const tick = (now) => {
        if (!root.isConnected || g.over) return;
        step(clamp(now - last, 0, 100), now);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  };
  if (label) root.querySelector('.wg-field')?.setAttribute('aria-label', label);
  root.querySelector('.breath-skip').onclick = onSkip;
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  return g;
}

/** Тягнути пальцем по полю: повертає координати в одиницях viewBox. */
function drag(svg, onMove, onEnd = () => {}) {
  const at = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };
  let on = false;
  svg.addEventListener('pointerdown', (e) => { e.preventDefault(); on = true; svg.setPointerCapture?.(e.pointerId); onMove(...at(e), true); });
  svg.addEventListener('pointermove', (e) => { if (on) onMove(...at(e), false); });
  ['pointerup', 'pointercancel'].forEach((k) => svg.addEventListener(k, () => { if (on) { on = false; onEnd(); } }));
}

const svgField = (w, h, body) => `<svg class="wg-field" viewBox="0 0 ${w} ${h}" role="img" tabindex="0">${body}</svg>`;
const dots = (n) => `<div class="breath-dots">${'<i></i>'.repeat(n)}</div>`;

// ───────── Хірург: затиснути судини, тоді зашити рівно ─────────
const STITCHES = 6;
function operation(ctx) {
  const marks = Array.from({ length: STITCHES }, (_, i) => 60 + i * 40);
  const wound = (x) => 80 + Math.sin(x / 45) * 9;
  const line = Array.from({ length: 27 }, (_, i) => `${i ? 'L' : 'M'}${30 + i * 10} ${wound(30 + i * 10).toFixed(1)}`).join('');
  const g = shell('op', {
    field: svgField(320, 160, `<rect class="cloth" x="1" y="1" width="318" height="158" rx="14"/><rect class="skin" x="18" y="34" width="284" height="92" rx="40"/>
      <path class="wound" d="${line}"/><g class="marks">${marks.map((x) => `<circle cx="${x}" cy="${wound(x)}" r="5"/>`).join('')}</g><g class="work"></g>
      <g class="needle" hidden><path d="M-13 -20 Q9 -24 0 0"/><circle r="3"/></g>`),
    button: 'Шити', label: 'Операційне поле', tip: 'Спершу затисни судини: торкайся червоних крапель.',
  }, ctx);
  const act = g.$('.wg-act'); const work = g.$('.work'); const needle = g.$('.needle');
  act.hidden = true;
  const SVG = 'http://www.w3.org/2000/svg';
  let left = 4; let slow = 0; let done = 0; let even = 0; let x = 30; let dir = 1; let sewing = false; let drop = null; let born = 0;

  function bleed() {
    if (!left) { sewing = true; act.hidden = false; needle.removeAttribute('hidden'); g.say('Тепер шви. Тисни, коли голка над світлою крапкою.'); return; }
    drop = document.createElementNS(SVG, 'g');
    const bx = rnd(60, 260); const by = wound(bx) + rnd(-14, 14);
    drop.setAttribute('class', 'drop');
    drop.innerHTML = `<circle class="hit" cx="${bx}" cy="${by}" r="28"/><circle class="red" cx="${bx}" cy="${by}" r="4"/>`;
    drop.clamp = () => clampIt(bx, by);
    drop.addEventListener('pointerdown', (e) => { e.preventDefault(); drop?.clamp(); });
    work.append(drop);
    born = performance.now();
  }
  function clampIt(bx, by) {
    if (!drop) return;
    if (performance.now() - born > 2200) slow++;
    drop.remove(); drop = null; left--;
    work.insertAdjacentHTML('beforeend', `<path class="clip" d="M${bx - 6} ${by - 8}L${bx + 4} ${by + 2}M${bx + 6} ${by - 8}L${bx - 4} ${by + 2}"/>`);
    sfx('clank', true); haptic();
    g.say(['Чисто. Можна шити.', 'Ще одна.', 'Ще дві.', 'Є. Наступна.'][left]);
    setTimeout(() => { if (g.root.isConnected) bleed(); }, 350);
  }
  g.loop((dt, now) => {
    if (drop) drop.querySelector('.red').setAttribute('r', Math.min(17, 4 + (now - born) / 190));
    if (!sewing) return;
    x += dir * dt * 0.085;
    if (x > 285) dir = -1; if (x < 35) dir = 1;
    needle.setAttribute('transform', `translate(${x} ${wound(x)})`);
    g.all('.marks circle').forEach((c, i) => c.classList.toggle('next', i === done));
    g.root.classList.toggle('ripe', Math.abs(x - marks[done]) < 10);
  });
  const stitch = () => {
    if (!sewing || g.over) return;
    const off = Math.abs(x - marks[done]);
    const good = off < 11;
    if (!good && off > 26) { g.say('Далеко від крапки. Зачекай, поки голка дійде.'); haptic('light'); return; }
    const m = marks[done]; const y = wound(m); const k = good ? 0 : (x - m) / 2;
    work.insertAdjacentHTML('beforeend', `<path class="stitch" d="M${m - 2 + k} ${y - 11}L${m + 2 - k} ${y + 11}"/>`);
    if (good) even++;
    done++;
    sfx('click', true); haptic(good ? 'medium' : 'light');
    g.say(good ? 'Рівно.' : 'Трохи навскіс, але тримає.');
    if (done === STITCHES) { needle.remove(); g.root.classList.remove('ripe'); g.finish(even >= 4 && slow < 2 ? 'Шов рівний, як у підручнику.' : 'Шов тримає. А більшого від нього й не просять.', even >= 4 && slow < 2); }
  };
  act.onclick = stitch;
  g.$('svg').addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (drop) drop.clamp(); else stitch(); } });
  setTimeout(bleed, 500);
  return g.root;
}

// ───────── Сільський лікар: знайти стетоскопом, де хрипить ─────────
function lungs(ctx) {
  let left = [[112, 72], [206, 146], [124, 122]].map(([x, y]) => [x + rnd(-10, 10), y + rnd(-10, 10)]);
  const g = shell('lungs', {
    field: svgField(320, 190, `<path class="back" d="M70 190C64 130 62 78 92 52C116 36 136 34 140 8H180C184 34 204 36 228 52C258 78 256 130 250 190Z"/>
      <path class="ribs" d="M160 40V186M108 72Q134 60 152 74M212 72Q186 60 168 74M102 104Q132 90 152 106M218 104Q188 90 168 106M104 138Q134 124 152 140M216 138Q186 124 168 140"/>
      <g class="found"></g><g class="steth" transform="translate(160 96)"><circle class="wave" r="20"/><circle class="disc" r="17"/><circle class="disc in" r="9"/></g>`) + dots(3),
    label: 'Спина хворої. Веди стетоскоп пальцем або стрілками.', tip: 'Веди стетоскоп по спині. Що ближче до хрипу, то сильніше коло. Почув — затримай.',
  }, ctx);
  const svg = g.$('svg'); const st = g.$('.steth'); const wave = g.$('.wave');
  let p = [160, 96]; let n = 0; let hold = 0; let t = 0; let moved = false;
  const move = (x, y) => { p = [clamp(x, 72, 248), clamp(y, 40, 180)]; moved = true; st.setAttribute('transform', `translate(${p[0]} ${p[1]})`); };
  drag(svg, move);
  svg.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
    if (d) { e.preventDefault(); move(p[0] + d[0], p[1] + d[1]); }
  });
  let word = '';
  g.loop((dt, now) => {
    if (!moved) return;
    t += dt;
    const far = (s) => Math.hypot(p[0] - s[0], p[1] - s[1]);
    const spot = left.reduce((a, b) => (far(b) < far(a) ? b : a)); // найближче з ще не знайдених
    const dist = far(spot);
    const near = clamp(1 - dist / 110, 0, 1);
    wave.setAttribute('r', 18 + near * 16 * (0.6 + 0.4 * Math.sin(now / (190 - near * 110))));
    wave.style.opacity = 0.15 + near * 0.85;
    const w = dist < 18 ? 'Тут. Не рухай.' : near > 0.6 ? 'Близько. Щось тріщить.' : near > 0.3 ? 'Дихає, але глухо.' : 'Тут чисто.';
    if (w !== word) { word = w; g.say(w); }
    hold = dist < 18 ? hold + dt : 0;
    if (hold > 900) {
      g.$('.found').insertAdjacentHTML('beforeend', `<circle cx="${spot[0]}" cy="${spot[1]}" r="9"/>`);
      g.all('.breath-dots i')[n].className = 'on even';
      n++; hold = 0; word = ''; left = left.filter((s) => s !== spot);
      sfx('cough', true); haptic('medium');
      if (!left.length) g.finish(t < 30000 ? 'Три місця, і всі знайдено. Тепер ясно, що це і де.' : 'Знайшов усі три. Довго, зате напевно.', t < 30000);
      else g.say(n === 1 ? 'Є одне. Слухай далі.' : 'Є друге. Має бути ще.');
    }
  });
  return g.root;
}

// ───────── Військовий лікар: накласти тугу пов'язку, не поспішаючи ─────────
const TURNS = 6;
function bandage(ctx) {
  const g = shell('bandage', {
    field: svgField(320, 180, `<rect class="arm" x="-10" y="58" width="340" height="64" rx="30"/><ellipse class="spot" cx="160" cy="90" rx="26" ry="16"/><g class="wraps"></g>
      <ellipse class="path" cx="160" cy="90" rx="86" ry="70"/><g class="roll"><circle r="19"/><circle r="8"/></g>`) + dots(TURNS),
    label: 'Рука. Веди бинт по колу.', tip: 'Веди бинт пальцем по колу навколо руки. Не смикай: сповзе.',
  }, ctx);
  const svg = g.$('svg'); const roll = g.$('.roll'); const wraps = g.$('.wraps');
  let ang = -Math.PI / 2; let sum = 0; let dir = 0; let slips = 0; let made = 0; let key = false; let grab = false; let lastT = 0; let speed = 0;
  const draw = () => {
    roll.setAttribute('transform', `translate(${160 + Math.cos(ang) * 86} ${90 + Math.sin(ang) * 70})`);
    const full = Math.min(TURNS, sum);
    wraps.innerHTML = Array.from({ length: Math.ceil(full) }, (_, i) => {
      const x = 118 + i * 14; const h = 64 * Math.min(1, full - i);
      return `<path d="M${x} ${58 + 64 - h}l18 -3v${h + 4}l-18 3z"/>`;
    }).join('');
  };
  function turn(d, dt) {
    if (g.over) return;
    if (!dir && Math.abs(d) > 0.02) dir = Math.sign(d);
    const k = d * dir;
    if (k <= 0) return;
    ang += d;
    speed = speed * 0.8 + (k / Math.max(dt, 8)) * 0.2; // рад/мс
    if (speed > 0.019) {
      speed = 0; slips++; sum = Math.max(0, sum - 0.7);
      g.say('Зашвидко, бинт сповз. Рівніше.'); haptic('light');
      g.root.classList.add('caught'); setTimeout(() => g.root.classList.remove('caught'), 400);
    } else sum += k / (Math.PI * 2);
    if (Math.floor(sum) > made) { made = Math.floor(sum); sfx('glove', true); haptic(); if (made < TURNS) g.say(['Є. Далі.', 'Тримає.', 'Рівно лягає.', 'Ще трохи.', 'Останній виток.'][made - 1]); }
    g.all('.breath-dots i').forEach((d2, i) => { d2.className = i < Math.floor(sum) ? 'on even' : ''; });
    draw();
    if (sum >= TURNS) g.finish(slips < 2 ? 'Туго й рівно. Кров спинилася.' : 'Не найгарніша пов\'язка, але кров спинилася.', slips < 2);
  }
  drag(svg, (x, y, first) => {
    const a = Math.atan2((y - 90) / 70, (x - 160) / 86); const now = performance.now();
    if (first) { grab = Math.hypot(x - 160, y - 90) > 24; lastT = now; }
    if (!grab) { grab = Math.hypot(x - 160, y - 90) > 24; lastT = now; return; }
    let d = a - ang; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (first && Math.abs(d) > 0.8) { ang = a; draw(); return; } // палець став не на бинт: бинт підходить до пальця
    turn(d, now - lastT); lastT = now;
  }, () => { grab = false; });
  svg.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); key = true; } });
  svg.addEventListener('keyup', () => { key = false; });
  svg.addEventListener('blur', () => { key = false; });
  g.loop((dt) => { if (key) turn(0.005 * dt * (dir || 1), dt); });
  draw();
  return g.root;
}

// ───────── Військовий: п'ять пострілів по мішені ─────────
const SHOTS = 5;
function shooting(ctx) {
  const WIND = 13; // куля відходить праворуч: після першого пострілу це видно
  const g = shell('shoot', {
    field: svgField(320, 210, `<rect class="sand" x="1" y="1" width="318" height="208" rx="14"/><rect class="paper" x="76" y="21" width="168" height="168"/>
      ${[80, 64, 48, 32].map((r, i) => `<circle class="ring r${i}" cx="160" cy="105" r="${r}"/>`).join('')}<circle class="bull" cx="160" cy="105" r="16"/>
      <path class="wind" d="M20 34V12M20 13L46 17L20 24"/><g class="holes"></g><g class="aim"><circle r="26"/><path d="M-34 0H-8M34 0H8M0 -34V-8M0 34V8"/><circle class="dot" r="2.5"/></g>`) + dots(SHOTS),
    button: 'Вогонь', label: 'Мішень. Наводь пальцем або стрілками.', tip: 'Наводь пальцем по мішені, стріляй кнопкою. Вітер зліва.',
  }, ctx);
  const svg = g.$('svg'); const act = g.$('.wg-act'); const aim = g.$('.aim');
  let p = [118, 140]; let from = null; let base = null; let at = p; let n = 0; let sum = 0; let ready = true; let kick = 0;
  drag(svg, (x, y, first) => {
    if (first) { from = [x, y]; base = [...p]; return; }
    p = [clamp(base[0] + x - from[0], 40, 280), clamp(base[1] + y - from[1], 15, 195)]; // приціл іде за рухом, палець його не закриває
  });
  g.root.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (d) { e.preventDefault(); p = [clamp(p[0] + d[0], 40, 280), clamp(p[1] + d[1], 15, 195)]; }
  });
  g.loop((dt, now) => {
    kick = Math.max(0, kick - dt * 0.05);
    at = [p[0] + Math.sin(now / 710) * 9 + Math.sin(now / 290) * 3, p[1] + Math.cos(now / 930) * 10 - kick];
    aim.setAttribute('transform', `translate(${at[0]} ${at[1]})`);
  });
  act.onclick = () => {
    if (!ready || g.over) return;
    ready = false; act.disabled = true;
    const hx = at[0] + WIND; const hy = at[1];
    const r = Math.hypot(hx - 160, hy - 105);
    const pts = r <= 80 ? 10 - Math.floor(r / 8) : 0;
    sum += pts; kick = 34;
    sfx('shot', true); haptic('heavy');
    g.$('.holes').insertAdjacentHTML('beforeend', `<circle cx="${hx}" cy="${hy}" r="4"/>`);
    g.all('.breath-dots i')[n].className = pts >= 7 ? 'on even' : 'on';
    n++;
    if (n === SHOTS) { g.finish(`Разом ${sum} з 50. ${sum >= 34 ? 'Сержант мовчки обводить олівцем.' : 'Сержант каже: «Мішень жива, але налякана».'}`, sum >= 34); return; }
    g.say(`${pts ? `${pts}.` : 'Повз.'} ${n === 1 ? 'Кулю зносить праворуч: бери лівіше.' : pts >= 9 ? 'Так і тримай.' : pts >= 6 ? 'Добре.' : 'Не смикай спуск.'}`);
    setTimeout(() => { if (!g.root.isConnected || g.over) return; ready = true; act.disabled = false; sfx('clank', true); }, 950);
  };
  return g.root;
}

// ───────── Адвокат: знайти в словах свідка те, чого не могло бути ─────────
// data.rounds: [{paper: "що в документі", lines: ["фрази свідка"], lie: індекс, say: "що відповідає свідок"}]
function cross(ctx, data) {
  const g = shell('cross', {
    field: '<div class="wg-paper"></div><div class="wg-lines"></div>' + dots(data.rounds.length),
    tip: 'Прочитай папір. Потім торкнися слів свідка, які з ним не сходяться.',
  }, ctx);
  let n = 0; let wrong = 0;
  function round() {
    const r = data.rounds[n];
    g.$('.wg-paper').textContent = r.paper;
    const box = g.$('.wg-lines');
    box.innerHTML = '';
    r.lines.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = `«${t}»`;
      b.onclick = () => {
        if (i !== r.lie) { wrong++; b.disabled = true; haptic('light'); g.say(['Суддя хитає головою: «І що з того?»', 'Свідок усміхається. Не те.', 'Ні. Глянь у папір ще раз.'][(wrong - 1) % 3]); return; }
        [...box.children].forEach((x) => { x.disabled = true; });
        b.classList.add('hit');
        g.all('.breath-dots i')[n].className = 'on even';
        sfx('page', true); haptic('medium');
        g.say(r.say);
        n++;
        if (n === data.rounds.length) setTimeout(() => { if (g.root.isConnected) g.finish(r.say, wrong < 2); }, 1200);
        else setTimeout(() => { if (g.root.isConnected) { round(); g.say('Далі. Що тут не сходиться?'); } }, 2600);
      };
      box.append(b);
    });
  }
  round();
  return g.root;
}

// ───────── Прокурор: чия рука писала листа ─────────
// Рука — це нахил, ширина, висота й хвостик. data: {words: [...], people: [...], who: індекс}
const HANDS = [
  { skew: -20, w: 0.86, h: 1.1, gap: 0, tail: 'M0 0q14 7 26 -3' },
  { skew: 13, w: 1.04, h: 0.92, gap: 1, tail: 'M0 0q7 10 -4 13q-9 -1 -2 -7' },
  { skew: 0, w: 1.16, h: 0.84, gap: 2, tail: '' },
  { skew: -8, w: 0.98, h: 1.24, gap: 0.5, tail: 'M0 0l30 0' },
];
const script = (t, i) => {
  const a = HANDS[i];
  const w = (t.length * 12.2 + (t.length - 1) * a.gap) * a.w;
  return `<svg viewBox="0 0 210 56" aria-hidden="true"><g transform="translate(${Math.max(8, 105 - w / 2)} 36) skewX(${a.skew}) scale(${a.w} ${a.h})"><text style="letter-spacing:${a.gap}px" textLength="${(w / a.w).toFixed(0)}">${t}</text>${a.tail ? `<path d="${a.tail}" transform="translate(${(w / a.w + 1).toFixed(0)} -1)"/>` : ''}</g></svg>`;
};
function handwriting(ctx, data) {
  const g = shell('hand', {
    field: '<div class="wg-letter"></div><div class="wg-hands"></div>' + dots(data.words.length),
    tip: 'Угорі шматок листа. Знайди внизу ту саму руку: дивись на нахил і хвостики.',
  }, ctx);
  let n = 0; let wrong = 0;
  function round() {
    g.$('.wg-letter').innerHTML = script(data.words[n], data.who);
    const box = g.$('.wg-hands');
    box.innerHTML = '';
    HANDS.map((_, i) => i).sort(() => Math.random() - 0.5).forEach((i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-label', data.people[i]);
      b.innerHTML = script(data.people[i], i);
      b.onclick = () => {
        if (i !== data.who) { wrong++; b.disabled = true; haptic('light'); g.say(['Ні, нахил інший.', 'Схоже, але хвостик не той.', 'Не та рука.'][(wrong - 1) % 3]); return; }
        [...box.children].forEach((x) => { x.disabled = true; });
        b.classList.add('hit');
        g.all('.breath-dots i')[n].className = 'on even';
        n++; sfx('pen', true); haptic('medium');
        if (n === data.words.length) { g.finish(data.end, wrong < 2); return; }
        g.say(['Є. Перевір на другому шматку.', 'Знову той самий. Ще раз, щоб напевно.'][n - 1]);
        setTimeout(() => { if (g.root.isConnected) round(); }, 1500);
      };
      box.append(b);
    });
  }
  round();
  return g.root;
}

// ───────── Суддя: вісім гир, одна легша, терези без шкали ─────────
function scales(ctx) {
  const N = 8; const bad = Math.floor(Math.random() * N);
  const g = shell('scales', {
    field: `${svgField(320, 150, `<path class="post" d="M160 34V136M120 140H200"/><g class="beam"><path d="M58 34H262"/><circle cx="160" cy="34" r="6"/></g>
      ${['l', 'r'].map((s) => `<g class="pan ${s}"><path d="M0 0L-34 58H34Z"/><path class="dish" d="M-40 58H40Q30 74 0 74Q-30 74 -40 58Z"/><text y="52"></text></g>`).join('')}`)}
      <div class="wg-weights">${Array.from({ length: N }, (_, i) => `<button type="button">${i + 1}</button>`).join('')}</div>`,
    button: 'Зважити', label: 'Терези', tip: 'Одна з восьми гир легша. Торкнися гирі: раз — на ліву шальку, двічі — на праву.',
  }, ctx);
  const act = g.$('.wg-act'); const W = g.all('.wg-weights button');
  const point = document.createElement('button');
  point.type = 'button'; point.className = 'wg-point'; point.textContent = 'Показати легшу';
  act.after(point);
  const side = Array(N).fill(0); // 0 — на столі, 1 — ліворуч, 2 — праворуч
  let tilt = 0; let shown = 0; let tries = 0; let wrong = 0; let naming = false;
  const beam = g.$('.beam'); const pans = { l: g.$('.pan.l'), r: g.$('.pan.r') };
  const count = (s) => side.filter((x) => x === s).length;
  function draw() {
    beam.setAttribute('transform', `rotate(${shown * 9} 160 34)`);
    const dy = Math.sin(shown * 9 * Math.PI / 180) * 102;
    pans.l.setAttribute('transform', `translate(58 ${34 - dy})`); pans.r.setAttribute('transform', `translate(262 ${34 + dy})`);
  }
  const label = () => {
    ['l', 'r'].forEach((s, k) => { pans[s].querySelector('text').textContent = side.map((x, i) => (x === k + 1 ? i + 1 : '')).filter(Boolean).join(' '); });
    W.forEach((b, i) => { b.dataset.side = naming ? '' : ['', 'l', 'r'][side[i]]; b.setAttribute('aria-label', `Гиря ${i + 1}${['', ', на лівій шальці', ', на правій шальці'][side[i]]}`); });
    act.disabled = naming || !count(1) || !count(2);
  };
  g.loop((dt) => { if (Math.abs(tilt - shown) > 0.002) { shown += (tilt - shown) * Math.min(1, dt / 130); draw(); } });
  W.forEach((b, i) => {
    b.onclick = () => {
      if (naming) {
        if (i === bad) { b.classList.add('hit'); sfx('clank', true); g.finish(tries <= 3 && !wrong ? `Гиря ${i + 1}. ${tries <= 2 ? 'За два зважування, навмання так не буває.' : 'Три зважування, і без жодної помилки.'}` : `Гиря ${i + 1}. Знайшлася.`, tries <= 3 && !wrong); point.remove(); return; }
        wrong++; b.classList.add('miss'); haptic('light'); naming = false; g.root.classList.remove('naming'); point.textContent = 'Показати легшу';
        g.say(`Ні, гиря ${i + 1} чесна. Зваж ще.`); label(); return;
      }
      side[i] = (side[i] + 1) % 3; tilt = 0; haptic(); label();
      if (count(1) && count(2)) g.say(count(1) === count(2) ? 'Порівну. Можна зважувати.' : 'На шальках має бути порівну гир.');
    };
  });
  act.onclick = () => {
    if (count(1) !== count(2)) { g.say('На шальках має бути порівну гир.'); return; }
    tries++; sfx('clank', true); haptic('medium');
    tilt = side[bad] === 1 ? 1 : side[bad] === 2 ? -1 : 0; // легша шалька йде вгору
    g.say(tilt ? `${tilt > 0 ? 'Права' : 'Ліва'} важча. Отже, легша гиря ${tilt > 0 ? 'ліворуч' : 'праворуч'}.` : 'Рівно. Отже, легша лишилася на столі.');
  };
  point.onclick = () => { naming = !naming; g.root.classList.toggle('naming', naming); point.textContent = naming ? 'Ще зважити' : 'Показати легшу'; g.say(naming ? 'Котра з них?' : 'Гаразд, важ далі.'); label(); };
  draw(); label();
  return g.root;
}

// ───────── Вдома: підняти колоду всім разом, на «взяли» ─────────
const LIFTS = 6;
function lift(ctx) {
  const BEAT = 720;
  const g = shell('lift', {
    field: svgField(320, 150, `<path class="ground" d="M0 134H320"/><g class="log"><rect x="34" y="104" width="252" height="28" rx="13"/><ellipse cx="282" cy="118" rx="9" ry="14"/><ellipse cx="282" cy="118" rx="4" ry="7"/></g>
      <g class="props"></g><circle class="goal" cx="160" cy="52" r="24"/><circle class="cue" cx="160" cy="52" r="24"/>`) + dots(LIFTS),
    button: 'Взяли!', tip: 'Усі тягнуть разом. Тисни на третє слово, коли кола зійдуться: «І раз… і два… взяли!»',
  }, ctx);
  const act = g.$('.wg-act'); const cue = g.$('.cue'); const log = g.$('.log');
  let t = -900; let n = 0; let miss = 0; let hit = false; let word = -1; let y = 0;
  g.loop((dt) => {
    t += dt;
    const beat = Math.floor(t / BEAT);
    if (t >= 0 && beat !== word && beat < 3) { word = beat; g.say(['І раз…', 'І два…', 'Взяли!'][beat]); if (beat < 2) { sfx('steps', true); haptic('light'); } }
    const d = clamp((2 * BEAT - t) / (2 * BEAT), 0, 1);
    cue.setAttribute('r', 24 + d * 44);
    g.root.classList.toggle('ripe', Math.abs(t - 2 * BEAT) < 240);
    y += (n * 9 - y) * Math.min(1, dt / 160);
    log.setAttribute('transform', `translate(0 ${-y})`);
    if (t > 2 * BEAT + 330 && !hit) { miss++; hit = true; g.say('Нарізно. Колода й не ворухнулась.'); }
    if (t > 3.6 * BEAT) { t = 0; hit = false; word = -1; }
  });
  const pull = () => {
    if (hit || g.over || t < 0) return;
    hit = true;
    if (Math.abs(t - 2 * BEAT) > 240) { miss++; haptic('light'); g.say(t < 2 * BEAT ? 'Зарано, ще не всі взялися.' : 'Запізно.'); return; }
    n++; sfx('axe', true); haptic('heavy');
    g.$('.props').insertAdjacentHTML('beforeend', [46, 254].map((x) => `<rect x="${x}" y="${133 - n * 9}" width="22" height="9"/>`).join(''));
    g.all('.breath-dots i')[n - 1].className = 'on even';
    g.say('Пішла! Клин під неї.');
    if (n === LIFTS) { y = n * 9; log.setAttribute('transform', `translate(0 ${-y})`); g.finish(miss <= 2 ? 'Витягли. Дванадцятеро дихають, як один.' : 'Витягли. Спини будуть боліти тиждень.', miss <= 2); }
  };
  act.addEventListener('pointerdown', (e) => { e.preventDefault(); pull(); });
  act.addEventListener('keydown', (e) => { if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); pull(); } });
  return g.root;
}

// ───────── Депо: тримати пару на підйомі ─────────
function firebox(ctx) {
  const LO = 0.5; const HI = 0.8; const NEED = 20000; // мс рівного ходу до перевалу
  const pt = (v, r) => { const a = (-210 + v * 240) * Math.PI / 180; return `${80 + Math.cos(a) * r} ${84 + Math.sin(a) * r}`; };
  const arc = (a, b, r) => `M${pt(a, r)}A${r} ${r} 0 ${(b - a) * 240 > 180 ? 1 : 0} 1 ${pt(b, r)}`;
  const g = shell('fire', {
    field: svgField(320, 150, `<circle class="dial" cx="80" cy="84" r="60"/><path class="scale" d="${arc(0, 1, 50)}"/><path class="ok" d="${arc(LO, HI, 50)}"/><path class="hand" d="M80 84L80 40"/><circle class="pin" cx="80" cy="84" r="6"/>
      <path class="hill" d="M164 132Q230 122 262 76T306 40"/><path class="tun" d="M296 44v-14a10 10 0 0 1 20 0v14z"/><rect class="train" x="-11" y="-13" width="22" height="13" rx="3"/>`),
    button: 'Кинути вугілля', tip: 'Кидай вугілля так, щоб стрілка стояла в зеленому. Гріє воно не одразу.',
  }, ctx);
  const act = g.$('.wg-act'); const hand = g.$('.hand'); const hill = g.$('.hill'); const train = g.$('.train');
  let p = 0.56; let heat = 0.14; let way = 0; let green = 0; let all = 0; let started = false; let word = ''; let steamAt = 0;
  const len = 175; // довжину кривої питаємо, коли поле вже на сторінці
  g.loop((dt, now) => {
    if (started) {
      const s = dt / 1000;
      const burn = Math.min(heat, 0.115 * s);
      heat -= burn; p = clamp(p + burn - 0.052 * s, 0, 1);
      if (p > 0.93 && now - steamAt > 2500) { steamAt = now; p -= 0.16; heat *= 0.4; sfx('steam', true); haptic('medium'); }
      all += dt;
      const ok = p >= LO && p <= HI;
      if (ok) green += dt;
      way = Math.min(1, way + (dt / NEED) * (ok ? 1 : p < LO ? 0.35 : 0.8));
      const w = now - steamAt < 1800 ? 'Клапан! Пара пішла в небо.' : p < LO ? 'Тягне важко. Підкинь.' : p > HI ? 'Забагато. Почекай.' : way > 0.75 ? 'Тунель уже видно. Тримай.' : 'Іде рівно.';
      if (w !== word) { word = w; g.say(w); }
      if (way >= 1) g.finish(green / all > 0.65 ? 'Перевал. Стрілка як приклеєна.' : 'Перевал. Двічі здавалося, що станемо, але не стали.', green / all > 0.65);
    }
    const a = -120 + p * 240;
    hand.setAttribute('transform', `rotate(${a} 80 84)`);
    g.root.classList.toggle('ripe', p >= LO && p <= HI);
    const q = hill.getPointAtLength(way * (hill.getTotalLength() || len));
    train.setAttribute('transform', `translate(${q.x} ${q.y})`);
  });
  act.onclick = () => { if (!started) { started = true; } heat = Math.min(0.5, heat + 0.13); sfx('fire', true); haptic(); act.classList.add('hot'); setTimeout(() => act.classList.remove('hot'), 220); };
  return g.root;
}

const GAMES = { operation, lungs, bandage, shooting, cross, handwriting, scales, lift, firebox };

/** Гра за назвою зі сторінки (`game`), її дані (`data`) і відповіді: onDone(good), onSkip(). */
export const workGame = (name, ctx, data) => GAMES[name]?.(ctx, data) || null;
