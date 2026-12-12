import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { BALANCE } from '../src/core/balance';
import { Boat } from '../src/core/boat/boat';
import { type CatchableFish, planBite, rollFish } from '../src/core/fishing/catch';
import type { GameEventType } from '../src/core/gameEvents';
import { fitPath } from '../src/core/gesture/contour';
import { GameModel } from '../src/core/model/game';
import { Fight } from '../src/core/reel/fight';
import { mulberry32 } from '../src/core/util/rng';
import { closestOnPolygon, dist, insidePolygon } from '../src/core/world/geometry';
import { World } from '../src/core/world/world';
import { testDeps } from './helpers';

const world = () => new World(BALANCE, CONTENT.zones, CONTENT.findings, CONTENT.places, CONTENT.island, CONTENT.hazardShapes);

/** Модель на настоящем контенте: Мелководье открыто, остальные зоны закрыты (улучшений пока нет). */
function makeModel(seed = 1) {
  const m = new GameModel(testDeps(seed), CONTENT, BALANCE);
  const events: { type: GameEventType; payload: unknown }[] = [];
  m.events.onAny((type, payload) => events.push({ type, payload }));
  return { m, events, types: () => events.map((e) => e.type) };
}

/** Прогнать время небольшими шагами. */
function run(m: GameModel, ms: number, step = 50): void {
  for (let t = 0; t < ms; t += step) m.update(step);
}

/** Идеальный штрих по контуру: точки контура с временем — быстро. */
function perfectStroke(contour: { x: number; y: number }[], ms = 200) {
  return contour.map((p, i) => ({ x: p.x, y: p.y, t: (i / (contour.length - 1)) * ms }));
}

describe('Мир моря', () => {
  it('остров в центре, причал к югу, зоны — кольца по времени хода (~40 с / ~90 с), за Туманом стена', () => {
    const w = world();
    expect(w.island).toMatchObject({ x: 0, y: 0 });
    expect(Math.abs(w.dock.x)).toBeLessThan(20);
    expect(w.dock.y).toBeGreaterThan(w.island.r);
    // Остров — по картинке: размер из баланса, берег вписан в картинку.
    expect(w.islandSize).toBe(BALANCE.world.islandSize);
    expect(w.island.r).toBeLessThanOrEqual((w.islandSize / 2) * Math.SQRT2);
    expect(w.rings.map((r) => r.zone.id)).toEqual(['shallows', 'big-water', 'fog']);
    const v = BALANCE.boat.maxSpeed;
    expect(w.rings[0]?.outer).toBeCloseTo(w.dock.y + BALANCE.world.zoneSeconds[0] * v);
    expect(w.rings[1]?.outer).toBeCloseTo(w.dock.y + BALANCE.world.zoneSeconds[1] * v);
    expect(w.edgeRadius).toBeGreaterThan(w.rings[1]?.outer ?? 0);
    expect(w.zoneAt(w.dock).id).toBe('shallows');
    expect(w.zoneAt({ x: 0, y: (w.rings[1]?.inner ?? 0) + 10 }).id).toBe('big-water');
  });

  it('скалы и обломки: одинаковые при каждом запуске, не у причала и не за стеной; в Мелководье реже', () => {
    const a = world().hazards;
    const b = world().hazards;
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(20);
    const w = world();
    for (const h of a) {
      expect(w.radiusOf(h)).toBeGreaterThanOrEqual(BALANCE.hazards.clearRadius);
      expect(w.radiusOf(h) + h.r).toBeLessThan(w.edgeRadius);
    }
    const density = (zone: string) => {
      const ring = w.ring(zone)!;
      const area = Math.PI * (ring.outer ** 2 - ring.inner ** 2);
      return a.filter((h) => w.zoneAt(h).id === zone).length / area;
    };
    expect(density('shallows')).toBeLessThan(density('fog'));
  });

  it('препятствия не налезают друг на друга; скалы — в диапазоне радиусов баланса', () => {
    const w = world();
    const hz = BALANCE.hazards;
    for (const h of w.hazards) {
      if (h.kind === 'rock') {
        expect(h.r).toBeGreaterThanOrEqual(hz.rockRadius[0]);
        expect(h.r).toBeLessThanOrEqual(hz.rockRadius[1]);
      }
      for (const o of w.hazardsNear(h, 600)) if (o !== h) expect(dist(o, h)).toBeGreaterThanOrEqual(o.r + h.r + hz.minGap - 0.01);
    }
  });

  it('находки лежат на открытой воде в своих зонах; места именованы', () => {
    const w = world();
    expect(w.findings).toHaveLength(CONTENT.findings.length);
    for (const f of w.findings) {
      const def = CONTENT.findings.find((d) => d.id === f.id)!;
      expect(w.isOpenWater(f, 100)).toBe(true);
      expect(w.zoneAt(f).id).toBe(def.zone);
    }
    expect(w.nearestPlace(w.dock)?.id).toBe('dock-waters');
  });

  it('причал — пирс от берега в море: лодка упирается в бок и в конец, стартует у конца пирса', () => {
    const w = world();
    const r = BALANCE.boat.radius;
    // Пирс начинается у схода острова (на берегу) и заканчивается точкой причала.
    const landing = { x: w.pier.x, y: w.pier.y - w.pier.length / 2 };
    expect(landing.y).toBeCloseTo(CONTENT.island.landing[1] * w.islandSize);
    expect(dist(landing, closestOnPolygon(landing, w.shore))).toBeLessThan(10);
    expect(w.pier.y + w.pier.length / 2).toBeCloseTo(w.dock.y);
    // Сбоку: лодка вплотную к борту пирса выталкивается наружу, скорость внутрь гасится.
    const side = { x: w.pier.x + w.pier.width / 2 + r - 10, y: w.pier.y + 100 };
    const vel = { x: -120, y: 0 };
    const hit = w.resolve(side, vel, r, w.edgeRadius, 'edge');
    expect(hit?.kind).toBe('dock');
    expect(side.x).toBeCloseTo(w.pier.x + w.pier.width / 2 + r);
    expect(vel.x).toBeCloseTo(0);
    // С конца в море.
    const tip = { x: w.dock.x, y: w.dock.y + r - 5 };
    expect(w.resolve(tip, { x: 0, y: -100 }, r, w.edgeRadius, 'edge')?.kind).toBe('dock');
    expect(tip.y).toBeCloseTo(w.dock.y + r);
    // Внутри пирса — наружу через ближайшую сторону.
    const inside = { x: w.pier.x + 20, y: w.pier.y + 100 };
    w.resolve(inside, { x: 0, y: 0 }, r, w.edgeRadius, 'edge');
    expect(inside.x).toBeCloseTo(w.pier.x + w.pier.width / 2 + r);
    // Старт — у конца пирса, без столкновения всем корпусом (корма не в пирсе).
    const start = w.startPose();
    const startBoat = new Boat(BALANCE);
    startBoat.place(start.x, start.y, start.heading);
    for (const c of startBoat.hullCircles()) expect(w.resolve({ x: c.x, y: c.y }, { x: 0, y: 0 }, c.r, w.edgeRadius, 'edge')).toBeNull();
    expect(dist(start, w.dock)).toBeLessThan(BALANCE.world.dockRadius);
  });

  it('метры до причала', () => {
    const w = world();
    expect(w.metersToDock({ x: w.dock.x, y: w.dock.y + 250 * BALANCE.world.pxPerMeter })).toBeCloseTo(250);
  });
});

describe('Лодка', () => {
  const opts = (w: World) => ({ brake: false, maxRadius: w.edgeRadius, limitKind: 'edge' as const, softBand: 0 });
  type HazardT = World['hazards'][number];
  /** Насколько корпус лодки зашёл в форму препятствия, px (≤ 0 — не зашёл). */
  const depth = (boat: Boat, h: HazardT) => Math.max(...boat.hullCircles().flatMap((c) => h.parts.map((p) => p.r + c.r - dist(c, p))));
  /** Зазор между корпусом и формой препятствия, px. */
  const gap = (boat: Boat, h: HazardT) => -depth(boat, h);

  it('разгоняется с инерцией, без ввода скользит и тормозит, поворачивает носом по курсу', () => {
    const w = world();
    const boat = new Boat(BALANCE);
    boat.place(0, 3000, Math.PI / 2);
    boat.step(0.1, { x: 1, y: 0 }, w, opts(w));
    expect(boat.speed).toBeGreaterThan(0);
    expect(boat.speed).toBeLessThan(BALANCE.boat.maxSpeed * 0.5);
    for (let i = 0; i < 60; i++) boat.step(0.05, { x: 1, y: 0 }, w, opts(w));
    expect(boat.speed).toBeGreaterThan(BALANCE.boat.maxSpeed * 0.9);
    expect(Math.abs(boat.heading)).toBeLessThan(0.05);
    const v = boat.speed;
    boat.step(0.2, { x: 0, y: 0 }, w, opts(w));
    expect(boat.speed).toBeLessThan(v);
    expect(boat.speed).toBeGreaterThan(v * 0.5);
  });

  it('упирается в остров и скалу без урона: выталкивается и скользит вдоль', () => {
    const w = world();
    const boat = new Boat(BALANCE);
    boat.place(0, -(w.island.r + 200), Math.PI / 2);
    let hit = 0;
    for (let i = 0; i < 80; i++) {
      const c = boat.step(0.05, { x: 0.3, y: 1 }, w, opts(w));
      if (c && c.kind === 'island') hit = Math.max(hit, c.impact);
    }
    expect(hit).toBeGreaterThan(0);
    // Остановилась у нарисованного берега: весь корпус на воде.
    expect(insidePolygon(boat, w.shore)).toBe(false);
    for (const c of boat.hullCircles()) expect(dist(c, closestOnPolygon(c, w.shore))).toBeGreaterThanOrEqual(c.r - 0.5);
    expect(dist(boat, w.island)).toBeLessThan(w.island.r + 200);

    const rock = w.hazards[0]!;
    boat.place(rock.x - rock.r - 200, rock.y, 0);
    for (let i = 0; i < 60; i++) boat.step(0.05, { x: 1, y: 0 }, w, opts(w));
    expect(depth(boat, rock)).toBeLessThan(0.5);
  });

  it('столкновение по корпусу и по форме препятствия: нос и борт не заходят ни в скалу, ни в обломок', () => {
    const w = world();
    for (const kind of ['rock', 'wreck'] as const) {
      // Отдельно стоящее препятствие (соседи не мешают подойти), по возможности — из нескольких кругов.
      const alone = w.hazards.filter((z) => z.kind === kind && w.hazards.every((o) => o === z || dist(o, z) > 900));
      const h = alone.find((z) => z.parts.length > 1) ?? alone[0]!;
      // Носом: лодка доходит до препятствия вплотную (нос касается формы), не заходя в него; дальше скользит вдоль.
      const boat = new Boat(BALANCE);
      boat.place(h.x - h.r * 1.2 - 320, h.y, 0);
      let closest = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 100; i++) {
        boat.step(0.05, { x: 1, y: 0 }, w, opts(w));
        expect(depth(boat, h)).toBeLessThan(1);
        closest = Math.min(closest, gap(boat, h));
      }
      expect(closest).toBeLessThan(3);
      // Со всех сторон и бортом: ни один круг корпуса не в форме препятствия.
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        boat.place(h.x - Math.cos(a) * (h.r * 1.2 + 260), h.y - Math.sin(a) * (h.r * 1.2 + 260), a + Math.PI / 3);
        for (let i = 0; i < 60; i++) {
          boat.step(0.05, { x: Math.cos(a), y: Math.sin(a) }, w, opts(w));
          expect(depth(boat, h)).toBeLessThan(1);
        }
      }
    }
  });

  it('форма препятствия — в масштабе и повороте картинки; вытянутый обломок длиннее, чем широк', () => {
    const w = world();
    const side = (h: (typeof w.hazards)[number]) => h.r * BALANCE.hazards.imageScale;
    for (const h of w.hazards) {
      expect(h.parts.length).toBeGreaterThan(0);
      // Все круги формы — внутри квадрата картинки (с запасом на поворот).
      for (const c of h.parts) expect(dist(c, h) + c.r).toBeLessThanOrEqual((side(h) / 2) * Math.SQRT2 + 0.01);
    }
    // Вариант = номер формы: у одинакового варианта — одинаковое число кругов.
    const byLook = new Map<string, number>();
    for (const h of w.hazards) {
      const key = `${h.kind}${h.look}`;
      const n = byLook.get(key) ?? h.parts.length;
      expect(h.parts.length).toBe(n);
      byLook.set(key, n);
    }
  });

  it('берег по контуру картинки: с любой стороны лодка не заезжает на сушу; суша — не открытая вода', () => {
    const w = world();
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const boat = new Boat(BALANCE);
      boat.place(Math.cos(a) * (w.island.r + 300), Math.sin(a) * (w.island.r + 300), a + Math.PI);
      for (let i = 0; i < 200; i++) {
        boat.step(0.05, { x: -Math.cos(a), y: -Math.sin(a) }, w, opts(w));
        for (const c of boat.hullCircles()) expect(insidePolygon(c, w.shore)).toBe(false);
      }
      for (const c of boat.hullCircles()) expect(dist(c, closestOnPolygon(c, w.shore))).toBeGreaterThanOrEqual(c.r - 0.5);
    }
    // Мыс далеко от центра (дальше старого круга) — суша; вода рядом с ним — открыта.
    const far = w.shore.reduce((m, p) => (Math.hypot(p.x, p.y) > Math.hypot(m.x, m.y) ? p : m));
    const inward = { x: far.x * 0.95, y: far.y * 0.95 };
    expect(w.isOpenWater(inward)).toBe(false);
    expect(w.isOpenWater({ x: far.x * 1.2, y: far.y * 1.2 })).toBe(true);
  });

  it('закрытая зона: мягко тормозит у границы и не пересекает её', () => {
    const w = world();
    const limit = w.rings[1]!.inner;
    const boat = new Boat(BALANCE);
    boat.place(0, limit - 900, Math.PI / 2);
    for (let i = 0; i < 400; i++)
      boat.step(0.05, { x: 0, y: 1 }, w, { brake: false, maxRadius: limit, limitKind: 'locked', softBand: BALANCE.world.lockedSoftBand });
    expect(w.radiusOf(boat)).toBeLessThanOrEqual(limit - BALANCE.boat.radius + 0.01);
    expect(w.zoneAt(boat).id).toBe('shallows');
  });
});

describe('Баланс вываживания (временные числа, решение автора 2026-12-11)', () => {
  /** Сколько хороших фигур (результат referenceResult) нужно стартовой удочкой. */
  const figuresFor = (hp: number) => Math.ceil(hp / (BALANCE.rod.baseDamage * BALANCE.reel.referenceResult) - 1e-9);
  const zoneCounts = (zone: string) => CONTENT.fish.filter((f) => f.stats?.zone === zone).map((f) => figuresFor(f.stats!.hp));

  it('Мелководье: от 2 до 10 фигур, в среднем на 4+ больше прежних ~3,5; у части рыб хватает двух', () => {
    const c = zoneCounts('shallows');
    expect(Math.min(...c)).toBe(2);
    expect(Math.max(...c)).toBe(10);
    expect(c.filter((n) => n >= 8).length).toBeGreaterThanOrEqual(3);
    expect(c.reduce((a, b) => a + b, 0) / c.length).toBeGreaterThanOrEqual(3.5 + 4);
  });

  it('дальние зоны сложнее, время на вываживание растёт с числом фигур (≥ 2 с на фигуру)', () => {
    const avg = (z: string) => zoneCounts(z).reduce((a, b) => a + b, 0) / 10;
    expect(avg('big-water')).toBeGreaterThan(avg('shallows'));
    expect(avg('fog')).toBeGreaterThan(avg('big-water'));
    for (const f of CONTENT.fish) expect(f.stats!.reelTimeSec).toBeGreaterThanOrEqual(figuresFor(f.stats!.hp) * 2);
  });
});

describe('Улов и поклёвка', () => {
  it('рыба — из зоны заброса; всплеск повышает долю редких', () => {
    const rng = mulberry32(7);
    const count = (inSplash: boolean) => {
      let rare = 0;
      for (let i = 0; i < 4000; i++) {
        const f = rollFish(CONTENT.fish, 'shallows', inSplash, rng, BALANCE)!;
        expect(f.stats.zone).toBe('shallows');
        if (f.stats.rarity === 'rare' || f.stats.rarity === 'legendary') rare++;
      }
      return rare;
    };
    expect(count(true)).toBeGreaterThan(count(false) * 1.4);
    expect(rollFish(CONTENT.fish, 'nowhere', false, rng, BALANCE)).toBeNull();
  });

  it('во всплеске клюёт всегда и быстрее; в открытой воде дольше и не всегда', () => {
    const rng = mulberry32(3);
    let openBites = 0;
    for (let i = 0; i < 2000; i++) {
      const s = planBite(true, rng, BALANCE);
      expect(s.bites).toBe(true);
      expect(s.delayMs).toBeLessThanOrEqual(BALANCE.bite.splash.delaySec[1] * 1000);
      const o = planBite(false, rng, BALANCE);
      expect(o.delayMs).toBeGreaterThanOrEqual(BALANCE.bite.open.delaySec[0] * 1000);
      if (o.bites) openBites++;
    }
    expect(openBites / 2000).toBeCloseTo(BALANCE.bite.open.chance, 1);
  });
});

describe('Вываживание', () => {
  const herring = CONTENT.fish.find((f) => f.id === 'herring') as CatchableFish;
  const figures = new Map(CONTENT.figures.map((f) => [f.id, f]));
  const rect = { x: 0, y: 0, width: 600, height: 400 };

  it('точная быстрая фигура — зелёный, урон = урон удочки × результат; HP 0 → поймана', () => {
    const f = new Fight(herring, figures, mulberry32(1), BALANCE, null);
    let caught = false;
    for (let i = 0; i < 20 && !caught; i++) {
      const contour = fitPath(f.figure.path, rect);
      const r = f.strike(perfectStroke(contour, f.figure.speed.fastMs), contour, 30);
      expect(r.grade).toBe('green');
      expect(r.damage).toBeCloseTo(30 * (r.score.counted ? r.score.result : 0));
      caught = r.caught;
    }
    expect(caught).toBe(true);
    expect(f.hpFraction).toBe(0);
  });

  it('ниже порога точности — промах, урона нет, сразу новая фигура', () => {
    const f = new Fight(herring, figures, mulberry32(2), BALANCE, null);
    const before = f.figureId;
    const contour = fitPath(f.figure.path, rect);
    const far = contour.map((p) => ({ x: p.x + 1000, y: p.y, t: 0 }));
    const r = f.strike(far, contour, 30);
    expect(r.grade).toBe('miss');
    expect(r.damage).toBe(0);
    expect(f.hp).toBe(f.hpMax);
    expect(f.figureId).not.toBe(before);
  });

  it('промах наказывается: рыба восстанавливает HP на одну фигуру (не выше максимума) — перебор фигур не выгоден', () => {
    const pike = CONTENT.fish.find((x) => x.id === 'pike') as CatchableFish;
    const f = new Fight(pike, figures, mulberry32(3), BALANCE, null);
    const oneFigure = 30 * BALANCE.reel.referenceResult * BALANCE.reel.missHealFigures;
    let contour = fitPath(f.figure.path, rect);
    f.strike(perfectStroke(contour, f.figure.speed.fastMs), contour, 30);
    contour = fitPath(f.figure.path, rect);
    f.strike(perfectStroke(contour, f.figure.speed.fastMs), contour, 30);
    const hurt = f.hp;
    contour = fitPath(f.figure.path, rect);
    const r = f.strike(
      contour.map((p) => ({ x: p.x + 1000, y: p.y, t: 0 })),
      contour,
      30,
    );
    expect(r.grade).toBe('miss');
    expect(r.healed).toBeCloseTo(oneFigure);
    expect(f.hp).toBeCloseTo(hurt + oneFigure);
  });

  it('модель сообщает о восстановлении рыбы после промаха (для анимации)', () => {
    const { m, events } = makeModel();
    m.startNight();
    m.sea.debugTeleport('shallows');
    m.sea.debugBite('pike');
    const f = m.sea.fight!;
    let contour = fitPath(f.figure.path, { x: 0, y: 0, width: 600, height: 400 });
    m.sea.submitStroke(perfectStroke(contour, 100), contour);
    contour = fitPath(f.figure.path, { x: 0, y: 0, width: 600, height: 400 });
    m.sea.submitStroke(
      contour.map((p) => ({ x: p.x + 1000, y: p.y, t: 0 })),
      contour,
    );
    expect(events.some((e) => e.type === 'fish:recovered')).toBe(true);
  });

  it('медленный штрих снижает цвет: красный при результате ниже 65%', () => {
    const f = new Fight(herring, figures, mulberry32(4), BALANCE, null);
    const contour = fitPath(f.figure.path, rect);
    // Чуть мимо контура (точность ~0.85) и очень медленно (×0.7) → результат ~0.6.
    const off = contour.map((p, i) => ({ x: p.x + 22, y: p.y, t: (i / (contour.length - 1)) * 10_000 }));
    const r = f.strike(off, contour, 30);
    expect(r.score.counted).toBe(true);
    expect(r.grade).toBe('red');
  });

  it('таймер идёт сразу: время вышло — срыв', () => {
    const f = new Fight(herring, figures, mulberry32(1), BALANCE, null);
    expect(f.update(f.totalMs - 1)).toBe(false);
    expect(f.update(2)).toBe(true);
  });
});

describe('Ночь в море', () => {
  it('старт у причала; возвращение к причалу засчитывается только после отплытия', () => {
    const { m, types } = makeModel();
    m.startNight();
    expect(m.sea.phase).toBe('sail');
    run(m, 1000);
    expect(m.sea.phase).toBe('sail');
    // Отплыть на юг.
    m.setMove(0, 1);
    run(m, 4000);
    expect(types()).toContain('night:departed');
    // Вернуться.
    m.setMove(0, -1);
    run(m, 8000);
    expect(m.sea.phase).toBe('ended');
    expect(m.sea.summary?.reason).toBe('returned');
    expect(types()).toContain('night:ended');
  });

  it('заброс: далеко нельзя; полёт → приводнение → поклёвка во всплеске → вываживание', () => {
    const { m, types } = makeModel(5);
    m.startNight();
    m.sea.debugTeleport('shallows');
    const boat = m.sea.boat;
    expect(m.sea.castAt(boat.x + BALANCE.cast.rangePx + 50, boat.y)).toBe(false);
    // Положим всплеск прямо перед лодкой, чтобы проверить «во всплеск».
    run(m, 100);
    const s = m.sea.splashes.items[0]!;
    m.sea.boat.place(s.x - 300, s.y, 0);
    expect(m.sea.castAt(s.x, s.y)).toBe(true);
    expect(m.sea.phase).toBe('cast');
    run(m, BALANCE.cast.flightMsBase + 300 * BALANCE.cast.flightMsPerPx + 100);
    expect(types()).toContain('cast:landed');
    run(m, BALANCE.bite.splash.delaySec[1] * 1000 + 100);
    expect(m.sea.phase).toBe('reel');
    expect(types()).toContain('fish:bite');
    expect(types()).toContain('reel:figure');
  });

  it('движение лодки сматывает леску (отмена заброса)', () => {
    const { m, types } = makeModel();
    m.startNight();
    m.sea.debugTeleport('shallows');
    const b = m.sea.boat;
    expect(m.sea.castAt(b.x + 300, b.y)).toBe(true);
    m.setMove(1, 0);
    m.update(50);
    expect(m.sea.phase).toBe('sail');
    expect(types()).toContain('cast:cancelled');
  });

  it('поймал → окно улова → «Забрать» кладёт в трюм; нет места — рыба в руке, «Отпустить» её', () => {
    const { m, types } = makeModel();
    m.startNight();
    m.sea.debugTeleport('shallows');
    expect(m.sea.debugBite('sturgeon')).toBe(true);
    m.sea.debugCatch();
    expect(m.sea.phase).toBe('loot');
    expect(m.sea.loot?.fish.fishId).toBe('sturgeon');
    expect(m.sea.takeLoot()).toBe(true);
    expect(m.hold.items).toHaveLength(1);
    expect(m.sea.phase).toBe('sail');
    // Забить трюм осетрами (2×4) до отказа.
    for (let i = 0; i < 10; i++) {
      m.sea.debugBite('sturgeon');
      m.sea.debugCatch();
      m.sea.takeLoot();
      if (m.sea.loot?.stage === 'hand') break;
    }
    expect(m.sea.loot?.stage).toBe('hand');
    expect(m.sea.handFits()).toBe(false);
    // Выбросить одну рыбу — место появилось.
    m.hold.remove(m.hold.items[0]!.uid);
    expect(m.sea.handFits()).toBe(true);
    expect(m.sea.autoPlaceHand()).toBe(true);
    expect(m.sea.phase).toBe('sail');
    expect(types()).toContain('loot:taken');
  });

  it('удар по рыбе снимает HP событием fish:hit, поимка — fish:caught с ценой', () => {
    const { m, events } = makeModel();
    m.startNight();
    m.sea.debugTeleport('shallows');
    m.sea.debugBite('herring');
    const f = m.sea.fight!;
    for (let i = 0; i < 10 && m.sea.phase === 'reel'; i++) {
      const contour = fitPath(f.figure.path, { x: 0, y: 0, width: 600, height: 400 });
      m.sea.submitStroke(perfectStroke(contour, 100), contour);
    }
    expect(m.sea.phase).toBe('loot');
    const hits = events.filter((e) => e.type === 'fish:hit');
    expect(hits.length).toBeGreaterThan(0);
    const caught = events.find((e) => e.type === 'fish:caught')?.payload as { price: number };
    expect(caught.price).toBeGreaterThan(0);
  });

  it('свет погас: бой прерывается, «шанс успеть»; не успел — щупальца, улов ночи потерян', () => {
    const { m, types } = makeModel();
    m.startNight();
    m.sea.debugTeleport('shallows');
    m.sea.debugBite('herring');
    m.sea.debugCatch();
    m.sea.takeLoot();
    expect(m.hold.items).toHaveLength(1);
    m.sea.debugBite('herring');
    m.lantern.setFraction(0.0001);
    run(m, 200);
    expect(types()).toContain('lantern:out');
    expect(types()).toContain('fish:escaped');
    expect(m.sea.dark).toBe(true);
    run(m, BALANCE.lantern.graceSec * 1000 + 200);
    expect(types()).toContain('darkness:taken');
    expect(m.sea.summary).toEqual({ reason: 'lost', fishCount: 1, value: expect.any(Number) });
    expect(m.hold.items).toHaveLength(0);
  });

  it('свет погас у самого причала — успел: ночь окончена, улов цел', () => {
    const { m } = makeModel();
    m.startNight();
    m.setMove(0, 1);
    run(m, 4000);
    m.setMove(0, 0);
    m.sea.debugBite('herring');
    m.sea.debugCatch();
    m.sea.takeLoot();
    m.lantern.setFraction(0.0001);
    m.setMove(0, -1);
    run(m, BALANCE.lantern.graceSec * 1000);
    expect(m.sea.summary?.reason).toBe('returned');
    expect(m.hold.items).toHaveLength(1);
  });

  it('трюм сохраняется между запусками (до продажи в деревне)', () => {
    const deps = testDeps(9);
    const m = new GameModel(deps, CONTENT, BALANCE);
    m.startNight();
    m.sea.debugBite('pike');
    m.sea.debugCatch();
    m.sea.takeLoot();
    const again = new GameModel(deps, CONTENT, BALANCE);
    expect(again.hold.items.map((i) => i.fishId)).toEqual(['pike']);
  });

  it('находка: подплыл — подобрал, попала в коллекцию один раз', () => {
    const { m, events } = makeModel();
    m.startNight();
    const f = m.world.findings[0]!;
    m.debugUnlockAll = true;
    m.sea.boat.place(f.x - 400, f.y, 0);
    m.setMove(1, 0);
    run(m, 3000);
    expect(m.hasFinding(f.id)).toBe(true);
    expect(events.filter((e) => e.type === 'finding:picked')).toHaveLength(1);
  });

  it('закрытая зона: событие подсказки один раз за подход', () => {
    const { m, events } = makeModel();
    m.startNight();
    const limit = m.world.rings[1]!.inner;
    m.sea.boat.place(0, limit - 700, Math.PI / 2);
    m.sea.departed = true;
    m.setMove(0, 1);
    run(m, 10_000);
    expect(events.filter((e) => e.type === 'zone:blocked')).toEqual([{ type: 'zone:blocked', payload: { zoneId: 'big-water' } }]);
    expect(m.world.zoneAt(m.sea.boat).id).toBe('shallows');
  });

  it('у причала рыбных мест нет: до края ближайшего — не меньше 10 с полного хода', () => {
    const min = BALANCE.splashes.minDockSec * BALANCE.boat.maxSpeed;
    expect(BALANCE.splashes.minDockSec).toBeGreaterThanOrEqual(10);
    for (const seed of [1, 2, 3, 4]) {
      const { m } = makeModel(seed);
      m.startNight();
      let seen = 0;
      // Стоим у причала, потом плывём в море.
      for (let t = 0; t < 25000; t += 50) {
        m.setMove(0, t < 5000 ? 0 : 1);
        m.update(50);
        for (const s of m.sea.splashes.items) {
          expect(m.world.distanceToDock(s) - s.r).toBeGreaterThanOrEqual(min);
          seen++;
        }
      }
      expect(seen).toBeGreaterThan(0);
    }
  });

  it('всплески появляются вокруг лодки в открытых зонах и исчезают со временем', () => {
    const { m } = makeModel(3);
    m.startNight();
    m.sea.debugTeleport('shallows');
    run(m, 3000);
    // Копия: список живой, новые всплески дописываются в него же.
    const items = [...m.sea.splashes.items];
    expect(items.length).toBeGreaterThan(2);
    for (const s of items) expect(m.isZoneUnlocked(s.zoneId)).toBe(true);
    run(m, BALANCE.splashes.lifetimeSec[1] * 1000 + 500, 250);
    expect(m.sea.splashes.items.every((s) => !items.some((o) => o.id === s.id))).toBe(true);
  });
});
