# Станція Перевал. 1939

Візуальна новела для Telegram Mini App. Без збірки й залежностей (потрібен лише Node 18+).

- `npm run dev` → http://localhost:8080/?test=1 (тестова оплата Stars; `&reset=1` — нова гра)
- `npm run check` — перевірка сюжету; `npm run check:strict` — разом із зображеннями
- Деплой: будь-який статичний HTTPS-хостинг (GitHub Pages, Netlify, Vercel) → URL у @BotFather як Mini App.
- Справжні Stars: потрібен бекенд бота з `createInvoiceLink` (currency `XTR`) на `INVOICE_ENDPOINT` (src/js/config.js).
