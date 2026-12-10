---
name: write-scene
description: Додати або змінити сцени новели в JSON-файлах актів (src/data/actN_*.json) з requires, effects, вибором фаху та гілками війни.
---
# write-scene

## Кроки
1. Визнач акт за роком/подією і префіксом id (`a0_` дитинство, `a1_` 1939, ...). Новий акт → новий файл
   `src/data/actN_<назва>.json` (`{"act":"...","title":"...","scenes":[]}`) + рядок у `manifest.json` → `acts`.
2. Не читай акт цілком: `grep -n '"id"' src/data/<акт>.json` — щоб побачити наявні id; потрібну сцену читай з offset.
3. Додай сцену за схемою:
```json
{ "id": "a1_s06", "bg": "backgrounds/<файл>.jpg", "character": "characters/<файл>.png",
  "speaker": "Хто говорить", "text": "Текст сцени (2–5 речень).",
  "choices": [
    { "text": "Дія", "nextSceneId": "a1_s07", "effects": {"wits": 1} },
    { "text": "Дія з умовою", "nextSceneId": "a1_s08", "requires": {"profession": ["medic"], "humanity": 2} },
    { "text": "Платна дія", "nextSceneId": "a1_s09", "premium": {"product": "a1_bribe", "stars": 25} }
  ] }
```
4. Правила:
   - Стати лише: `resilience influence humanity wits health` + `profession` (`none lawyer medic locksmith`).
   - Кожна сцена має ≥1 вибір БЕЗ `requires` (щоб гравець не застряг). Кінцева сцена — вибір з `nextSceneId: "END"`.
   - `effects` зазвичай ±1, рідко ±2. `health` зменшуй за ризик. Підказки на кнопках генеруються самі — не пиши «(+1 Кмітливість)» у `text`.
   - Вибір фаху: `"setProfession": "lawyer" | "medic" | "locksmith"` (Юрист / Медик / Слюсар).
   - Гілки війни: військовий (resilience, health), робота за фахом (`requires.profession`), ухиляння/переховування (wits, humanity). Гілки сходяться у спільну сцену-вузол.
   - Прапорці подій: `"setFlags": ["helped_jew_family"]`, перевірка `requires.flags` / `requires.notFlags`.
   - Premium-вибір — лише як додатковий шлях, ніколи не єдиний.
   - Історична точність: Карпати 1920–1945; без прославлення жодної окупаційної влади.
5. Нові зображення в `bg`/`character` → скіл `visual-request`.
6. Запусти `node scripts/validate-story.js` (скіл `check-story`), виправ помилки.
