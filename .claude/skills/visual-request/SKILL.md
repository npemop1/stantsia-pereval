---
name: visual-request
description: Замовити в користувача графіку для новели — записати файли з шляхами, пропорціями та промптами Gemini у VISUAL_ASSETS.md, у чаті лише коротко попросити.
---
# visual-request

## Кроки
1. Отримай список відсутніх зображень: `node scripts/validate-story.js` (секція «Немає зображень»). Не шукай вручну.
2. Для кожного файлу додай рядок у таблицю «Черга» у `VISUAL_ASSETS.md` (не дублюй наявні):
   `| # | public/assets/<тип>/<файл> | пропорції | сцени | промпт EN |`
3. Формати:
   - Фон: `public/assets/backgrounds/<snake_case>.jpg`, **9:16 (1080×1920)**, без людей на передньому плані, без тексту.
   - Персонаж: `public/assets/characters/<snake_case>.png`, **2:3 (1024×1536)**, у повний зріст або по коліна,
     однотонне світле тло (потім прибрати фон → прозорий PNG).
4. Промпт англійською за шаблоном (єдиний стиль для всієї гри):
   `Painterly visual novel <background|character>, <опис>, Carpathian mountain railway junction town, <рік>,
   historically accurate Central European clothing and architecture, muted earthy palette with warm lamp light,
   soft film grain, no text, no watermark, vertical 9:16` (для персонажа: `..., full body, plain light background, 2:3`).
5. Коли користувач поклав файл — перенеси рядок у «Готово».
6. У чаті — лише: «Потрібно N зображень, список і промпти у VISUAL_ASSETS.md. Згенеруй у Gemini й поклади у вказані папки.» Промпти в чат не копіюй, якщо не просять.
