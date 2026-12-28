import { CONFIG } from './config.js';

export const tg = window.Telegram?.WebApp;
export const inTelegram = Boolean(tg?.initData);
export const testPayments = CONFIG.TEST_PAYMENTS ?? (CONFIG.BETA || !CONFIG.API_BASE || !inTelegram || new URLSearchParams(location.search).has('test'));

// Тестовий код із групи розробника (/tester у боті): платні гілки з сервера без покупки. Живе лише в адресі.
const tester = new URLSearchParams(location.search).get('tester');

// Куплені гілки належать гравцеві, а не збереженню: тримаємо окремо й звіряємо з сервером.
const OWNED_KEY = 'pereval_owned_v1';
const ownedSet = new Set(JSON.parse(localStorage.getItem(OWNED_KEY) || '[]'));
export const isOwned = (product) => ownedSet.has(product);
export function markOwned(product) {
  ownedSet.add(product);
  localStorage.setItem(OWNED_KEY, JSON.stringify([...ownedSet]));
}

async function api(path, body = {}) {
  const res = await fetch(CONFIG.API_BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, initData: tg?.initData }),
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

/** Відновити покупки з сервера (новий телефон, очищена пам'ять). Тихо, без помилок назовні. */
export async function restorePurchases() {
  if (testPayments) return;
  try {
    const { owned = [] } = await api('/api/purchases');
    ownedSet.clear();
    owned.forEach((p) => ownedSet.add(p));
    localStorage.setItem(OWNED_KEY, JSON.stringify(owned));
  } catch (e) { console.warn('[stars] покупки не відновлено', e); }
}

/** Сцени платної гілки з сервера: {scenes:[...]} або null, якщо ще не написана / не куплена. */
export async function paidContent(product) {
  if (testPayments && !tester) return null;
  try { return await api('/api/content', tester ? { product, tester } : { product }); } catch { return null; }
}

export function initTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  // На телефоні — на весь екран (Bot API 8.0+), і щоб прокрутка діалогу не закривала гру свайпом.
  if (['ios', 'android'].includes(tg.platform)) {
    try { tg.requestFullscreen?.(); } catch { /* старий клієнт */ }
  }
  try { tg.disableVerticalSwipes?.(); } catch { /* старий клієнт */ }
  tg.setHeaderColor?.('#1b1712');
  tg.setBackgroundColor?.('#1b1712');
}

// Вібрація на дотик (ритми подій — rhythm.js): легкий дотик на «Далі», середній на виборі, сильний на важливому; «сповіщення» — провал кидка, фінал, кінець акту.
// У пам'яті: '1' — вимкнено, '2' — сильна (усе на щабель міцніше), решта — звичайна.
const HAPTIC_KEY = 'pereval_haptic_off';
const IMPACTS = ['light', 'medium', 'heavy'];
export const hapticLevel = () => ({ 1: 0, 2: 2 }[localStorage.getItem(HAPTIC_KEY)] ?? 1); // 0 вимкнено, 1 звичайна, 2 сильна
export const setHapticLevel = (n) => localStorage.setItem(HAPTIC_KEY, ['1', '0', '2'][n]);
export const impact = (type) => tg?.HapticFeedback?.impactOccurred(type); // сирий поштовх, для rhythm.js
export function haptic(type = 'light') {
  const level = hapticLevel();
  if (level) impact(level === 2 ? IMPACTS[Math.min(2, IMPACTS.indexOf(type) + 1)] : type);
}
export const hapticNote = (type) => hapticLevel() && tg?.HapticFeedback?.notificationOccurred(type);

/** Купівля за Stars. Повертає 'paid' | 'cancelled' | 'failed' | 'pending'. */
export async function buyWithStars(product, stars, title) {
  if (testPayments) return fakeInvoice(title || { undo: 'Крок назад', hint: 'Підказка' }[product] || product, stars);
  try {
    const { link, owned } = await api('/api/invoice', { product });
    if (owned) return 'paid'; // уже куплено раніше (інший пристрій)
    return await new Promise((resolve) => tg.openInvoice(link, resolve));
  } catch (e) {
    console.error('[stars]', e);
    return 'failed';
  }
}

// Локальна імітація інвойсу (без бекенду і без справжніх Stars).
function fakeInvoice(title, stars) {
  const modal = document.getElementById('modal');
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-title">Тестова оплата</div>
      <p>Товар: <b>${title}</b><br>Ціна: <b>⭐ ${stars}</b></p>
      <p class="muted">Справжні Stars не списуються.</p>
      <button data-r="paid" class="pay">Оплатити (тест)</button>
      <button data-r="failed" class="ghost">Імітувати помилку</button>
      <button data-r="cancelled" class="ghost">Скасувати</button>
    </div>`;
  modal.hidden = false;
  return new Promise((resolve) => {
    modal.onclick = (e) => {
      const r = e.target.dataset?.r;
      if (!r) return;
      modal.hidden = true;
      modal.onclick = null;
      resolve(r);
    };
  });
}

/** Поділитися текстом у Telegram (тестер сам обирає, кому). Поза Telegram — копія в буфер. */
export async function shareText(text) {
  if (inTelegram && tg.openTelegramLink) {
    tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent('https://t.me/pereval1939_bot') + '&text=' + encodeURIComponent(text));
    return 'shared';
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
