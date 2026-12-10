import { h } from '../dom';
import { panel } from './panel';

export type ToastTone = 'normal' | 'warn' | 'danger';

/** Сколько плашек видно одновременно; старые уходят первыми. */
const MAX_VISIBLE = 3;

/**
 * Плашки-сообщения (styles.css, «Плашки-сообщения»): короткий текст над подсказкой внизу, сам исчезает.
 * Тот же текст повторно — не дублируется, а продлевается. Тон: обычный / warn (внимание) / danger (потеря).
 */
export class Toasts {
  readonly el = h('div.toasts', { role: 'status', ariaLive: 'polite' });
  private readonly live = new Map<string, { el: HTMLElement; timer: number }>();

  show(text: string, opts: { tone?: ToastTone; ms?: number } = {}): void {
    const ms = opts.ms ?? 2600;
    const existing = this.live.get(text);
    if (existing) {
      window.clearTimeout(existing.timer);
      existing.timer = window.setTimeout(() => this.hide(text), ms);
      return;
    }
    const el = h(`div.toast.toast--${opts.tone ?? 'normal'}`, {}, panel('tip', 'toast__panel', h('span', {}, text)));
    this.el.prepend(el);
    void el.offsetWidth;
    el.classList.add('is-visible');
    this.live.set(text, { el, timer: window.setTimeout(() => this.hide(text), ms) });
    while (this.live.size > MAX_VISIBLE) {
      const oldest = this.live.keys().next().value;
      if (oldest === undefined) break;
      this.hide(oldest);
    }
  }

  hide(text: string): void {
    const t = this.live.get(text);
    if (!t) return;
    this.live.delete(text);
    window.clearTimeout(t.timer);
    t.el.classList.remove('is-visible');
    t.el.addEventListener('transitionend', () => t.el.remove(), { once: true });
    window.setTimeout(() => t.el.remove(), 1000);
  }

  clear(): void {
    for (const text of [...this.live.keys()]) this.hide(text);
  }
}
