import type { Point, Rect } from '@core/gesture/types';

// Перенесено из magic-fishing (src/game/input/StrokeCapture.ts). Используется вываживанием в п. 3.

export interface StrokeCaptureHandlers {
  onStart?(p: Point): void;
  onMove?(points: readonly Point[]): void;
  onEnd(points: Point[]): void;
  onCancel?(): void;
  /** Точка занята интерфейсом (кнопка поверх зоны) — штрих отсюда не начинается. */
  isBlocked?(x: number, y: number): boolean;
}

/**
 * Захват штриха напрямую из DOM pointer-событий (мышь, перо, тач — одним API).
 *  - getCoalescedEvents(): все промежуточные точки, а не одна за кадр → штрих не «рвётся» при просадках FPS;
 *  - setPointerCapture(): штрих не обрывается, если курсор вышел за зону или окно;
 *  - начать штрих можно только внутри зоны рисования (поверх интерфейса не рисуют).
 * Не зависит от Phaser — переносится в любой движок/рендер.
 */
export class StrokeCapture {
  private points: Point[] = [];
  private pointerId: number | null = null;
  private enabled = true;

  constructor(
    private readonly el: HTMLElement,
    private zone: () => Rect,
    /** Перевод из CSS-пикселей элемента в игровые координаты. */
    private readonly toGame: (clientX: number, clientY: number) => { x: number; y: number },
    private readonly handlers: StrokeCaptureHandlers,
  ) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('lostpointercapture', this.lost);
  }

  get isDrawing(): boolean {
    return this.pointerId !== null;
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (!v && this.pointerId !== null) this.abort();
  }

  destroy(): void {
    this.el.removeEventListener('pointerdown', this.down);
    this.el.removeEventListener('pointermove', this.move);
    this.el.removeEventListener('pointerup', this.up);
    this.el.removeEventListener('pointercancel', this.cancel);
    this.el.removeEventListener('lostpointercapture', this.lost);
  }

  private point(e: PointerEvent): Point {
    const { x, y } = this.toGame(e.clientX, e.clientY);
    return { x, y, t: e.timeStamp };
  }

  private readonly down = (e: PointerEvent): void => {
    if (!this.enabled || this.pointerId !== null || !e.isPrimary || e.button !== 0) return;
    const p = this.point(e);
    const z = this.zone();
    if (p.x < z.x || p.y < z.y || p.x > z.x + z.width || p.y > z.y + z.height) return;
    if (this.handlers.isBlocked?.(p.x, p.y)) return;
    this.pointerId = e.pointerId;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* не критично */
    }
    this.points = [p];
    this.handlers.onStart?.(p);
  };

  private readonly move = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ce of events.length > 0 ? events : [e]) this.push(this.point(ce));
    this.handlers.onMove?.(this.points);
  };

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.push(this.point(e));
    this.release();
    const pts = this.points;
    this.points = [];
    this.handlers.onEnd(pts);
  };

  private readonly cancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.abort();
  };

  /** Если захват потерян без pointerup (alt-tab, системный жест) — завершаем штрих как есть. */
  private readonly lost = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    const pts = this.points;
    this.points = [];
    if (pts.length > 1) this.handlers.onEnd(pts);
    else this.handlers.onCancel?.();
  };

  private abort(): void {
    this.release();
    this.points = [];
    this.handlers.onCancel?.();
  }

  private release(): void {
    const id = this.pointerId;
    this.pointerId = null;
    if (id !== null) {
      try {
        this.el.releasePointerCapture(id);
      } catch {
        /* уже отпущен */
      }
    }
  }

  private push(p: Point): void {
    const last = this.points[this.points.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) return;
    this.points.push(p);
  }
}
