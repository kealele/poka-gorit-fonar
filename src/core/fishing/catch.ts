import type { Balance } from '../balance';
import type { FishDef, FishStats } from '../content/types';
import type { Rng } from '../util/rng';

/** Рыба с числами (без чисел рыбу поймать нельзя — её нет в пуле зоны). */
export type CatchableFish = FishDef & { stats: FishStats };

export const catchable = (f: FishDef): f is CatchableFish => !!f.stats;

/**
 * Какая рыба клюнула (game-concept 5.7): рыбы зоны по весам редкости; всплеск повышает шанс редкой.
 * null — в зоне нет рыб с числами.
 */
export function rollFish(fish: readonly FishDef[], zoneId: string, inSplash: boolean, rng: Rng, b: Balance): CatchableFish | null {
  const pool = fish.filter(catchable).filter((f) => f.stats.zone === zoneId);
  if (pool.length === 0) return null;
  const weights = pool.map((f) => {
    const r = f.stats.rarity;
    return b.fishing.rarityWeights[r] * (inSplash ? b.fishing.splashRarityBoost[r] : 1);
  });
  const total = weights.reduce((s, w) => s + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i] ?? 0;
    if (roll < 0) return pool[i] ?? null;
  }
  return pool[pool.length - 1] ?? null;
}

export interface BitePlan {
  /** Через сколько мс после приводнения клюнет (или станет ясно, что не клюнет). */
  delayMs: number;
  bites: boolean;
}

/** Ожидание поклёвки (решение автора 2026-12-09): во всплеске — всегда и быстро; в открытой воде — дольше и с шансом. */
export function planBite(inSplash: boolean, rng: Rng, b: Balance): BitePlan {
  const cfg = inSplash ? b.bite.splash : b.bite.open;
  const [lo, hi] = cfg.delaySec;
  return { delayMs: (lo + (hi - lo) * rng()) * 1000, bites: rng() < cfg.chance };
}
