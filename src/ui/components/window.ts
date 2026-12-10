import { h } from '../dom';
import { panel } from './panel';

export interface WindowOptions {
  /** CSS-класс экрана (loot, summary, finding, pause) — для раскладки содержимого. */
  className: string;
  /** Затемнять игру под окном. */
  scrim?: boolean;
  /** Клавиша Enter — основное действие (например, «Забрать»). */
  onEnter?: () => void;
  /** Клавиша Escape — закрыть/отказаться. */
  onEscape?: () => void;
}

/**
 * Модальное окно дизайн-системы (styles.css, «Окна»): затемнение + большая «рваная» панель по центру.
 * Появление и исчезание анимирует CSS (TOKENS.motion: slow / base). На низких экранах окно ужимается (--fit-y).
 * Пока окно открыто, его клавиши (Enter/Escape) обрабатывает оно само.
 */
export class ModalWindow {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  private _open = false;

  constructor(private readonly o: WindowOptions) {
    this.body = h('div.window__body');
    this.el = h(`div.window.${o.className}`, {}, panel('big', `window__panel ${o.className}__panel`, this.body));
    if (o.scrim) this.el.classList.add('window--scrim');
    window.addEventListener('keydown', this.onKey);
  }

  get isOpen(): boolean {
    return this._open;
  }

  /** Открыть; replay — перезапустить анимацию появления, если окно уже открыто. */
  open(replay = false): void {
    if (this._open && replay) {
      this.el.classList.remove('is-open');
      void this.el.offsetWidth;
    }
    this._open = true;
    this.el.classList.add('is-open');
  }

  close(): void {
    this._open = false;
    this.el.classList.remove('is-open');
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this._open || e.repeat) return;
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && this.o.onEnter) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.o.onEnter();
    } else if (e.code === 'Escape' && this.o.onEscape) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.o.onEscape();
    }
  };

  destroy(): void {
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
