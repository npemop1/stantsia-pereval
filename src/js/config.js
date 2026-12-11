export const CONFIG = {
  DATA_PATH: 'src/data/',
  ASSET_PATH: 'public/assets/',
  SAVE_KEY: 'pereval_save_v1',
  // Бекенд бота: POST {product, initData} -> {link}; посилання з createInvoiceLink (currency "XTR").
  INVOICE_ENDPOINT: '/api/invoice',
  // null = авто: тестова оплата поза Telegram або з ?test=1; true/false — примусово.
  TEST_PAYMENTS: null,
  // Тема інтерфейсу: 'glass' | '' (латунь) | 'paper' | 'noir' | 'board' | 'deco'. Перевизначається ?theme=...
  THEME: 'glass',
  // Шрифт тексту: 'cormorant' | 'lora' | 'ebgaramond' | 'literata' | 'ptserif' | 'alegreya' | 'spectral'. Перевизначається ?font=...
  FONT: 'lora',
  // Скін: '' (бірюзове скло) | 'amber' | 'light'. Перевизначається ?skin=...
  SKIN: 'light',
};
