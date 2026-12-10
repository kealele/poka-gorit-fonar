import { TEXTS } from '@content/texts';
import type { GameModel } from '@core/model/game';
import { assetUrl, stretchUrl } from '../../assets/registry';
import { keycap } from '../components/icon';
import { panel } from '../components/panel';
import { h } from '../dom';
import { formatMoney } from '../format';

/** Кнопка в стиле макета «Награда»: серая / зелёная (SVG-фон из Figma). */
function lootButton(kind: 'gray' | 'green', label: string, onclick: () => void, key?: string): HTMLButtonElement {
  const url = stretchUrl(`ui.button.${kind}`);
  const b = h(
    `button.loot-btn.loot-btn--${kind}`,
    { type: 'button', onclick, style: url ? { backgroundImage: `url("${url}")` } : {} },
    label,
  );
  if (key) b.append(keycap(key));
  return b;
}

/**
 * Окно улова (макет «Награда»): иллюстрация рыбы, название, цена, «Отпустить» (серая) и «Забрать» (зелёная).
 * Появляется с «рывком» рыбы; Enter — забрать.
 */
export class LootWindow {
  readonly el: HTMLElement;
  private readonly img: HTMLImageElement;
  private readonly name: HTMLElement;
  private readonly price: HTMLElement;
  private readonly offs: (() => void)[] = [];

  constructor(private readonly model: GameModel) {
    this.img = h('img.loot__fish', { alt: '', draggable: false });
    this.name = h('div.loot__name');
    this.price = h('div.loot__price');
    this.el = h(
      'div.loot',
      {},
      panel(
        'big',
        'loot__panel',
        h(
          'div.loot__body',
          {},
          this.img,
          this.name,
          this.price,
          h(
            'div.loot__buttons',
            {},
            lootButton('gray', TEXTS.loot.release, () => model.sea.releaseLoot()),
            lootButton('green', TEXTS.loot.take, () => model.sea.takeLoot(), TEXTS.keys.accept),
          ),
        ),
      ),
    );
    this.offs.push(
      model.events.on('fish:caught', (e) => this.show(e.fishId, e.price)),
      model.events.on('loot:taken', () => this.hide()),
      model.events.on('loot:released', () => this.hide()),
      model.events.on('night:ended', () => this.hide()),
    );
    window.addEventListener('keydown', this.onKey);
  }

  private show(fishId: string, price: number): void {
    const fish = this.model.content.fish.find((f) => f.id === fishId);
    const url = fish ? assetUrl(fish.image) : undefined;
    if (url) this.img.src = url;
    this.name.textContent = fish?.name ?? fishId;
    this.price.textContent = formatMoney(price);
    this.el.classList.remove('is-open');
    void this.el.offsetWidth;
    this.el.classList.add('is-open');
  }

  private hide(): void {
    this.el.classList.remove('is-open');
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.el.classList.contains('is-open') || e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      this.model.sea.takeLoot();
    }
  };

  destroy(): void {
    for (const off of this.offs) off();
    window.removeEventListener('keydown', this.onKey);
  }
}

/** Итоги ночи: вернулся к причалу или тьма забрала улов; «Новая ночь». (До деревни из п. 4.) */
export class NightSummary {
  readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly line: HTMLElement;
  private readonly note: HTMLElement;
  private readonly offs: (() => void)[] = [];
  private timer = 0;

  constructor(model: GameModel) {
    this.title = h('div.summary__title');
    this.line = h('div.summary__line');
    this.note = h('div.summary__note');
    this.el = h(
      'div.summary',
      {},
      panel(
        'big',
        'summary__panel',
        h(
          'div.summary__body',
          {},
          this.title,
          this.line,
          this.note,
          lootButton('green', TEXTS.night.again, () => model.startNight(), TEXTS.keys.accept),
        ),
      ),
    );
    this.offs.push(
      model.events.on('night:ended', (e) => {
        const lost = e.reason === 'lost';
        this.title.textContent = lost ? TEXTS.night.lostTitle : TEXTS.night.returnedTitle;
        this.line.textContent = lost ? TEXTS.night.lostLine(e.fishCount, e.value) : TEXTS.night.catchLine(e.fishCount, e.value);
        this.note.textContent = !lost && e.fishCount > 0 ? TEXTS.night.keepNote : '';
        this.el.classList.toggle('is-lost', lost);
        // После щупалец и затемнения — с задержкой, чтобы анимация успела (anim/config: night).
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.el.classList.add('is-open'), lost ? 3000 : 600);
      }),
      model.events.on('night:started', () => {
        window.clearTimeout(this.timer);
        this.el.classList.remove('is-open');
      }),
    );
    window.addEventListener('keydown', (e) => {
      if (this.el.classList.contains('is-open') && (e.code === 'Enter' || e.code === 'NumpadEnter')) model.startNight();
    });
  }
}

/** Находка: окно с названием и текстом (тексты — автор), «Дальше». */
export class FindingWindow {
  readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;

  constructor(model: GameModel) {
    this.title = h('div.finding__title');
    this.text = h('div.finding__text');
    this.el = h(
      'div.finding',
      {},
      panel(
        'big',
        'finding__panel',
        h(
          'div.finding__body',
          {},
          h('div.finding__kicker', {}, TEXTS.finding.found),
          this.title,
          this.text,
          lootButton('gray', TEXTS.finding.close, () => this.el.classList.remove('is-open'), TEXTS.keys.accept),
        ),
      ),
    );
    model.events.on('finding:picked', (e) => {
      const f = model.content.findings.find((x) => x.id === e.findingId);
      this.title.textContent = f?.title ?? '';
      this.text.textContent = f?.text ?? '';
      this.el.classList.add('is-open');
    });
    window.addEventListener('keydown', (e) => {
      if (this.el.classList.contains('is-open') && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape'))
        this.el.classList.remove('is-open');
    });
  }
}

/** Поручения (Q, решение автора 2026-12-09): взятые заказы с прогрессом; пока заказов нет — пустое состояние. */
export class QuestsPanel {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;

  constructor(private readonly model: GameModel) {
    this.list = h('div.quests__list');
    this.el = h('div.quests', {}, panel('zone', 'quests__panel', h('div.quests__title', {}, TEXTS.quests.title), this.list));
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
