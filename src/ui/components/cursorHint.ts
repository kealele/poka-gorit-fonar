import { h } from '../dom';
import { icon } from './icon';
import { panel } from './panel';

/** Подсказка у курсора над водой (Figma «индикатор заброса»): «[ПКМ] Заброс». Только мышь. */
export class CursorHint {
  readonly el: HTMLElement;

  constructor(text: string) {
    this.el = h(
      'div.cursor-hint',
      {},
      panel('hint', 'cursor-hint__panel', icon('ui.icon.mouse-rmb', 'cursor-hint__icon'), h('span', {}, text)),
    );
  }

  set(pos: { x: number; y: number } | null): void {
    if (!pos) {
      this.el.classList.remove('is-visible');
      return;
    }
    this.el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    this.el.classList.add('is-visible');
  }
}
