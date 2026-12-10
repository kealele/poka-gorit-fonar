/**
 * Дизайн-токены — ЕДИНСТВЕННОЕ место, где задаются цвета, шрифты, размеры, отступы и длительности интерфейса.
 * DOM-интерфейс получает их как CSS-переменные (applyTokens), Phaser — напрямую (hex()).
 * Значения сняты с экспорта Figma (assets/figma-screens, SVG в assets/ui/blocks); где помечено «≈» — подобрано по
 * картинке и уточняется в п. 5. Поменять дизайн = поменять токен. Скилл: assets-and-design.
 */
export const TOKENS = {
  color: {
    text: '#FFFFFF',
    textMuted: 'rgba(255, 255, 255, 0.6)',
    /** Чёрная панель (front-*). */
    panel: '#000000',
    /** Полупрозрачная подложка (back-*). */
    panelBack: 'rgba(0, 0, 0, 0.3)',
    /** Плашка хоткея (bind.svg). */
    keycap: '#3C3C3C',
    /** Деньги и цена (icon-coins.svg, «$2 157»). */
    money: '#FFC400',
    /** «Забрать» (button-green.svg). */
    accept: '#00FF11',
    acceptBg: 'rgba(0, 255, 17, 0.15)',
    /** «Отпустить» (button-gray.svg). */
    neutral: '#BDBDBD',
    neutralBg: 'rgba(255, 255, 255, 0.15)',
    /** Красный из иконки мыши (ПКМ). */
    danger: '#FF0000',
    /** Полоса света фонаря (≈ градиент из «Общий»). */
    lanternFrom: '#894525',
    lanternTo: '#E79F48',
    lanternTrack: '#000000',
    /** Штрих вываживания по результату (Figma «Результат»): зелёный — макс. урон, жёлтый — средний, красный — слабый (≈, нет в макетах). */
    strokeGreen: '#00FF11',
    strokeYellow: '#FFFF00',
    strokeRed: '#FF0000',
    /** Штрих во время рисования и контур фигуры «водой» (≈). */
    strokeDrawing: '#FFFFFF',
    contour: '#DDF6FF',
    /** Цвет моря под текстурой и фон загрузки (≈ из «Результат»). */
    sea: '#0E2630',
    /** Тьма за светом фонаря (≈). */
    darkness: '#01060A',
    /** Тёплый свет фонаря на воде (≈ огонь фонаря в «Общий»). */
    lanternGlow: '#FFB347',
    /** Туман дальних вод (≈). */
    fog: '#4E6469',
    /** Пена, брызги, буруны, кольца на воде (≈ гребни волн в water.png). */
    foam: '#CFE8EA',
    /** Трюм (макет «Награда»): деревянная панель, тёмные клетки с тонкой рамкой (≈ до экспорта дерева). */
    holdWood: '#2A2017',
    holdWoodLight: '#3A2C20',
    holdCell: '#0B0907',
    holdCellBorder: '#4A3A2A',
    /** Подсветка клеток при перетаскивании: встанет / не встанет. */
    placeOk: 'rgba(0, 255, 17, 0.28)',
    placeBad: 'rgba(255, 0, 0, 0.3)',
    /** Затемнение под окнами. */
    scrim: 'rgba(0, 0, 0, 0.45)',
    /** Светящиеся частицы в воде и свечение рыбных мест (макеты, голубые искры). */
    glow: '#3FE6F0',
  },
  font: {
    /** Заголовки, деньги, кнопки, подсказки (Figma: Greengoth). */
    display: "'Greengoth', 'Segoe Print', 'Comic Sans MS', cursive",
    /** Мелкие и длинные тексты (решение автора 2026-12-08: пока тоже Greengoth, решим позже). */
    text: "'Greengoth', 'Segoe UI', system-ui, sans-serif",
  },
  /** Размеры шрифтов, px в масштабе макета 1920×900 (≈ по экспорту). Умножаются на --ui-scale. */
  fontSize: {
    caption: 16,
    body: 20,
    hud: 24,
    button: 30,
    price: 32,
    title: 44,
  },
  space: {
    /** Отступ HUD от края экрана. */
    edge: 0,
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 40,
  },
  radius: { sm: 4, lg: 16 },
  /** Длительности и кривые анимаций ИНТЕРФЕЙСА, мс. Игровые анимации — src/game/anim/config.ts. */
  motion: {
    fast: 120,
    base: 200,
    slow: 320,
    ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
  },
  layout: {
    /** Размер макетов Figma. */
    designWidth: 1920,
    designHeight: 900,
    /** Нижняя граница масштаба интерфейса: на телефоне HUD не мельче, чем 60% от макета. */
    uiMinScale: 0.6,
    uiMaxScale: 1.5,
  },
  z: { game: 0, hud: 10, window: 20, overlay: 40, debug: 100 },
} as const;

export type Tokens = typeof TOKENS;

/** '#RRGGBB' → 0xRRGGBB для Phaser. */
export function hex(color: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m?.[1]) throw new Error(`Ожидался цвет #RRGGBB, получено ${color}`);
  return Number.parseInt(m[1], 16);
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Записать токены в CSS-переменные: --color-money, --font-display, --fs-title, --space-md, --motion-fast… */
export function applyTokens(root: HTMLElement = document.documentElement, t: Tokens = TOKENS): void {
  const set = (k: string, v: string | number) => root.style.setProperty(k, String(v));
  for (const [k, v] of Object.entries(t.color)) set(`--color-${kebab(k)}`, v);
  for (const [k, v] of Object.entries(t.font)) set(`--font-${kebab(k)}`, v);
  for (const [k, v] of Object.entries(t.fontSize)) set(`--fs-${kebab(k)}`, `calc(${v}px * var(--ui-scale))`);
  for (const [k, v] of Object.entries(t.space)) set(`--space-${kebab(k)}`, `calc(${v}px * var(--ui-scale))`);
  for (const [k, v] of Object.entries(t.radius)) set(`--radius-${kebab(k)}`, `calc(${v}px * var(--ui-scale))`);
  for (const [k, v] of Object.entries(t.motion)) set(`--motion-${kebab(k)}`, typeof v === 'number' ? `${v}ms` : v);
  for (const [k, v] of Object.entries(t.z)) set(`--z-${kebab(k)}`, v);
}

/** Масштаб интерфейса относительно макета 1920×900 с ограничениями (для телефона — не мельче uiMinScale). */
export function uiScale(width: number, height: number, t: Tokens = TOKENS): number {
  const s = Math.min(width / t.layout.designWidth, height / t.layout.designHeight);
  return Math.min(t.layout.uiMaxScale, Math.max(t.layout.uiMinScale, s));
}
