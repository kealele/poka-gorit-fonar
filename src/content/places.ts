import type { PlaceDef } from '@core/content/types';

/**
 * Именованные места в море — вторая строка плашки зоны слева вверху (решение автора 2026-12-09).
 * НАЗВАНИЯ ПИШЕТ АВТОР (game-concept 15.16): пока заглушки «Название места N».
 * Положение: angleDeg — угол от острова (0° — восток, 90° — юг, 180° — запад, 270° — север),
 * radiusSec — удалённость в секундах хода лодки от причала (границы зон — BALANCE.world.zoneSeconds).
 * ID не менять (могут попасть в сохранения и поручения).
 */
const place = (id: string, n: number, angleDeg: number, radiusSec: number): PlaceDef => ({
  id,
  name: `Название места ${n}`,
  angleDeg,
  radiusSec,
});

export const PLACES: readonly PlaceDef[] = [
  place('dock-waters', 1, 90, 0),
  place('shallows-east', 2, 20, 25),
  place('shallows-west', 3, 160, 25),
  place('shallows-north', 4, 270, 28),
  place('big-water-south', 5, 100, 65),
  place('big-water-north', 6, 290, 65),
  place('fog-east', 7, 0, 115),
  place('fog-west', 8, 200, 115),
];
