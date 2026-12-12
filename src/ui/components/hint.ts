import { h } from '../dom';
import { icon } from './icon';
import { panel } from './panel';

/** Подсказка внизу экрана: иконка + текст на панели («[ЛКМ] Рисуйте фигуру для вываживания»). */
export class Hint {
  readonly el: HTMLElement;
  private readonly text: HTMLElement;
  private readonly iconSlot: HTMLElement;

  constructor() {
    this.iconSlot = h('span.hint__icon');
    this.text = h('span.hint__text');
    this.el = h('div.hint', {}, panel('tip', 'hint__panel', this.iconSlot, this.text));
    this.hide();
  }

  get visible(): boolean {
    return this.el.classList.contains('is-visible');
  }

  show(text: string, iconId?: string): void {
    this.text.textContent = text;
    this.iconSlot.replaceChildren(...(iconId ? [icon(iconId)] : []));
    this.el.classList.add('is-visible');
  }

  hide(): void {
    this.el.classList.remove('is-visible');
  }
}
