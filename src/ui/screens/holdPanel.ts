import { TEXTS } from '@content/texts';
import type { RarityId } from '@core/content/types';
import { type Cell, type HoldItem, type Placement, type Rotation, rotateCells, shapeBounds } from '@core/hold/hold';
import type { GameModel } from '@core/model/game';
import { assetUrl } from '../../assets/registry';
import { hasUiAsset } from '../assetVars';
import { button } from '../components/button';
import { icon, keycap } from '../components/icon';
import { actionHint, ItemTip } from '../components/itemTip';
import { panel } from '../components/panel';
import { h } from '../dom';
import { formatMoney } from '../format';
import { cellsOutline, HOLD_CELL, HOLD_GAP, roughPath } from '../holdShape';
import { TOKENS } from '../tokens';

/** «Рыба в руке» вместо uid в подтверждении выброса. */
const HAND = -1;

interface DragState {
  pointerId: number;
  /** Рыба из трюма (uid) или из руки (null). */
  uid: number | null;
  fishId: string;
  rot: Rotation;
  ghost: HTMLElement;
  /** Рыба на своём месте: пока несём, место пустое (и подложки нет). */
  source: HTMLElement;
  /** Захват: смещение указателя от левого верхнего угла фигуры, px. */
  grabX: number;
  grabY: number;
  startX: number;
  startY: number;
  /** Где указатель сейчас. */
  x: number;
  y: number;
  moved: boolean;
  target: Placement | null;
}

/**
 * Трюм (game-concept.md, раздел 8; макет «Награда»): деревянная панель 460×656 справа, сетка в форме лодки
 * (клетка 64, зазор 6); под предметом — подложка цвета его редкости; «В руке» — отдельная панель слева.
 * Всё управление — удержанием и перетаскиванием (решение автора 2026-12-12), клика-выбора нет:
 *  - навёл мышь — окошко: название, цена, клавиши; R / H действуют на рыбу под мышью;
 *  - держит рыбу — рядом с ней подсказки управления, слева на воде «Выбросить в море»; подложка рыбы и ячейки под ней
 *    зелёные или красные (встанет / нет); R (на телефоне — второй палец) крутит; отпустил над водой — рыба за бортом.
 * Если места нет — рыба «в руке»: переложить, выбросить другую, «Найти место» или отпустить.
 * Правила — в модели (Hold, Sea), здесь только показ и ввод.
 */
export class HoldPanel {
  readonly el: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly itemsLayer: HTMLElement;
  private readonly hand: HTMLElement;
  private readonly handSlot: HTMLElement;
  /** Подсказки управления: едут рядом с рыбой, которую несут. Всё время лежат в body (прячутся классом):
   * у убранного со страницы элемента подложка перестаёт течь (flow.ts). */
  private readonly discardHint = actionHint(TEXTS.hold.discardKey, TEXTS.hold.discard);
  private readonly hints = h(
    'div.hold__hints',
    {},
    panel(
      'box',
      'hold__hints-panel',
      actionHint(TEXTS.hold.rotateKey, TEXTS.hold.rotate),
      this.discardHint,
      h('div.hold__hint-touch', {}, TEXTS.hold.rotateTouch),
    ),
  );
  /** Подсказка на воде: сюда можно выбросить. */
  private readonly seaHint = h('div.hold__sea', {}, h('span.hold__sea-arrow'), h('span', {}, TEXTS.hold.seaDrop));
  private readonly autoBtn: HTMLButtonElement;
  private readonly releaseBtn: HTMLButtonElement;
  private cellEls: HTMLElement[] = [];
  /** Рыба под мышью: окошко и клавиши R / H. Держится, пока мышь не сдвинулась (повернул — можно крутить дальше). */
  private hovered: number | null = null;
  private mouse: { x: number; y: number } | null = null;
  /** Какую рыбу (uid; HAND — в руке) ждёт подтверждение «Точно выбросить?» (клавиша H). */
  private confirming: number | null = null;
  private readonly tip = new ItemTip();
  private drag: DragState | null = null;
  private justPlaced: number | null = null;
  private justRotated: number | null = null;
  private _open = false;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly model: GameModel,
    private readonly onToggle: (open: boolean) => void,
    /** Рыбу бросили в воду в этой точке экрана (CSS px) — сцена покажет всплеск. */
    private readonly onSplash: (clientX: number, clientY: number) => void = () => {},
  ) {
    this.grid = h('div.hold__grid');
    this.itemsLayer = h('div.hold__items');
    this.handSlot = h('div.hold__hand-slot');
    this.autoBtn = button({ label: TEXTS.hold.autoPlace, variant: 'green', size: 'sm', onPress: () => this.model.sea.autoPlaceHand() });
    this.releaseBtn = button({ label: TEXTS.loot.release, variant: 'gray', size: 'sm', onPress: () => this.model.sea.releaseLoot() });
    this.hand = panel(
      'box',
      'hold__hand',
      h('div.hold__hand-title', {}, TEXTS.hold.inHand),
      h('div.hold__hand-note', {}, TEXTS.hints.noRoom),
      this.handSlot,
      h('div.hold__row', {}, this.autoBtn, this.releaseBtn),
    );
    const close = h(
      'button.hold__close',
      {
        type: 'button',
        ariaLabel: TEXTS.hold.close,
        title: `${TEXTS.hold.close} [${TEXTS.keys.hold}]`,
        onclick: () => this.setOpen(false),
      },
      keycap(TEXTS.keys.hold),
      // Подложка — та же панель small, что у «Причал»/«Квесты», отражённая к правому краю (макет «Награда»).
      panel('small', 'hold__close-panel', icon('ui.icon.cross', 'hold__close-icon')),
    );
    this.el = h(
      'div.hold',
      {},
      h(
        'div.hold__panel',
        {
          ariaLabel: TEXTS.hold.title,
          // ПКМ по самому трюму — просто закрыть (меню браузера не нужно).
          oncontextmenu: (e: Event) => {
            e.preventDefault();
            if (this.closesBySea) this.setOpen(false);
          },
        },
        // Пустая полоса над сеткой, как в макете «Награда».
        h('div.hold__foot'),
        h('div.hold__board', {}, this.grid, this.itemsLayer, this.tip.el),
      ),
      this.hand,
      this.seaHint,
      close,
    );
    if (hasUiAsset('ui.hold.wood')) this.el.classList.add('has-wood');
    if (hasUiAsset('ui.hold.cell')) this.el.classList.add('has-cell');
    this.buildGrid();
    document.body.append(this.hints);
    this.offs.push(
      model.hold.onChange(() => this.render()),
      model.events.on('hold:placed', (e) => {
        this.justPlaced = e.uid;
        this.render();
      }),
      model.events.on('loot:taken', () => this.render()),
      model.events.on('loot:released', () => this.render()),
      model.events.on('fish:caught', () => this.setOpen(true)),
      // Клюнуло при открытом трюме — он мешал бы рисовать.
      model.events.on('fish:bite', () => this.setOpen(false)),
      // Ночь кончилась (причал или тьма) — следующая начинается с закрытым трюмом.
      model.events.on('night:started', () => this.setOpen(false)),
      model.events.on('night:ended', () => this.setOpen(false)),
    );
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('pointermove', this.onHover);
    // Трюм выехал под неподвижную мышь — рыба под ней уже «наведена».
    this.el.addEventListener('transitionend', (e) => {
      if (e.target === this.el) this.updateHover();
    });
    this.render();
  }

  get isOpen(): boolean {
    return this._open;
  }

  setOpen(v: boolean): void {
    // Пока рыба в руке, трюм не закрыть — её нужно уложить или отпустить.
    if (!v && this.model.sea.loot?.stage === 'hand') return;
    if (this._open === v) return;
    this._open = v;
    this.el.classList.toggle('is-open', v);
    if (!v) {
      this.hovered = null;
      this.confirming = null;
      this.cancelDrag();
    }
    this.render();
    this.onToggle(v);
  }

  toggle(): void {
    this.setOpen(!this._open);
  }

  /** Клик по воде закрывает трюм: рыбу не несут и в руке ничего нет. */
  get closesBySea(): boolean {
    return this._open && !this.drag && this.model.sea.phase !== 'loot';
  }

  // ---------- Отрисовка ----------

  private buildGrid(): void {
    const hold = this.model.hold;
    this.grid.style.setProperty('--cols', String(hold.cols));
    this.grid.style.setProperty('--rows', String(hold.rows));
    this.itemsLayer.style.setProperty('--cols', String(hold.cols));
    this.itemsLayer.style.setProperty('--rows', String(hold.rows));
    this.cellEls = [];
    this.grid.replaceChildren();
    for (let y = 0; y < hold.rows; y++) {
      for (let x = 0; x < hold.cols; x++) {
        const c = h('div.hold__cell');
        if (!hold.isCell(x, y)) c.classList.add('is-void');
        c.style.gridColumn = String(x + 1);
        c.style.gridRow = String(y + 1);
        this.grid.append(c);
        this.cellEls[y * hold.cols + x] = c;
      }
    }
  }

  private render(): void {
    const hold = this.model.hold;
    const loot = this.model.sea.loot;
    this.itemsLayer.replaceChildren(...hold.items.map((it) => this.itemEl(it)));
    // Рука.
    const inHand = loot?.stage === 'hand' ? loot.fish : null;
    this.hand.classList.toggle('is-visible', !!inHand);
    this.handSlot.replaceChildren();
    if (inHand) {
      const piece = this.pieceEl(inHand.fishId, 0);
      piece.classList.add('hold__piece--hand');
      piece.addEventListener('pointerdown', (e) => this.startDrag(e, null, inHand.fishId, 0, piece));
      this.handSlot.append(piece);
      this.autoBtn.disabled = !this.model.sea.handFits();
    }
    this.renderHints();
    this.renderTip();
    this.justPlaced = null;
    this.justRotated = null;
  }

  private renderHints(): void {
    const d = this.drag;
    const confirm = !!d && this.confirming === (d.uid ?? HAND);
    this.discardHint.classList.toggle('is-danger', confirm);
    const label = this.discardHint.querySelector('.action-hint__label');
    if (label) label.textContent = confirm ? TEXTS.hold.discardConfirm : TEXTS.hold.discard;
  }

  /** Окошко предмета: у рыбы под мышью; на телефоне — пока палец на рыбе. */
  private renderTip(): void {
    const hold = this.model.hold;
    const uid = this.hovered;
    const it = uid !== null && this._open && !this.drag?.moved ? hold.get(uid) : undefined;
    if (!it) {
      if (this.hovered !== null && !hold.get(this.hovered)) this.hovered = null;
      this.tip.set(null);
      return;
    }
    const fish = this.model.content.fish.find((f) => f.id === it.fishId);
    const b = shapeBounds(rotateCells(hold.shape(it.fishId), it.rot));
    const confirm = this.confirming === it.uid;
    const s = this.tip.el.style;
    s.setProperty('--x', String(it.x));
    s.setProperty('--y', String(it.y));
    s.setProperty('--w', String(b.width));
    s.setProperty('--h', String(b.height));
    // Верхние ряды — окошко под рыбой: над ней кнопки и край экрана.
    this.tip.el.classList.toggle('is-below', it.y < 3);
    this.tip.set({
      title: fish?.name ?? it.fishId,
      price: it.price > 0 ? formatMoney(it.price) : undefined,
      actions: [
        { key: TEXTS.hold.rotateKey, label: TEXTS.hold.rotate },
        { key: TEXTS.hold.discardKey, label: confirm ? TEXTS.hold.discardConfirm : TEXTS.hold.discard, danger: confirm },
      ],
    });
    // Ширина — по содержимому: мерим после заполнения, чтобы окошко встало по центру рыбы и не вышло за сетку.
    s.setProperty('--tip-w', `${this.tip.el.offsetWidth}px`);
  }

  private readonly onHover = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    this.mouse = { x: e.clientX, y: e.clientY };
    this.updateHover();
  };

  private updateHover(): void {
    if (!this._open || !this.mouse || this.drag?.moved) return;
    const el = document.elementFromPoint(this.mouse.x, this.mouse.y)?.closest<HTMLElement>('.hold__item');
    const uid = el && this.itemsLayer.contains(el) ? Number(el.dataset.uid) : null;
    if (uid === this.hovered) return;
    this.hovered = uid;
    // Ушли с рыбы — подтверждение снимается.
    this.confirming = null;
    this.renderTip();
  }

  /** Фигура рыбы: подложка по форме клеток цвета редкости + картинка, повёрнутая вместе с фигурой. */
  private pieceEl(fishId: string, rot: Rotation): HTMLElement {
    const cells = rotateCells(this.model.hold.shape(fishId), rot);
    const b = shapeBounds(cells);
    const el = h('div.hold__piece');
    el.style.setProperty('--w', String(b.width));
    el.style.setProperty('--h', String(b.height));
    const fish = this.model.content.fish.find((f) => f.id === fishId);
    el.append(pieceUnderlay(cells, fish?.stats?.rarity ?? 'common'));
    const url = fish ? assetUrl(fish.image) : undefined;
    const img = url ? h('img.hold__fish', { src: url, alt: fish?.name ?? '', draggable: false }) : h('div.hold__fish');
    // Картинка рыбы горизонтальна; фигура при rot 1/3 стоит вертикально — картинку поворачиваем.
    img.classList.add(`is-rot${rot}`);
    el.append(img);
    return el;
  }

  private itemEl(it: HoldItem): HTMLElement {
    const el = this.pieceEl(it.fishId, it.rot);
    el.classList.add('hold__item');
    el.dataset.uid = String(it.uid);
    el.style.setProperty('--x', String(it.x));
    el.style.setProperty('--y', String(it.y));
    if (it.uid === this.justPlaced) el.classList.add('is-new');
    if (it.uid === this.justRotated) el.classList.add('is-rotated');
    el.addEventListener('pointerdown', (e) => this.startDrag(e, it.uid, it.fishId, it.rot, el));
    return el;
  }

  // ---------- Перетаскивание ----------

  private step(): { cell: number; gap: number; rect: DOMRect } {
    const rect = this.grid.getBoundingClientRect();
    const first = this.cellEls[0]?.getBoundingClientRect();
    const second = this.cellEls[1]?.getBoundingClientRect();
    const cell = first?.width ?? 40;
    const gap = first && second ? second.left - first.right : 0;
    return { cell, gap, rect };
  }

  /**
   * Рыба под курсором. Лежит в body, вне .hold — размер клетки (--cell, --gap) трюма там не виден, поэтому задаём его
   * явно, в пикселях экрана: иначе картинка берёт свой исходный размер и после поворота «вырастает».
   */
  private ghostEl(fishId: string, rot: Rotation): HTMLElement {
    const { cell, gap } = this.step();
    const ghost = this.pieceEl(fishId, rot);
    ghost.classList.add('hold__ghost');
    ghost.style.setProperty('--cell', `${cell}px`);
    ghost.style.setProperty('--gap', `${gap}px`);
    return ghost;
  }

  private startDrag(e: PointerEvent, uid: number | null, fishId: string, rot: Rotation, source: HTMLElement): void {
    if (this.drag || e.button !== 0) return;
    e.preventDefault();
    this.hovered = uid;
    const r = source.getBoundingClientRect();
    const ghost = this.ghostEl(fishId, rot);
    document.body.append(ghost);
    this.drag = {
      pointerId: e.pointerId,
      uid,
      fishId,
      rot,
      ghost,
      source,
      grabX: e.clientX - r.left,
      grabY: e.clientY - r.top,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      target: null,
    };
    ghost.style.transform = `translate(${r.left}px, ${r.top}px)`;
    ghost.style.visibility = 'hidden';
    this.el.classList.add('is-holding');
    this.renderTip();
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerdown', this.onSecondFinger, { capture: true });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
  }

  private readonly onMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
    if (!d.moved) this.lift();
    this.moveGhost(e.clientX, e.clientY);
  };

  /** Рыба поднята с места: её место пустое, под указателем — её копия. */
  private lift(): void {
    const d = this.drag;
    if (!d || d.moved) return;
    d.moved = true;
    d.ghost.style.visibility = '';
    d.source.classList.add('is-lifted');
    this.el.classList.add('is-dragging');
    this.confirming = null;
    this.renderHints();
    this.renderTip();
    this.hints.classList.add('is-visible');
  }

  /** Подсказки — справа от рыбы по её середине; у правого края экрана — слева от неё. */
  private placeHints(left: number, top: number): void {
    const d = this.drag;
    if (!d) return;
    const gap = this.step().cell * 0.22;
    const w = this.hints.offsetWidth;
    const g = d.ghost;
    const right = left + g.offsetWidth + gap;
    const x = right + w <= window.innerWidth ? right : left - gap - w;
    const y = top + (g.offsetHeight - this.hints.offsetHeight) / 2;
    this.hints.style.transform = `translate(${x}px, ${y}px)`;
  }

  /** Второй палец, пока рыбу держат, — повернуть (на телефоне клавиш нет). Дальше касание не идёт: не стик и не заброс. */
  private readonly onSecondFinger = (e: PointerEvent): void => {
    if (!this.drag || e.pointerType !== 'touch' || e.pointerId === this.drag.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    this.rotateHeld();
  };

  /** Указатель над водой слева от трюма (не над окном или кнопкой) — отпустить = выбросить. */
  private overSea(x: number, y: number): boolean {
    const panelEl = this.grid.closest('.hold__panel');
    if (!panelEl || x > panelEl.getBoundingClientRect().left - 12) return false;
    return !document.elementFromPoint(x, y)?.closest('.hold, .window__panel, button');
  }

  private moveGhost(px: number, py: number): void {
    const d = this.drag;
    if (!d) return;
    d.x = px;
    d.y = py;
    const left = px - d.grabX;
    const top = py - d.grabY;
    d.ghost.style.transform = `translate(${left}px, ${top}px)`;
    this.placeHints(left, top);
    const sea = this.overSea(px, py);
    this.seaHint.classList.toggle('is-over', sea);
    if (sea) {
      d.target = null;
      this.showTarget(d.fishId, null, false);
      return;
    }
    const { cell, gap, rect } = this.step();
    const stepPx = cell + gap;
    const x = Math.round((left - rect.left) / stepPx);
    const y = Math.round((top - rect.top) / stepPx);
    d.target = { x, y, rot: d.rot };
    const ok = this.model.hold.canPlace(d.fishId, d.target, d.uid ?? undefined);
    this.showTarget(d.fishId, d.target, ok);
  }

  /**
   * Куда ляжет рыба: ячейки загораются по сетке, а подложка едет вместе с рыбой; обе зелёные (встанет) или красные (не
   * встанет). Вне сетки ячейки не горят, подложка — цвета редкости. null — погасить.
   */
  private showTarget(fishId: string, p: Placement | null, ok: boolean): void {
    for (const c of this.cellEls) c?.classList.remove('is-ok', 'is-bad');
    const hold = this.model.hold;
    const over = p ? hold.cellsAt(fishId, p).filter((c) => c.x >= 0 && c.y >= 0 && c.x < hold.cols && c.y < hold.rows) : [];
    for (const c of over) this.cellEls[c.y * hold.cols + c.x]?.classList.add(ok ? 'is-ok' : 'is-bad');
    const under = this.drag?.ghost.querySelector('.hold__underlay');
    under?.classList.toggle('is-ok', over.length > 0 && ok);
    under?.classList.toggle('is-bad', over.length > 0 && !ok);
  }

  private readonly onUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved) {
      this.cancelDrag();
      return;
    }
    if (this.overSea(e.clientX, e.clientY)) {
      this.throwHeld(true);
      return;
    }
    const t = d.target;
    if (t) {
      if (d.uid === null) this.model.sea.placeHand(t);
      else this.model.moveFish(d.uid, t);
    }
    // Не встала — возвращается на место (просто перерисовка).
    this.cancelDrag();
    this.render();
  };

  private readonly onCancel = (e: PointerEvent): void => {
    if (this.drag && e.pointerId === this.drag.pointerId) this.cancelDrag();
  };

  private cancelDrag(): void {
    const d = this.drag;
    if (!d) return;
    this.showTarget(d.fishId, null, false);
    d.ghost.remove();
    this.hints.classList.remove('is-visible');
    d.source.classList.remove('is-lifted');
    this.drag = null;
    this.confirming = null;
    this.el.classList.remove('is-dragging', 'is-holding');
    this.seaHint.classList.remove('is-over');
    // Палец убрали — окошка нет (у мыши наведение остаётся).
    if (!this.mouse) this.hovered = null;
    this.renderHints();
    this.renderTip();
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerdown', this.onSecondFinger, { capture: true });
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
  }

  /** R — повернуть, H — выбросить: рыбу, которую держат, или рыбу под мышью. */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this._open || e.repeat || this.model.paused) return;
    if (e.code === 'KeyR') {
      if (this.drag) this.rotateHeld();
      else this.rotate(this.hovered);
    } else if (e.code === 'KeyH') {
      if (this.drag) this.discardHeld();
      else this.discard(this.hovered);
    }
  };

  private rotateHeld(): void {
    const d = this.drag;
    if (!d) return;
    this.lift();
    this.confirming = null;
    this.renderHints();
    const r = d.ghost.getBoundingClientRect();
    d.rot = ((d.rot + 1) % 4) as Rotation;
    const fresh = this.ghostEl(d.fishId, d.rot);
    // Поворот по часовой: точка захвата (x, y) в рамке W×H переходит в (H − y, x) в рамке H×W.
    const gx = d.grabX;
    d.grabX = r.height - d.grabY;
    d.grabY = gx;
    d.ghost.replaceWith(fresh);
    d.ghost = fresh;
    this.moveGhost(d.x, d.y);
  }

  /** H, пока рыбу держат: первое нажатие — «Точно выбросить?», второе — за борт. Бросок в море — сразу, без вопроса. */
  private discardHeld(): void {
    const d = this.drag;
    if (!d) return;
    const id = d.uid ?? HAND;
    if (this.confirming !== id) {
      this.lift();
      this.confirming = id;
      this.renderHints();
      // Подпись стала длиннее — подсказки встают заново, чтобы не заехать на рыбу.
      this.moveGhost(d.x, d.y);
      return;
    }
    this.throwHeld(this.overSea(d.x, d.y));
  }

  /** Выбросить рыбу, которую держат: она уменьшается и уходит под воду; intoSea — над водой, со всплеском. */
  private throwHeld(intoSea: boolean): void {
    const d = this.drag;
    if (!d) return;
    const r = d.ghost.getBoundingClientRect();
    const fall = d.ghost.cloneNode(true) as HTMLElement;
    document.body.append(fall);
    const from = d.ghost.style.transform;
    const ms = TOKENS.motion.slow;
    fall.animate(
      [
        { transform: from, opacity: 0.92 },
        { transform: `${from} translateY(${r.height * 0.15}px) scale(0.45)`, opacity: 0 },
      ],
      { duration: ms, easing: 'ease-in', fill: 'forwards' },
    );
    setTimeout(() => fall.remove(), ms);
    if (intoSea) setTimeout(() => this.onSplash(r.left + r.width / 2, r.top + r.height / 2), ms * 0.6);
    const uid = d.uid;
    this.cancelDrag();
    this.hovered = null;
    if (uid === null) this.model.sea.releaseLoot();
    else this.model.discardFish(uid);
    this.render();
  }

  private rotate(uid: number | null): void {
    if (uid === null) return;
    this.confirming = null;
    this.justRotated = uid;
    if (!this.model.rotateFish(uid)) this.justRotated = null;
    this.render();
  }

  /** Первое нажатие — «Точно выбросить?», второе — за борт. */
  private discard(uid: number | null): void {
    if (uid === null) return;
    if (this.confirming !== uid) {
      this.confirming = uid;
      this.render();
      return;
    }
    const el = this.itemsLayer.querySelector(`[data-uid="${uid}"]`);
    this.confirming = null;
    if (this.hovered === uid) this.hovered = null;
    this.renderTip();
    if (el) {
      el.classList.add('is-gone');
      setTimeout(() => this.model.discardFish(uid), TOKENS.motion.slow);
    } else this.model.discardFish(uid);
  }

  destroy(): void {
    this.cancelDrag();
    for (const off of this.offs) off();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('pointermove', this.onHover);
    this.hints.remove();
    this.el.remove();
  }
}

/** Виды подложки: редкость рыбы и снаряжение (цвета — TOKENS.color.rarity*, gear; снаряжения в трюме пока нет);
 * ok / bad — место под рыбой, которую несут: встанет / не встанет. */
export type UnderlayKind = RarityId | 'gear' | 'ok' | 'bad';

/** Полупрозрачная подложка предмета: единое пятно по форме клеток, край — как у ячеек. */
export function pieceUnderlay(cells: readonly Cell[], kind: UnderlayKind): SVGSVGElement {
  const b = shapeBounds([...cells]);
  const size = (n: number) => n * HOLD_CELL + (n - 1) * HOLD_GAP;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', `hold__underlay is-${kind}`);
  svg.setAttribute('viewBox', `0 0 ${size(b.width)} ${size(b.height)}`);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', roughPath(cellsOutline(cells), cells.length * 2.3));
  svg.append(path);
  return svg;
}
