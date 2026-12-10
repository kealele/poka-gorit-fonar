import { TEXTS } from '@content/texts';
import { type Cell, type HoldItem, type Placement, type Rotation, rotateCells, shapeBounds } from '@core/hold/hold';
import type { GameModel } from '@core/model/game';
import { assetUrl } from '../../assets/registry';
import { hasUiAsset } from '../assetVars';
import { button, setButtonLabel } from '../components/button';
import { icon, keycap } from '../components/icon';
import { panel } from '../components/panel';
import { h } from '../dom';
import { formatMoney } from '../format';
import { TOKENS } from '../tokens';

interface DragState {
  pointerId: number;
  /** Рыба из трюма (uid) или из руки (null). */
  uid: number | null;
  fishId: string;
  rot: Rotation;
  ghost: HTMLElement;
  /** Захват: смещение указателя от левого верхнего угла фигуры, px. */
  grabX: number;
  grabY: number;
  startX: number;
  startY: number;
  moved: boolean;
  target: Placement | null;
}

/**
 * Трюм (game-concept.md, раздел 8; макет «Награда»): деревянная панель 460×656 справа, сетка в форме лодки
 * (клетка 64, зазор 6), внизу — стоимость улова и действия с выбранной рыбой; «В руке» — отдельная панель слева.
 * Рыба занимает фигуру из клеток, её можно перетаскивать (клетки подсвечиваются: встанет / нет), поворачивать
 * (R или кнопка), выбросить (второе нажатие — подтверждение). Если места нет — рыба «в руке»: переложить, выбросить
 * другую, «Найти место» или отпустить. Правила — в модели (Hold, Sea), здесь только показ и ввод.
 */
export class HoldPanel {
  readonly el: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly itemsLayer: HTMLElement;
  private readonly hand: HTMLElement;
  private readonly handSlot: HTMLElement;
  private readonly actions: HTMLElement;
  private readonly valueEl: HTMLElement;
  private readonly rotateBtn: HTMLButtonElement;
  private readonly discardBtn: HTMLButtonElement;
  private readonly autoBtn: HTMLButtonElement;
  private readonly releaseBtn: HTMLButtonElement;
  private cellEls: HTMLElement[] = [];
  private selected: number | null = null;
  private confirmDiscard = false;
  private drag: DragState | null = null;
  private justPlaced: number | null = null;
  private justRotated: number | null = null;
  private _open = false;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly model: GameModel,
    private readonly onToggle: (open: boolean) => void,
  ) {
    this.grid = h('div.hold__grid');
    this.itemsLayer = h('div.hold__items');
    this.valueEl = h('div.hold__value');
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
    this.rotateBtn = button({
      label: TEXTS.hold.rotate,
      variant: 'gray',
      size: 'sm',
      key: TEXTS.hold.rotateKey,
      onPress: () => this.rotateSelected(),
    });
    this.discardBtn = button({ label: TEXTS.hold.discard, variant: 'danger', size: 'sm', onPress: () => this.discardSelected() });
    this.actions = h('div.hold__row.hold__actions', {}, this.rotateBtn, this.discardBtn);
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
        { ariaLabel: TEXTS.hold.title },
        // Стоимость улова и действия — в полосе над сеткой (в макете «Награда» она пустая), сетка остаётся на месте.
        h('div.hold__foot', {}, this.valueEl, this.actions),
        h('div.hold__board', {}, this.grid, this.itemsLayer),
      ),
      this.hand,
      close,
    );
    if (hasUiAsset('ui.hold.wood')) this.el.classList.add('has-wood');
    if (hasUiAsset('ui.hold.cell')) this.el.classList.add('has-cell');
    this.buildGrid();
    this.offs.push(
      model.hold.onChange(() => this.render()),
      model.events.on('hold:placed', (e) => {
        this.justPlaced = e.uid;
        this.selected = null;
        this.render();
      }),
      model.events.on('loot:taken', () => this.render()),
      model.events.on('loot:released', () => this.render()),
      model.events.on('fish:caught', () => this.setOpen(true)),
    );
    window.addEventListener('keydown', this.onKey);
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
      this.selected = null;
      this.confirmDiscard = false;
      this.cancelDrag();
    }
    this.render();
    this.onToggle(v);
  }

  toggle(): void {
    this.setOpen(!this._open);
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
    this.valueEl.textContent = hold.items.length ? TEXTS.hold.value(hold.totalValue) : '';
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
    const sel = this.selected !== null ? hold.get(this.selected) : undefined;
    if (!sel) this.selected = null;
    this.actions.classList.toggle('is-visible', !!sel);
    setButtonLabel(this.discardBtn, this.confirmDiscard ? TEXTS.hold.discardConfirm : TEXTS.hold.discard);
    this.discardBtn.classList.toggle('is-confirm', this.confirmDiscard);
    this.justPlaced = null;
    this.justRotated = null;
  }

  /** Фигура рыбы: рамка по клеткам + картинка, повёрнутая вместе с фигурой. */
  private pieceEl(fishId: string, rot: Rotation): HTMLElement {
    const cells = rotateCells(this.model.hold.shape(fishId), rot);
    const b = shapeBounds(cells);
    const el = h('div.hold__piece');
    el.style.setProperty('--w', String(b.width));
    el.style.setProperty('--h', String(b.height));
    for (const c of cells) {
      const cell = h('div.hold__piece-cell');
      cell.style.gridColumn = String(c.x + 1);
      cell.style.gridRow = String(c.y + 1);
      el.append(cell);
    }
    const fish = this.model.content.fish.find((f) => f.id === fishId);
    const url = fish ? assetUrl(fish.image) : undefined;
    const img = url ? h('img.hold__fish', { src: url, alt: fish?.name ?? '', draggable: false }) : h('div.hold__fish');
    // Картинка рыбы горизонтальна; фигура при rot 1/3 стоит вертикально — картинку поворачиваем.
    img.classList.add(`is-rot${rot}`);
    el.append(img);
    el.title = fish ? `${fish.name} — ${formatMoney(fish.stats?.price ?? 0)}` : fishId;
    return el;
  }

  private itemEl(it: HoldItem): HTMLElement {
    const el = this.pieceEl(it.fishId, it.rot);
    el.classList.add('hold__item');
    el.style.setProperty('--x', String(it.x));
    el.style.setProperty('--y', String(it.y));
    if (it.uid === this.selected) el.classList.add('is-selected');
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

  private startDrag(e: PointerEvent, uid: number | null, fishId: string, rot: Rotation, source: HTMLElement): void {
    if (this.drag || e.button !== 0) return;
    e.preventDefault();
    const r = source.getBoundingClientRect();
    const ghost = this.pieceEl(fishId, rot);
    ghost.classList.add('hold__ghost');
    ghost.style.width = `${r.width}px`;
    ghost.style.height = `${r.height}px`;
    document.body.append(ghost);
    this.drag = {
      pointerId: e.pointerId,
      uid,
      fishId,
      rot,
      ghost,
      grabX: e.clientX - r.left,
      grabY: e.clientY - r.top,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      target: null,
    };
    ghost.style.transform = `translate(${r.left}px, ${r.top}px)`;
    ghost.style.visibility = 'hidden';
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
  }

  private readonly onMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
    if (!d.moved) {
      d.moved = true;
      d.ghost.style.visibility = '';
      this.el.classList.add('is-dragging');
      if (d.uid !== null) this.itemsLayer.querySelector(`.is-selected`)?.classList.remove('is-selected');
    }
    this.moveGhost(e.clientX, e.clientY);
  };

  private moveGhost(px: number, py: number): void {
    const d = this.drag;
    if (!d) return;
    const left = px - d.grabX;
    const top = py - d.grabY;
    d.ghost.style.transform = `translate(${left}px, ${top}px)`;
    const { cell, gap, rect } = this.step();
    const stepPx = cell + gap;
    const x = Math.round((left - rect.left) / stepPx);
    const y = Math.round((top - rect.top) / stepPx);
    d.target = { x, y, rot: d.rot };
    const ok = this.model.hold.canPlace(d.fishId, d.target, d.uid ?? undefined);
    this.highlight(this.model.hold.cellsAt(d.fishId, d.target), ok);
  }

  private highlight(cells: Cell[] | null, ok: boolean): void {
    for (const c of this.cellEls) c?.classList.remove('is-ok', 'is-bad');
    if (!cells) return;
    const hold = this.model.hold;
    for (const c of cells) {
      if (c.x < 0 || c.y < 0 || c.x >= hold.cols || c.y >= hold.rows) continue;
      this.cellEls[c.y * hold.cols + c.x]?.classList.add(ok ? 'is-ok' : 'is-bad');
    }
  }

  private readonly onUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved) {
      // Клик — выбрать рыбу (повернуть / выбросить).
      this.cancelDrag();
      if (d.uid !== null) {
        this.selected = this.selected === d.uid ? null : d.uid;
        this.confirmDiscard = false;
        this.render();
      }
      return;
    }
    const t = d.target;
    let done = false;
    if (t) {
      if (d.uid === null) done = this.model.sea.placeHand(t);
      else done = this.model.moveFish(d.uid, t);
    }
    if (done && d.uid !== null) this.selected = d.uid;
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
    d.ghost.remove();
    this.drag = null;
    this.el.classList.remove('is-dragging');
    this.highlight(null, false);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
  }

  /** R: повернуть рыбу в руке/при перетаскивании или выбранную. */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this._open || e.code !== 'KeyR' || e.repeat) return;
    const d = this.drag;
    if (d?.moved) {
      d.rot = ((d.rot + 1) % 4) as Rotation;
      const fresh = this.pieceEl(d.fishId, d.rot);
      fresh.classList.add('hold__ghost');
      const r = d.ghost.getBoundingClientRect();
      const px = r.left + d.grabX;
      const py = r.top + d.grabY;
      // Поворот по часовой: точка захвата (x, y) в рамке W×H переходит в (H − y, x) в рамке H×W.
      fresh.style.width = `${r.height}px`;
      fresh.style.height = `${r.width}px`;
      const gx = d.grabX;
      d.grabX = r.height - d.grabY;
      d.grabY = gx;
      d.ghost.replaceWith(fresh);
      d.ghost = fresh;
      this.moveGhost(px, py);
      return;
    }
    this.rotateSelected();
  };

  private rotateSelected(): void {
    if (this.selected === null) return;
    if (this.model.rotateFish(this.selected)) this.justRotated = this.selected;
    this.render();
  }

  private discardSelected(): void {
    if (this.selected === null) return;
    if (!this.confirmDiscard) {
      this.confirmDiscard = true;
      this.render();
      return;
    }
    const uid = this.selected;
    const el = [...this.itemsLayer.children].find((c) => c.classList.contains('is-selected'));
    this.selected = null;
    this.confirmDiscard = false;
    if (el) {
      el.classList.add('is-gone');
      setTimeout(() => this.model.discardFish(uid), TOKENS.motion.slow);
    } else this.model.discardFish(uid);
  }

  destroy(): void {
    this.cancelDrag();
    for (const off of this.offs) off();
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
