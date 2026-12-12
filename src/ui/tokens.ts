/**
 * Дизайн-токены — ЕДИНСТВЕННОЕ место, где задаются цвета, шрифты, типографика, отступы, тени, слои и движение интерфейса.
 * DOM-интерфейс получает их как CSS-переменные (applyTokens), Phaser — напрямую (hex()).
 * Описание и витрина: docs/design-system.md, адрес игры с `?ds`. Скилл: assets-and-design.
 *
 * Откуда значения (аудит п. 3.1, 2026-12-10): замеры по экспорту Figma `assets/figma-screens/`. Без пометки — сняты
 * точно (экраны 1920×900: «Награда», «Вываживание», «Рисунок», «Результат»). «≈» — по экранам 1024×480 («Общий»,
 * «индикатор заброса», «Общий-указатель-причала», «Инвентарь») или подобрано, где в макетах элемента нет.
 */
export const TOKENS = {
  color: {
    // --- Текст ---
    text: '#FFFFFF',
    textMuted: 'rgba(255, 255, 255, 0.6)',
    /** Неактивный текст и иконки. */
    textDisabled: 'rgba(255, 255, 255, 0.35)',

    // --- Поверхности ---
    /** Чёрная панель (front-*). */
    panel: '#000000',
    /** Полупрозрачная подложка (back-*). */
    panelBack: 'rgba(0, 0, 0, 0.3)',
    /** Плашка хоткея (bind.svg, «B» на «Награде»: #3C3C3C). */
    keycap: '#3C3C3C',
    /** Затемнение под окнами. */
    scrim: 'rgba(0, 0, 0, 0.45)',
    /** Затемнение под паузой — плотнее (≈). */
    scrimStrong: 'rgba(0, 0, 0, 0.7)',

    // --- Семантика ---
    /** Деньги и цена («$2 157» на «Награде»: #FFC300; иконка монет). */
    money: '#FFC300',
    /** Положительное действие, успех («Забрать», button-green.svg). */
    accept: '#00FF11',
    acceptBg: 'rgba(0, 255, 17, 0.15)',
    /** Нейтральное действие («Отпустить», button-gray.svg). */
    neutral: '#BDBDBD',
    neutralBg: 'rgba(255, 255, 255, 0.15)',
    /** Опасное действие, ошибка, потеря (красный из иконки мыши). */
    danger: '#FF0000',
    dangerBg: 'rgba(255, 0, 0, 0.15)',
    /** Тёплый акцент: активная кнопка HUD, фокус с клавиатуры, свет фонаря (≈ огонь фонаря в «Общий»). */
    accent: '#E79F48',

    // --- Фонарь ---
    /** Полоса света фонаря (≈ градиент из «Общий»). */
    lanternFrom: '#894525',
    lanternTo: '#E79F48',
    lanternTrack: '#000000',
    /** Тёплый свет фонаря на воде (≈). */
    lanternGlow: '#FFB347',
    /** Сердцевина огня фонаря (самое светлое у фитиля). */
    flameCore: '#FFF1C4',
    /** Внешний край огня — красно-оранжевый. */
    flameEmber: '#E2561E',
    /** Голубое основание огня у фитиля. */
    flameBase: '#7FB4FF',

    // --- Вываживание ---
    /** Штрих по результату (Figma «Результат»): зелёный — макс. урон, жёлтый — средний, красный — слабый (≈, нет в макетах). */
    strokeGreen: '#00FF11',
    strokeYellow: '#FFFF00',
    strokeRed: '#FF0000',
    /** Штрих во время рисования (Figma «Рисунок»). */
    strokeDrawing: '#FFFFFF',
    /** Контур фигуры (Figma «Вываживание»): белый, полупрозрачный — прозрачность в anim/config `reel.contourAlpha`. */
    figure: '#FFFFFF',
    /** Вода в эффектах: брызги, круги на воде (≈). */
    contour: '#DDF6FF',

    // --- Мир ---
    /** Цвет моря под текстурой и фон загрузки (≈ из «Результат»). */
    sea: '#0E2630',
    /** Тьма за светом фонаря (≈). */
    darkness: '#01060A',
    /** Туман дальних вод (≈). */
    fog: '#4E6469',
    /** Пена, брызги, буруны, кольца на воде (≈ гребни волн в water.png). */
    foam: '#CFE8EA',
    /** Гребни волн на рисунке моря (снято с water-tile.webp): пузырьки рыбных мест. */
    crest: '#9DB3AC',
    /** Светящиеся частицы в воде и свечение рыбных мест (макеты, голубые искры). */
    glow: '#3FE6F0',

    // --- Трюм (макет «Награда») ---
    /** Деревянная панель, если нет картинки (ui.hold.wood). */
    holdWood: '#2A2017',
    holdWoodLight: '#3A2C20',
    /** Клетка: тёмная, с тонкой рамкой (#080808, рамка #463A1F). */
    holdCell: '#080808',
    holdCellBorder: '#463A1F',
    /**
     * Подложка предмета по редкости рыбы и для снаряжения (решение автора 2026-12-12; без зелёного и красного — они
     * заняты подложкой «встанет / не встанет» — accept и danger). Прозрачность — в styles.css (.hold__underlay).
     */
    rarityCommon: '#8C949A',
    rarityUncommon: '#2FA7A0',
    rarityRare: '#8A5BD6',
    rarityLegendary: '#E0A12E',
    gear: '#B5683A',
    /** Фон опасной кнопки, которая ждёт подтверждения. */
    placeBad: 'rgba(255, 0, 0, 0.3)',

    // --- Отладочная панель (только для разработки) ---
    debugBg: 'rgba(8, 14, 18, 0.94)',
    debugBorder: 'rgba(255, 255, 255, 0.2)',
    debugText: '#E8F0F2',
    debugHead: '#9FD3E0',
    debugButton: '#22343C',
    debugButtonHover: '#335260',
    debugButtonBorder: '#3C5560',
    debugField: '#11202A',
    debugError: '#FF8A80',
    debugErrorBg: '#330000',

    // --- Курсор ---
    /** Тёмная кайма полупрозрачного ореола курсора — чтобы он был виден на светлом. */
    cursorEdge: 'rgba(0, 0, 0, 0.7)',
  },
  font: {
    /**
     * Greengoth Regular — ЕДИНСТВЕННЫЙ шрифт дизайн-системы (решение автора 2026-12-10: Expanded не используется).
     * Заголовки, кнопки, подсказки, деньги, цены, подписи HUD.
     */
    display: "'Greengoth', 'Segoe Print', 'Comic Sans MS', cursive",
    /** Мелкие и длинные тексты (решение автора 2026-12-08: пока тоже Greengoth, решим позже — открытый вопрос 15.12). */
    text: "'Greengoth', 'Segoe UI', system-ui, sans-serif",
  },
  /**
   * Типографика по РОЛЯМ: шрифт + кегль (px макета 1920×900, умножается на --ui-scale) + межстрочный + межбуквенный (em).
   * CSS: класс `.type-<роль>` или переменные --type-<роль>-font / -size / -line / -tracking.
   * Кегли подобраны по высоте букв в экспорте Figma, интервал — по ширине надписи (аудит 2026-12-10).
   */
  type: {
    /** Название рыбы, заголовок окна («Искрянка»: Regular 48). */
    title: { font: 'display', size: 48, line: 1.1, tracking: 0 },
    /** Кнопки окон («Отпустить», «Забрать»: Regular 36). */
    button: { font: 'display', size: 36, line: 1, tracking: 0 },
    /** Подсказка внизу («Рисуйте фигуру для вываживания»: Regular 32). */
    hint: { font: 'display', size: 32, line: 1.1, tracking: 0 },
    /** Цена в окне улова («$2 157»: Regular 34, интервал +0.027 em). */
    price: { font: 'display', size: 34, line: 1, tracking: 0.027 },
    /** Заголовок раздела в панели (≈, нет в макетах: как подсказка). */
    heading: { font: 'display', size: 32, line: 1.1, tracking: 0 },
    /** Зона в плашке зоны («Зона локации»: ≈ Regular 32). */
    zone: { font: 'display', size: 32, line: 1.1, tracking: 0 },
    /** Деньги в HUD («$2 157»: Regular 27, интервал +0.02 em). */
    money: { font: 'display', size: 27, line: 1, tracking: 0.02 },
    /** Кнопки панелей и плашек (≈, нет в макетах). */
    buttonSmall: { font: 'display', size: 24, line: 1, tracking: 0 },
    /** Подписи HUD: место, «Заброс» у курсора, «Причал 250м» (≈ Regular 22, по экранам 1024×480). */
    label: { font: 'display', size: 22, line: 1.15, tracking: 0.02 },
    /** Хоткей на плашке («G», «B»: ≈ Regular 20). */
    keycap: { font: 'display', size: 20, line: 1, tracking: 0 },
    /** Длинные тексты: записки, итоги, сообщения (≈). */
    body: { font: 'text', size: 22, line: 1.45, tracking: 0 },
    /** Пояснения мелко (≈). */
    caption: { font: 'text', size: 18, line: 1.35, tracking: 0 },
  },
  space: {
    /** Отступ HUD от края экрана (в Figma панели прижаты к краю). */
    edge: 0,
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 40,
    xxl: 64,
  },
  radius: { sm: 4, lg: 16 },
  /** Тени и свечения (box-shadow / drop-shadow), px макета. */
  shadow: {
    /** Тёплое свечение активной иконки/кнопки. */
    glowWarm: { x: 0, y: 0, blur: 6, color: 'accent' },
    /** Свечение акцента сильнее (пульс, фокус). */
    glowWarmStrong: { x: 0, y: 0, blur: 12, color: 'accent' },
    /** Свечение жёлтого (стрелка причала). */
    glowMoney: { x: 0, y: 0, blur: 6, color: 'money' },
    /** Рыба в клетке трюма. */
    drop: { x: 0, y: 4, blur: 4, color: 'panel' },
    /** Поднятая рыба (перетаскивание). */
    lift: { x: 0, y: 10, blur: 10, color: 'panel' },
    /** Читаемость текста прямо на воде. */
    textOnWater: { x: 0, y: 0, blur: 6, color: 'panel' },
  },
  /**
   * Движение ИНТЕРФЕЙСА. Настроение — «тяжёлое, вязкое» (решение автора 2026-12-10): плавное замедление без отскоков,
   * акценты — только в бою и поимке. Игровые анимации — src/game/anim/config.ts.
   */
  motion: {
    /** Отклик на наведение/нажатие. */
    fast: 160,
    /** Подсказки, плашки, смена режимов HUD. */
    base: 260,
    /** Окна и панели: появление/выезд. */
    slow: 420,
    /** Крупные переходы: итоги ночи, пауза, заставки. */
    slower: 700,
    /** Полоса фонаря: рамка прорастает щупальцами («свет на исходе») и обратно. */
    lanternGrow: 1500,
    /** Плавное замедление (появление). */
    ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
    /** Плавный разгон (исчезание). */
    easeIn: 'cubic-bezier(0.55, 0, 0.75, 0.1)',
    /** Тягучее туда-обратно (пульсы, покачивание). */
    easeInOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  },
  layout: {
    /** Размер макетов Figma. */
    designWidth: 1920,
    designHeight: 900,
    /** Нижняя граница масштаба интерфейса: на телефоне HUD не мельче, чем 60% от макета. */
    uiMinScale: 0.6,
    uiMaxScale: 1.5,
    /** Минимальная зона касания на телефоне, CSS-пиксели устройства (не умножается на масштаб). */
    touchMin: 44,
    /** Поле вокруг окна, когда оно не помещается по высоте (телефон), px макета. */
    windowMargin: 16,
  },
  z: { game: 0, hud: 10, window: 20, toast: 30, pause: 35, overlay: 40, debug: 100, cursor: 200 },
  /**
   * «Течение» небрежных подложек (решение автора 2026-12-10: край течёт, «побыстрее и заметнее», меняется САМА ФОРМА):
   * панели, кнопки, хоткеи, плашка зоны. Контур подложки — вектор, точки которого живым шумом сдвигаются по нормали
   * (src/ui/flow.ts).
   */
  flow: {
    /** За сколько мс рисунок края полностью сменяется. */
    periodMs: 3600,
    /** Задний слой течёт чуть медленнее переднего — слои двигаются несинхронно. */
    backPeriodK: 1.35,
    /** Насколько сдвигается край, px макета. */
    amplitude: 4,
    /** Длина «волны» неровностей края, px макета. */
    wavelength: 26,
    /** Расстояние между точками контура, CSS px (меньше — глаже, дороже). */
    step: 3,
    /** Предел стороны картинки, по которой снимается контур, px. */
    traceMax: 1024,
  },
} as const;

export type Tokens = typeof TOKENS;
export type TypeRole = keyof Tokens['type'];
export type ColorToken = keyof Tokens['color'];

/** '#RRGGBB' → 0xRRGGBB для Phaser. */
export function hex(color: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m?.[1]) throw new Error(`Ожидался цвет #RRGGBB, получено ${color}`);
  return Number.parseInt(m[1], 16);
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const px = (v: number) => `calc(${v}px * var(--ui-scale))`;

/**
 * Записать токены в CSS-переменные: --color-money, --font-display, --type-title-size, --space-md, --shadow-glow-warm,
 * --motion-fast, --z-window…
 */
export function applyTokens(root: HTMLElement = document.documentElement, t: Tokens = TOKENS): void {
  const set = (k: string, v: string | number) => root.style.setProperty(k, String(v));
  for (const [k, v] of Object.entries(t.color)) set(`--color-${kebab(k)}`, v);
  for (const [k, v] of Object.entries(t.font)) set(`--font-${kebab(k)}`, v);
  for (const [k, v] of Object.entries(t.type)) {
    set(`--type-${kebab(k)}-font`, `var(--font-${kebab(v.font)})`);
    set(`--type-${kebab(k)}-size`, px(v.size));
    set(`--type-${kebab(k)}-line`, v.line);
    set(`--type-${kebab(k)}-tracking`, `${v.tracking}em`);
  }
  for (const [k, v] of Object.entries(t.space)) set(`--space-${kebab(k)}`, px(v));
  for (const [k, v] of Object.entries(t.radius)) set(`--radius-${kebab(k)}`, px(v));
  for (const [k, v] of Object.entries(t.shadow))
    set(`--shadow-${kebab(k)}`, `${px(v.x)} ${px(v.y)} ${px(v.blur)} var(--color-${kebab(v.color)})`);
  for (const [k, v] of Object.entries(t.motion)) set(`--motion-${kebab(k)}`, typeof v === 'number' ? `${v}ms` : v);
  for (const [k, v] of Object.entries(t.z)) set(`--z-${kebab(k)}`, v);
  set('--touch-min', `${t.layout.touchMin}px`);
  set('--window-margin', px(t.layout.windowMargin));
}

/** Масштаб интерфейса относительно макета 1920×900 с ограничениями (для телефона — не мельче uiMinScale). */
export function uiScale(width: number, height: number, t: Tokens = TOKENS): number {
  const s = Math.min(width / t.layout.designWidth, height / t.layout.designHeight);
  return Math.min(t.layout.uiMaxScale, Math.max(t.layout.uiMinScale, s));
}

/**
 * Какая доля высоты макета реально помещается на экране: 1 на ПК; < 1, когда масштаб упёрся в uiMinScale
 * (телефон горизонтально). Окна и трюм ужимаются на эту долю (CSS --fit-y), чтобы влезть целиком.
 */
export function fitY(width: number, height: number, t: Tokens = TOKENS): number {
  return Math.min(1, height / (t.layout.designHeight * uiScale(width, height, t)));
}
