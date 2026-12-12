# Станція Перевал. 1939 — Telegram Mini App (візуальна новела)

Карпатське вузлове залізничне містечко, 1920–1945. Вибори, стати, фах, оплата Telegram Stars.
Мова спілкування з користувачем і всіх текстів гри: українська. Без збірки, без залежностей.

## Структура
```
index.html                 точка входу (Telegram WebApp SDK підключено тут)
src/js/config.js           шляхи, API_BASE (сервер оплати), режим тестової оплати
src/js/engine.js           завантаження актів, requires, effects, підказки на кнопках
src/js/tg.js               Telegram WebApp + Stars (openInvoice) + тестовий інвойс
src/js/main.js             рендер сцени, анімації, збереження (localStorage)
src/js/audio.js            звук: ембієнт (цикл, перехід), sfx click/choice, mute, пауза у фоні
src/js/icons.js            SVG-іконки статів (ключ = назва стату)
src/css/style.css          базові стилі; src/css/themes/*.css — теми (CONFIG.THEME або ?theme=)
src/data/manifest.json     ЄДИНЕ джерело: стати, фахи, список актів, стартова сцена
src/data/actN_*.json       сюжет, один файл на акт
public/assets/backgrounds/ фони 9:16 (.webp, q74)  characters/ персонажі (.webp, прозоре тло)  audio/ звук (.mp3)
sw.js                      офлайн-кеш (код/сюжет — мережа першою, картинки/звук — кеш першим; ЗАМІНИВ картинку з тією ж назвою → підняти CACHE 'pereval-vN')
scripts/validate-story.js  перевірка сюжету (npm run check)
scripts/dev-server.js      локальний сервер (npm run dev → http://localhost:8080/?test=1)
VISUAL_ASSETS.md           черга зображень для генерації в Gemini
STORY_BIBLE.md             світ, герої, акти, таємниця, фінали (читати лише потрібний розділ)
```

## Стати (ключі тільки англійською, підписи — у manifest.json)
`resilience` Стійкість · `influence` Вплив · `humanity` Людяність · `wits` Кмітливість ·
`health` Здоров'я (0 → кінець гри) · `profession`: `none` Без фаху | `lawyer` Юрист | `medic` Медик | `military` Військовий.
`title` — посада на значку (setTitle): «Студент права», «Суддя», «Поручник», «Ухилянт»…
Числові стати 0–10, рушій обрізає межі (свій `max` у manifest). Системні: `money` Гроші (0–999, підпис валюти `state.currency`; витрата `effects.money:-N` сама блокує вибір, якщо не вистачає) ·
`suspicion` Підозра влади (0–10, гравцю — лише око: 2/5/8 червоніє) · `rank` Посада 0–5 (у HUD не видно; `requires.rank` — права високих посад).

## Сюжет: модульне зберігання
- Акти й роки — у STORY_BIBLE.md («Акти»). Файли `actN_<назва>.json`, префікс id `aN_`.
- Новий акт: створити файл + додати рядок у `manifest.json` → `acts`. Рушій вантажить акт ліниво.
- Сцена: `{id, bg?, character?, ambient?, speaker?, pages?, text, choices[]}`. `pages`: ["проза",…] — сторінки-передісторії з кнопкою «Далі» перед text. Акт може мати `epigraph` (на заставці). Стат з'являється в HUD, коли вперше змінився (з поясненням `about` з manifest).
- Звук сцени: `sfx`: "whistle"|"siren"|"bell"|"cry"… (грає при вході в сцену; список SFX в audio.js). Ембієнти: home, rain, city, battle, prison, forest, office, bells, mountains, school, station_1928, station_war, train, wind. Тема заставки music_title.mp3 (playMusic). Музика настрою: поле сцени `music` (calm|tension|battle|sad|holiday|null), без поля — за ембієнтом (MOOD_BY_AMB у main.js), фінали — sad, свята (id з xmas/_ny/easter) — holiday; файли audio/music_<настрій>.mp3 (зараз синтезовані заглушки — замінити справжніми треками). Гучності music/amb/sfx і вібрація — у Налаштуваннях.
- Кадр живе: сторінка `pages` і рядок наслідку можуть мати `bg`, `character` (null — сховати), `speaker`, `fx` (snow|rain|ash|dust|none; без поля сніг/дощ — за назвою фону), `hit` (shake|flash|boom), `sfx`. Сцена теж може мати `fx`/`hit`. Зміни тримаються до кінця сцени. Правило користувача: картинка/портрет міняється кожні 3–5 реплік.
- Наслідок вибору: `result`: ["рядок" | {text, bg?, character?, sfx?, hit?, requires?}] (і `failResult` для провалу chance) — показується на тому ж кадрі з «Далі», потім нова сцена. Користувач хоче наслідки ПІСЛЯ КОЖНОГО вибору в усіх актах (зроблено: пролог, акт 0).
- `date`: "Осінь 1926" — дата в HUD, тримається до наступної сцени з датою. Сторінка `pages` може бути `{text, requires?, sfx?, ambient?}` (`sfx:"cry"` — звук на сторінці; `ambient` діє до кінця сцени).
- Стосунки: `manifest.relations` {id: {name, flags:{прапорець: вага}, love?, dead?}} — рушій сам показує на кнопці «Ліна запам'ятає» і рахує статус у меню «Стосунки». Новий прапорець людини — додати сюди з вагою.
- Старт гри: заставка (титульний екран у main.js → titleScreen), далі `co_01` (act_coldopen.json — флешфорвард 1942, гачок), потім пролог act_prologue.json, префікс `pr_`. Меню «Герой»: портрет героя за віком/фахом/прапорцями (heroPortraits у main.js, файли characters/andriy_*.webp). Стиль — книжкова новела: багато прози між виборами. `ambient`: "audio/x.mp3" — грати, null — тиша, немає поля — лишити поточний.
- Вибір: `{text, nextSceneId, effects?, requires?, setProfession?, setTitle?, setFlags?, premium?, chance?}`.
  - `chance`: `{"base":0.2,"bonus":{"resilience":0.03},"bonusFlags":{"trained":0.3},"fail":"a3_x_dead"}` — кидок; провал веде на `fail`. Вишкіл: `trained` (військова школа) > `basic_training` (доброволець) > нічого (мобілізований).
  - `effects`: `{"wits":1,"health":-1}`; `requires`: `{"wits":3,"profession":["medic"],"flags":["x"],"notFlags":["y"]}`.
  - `currency`: `{"name":"руб.","rate":0.5}` — нова влада: гроші × rate, нова валюта.
  - Сцена `redirect`: `[{"requires":{"suspicion":8},"to":"a4_arrest"}]` — одразу перекидає, якщо умова виконана.
  - Спільні сцени (свята): redirect з `"ret":true` запам'ятовує сцену, вибір `nextSceneId:"RETURN"` повертає туди. Свята: a2_xmas_* (Різдво 1938), a4_ny_* (Новий рік і таємний Святвечір 1941), a4_easter_* (Великдень 1941); вхід — redirect з notFlags xmas38/ny41/easter41.
  - `hideLocked: true` у виборі — не показувати його зовсім, якщо requires не виконано (вибори для іншої лінії).
  - Фінал: сцена з «Кінець.» + рядок у `manifest.endings` {id: назва} (колекція фіналів) + підказка в `manifest.endingHints` {id: «де шукати»}. Заглушка з «у роботі» показується як «Далі буде» з кнопкою «Крок назад».
  - `premium`: `{"product":"id","stars":25}` — ціну задає бекенд, тут лише показ.
- Інтерфейс: Налаштування (розмір тексту --fs, пауза на картинці; localStorage pereval_ui_v1); підсумок акту (actSummary у main.js: важливі вибори = ті, що ставлять прапорці/фах/посаду).
- Режими: «Історія»/«Реалістичний» + прапорець state.iron «Залізний» (без історії, слотів і кроку назад; фінали в pereval_endings_iron_v1, 🔒). «Нова гра+»: вибори, які гравець робив, — pereval_seen_v1 (сцена|текст вибору); після першого фіналу невипробувані позначаються «нове» там, де гравець уже бував (вимикач у Налаштуваннях, ui.ngp).
- Збереження: автослот на початку акту + 3 слоти (localStorage pereval_slots_v1, у реалістичному режимі нема); журнал state.log (80 записів, поза знімками «Кроку назад»). Якщо сцена не відкрилась — choose() вертає гравця до вибору з приміткою.
- Голоси мовців (main.js VOICES): family/friend/power — свій шрифт імені й колір рамки; нового важливого мовця додати в регулярку. Текст — шрифт CONFIG.FONT (--read), вибори — Manrope.
- Підказки статів на кнопках рушій генерує сам з `effects`/`requires` — не дублювати в тексті.
- Чотири шляхи й перехресні сцени між ними — STORY_BIBLE.md («Чотири шляхи», «Перехресні сцени»).

## Telegram Stars
- Бой: бекенд бота робить `createInvoiceLink` (currency `XTR`, provider_token порожній), фронт → `openInvoice`.
- Тест: поза Telegram або `?test=1` — модалка-імітація оплати, бекенд не потрібен.
- Сервер: приватний репо npemop1/stantsia-pereval-server (Cloudflare Worker): /api/invoice, /api/purchases, /api/content, вебхук Telegram. Ціни — лише в його src/catalog.js. CONFIG.API_BASE = адреса воркера; без неї або в BETA оплата імітується.
- Куплене належить гравцю, а не збереженню: localStorage pereval_owned_v1 + відновлення з сервера на старті (restorePurchases у tg.js).
- Платні гілки пишуться ЛИШЕ в приватному репо (content/<товар>.json), id сцен `pd:<товар>:<назва>`; premium-вибір веде на `pd:...`. Без покупки/сервера — «Далі буде». Старі заглушки aN_paid_* у публічних актах — замінити на pd: при написанні гілки.

## Правила економії токенів (ОБОВ'ЯЗКОВО)
- НЕ читати файли «для огляду». Читати лише файл акту, який редагуєш, і manifest.json за потреби.
- НЕ читати JS/CSS, якщо задача не про рушій чи UI. Схема сцени — вище, цього досить.
- Великі JSON актів читати частинами (grep по id), а не цілком.
- Після змін сюжету — `node scripts/validate-story.js` замість ручної перевірки посилань.
- Графіку не описувати в чаті: записати у VISUAL_ASSETS.md (скіл visual-request), у чаті — 1–2 рядки.
- Відповіді користувачу короткі; не переказувати вміст файлів.

## Скіли (.claude/skills/)
- `write-scene` — додати/змінити сцени.  `visual-request` — замовити графіку.  `check-story` — валідація.
- `human-craft` — ОБОВ'ЯЗКОВО застосовувати до будь-яких нових/змінених сцен, діалогів, коду та UI: жива мова епохи без AI-кліше, простий код.
