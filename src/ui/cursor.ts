import { h } from './dom';
import { flowLayer } from './flow';

/**
 * Курсор мыши из ассетов Figma (решения автора 2026-12-10, 2026-12-11). Как у всех подложек — ДВА СЛОЯ (задний
 * полупрозрачный ореол + передний), края обоих плавно меняют форму (src/ui/flow.ts). Поэтому курсор рисует страница,
 * а системный скрыт (styles.css: --cursor: none). Только мышь/перо; на тач-экранах курсора нет.
 *  - Стрелка (`ui.cursor.*`): точная, без инерции. Ореол обведён тонкой тёмной каймой — виден и на светлом.
 *  - Крючок (`ui.cursor.hook.*`) — во время вываживания, когда мышь над водой (над кнопками и окнами — стрелка).
 *    Висит на ушке: ушко ровно под мышью (оттуда идёт штрих), сам крючок качается вокруг ушка как маятник —
 *    отстаёт при движении и, покачавшись, успокаивается («тяжёлое, вязкое»).
 */
/**
 * Стрелка крупнее ассета на 8 px по высоте стрелки (просьба автора 2026-12-11): ореол, стрелка и «кончик»
 * масштабируются вместе — ARROW_SCALE (ассет: ореол 35×41, стрелка 28×32).
 */
const ARROW_SCALE = (32 + 8) / 32;
const ak = (v: number) => Math.round(v * ARROW_SCALE * 100) / 100;
export const CURSOR = {
  /** Размер ореола стрелки, CSS px. */
  width: ak(35),
  height: ak(41),
  /** Где передняя стрелка лежит внутри ореола, px (ровная кайма ореола со всех сторон, подобрано замером). */
  frontX: ak(3.2),
  frontY: ak(4.2),
  frontWidth: ak(28),
  frontHeight: ak(32),
  /** Точка нажатия — кончик стрелки, px от левого верхнего угла ореола. */
  hotX: ak(5),
  hotY: ak(7),
  /** Течение края: курсор маленький — размах и волна меньше, чем у панелей (доли TOKENS.flow). */
  ampK: 0.3,
  waveK: 0.45,
} as const;

/**
 * Крючок: размеры слоёв (SVG 31×36 и 25×34), где передний слой внутри ореола и где ушко (точка подвеса и штриха).
 * Крупнее ассета на 16 px по высоте крючка (просьба автора 2026-12-11): оба слоя масштабируются вместе — HOOK_SCALE.
 * Цвет — красный дизайн-системы (`--color-danger`, styles.css), а не голубой из ассета.
 */
const HOOK_SCALE = (34 + 16) / 34;
const hk = (v: number) => Math.round(v * HOOK_SCALE * 100) / 100;
export const HOOK = {
  width: hk(31),
  height: hk(36),
  /** Передний крючок по центру ореола (центры рамок совпадают). */
  frontX: hk(3.15),
  frontY: hk(1.15),
  frontWidth: hk(25),
  frontHeight: hk(34),
  /** Центр ушка, px от левого верхнего угла ореола. */
  pivotX: hk(20),
  pivotY: hk(9),
} as const;

/** Маятник крючка: «длина» (px), период качания, затухание (1/с), предельный наклон. */
export const HOOK_SWING = {
  length: 40,
  periodMs: 950,
  damping: 2.4,
  maxDeg: 65,
} as const;

export interface SwingState {
  /** Груз маятника (текущая и прошлая позиция — интегрирование Верле). */
  x: number;
  y: number;
  ox: number;
  oy: number;
  ready: boolean;
}

export const newSwing = (): SwingState => ({ x: 0, y: 0, ox: 0, oy: 0, ready: false });

const SUBSTEP = 1 / 120;

/**
 * Шаг маятника: точка подвеса двигается из (fromX, fromY) в (toX, toY) за dt секунд. Груз тянется за подвесом на
 * жёсткой нити (длина HOOK_SWING.length), падает под «тяжестью» (подобрана под период), скорость гаснет.
 * Возвращает наклон крючка для CSS rotate, радианы (0 — висит отвесно; подвес ушёл вправо — крючок отстаёт влево, > 0).
 */
export function swingStep(
  s: SwingState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  dt: number,
  p: { length: number; periodMs: number; damping: number; maxDeg: number } = HOOK_SWING,
): number {
  const L = p.length;
  if (!s.ready) {
    s.x = s.ox = toX;
    s.y = s.oy = toY + L;
    s.ready = true;
  }
  const w = (Math.PI * 2) / (p.periodMs / 1000);
  const g = L * w * w;
  const max = (p.maxDeg * Math.PI) / 180;
  const steps = Math.max(1, Math.min(12, Math.ceil(Math.min(dt, 0.1) / SUBSTEP)));
  const h = Math.min(dt, 0.1) / steps;
  const keep = Math.exp(-p.damping * h);
  let ang = 0;
  for (let i = 1; i <= steps; i++) {
    const px = fromX + ((toX - fromX) * i) / steps;
    const py = fromY + ((toY - fromY) * i) / steps;
    const vx = (s.x - s.ox) * keep;
    const vy = (s.y - s.oy) * keep;
    s.ox = s.x;
    s.oy = s.y;
    s.x += vx;
    s.y += vy + g * h * h;
    // Нить жёсткая: груз — на расстоянии L от подвеса; наклон не больше max.
    ang = Math.atan2(-(s.x - px), s.y - py);
    if (ang > max) ang = max;
    if (ang < -max) ang = -max;
    s.x = px - Math.sin(ang) * L;
    s.y = py + Math.cos(ang) * L;
  }
  return ang;
}

let el: HTMLElement | null = null;
let hookWanted = false;
let overGame = false;

/** Вываживание: курсор — крючок (над водой). Вызывает main по событиям боя. */
export function setCursorHook(on: boolean): void {
  hookWanted = on;
  syncMode();
}

let syncMode: () => void = () => {};

export function applyCursor(): void {
  if (el || !matchMedia('(any-pointer: fine)').matches) return;
  const opts = { ampK: CURSOR.ampK, waveK: CURSOR.waveK, fixed: true } as const;
  // Стрелка.
  const arrowBack = flowLayer('ui.cursor.back', 'cursor__back', { ...opts, back: true });
  const arrowFront = flowLayer('ui.cursor.front', 'cursor__front', opts);
  const arrow = h('div.cursor__arrow', {}, arrowBack, arrowFront);
  place(arrow, -CURSOR.hotX, -CURSOR.hotY, CURSOR.width, CURSOR.height);
  place(arrowFront, CURSOR.frontX, CURSOR.frontY, CURSOR.frontWidth, CURSOR.frontHeight);
  // Крючок.
  const hookBack = flowLayer('ui.cursor.hook.back', 'cursor__back', { ...opts, back: true });
  const hookFront = flowLayer('ui.cursor.hook.front', 'cursor__front', opts);
  const hook = h('div.cursor__hook', {}, hookBack, hookFront);
  place(hook, -HOOK.pivotX, -HOOK.pivotY, HOOK.width, HOOK.height);
  place(hookFront, HOOK.frontX, HOOK.frontY, HOOK.frontWidth, HOOK.frontHeight);
  hook.style.transformOrigin = `${HOOK.pivotX}px ${HOOK.pivotY}px`;

  const root = h('div.cursor', { ariaHidden: 'true' }, arrow, hook);
  el = root;
  document.body.append(root);
  document.documentElement.classList.add('has-page-cursor');

  // Мышь: позиция — сразу по событию; качание крючка — по кадрам, пока крючок виден.
  let mx = 0;
  let my = 0;
  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  let raf = 0;
  const swing = newSwing();
  const tick = (now: number) => {
    const dt = lastT ? (now - lastT) / 1000 : 0;
    lastT = now;
    const a = swingStep(swing, lastX, lastY, mx, my, dt);
    lastX = mx;
    lastY = my;
    hook.style.transform = `rotate(${a.toFixed(4)}rad)`;
    raf = requestAnimationFrame(tick);
  };
  syncMode = () => {
    const on = hookWanted && overGame;
    if (on === root.classList.contains('is-hook')) return;
    root.classList.toggle('is-hook', on);
    if (on && !raf) {
      // Крючок появляется отвесно, без рывка.
      swing.ready = false;
      lastX = mx;
      lastY = my;
      lastT = 0;
      raf = requestAnimationFrame(tick);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      root.classList.remove('is-visible');
      return;
    }
    mx = e.clientX;
    my = e.clientY;
    root.style.transform = `translate(${mx}px, ${my}px)`;
    root.classList.add('is-visible');
    // Над водой (холст игры) — крючок; над кнопками и окнами — стрелка.
    const t = e.target;
    overGame = t instanceof Element && !!t.closest('#game');
    syncMode();
  };
  // pointerrawupdate (где есть) — без ожидания кадра, курсор меньше отстаёт от мыши.
  const evt = 'onpointerrawupdate' in window ? 'pointerrawupdate' : 'pointermove';
  window.addEventListener(evt as 'pointermove', move, { passive: true, capture: true });
  window.addEventListener('pointerdown', move, { passive: true, capture: true });
  document.addEventListener('mouseleave', () => root.classList.remove('is-visible'));
  window.addEventListener('blur', () => root.classList.remove('is-visible'));
}

function place(node: HTMLElement, x: number, y: number, w: number, hgt: number): void {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${w}px`;
  node.style.height = `${hgt}px`;
}
