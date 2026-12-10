import { h } from '../dom';
import { flowLayer } from '../flow';
import { keycap } from './icon';

export type ButtonVariant = 'green' | 'gray' | 'danger';
export type ButtonSize = 'lg' | 'sm';

export interface ButtonOptions {
  label: string;
  /** green — принять («Забрать»), gray — нейтральная («Отпустить»), danger — опасная («Выбросить»). */
  variant?: ButtonVariant;
  /** lg — кнопка окна (254×76, как в Figma), sm — кнопка панели. */
  size?: ButtonSize;
  /** Хоткей на плашке (только ПК). */
  key?: string;
  onPress: () => void;
}

/**
 * Кнопка дизайн-системы (styles.css, «Кнопки»): форма из Figma с «рваным» краем, цвет варианта — из токенов.
 * Состояния — CSS: наведение, нажатие, фокус с клавиатуры, disabled, .is-selected, .is-confirm.
 * Подпись можно менять через setButtonLabel (хоткей сохраняется).
 */
export function button(o: ButtonOptions): HTMLButtonElement {
  const b = h(
    `button.btn.btn--${o.variant ?? 'gray'}.btn--${o.size ?? 'lg'}`,
    { type: 'button' },
    // Фон: форма кнопки из Figma как маска (цвет — токены варианта), край медленно течёт.
    flowLayer('ui.button.gray', 'btn__bg', { mode: 'mask' }),
    h('span.btn__label', {}, o.label),
  );
  if (o.key) b.append(keycap(o.key));
  b.addEventListener('click', (e) => {
    e.preventDefault();
    if (!b.disabled) o.onPress();
  });
  return b;
}

export function setButtonLabel(b: HTMLButtonElement, label: string): void {
  const el = b.querySelector('.btn__label');
  if (el) el.textContent = label;
}
