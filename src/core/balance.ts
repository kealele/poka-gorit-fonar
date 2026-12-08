import type { StrokeScoringConfig } from './reel/scoring';

/**
 * ВСЕ числа баланса — только здесь и в данных контента (src/content). В сценах и UI чисел баланса нет.
 * У каждого числа — откуда оно: решение автора (дата) или стартовое значение из прототипа (подбирается на плейтесте).
 * Меняешь число — обнови game-concept.md («История решений»).
 */
export const BALANCE = {
  lantern: {
    /** Сколько горит фонарь с выхода в море, с. Решение автора 2026-12-08: 4 мин (подбор на плейтесте). */
    durationSec: 240,
  },
  reel: {
    /**
     * Оценка штриха вываживания. Стартовые значения из magic-fishing (откалиброваны по логам автора 2026-12-02):
     * порог 50%; 70% точности ≈ отклонение 8% размера фигуры; скорость снижает результат максимум на 30%, кривая t².
     */
    scoring: {
      minAccuracy: 0.5,
      contourZeroDeviation: 0.08 / 0.3,
      speedMaxPenalty: 0.3,
      speedCurvePower: 2,
    } satisfies StrokeScoringConfig,
  },
} as const;

export type Balance = typeof BALANCE;
