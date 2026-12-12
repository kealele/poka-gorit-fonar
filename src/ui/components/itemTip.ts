import { h } from '../dom';
import { keycap } from './icon';
import { panel } from './panel';

export interface ItemTipData {
  title: string;
  /** Цена готовой строкой; нет — строки с ценой нет. */
  price?: string;
  /** Что можно сделать: клавиша и действие. danger — действие ждёт подтверждения. */
  actions: readonly { key: string; label: string; danger?: boolean }[];
}

/** Подсказка управления: приглушённая клавиша + действие (неброско — решение автора 2026-12-12). */
export function actionHint(key: string, label: string): HTMLElement {
  const cap = keycap(key);
  cap.classList.add('keycap--sm', 'keycap--muted');
  return h('div.action-hint', {}, cap, h('span.action-hint__label', {}, label));
}

/**
 * Окошко предмета (трюм: появляется при наведении): название, цена, действия с клавишами. Мышь его не замечает.
 * Где стоит — решает родитель (CSS-переменные). На телефоне клавиш нет — только название и цена.
 */
export class ItemTip {
  readonly el: HTMLElement;
  private readonly title = h('div.item-tip__title');
  private readonly price = h('div.item-tip__price');
  private readonly actions = h('div.item-tip__actions');

  constructor() {
    this.el = h('div.item-tip', {}, panel('box', 'item-tip__panel', this.title, this.price, this.actions));
  }

  /** null — спрятать (содержимое остаётся, пока окошко тает). */
  set(d: ItemTipData | null): void {
    this.el.classList.toggle('is-visible', !!d);
    if (!d) return;
    this.title.textContent = d.title;
    this.price.textContent = d.price ?? '';
    this.price.hidden = !d.price;
    this.actions.replaceChildren(
      ...d.actions.map((a) => {
        const el = actionHint(a.key, a.label);
        el.classList.toggle('is-danger', !!a.danger);
        return el;
      }),
    );
  }
}
