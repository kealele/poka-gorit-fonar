import type { KeyValueStorage } from '../deps';
import type { Point, Rect } from '../gesture/types';
import type { StrokeGrade } from './scoring';

/**
 * Лог попыток рисования — сырьё для калибровки фигур по живым игрокам (как в magic-fishing, docs/cast.md).
 * Пишется вываживанием (п. 3); в отладочной панели — скачать JSON / очистить.
 */
export interface AttemptRecord {
  ts: number;
  figureId: string;
  /** Где был контур (координаты экрана рисования). */
  target: Rect;
  accuracy: number;
  deviation: number;
  elapsedMs: number;
  grade: StrokeGrade;
  result: number;
  /** [x, y, t] — точки штриха. */
  points: Array<[number, number, number]>;
}

export const ATTEMPT_LOG_KEY = 'poka-gorit-fonar.attempts';

export class AttemptLog {
  private records: AttemptRecord[];

  constructor(
    private readonly storage: KeyValueStorage,
    private readonly limit = 1000,
  ) {
    try {
      this.records = JSON.parse(storage.getItem(ATTEMPT_LOG_KEY) ?? '[]') as AttemptRecord[];
      if (!Array.isArray(this.records)) this.records = [];
    } catch {
      this.records = [];
    }
  }

  get all(): readonly AttemptRecord[] {
    return this.records;
  }

  add(rec: Omit<AttemptRecord, 'points'> & { points: readonly Point[] }): void {
    const t0 = rec.points[0]?.t ?? 0;
    this.records.push({
      ...rec,
      points: rec.points.map((p) => [Math.round(p.x), Math.round(p.y), Math.round((p.t ?? t0) - t0)]),
    });
    if (this.records.length > this.limit) this.records.splice(0, this.records.length - this.limit);
    this.save();
  }

  clear(): void {
    this.records = [];
    this.save();
  }

  private save(): void {
    try {
      this.storage.setItem(ATTEMPT_LOG_KEY, JSON.stringify(this.records));
    } catch {
      /* переполнение — не критично */
    }
  }
}
