import type { Balance } from '../balance';
import { Boat, type BoatInput } from '../boat/boat';
import type { FigureDef, GameContent } from '../content/types';
import type { Emitter } from '../events';
import { type CatchableFish, planBite, rollFish } from '../fishing/catch';
import { type Splash, SplashField } from '../fishing/splashes';
import type { GameEvents, NightEndReason } from '../gameEvents';
import type { Point } from '../gesture/types';
import type { CaughtFish, Hold, Placement } from '../hold/hold';
import type { Lantern } from '../lantern/lantern';
import { Fight, type StrikeResult } from '../reel/fight';
import type { Rng } from '../util/rng';
import { dist, type Vec } from '../world/geometry';
import type { World } from '../world/world';

/**
 * Ночь в море (game-concept.md, раздел 5–8): лодка, всплески, заброс → поклёвка → вываживание → окно улова → трюм,
 * фонарь и тьма, находки, возвращение. Чистая логика без Phaser/DOM; время приходит через update(dt).
 *
 * Фазы:
 *  - sail — плывём (можно забросить);
 *  - cast — крючок летит / ждёт поклёвки (лодка тормозит; движение отменяет заброс);
 *  - reel — вываживание (лодка стоит);
 *  - loot — окно улова или рыба «в руке» (лодка стоит);
 *  - ended — ночь закончена (вернулся или погиб), ждём «Новая ночь».
 * Тьма («шанс успеть») — не фаза, а флаг dark поверх sail/loot: свет погас, лодка ещё плывёт.
 */
export type SeaPhase = 'sail' | 'cast' | 'reel' | 'loot' | 'ended';

export type CastState =
  | { stage: 'flying'; x: number; y: number; inSplash: boolean; splashId: number | null; landAtMs: number; flightMs: number }
  | { stage: 'waiting'; x: number; y: number; inSplash: boolean; splashId: number | null; resolveAtMs: number; bites: boolean }
  | { stage: 'empty'; x: number; y: number; inSplash: boolean; splashId: number | null };

export interface LootState {
  fish: CaughtFish;
  /** offer — окно улова «Отпустить/Забрать»; hand — «Забрать», но места нет: рыба в руке. */
  stage: 'offer' | 'hand';
}

export interface NightSummary {
  reason: NightEndReason;
  fishCount: number;
  value: number;
}

/** Что ночь берёт у модели (прогресс, улучшения). */
export interface SeaHost {
  readonly events: Emitter<GameEvents>;
  readonly hold: Hold;
  readonly lantern: Lantern;
  readonly rng: Rng;
  readonly balance: Balance;
  readonly content: GameContent;
  readonly world: World;
  isZoneUnlocked(zoneId: string): boolean;
  rodDamage(): number;
  hasFinding(id: string): boolean;
  addFinding(id: string): void;
}

export class Sea {
  readonly boat: Boat;
  readonly splashes: SplashField;
  phase: SeaPhase = 'ended';
  cast: CastState | null = null;
  fight: Fight | null = null;
  loot: LootState | null = null;
  summary: NightSummary | null = null;
  /** Свет погас — идёт «шанс успеть». */
  dark = false;
  darkLeftMs = 0;
  /** Время моря с начала ночи, мс. */
  timeMs = 0;
  /** Лодка отходила от причала — теперь возвращение заканчивает ночь. */
  departed = false;
  zoneId: string;
  private blockedZone: string | null = null;
  private readonly figures: ReadonlyMap<string, FigureDef>;

  constructor(private readonly h: SeaHost) {
    this.boat = new Boat(h.balance);
    this.splashes = new SplashField(h.balance, h.rng);
    this.figures = new Map(h.content.figures.map((f) => [f.id, f]));
    this.zoneId = h.world.rings[0]?.zone.id ?? '';
  }

  private get b(): Balance {
    return this.h.balance;
  }

  // ---------- Начало ночи ----------

  start(): void {
    const pose = this.h.world.startPose();
    this.boat.place(pose.x, pose.y, pose.heading);
    this.phase = 'sail';
    this.cast = null;
    this.fight = null;
    this.loot = null;
    this.summary = null;
    this.dark = false;
    this.darkLeftMs = 0;
    this.timeMs = 0;
    this.departed = false;
    this.blockedZone = null;
    this.zoneId = this.h.world.zoneAt(this.boat).id;
    this.splashes.reset(0);
  }

  // ---------- Время ----------

  update(dtMs: number, input: BoatInput): void {
    if (this.phase === 'ended') return;
    this.timeMs += dtMs;
    const dt = dtMs / 1000;
    const ev = this.h.events;

    // Заброс: движение сматывает леску.
    const moving = Math.hypot(input.x, input.y) > this.b.cast.moveCancel;
    if (this.phase === 'cast' && moving) this.cancelCast();

    this.stepBoat(dt, this.phase === 'sail' ? input : { x: 0, y: 0 });
    this.trackZone();
    this.trackDock();
    if (this.isEnded()) return;
    this.pickFindings();

    const keep = this.fight?.splashId ?? this.cast?.splashId ?? null;
    const sp = this.splashes.update(this.timeMs, this.boat, this.h.world, (z) => this.h.isZoneUnlocked(z), keep);
    for (const s of sp.spawned) ev.emit('splash:spawned', { id: s.id, x: s.x, y: s.y });
    for (const s of sp.expired) ev.emit('splash:gone', { id: s.id, reason: 'expired' });

    if (this.phase === 'cast') this.updateCast();
    if (this.phase === 'reel' && this.fight?.update(dtMs)) this.escape();

    if (this.dark) {
      this.darkLeftMs -= dtMs;
      if (this.darkLeftMs <= 0) {
        ev.emit('darkness:taken', {});
        this.end('lost');
      }
    }
  }

  isEnded(): boolean {
    return this.phase === 'ended';
  }

  private stepBoat(dt: number, input: BoatInput): void {
    const world = this.h.world;
    const limit = this.reachLimit();
    const contact = this.boat.step(dt, input, world, {
      brake: this.phase !== 'sail',
      maxRadius: limit.radius,
      limitKind: limit.locked ? 'locked' : 'edge',
      softBand: limit.locked ? this.b.world.lockedSoftBand : 0,
    });
    if (contact && contact.impact >= this.b.boat.bumpMinSpeed) {
      this.h.events.emit('boat:bump', {
        x: contact.x ?? this.boat.x - contact.nx * this.b.boat.radius,
        y: contact.y ?? this.boat.y - contact.ny * this.b.boat.radius,
        nx: contact.nx,
        ny: contact.ny,
        strength: Math.min(1, contact.impact / this.b.boat.maxSpeed),
        kind: contact.kind,
      });
    }
    // Подсказка о закрытой зоне — когда лодка вошла в полосу торможения.
    if (limit.locked && limit.zoneId) {
      const near = world.radiusOf(this.boat) > limit.radius - this.b.boat.radius - this.b.world.lockedSoftBand * 0.6;
      if (near && this.blockedZone !== limit.zoneId) {
        this.blockedZone = limit.zoneId;
        this.h.events.emit('zone:blocked', { zoneId: limit.zoneId });
      } else if (!near) this.blockedZone = null;
    }
  }

  /** Докуда можно плыть: граница первой закрытой зоны или стена тумана. */
  reachLimit(): { radius: number; locked: boolean; zoneId?: string } {
    for (const ring of this.h.world.rings) {
      if (!this.h.isZoneUnlocked(ring.zone.id)) return { radius: ring.inner, locked: true, zoneId: ring.zone.id };
    }
    return { radius: this.h.world.edgeRadius, locked: false };
  }

  private trackZone(): void {
    const z = this.h.world.zoneAt(this.boat).id;
    if (z !== this.zoneId) {
      this.zoneId = z;
      this.h.events.emit('zone:entered', { zoneId: z });
    }
  }

  private trackDock(): void {
    const d = this.h.world.distanceToDock(this.boat);
    if (!this.departed && d > this.b.world.dockLeaveRadius) {
      this.departed = true;
      this.h.events.emit('night:departed', {});
    }
    if (this.departed && d <= this.b.world.dockRadius && (this.phase === 'sail' || this.phase === 'loot')) this.end('returned');
  }

  private pickFindings(): void {
    const r = this.b.findings.pickupRadius + this.b.boat.radius;
    for (const f of this.h.world.findings) {
      if (this.h.hasFinding(f.id) || dist(f, this.boat) > r) continue;
      this.h.addFinding(f.id);
      this.h.events.emit('finding:picked', { findingId: f.id, x: f.x, y: f.y });
    }
  }

  // ---------- Заброс ----------

  /** Можно ли забросить в эту точку сейчас (для подсказки у курсора). */
  canCastAt(p: Vec): 'ok' | 'far' | 'near' | 'busy' | 'land' {
    if (this.phase !== 'sail' || this.dark) return 'busy';
    const d = dist(p, this.boat);
    if (d < this.b.cast.minRangePx) return 'near';
    if (d > this.b.cast.rangePx) return 'far';
    if (!this.h.world.isOpenWater(p, 0)) return 'land';
    return 'ok';
  }

  /** ПКМ / тап по воде (game-concept, раздел 6). false — нельзя (далеко, суша, не та фаза). */
  castAt(x: number, y: number): boolean {
    if (this.canCastAt({ x, y }) !== 'ok') return false;
    const splash = this.splashes.at({ x, y });
    const d = dist({ x, y }, this.boat);
    const flightMs = this.b.cast.flightMsBase + d * this.b.cast.flightMsPerPx;
    this.phase = 'cast';
    this.cast = { stage: 'flying', x, y, inSplash: !!splash, splashId: splash?.id ?? null, landAtMs: this.timeMs + flightMs, flightMs };
    this.h.events.emit('cast:thrown', { x, y, inSplash: !!splash, flightMs });
    return true;
  }

  /** Смотать леску (движение лодки, свет погас). */
  cancelCast(): void {
    if (this.phase !== 'cast') return;
    this.cast = null;
    this.phase = 'sail';
    this.h.events.emit('cast:cancelled', {});
  }

  private updateCast(): void {
    const c = this.cast;
    if (!c) return;
    if (c.stage === 'flying' && this.timeMs >= c.landAtMs) {
      // Всплеск мог исчезнуть, пока летел крючок.
      const splash = c.splashId !== null ? this.splashes.items.find((s) => s.id === c.splashId) : undefined;
      const inSplash = !!splash;
      const plan = planBite(inSplash, this.h.rng, this.b);
      this.cast = {
        stage: 'waiting',
        x: c.x,
        y: c.y,
        inSplash,
        splashId: splash?.id ?? null,
        resolveAtMs: this.timeMs + plan.delayMs,
        bites: plan.bites,
      };
      this.h.events.emit('cast:landed', { x: c.x, y: c.y, inSplash });
      return;
    }
    if (c.stage === 'waiting' && this.timeMs >= c.resolveAtMs) {
      const zone = this.h.world.zoneAt(c).id;
      const fish = c.bites ? rollFish(this.h.content.fish, zone, c.inSplash, this.h.rng, this.b) : null;
      if (!fish) {
        this.cast = { stage: 'empty', x: c.x, y: c.y, inSplash: c.inSplash, splashId: c.splashId };
        this.h.events.emit('cast:empty', {});
        return;
      }
      this.startFight(fish, c);
    }
  }

  // ---------- Вываживание ----------

  private startFight(fish: CatchableFish, at: Vec & { splashId: number | null }): void {
    this.fight = new Fight(fish, this.figures, this.h.rng, this.b, at.splashId);
    this.phase = 'reel';
    this.h.events.emit('fish:bite', { fishId: fish.id, x: at.x, y: at.y, hpMax: this.fight.hpMax, timeMs: this.fight.totalMs });
    this.h.events.emit('reel:figure', { figureId: this.fight.figureId });
  }

  /**
   * Штрих игрока по текущей фигуре. stroke и contour — в одних координатах (как фигура показана на экране).
   * null — сейчас не вываживание.
   */
  submitStroke(stroke: readonly Point[], contour: readonly Point[]): StrikeResult | null {
    const f = this.fight;
    if (this.phase !== 'reel' || !f) return null;
    const r = f.strike(stroke, contour, this.h.rodDamage());
    const ev = this.h.events;
    ev.emit('reel:stroke', {
      grade: r.grade,
      accuracy: r.score.accuracy,
      result: r.score.counted ? r.score.result : 0,
      figureId: r.figureId,
    });
    if (r.healed > 0) ev.emit('fish:recovered', { heal: r.healed, hpFraction: r.hpFraction });
    if (r.damage > 0) ev.emit('fish:hit', { damage: r.damage, strength: r.score.counted ? r.score.result : 0, hpFraction: r.hpFraction });
    if (r.caught) this.caught(f);
    else ev.emit('reel:figure', { figureId: f.figureId });
    return r;
  }

  private caught(f: Fight): void {
    const fish: CaughtFish = { fishId: f.fishId, price: f.fish.stats.price };
    if (f.splashId !== null && this.splashes.remove(f.splashId)) this.h.events.emit('splash:gone', { id: f.splashId, reason: 'fished' });
    this.fight = null;
    this.cast = null;
    this.loot = { fish, stage: 'offer' };
    this.phase = 'loot';
    this.h.events.emit('fish:caught', { fishId: fish.fishId, price: fish.price });
  }

  private escape(): void {
    const f = this.fight;
    if (!f) return;
    this.fight = null;
    this.cast = null;
    this.phase = 'sail';
    this.h.events.emit('fish:escaped', { fishId: f.fishId });
  }

  // ---------- Улов ----------

  /** «Забрать»: рыба сама ложится в первое свободное место; места нет — рыба «в руке». */
  takeLoot(): boolean {
    const l = this.loot;
    if (this.phase !== 'loot' || !l || l.stage !== 'offer') return false;
    const item = this.h.hold.add(l.fish);
    if (item) {
      this.h.events.emit('hold:placed', { uid: item.uid, fishId: item.fishId });
      this.h.events.emit('loot:taken', { fishId: l.fish.fishId, placed: true });
      this.finishLoot();
    } else {
      l.stage = 'hand';
      this.h.events.emit('loot:taken', { fishId: l.fish.fishId, placed: false });
    }
    return true;
  }

  /** «Отпустить» — из окна улова или из руки. */
  releaseLoot(): boolean {
    const l = this.loot;
    if (this.phase !== 'loot' || !l) return false;
    this.h.events.emit('loot:released', { fishId: l.fish.fishId });
    this.finishLoot();
    return true;
  }

  /** Положить рыбу из руки в клетку трюма. */
  placeHand(p: Placement): boolean {
    const l = this.loot;
    if (this.phase !== 'loot' || !l || l.stage !== 'hand') return false;
    const item = this.h.hold.add(l.fish, p);
    if (!item) return false;
    this.h.events.emit('hold:placed', { uid: item.uid, fishId: item.fishId });
    this.finishLoot();
    return true;
  }

  /** Есть ли теперь место для рыбы в руке (после перекладывания/выброса) — для кнопки «Найти место». */
  handFits(): boolean {
    const l = this.loot;
    return !!l && l.stage === 'hand' && this.h.hold.findSpot(l.fish.fishId) !== null;
  }

  /** Уложить рыбу из руки в первое свободное место. */
  autoPlaceHand(): boolean {
    const l = this.loot;
    if (!l || l.stage !== 'hand') return false;
    const p = this.h.hold.findSpot(l.fish.fishId);
    return p ? this.placeHand(p) : false;
  }

  private finishLoot(): void {
    this.loot = null;
    if (this.phase === 'loot') this.phase = 'sail';
  }

  // ---------- Фонарь и конец ночи ----------

  /** Свет погас: заброс и бой прерываются, начинается «шанс успеть» к причалу. */
  onLanternOut(): void {
    if (this.phase === 'ended' || this.dark) return;
    if (this.phase === 'cast') this.cancelCast();
    if (this.phase === 'reel') this.escape();
    this.dark = true;
    this.darkLeftMs = this.b.lantern.graceSec * 1000;
    this.h.events.emit('lantern:out', { graceMs: this.darkLeftMs });
  }

  private end(reason: NightEndReason): void {
    const hold = this.h.hold;
    const summary: NightSummary = { reason, fishCount: hold.items.length, value: hold.totalValue };
    if (reason === 'lost') {
      for (const it of hold.clear()) this.h.events.emit('hold:removed', { uid: it.uid, fishId: it.fishId, reason: 'lost' });
    }
    this.cast = null;
    this.fight = null;
    this.loot = null;
    this.dark = false;
    this.phase = 'ended';
    this.summary = summary;
    this.h.lantern.extinguish();
    this.h.events.emit('night:ended', summary);
  }

  // ---------- Отладка ----------

  /** Отладка: поклёвка прямо сейчас (рыба по зоне или заданная) — перед лодкой. */
  debugBite(fishId?: string): boolean {
    if (this.phase !== 'sail' && this.phase !== 'cast') return false;
    const at = { x: this.boat.x + Math.cos(this.boat.heading) * 300, y: this.boat.y + Math.sin(this.boat.heading) * 300, splashId: null };
    const zone = this.h.world.zoneAt(at).id;
    const fish = fishId
      ? (this.h.content.fish.find((f) => f.id === fishId && f.stats) as CatchableFish | undefined)
      : rollFish(this.h.content.fish, zone, false, this.h.rng, this.b);
    if (!fish) return false;
    this.cast = null;
    this.startFight(fish, at);
    return true;
  }

  /** Отладка: поймать рыбу, которая сейчас на крючке. */
  debugCatch(): void {
    if (this.phase === 'reel' && this.fight) this.caught(this.fight);
  }

  /** Отладка: перенести лодку в середину зоны (под нужным углом от острова). */
  debugTeleport(zoneId: string): void {
    const ring = this.h.world.ring(zoneId);
    if (!ring || this.phase === 'ended') return;
    const r = (Math.max(ring.inner, this.h.world.island.r + 400) + ring.outer) / 2;
    const a = Math.atan2(this.boat.y, this.boat.x) || Math.PI / 2;
    this.boat.place(Math.cos(a) * r, Math.sin(a) * r, a);
    this.departed = true;
  }

  /** Отладка: поставить лодку в точку моря (к подводной сцене). */
  debugPlace(x: number, y: number): void {
    if (this.phase === 'ended') return;
    this.boat.place(x, y, Math.PI / 2);
    this.departed = true;
  }

  /** Активные всплески (для сцены). */
  get activeSplashes(): readonly Splash[] {
    return this.splashes.items;
  }
}
