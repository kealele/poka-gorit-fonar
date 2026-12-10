import { h } from '../dom';
import { formatMoney } from '../format';
import { TOKENS } from '../tokens';
import { icon } from './icon';
import { panel } from './panel';

/**
 * Деньги (справа вверху, макет «Общий»): иконка монет + «$2 157», панель растёт влево под длинное число.
 * При изменении число «докручивается» (TOKENS.motion.slower), прибыль подсвечивается жёлтым, трата — красным.
 */
export class MoneyCounter {
  readonly el: HTMLElement;
  private readonly value: HTMLElement;
  private shown = 0;
  private raf = 0;

  constructor(initial: number) {
    this.value = h('span.money__value');
    this.el = panel('money', 'money', icon('ui.icon.coins', 'money__icon'), this.value);
    this.set(initial, false);
  }

  set(target: number, animate = true): void {
    cancelAnimationFrame(this.raf);
    if (!animate) {
      this.shown = target;
      this.value.textContent = formatMoney(target);
      return;
    }
    const from = this.shown;
    const t0 = performance.now();
    const dur = TOKENS.motion.slower;
    this.el.classList.remove('is-bump', 'is-spend');
    void this.el.offsetWidth; // перезапуск CSS-анимации
    if (target !== from) this.el.classList.add(target > from ? 'is-bump' : 'is-spend');
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      this.shown = Math.round(from + (target - from) * (1 - (1 - k) ** 3));
      this.value.textContent = formatMoney(this.shown);
      if (k < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
}
