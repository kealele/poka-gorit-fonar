import { h } from '../dom';

/**
 * Виртуальный стик для телефона (game-concept.md, 5.5). Показывается только на тач-устройствах.
 * Отклонение −1..1 по осям уходит в onChange (→ Controls.setStick). Место на экране — в CSS (.stick);
 * окончательное расположение согласуется с автором в п. 3.
 */
export class VirtualStick {
  readonly el: HTMLElement;
  private readonly knob: HTMLElement;
  private pointerId: number | null = null;

  constructor(private readonly onChange: (x: number, y: number) => void) {
    this.knob = h('div.stick__knob');
    this.el = h('div.stick', {}, h('div.stick__base'), this.knob);
    this.el.addEventListener('pointerdown', this.down);
    this.el.addEventListener('pointermove', this.move);
    this.el.addEventListener('pointerup', this.up);
    this.el.addEventListener('pointercancel', this.up);
    this.el.addEventListener('lostpointercapture', this.up);
  }

  private readonly down = (e: PointerEvent): void => {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.el.setPointerCapture(e.pointerId);
    this.el.classList.add('is-active');
    this.move(e);
  };

  private readonly move = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    const r = this.el.getBoundingClientRect();
    const radius = r.width / 2;
    let dx = (e.clientX - (r.left + radius)) / radius;
    let dy = (e.clientY - (r.top + radius)) / radius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx * radius * 0.6}px), calc(-50% + ${dy * radius * 0.6}px))`;
    // Мёртвая зона в центре — лёгкое касание не сдвигает лодку.
    const dead = 0.15;
    const k = Math.min(1, len) < dead ? 0 : 1;
    this.onChange(dx * k, dy * k);
  };

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.el.classList.remove('is-active');
    this.knob.style.transform = '';
    this.onChange(0, 0);
  };
}
