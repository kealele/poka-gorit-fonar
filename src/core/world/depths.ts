import type { DepthArt, DepthScatterDef, DepthsDef } from '../content/types';
import { dist, hash01, type Vec } from './geometry';
import type { World } from './world';

/** Подводная сцена или мелочь на своём месте в море. Это только вид: лодке не мешает, на правила не влияет. */
export interface DepthSight extends Vec {
  id: string;
  art: DepthArt;
  /** Половина ширины и высоты в мире, px. */
  hw: number;
  hh: number;
  /** Отражена слева направо (мелочь — чтобы повторы не выглядели копиями). */
  flip: boolean;
  /** Яркость относительно остальных. */
  power: number;
  swim?: DepthScatterDef['swim'];
  /** Сдвиг фазы плавания 0..1 (косяки плывут вразнобой). */
  phase: number;
}

export interface DepthView {
  /** Центр камеры и половина видимой области, px мира. */
  x: number;
  y: number;
  hw: number;
  hh: number;
}

/**
 * Что и где лежит под водой (game-concept 5.1, решения автора 2026-12-12): крупные сцены — по одной на своих местах,
 * мелочь — по сетке, всегда одинаково. Рисует шейдер воды; здесь только расстановка.
 */
export class DepthMap {
  readonly scenes: readonly DepthSight[];
  readonly scatter: readonly DepthSight[];

  constructor(
    world: World,
    readonly def: DepthsDef,
  ) {
    this.scenes = def.scenes.map((s) => ({
      id: s.id,
      art: s.art,
      ...world.polar(s.angleDeg, s.radiusSec),
      ...this.half(s.art),
      flip: false,
      power: s.power ?? 1,
      phase: 0,
    }));
    this.scatter = this.generate(world);
  }

  /**
   * Что видно в кадре — ближайшие к его краю отбрасываются первыми (в шейдере не больше max мест).
   * Дно глубоко и отстаёт от поверхности: parallax 0 — движется с водой, 1 — стоит вместе с камерой.
   */
  visible(view: DepthView, parallax: number, max: number): (DepthSight & { screen: Vec })[] {
    const out: { s: DepthSight; screen: Vec; far: number }[] = [];
    const k = 1 - parallax;
    for (const list of [this.scenes, this.scatter]) {
      for (const s of list) {
        const dx = (s.x - view.x) * k;
        const dy = (s.y - view.y) * k;
        const room = s.swim ? s.swim.distance / 2 : 0;
        const far = Math.max((Math.abs(dx) - room - s.hw) / view.hw, (Math.abs(dy) - room - s.hh) / view.hh);
        if (far < 1) out.push({ s, screen: { x: view.x + dx, y: view.y + dy }, far });
      }
    }
    out.sort((a, b) => a.far - b.far);
    return out.slice(0, max).map(({ s, screen }) => ({ ...s, screen }));
  }

  private half(art: DepthArt): { hw: number; hh: number } {
    return { hw: ((art[2] - art[0]) * this.def.scale) / 2, hh: ((art[3] - art[1]) * this.def.scale) / 2 };
  }

  private generate(world: World): DepthSight[] {
    const { cell, chance, seed, gap, items } = this.def.scatter;
    const out: DepthSight[] = [];
    if (!items.length) return out;
    const n = Math.ceil(world.edgeRadius / cell);
    for (let gy = -n; gy <= n; gy++) {
      for (let gx = -n; gx <= n; gx++) {
        if (hash01(gx, gy, seed) >= chance) continue;
        const item = items[Math.floor(hash01(gx, gy, seed + 1) * items.length)] as DepthScatterDef;
        const half = this.half(item.art);
        const x = (gx + 0.2 + hash01(gx, gy, seed + 2) * 0.6) * cell;
        const y = (gy + 0.2 + hash01(gx, gy, seed + 3) * 0.6) * cell;
        const r = Math.hypot(half.hw, half.hh);
        const p = { x, y };
        if (world.radiusOf(p) > world.edgeRadius - r) continue;
        if (dist(p, world.island) < world.island.r + r + gap || dist(p, world.dock) < r + gap) continue;
        const near = (s: DepthSight) => Math.abs(s.x - x) < s.hw + half.hw + gap && Math.abs(s.y - y) < s.hh + half.hh + gap;
        if (this.scenes.some(near) || out.some(near)) continue;
        out.push({
          id: item.id,
          art: item.art,
          x,
          y,
          ...half,
          // Плывущее не отражаем: направление задано рисунком.
          flip: !item.swim && hash01(gx, gy, seed + 4) < 0.5,
          power: 1,
          ...(item.swim ? { swim: item.swim } : {}),
          phase: hash01(gx, gy, seed + 5),
        });
      }
    }
    return out;
  }
}

/** Где сейчас плывущий косяк относительно своего места и насколько он виден (в начале и в конце пути тает). */
export function swimAt(s: Pick<DepthSight, 'swim' | 'phase'>, t: number): { dx: number; dy: number; alpha: number } {
  if (!s.swim) return { dx: 0, dy: 0, alpha: 1 };
  const u = (((t / s.swim.seconds + s.phase) % 1) + 1) % 1;
  const a = (s.swim.dirDeg * Math.PI) / 180;
  const d = (u - 0.5) * s.swim.distance;
  const fade = Math.min(1, Math.min(u, 1 - u) / 0.2);
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, alpha: fade * fade * (3 - 2 * fade) };
}
