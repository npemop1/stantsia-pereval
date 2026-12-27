#!/usr/bin/env node
// Прохід гри в браузері посторінково — для агента атмосфери.
// Грає як людина (заставка → «Почати» → «Далі» / вибір), на КОЖНІЙ сторінці записує,
// що реально на екрані (фон, портрет, мовець, текст, погода) і що реально грає (музика, фон звуку, ефекти).
// Знімок екрана — лише коли змінилась картинка чи портрет (решта сторінок посилається на попередній знімок).
//
//   node scripts/qa-walk.js --prefix co_,pr_,a0_ --out qa/walk/opening
//   --runs 8      скільки проходжень (кожне обирає ще не випробувані вибори); за замовчуванням — доки є нове, до 10
//   --max 400     кроків в одному проходженні
//   --start 1     з якого за рахунком вибору починати: щоб кілька паралельних проходів ішли різними дорогами
// Результат: <out>/walk.md (таблиця по сторінках), <out>/walk.json, <out>/f###.jpg.
// Потрібен Playwright (у хмарному середовищі вже стоїть). Гру не змінює.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PREFIX = arg('prefix', 'co_,pr_,a0_').split(',');
const OUT = path.resolve(ROOT, arg('out', 'qa/walk/' + PREFIX.join('').replace(/_/g, '')));
const RUNS = Number(arg('runs', 10));
const MAX = Number(arg('max', 400));
const START = Number(arg('start', 1)) - 1;
let scrollNote = false;
const PORT = 8000 + Math.floor(Math.random() * 900);
const inScope = (id) => PREFIX.some((p) => id.startsWith(p));

// Сюжет — щоб знати, куди веде кожна кнопка (для вибору ще не пройдених гілок).
const scenes = {};
for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((f) => /^act.*\.json$/.test(f))) {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data', f)));
  for (const s of d.scenes || d) scenes[s.id] = { ...s, file: f };
}

// Опис звуків: docs/SOUND_CATALOG.md, таблиця «| файл | що звучить | …».
const catalog = {};
for (const line of fs.readFileSync(path.join(ROOT, 'docs/SOUND_CATALOG.md'), 'utf8').split('\n')) {
  const m = line.match(/^\|\s*`?([a-z0-9_]+)\.mp3`?\s*\|\s*([^|]+)\|/);
  if (m) catalog[m[1]] = m[2].trim();
}
const sound = (file) => (file ? `${file.replace('.mp3', '')} (${catalog[file.replace('.mp3', '')] || 'НЕМА В КАТАЛОЗІ'})` : 'тиша');

// Що грає: перехоплюємо Web Audio. Буфер → файл, старт/стоп кожного джерела.
const AUDIO_SPY = () => {
  const urlOf = new WeakMap();
  const bufFile = new WeakMap();
  const name = (u) => String(u).split('/').pop().split('?')[0];
  const of = window.fetch;
  window.fetch = async (...a) => {
    const r = await of(...a);
    const u = String(a[0]?.url || a[0]);
    if (/\.mp3/.test(u)) { const ab = r.arrayBuffer.bind(r); r.arrayBuffer = async () => { const b = await ab(); urlOf.set(b, name(u)); return b; }; }
    return r;
  };
  const dec = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (data, ...rest) {
    const f = urlOf.get(data);
    return dec.call(this, data, ...rest).then((buf) => { bufFile.set(buf, f); return buf; });
  };
  window.__qa = { live: new Set(), shots: [] };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const file = bufFile.get(this.buffer) || '?';
    if (this.loop) { const it = { file, node: this }; window.__qa.live.add(it); this.addEventListener('ended', () => window.__qa.live.delete(it)); }
    else window.__qa.shots.push(file);
    return start.apply(this, a);
  };
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (...a) {
    for (const it of window.__qa.live) if (it.node === this) window.__qa.live.delete(it); // згасає — вже не «грає»
    return stop.apply(this, a);
  };
};

const UI_SFX = /^sfx_(click|choice|page|reveal|chapter)\.mp3$/;

async function frameState(page) {
  return page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const st = JSON.parse(localStorage.getItem('pereval_save_v1') || 'null') || {};
    const layer = [...document.querySelectorAll('.bg.show')].pop();
    const bg = layer?.style.backgroundImage.match(/assets\/(.+?)["')]/)?.[1] || null;
    const ch = $('character');
    const fx = $('fx');
    let particles = false;
    try { const d = fx.getContext('2d').getImageData(0, 0, fx.width, fx.height).data; for (let i = 3; i < d.length; i += 4 * 97) if (d[i]) { particles = true; break; } } catch { /* */ }
    const loops = [...window.__qa.live].map((x) => x.file);
    const shots = window.__qa.shots.splice(0);
    return {
      scene: st.sceneId === 'RETURN' ? st.ret : st.sceneId, page: st.page || 0, res: st.res ? st.res.i : null, date: $('date').textContent,
      bg, character: ch.hidden ? null : ch.getAttribute('src')?.replace(/^.*assets\//, ''),
      speaker: $('speaker').hidden ? '' : $('speaker').textContent, text: $('text').textContent,
      prose: $('text').classList.contains('prose'), particles,
      shake: $('app').classList.contains('shake'), flash: $('flash').classList.contains('on'),
      music: loops.filter((f) => f.startsWith('music_')).pop() || null,
      ambient: loops.filter((f) => f.startsWith('ambient_')).pop() || null,
      sfx: shots,
      choices: [...document.querySelectorAll('#choices button.choice')].map((b) => ({ text: b.querySelector('.label')?.textContent || '', ok: !b.disabled, premium: b.classList.contains('premium') })),
    };
  });
}

async function ready(page) {
  let prevN = -1; // кнопки виїжджають по одній: чекаємо, доки їх кількість перестане рости
  for (let i = 0; i < 120; i++) {
    const s = await page.evaluate(() => ({
      modal: !document.getElementById('modal').hidden,
      busy: document.getElementById('app').classList.contains('leaving') || document.getElementById('curtain').classList.contains('show'),
      n: document.querySelectorAll('#choices button.choice').length,
    }));
    if (s.modal) { // підсумок акту: «Далі»; тестова оплата (сюди не мали б потрапити) — «Скасувати»
      const cancel = page.locator('#modal [data-r="cancelled"]');
      if (await cancel.count()) { await cancel.click().catch(() => {}); await page.waitForTimeout(400); continue; }
      const go = page.locator('#modal [data-a="go"]');
      await ((await go.count()) ? go.first().click() : page.click('#modal', { position: { x: 20, y: 20 } })).catch(() => {}); await page.waitForTimeout(400); continue; }
    if (!s.busy && s.n && s.n === prevN) return true;
    // міні-гра: прохід її не грає, а пропускає
    if (!s.busy && !s.n) await page.locator('.breath-skip').click({ timeout: 300 }).catch(() => {});
    prevN = s.n;
    await page.waitForTimeout(250);
  }
  return false;
}

// Клік за текстом серед безплатних доступних кнопок; далі чекаємо, доки стара кнопка зникне з DOM.
// Інакше наступний крок бачить старі кнопки, а клікає вже по нових (виходив завжди перший вибір, а то й платний).
async function click(page, text) {
  // Підсумок акту з'являється вже ПІСЛЯ того, як нова сцена записана: старі кнопки ще в DOM, а модалка їх накриває.
  const modal = async () => !(await page.evaluate(() => document.getElementById('modal').hidden));
  if (await modal()) return 'modal';
  const btn = page.locator('#choices button.choice:not(.premium):not(.locked)').filter({ has: page.locator('.label', { hasText: text }) }).first();
  try {
    const h = await btn.elementHandle({ timeout: 10000 });
    await btn.click({ timeout: 10000 });
    await page.waitForFunction((el) => !el.isConnected, h, { timeout: 8000 }).catch(() => {});
    return true;
  } catch (e) {
    if (await modal()) return 'modal';
    await page.screenshot({ path: path.join(OUT, 'stuck.jpg'), type: 'jpeg' }).catch(() => {});
    return false;
  }
}

function pickChoice(st, taken) {
  const sc = scenes[st.scene];
  const opts = st.choices.map((c, i) => ({ ...c, i })).filter((c) => c.ok && !c.premium);
  if (!opts.length) return null;
  const target = (c) => sc?.choices?.find((x) => x.text === c.text)?.nextSceneId;
  const score = (c) => (taken.has(st.scene + '|' + c.text) ? 2 : 0) + (taken.has('scene|' + target(c)) ? 1 : 0) + (arg('start') ? ((c.i - START + 8) % 4) * 0.2 : Math.random() * 0.5);
  return opts.sort((a, b) => score(a) - score(b))[0];
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^f\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(OUT, f));
  const server = spawn(process.execPath, [path.join(__dirname, 'dev-server.js'), String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 600));
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const taken = new Set();
  const frames = new Map(); // ключ сторінки → запис
  const shots = new Map();  // bg|character → файл знімка
  const runs = [];
  let errors = [];
  let dry = 0;

  for (let run = 1; run <= RUNS && dry < 2; run++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { if (!localStorage.getItem('pereval_ui_v1')) localStorage.setItem('pereval_ui_v1', JSON.stringify({ fs: 1, pause: 2 })); });
    await ctx.addInitScript(() => localStorage.setItem('pereval_pace_v1', '2000')); // звуки чекають читання (cues.js): прохід «читає» миттєво
    await ctx.addInitScript(AUDIO_SPY);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`прохід ${run}: ${e.message}`));
    await page.goto(`http://localhost:${PORT}/?test=1&nosw&reset`);
    await page.click('#titleBtns button[data-t="new"]');
    await page.click('[data-a="mode_story"]');
    const pathIds = [];
    let fresh = 0;
    let entered = false;
    let lastScene = null; // сцена, де зроблено вибір (наслідок показується вже з id наступної)
    for (let step = 0; step < MAX; step++) {
      if (!(await ready(page))) { errors.push(`прохід ${run}: застряг після ${pathIds.at(-1)}`); break; }
      let st = await frameState(page);
      if (!st.scene) break;
      if (!inScope(st.scene)) {
        if (entered) break; // ділянка скінчилась (вихід з ділянки — 'RETURN' сюди не потрапляє, див. frameState)
        // ще не дійшли до ділянки: гортаємо швидко, нічого не записуємо
        const b = pickChoice(st, taken);
        if (!b) { errors.push(`прохід ${run}: нема доступного вибору в ${st.scene}`); break; }
        taken.add(st.scene + '|' + b.text); // щоб наступне проходження пішло іншою дорогою (інший фах тощо)
        await page.evaluate(() => { document.getElementById('app').classList.remove('shake'); document.getElementById('flash').classList.remove('on'); });
        const ok = await click(page, b.text);
        if (!ok) { errors.push(`прохід ${run}: кнопка не натискається в ${st.scene}`); break; }
        continue;
      }
      entered = true;
      const shownAt = Date.now();
      await page.waitForTimeout(400);
      if (await page.evaluate(() => !document.getElementById('modal').hidden)) continue; // підсумок акту накрив екран — спершу закрити
      // клік Playwright прокручує контейнери, щоб показати кнопку (палець так не робить) — вертаємо, інакше знімок зсунутий
      const scrolled = await page.evaluate(() => { const out = []; for (const el of [document.scrollingElement, ...document.querySelectorAll('body *')]) if (el && el.id !== 'dialog' && (el.scrollTop || el.scrollLeft)) { out.push(el.id || el.className || el.tagName); el.scrollTop = 0; el.scrollLeft = 0; } return out; });
      if (scrolled.length && !scrollNote) { scrollNote = true; console.log('прокрутку скинуто:', scrolled.join(', ')); }
      st = await frameState(page);
      const key = `${st.scene}|${st.res !== null ? 'r' + st.res + ':' + st.text.slice(0, 40) : st.prose ? 'p' + st.page : 'text'}`;
      const isNew = !frames.has(key);
      if (isNew) {
        await page.waitForTimeout(2000); // звуки сторінки стартують із затримкою до ~2 с
        const later = await frameState(page);
        later.sfx = [...st.sfx, ...later.sfx];
        later.shake ||= st.shake; later.flash ||= st.flash;
        st = later;
        const look = `${st.bg}|${st.character}`;
        if (!shots.has(look)) {
          const file = `f${String(shots.size + 1).padStart(3, '0')}.jpg`;
          await page.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 70 });
          shots.set(look, file);
        }
        st.shot = shots.get(look);
        st.sfx = st.sfx.filter((f) => !UI_SFX.test(f));
        if (st.res !== null) st.choiceIn = lastScene;
        st.first = frames.size + 1;
        st.from = pathIds.at(-1) || null; // звідки прийшли — для переходів звуку
        frames.set(key, st);
        fresh++;
      }
      pathIds.push(key);
      // кружляння (та сама сторінка вчетверте за проходження) — нового не буде, закінчуємо проходження
      if (pathIds.filter((k) => k === key).length > 3) { errors.push(`прохід ${run}: кружляє на ${key}`); break; }
      if (st.res === null) lastScene = st.scene;
      taken.add('scene|' + st.scene);
      const btn = st.choices.length === 1 && /^Далі/.test(st.choices[0].text) ? { i: 0, text: 'Далі' } : pickChoice(st, taken);
      if (!btn) break;
      if (btn.text !== 'Далі') taken.add(st.scene + '|' + btn.text);
      // звуки сторінки звучать із затримкою до ~2,3 с: якщо гортати швидше, вони «перескочать» на наступну сторінку
      if (/[sS]fx"/.test(JSON.stringify(scenes[st.scene] || ''))) await page.waitForTimeout(Math.max(0, 2400 - (Date.now() - shownAt)));
      // трус і спалах лишають клас після анімації — знімаємо, щоб на наступній сторінці бачити лише нові
      await page.evaluate(() => { document.getElementById('app').classList.remove('shake'); document.getElementById('flash').classList.remove('on'); });
      const ok = await click(page, btn.text);
      if (!ok) { errors.push(`прохід ${run}: кнопка не натискається в ${st.scene}`); break; }
    }
    runs.push({ run, steps: pathIds.length, fresh, last: pathIds.at(-1) });
    console.log(`прохід ${run}: ${pathIds.length} сторінок, нових ${fresh}, останнє ${pathIds.at(-1)}`);
    dry = fresh ? 0 : dry + 1;
    await ctx.close();
  }
  await browser.close();
  server.kill();

  // Звіт: сторінки в порядку першої появи, з попередньою сторінкою для переходів звуку.
  const list = [...frames.values()];
  const esc = (s) => String(s || '').replace(/\|/g, '/').replace(/\n+/g, ' ⏎ ');
  const md = [`# Прохід у браузері: ${PREFIX.join(' ')} · ${new Date().toISOString().slice(0, 16)}`,
    `Проходжень: ${runs.length}; сторінок: ${list.length}; знімків (різних кадрів): ${shots.size}. Помилки JS / застрягання: ${errors.length ? errors.join('; ') : 'нема'}.`,
    `Сцени ділянки, яких прохід не побачив: ${Object.keys(scenes).filter((id) => inScope(id) && !list.some((f) => f.scene === id)).join(', ') || 'нема'}.`,
    '', 'Звук: «музика» і «фон» — петлі, що реально звучать на цій сторінці; «ефекти» — разові звуки, що прозвучали на ній. Опис треку — з docs/SOUND_CATALOG.md.', ''];
  for (const f of list) {
    const prev = f.from ? frames.get(f.from) : null;
    const where = f.res !== null ? `наслідок ${f.res + 1} вибору в ${f.choiceIn || '?'} (далі — ця сцена)` : f.prose ? `сторінка ${f.page + 1}` : 'основний текст';
    md.push(`## ${f.first}. ${f.scene} · ${where} · ${f.date}`, `Знімок: ${f.shot}`,
      `Фон: ${f.bg || '—'} · Портрет: ${f.character || '—'} · Мовець: ${f.speaker || '—'} · Погода на екрані: ${f.particles ? 'є частинки' : 'нема'}${f.shake ? ' · трус' : ''}${f.flash ? ' · спалах' : ''}`,
      `Музика: ${sound(f.music)}${prev && prev.music !== f.music ? '  ← ЗМІНИЛАСЬ' : ''}`,
      `Фон звуку: ${sound(f.ambient)}${prev && prev.ambient !== f.ambient ? '  ← ЗМІНИВСЯ' : ''}`,
      `Ефекти: ${f.sfx.length ? f.sfx.map(sound).join(', ') : '—'}`,
      `Текст: ${esc(f.text)}`,
      `Кнопки: ${f.choices.map((c) => esc(c.text) + (c.ok ? '' : ' 🔒')).join(' · ')}`, '');
  }
  fs.writeFileSync(path.join(OUT, 'walk.md'), md.join('\n'));
  fs.writeFileSync(path.join(OUT, 'walk.json'), JSON.stringify({ prefix: PREFIX, runs, errors, frames: list }, null, 1));
  console.log(`${list.length} сторінок, ${shots.size} знімків, ${runs.length} проходжень → ${path.relative(ROOT, OUT)}/walk.md`);
  if (errors.length) console.log('Помилки:', errors.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
