import type { Balance } from '../balance';
import { rotateTowards } from '../world/geometry';
import type { Contact, World } from '../world/world';

export interface BoatInput {
  /** Желаемое направление, длина 0..1 (клавиатура/стик). */
  x: number;
  y: number;
}

export interface BoatStepOptions {
  /** Резкое торможение (заброс, вываживание, окно улова). Ввод игнорируется. */
  brake: boolean;
  /** Дальше этого радиуса от острова нельзя (стена тумана или граница закрытой зоны). */
  maxRadius: number;
  limitKind: 'edge' | 'locked';
  /** Мягкое торможение перед закрытой зоной: ширина полосы, px (0 — без неё). */
  softBand: number;
}

/**
 * Лодка (game-concept.md, 5.5): разгон и торможение с инерцией, поворот носом по курсу, упор в остров, причал, скалы,
 * обломки и границы (урона нет — только потеря времени). Чистая физика без Phaser; анимации читают x, y, heading,
 * speed и событие упора.
 */
export class Boat {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** Куда смотрит нос, рад (0 — вправо, π/2 — вниз). */
  heading = Math.PI / 2;
  /** Скорость поворота за последний шаг, рад/с (для крена в анимации). */
  turnSpeed = 0;

  constructor(private readonly b: Balance) {}

  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  /** Доля от полной скорости 0..1 (для следа, брызг, покачивания). */
  get speedFraction(): number {
    return Math.min(1, this.speed / this.b.boat.maxSpeed);
  }

  place(x: number, y: number, heading: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.heading = heading;
    this.turnSpeed = 0;
  }

  /** Шаг физики. dt — секунды. Возвращает контакт с препятствием (или null). */
  step(dt: number, input: BoatInput, world: World, o: BoatStepOptions): Contact | null {
    const c = this.b.boat;
    if (o.brake) {
      const k = Math.exp(-c.castBrake * dt);
      this.vx *= k;
      this.vy *= k;
    } else if (input.x !== 0 || input.y !== 0) {
      const k = 1 - Math.exp(-c.accel * dt);
      this.vx += (input.x * c.maxSpeed - this.vx) * k;
      this.vy += (input.y * c.maxSpeed - this.vy) * k;
    } else {
      const k = Math.exp(-c.drag * dt);
      this.vx *= k;
      this.vy *= k;
    }

    // Мягкое торможение перед закрытой зоной: наружная составляющая скорости гаснет к границе.
    if (o.softBand > 0) {
      const r = world.radiusOf(this);
      const start = o.maxRadius - c.radius - o.softBand;
      if (r > start && r > 0) {
        const nx = (this.x - world.island.x) / r;
        const ny = (this.y - world.island.y) / r;
        const out = this.vx * nx + this.vy * ny;
        if (out > 0) {
          const keep = Math.max(0, Math.min(1, (o.maxRadius - c.radius - r) / o.softBand)) ** 2;
          this.vx -= out * (1 - keep) * nx;
          this.vy -= out * (1 - keep) * ny;
        }
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Поворот — до столкновений: если нос повернул в препятствие, корпус выталкивается в том же шаге.
    const before = this.heading;
    if (this.speed > 12) this.heading = rotateTowards(this.heading, Math.atan2(this.vy, this.vx), c.turnRate * dt);
    let d = this.heading - before;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    this.turnSpeed = dt > 0 ? d / dt : 0;

    const vel = { x: this.vx, y: this.vy };
    const contact = this.resolveHull(world, vel, o);
    this.vx = vel.x;
    this.vy = vel.y;
    if (contact && contact.impact > 0) {
      this.vx += contact.nx * contact.impact * c.bounce;
      this.vy += contact.ny * contact.impact * c.bounce;
    }
    return contact;
  }

  /** Круги корпуса в мире (по оси лодки от кормы к носу) — для столкновений и отладки. */
  hullCircles(): { x: number; y: number; r: number }[] {
    const ax = Math.cos(this.heading);
    const ay = Math.sin(this.heading);
    return this.b.boat.hull.map((h) => ({ x: this.x + ax * h.along, y: this.y + ay * h.along, r: h.r }));
  }

  /**
   * Вытолкнуть корпус из препятствий: каждый круг корпуса разрешается с миром, его сдвиг переносится на всю лодку.
   * Несколько проходов — во внутренних углах (берег + пирс, две скалы) один круг выталкивает другой обратно.
   */
  private resolveHull(world: World, vel: { x: number; y: number }, o: BoatStepOptions): Contact | null {
    let best: Contact | null = null;
    const ax = Math.cos(this.heading);
    const ay = Math.sin(this.heading);
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const h of this.b.boat.hull) {
        const cx = this.x + ax * h.along;
        const cy = this.y + ay * h.along;
        const p = { x: cx, y: cy };
        const hit = world.resolve(p, vel, h.r, o.maxRadius, o.limitKind);
        if (!hit) continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        if (dx !== 0 || dy !== 0) {
          this.x += dx;
          this.y += dy;
          moved = true;
        }
        hit.x = p.x - hit.nx * h.r;
        hit.y = p.y - hit.ny * h.r;
        if (!best || hit.impact > best.impact) best = hit;
      }
      if (!moved) break;
    }
    return best;
  }
}
