/**
 * Реестр ассетов: ID → файл в папке assets/. Сцены и UI обращаются к картинкам ТОЛЬКО по ID.
 *  - Заменить картинку: положить новый файл вместо старого или поменять здесь путь.
 *  - Ещё не нарисовано / не экспортировано: file: null — игра покажет заглушку нужного размера.
 *  - Статичную картинку можно заменить покадровой анимацией: kind 'spritesheet' + frame + anims — код сцен не меняется
 *    (сцены создают объекты через makeVisual, src/game/view/visual.ts).
 * Оригиналы, которые в игру не идут (большие исходники), — в assets/source/ (не попадают в сборку).
 * Скилл: assets-and-design. Проверка: tests/assets.test.ts (все файлы существуют).
 */

export interface PlaceholderSpec {
  /** Размер заглушки, px (в координатах дизайна 1920×900). */
  width: number;
  height: number;
  /** Подпись на заглушке. */
  label: string;
}

export interface SpriteAnimSpec {
  /** Кадры (номера в листе) по порядку. */
  frames: readonly number[];
  frameRate: number;
  /** -1 — бесконечно. */
  repeat?: number;
}

export type AssetEntry =
  | { kind: 'image'; file: string | null; placeholder?: PlaceholderSpec }
  | {
      kind: 'spritesheet';
      file: string | null;
      frame: { width: number; height: number };
      /** Анимации листа; 'idle' проигрывается по умолчанию. */
      anims: Readonly<Record<string, SpriteAnimSpec>>;
      placeholder?: PlaceholderSpec;
    }
  /** SVG для DOM-интерфейса (панели и иконки из Figma). */
  | { kind: 'svg'; file: string | null }
  | { kind: 'font'; file: string; family: string; weight?: string; stretch?: string };

const ui = (file: string | null): AssetEntry => ({ kind: 'svg', file });

export const MANIFEST = {
  // ---------- Шрифты ----------
  'font.display': { kind: 'font', file: 'fonts/Greengoth_Regular.ttf', family: 'Greengoth' },
  'font.display-expanded': { kind: 'font', file: 'fonts/Greengoth_Expanded.ttf', family: 'Greengoth Expanded' },

  // ---------- Мир ----------
  // Оригинал assets/source/water.png (4400×2475, 8.5 МБ) больше лимита текстур телефонов (4096) — в игре уменьшенная копия:
  // python scripts/optimize-image.py assets/source/water.png assets/world/water.webp --max 2200
  'world.water': { kind: 'image', file: 'world/water.webp' },
  // Лодка, причал, фонарь — экспорт из Figma к п. 3 (решение автора 2026-12-08). Пока заглушки.
  'world.boat': { kind: 'image', file: null, placeholder: { width: 240, height: 140, label: 'Лодка' } },
  'world.dock': { kind: 'image', file: null, placeholder: { width: 300, height: 140, label: 'Причал' } },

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
  // Иконка ЛКМ (подсказка вываживания) и фонарь над полосой света — не экспортированы.
  'ui.icon.mouse-lmb': ui(null),
  'ui.icon.lantern': ui(null),

  // ---------- Рыбы (assets/fish, 658×380) ----------
  'fish.herring': { kind: 'image', file: 'fish/Property 1=01 — Сельдь 1.png' },
  'fish.river-perch': { kind: 'image', file: 'fish/Property 1=02 — Речной окунь 1.png' },
  'fish.mirror-carp': { kind: 'image', file: 'fish/Property 1=03 — Зеркальный карп 1.png' },
  'fish.pike': { kind: 'image', file: 'fish/Property 1=04 — Щука 1.png' },
  'fish.brook-trout': { kind: 'image', file: 'fish/Property 1=05 — Ручьевая форель 1.png' },
  'fish.flounder': { kind: 'image', file: 'fish/Property 1=06 — Камбала 1.png' },
  'fish.catfish': { kind: 'image', file: 'fish/Property 1=07 — Сом 1.png' },
  'fish.sturgeon': { kind: 'image', file: 'fish/Property 1=08 — Осётр 1.png' },
  'fish.mackerel': { kind: 'image', file: 'fish/Property 1=09 — Скумбрия 1.png' },
  'fish.sunfish': { kind: 'image', file: 'fish/Property 1=10 — Рыба-луна 1.png' },
  'fish.weed-pipefish': { kind: 'image', file: 'fish/Property 1=11 — Игла-водоросль 1.png' },
  'fish.armorfish': { kind: 'image', file: 'fish/Property 1=12 — Панцирник 1.png' },
  'fish.glass-catfish': { kind: 'image', file: 'fish/Property 1=13 — Стеклянный сомик 1.png' },
  'fish.mooneye': { kind: 'image', file: 'fish/Property 1=14 — Луноглаз 1.png' },
  'fish.tide-ribbon': { kind: 'image', file: 'fish/Property 1=15 — Ремень прилива 1.png' },
  'fish.ink-ray': { kind: 'image', file: 'fish/Property 1=16 — Чернильный скат 1.png' },
  'fish.stoneback': { kind: 'image', file: 'fish/Property 1=17 — Камнеспин 1.png' },
  'fish.tripod-fish': { kind: 'image', file: 'fish/Property 1=18 — Рыба-тренога 1.png' },
  'fish.blind-loach': { kind: 'image', file: 'fish/Property 1=19 — Слепой вьюн 1.png' },
  'fish.sunken-pile-saw': { kind: 'image', file: 'fish/Property 1=20 — Пила затонувших свай 1.png' },
  'fish.toothed-earring': { kind: 'image', file: 'fish/Property 1=21 — Зубчатая серьга 1.png' },
  'fish.swallower': { kind: 'image', file: 'fish/Property 1=22 — Глотатель 1.png' },
  'fish.widows-lantern': { kind: 'image', file: 'fish/Property 1=23 — Фонарь вдовы 1.png' },
  'fish.silver-axe': { kind: 'image', file: 'fish/Property 1=24 — Серебряный топор 1.png' },
  'fish.needle-shepherd': { kind: 'image', file: 'fish/Property 1=25 — Игольный пастух 1.png' },
  'fish.gill-choir': { kind: 'image', file: 'fish/Property 1=26 — Хор жабр 1.png' },
  'fish.bone-bell': { kind: 'image', file: 'fish/Property 1=27 — Костяной колокол 1.png' },
  'fish.mourner': { kind: 'image', file: 'fish/Property 1=28 — Плакальщик 1.png' },
  'fish.seam-fish': { kind: 'image', file: 'fish/Property 1=29 — Рыба-шов 1.png' },
  'fish.last-catch': { kind: 'image', file: 'fish/Property 1=30 — Последний улов 1.png' },
} as const satisfies Record<string, AssetEntry>;

export type AssetId = keyof typeof MANIFEST;
