# Візуальні ресурси

Фони: `public/assets/backgrounds/*.jpg`, 9:16 (1080×1920). Персонажі: `public/assets/characters/*.png`, 2:3 (1024×1536), фон прибрати → прозорий PNG.
Перевірити, чого бракує: `node scripts/validate-story.js`.

## Черга

| # | Файл | Пропорції | Сцени | Промпт (Gemini, EN) |
|---|------|-----------|-------|---------------------|
| 1 | public/assets/backgrounds/station_pereval_1928.jpg | 9:16 | a0_s01, a0_s05 | Painterly visual novel background, small railway junction station in the Carpathian mountains in 1928, Austro-Hungarian style stone station building, steam locomotive with smoke, wooden signal posts and switch levers, forested mountain slopes and autumn mist, historically accurate Central European architecture, muted earthy palette with warm lamp light, soft film grain, no people in foreground, no text, no watermark, vertical 9:16 |
| 2 | public/assets/characters/father_switchman.png | 2:3 | a0_s01, a0_s05 | Painterly visual novel character, Ukrainian railway switchman in his 40s in a Carpathian town, 1928, dark wool railway uniform jacket with brass buttons, peaked cap, thick moustache, weathered kind face, holding a signal lantern, historically accurate Central European clothing, muted earthy palette, soft film grain, full body, plain light grey background, no text, no watermark, vertical 2:3 |
| 3 | public/assets/backgrounds/school_class_1932.jpg | 9:16 | a0_s02, a0_s03, a0_s04 | Painterly visual novel background, village school classroom in a Carpathian mountain town in 1932, wooden desks with inkwells, blackboard, tiled wood stove, map on the wall, winter light through small windows, historically accurate Central European interior, muted earthy palette with warm light, soft film grain, empty room, no text, no watermark, vertical 9:16 |
| 4 | public/assets/backgrounds/station_war_1939.jpg | 9:16 | a1_s01, a1_s02, a1_s03, a1_s05 | Painterly visual novel background, the same Carpathian mountain railway junction station in September 1939 at the start of the war, crowded military trains and freight wagons, crates and luggage on the platform, smoke and grey overcast sky, tense atmosphere, historically accurate details without readable insignia or flags, muted desaturated palette with cold light, soft film grain, no people in foreground, no text, no watermark, vertical 9:16 |
| 5 | public/assets/backgrounds/mountain_hideout_1939.jpg | 9:16 | a1_s04 | Painterly visual novel background, hidden shepherd's log hut (koliba) high in the Carpathian mountains in autumn 1939, smoke from the chimney, spruce forest, narrow mountain path, evening fog and fading light, historically accurate Hutsul architecture, muted earthy palette with warm fire glow, soft film grain, no people, no text, no watermark, vertical 9:16 |

## Готово

| # | Файл | Сцени |
|---|------|-------|

## Аудіо (public/assets/audio/, .mp3)

Зараз лежать синтезовані звуки (скрипт генерації поза проєктом), вони робочі, але їх можна замінити справжніми записами з тими самими назвами. Gemini звук не генерує. Безкоштовно: pixabay.com/sound-effects або freesound.org (ліцензія CC0). Ембієнт 1–3 хв, що зациклюється без стику; звуки інтерфейсу до 0,3 с.

| # | Файл | Сцени | Що шукати |
|---|------|-------|-----------|
| A1 | public/assets/audio/ambient_station_1928.mp3 | a0_s01, a0_s05 | railway station ambience, distant steam locomotive, birds, mountain wind |
| A2 | public/assets/audio/ambient_school.mp3 | a0_s02–a0_s04 | quiet old classroom, wood stove crackling, clock ticking, winter wind |
| A3 | public/assets/audio/ambient_station_war.mp3 | a1_s01–a1_s03, a1_s05 | crowded train station, steam, murmuring crowd, distant rumble |
| A4 | public/assets/audio/ambient_mountains.mp3 | a1_s04 | mountain forest night, wind in spruce, fire crackling |
| S1 | public/assets/audio/sfx_click.mp3 | кнопки | soft wooden click / paper tap |
| S2 | public/assets/audio/sfx_choice.mp3 | вибір | old ticket punch / soft mechanical clack |
