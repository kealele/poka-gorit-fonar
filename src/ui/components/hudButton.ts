import { h } from '../dom';
import { icon, keycap } from './icon';
import { type PanelSkin, panel } from './panel';

/** Кнопка HUD: панель-скин + иконка + плашка хоткея. Активная кнопка подсвечена (как «Причал» в Figma). */
export function hudButton(opts: {
  skin: PanelSkin;
  icon: string;
  /** Хоткей на плашке (только ПК); нет — кнопка без подсказки клавиши. */
  key?: string;
  /** Круглая плашка хоткея (сумка в Figma). */
  keyRound?: boolean;
  label: string;
  className: string;
  onPress: () => void;
}): HTMLButtonElement {
  const btn = h(
    'button.hud-button',
    {
      type: 'button',
      ariaLabel: opts.key ? `${opts.label} (${opts.key})` : opts.label,
      title: opts.key ? `${opts.label} [${opts.key}]` : opts.label,
    },
    panel(opts.skin, 'hud-button__panel', icon(opts.icon, 'hud-button__icon')),
  );
  if (opts.key) {
    const k = keycap(opts.key);
    if (opts.keyRound) {
      k.classList.add('keycap--round');
      k.classList.remove('keycap--asset');
      k.querySelector('.keycap__bg')?.remove();
    }
    btn.append(k);
  }
  btn.classList.add(...opts.className.split(' '));
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    opts.onPress();
  });
  return btn;
}
