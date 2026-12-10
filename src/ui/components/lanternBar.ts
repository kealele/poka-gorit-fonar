import { hasUiAsset } from '../assetVars';
import { h } from '../dom';
import { icon } from './icon';

/**
 * Полоса света фонаря (вверху по центру, макет «Общий»): рамка со стрелками, заливка, фонарь над серединой.
 * fraction 1 → полная, 0 → погас. Мало света (последние 20%) — полоса и фонарь медленно «дышат».
 * Рамка — SVG из Figma (ui.lantern.frame), пока его нет — процедурная «стрела» по токенам.
 */
export class LanternBar {
  readonly el: HTMLElement;
  private readonly fill: HTMLElement;
  private last = -1;

  constructor() {
    this.fill = h('div.lantern__fill');
    this.el = h(
      'div.lantern',
      {},
      h('div.lantern__frame'),
      h('div.lantern__track', {}, this.fill),
      icon('ui.icon.lantern', 'lantern__icon'),
    );
    if (hasUiAsset('ui.lantern.frame')) this.el.classList.add('has-frame');
  }

  set(fraction: number, lit: boolean): void {
    const f = Math.round(fraction * 1000) / 1000;
    if (f === this.last) return;
    this.last = f;
    this.fill.style.transform = `scaleX(${f})`;
    this.el.classList.toggle('is-out', !lit && f <= 0);
    this.el.classList.toggle('is-low', f > 0 && f < 0.2);
  }
}
