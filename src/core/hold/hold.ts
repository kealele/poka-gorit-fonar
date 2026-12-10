import type { CellShape } from '../content/types';

/**
 * Трюм — сетка в форме лодки в духе DREDGE (game-concept.md, раздел 8). Перенесено из magic-fishing
 * (`src/core/inventory/inventory.ts`) и дополнено маской: сетка непрямоугольная, клетки вне маски недоступны.
 * У каждой рыбы своя фигура из клеток, её можно поворачивать на 90°; рыбы не пересекаются и не выходят за маску.
 * Чистая логика, без Phaser/DOM.
 */

export interface Cell {
  x: number;
  y: number;
}

/** Поворот по часовой стрелке: 0, 90, 180, 270°. */
export type Rotation = 0 | 1 | 2 | 3;

/** Пойманная рыба: всё, что нужно трюму и продаже. Цена фиксируется в момент улова. */
export interface CaughtFish {
  fishId: string;
  price: number;
}

export interface Placement {
  x: number;
  y: number;
  rot: Rotation;
}

export interface HoldItem extends CaughtFish, Placement {
  /** Уникальный номер в этом трюме. */
  uid: number;
}

export interface HoldState {
  items: HoldItem[];
}

/** Строки вида '##.' → клетки фигуры ('#' — занято). */
export function parseShape(rows: CellShape): Cell[] {
  const cells: Cell[] = [];
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '#') cells.push({ x, y });
    });
  });
  if (cells.length === 0) throw new Error('Пустая фигура');
  return cells;
}

/** Поворот фигуры на rot × 90° по часовой, затем сдвиг к (0,0). */
export function rotateCells(cells: readonly Cell[], rot: Rotation): Cell[] {
  let out = cells.map((c) => ({ ...c }));
  for (let i = 0; i < rot; i++) {
    const h = Math.max(...out.map((c) => c.y)) + 1;
    out = out.map((c) => ({ x: h - 1 - c.y, y: c.x }));
  }
  const mx = Math.min(...out.map((c) => c.x));
  const my = Math.min(...out.map((c) => c.y));
  return out.map((c) => ({ x: c.x - mx, y: c.y - my }));
}

export function shapeBounds(cells: readonly Cell[]): { width: number; height: number } {
  return { width: Math.max(...cells.map((c) => c.x)) + 1, height: Math.max(...cells.map((c) => c.y)) + 1 };
}

/** Повороты, дающие разные фигуры (у прямоугольника 180° = 0°). */
export function distinctRotations(cells: readonly Cell[]): Rotation[] {
  const seen = new Set<string>();
  const out: Rotation[] = [];
  for (const r of [0, 1, 2, 3] as Rotation[]) {
    const k = rotateCells(cells, r)
      .map((c) => `${c.x},${c.y}`)
      .sort()
      .join(';');
    if (!seen.has(k)) {
      seen.add(k);
      out.push(r);
    }
  }
  return out;
}

/** Где взять фигуру рыбы (нет — undefined: такую рыбу в трюм не положить). */
export type ShapeLookup = (fishId: string) => CellShape | undefined;

export class Hold {
  private list: HoldItem[] = [];
  private nextUid = 1;
  private readonly listeners = new Set<() => void>();
  private readonly shapeCache = new Map<string, Cell[]>();
  private mask!: Set<string>;
  private _cols = 0;
  private _rows = 0;

  /** layout — форма трюма ('#' — клетка есть). */
  constructor(
    layout: CellShape,
    private readonly shapes: ShapeLookup,
  ) {
    this.setLayout(layout);
  }

  get cols(): number {
    return this._cols;
  }
  get rows(): number {
    return this._rows;
  }
  get items(): readonly HoldItem[] {
    return this.list;
  }
  get totalCells(): number {
    return this.mask.size;
  }
  get usedCells(): number {
    return this.list.reduce((s, it) => s + this.shape(it.fishId).length, 0);
  }
  /** Сколько стоит весь улов в трюме. */
  get totalValue(): number {
    return this.list.reduce((s, it) => s + it.price, 0);
  }

  /** Есть ли такая клетка в форме трюма. */
  isCell(x: number, y: number): boolean {
    return this.mask.has(key({ x, y }));
  }

  /**
   * Сменить форму трюма (улучшение лодки). Рыбы остаются на местах, если там есть клетки,
   * иначе перекладываются в свободное место. Возвращает рыб, которые не поместились.
   */
  setLayout(layout: CellShape): CaughtFish[] {
    const cells = parseShape(layout);
    this.mask = new Set(cells.map(key));
    const b = shapeBounds(cells);
    this._cols = b.width;
    this._rows = b.height;
    if (this.list.length === 0) return [];
    return this.load({ items: this.list });
  }

  /** Подписка на любое изменение (для сохранения и перерисовки). */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Клетки фигуры рыбы без поворота. */
  shape(fishId: string): Cell[] {
    let c = this.shapeCache.get(fishId);
    if (!c) {
      const rows = this.shapes(fishId);
      if (!rows) throw new Error(`Нет фигуры для рыбы ${fishId}`);
      c = parseShape(rows);
      this.shapeCache.set(fishId, c);
    }
    return c;
  }

  /** Клетки трюма, которые займёт рыба при таком размещении. */
  cellsAt(fishId: string, p: Placement): Cell[] {
    return rotateCells(this.shape(fishId), p.rot).map((c) => ({ x: c.x + p.x, y: c.y + p.y }));
  }

  get(uid: number): HoldItem | undefined {
    return this.list.find((it) => it.uid === uid);
  }

  itemAt(x: number, y: number): HoldItem | undefined {
    return this.list.find((it) => this.cellsAt(it.fishId, it).some((c) => c.x === x && c.y === y));
  }

  /** Можно ли положить рыбу сюда; ignoreUid — рыба, которую сейчас перекладывают (её клетки считаются свободными). */
  canPlace(fishId: string, p: Placement, ignoreUid?: number): boolean {
    const occupied = this.occupancy(ignoreUid);
    return this.cellsAt(fishId, p).every((c) => this.mask.has(key(c)) && !occupied.has(key(c)));
  }

  /** Первое свободное место: сначала без поворота (сверху вниз, слева направо), потом с поворотом. null — места нет. */
  findSpot(fishId: string, ignoreUid?: number): Placement | null {
    for (const rot of distinctRotations(this.shape(fishId))) {
      for (let y = 0; y < this._rows; y++) {
        for (let x = 0; x < this._cols; x++) {
          const p = { x, y, rot };
          if (this.canPlace(fishId, p, ignoreUid)) return p;
        }
      }
    }
    return null;
  }

  /** Положить рыбу: в указанное место или в первое свободное. null — не помещается. */
  add(fish: CaughtFish, at?: Placement): HoldItem | null {
    const p = at ?? this.findSpot(fish.fishId);
    if (!p || !this.canPlace(fish.fishId, p)) return null;
    const item: HoldItem = { fishId: fish.fishId, price: fish.price, x: p.x, y: p.y, rot: p.rot, uid: this.nextUid++ };
    this.list.push(item);
    this.emit();
    return item;
  }

  /** Переложить рыбу (в т. ч. с поворотом). false — туда нельзя, рыба осталась на месте. */
  move(uid: number, p: Placement): boolean {
    const it = this.get(uid);
    if (!it || !this.canPlace(it.fishId, p, uid)) return false;
    it.x = p.x;
    it.y = p.y;
    it.rot = p.rot;
    this.emit();
    return true;
  }

  /** Повернуть на 90° по часовой на месте; не влезает — в ближайшее место с новым поворотом. false — нигде не влезает. */
  rotate(uid: number): boolean {
    const it = this.get(uid);
    if (!it) return false;
    const rot = ((it.rot + 1) % 4) as Rotation;
    let best: Placement | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (let y = 0; y < this._rows; y++) {
      for (let x = 0; x < this._cols; x++) {
        const p = { x, y, rot };
        const d = Math.abs(x - it.x) + Math.abs(y - it.y);
        if (d < bestD && this.canPlace(it.fishId, p, uid)) {
          best = p;
          bestD = d;
        }
      }
    }
    return best ? this.move(uid, best) : false;
  }

  remove(uid: number): HoldItem | null {
    const i = this.list.findIndex((it) => it.uid === uid);
    if (i < 0) return null;
    const [it] = this.list.splice(i, 1);
    this.emit();
    return it ?? null;
  }

  /** Убрать всё (продажа улова, потеря улова ночи). Возвращает убранное. */
  clear(): HoldItem[] {
    const all = this.list;
    this.list = [];
    if (all.length) this.emit();
    return all;
  }

  toJSON(): HoldState {
    return { items: this.list.map((it) => ({ ...it })) };
  }

  /**
   * Восстановить из сохранения. Рыбы неизвестных видов пропускаются; не встающие на своё место —
   * кладутся в свободное. Возвращает рыб, которые не поместились совсем.
   */
  load(state: { items?: readonly (CaughtFish & Partial<Placement>)[] } | null | undefined): CaughtFish[] {
    const src = state?.items ?? [];
    this.list = [];
    const lost: CaughtFish[] = [];
    for (const raw of src) {
      if (!raw || typeof raw.fishId !== 'string' || !this.shapes(raw.fishId)) continue;
      const fish: CaughtFish = { fishId: raw.fishId, price: Number(raw.price) || 0 };
      const rot: Rotation = raw.rot !== undefined && ([0, 1, 2, 3] as const).includes(raw.rot) ? raw.rot : 0;
      const at = { x: Math.trunc(Number(raw.x)), y: Math.trunc(Number(raw.y)), rot };
      const placed =
        (Number.isFinite(at.x) && Number.isFinite(at.y) && this.canPlace(fish.fishId, at) && this.addSilent(fish, at)) ||
        this.addSilent(fish);
      if (!placed) lost.push(fish);
    }
    this.emit();
    return lost;
  }

  private addSilent(fish: CaughtFish, at?: Placement): boolean {
    const p = at ?? this.findSpot(fish.fishId);
    if (!p) return false;
    this.list.push({ ...fish, ...p, uid: this.nextUid++ });
    return true;
  }

  private occupancy(ignoreUid?: number): Set<string> {
    const s = new Set<string>();
    for (const it of this.list) if (it.uid !== ignoreUid) for (const c of this.cellsAt(it.fishId, it)) s.add(key(c));
    return s;
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}

const key = (c: Cell): string => `${c.x},${c.y}`;
