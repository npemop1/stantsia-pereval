export const CONFIG = {
  DATA_PATH: 'src/data/',
  ASSET_PATH: 'public/assets/',
  SAVE_KEY: 'pereval_save_v1',
  // Сервер оплати (Cloudflare Worker з приватного репо stantsia-pereval-server), напр. 'https://pereval-api.xxx.workers.dev'.
  // Порожньо — сервера ще нема, оплата лише імітується.
  API_BASE: 'https://stantsia-pereval-server.vvana5230.workers.dev',
  // null = авто: імітація в беті, без API_BASE, поза Telegram або з ?test=1; true/false — примусово.
  TEST_PAYMENTS: null,
  // Бета-тест: оплата лише імітується, у шапці «БЕТА», у меню — «Повідомити про помилку». Перед релізом: false.
  BETA: true,
  VERSION: 'beta-1',
  // Тема інтерфейсу: 'glass' | '' (латунь) | 'paper' | 'noir' | 'board' | 'deco'. Перевизначається ?theme=...
  THEME: 'glass',
  // Шрифт тексту: 'cormorant' | 'lora' | 'ebgaramond' | 'literata' | 'ptserif' | 'alegreya' | 'spectral'. Перевизначається ?font=...
  FONT: 'lora',
  // Скін: '' (бірюзове скло) | 'amber' | 'light'. Перевизначається ?skin=...
  SKIN: 'light',
};
