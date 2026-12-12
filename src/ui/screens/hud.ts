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
import { Toasts } from '../components/toast';
import { VirtualStick } from '../components/virtualStick';
import { h } from '../dom';
import { DockPointer } from './dockPointer';
import { HoldPanel } from './holdPanel';
import { PauseWindow } from './pauseWindow';
import { FindingWindow, LootWindow, NightSummary, QuestsPanel } from './seaWindows';

/** Режим HUD: в море — всё; вываживание — только деньги и подсказка (Figma); улов — деньги и трюм; скрыт — заставки. */
export type HudMode = 'sea' | 'reel' | 'loot' | 'hidden';

/**
 * HUD моря по макетам «Общий», «Вываживание», «Награда» (game-concept.md, разделы 5–8, 12): зона и место слева вверху,
 * полоса фонаря, деньги, «Причал» (G) с указателем, «Квесты» (Q) с поручениями, сумка-трюм (B), окно улова,
 * итоги ночи, находки, подсказки внизу. Только показывает модель и передаёт нажатия; правил не содержит.
 */
export class Hud {
  readonly el: HTMLElement;
  readonly hint = new Hint();
  readonly cursorHint = new CursorHint(TEXTS.hints.cast);
  readonly dockPointer = new DockPointer({
    panels: () => [...this.el.querySelectorAll('.hud__zone, .hud__money, .hud__dock, .hud__quests, .hud__hold')],
    lantern: () => this.lantern.el,
    hint: () => (this.hint.visible ? this.hint.el : null),
  });
  readonly holdPanel: HoldPanel;
  readonly loot: LootWindow;
  readonly summary: NightSummary;
  readonly finding: FindingWindow;
  readonly quests: QuestsPanel;
  readonly toasts = new Toasts();
  readonly pause: PauseWindow;
  private readonly lantern = new LanternBar();
  private readonly money: MoneyCounter;
  private readonly zoneTitle = h('div.zone__title', {}, TEXTS.hud.zoneTitle);
  private readonly zoneName = h('div.zone__name', {}, TEXTS.hud.zoneSubtitle);
  private readonly buttons: Record<'dock' | 'quests' | 'hold', HTMLButtonElement>;
  private readonly offs: (() => void)[] = [];
  private placeId = '';
  private dockOn = false;
  private questsOn = false;
  /** Тап по воде через зону стика (телефон) — заброс; подключает main.ts. */
  onTap: (clientX: number, clientY: number) => void = () => {};
  /** Рыбу бросили из трюма в воду — всплеск в сцене; подключает main.ts. */
  onSplash: (clientX: number, clientY: number) => void = () => {};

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
        keyRound: true,
        label: TEXTS.hud.hold,
        className: 'hud__hold',
        onPress: press('hold'),
      }),
    };
    this.holdPanel = new HoldPanel(
      model,
      (open) => {
        this.buttons.hold.classList.toggle('is-active', open);
        this.el.classList.toggle('is-hold-open', open);
      },
      (x, y) => this.onSplash(x, y),
    );
    this.loot = new LootWindow(model);
    this.summary = new NightSummary(model);
    this.finding = new FindingWindow(model);
    this.quests = new QuestsPanel(model);
    // Пауза — только по Esc / P (решение автора 2026-12-10: кнопки паузы на экране нет).
    this.pause = new PauseWindow(model);
    const stick = new VirtualStick(
      (x, y) => controls.setStick(x, y),
      (x, y) => this.onTap(x, y),
    );
    this.el = h(
      'div.hud',
      {},
      panel('zone', 'hud__zone zone', this.zoneTitle, this.zoneName),
      h('div.hud__lantern', {}, this.lantern.el),
      h('div.hud__money', {}, this.money.el),
      this.buttons.dock,
      this.buttons.quests,
      this.quests.el,
      this.dockPointer.el,
      h('div.hud__stick', {}, stick.el),
      this.buttons.hold,
      this.holdPanel.el,
      this.loot.el,
      this.finding.el,
      this.summary.el,
      this.toasts.el,
      this.hint.el,
      this.cursorHint.el,
      this.pause.el,
    );
    const ev = model.events;
    this.offs.push(
      ev.on('money:changed', (e) => this.money.set(e.money)),
      controls.events.on('action', ({ action }) => this.onAction(action)),
      ev.on('zone:entered', () => this.syncZone(true)),
      ev.on('zone:blocked', (e) => this.toasts.show(TEXTS.hints.zoneBlocked[e.zoneId] ?? TEXTS.hints.zoneBlockedDefault, { ms: 3200 })),
      ev.on('lantern:out', () => this.hint.show(TEXTS.hints.dark)),
      ev.on('night:ended', () => {
        this.hint.hide();
        this.toasts.clear();
        this.setMode('hidden');
      }),
      ev.on('night:started', () => {
        this.hint.hide();
        this.setMode('sea');
        this.syncZone(false);
      }),
      ev.on('fish:bite', () => this.setMode('reel')),
      ev.on('reel:figure', () => this.hint.show(TEXTS.hints.reel, 'ui.icon.mouse-lmb')),
      ev.on('fish:escaped', () => {
        this.setMode('sea');
        this.hint.hide();
        this.toasts.show(TEXTS.hints.escaped, { tone: 'danger' });
      }),
      ev.on('fish:caught', () => {
        this.hint.hide();
        this.setMode('loot');
      }),
      ev.on('loot:taken', (e) => {
        if (e.placed) this.setMode('sea');
        else this.toasts.show(TEXTS.hints.noRoom, { tone: 'warn', ms: 3600 });
      }),
      ev.on('hold:placed', () => {
        if (this.model.sea.phase === 'sail') {
          this.setMode('sea');
          this.hint.hide();
        }
      }),
      ev.on('loot:released', () => {
        this.setMode('sea');
        this.hint.hide();
      }),
      ev.on('cast:empty', () => this.toasts.show(TEXTS.hints.castEmpty)),
    );
    this.setMode('sea');
    this.syncZone(false);
  }

  private onAction(action: Action): void {
    if (action === 'dock') {
      this.dockOn = !this.dockOn;
      this.buttons.dock.classList.toggle('is-active', this.dockOn);
      this.dockPointer.setEnabled(this.dockOn);
    } else if (action === 'quests') {
      this.questsOn = !this.questsOn;
      this.buttons.quests.classList.toggle('is-active', this.questsOn);
      this.quests.setOpen(this.questsOn);
    } else if (action === 'hold') {
      // Во время вываживания трюм не открывается (решение автора 2026-12-09).
      if (this.model.sea.phase === 'reel' || this.pause.isOpen) return;
      this.holdPanel.toggle();
    } else if (action === 'pause') {
      // Escape по порядку: открытое окно (находка, трюм) → пауза.
      if (!this.pause.isOpen && this.finding.window.isOpen) this.finding.window.close();
      else if (!this.pause.isOpen && this.holdPanel.isOpen && this.model.sea.loot?.stage !== 'hand') this.holdPanel.setOpen(false);
      else this.pause.toggle();
    }
  }

  /** Окна поверх моря, при которых клик по воде — не заброс. */
  isBlocking(): boolean {
    return (
      this.holdPanel.isOpen || this.loot.window.isOpen || this.summary.window.isOpen || this.finding.window.isOpen || this.pause.isOpen
    );
  }

  /** Поверх моря открыт только трюм, и клик по воде его закроет (ПКМ — ещё и забросит). */
  isOnlyHoldOpen(): boolean {
    return (
      this.holdPanel.closesBySea &&
      !this.loot.window.isOpen &&
      !this.summary.window.isOpen &&
      !this.finding.window.isOpen &&
      !this.pause.isOpen
    );
  }

  /** Плашка зоны: зона + ближайшее место. pulse — подсветить при смене. */
  private syncZone(pulse: boolean): void {
    const sea = this.model.sea;
    const zone = this.model.content.zones.find((z) => z.id === sea.zoneId);
    if (zone) this.zoneTitle.textContent = zone.name;
    this.syncPlace();
    if (pulse) {
      const el = this.zoneTitle.closest('.hud__zone');
      el?.classList.remove('is-pulse');
      void (el as HTMLElement | null)?.offsetWidth;
      el?.classList.add('is-pulse');
    }
  }

  private syncPlace(): void {
    const place = this.model.world.nearestPlace(this.model.sea.boat);
    if (place && place.id !== this.placeId) {
      this.placeId = place.id;
      this.zoneName.textContent = place.name;
    }
  }

  /** Вызывать каждый кадр: читает непрерывные значения модели (свет фонаря, место). */
  update(): void {
    this.lantern.set(this.model.lantern.fraction, this.model.lantern.lit);
    this.syncPlace();
  }

  setMode(mode: HudMode): void {
    this.el.dataset.mode = mode;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.holdPanel.destroy();
    this.loot.destroy();
    this.pause.window.destroy();
    this.el.remove();
  }
}
