// Офлайн-кеш. Код і сюжет: спершу мережа (щоб оновлення приходили одразу), без мережі — з кешу.
// Картинки, звук, шрифти: спершу кеш (вони не змінюються), тож переглянуте відкривається й без інтернету.
const CACHE = 'pereval-v35'; // v2: замінено sfx_cry
const SHELL = ['./', 'index.html', 'src/css/style.css', 'src/css/themes/glass.css', 'src/css/skins/light.css',
  'src/js/main.js', 'src/js/engine.js', 'src/js/config.js', 'src/js/tg.js', 'src/js/rhythm.js', 'src/js/audio.js', 'src/js/trailer.js', 'src/js/cues.js', 'src/js/sfx-words.js', 'src/js/icons.js', 'src/js/minigame.js', 'src/js/minigame-work.js',
  'src/data/manifest.json', 'src/data/riddles.json', 'src/data/trailers.json'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    // Увесь сюжет (~1.6 МБ) кладемо одразу, щоб гра йшла без зв'язку з будь-якого місця.
    const m = await (await fetch('src/data/manifest.json')).json();
    await c.addAll(m.acts.map((a) => 'src/data/' + a.file)).catch(() => {});
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.includes('telegram.org') || req.url.includes('/api/')) return;
  const url = new URL(req.url);
  const media = /\.(webp|png|jpe?g|mp3|woff2?|ttf)$/.test(url.pathname) || url.host.includes('fonts.g');
  e.respondWith(media ? cacheFirst(req) : networkFirst(req));
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  try {
    // no-cache: щоразу питати сервер, чи файл новий. Інакше після оновлення новий код може взяти старі стилі з кешу браузера.
    // Для самої сторінки (navigate) браузер не дає міняти параметри запиту, тому беремо лише адресу.
    const res = await fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' });
    if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
    return res;
  } catch {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error('offline');
  }
}
