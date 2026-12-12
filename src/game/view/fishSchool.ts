import type { AnimConfig } from '../anim/config';

/**
 * Рыбы рыбного места (решение автора 2026-12-12, реф. Dredge, вид сверху): маленькие силуэты кружат под водой,
 * расступаются от лодки, стягиваются к крючку, на поклёвке разлетаются. Только вид — на ловлю не влияет
 * (правила — core/fishing). Без Phaser: рисует fishSpot.ts, проверяют тесты.
 */
export type FishConfig = AnimConfig['fishSpot']['fish'];

export interface SchoolFish {
  x: number;
  y: number;
  /** Куда смотрит голова, рад. */
  dir: number;
  /** Скорость, px/с. */
  speed: number;
  /** Насколько круто поворачивает сейчас, рад/с (+ — вправо): по ней изгибается тело. */
  turn: number;
  /** Фаза взмаха хвоста, рад: быстрее плывёт — чаще машет. */
  phase: number;
  /** Длина, px мира, и форма силуэта. */
  size: number;
  kind: number;
  /** Видимость 0..1 (разлетаясь, уходит в глубину). */
  alpha: number;
  /** Свой круг: доля радиуса места, и своя «задумчивость». */
  orbit: number;
  seed: number;
}

export interface SchoolEnv {
  /** Лодка — круги корпуса в мире. */
  hull: readonly { x: number; y: number; r: number }[];
  /** Крючок в воде этого места. */
  hook: { x: number; y: number } | null;
  /** Рыба на крючке: остальные распуганы и не возвращаются. */
  scared: boolean;
}

const TAU = Math.PI * 2;
const wrap = (a: number): number => a - TAU * Math.round(a / TAU);
const lerp = (r: readonly [number, number], k: number): number => r[0] + (r[1] - r[0]) * k;

export class FishSchool {
  readonly fish: SchoolFish[] = [];
  private t = 0;
  private wasScared = false;
  /** Куда кружит косяк: 1 — по часовой (на экране), −1 — против. */
  private readonly spin: 1 | -1;

  constructor(
    readonly x: number,
    readonly y: number,
    readonly r: number,
    kinds: number,
    c: FishConfig,
    private readonly rng: () => number = Math.random,
  ) {
    this.spin = rng() < 0.5 ? 1 : -1;
    const n = Math.round(lerp(c.count, rng()));
    // В одном месте в основном одна порода, изредка — другая.
    const main = Math.floor(rng() * kinds);
    const big = rng();
    for (let i = 0; i < n; i++) {
      const a = ((i + rng() * 0.7) / n) * TAU;
      const orbit = Math.sqrt(0.06 + 0.6 * rng());
      this.fish.push({
        x: x + Math.cos(a) * r * orbit,
        y: y + Math.sin(a) * r * orbit,
        dir: a + (this.spin * Math.PI) / 2,
        speed: c.speed,
        turn: 0,
        phase: rng() * TAU,
        size: lerp(c.size, Math.min(1, big * 0.6 + rng() * 0.4)),
        kind: rng() < 0.82 ? main : Math.floor(rng() * kinds),
        alpha: 0,
        orbit,
        seed: rng() * 100,
      });
    }
  }

  step(dt: number, env: SchoolEnv, c: FishConfig): void {
    if (dt <= 0) return;
    this.t += dt;
    if (env.scared && !this.wasScared) this.burst(env.hook ?? this, c);
    if (!env.scared && this.wasScared) this.comeBack();
    this.wasScared = env.scared;

    for (const f of this.fish) {
      if (env.scared) {
        // Мчится прочь и уходит в глубину.
        f.speed += (c.speed - f.speed) * (1 - Math.exp(-1.6 * dt));
        f.alpha = Math.max(0, f.alpha - dt / c.hideSec);
        this.advance(f, 0, dt);
        continue;
      }
      f.alpha = Math.min(1, f.alpha + dt / c.showSec);
      const want = this.steer(f, env, c);
      const max = c.turnRate * (want.hurry ? 2.2 : 1);
      const off = wrap(Math.atan2(want.y, want.x) - f.dir);
      const turn = Math.max(-max, Math.min(max, off * 4));
      f.turn += (turn - f.turn) * (1 - Math.exp(-7 * dt));
      // Плывёт рывками: взмах — скользит.
      const pulse = 0.85 + 0.3 * Math.sin(this.t * 0.9 + f.seed);
      const speed = want.hurry ? c.fleeSpeed : c.speed * pulse * (want.slow ? 0.6 : 1);
      f.speed += (speed - f.speed) * (1 - Math.exp(-(want.hurry ? 6 : 2) * dt));
      this.advance(f, f.turn, dt);
    }
  }

  private advance(f: SchoolFish, turn: number, dt: number): void {
    f.dir = wrap(f.dir + turn * dt);
    f.x += Math.cos(f.dir) * f.speed * dt;
    f.y += Math.sin(f.dir) * f.speed * dt;
    f.phase = (f.phase + (2.5 + f.speed * 0.085) * dt) % TAU;
  }

  /** Куда хочется плыть: по своему кругу, не толкаясь; от лодки; вокруг крючка. */
  private steer(f: SchoolFish, env: SchoolEnv, c: FishConfig): { x: number; y: number; hurry: boolean; slow: boolean } {
    const hook = env.hook;
    const cx = hook?.x ?? this.x;
    const cy = hook?.y ?? this.y;
    const breathe = 1 + 0.22 * Math.sin(this.t * 0.35 + f.seed * 3);
    const radius = hook ? lerp(c.hookRing, f.orbit) * breathe : this.r * f.orbit * breathe;
    const dx = f.x - cx;
    const dy = f.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    // Круг: вдоль касательной, с поправкой к своему радиусу.
    const pull = Math.max(-1.6, Math.min(1.6, (radius - d) / (radius * 0.45 + 12)));
    let x = (-dy / d) * this.spin + (dx / d) * pull;
    let y = (dx / d) * this.spin + (dy / d) * pull;
    for (const o of this.fish) {
      if (o === f) continue;
      const ox = f.x - o.x;
      const oy = f.y - o.y;
      const gap = Math.hypot(ox, oy) || 1;
      const near = (f.size + o.size) * 0.42;
      if (gap < near) {
        const k = (1 - gap / near) * 1.5;
        x += (ox / gap) * k;
        y += (oy / gap) * k;
      }
    }
    let hurry = false;
    for (const h of env.hull) {
      const bx = f.x - h.x;
      const by = f.y - h.y;
      const gap = Math.hypot(bx, by) || 1;
      const fear = h.r + c.boatFear;
      if (gap < fear) {
        const k = 1 - gap / fear;
        x += (bx / gap) * (1 + k * 4);
        y += (by / gap) * (1 + k * 4);
        if (k > 0.25) hurry = true;
      }
    }
    return { x, y, hurry, slow: !!hook && d < radius * 1.5 };
  }

  private burst(from: { x: number; y: number }, c: FishConfig): void {
    for (const f of this.fish) {
      f.dir = Math.atan2(f.y - from.y, f.x - from.x) + (this.rng() - 0.5) * 0.9;
      f.speed = c.burstSpeed * (0.75 + 0.5 * this.rng());
      f.turn = 0;
    }
  }

  /** Бой кончился, место ещё живо: рыбы возвращаются с краёв. */
  private comeBack(): void {
    for (const f of this.fish) {
      const a = this.rng() * TAU;
      f.x = this.x + Math.cos(a) * this.r * 1.25;
      f.y = this.y + Math.sin(a) * this.r * 1.25;
      f.dir = a + Math.PI;
      f.alpha = 0;
    }
  }
}

/**
 * Тело рыбы — точки от хвоста к голове (как картинка: голова справа) вокруг её середины, px мира, уже повёрнутые.
 * По телу к хвосту бежит волна, в повороте тело изгибается. out — [x0, y0, x1, y1, …].
 */
export function fishBody(out: Float32Array, n: number, f: SchoolFish, wave: number): void {
  const c = Math.cos(f.dir);
  const s = Math.sin(f.dir);
  const bend = Math.max(-1, Math.min(1, f.turn * 0.32));
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const tail = 1 - u;
    const lx = (u - 0.5) * f.size;
    // Голова почти неподвижна, хвост ходит шире всего; в повороте хвост заносит наружу.
    const ly = f.size * (wave * tail ** 1.7 * Math.sin(f.phase - tail * 2.6) - bend * 0.2 * tail ** 2);
    out[i * 2] = f.x + lx * c - ly * s;
    out[i * 2 + 1] = f.y + lx * s + ly * c;
  }
}
