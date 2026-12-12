import type { Balance } from '../balance';
import type { Rng } from '../util/rng';
import { dist, type Vec } from '../world/geometry';
import type { World } from '../world/world';

/** Всплеск — рыбное место (game-concept 5.7): заброс внутрь даёт быструю поклёвку и редкую рыбу. */
export interface Splash extends Vec {
  id: number;
  r: number;
  zoneId: string;
  /** Время моря (мс), когда появился и когда исчезнет. */
  bornMs: number;
  dieMs: number;
}

/**
 * Всплески появляются вокруг лодки в открытых зонах, живут ограниченное время и исчезают;
 * после улова из всплеска он убирается, а новый появляется в другом месте (решение автора 2026-12-09).
 */
export class SplashField {
  private list: Splash[] = [];
  private nextId = 1;
  private nextSpawnMs = 0;

  constructor(
    private readonly b: Balance,
    private readonly rng: Rng,
  ) {}

  get items(): readonly Splash[] {
    return this.list;
  }

  reset(nowMs: number): void {
    this.list = [];
    this.nextSpawnMs = nowMs;
  }

  /** Всплеск под точкой (заброс «во всплеск»). */
  at(p: Vec): Splash | undefined {
    return this.list.find((s) => dist(p, s) <= s.r);
  }

  remove(id: number): Splash | undefined {
    const i = this.list.findIndex((s) => s.id === id);
    if (i < 0) return undefined;
    const [s] = this.list.splice(i, 1);
    this.scheduleSpawn(this.nowMs);
    return s;
  }

  private nowMs = 0;

  /** Шаг: убрать истёкшие, добавить новые. keep — id всплеска, который сейчас нельзя убирать (рыба на крючке). */
  update(
    nowMs: number,
    around: Vec,
    world: World,
    unlocked: (zoneId: string) => boolean,
    keep: number | null,
  ): { spawned: Splash[]; expired: Splash[] } {
    this.nowMs = nowMs;
    const expired = this.list.filter((s) => s.dieMs <= nowMs && s.id !== keep);
    if (expired.length) {
      this.list = this.list.filter((s) => !expired.includes(s));
      if (this.nextSpawnMs < nowMs) this.scheduleSpawn(nowMs);
    }
    const spawned: Splash[] = [];
    if (this.list.length < this.b.splashes.maxActive && nowMs >= this.nextSpawnMs) {
      const s = this.spawn(nowMs, around, world, unlocked);
      if (s) spawned.push(s);
      // Пока всплесков мало (начало ночи) — появляются сразу, потом с паузой.
      if (this.list.length < Math.ceil(this.b.splashes.maxActive / 2)) this.nextSpawnMs = nowMs;
      else this.scheduleSpawn(nowMs);
    }
    return { spawned, expired };
  }

  private scheduleSpawn(nowMs: number): void {
    const [lo, hi] = this.b.splashes.respawnSec;
    this.nextSpawnMs = nowMs + (lo + (hi - lo) * this.rng()) * 1000;
  }

  private spawn(nowMs: number, around: Vec, world: World, unlocked: (zoneId: string) => boolean): Splash | null {
    const c = this.b.splashes;
    for (let attempt = 0; attempt < 16; attempt++) {
      const a = this.rng() * Math.PI * 2;
      const r = c.spawnRing[0] + (c.spawnRing[1] - c.spawnRing[0]) * Math.sqrt(this.rng());
      const p = { x: around.x + Math.cos(a) * r, y: around.y + Math.sin(a) * r };
      if (!world.isOpenWater(p, c.radius + 40)) continue;
      // Рыба — не у самого причала: до края места нужно проплыть.
      if (world.distanceToDock(p) < c.minDockSec * this.b.boat.maxSpeed + c.radius) continue;
      const zone = world.zoneAt(p);
      if (!unlocked(zone.id)) continue;
      if (this.list.some((s) => dist(s, p) < c.spacing)) continue;
      const [lo, hi] = c.lifetimeSec;
      const s: Splash = {
        id: this.nextId++,
        ...p,
        r: c.radius,
        zoneId: zone.id,
        bornMs: nowMs,
        dieMs: nowMs + (lo + (hi - lo) * this.rng()) * 1000,
      };
      this.list.push(s);
      return s;
    }
    return null;
  }
}
