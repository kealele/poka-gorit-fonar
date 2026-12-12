---
name: assets-and-design
description: "Заменить или добавить картинку/иконку/шрифт/спрайт-лист через реестр ассетов, поменять дизайн (цвета, шрифты, размеры, отступы — токены), собрать UI-панель из SVG Figma (back + front) в «Пока горит фонарь». Использовать при «замени картинку лодки», «поменяй цвет кнопки», «новый экспорт из Figma», «сделай панель по макету», «добавь анимацию кадрами»."
---

# Ассеты и дизайн

## Реестр ассетов — `src/assets/manifest.ts`
Сцены и UI берут файлы ТОЛЬКО по ID (`'world.boat'`, `'ui.icon.bag'`, `'fish.pike'`). Файлы лежат в `assets/`.
- **Заменить картинку:** положить новый файл поверх старого (то же имя) или поменять путь в манифесте. Код не трогать.
- **Новый ассет:** строка в `MANIFEST` с `kind`: `image` | `spritesheet` | `svg` (DOM-интерфейс) | `font`.
- **Ещё не нарисовано:** `file: null` + `placeholder: { width, height, label }` — игра покажет заглушку (BootScene).
  Для объектов моря `placeholder.style` (`boat`, `dock`, `island`, `rock`, `wreck`, `float`, `finding`, `tentacle`) — заглушка
  нарисована кодом (`src/game/view/placeholders.ts`), чтобы игра выглядела цельно до экспорта.
- **Объекты моря:** `facing` — куда смотрит нос на картинке (градусы, 0 — вправо, −90 — вверх); `worldSize` — размер в мире по длинной
  стороне. Лодка — **строго сверху** (решение автора 2026-12-09), сцена поворачивает её по курсу. Картинку любого размера сцена масштабирует.
- **Иконка-заменитель:** `svg` с `fallback: { id, mirror }` — пока нет файла (так ЛКМ = зеркальная ПКМ).
- **Море:** бесшовный тайл `assets/world/water-tile.webp` из `assets/source/water.png` — `python scripts/make-water-tile.py
  assets/source/water.png assets/world/water-tile.webp` (вырез из центра, выравнивание света, сшивка краёв, 1024 px).
  Оживляет его шейдер `src/game/view/seaShaders.ts`; параметры — `anim/config.ts` → `water`.
- **Подводный мир** (`world.depths`): один рисунок 16:9, куски — `src/content/depths.ts`. Замена той же композиции: `python scripts/make-depths.py
  assets/source/world/undersea.png assets/world/depths.webp`, напечатанный `base` — в `depths.ts`. Вид — `anim/config.ts` → `water.depths`.
- **Иллюстрации рыб** — WebP в `assets/fish/` (оригиналы PNG — `assets/source/fish/`). Новая рыба: PNG в source, WebP —
  `python -c "from PIL import Image; Image.open('src.png').save('dst.webp','WEBP',quality=88,method=6)"`.
- **Кадровая анимация вместо статики:** `kind: 'spritesheet', frame: {width, height}, anims: { idle: { frames: [0,1,2], frameRate: 8 } }` —
  сцены создают объекты через `makeVisual()` (`src/game/view/visual.ts`), анимация заиграет сама.
- **Лимит телефонов:** картинка ≤ 4096 px по стороне (тест `tests/assets.test.ts`). Большие оригиналы — в `assets/source/`
  (в сборку не идут), в игру — уменьшенная копия: `python scripts/optimize-image.py assets/source/X.png assets/world/X.webp --max 2048`.
- **Картинка из генератора на однотонном фоне** (прозрачности нет): `python scripts/cutout-chroma.py src.jpeg dst.png`
  (по умолчанию маджента `#FF00FF`): мягкий край, кайма фона убрана, мусор вне объекта удалён. Проверить край крупным
  планом на тёмной воде.
- **Остров и причал** (`world.island`, `world.pier.planks`, `world.pier.end`): причал — сход с картинки острова,
  нарезанный `scripts/make-pier.py` (остров без конца схода + полоса досок + конец с фонарём; `glow` в реестре — огонь,
  оттуда светит `dockLamp`). Берег — граница столкновений — снят с картинки: после замены перезапусти
  `python scripts/make-island-shape.py assets/source/world/island1-cut.png src/content/island.ts` (+ `npx biome format --write`),
  иначе лодка будет заезжать на сушу. Размеры — `BALANCE.world.islandSize`, `pierLength`, `pierWidth`. Полная цепочка — CLAUDE.md.
- **Несколько вариантов одного объекта** (скалы и т.п.): лист картинок на маджента-фоне → `cutout-chroma.py` →
  `python scripts/split-sprites.py <лист.png> assets/world/<папка>/<имя> --count N` (каждый объект — в квадрате с центром
  в середине: поворот вокруг себя). В реестре — ID `<база>.1…N` подряд; сцена берёт вариант через `assetVariants(база)`.
  Скалы и обломки сталкиваются по форме картинки: после замены/добавления — `scripts/make-hazard-shapes.py`
  (команда — в `manifest.ts` у обломков) → `src/content/hazardShapes.ts`; число форм = числу картинок (тест).
- `assets/figma-screens/` — только справочные экспорты экранов, игра их не использует.
- Figma MCP: лимит ~6 запросов в месяц — сначала смотреть экспорт, недостающее просить автора экспортировать (PNG/SVG).

## Дизайн-система (п. 3.1) — правила в `docs/design-system.md`, витрина — адрес игры с `?ds`
Сначала открой витрину: там все токены и компоненты во всех состояниях и живые экраны (окно улова, трюм, пауза…).

### Токены — `src/ui/tokens.ts`
Единственное место для цветов, шрифтов, **ролей типографики**, отступов, радиусов, теней, движения, слоёв, масштаба.
- DOM получает их как CSS-переменные: `--color-money`, `--type-title-size`, `--space-md`, `--shadow-glow-warm`, `--motion-slow`, `--z-window`.
- Phaser — через `hex(TOKENS.color.x)`.
- Типографика — по ролям (`title`, `button`, `hint`, `price`, `money`, `label`…): класс `.type-<роль>` или `--type-<роль>-*`.
  Шрифт один — Greengoth **Regular** (решение автора 2026-12-10: Expanded не используется). Деньги, цена, подписи HUD —
  Regular с небольшим межбуквенным интервалом (`tracking` роли).
- В CSS и коде НЕ писать цвета/шрифты литералами (тест `tests/ui.test.ts`). Размеры — px макета 1920×900 × `var(--u)`.
- Движение интерфейса — «тяжёлое, вязкое»: появление `slow`+`ease`, исчезание `base`+`easeIn`, без отскоков.
- Значения с «≈» сняты с картинки — уточнять у автора/по экспорту.

### Компоненты — `src/ui/components/`
- `button({ label, variant: 'green'|'gray'|'danger', size: 'lg'|'sm', key, onPress })` — все кнопки игры. Форма из Figma — маска
  `--shape-button`, цвет — токены. Состояния: наведение, нажатие, фокус, disabled, `.is-selected`, `.is-confirm`.
- `ModalWindow({ className, scrim, onEnter, onEscape })` — окна (`body` — содержимое, `open()`/`close()`).
- `Toasts.show(text, { tone: 'normal'|'warn'|'danger' })` — плашки-сообщения.
- `panel(skin, className, ...children)` — два слоя SVG `ui.panel.<skin>.back/front` (растягиваются). Нет файлов — запасная форма
  (`PANEL_FALLBACK`), затем процедурная. Новый скин: экспорт back/front в `assets/ui/blocks/<блок>/`, две строки в манифесте,
  размер в `styles.css` (`.panel--<skin>`).
- `icon(id)`, `keycap('G')` (скрыт на тач-устройствах), `hudButton`, `Hint`, `CursorHint`, `MoneyCounter`, `LanternBar`, `VirtualStick`.
- Ассеты, которые CSS берёт фоном/маской (`--asset-*`), — `src/ui/assetVars.ts`; компонент ставит `has-*`, когда файл есть.
- Экраны собираются из компонентов (`src/ui/screens/`), правил игры не содержат. Новый компонент/состояние — добавь в витрину.

### Течение подложек
Подложки (`ui.panel.*`, `ui.button.*`, `ui.keycap`) и курсор (`ui.cursor.*`) плавно меняют форму края (морфинг
векторного контура живым шумом) — `src/ui/flow.ts`, параметры `TOKENS.flow`. В компонентах слой подложки — только через
`flowLayer(id, className)` (не `<img>` напрямую).

### Сглаживание и курсор
SVG из Figma с фильтром «рваного» края растеризуются при запуске (`prepareUiRasters`) — иначе края «пиксельные».
Курсор рисует страница (`src/ui/cursor.ts`, системный скрыт): ореол + стрелка, у ореола тёмная кайма. Заглушки моря — текстуры ×3 (`placeholders.ts`), кольца — 512 px
(`FX_RING_RADIUS`); размер в мире — по `worldSize`, не по разрешению текстуры.

### Экраны и масштаб
Телефон горизонтально: окна и трюм ужимаются на `--fit-y`, зона касания ≥ 44 px (`--touch-min`) с поправкой на ужатие.
Проверять 1920×900, 1366×768, 740×360, портрет.

## Проверка
`npm run check`, затем скилл `verify` (ПК + телефон горизонтально; отладочная панель → «Ассеты: нет файла» — ожидаемые заглушки).
Шрифты — `assets/fonts/` + строка `font.*` в манифесте; Greengoth — лицензия подтверждена автором 2026-12-08.
