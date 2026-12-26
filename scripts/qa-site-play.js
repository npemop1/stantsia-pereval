// Проходження на САЙТІ в iframe-ах: вбудований браузер, сторінка гри з ?test=1&tester=<код>. Виконувати через javascript_tool.
// window.QA_PRODUCTS=['товар'], window.QA_PRE=/^a6_/ задати до запуску; платні сцени й коди сюди не писати.
// 1) Вставити цей файл (PRODUCTS — платні гілки акту). 2) Наповнити G.q записами:
//    {p,sc,prof,fl:[прапорці],pool:[випадкові прапорці],btn:'частина тексту платної кнопки',seed,hi:1 — невдалі кидки,ret}
//    ret — справжня сцена, звідки redirect; починати краще з неї самої (sc), а не зі спільної сцени.
// 3) for(let i=0;i<10;i++)G.work(); далі раз на 25 с: G.st(). Рідкісна сцена: sc:'pd:товар:сцена', btn:''.
// Безплатний акт: G.free (платні кнопки оминає), PRE — префікс сцен. Після роботи повернути localStorage користувача.
const PRODUCTS = (window.QA_PRODUCTS || ''), PRE = window.QA_PRE;
const cfg = (await import('./src/js/config.js')).CONFIG, T = new URLSearchParams(location.search).get('tester');
window.__paid = {};
for (const p of PRODUCTS) { const r = await fetch(cfg.API_BASE + '/api/content', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: p, tester: T }) }); __paid[p] = r.ok ? await r.json() : { scenes: [] }; }
const G = window.G = { cache: {}, shown: {}, runs: [], bad: [], cnt: {}, prod: {}, ends: {}, q: [], active: 0 };
for (const p in __paid) for (const s of __paid[p].scenes) G.prod[s.id] = s;
G.html = (await (await fetch('index.html')).text()).replace(/<script src="https:\/\/telegram[^>]*><\/script>/, '').replace(/<link rel="(preconnect|stylesheet)" href="https[^>]*>/g, '');
G.man = await (await fetch('src/data/manifest.json')).json();
G.fetch = async (u, o) => { const k = u + (o?.body || ''); G.cache[k] ??= fetch(u, o).then(async (r) => [await r.text(), r.status]); const [t, s] = await G.cache[k]; if (s >= 400) delete G.cache[k]; return new Response(t, { status: s }); };
G.pre = `<script>(()=>{const P=parent.G,I=P.init,m=I.ls;const st={getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]},clear(){}};Object.defineProperty(window,'localStorage',{value:st});window.__ls=m;const o=window.setTimeout.bind(window);window.setTimeout=(f,t,...a)=>o(f,Math.min(+t||0,t>3000?400:3),...a);window.requestAnimationFrame=f=>o(()=>f(performance.now()),120);window.cancelAnimationFrame=clearTimeout;window.requestIdleCallback=()=>0;let s=I.seed;Math.random=()=>{s=(s*1103515245+12345)&0x7fffffff;return I.hi?1-(s/0x7fffffff)*.15:s/0x7fffffff};window.fetch=P.fetch;window.AudioContext=window.webkitAudioContext=undefined;const err=e=>P.bad.push([I.tag,'JS',String(e.message||e.reason).slice(0,150)]);addEventListener('error',err);addEventListener('unhandledrejection',err);console.error=(...a)=>{P.bad.push([I.tag,'ce',a.map(x=>x?.message||x).join(' ').slice(0,150)])};HTMLImageElement.prototype.decode=()=>Promise.resolve();navigator.serviceWorker&&(navigator.serviceWorker.register=()=>Promise.resolve())})()<\/script>`;
G.stats = (r) => { const o = {}; for (const [k, v] of Object.entries(G.man.stats)) o[k] = v.start ?? 0; for (const k of ['resilience', 'influence', 'humanity', 'wits', 'health']) o[k] = 2 + Math.floor(r() * 7); o.money = Math.floor(r() * 120); o.suspicion = Math.floor(r() * 4); return o; };
const play = (mine, free) => async (e) => {
  G.active++; const tag = e.p + '#' + e.seed; let q = e.seed * 7919 + 1; const r = () => { q = (q * 1103515245 + 12345) & 0x7fffffff; return q / 0x7fffffff; };
  const st = { sceneId: e.sc, stats: G.stats(r), profession: e.prof, title: '', flags: [...new Set([...(e.fl || []), ...(e.pool || []).filter(() => r() < .45)])], purchases: [], currency: 'руб.', known: [], page: 99, history: [], log: [], mode: 'story', ret: e.ret || null };
  const log = { tag, end: null, n: 0, pay: 0 }, f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:-2000px;top:0;width:390px;height:844px;border:0'; document.body.append(f);
  G.init = { hi: e.hi, tag, seed: e.seed * 31 + 7, ls: { pereval_save_v1: JSON.stringify(st), pereval_ui_v1: '{"fs":1,"pause":2}' } };
  const d = f.contentDocument; d.open(); d.write(G.html.replace('<head>', '<head>' + G.pre)); d.close();
  const w = f.contentWindow, $ = (x) => w.document.getElementById(x), sl = (ms) => new Promise((z) => setTimeout(z, ms));
  let last = Date.now(), inP = false, sc = ''; const T0 = last;
  try { while (true) {
    await sl(8);
    if (Date.now() - last > 25000) { G.bad.push([tag, 'застряг', sc, $('text')?.textContent?.slice(0, 80)]); break; }
    if (Date.now() - T0 > 200000) { log.end = 'час'; break; }
    const m = $('modal'); if (!m) continue;
    const cb = w.document.querySelector('[data-t=continue]'); if (cb && !$('title').classList.contains('out')) { cb.click(); last = Date.now(); continue; }
    if (!m.hidden) { if (m.querySelector('[data-r=paid]')) log.pay++; (m.querySelector(free ? '[data-r=cancelled],[data-a=go]' : '[data-r=paid],[data-a=go]') || m.querySelector('button'))?.click(); last = Date.now(); continue; }
    if ($('app').classList.contains('leaving') || $('dialog').classList.contains('turn')) continue;
    const s = JSON.parse(w.__ls.pereval_save_v1); sc = s.sceneId; const tx = $('text').textContent, box = $('choices');
    const B = [...box.querySelectorAll('button.choice')], sk = w.document.querySelector('.breath-skip'), fin = box.querySelector('.ending-note');
    if (/Далі буде/.test(box.textContent)) { G.bad.push([tag, 'Далі буде', sc]); break; }
    if (mine(sc)) { inP = true; G.shown[sc] = (G.shown[sc] || 0) + 1; if (!tx.trim() || /undefined|\[object/.test(tx)) G.bad.push([tag, 'текст', sc, tx.slice(0, 60)]); if (fin) { G.ends[sc] = (G.ends[sc] || 0) + 1; log.end = 'фінал ' + sc; break; } }
    else if (inP && !s.res) { log.end = sc; log.date = $('date').textContent; break; }
    let on = B.filter((b) => !b.disabled); if (free && on.some((b) => !b.classList.contains('premium'))) on = on.filter((b) => !b.classList.contains('premium'));
    if (!on.length) { if (sk) { sk.click(); last = Date.now(); await sl(20); continue; } if (!B.length) continue; G.bad.push([tag, 'нема вибору', sc]); break; }
    let b;
    if (!inP) { b = on.find((x) => x.textContent.includes(e.btn)) || (on.length === 1 ? on[0] : null); if (!b) { G.bad.push([tag, 'нема кнопки', sc]); break; } }
    else { const key = (x) => sc + '|' + x.querySelector('.label')?.textContent, min = Math.min(...on.map((x) => G.cnt[key(x)] || 0)), c = on.filter((x) => (G.cnt[key(x)] || 0) === min); b = r() < .85 ? c[Math.floor(r() * c.length)] : on[Math.floor(r() * on.length)]; if (on.length > 1) G.cnt[key(b)] = (G.cnt[key(b)] || 0) + 1; }
    log.n++; last = Date.now(); b.click();
    for (let g = 0; g < 400; g++) { await sl(5); if (!m.hidden || $('text').textContent !== tx || $('app').classList.contains('leaving') || $('dialog').classList.contains('turn')) break; }
  } } catch (x) { G.bad.push([tag, 'бот', String(x)]); }
  f.remove(); G.runs.push(log); G.active--; return log;
};
G.run = play((id) => id.startsWith('pd:'), false); G.free = play((id) => PRE.test(id), true);
G.work = async (free) => { while (G.q.length) await (free ? G.free : G.run)(G.q.shift()); };
G.st = () => JSON.stringify({ left: G.q.length, active: G.active, runs: G.runs.length, miss: Object.keys(G.prod).filter((i) => !G.shown[i]), bad: G.bad.slice(-12), nb: G.bad.length, ends: G.ends });
