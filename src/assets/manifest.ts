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
export type PlaceholderStyle = 'boat' | 'dock' | 'island' | 'rock' | 'wreck' | 'float' | 'finding' | 'tentacle';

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
    }
  | {
      kind: 'spritesheet';
      file: string | null;
      frame: { width: number; height: number };
      /** Анимации листа; 'idle' проигрывается по умолчанию. */
      anims: Readonly<Record<string, SpriteAnimSpec>>;
      placeholder?: PlaceholderSpec;
    }
  /** SVG для DOM-интерфейса (панели и иконки из Figma). */
  | {
      kind: 'svg';
      file: string | null;
      /** Пока нет файла — показать другую иконку (mirror — отражённую по горизонтали). */
      fallback?: { id: string; mirror?: boolean };
    }
  | { kind: 'font'; file: string; family: string; weight?: string; stretch?: string };

const ui = (file: string | null): AssetEntry => ({ kind: 'svg', file });

export const MANIFEST = {
  // ---------- Шрифты ----------
  'font.display': { kind: 'font', file: 'fonts/Greengoth_Regular.ttf', family: 'Greengoth' },
  'font.display-expanded': { kind: 'font', file: 'fonts/Greengoth_Expanded.ttf', family: 'Greengoth Expanded' },

  // ---------- Мир ----------
  // Море — бесшовный тайл 1024 из оригинала assets/source/water.png (решение автора 2026-12-09: тайл + шейдер):
  // python scripts/make-water-tile.py assets/source/water.png assets/world/water-tile.webp
  'world.water': { kind: 'image', file: 'world/water-tile.webp' },
  // Объекты моря — экспорт автора (PNG с прозрачным фоном, лодка СТРОГО СВЕРХУ, решение 2026-12-09). Пока заглушки кодом.
  // facing — куда смотрит нос на картинке (градусы, 0 — вправо, −90 — вверх); worldSize — размер в мире по длинной стороне.
  'world.boat': {
    kind: 'image',
    file: null,
    facing: 0,
    worldSize: 230,
    placeholder: { width: 230, height: 110, label: 'Лодка', style: 'boat' },
  },
  'world.dock': { kind: 'image', file: null, worldSize: 300, placeholder: { width: 210, height: 300, label: 'Причал', style: 'dock' } },
  'world.island': {
    kind: 'image',
    file: null,
    worldSize: 1500,
    placeholder: { width: 1500, height: 1500, label: 'Остров', style: 'island' },
  },
  'world.rock': { kind: 'image', file: null, placeholder: { width: 256, height: 256, label: 'Скала', style: 'rock' } },
  'world.wreck': { kind: 'image', file: null, placeholder: { width: 256, height: 256, label: 'Обломки', style: 'wreck' } },
  'world.float': { kind: 'image', file: null, worldSize: 34, placeholder: { width: 34, height: 34, label: 'Поплавок', style: 'float' } },
  'world.finding': { kind: 'image', file: null, worldSize: 64, placeholder: { width: 64, height: 64, label: 'Находка', style: 'finding' } },
  'world.tentacle': { kind: 'image', file: null, placeholder: { width: 120, height: 520, label: 'Щупальце', style: 'tentacle' } },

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
  'ui.panel.cursor.back': ui('ui/blocks/cursor/cursor-back.svg'),
  'ui.panel.cursor.front': ui('ui/blocks/cursor/cursor-front.svg'),
  // Папки zone и «подсказка» в экспорте пусты — панель зоны и нижняя подсказка пока рисуются процедурно (tokens).
  'ui.panel.zone.back': ui(null),
  'ui.panel.zone.front': ui(null),
  'ui.button.gray': ui('ui/blocks/loot/button-gray.svg'),
  'ui.button.green': ui('ui/blocks/loot/button-green.svg'),
  'ui.keycap': ui('ui/blocks/bottom-left (причал квесты)/bind.svg'),
  'ui.icon.dock': ui('ui/blocks/bottom-left (причал квесты)/icon-dock.svg'),
  'ui.icon.quests': ui('ui/blocks/bottom-left (причал квесты)/icon-quests.svg'),
  'ui.icon.bag': ui('ui/blocks/inventory/icon-bag.svg'),
  'ui.icon.cross': ui('ui/blocks/inventory/icon-cross.svg'),
  'ui.icon.coins': ui('ui/blocks/money/icon-coins.svg'),
  'ui.icon.mouse-rmb': ui('ui/blocks/cursor/icon-mouse-rmb.svg'),
  // Иконка ЛКМ (подсказка вываживания) не экспортирована — пока зеркальная копия иконки ПКМ. Фонарь — не экспортирован.
  'ui.icon.mouse-lmb': { kind: 'svg', file: null, fallback: { id: 'ui.icon.mouse-rmb', mirror: true } },
  'ui.icon.lantern': ui(null),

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
