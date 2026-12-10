import { h } from '../dom';

/** Касание короче и ближе этого — тап (заброс), а не стик. */
const TAP_MS = 260;
const TAP_SLOP = 14;

/**
 * Виртуальный стик для телефона (game-concept.md, 5.5; решение автора 2026-12-09): появляется под пальцем
 * в нижней левой четверти экрана. Касание с движением — стик (отклонение −1..1 → onChange),
 * короткий тап без движения — заброс в эту точку (onTap). Показывается только на тач-устройствах (CSS).
 */
export class VirtualStick {
  readonly el: HTMLElement;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  private pointerId: number | null = null;
  private origin = { x: 0, y: 0 };
  private downAt = 0;
  private moved = false;

  constructor(
    private readonly onChange: (x: number, y: number) => void,
    private readonly onTap: (clientX: number, clientY: number) => void = () => {},
  ) {
    this.knob = h('div.stick__knob');
    this.base = h('div.stick__base', {}, this.knob);
    this.el = h('div.stick', {}, this.base);
    this.el.addEventListener('pointerdown', this.down);
    this.el.addEventListener('pointermove', this.move);
    this.el.addEventListener('pointerup', this.up);
    this.el.addEventListener('pointercancel', this.cancel);
    this.el.addEventListener('lostpointercapture', this.cancel);
  }

  private radius(): number {
    return this.base.getBoundingClientRect().width / 2 || 60;
  }

  private readonly down = (e: PointerEvent): void => {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.el.setPointerCapture(e.pointerId);
    const r = this.el.getBoundingClientRect();
    this.origin = { x: e.clientX, y: e.clientY };
    this.base.style.left = `${e.clientX - r.left}px`;
    this.base.style.top = `${e.clientY - r.top}px`;
    this.downAt = performance.now();
    this.moved = false;
    this.knob.style.transform = '';
  };

  private readonly move = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    let dx = e.clientX - this.origin.x;
    let dy = e.clientY - this.origin.y;
    if (!this.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    if (!this.moved) {
      this.moved = true;
      this.el.classList.add('is-active');
    }
    const radius = this.radius();
    dx /= radius;
    dy /= radius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx * radius * 0.6}px), calc(-50% + ${dy * radius * 0.6}px))`;
    // Мёртвая зона в центре — лёгкое касание не сдвигает лодку.
    const k = Math.min(1, len) < 0.15 ? 0 : 1;
    this.onChange(dx * k, dy * k);
  };

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    const tap = !this.moved && performance.now() - this.downAt < TAP_MS;
    this.reset();
    if (tap) this.onTap(e.clientX, e.clientY);
  };

  private readonly cancel = (e: PointerEvent): void => {
    if (e.pointerId === this.pointerId) this.reset();
  };

  private reset(): void {
    this.pointerId = null;
    this.moved = false;
    this.el.classList.remove('is-active');
    this.knob.style.transform = '';
    this.onChange(0, 0);
  }
}
