import type { Balance } from '../balance';
import type { FigureDef } from '../content/types';
import type { CatchableFish } from '../fishing/catch';
import { contourAccuracy } from '../gesture/contour';
import type { Point } from '../gesture/types';
import type { Rng } from '../util/rng';
import { gradeOf, type StrokeGrade, type StrokeScore, scoreStroke } from './scoring';

export interface StrikeResult {
  figureId: string;
  score: StrokeScore;
  grade: StrokeGrade;
  /** Снятые HP (0 — промах). */
  damage: number;
  /** Сколько HP осталось, 0..1. */
  hpFraction: number;
  /** Рыба поймана этим ударом. */
  caught: boolean;
  /** Промах: сколько HP рыба восстановила (0 — не промах или уже полная). */
  healed: number;
}

/**
 * Вываживание одной рыбы (game-concept.md, раздел 7): фигуры из пула рыбы, удар по HP за каждую обведённую фигуру,
 * таймер — не снял HP вовремя, рыба срывается. Таймер стартует сразу с началом боя (решение автора 2026-12-09).
 */
export class Fight {
  readonly fishId: string;
  readonly hpMax: number;
  readonly totalMs: number;
  hp: number;
  elapsedMs = 0;
  figureId: string;
  strokes = 0;
  private readonly pool: readonly FigureDef[];

  constructor(
    readonly fish: CatchableFish,
    figures: ReadonlyMap<string, FigureDef>,
    private readonly rng: Rng,
    private readonly b: Balance,
    /** Откуда клюнула: всплеск (его убирают после улова). */
    readonly splashId: number | null,
  ) {
    this.fishId = fish.id;
    this.hpMax = fish.stats.hp;
    this.hp = this.hpMax;
    this.totalMs = fish.stats.reelTimeSec * 1000;
    this.pool = fish.stats.figures.map((id) => figures.get(id)).filter((f): f is FigureDef => !!f);
    if (this.pool.length === 0) throw new Error(`У рыбы ${fish.id} нет фигур`);
    this.figureId = this.pick();
  }

  get figure(): FigureDef {
    return this.pool.find((f) => f.id === this.figureId) as FigureDef;
  }
  get leftMs(): number {
    return Math.max(0, this.totalMs - this.elapsedMs);
  }
  /** Доля оставшегося времени 1 → 0. */
  get timeFraction(): number {
    return this.totalMs > 0 ? this.leftMs / this.totalMs : 0;
  }
  get hpFraction(): number {
    return this.hpMax > 0 ? Math.max(0, this.hp) / this.hpMax : 0;
  }

  /** Время идёт. true — время вышло (рыба срывается). */
  update(dtMs: number): boolean {
    if (this.hp <= 0) return false;
    this.elapsedMs += dtMs;
    return this.elapsedMs >= this.totalMs;
  }

  /**
   * Штрих по текущей фигуре. stroke и contour — в одних координатах (контур уже вписан на экране).
   * Ниже порога точности — промах: урона нет, новая фигура, а рыба восстанавливает HP на одну фигуру
   * (решение автора 2026-12-11 — против перебора фигур).
   */
  strike(stroke: readonly Point[], contour: readonly Point[], rodDamage: number): StrikeResult {
    const cfg = this.b.reel.scoring;
    const first = stroke[0]?.t ?? 0;
    const last = stroke[stroke.length - 1]?.t ?? first;
    const match = contourAccuracy(stroke, contour, cfg.contourZeroDeviation);
    const score = scoreStroke(match.accuracy, Math.max(0, last - first), this.figure.speed, cfg);
    const grade = gradeOf(score, this.b.reel.grades);
    const damage = score.counted ? rodDamage * score.result : 0;
    const figureId = this.figureId;
    const before = this.hp;
    this.hp = Math.max(0, this.hp - damage);
    if (!score.counted) {
      const heal = rodDamage * this.b.reel.referenceResult * this.b.reel.missHealFigures;
      this.hp = Math.min(this.hpMax, this.hp + heal);
    }
    const healed = Math.max(0, this.hp - before);
    this.strokes++;
    const caught = this.hp <= 0;
    if (!caught) this.figureId = this.pick(figureId);
    return { figureId, score, grade, damage, hpFraction: this.hpFraction, caught, healed };
  }

  /** Следующая фигура — случайная из пула, не та же, что только что (если в пуле больше одной). */
  private pick(avoid?: string): string {
    const options = this.pool.length > 1 ? this.pool.filter((f) => f.id !== avoid) : this.pool;
    return (options[Math.floor(this.rng() * options.length)] ?? options[0])?.id as string;
  }
}
