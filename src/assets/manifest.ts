/**
 * Реестр ассетов: ID → файл в папке assets/. Сцены и UI обращаются к картинкам ТОЛЬКО по ID.
 *  - Заменить картинку: положить новый файл вместо старого или поменять здесь путь.
 *  - Ещё не нарисовано / не экспортировано: file: null — игра покажет заглушку нужного размера.
 *  - Статичную картинку можно заменить покадровой анимацией: kind 'spritesheet' + frame + anims — код сцен не меняется
 *    (сцены создают объекты через makeVisual, src/game/view/visual.ts).
 * Оригиналы, которые в игру не идут (большие исходники), — в assets/source/ (не попадают в сборку).
 * Скилл: assets-and-design. Проверка: tests/assets.test.ts (все файлы существуют).
 */

/** Как рисовать заглушку: простая форма кодом (src/game/view/placeholders.ts) вместо прямоугольника с крестом. */
export type PlaceholderStyle = 'boat' | 'dock' | 'island' | 'rock' | 'wreck' | 'finding' | 'tentacle';

export interface PlaceholderSpec {
  /** Размер заглушки, px (в координатах дизайна 1920×900). */
  width: number;
  height: number;
  /** Подпись на заглушке. */
  label: string;
  style?: PlaceholderStyle;
}

export interface SpriteAnimSpec {
  /** Кадры (номера в листе) по порядку. */
  frames: readonly number[];
  frameRate: number;
  /** -1 — бесконечно. */
  repeat?: number;
}

export type AssetEntry =
  | {
      kind: 'image';
      file: string | null;
      placeholder?: PlaceholderSpec;
      /** Куда смотрит нос/перед объекта на картинке, градусы (0 — вправо, −90 — вверх). Для лодки: сцена поворачивает по курсу. */
      facing?: number;
      /** Размер объекта в мире, px по длинной стороне (картинку любого размера сцена масштабирует под него). */
      worldSize?: number;
      /** Где на картинке огонь (доли ширины и высоты): оттуда светит свет в мире. */
      glow?: { x: number; y: number };
    }
  | {
      kind: 'spritesheet';
      file: string | null;
      frame: { width: number; height: number };
      /** Анимации листа; 'idle' проигрывается по умолчанию. */
      anims: Readonly<Record<string, SpriteAnimSpec>>;
      placeholder?: PlaceholderSpec;
    }
  /** Картинка DOM-интерфейса (панели и иконки из Figma): SVG, а где рисунок сложный — PNG/WebP с прозрачностью. */
  | {
      kind: 'svg';
      file: string | null;
      /** Пока нет файла — показать другую иконку (mirror — отражённую по горизонтали). */
      fallback?: { id: string; mirror?: boolean };
    }
  | { kind: 'font'; file: string; family: string; weight?: string; stretch?: string };

const ui = (file: string | null): AssetEntry => ({ kind: 'svg', file });
const rock = (file: string | null): AssetEntry => ({
  kind: 'image',
  file,
  placeholder: { width: 256, height: 256, label: 'Скала', style: 'rock' },
});
const wreck = (file: string | null): AssetEntry => ({
  kind: 'image',
  file,
  placeholder: { width: 256, height: 256, label: 'Обломки', style: 'wreck' },
});
const tentacle = (file: string | null): AssetEntry => ({
  kind: 'image',
  file,
  worldSize: 640,
  placeholder: { width: 640, height: 120, label: 'Щупальце', style: 'tentacle' },
});

export const MANIFEST = {
  // ---------- Шрифты ----------
  'font.display': { kind: 'font', file: 'fonts/Greengoth_Regular.ttf', family: 'Greengoth' },
  // Greengoth Expanded (assets/fonts) в дизайн-системе не используется (решение автора 2026-12-10) — не загружается.

  // ---------- Мир ----------
  // Море — бесшовный тайл 1024 из оригинала assets/source/water.png (решение автора 2026-12-09: тайл + шейдер):
  // python scripts/make-water-tile.py assets/source/water.png assets/world/water-tile.webp
  'world.water': { kind: 'image', file: 'world/water-tile.webp' },
  // Силуэты рыб сверху для рыбных мест — голова вправо, белая форма (цвет тени задаёт игра). Нарисованы скриптом:
  // python scripts/make-fish-shadows.py assets/world/fish-shadows/shadow. Свои — вместо файлов; новая форма — ещё строка.
  'world.fish-shadow.1': { kind: 'image', file: 'world/fish-shadows/shadow1.webp' },
  'world.fish-shadow.2': { kind: 'image', file: 'world/fish-shadows/shadow2.webp' },
  'world.fish-shadow.3': { kind: 'image', file: 'world/fish-shadows/shadow3.webp' },
  // Подводный мир (автор, 2026-12-12) — проглядывает сквозь воду, рисует шейдер воды. Один рисунок на все сцены: какой
  // кусок где лежит — src/content/depths.ts. Заменил рисунок (та же композиция, 16:9) — перезапусти и перепиши base:
  // python scripts/make-depths.py assets/source/world/undersea.png assets/world/depths.webp
  'world.depths': { kind: 'image', file: 'world/depths.webp' },
  // Объекты моря — экспорт автора (PNG с прозрачным фоном, лодка СТРОГО СВЕРХУ, решение 2026-12-09); где файла нет — заглушки кодом.
  // Оригиналы PNG — assets/source/world/, в игру идут WebP: python scripts/optimize-image.py <png> <webp> --quality 92
  // facing — куда смотрит нос на картинке (градусы, 0 — вправо, −90 — вверх); worldSize — размер в мире по длинной стороне.
  'world.boat': {
    kind: 'image',
    file: 'world/boat1.webp',
    facing: 0,
    worldSize: 230,
    placeholder: { width: 230, height: 110, label: 'Лодка', style: 'boat' },
  },
  // Пирс — продолжение схода с картинки острова (решение автора 2026-12-11: только этот причал, удлинённый).
  // Части нарезаны из картинки острова: python scripts/make-pier.py assets/source/world/island1.png. Масштаб — как у
  // острова; доски повторяются вниз (ось — на юг) до длины BALANCE.world.pierLength, внизу — конец с фонарём.
  /** Полоса досок для повтора (обычная + отражённая). */
  'world.pier.planks': {
    kind: 'image',
    file: 'world/pier-planks.webp',
    placeholder: { width: 200, height: 70, label: 'Доски', style: 'dock' },
  },
  /** Конец пирса со столбиками и фонарём; glow — огонь фонаря (там же центр света). */
  'world.pier.end': {
    kind: 'image',
    file: 'world/pier-end.webp',
    glow: { x: 0.754, y: 0.462 },
    placeholder: { width: 244, height: 124, label: 'Конец пирса', style: 'dock' },
  },
  // Остров с деревней (автор, 2026-12-11; сгенерирован по иллюстрации деревни): вид сверху, деревянный сход к воде —
  // внизу по центру (к нему примыкает пирс). Фон вырезан: python scripts/cutout-chroma.py assets/source/world/island.jpeg
  // assets/source/world/island1.png, затем optimize-image.py --quality 92.
  // Берег и сход сняты с картинки: python scripts/make-island-shape.py assets/source/world/island1.png
  // src/content/island.ts — ЗАМЕНИЛ КАРТИНКУ, ПЕРЕЗАПУСТИ (иначе берег не совпадёт). worldSize = BALANCE.world.islandSize.
  'world.island': {
    kind: 'image',
    file: 'world/island1.webp',
    worldSize: 2000,
    placeholder: { width: 2000, height: 2000, label: 'Остров', style: 'island' },
  },
  // Скалы — 6 вариантов (автор, 2026-12-11; сгенерированы по стилю острова): вид сверху, свет сверху без теней вбок
  // (в мире скала поворачивается на случайный угол), каждая — в квадрате с центром в середине камня.
  // Цепочка: python scripts/cutout-chroma.py assets/source/world/rocks.jpeg assets/source/world/rocks.png
  //   python scripts/split-sprites.py assets/source/world/rocks.png assets/world/rocks/rock --count 6
  // Вариант скалы выбирается по номеру из мира (assetVariants в registry.ts); новый вариант — ещё одна строка.
  'world.rock.1': rock('world/rocks/rock1.webp'),
  'world.rock.2': rock('world/rocks/rock2.webp'),
  'world.rock.3': rock('world/rocks/rock3.webp'),
  'world.rock.4': rock('world/rocks/rock4.webp'),
  'world.rock.5': rock('world/rocks/rock5.webp'),
  'world.rock.6': rock('world/rocks/rock6.webp'),
  // Обломки — 6 вариантов (автор, 2026-12-11; по стилю лодки и причала): вид сверху, без теней вбок, каждый в квадрате
  // с центром в середине. Цепочка как у скал: cutout-chroma.py assets/source/world/wrecks.jpeg → wrecks.png →
  //   python scripts/split-sprites.py assets/source/world/wrecks.png assets/world/wrecks/wreck --count 6
  // Столкновение — по форме картинки (решение автора 2026-12-11): после замены/добавления скал или обломков —
  //   python scripts/make-hazard-shapes.py src/content/hazardShapes.ts rock=assets/world/rocks/rock{1..6}.webp \
  //     wreck=assets/world/wrecks/wreck{1..6}.webp
  'world.wreck.1': wreck('world/wrecks/wreck1.webp'),
  'world.wreck.2': wreck('world/wrecks/wreck2.webp'),
  'world.wreck.3': wreck('world/wrecks/wreck3.webp'),
  'world.wreck.4': wreck('world/wrecks/wreck4.webp'),
  'world.wreck.5': wreck('world/wrecks/wreck5.webp'),
  'world.wreck.6': wreck('world/wrecks/wreck6.webp'),
  // Находка — бутылка с запиской (автор, 2026-12-12), одна на все находки. Цепочка: cutout-chroma.py
  // assets/source/world/bottle.jpeg → bottle.png → optimize-image.py --max 160 --quality 95. Крупнее 160 не делать:
  // в мире она 64 px, и без mipmap сильно уменьшенная текстура рябит по краям.
  'world.finding': {
    kind: 'image',
    file: 'world/finding1.webp',
    worldSize: 64,
    placeholder: { width: 64, height: 64, label: 'Находка', style: 'finding' },
  },
  // Щупальца — 3 варианта (автор, 2026-12-12): ПРЯМЫЕ, основание слева, кончик справа, присоски снизу — изгиб и движение
  // делает игра (src/game/view/tentacles.ts). Цепочка: python scripts/cutout-chroma.py assets/source/world/tentacles.jpeg
  //   assets/source/world/tentacles.png --min-part 2000 → python scripts/make-tentacles.py
  //   assets/source/world/tentacles.png assets/world/tentacles/tentacle --count 3
  // tentacle-glow.N — свечение бирюзовых пятен того же щупальца (пульсирует). worldSize — длина в мире.
  'world.tentacle.1': tentacle('world/tentacles/tentacle1.webp'),
  'world.tentacle.2': tentacle('world/tentacles/tentacle2.webp'),
  'world.tentacle.3': tentacle('world/tentacles/tentacle3.webp'),
  'world.tentacle-glow.1': { kind: 'image', file: 'world/tentacles/tentacle1-glow.webp' },
  'world.tentacle-glow.2': { kind: 'image', file: 'world/tentacles/tentacle2-glow.webp' },
  'world.tentacle-glow.3': { kind: 'image', file: 'world/tentacles/tentacle3-glow.webp' },

  // ---------- Интерфейс (SVG из Figma, assets/ui/blocks) ----------
  // Панели: back-* — полупрозрачная подложка, front-* — чёрная панель (рваный край).
  'ui.panel.small.back': ui('ui/blocks/bottom-left (причал квесты)/back-panel-small.svg'),
  'ui.panel.small.front': ui('ui/blocks/bottom-left (причал квесты)/front-panel-small.svg'),
  'ui.panel.money.back': ui('ui/blocks/money/back-panel-money.svg'),
  'ui.panel.money.front': ui('ui/blocks/money/front-panel-money.svg'),
  'ui.panel.circle.back': ui('ui/blocks/inventory/back-panel-circle.svg'),
  'ui.panel.circle.front': ui('ui/blocks/inventory/front-panel-circle.svg'),
  'ui.panel.big.back': ui('ui/blocks/loot/back-panel-big.svg'),
  'ui.panel.big.front': ui('ui/blocks/loot/front-panel-big.svg'),
  'ui.panel.hint.back': ui('ui/blocks/cursor/back-подсказка.svg'),
  'ui.panel.hint.front': ui('ui/blocks/cursor/front-подсказка.svg'),

  // Плашка зоны (экспорт автора 2026-12-10): ОДИН слой — полупрозрачная чёрная подложка 230×116 со сглаженным
  // «рваным» краем, левый край ровный (прижимается к краю экрана). Переднего слоя у неё нет.
  'ui.panel.zone.back': ui('ui/blocks/zone/zone-back.png'),
  'ui.panel.zone.front': ui(null),
  // Нижняя подсказка: экспорт автора в assets/ui/blocks/подсказка. Пока файлов нет — форма подсказки у курсора
  // (src/ui/components/panel.ts, PANEL_FALLBACK).
  'ui.panel.tip.back': ui(null),
  'ui.panel.tip.front': ui(null),
  // Кнопки окон (форма с «рваным» краем; цвет кнопки задают токены — src/ui/assetVars.ts делает из формы маску).
  'ui.button.gray': ui('ui/blocks/loot/button-gray.svg'),
  'ui.button.green': ui('ui/blocks/loot/button-green.svg'),
  'ui.keycap': ui('ui/blocks/bottom-left (причал квесты)/bind.svg'),
  'ui.icon.dock': ui('ui/blocks/bottom-left (причал квесты)/icon-dock.svg'),
  'ui.icon.quests': ui('ui/blocks/bottom-left (причал квесты)/icon-quests.svg'),
  'ui.icon.bag': ui('ui/blocks/inventory/icon-bag.svg'),
  'ui.icon.cross': ui('ui/blocks/inventory/icon-cross.svg'),
  'ui.icon.coins': ui('ui/blocks/money/icon-coins.svg'),
  'ui.icon.mouse-rmb': ui('ui/blocks/cursor/icon-mouse-rmb.svg'),
  // Курсор мыши (Figma «индикатор заброса»): полупрозрачный ореол (back) + белая стрелка (front). Собирается в один
  // курсор в src/ui/cursor.ts; сместить стрелку или «кончик» — CURSOR там же.
  'ui.cursor.back': ui('ui/blocks/cursor/cursor-back.svg'),
  'ui.cursor.front': ui('ui/blocks/cursor/cursor-front.svg'),
  // Курсор-крючок во время вываживания (решение автора 2026-12-11): ореол + крючок, висит на ушке и качается.
  'ui.cursor.hook.back': ui('ui/blocks/cursor/fishing/cursor-fishing-back.svg'),
  'ui.cursor.hook.front': ui('ui/blocks/cursor/fishing/cursor-fishing-front.svg'),
  // Иконка ЛКМ (подсказка вываживания) — экспорт автора; пока зеркальная копия иконки ПКМ.
  'ui.icon.mouse-lmb': { kind: 'svg', file: null, fallback: { id: 'ui.icon.mouse-rmb', mirror: true } },
  // Экспорт автора (п. 3.1). Пока файлов нет — процедурные заглушки по токенам (styles.css).
  // Полоса фонаря (автор, 2026-12-11; сгенерировано по экранам игры): фон вырезан cutout-chroma.py, рамки совмещены
  // по оси канала и маска канала — scripts/make-lantern-ui.py (печатает геометрию для src/ui/components/lanternBar.ts).
  /** Фонарь без огня (огонь и свечение рисует код). */
  'ui.icon.lantern': ui('ui/lantern/lantern.webp'),
  /** Рамка полосы света: обычная — кольцо с шипами, канал пустой. */
  'ui.lantern.frame': ui('ui/lantern/frame.webp'),
  /** Рамка «свет на исходе» — щупальца и руны; та же геометрия, что у обычной. */
  'ui.lantern.frame.low': ui('ui/lantern/frame-low.webp'),
  /** Маска пустого канала рамки (с концами-стрелками и полосой сквозь кольцо): под ней дорожка и заливка. */
  'ui.lantern.mask': ui('ui/lantern/frame-mask.webp'),
  /** Маска стёкол фонаря: под ней светится стекло и горит огонь (металл рамы — сверху). */
  'ui.lantern.glass': ui('ui/lantern/lantern-glass.webp'),
  /** Деревянная панель трюма без клеток (автор, 2026-12-12): 473×670 — панель 460×656 с запасом под рваный край. */
  'ui.hold.wood': ui('ui/blocks/inventory/inventory-texture.png'),
  /** Клетка трюма (автор, 2026-12-12): 68×68 — клетка 64×64 с запасом 2 px под рваный край. */
  'ui.hold.cell': ui('ui/blocks/inventory/item-slot.svg'),
  // Стрелка указателя на причал (автор, 2026-12-12), два слоя: полупрозрачный ореол + стрелка. На картинке кончик
  // смотрит ВНИЗ-ВЛЕВО (120°) — размеры, поворот и центр — DOCK_ARROW в src/ui/components/dockArrow.ts.
  'ui.nav.back': ui('ui/blocks/nav/nav-back.svg'),
  'ui.nav.front': ui('ui/blocks/nav/nav-front.svg'),

  // ---------- Рыбы (assets/fish, 658×380) ----------
  'fish.herring': { kind: 'image', file: 'fish/Property 1=01 — Сельдь 1.webp' },
  'fish.river-perch': { kind: 'image', file: 'fish/Property 1=02 — Речной окунь 1.webp' },
  'fish.mirror-carp': { kind: 'image', file: 'fish/Property 1=03 — Зеркальный карп 1.webp' },
  'fish.pike': { kind: 'image', file: 'fish/Property 1=04 — Щука 1.webp' },
  'fish.brook-trout': { kind: 'image', file: 'fish/Property 1=05 — Ручьевая форель 1.webp' },
  'fish.flounder': { kind: 'image', file: 'fish/Property 1=06 — Камбала 1.webp' },
  'fish.catfish': { kind: 'image', file: 'fish/Property 1=07 — Сом 1.webp' },
  'fish.sturgeon': { kind: 'image', file: 'fish/Property 1=08 — Осётр 1.webp' },
  'fish.mackerel': { kind: 'image', file: 'fish/Property 1=09 — Скумбрия 1.webp' },
  'fish.sunfish': { kind: 'image', file: 'fish/Property 1=10 — Рыба-луна 1.webp' },
  'fish.weed-pipefish': { kind: 'image', file: 'fish/Property 1=11 — Игла-водоросль 1.webp' },
  'fish.armorfish': { kind: 'image', file: 'fish/Property 1=12 — Панцирник 1.webp' },
  'fish.glass-catfish': { kind: 'image', file: 'fish/Property 1=13 — Стеклянный сомик 1.webp' },
  'fish.mooneye': { kind: 'image', file: 'fish/Property 1=14 — Луноглаз 1.webp' },
  'fish.tide-ribbon': { kind: 'image', file: 'fish/Property 1=15 — Ремень прилива 1.webp' },
  'fish.ink-ray': { kind: 'image', file: 'fish/Property 1=16 — Чернильный скат 1.webp' },
  'fish.stoneback': { kind: 'image', file: 'fish/Property 1=17 — Камнеспин 1.webp' },
  'fish.tripod-fish': { kind: 'image', file: 'fish/Property 1=18 — Рыба-тренога 1.webp' },
  'fish.blind-loach': { kind: 'image', file: 'fish/Property 1=19 — Слепой вьюн 1.webp' },
  'fish.sunken-pile-saw': { kind: 'image', file: 'fish/Property 1=20 — Пила затонувших свай 1.webp' },
  'fish.toothed-earring': { kind: 'image', file: 'fish/Property 1=21 — Зубчатая серьга 1.webp' },
  'fish.swallower': { kind: 'image', file: 'fish/Property 1=22 — Глотатель 1.webp' },
  'fish.widows-lantern': { kind: 'image', file: 'fish/Property 1=23 — Фонарь вдовы 1.webp' },
  'fish.silver-axe': { kind: 'image', file: 'fish/Property 1=24 — Серебряный топор 1.webp' },
  'fish.needle-shepherd': { kind: 'image', file: 'fish/Property 1=25 — Игольный пастух 1.webp' },
  'fish.gill-choir': { kind: 'image', file: 'fish/Property 1=26 — Хор жабр 1.webp' },
  'fish.bone-bell': { kind: 'image', file: 'fish/Property 1=27 — Костяной колокол 1.webp' },
  'fish.mourner': { kind: 'image', file: 'fish/Property 1=28 — Плакальщик 1.webp' },
  'fish.seam-fish': { kind: 'image', file: 'fish/Property 1=29 — Рыба-шов 1.webp' },
  'fish.last-catch': { kind: 'image', file: 'fish/Property 1=30 — Последний улов 1.webp' },
} as const satisfies Record<string, AssetEntry>;

export type AssetId = keyof typeof MANIFEST;
