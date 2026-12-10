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
- **Иллюстрации рыб** — WebP в `assets/fish/` (оригиналы PNG — `assets/source/fish/`). Новая рыба: PNG в source, WebP —
  `python -c "from PIL import Image; Image.open('src.png').save('dst.webp','WEBP',quality=88,method=6)"`.
- **Кадровая анимация вместо статики:** `kind: 'spritesheet', frame: {width, height}, anims: { idle: { frames: [0,1,2], frameRate: 8 } }` —
  сцены создают объекты через `makeVisual()` (`src/game/view/visual.ts`), анимация заиграет сама.
- **Лимит телефонов:** картинка ≤ 4096 px по стороне (тест `tests/assets.test.ts`). Большие оригиналы — в `assets/source/`
  (в сборку не идут), в игру — уменьшенная копия: `python scripts/optimize-image.py assets/source/X.png assets/world/X.webp --max 2048`.
- `assets/figma-screens/` — только справочные экспорты экранов, игра их не использует.
- Figma MCP: лимит ~6 запросов в месяц — сначала смотреть экспорт, недостающее просить автора экспортировать (PNG/SVG).

## Дизайн-токены — `src/ui/tokens.ts`
Единственное место для цветов, шрифтов, размеров шрифтов, отступов, радиусов, длительностей UI, масштаба интерфейса.
- DOM получает их как CSS-переменные (`--color-money`, `--font-display`, `--fs-title`, `--space-md`, `--motion-fast`).
- Phaser — через `hex(TOKENS.color.x)`.
- В CSS (`src/ui/styles.css`) и коде НЕ писать цвета/шрифты литералами. Размеры — в px макета 1920×900 × `var(--u)`.
- Значения с «≈» сняты с картинки — уточнять у автора/по экспорту.

## UI-компоненты — `src/ui/components/`
- `panel(skin, className, ...children)` — два слоя SVG `ui.panel.<skin>.back` (подложка) + `.front` (чёрная рваная панель).
  SVG растягиваются без сохранения пропорций (`stretchUrl` в `registry.ts`) — панель подстраивается под текст.
  Новый скин: экспорт back/front из Figma в `assets/ui/blocks/<блок>/`, две строки в манифесте, размер в `styles.css` (`.panel--<skin>`).
  Нет файлов — панель процедурная (по токенам).
- `icon(id)`, `keycap('G')` (скрыт на тач-устройствах), `hudButton`, `Hint`, `CursorHint`, `MoneyCounter`, `LanternBar`, `VirtualStick`.
- Экраны собираются из компонентов (`src/ui/screens/`), правил игры не содержат — только читают модель и шлют намерения в `Controls`.

## Проверка
`npm run check`, затем скилл `verify` (ПК + телефон горизонтально; отладочная панель → «Ассеты: нет файла» — ожидаемые заглушки).
Шрифты — `assets/fonts/` + строка `font.*` в манифесте; Greengoth — лицензия подтверждена автором 2026-12-08.
