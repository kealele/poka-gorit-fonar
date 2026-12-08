import { TEXTS } from '@content/texts';
import type { GameModel } from '@core/model/game';
import type { Controls } from '@game/input/controls';
import type { Action } from '@game/input/keymap';
import { CursorHint } from '../components/cursorHint';
import { Hint } from '../components/hint';
import { hudButton } from '../components/hudButton';
import { LanternBar } from '../components/lanternBar';
import { MoneyCounter } from '../components/moneyCounter';
import { panel } from '../components/panel';
import { VirtualStick } from '../components/virtualStick';
import { h } from '../dom';

/** Режим HUD: в море — всё; на вываживании — только деньги и подсказка (Figma); скрыт — для заставок. */
export type HudMode = 'sea' | 'reel' | 'hidden';

/**
 * HUD моря по макету «Общий» (game-concept.md, раздел 12): зона слева вверху, полоса фонаря по центру,
 * деньги справа вверху, «Причал» (G) и «Квесты» (Q) слева внизу, сумка-трюм (B) справа внизу.
 * Только показывает состояние модели и передаёт нажатия в Controls; правил не содержит.
 */
export class Hud {
  readonly el: HTMLElement;
  readonly hint = new Hint();
  readonly cursorHint = new CursorHint(TEXTS.hints.cast);
  private readonly lantern = new LanternBar();
  private readonly money: MoneyCounter;
  private readonly zoneTitle = h('div.zone__title', {}, TEXTS.hud.zoneTitle);
  private readonly zoneName = h('div.zone__name', {}, TEXTS.hud.zoneSubtitle);
  private readonly buttons: Record<'dock' | 'quests' | 'hold', HTMLButtonElement>;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly model: GameModel,
    controls: Controls,
  ) {
    this.money = new MoneyCounter(model.money);
    const press = (a: Action) => () => controls.trigger(a, 'pointer');
    this.buttons = {
      dock: hudButton({
        skin: 'small',
        icon: 'ui.icon.dock',
        key: TEXTS.keys.dock,
        label: TEXTS.hud.dock,
        className: 'hud__dock',
        onPress: press('dock'),
      }),
      quests: hudButton({
        skin: 'small',
        icon: 'ui.icon.quests',
        key: TEXTS.keys.quests,
        label: TEXTS.hud.quests,
        className: 'hud__quests',
        onPress: press('quests'),
      }),
      hold: hudButton({
        skin: 'circle',
        icon: 'ui.icon.bag',
        key: TEXTS.keys.hold,
        label: TEXTS.hud.hold,
        className: 'hud__hold',
        onPress: press('hold'),
      }),
    };
    const stick = new VirtualStick((x, y) => controls.setStick(x, y));
    this.el = h(
      'div.hud',
      {},
      panel('zone', 'hud__zone zone', this.zoneTitle, this.zoneName),
      h('div.hud__lantern', {}, this.lantern.el),
      h('div.hud__money', {}, this.money.el),
      this.buttons.dock,
      this.buttons.quests,
      this.buttons.hold,
      h('div.hud__stick', {}, stick.el),
      this.hint.el,
      this.cursorHint.el,
    );
    this.offs.push(
      model.events.on('money:changed', (e) => this.money.set(e.money)),
      // В каркасе кнопки только переключают подсветку; что они делают — п. 3 (указатель на причал, квесты, трюм).
      controls.events.on('action', ({ action }) => {
        if (action === 'dock' || action === 'quests' || action === 'hold') this.buttons[action].classList.toggle('is-active');
      }),
    );
    this.setMode('sea');
  }

  /** Вызывать каждый кадр: читает непрерывные значения модели (свет фонаря). */
  update(): void {
    this.lantern.set(this.model.lantern.fraction, this.model.lantern.lit);
  }

  setMode(mode: HudMode): void {
    this.el.dataset.mode = mode;
  }

  setZone(name: string): void {
    this.zoneName.textContent = name;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.el.remove();
  }
}
