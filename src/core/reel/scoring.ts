import { clamp } from '../util/rng';

/**
 * Оценка одного штриха вываживания (game-concept.md, раздел 7). Перенесено из magic-fishing
 * (`src/core/fishing/cast.ts`, там механика называлась «заброс», откалибрована по живым логам).
 *
 *  - точность — обводка показанного контура (`contourAccuracy`): положение и размер важны, направление и старт — нет;
 *  - скорость — время от первого касания до отпускания, по шкале самой фигуры; только снижает результат;
 *  - результат = точность × (1 − speedMaxPenalty × (1 − скорость));
 *  - точность ниже порога — фигура не засчитана, урона нет (сразу новая фигура).
 *
 * Пороги цветов (зелёный/жёлтый/красный) и формула урона — решаются с автором в п. 3 (game-concept 15.6).
 */

/** Шкала скорости фигуры: быстрее fastMs — максимум, медленнее slowMs — 0. */
export interface SpeedScale {
  fastMs: number;
  slowMs: number;
}

export interface StrokeScoringConfig {
  /** Порог засчитывания по точности, 0..1. */
  minAccuracy: number;
  /** Отклонение (доля размера фигуры), при котором точность = 0. */
  contourZeroDeviation: number;
  /** Максимальный штраф за медлительность (0.3 → результат не ниже 70% точности). */
  speedMaxPenalty: number;
  /** Форма штрафа: скорость = 1 − t^power, t — опоздание 0..1 по шкале фигуры. */
  speedCurvePower: number;
}

/** Цвет штриха по результату (Figma) или промах ниже порога. */
export type StrokeGrade = 'green' | 'yellow' | 'red' | 'miss';

/** Скорость 0..1: ≤ fastMs — 1, ≥ slowMs — 0, между — 1 − t^power. */
export function speedFactor(elapsedMs: number, scale: SpeedScale, cfg: StrokeScoringConfig): number {
  const t = clamp((elapsedMs - scale.fastMs) / (scale.slowMs - scale.fastMs), 0, 1);
  return 1 - t ** cfg.speedCurvePower;
}

/** Множитель результата от скорости: 1 при максимальной скорости, 1 − speedMaxPenalty при нулевой. */
export function speedMultiplier(factor: number, cfg: StrokeScoringConfig): number {
  return 1 - cfg.speedMaxPenalty * (1 - clamp(factor, 0, 1));
}

export type StrokeScore =
  | { counted: false; accuracy: number; elapsedMs: number }
  | { counted: true; accuracy: number; elapsedMs: number; speed: number; multiplier: number; result: number };

/** Пороги цвета штриха по результату (решение автора 2026-12-09: зелёный ≥ 85%, жёлтый 65–85%, красный ниже). */
export interface GradeThresholds {
  green: number;
  yellow: number;
}

/** Цвет штриха: промах ниже порога точности, иначе по результату. */
export function gradeOf(score: StrokeScore, t: GradeThresholds): StrokeGrade {
  if (!score.counted) return 'miss';
  if (score.result >= t.green) return 'green';
  if (score.result >= t.yellow) return 'yellow';
  return 'red';
}

/** Итог штриха: не засчитан (ниже порога) или результат 0..1 (не выше точности). */
export function scoreStroke(accuracy: number, elapsedMs: number, scale: SpeedScale, cfg: StrokeScoringConfig): StrokeScore {
  const acc = clamp(accuracy, 0, 1);
  if (acc < cfg.minAccuracy) return { counted: false, accuracy: acc, elapsedMs };
  const speed = speedFactor(elapsedMs, scale, cfg);
  const multiplier = speedMultiplier(speed, cfg);
  return { counted: true, accuracy: acc, elapsedMs, speed, multiplier, result: acc * multiplier };
}
