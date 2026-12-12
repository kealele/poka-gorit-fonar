import { h } from '../dom';
import { flowLayer } from '../flow';

/**
 * Стрелка указателя на причал (ассет автора 2026-12-12, assets/ui/blocks/nav): два слоя — полупрозрачный ореол и
 * стрелка, края обоих медленно текут (src/ui/flow.ts). Поворачивается вокруг центра треугольника, а не рамки —
 * при повороте не «гуляет». Размеры — px макета; заменил ассет — перемерь.
 */
export const DOCK_ARROW = {
  width: 43,
  height: 50,
  /** Центр треугольника внутри ореола — вокруг него поворот. */
  pivotX: 17.9,
  pivotY: 24,
  /** Передний слой: центр его треугольника совпадает с центром ореола. */
  frontX: 3.8,
  frontY: 4.7,
  frontWidth: 35,
  frontHeight: 40,
  /** Куда смотрит кончик на картинке, градусы (0 — вправо, 90 — вниз). */
  facingDeg: 120,
  /**
   * Во сколько раз стрелка вытянута вперёд: в ассете треугольник почти равносторонний, и под углом за кончик легко
   * принять другую вершину (решение автора 2026-12-12: немного вытянуть).
   */
  stretch: 1.3,
  /** Течение края: стрелка маленькая — размах и волна меньше, чем у панелей (доли TOKENS.flow). */
  ampK: 0.4,
  waveK: 0.5,
} as const;

export class DockArrow {
  readonly el: HTMLElement;
  private readonly body: HTMLElement;

  constructor() {
    const a = DOCK_ARROW;
    const opts = { ampK: a.ampK, waveK: a.waveK };
    const back = flowLayer('ui.nav.back', 'dock-arrow__back', { ...opts, back: true });
    const front = flowLayer('ui.nav.front', 'dock-arrow__front', opts);
    const u = (v: number) => `calc(${v} * var(--u))`;
    const box = (el: HTMLElement, x: number, y: number, w: number, hh: number) =>
      Object.assign(el.style, { left: u(x), top: u(y), width: u(w), height: u(hh) });
    this.body = h('div.dock-arrow__body', {}, back, front);
    box(this.body, -a.pivotX, -a.pivotY, a.width, a.height);
    box(back, 0, 0, a.width, a.height);
    box(front, a.frontX, a.frontY, a.frontWidth, a.frontHeight);
    this.body.style.transformOrigin = `${u(a.pivotX)} ${u(a.pivotY)}`;
    this.el = h('div.dock-arrow', {}, this.body);
    this.point(90);
  }

  /** Повернуть кончиком в сторону deg (0 — вправо, 90 — вниз). */
  point(deg: number): void {
    // Справа налево: кончик — вправо, вытянуть вдоль него, повернуть к причалу.
    this.body.style.transform = `rotate(${deg}deg) scaleX(${DOCK_ARROW.stretch}) rotate(${-DOCK_ARROW.facingDeg}deg)`;
  }
}
