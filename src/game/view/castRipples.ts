import { hex, TOKENS } from '@ui/tokens';
import type * as Phaser from 'phaser';
import type { AnimConfig } from '../anim/config';
import { DEPTH } from './boatView';
import { drawRoughBand } from './waterRim';

const ARC_POINTS = 22;

interface Ripple {
  x: number;
  y: number;
  t: number;
  life: number;
  from: number;
  to: number;
  alpha: number;
  /** Дуги кольца: середина и полуразмах, рад. */
  arcs: { mid: number; half: number; width: number }[];
  seed: number;
}

/**
 * Лёгкие волны там, где леска уходит в воду (решение автора 2026-12-12, реф. Don't Starve): вместо поплавка —
 * приплюснутые РАЗОРВАННЫЕ кольца из тонких светлых мазков, которые расходятся, распадаются и тают.
 * Числа — anim/config.ts → cast.ripple; рваный край и мягкость — общие со следом лодки (wake).
 */
export class CastRipples {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly blur: Phaser.Filters.Blur | null;
  private list: Ripple[] = [];
  private t = 0;
  private readonly px = new Float32Array(ARC_POINTS);
  private readonly py = new Float32Array(ARC_POINTS);
  private readonly pw = new Float32Array(ARC_POINTS);

  constructor(
    scene: Phaser.Scene,
    private readonly cfg: () => AnimConfig,
  ) {
    this.g = scene.add
      .graphics()
      .setDepth(DEPTH.line - 0.2)
      .setVisible(false);
    this.blur = this.g.enableFilters().filters?.internal.addBlur(0, 1, 1, 1) ?? null;
  }

  /** Пустить волну; strength 0..1 — размер и яркость, delay — задержка, мс. */
  add(x: number, y: number, strength: number, delay = 0): void {
    const c = this.cfg().cast.ripple;
    const n = 3;
    const turn = Math.random() * Math.PI * 2;
    this.list.push({
      x,
      y,
      t: -delay,
      life: c.lifeMs * (0.75 + 0.35 * Math.random()),
      from: c.from,
      to: c.to * (0.55 + 0.6 * strength) * (0.9 + 0.2 * Math.random()),
      alpha: c.alpha * (0.6 + 0.4 * strength),
      arcs: Array.from({ length: n }, (_, i) => ({
        mid: turn + ((i + (Math.random() - 0.5) * 0.5) / n) * Math.PI * 2,
        half: 0.6 + Math.random() * 0.5,
        width: 0.7 + Math.random() * 0.5,
      })),
      seed: Math.random() * 100,
    });
  }

  update(dtMs: number): void {
    if (!this.list.length) return;
    const c = this.cfg().cast.ripple;
    const w = this.cfg().wake;
    this.t += dtMs;
    if (this.blur) {
      this.blur.x = c.soft;
      this.blur.y = c.soft;
    }
    const g = this.g;
    g.clear();
    this.list = this.list.filter((r) => {
      r.t += dtMs;
      return r.t < r.life;
    });
    g.setVisible(this.list.length > 0);
    const color = hex(TOKENS.color.foam);
    for (const r of this.list) {
      if (r.t <= 0) continue;
      const q = r.t / r.life;
      const radius = r.from + (r.to - r.from) * (1 - (1 - q) ** 1.8);
      // Быстро проступает, долго тает.
      const a = r.alpha * Math.min(1, q / 0.12) * (1 - q) ** 0.8;
      g.fillStyle(color, a);
      for (const arc of r.arcs) {
        const half = arc.half * (1 - 0.45 * q);
        for (let i = 0; i < ARC_POINTS; i++) {
          const s = i / (ARC_POINTS - 1);
          const ang = arc.mid + (s * 2 - 1) * half;
          this.px[i] = r.x + Math.cos(ang) * radius;
          this.py[i] = r.y + Math.sin(ang) * radius * c.flat;
          this.pw[i] = c.width * arc.width * Math.sin(Math.PI * s) ** 0.8 * (1 - 0.4 * q);
        }
        drawRoughBand(
          g,
          this.px,
          this.py,
          this.pw,
          ARC_POINTS,
          false,
          r.seed + arc.mid,
          this.t / TOKENS.flow.periodMs,
          w.rough,
          w.roughWave,
        );
      }
    }
  }

  clear(): void {
    this.list = [];
    this.g.clear().setVisible(false);
  }

  destroy(): void {
    this.g.destroy();
  }
}
