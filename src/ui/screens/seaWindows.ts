import { TEXTS } from '@content/texts';
import type { GameModel } from '@core/model/game';
import { assetUrl } from '../../assets/registry';
import { hasUiAsset } from '../assetVars';
import { button } from '../components/button';
import { panel } from '../components/panel';
import { ModalWindow } from '../components/window';
import { h } from '../dom';
import { formatMoney } from '../format';

/**
 * Окно улова (макет «Награда»): иллюстрация рыбы, название, цена, «Отпустить» (серая) и «Забрать» (зелёная).
 * По центру экрана (трюм выезжает справа и окно не закрывает). Рыба «выныривает»; Enter — забрать.
 */
export class LootWindow {
  readonly window: ModalWindow;
  private readonly img: HTMLImageElement;
  private readonly name: HTMLElement;
  private readonly price: HTMLElement;
  private readonly offs: (() => void)[] = [];

  constructor(private readonly model: GameModel) {
    this.window = new ModalWindow({ className: 'loot', onEnter: () => model.sea.takeLoot() });
    this.img = h('img.loot__fish', { alt: '', draggable: false });
    this.name = h('div.loot__name.type-title');
    this.price = h('div.loot__price.type-price');
    this.window.body.append(
      this.img,
      this.name,
      this.price,
      h('div.window__spacer'),
      h(
        'div.window__actions',
        {},
        button({ label: TEXTS.loot.release, variant: 'gray', onPress: () => model.sea.releaseLoot() }),
        button({ label: TEXTS.loot.take, variant: 'green', key: TEXTS.keys.accept, onPress: () => model.sea.takeLoot() }),
      ),
    );
    this.offs.push(
      model.events.on('fish:caught', (e) => this.show(e.fishId, e.price)),
      model.events.on('loot:taken', () => this.window.close()),
      model.events.on('loot:released', () => this.window.close()),
      model.events.on('night:ended', () => this.window.close()),
    );
  }

  get el(): HTMLElement {
    return this.window.el;
  }

  private show(fishId: string, price: number): void {
    const fish = this.model.content.fish.find((f) => f.id === fishId);
    const url = fish ? assetUrl(fish.image) : undefined;
    if (url) this.img.src = url;
    this.name.textContent = fish?.name ?? fishId;
    this.price.textContent = formatMoney(price);
    this.window.open(true);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.window.destroy();
  }
}

/** Итоги ночи: вернулся к причалу или тьма забрала улов; «Новая ночь». (До деревни из п. 4.) */
export class NightSummary {
  readonly window: ModalWindow;
  private readonly title: HTMLElement;
  private readonly line: HTMLElement;
  private readonly note: HTMLElement;
  private readonly offs: (() => void)[] = [];
  private timer = 0;

  constructor(model: GameModel) {
    this.window = new ModalWindow({ className: 'summary', scrim: true, onEnter: () => model.startNight() });
    this.title = h('div.summary__title.type-title');
    this.line = h('div.summary__line.type-body');
    this.note = h('div.summary__note.type-caption.text-muted');
    this.window.body.append(
      this.title,
      this.line,
      this.note,
      button({ label: TEXTS.night.again, variant: 'green', key: TEXTS.keys.accept, onPress: () => model.startNight() }),
    );
    this.offs.push(
      model.events.on('night:ended', (e) => {
        const lost = e.reason === 'lost';
        this.title.textContent = lost ? TEXTS.night.lostTitle : TEXTS.night.returnedTitle;
        this.line.textContent = lost ? TEXTS.night.lostLine(e.fishCount, e.value) : TEXTS.night.catchLine(e.fishCount, e.value);
        this.note.textContent = !lost && e.fishCount > 0 ? TEXTS.night.keepNote : '';
        this.window.el.classList.toggle('is-lost', lost);
        // После щупалец и затемнения — с задержкой, чтобы анимация успела (anim/config: night).
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.window.open(), lost ? 3000 : 600);
      }),
      model.events.on('night:started', () => {
        window.clearTimeout(this.timer);
        this.window.close();
      }),
    );
  }

  get el(): HTMLElement {
    return this.window.el;
  }
}

/** Находка: окно с названием и текстом (тексты — автор), «Дальше» (Enter или Esc). */
export class FindingWindow {
  readonly window: ModalWindow;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;

  constructor(model: GameModel) {
    const close = () => this.window.close();
    this.window = new ModalWindow({ className: 'finding', scrim: true, onEnter: close, onEscape: close });
    this.title = h('div.finding__title.type-title');
    this.text = h('div.finding__text.type-body');
    this.window.body.append(
      h('div.finding__kicker.type-label', {}, TEXTS.finding.found),
      this.title,
      this.text,
      button({ label: TEXTS.finding.close, variant: 'gray', key: TEXTS.keys.accept, onPress: close }),
    );
    model.events.on('finding:picked', (e) => {
      const f = model.content.findings.find((x) => x.id === e.findingId);
      this.title.textContent = f?.title ?? '';
      this.text.textContent = f?.text ?? '';
      this.window.open();
    });
  }

  get el(): HTMLElement {
    return this.window.el;
  }
}

/** Поручения (Q, решение автора 2026-12-09): взятые заказы с прогрессом; пока заказов нет — пустое состояние. */
export class QuestsPanel {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;

  constructor(private readonly model: GameModel) {
    this.list = h('div.quests__list');
    this.el = h('div.quests', {}, panel('box', 'quests__panel', h('div.quests__title', {}, TEXTS.quests.title), this.list));
    this.render();
  }

  render(): void {
    const taken = this.model.progress.orders
      .map((id) => this.model.content.orders.find((o) => o.id === id))
      .filter((o): o is NonNullable<typeof o> => !!o);
    if (taken.length === 0) {
      this.list.replaceChildren(h('div.quests__empty', {}, TEXTS.quests.empty));
      return;
    }
    const inHold = (fishId: string) => this.model.hold.items.filter((i) => i.fishId === fishId).length;
    this.list.replaceChildren(
      ...taken.map((o) =>
        h(
          'div.quests__item',
          {},
          h('div.quests__name', {}, o.title),
          ...(o.fish ?? []).map((f) => {
            const fish = this.model.content.fish.find((x) => x.id === f.fishId);
            return h('div.quests__fish', {}, `${fish?.name ?? f.fishId} ${Math.min(inHold(f.fishId), f.count)}/${f.count}`);
          }),
        ),
      ),
    );
  }

  setOpen(v: boolean): void {
    if (v) this.render();
    this.el.classList.toggle('is-open', v);
  }
}

/**
 * Указатель на причал (G, макет «Общий-указатель-причала»): стрелка на краю экрана к причалу и «Причал / 250м».
 * Когда причал на экране — метка над ним. Координаты приходят из сцены каждый кадр (CSS-пиксели окна).
 */
export class DockPointer {
  readonly el: HTMLElement;
  private readonly arrow: HTMLElement;
  private readonly meters: HTMLElement;
  private visible = false;

  constructor() {
    this.arrow = h('div.dock-pointer__arrow');
    if (hasUiAsset('ui.dock.arrow')) this.arrow.classList.add('has-asset');
    this.meters = h('div.dock-pointer__meters');
    this.el = h('div.dock-pointer', {}, h('div.dock-pointer__label', {}, TEXTS.hud.dock), this.meters, this.arrow);
  }

  setEnabled(v: boolean): void {
    this.visible = v;
    this.el.classList.toggle('is-visible', v);
  }

  /** x, y — точка причала на экране (может быть за краем); meters — расстояние. */
  update(x: number, y: number, meters: number): void {
    if (!this.visible) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const margin = Math.min(W, H) * 0.09;
    const onScreen = x > margin && x < W - margin && y > margin && y < H - margin;
    let px = x;
    let py = y;
    let angle = 90;
    if (!onScreen) {
      // Луч из центра экрана к причалу — до рамки с отступом.
      const cx = W / 2;
      const cy = H / 2;
      const dx = x - cx;
      const dy = y - cy;
      const k = Math.min((W / 2 - margin) / Math.abs(dx || 1e-6), (H / 2 - margin) / Math.abs(dy || 1e-6));
      px = cx + dx * k;
      py = cy + dy * k;
      angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    } else py = y - margin * 0.9;
    this.el.style.transform = `translate(${px}px, ${py}px)`;
    this.arrow.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
    this.el.classList.toggle('is-onscreen', onScreen);
    this.meters.textContent = TEXTS.hud.meters(meters);
  }
}
