import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetEntry, assetVariants } from '../../assets/registry';
import type { AnimConfig } from '../anim/config';
import { FX_TEXTURES } from '../anim/director';
import { DEPTH } from './boatView';
import { mixPose, placeForGrab, type TentaclePose, tentacleCurve } from './tentacleShape';
import { drawRoughBand } from './waterRim';

/** Точек вдоль щупальца: отрезок ≈ 10 px — завиток гладкий. */
const POINTS = 64;
const RING_POINTS = 72;

interface Tentacle {
  body: Phaser.GameObjects.Rope;
  shadow: Phaser.GameObjects.Rope;
  glow: Phaser.GameObjects.Rope;
  /** Точка выхода из воды, направление, сторона изгиба. */
  x: number;
  y: number;
  dir: number;
  side: 1 | -1;
  length: number;
  /** Половина толщины у основания, px мира. */
  half: number;
  scale: number;
  delay: number;
  /** Случайное число щупальца: фаза волны, пульса и пены. */
  seed: number;
  splashed: boolean;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const easeOut = (v: number): number => 1 - (1 - clamp01(v)) ** 2.4;
const easeInOut = Phaser.Math.Easing.Sine.InOut;

/**
 * Щупальца (game-concept 5.4, 13 «Фонарь и тьма»): «шанс успеть» кончился — вокруг лодки вскипает вода, из неё кончиком
 * вперёд выдвигаются свёрнутые щупальца, разворачиваются, нависают и смыкаются на лодке; затем экран темнеет (режиссёр)
 * и показываются итоги. Картинки — прямые щупальца 'world.tentacle.N' (основание слева, присоски снизу), каждая гнётся
 * вдоль живой кривой (Rope, форма — tentacleShape.ts); 'world.tentacle-glow.N' — свечение пятен, медленно пульсирует.
 * Щупальца — над слоем темноты: их видно, когда света уже нет. Числа — anim/config.ts → tentacles.
 */
export class Tentacles {
  private list: Tentacle[] = [];
  private t = 0;
  private readonly foamUnder: Phaser.GameObjects.Graphics;
  private readonly foamOver: Phaser.GameObjects.Graphics;
  private readonly blurs: Phaser.Filters.Blur[] = [];
  private readonly spray: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly pts = new Float32Array(POINTS * 2);
  private readonly rx = new Float32Array(RING_POINTS + 1);
  private readonly ry = new Float32Array(RING_POINTS + 1);
  private readonly rw = new Float32Array(RING_POINTS + 1);

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: () => AnimConfig,
  ) {
    this.foamUnder = scene.add.graphics().setDepth(DEPTH.light + 1);
    this.foamOver = scene.add.graphics().setDepth(DEPTH.light + 3);
    // Мягкий край пены (как у каёмки объектов): без размытия у тонких лент видны ступеньки.
    for (const g of [this.foamUnder, this.foamOver]) {
      const blur = g.enableFilters().filters?.internal.addBlur(0, 1, 1, 1);
      if (blur) this.blurs.push(blur);
      g.setVisible(false);
    }
    this.spray = scene.add
      .particles(0, 0, FX_TEXTURES.dot, {
        emitting: false,
        lifespan: { min: 420, max: 900 },
        speed: { min: 40, max: 170 },
        scale: { start: 0.5, end: 0.08 },
        alpha: { start: 0.5, end: 0 },
        tint: hex(TOKENS.color.foam),
      })
      .setDepth(DEPTH.light + 3);
  }

  /** Поднять щупальца вокруг лодки (heading — её курс: захваты распределяются вдоль корпуса). */
  rise(boat: { x: number; y: number; heading: number }): void {
    this.clear();
    const c = this.cfg().tentacles;
    this.t = 0;
    const variants = assetVariants('world.tentacle');
    const turn = Math.random() * Math.PI * 2;
    for (let i = 0; i < c.count; i++) {
      // Через одно: большое хватает лодку, малое нависает рядом.
      const big = i % 2 === 0;
      const id = variants[i % variants.length]!;
      const e = assetEntry(id);
      const world = e?.kind === 'image' && e.worldSize ? e.worldSize : 600;
      const length = world * c.scale * (big ? 1 : c.smallK) * (0.92 + Math.random() * 0.16);
      const a = turn + ((i + (Math.random() - 0.5) * 0.35) / c.count) * Math.PI * 2;
      const side = i % 4 < 2 ? 1 : -1;
      // Цель — место на корпусе со стороны щупальца; у малых — вода перед бортом.
      const along = Math.cos(a - boat.heading) * c.alongHull;
      const gap = big ? 0 : c.smallGap;
      const target = {
        x: boat.x + Math.cos(boat.heading) * along + Math.cos(a) * gap,
        y: boat.y + Math.sin(boat.heading) * along + Math.sin(a) * gap,
      };
      const at = placeForGrab(target, a, length, side, c.grab);
      const depth = DEPTH.light + 1 + (i + 1) * 0.1;
      const rope = (key: string, d: number) => {
        const r = this.scene.add.rope(at.x, at.y, key).setPoints(POINTS).setDepth(d);
        // Присоски — с внутренней стороны изгиба.
        r.flipY = side < 0;
        return r;
      };
      const shadow = rope(id, depth);
      shadow.setTintMode(Phaser.TintModes.FILL).setColors(0x000000);
      const body = rope(id, depth + 0.02);
      const glow = rope(id.replace('world.tentacle.', 'world.tentacle-glow.'), depth + 0.04).setBlendMode(Phaser.BlendModes.ADD);
      const scale = length / body.frame.width;
      for (const r of [shadow, body, glow]) r.setScale(scale).setVisible(false);
      this.list.push({
        body,
        shadow,
        glow,
        ...at,
        side,
        length,
        half: body.frame.height * scale * 0.4,
        scale,
        delay: i * c.staggerMs,
        seed: Math.random() * 100,
        splashed: false,
      });
    }
  }

  /** Последний огонёк на лодке, 1…0: гаснет, пока щупальца смыкаются. Щупалец нет — света нет. */
  get ember(): number {
    if (!this.list.length) return 0;
    const c = this.cfg().tentacles;
    return 1 - easeInOut(clamp01((this.t - c.grabFromMs) / c.grabMs));
  }

  update(dtMs: number): void {
    if (!this.list.length) return;
    this.t += dtMs;
    const foam = hex(TOKENS.color.foam);
    for (const g of [this.foamUnder, this.foamOver]) g.clear().setVisible(true);
    for (const b of this.blurs) {
      b.x = this.cfg().wake.soft;
      b.y = this.cfg().wake.soft;
    }
    for (const tt of this.list) this.draw(tt, foam);
  }

  private draw(tt: Tentacle, foam: number): void {
    const c = this.cfg().tentacles;
    const t = this.t - tt.delay;
    if (t <= 0) return;
    const emerge = easeOut(t / c.riseMs);
    const loom = easeInOut(clamp01((t - c.uncurlFromMs) / c.uncurlMs));
    const grab = easeInOut(clamp01((this.t - c.grabFromMs - tt.delay * 0.5) / c.grabMs));
    const pose: TentaclePose = mixPose(mixPose(c.coil, c.loom, loom), c.grab, grab);
    tentacleCurve(this.pts, POINTS, {
      length: tt.length,
      emerge,
      dir: tt.dir,
      side: tt.side,
      pose,
      wave: c.wave * (1 - 0.5 * grab),
      phase: (this.t / c.waveMs) * Math.PI * 2 + tt.seed,
    });
    const u0 = 1 - emerge;
    const shadowK = c.shadowPx / tt.scale;
    const body: number[] = [];
    const tint: number[] = [];
    const shade: number[] = [];
    for (let i = 0; i < POINTS; i++) {
      // Расстояние от поверхности воды вдоль щупальца: у воды лента мягко уходит вглубь и темнеет.
      const above = (i / (POINTS - 1) - u0) * tt.length;
      const x = this.pts[i * 2]! / tt.scale;
      const y = this.pts[i * 2 + 1]! / tt.scale;
      set(tt.body.points[i]!, x, y);
      set(tt.glow.points[i]!, x, y);
      const lift = clamp01(above / 160);
      set(tt.shadow.points[i]!, x + shadowK * 0.6 * lift, y + shadowK * lift);
      const vis = clamp01((above + 4) / c.waterFadePx);
      body.push(vis);
      shade.push(vis * lift * c.shadowAlpha);
      const l = Math.round(255 * (c.tintWater + (c.tintTip - c.tintWater) * clamp01(above / 220)));
      tint.push((Math.round(l * 0.9) << 16) | (Math.round(l * 0.97) << 8) | l);
    }
    tt.body.setAlphas(body).setColors(tint).setVisible(true).setDirty();
    tt.shadow.setAlphas(shade).setVisible(true).setDirty();
    const pulse = 0.5 + 0.5 * Math.sin((this.t / c.glowMs) * Math.PI * 2 + tt.seed * 7);
    tt.glow.setAlphas(body).setAlpha(c.glow[0] + (c.glow[1] - c.glow[0]) * pulse);
    tt.glow.setVisible(true).setDirty();

    if (!tt.splashed) {
      tt.splashed = true;
      this.spray.explode(c.sprayCount, tt.x, tt.y);
    }
    this.drawWater(tt, t, u0, foam);
  }

  /** Вода у щупальца: каёмка пены вокруг (перед ним — поверх, за ним — под ним) и расходящиеся круги. */
  private drawWater(tt: Tentacle, t: number, u0: number, foam: number): void {
    const c = this.cfg().tentacles;
    const w = this.cfg().wake;
    // Толщина в месте выхода: у кончика тонкая, растёт по мере подъёма.
    const r = Math.max(8, tt.half * (1 - u0) ** 0.9);
    const lean = tt.dir + tt.side * this.cfg().tentacles.grab.lean;
    // Видимое начало щупальца — чуть дальше точки выхода (у воды оно растворяется): туда же и центр пены.
    const cx = tt.x + Math.cos(lean) * c.waterFadePx * 0.6;
    const cy = tt.y + Math.sin(lean) * c.waterFadePx * 0.6;
    const flow = this.t / TOKENS.flow.periodMs;
    const rise = clamp01(t / 250);
    const ring = (g: Phaser.GameObjects.Graphics, radius: number, width: number, alpha: number, seed: number, half: boolean) => {
      const n = half ? RING_POINTS / 2 : RING_POINTS;
      for (let i = 0; i < n; i++) {
        // Полукольцо — со стороны, противоположной щупальцу; к концам сходит на нет.
        const q = half ? i / (n - 1) : i / n;
        const a = half ? lean + Math.PI / 2 + q * Math.PI : q * Math.PI * 2;
        // Каёмка облегает торец: поперёк щупальца — во всю толщину, вдоль — прижата к нему; круги — почти круглые.
        const along = Math.cos(a - lean) * radius * (half ? c.foamFlat : 0.85);
        const across = Math.sin(a - lean) * radius;
        this.rx[i] = cx + Math.cos(lean) * along - Math.sin(lean) * across;
        this.ry[i] = cy + Math.sin(lean) * along + Math.cos(lean) * across;
        this.rw[i] = width * (half ? Math.sin(q * Math.PI) ** 0.5 : 1) * (0.75 + 0.25 * Math.sin(a * 3 + t / 260));
      }
      g.fillStyle(foam, alpha);
      drawRoughBand(g, this.rx, this.ry, this.rw, n, !half, seed, flow, w.rough, w.roughWave);
    };
    ring(this.foamOver, r * 1.05, c.foamPx, c.foamAlpha * rise, tt.seed, true);
    for (let k = 0; k < c.ripples; k++) {
      const life = t / c.rippleMs + k / c.ripples;
      // Первый круг каждой очереди — только после появления.
      if (t < (1 - k / c.ripples) * c.rippleMs && life < 1 && k > 0) continue;
      const q = life % 1;
      const fade = Math.sin(Math.PI * Math.min(1, q * 1.15 + 0.12)) ** 1.5;
      ring(this.foamUnder, r * (1.05 + q * 1.5), c.foamPx * (1 - 0.5 * q), c.foamAlpha * 0.6 * Math.max(0, fade), tt.seed + k * 9, false);
    }
  }

  clear(): void {
    for (const tt of this.list) for (const o of [tt.body, tt.shadow, tt.glow]) o.destroy();
    this.list = [];
    for (const g of [this.foamUnder, this.foamOver]) g.clear().setVisible(false);
  }
}

function set(p: { x: number; y: number }, x: number, y: number): void {
  p.x = x;
  p.y = y;
}
