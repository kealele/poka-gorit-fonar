import type { Balance } from '../balance';
import type { FindingDef, HazardShapes, IslandDef, PlaceDef, ZoneDef } from '../content/types';
import { type Circle, closestOnPolygon, dist, hash01, insidePolygon, type Vec } from './geometry';

/**
 * Мир моря (game-concept.md, 5.1–5.6): остров в центре (0, 0) — берег по контуру картинки острова, причал — пирс
 * от схода острова на юг, зоны — кольца вокруг острова
 * (решение автора 2026-12-09), за Туманом — стена тумана. Скалы и обломки расставляются детерминированно
 * (одинаково на всех устройствах и при каждом запуске). Без Phaser: сцена только рисует то, что здесь описано.
 */

export type HazardKind = 'rock' | 'wreck';

export interface Hazard extends Circle {
  id: string;
  kind: HazardKind;
  /** Случайное число препятствия (детерминированное) — из него выбирается вариант картинки. */
  variant: number;
  /** Номер варианта картинки и формы: variant % числа форм вида (сцена берёт картинку с тем же номером). */
  look: number;
  /** Поворот картинки, рад (чтобы одинаковые скалы не выглядели копиями). */
  angle: number;
  /** Круги столкновения в мире — форма варианта, повёрнутая и отмасштабированная как картинка (нет формы — сам круг). */
  parts: readonly Circle[];
}

export interface WorldFinding extends Vec {
  id: string;
}

/** Пирс причала: прямоугольник вдоль оси angle (от берега в море), центр — x, y. */
export interface Pier extends Vec {
  /** Длина вдоль оси и ширина поперёк, px. */
  length: number;
  width: number;
  /** Направление оси от берега в море, рад (π/2 — на юг). */
  angle: number;
}

export interface WorldPlace extends Vec {
  id: string;
  name: string;
}

export interface ZoneRing {
  zone: ZoneDef;
  /** Внутренний и внешний радиус кольца (от центра острова), px. */
  inner: number;
  outer: number;
}

/** Результат столкновения лодки за шаг. */
export interface Contact {
  /** Нормаль от препятствия к лодке. */
  nx: number;
  ny: number;
  /** Скорость лодки вдоль нормали до удара (> 0 — врезалась). */
  impact: number;
  kind: 'island' | 'dock' | 'hazard' | 'edge' | 'locked';
  hazardId?: string;
  /** Точка касания (край корпуса лодки), px мира — для анимации упора. */
  x?: number;
  y?: number;
}

export class World {
  /** Описанный круг острова: центр (0, 0), r — самая дальняя точка берега (для расстановки и быстрых проверок). */
  readonly island: Circle;
  /** Размер картинки острова в мире по длинной стороне, px (сцена масштабирует картинку под него). */
  readonly islandSize: number;
  /** Берег — граница столкновений, px мира (замкнутый многоугольник, снят с картинки острова). */
  readonly shore: readonly Vec[];
  /** Точка причала — конец пирса в море: указатель, зона возвращения, отсчёт зон. */
  readonly dock: Vec;
  readonly pier: Pier;
  readonly rings: readonly ZoneRing[];
  /** Стена тумана: дальше этого радиуса плыть нельзя. */
  readonly edgeRadius: number;
  readonly hazards: readonly Hazard[];
  readonly findings: readonly WorldFinding[];
  readonly places: readonly WorldPlace[];
  private readonly hazardGrid = new Map<string, Hazard[]>();

  constructor(
    private readonly b: Balance,
    zones: readonly ZoneDef[],
    findings: readonly FindingDef[] = [],
    places: readonly PlaceDef[],
    islandDef: IslandDef,
    private readonly hazardShapes: HazardShapes = {},
  ) {
    const w = b.world;
    const size = w.islandSize;
    this.islandSize = size;
    this.shore = islandDef.shore.map(([x, y]) => ({ x: x * size, y: y * size }));
    this.island = { x: 0, y: 0, r: Math.max(...this.shore.map((p) => Math.hypot(p.x, p.y))) };
    // Пирс — от схода острова на юг; его конец в море — точка причала.
    const landing = { x: islandDef.landing[0] * size, y: islandDef.landing[1] * size };
    this.dock = { x: landing.x, y: landing.y + w.pierLength };
    this.pier = { x: landing.x, y: landing.y + w.pierLength / 2, length: w.pierLength, width: w.pierWidth, angle: Math.PI / 2 };
    const start = this.dock.y;
    const speed = b.boat.maxSpeed;
    const ordered = [...zones].sort((a, z) => a.order - z.order);
    const bounds = [start + w.zoneSeconds[0] * speed, start + w.zoneSeconds[1] * speed];
    const outerOf = (i: number): number => bounds[i] ?? (bounds[bounds.length - 1] ?? start) + w.fogWidthSec * speed;
    this.rings = ordered.map((zone, i) => ({ zone, inner: i === 0 ? 0 : outerOf(i - 1), outer: outerOf(i) }));
    this.edgeRadius = this.rings[this.rings.length - 1]?.outer ?? start;
    this.hazards = this.generateHazards();
    for (const h of this.hazards) {
      const k = this.cellKey(h.x, h.y);
      const list = this.hazardGrid.get(k) ?? [];
      list.push(h);
      this.hazardGrid.set(k, list);
    }
    this.findings = findings.map((f, i) => ({ id: f.id, ...this.findingSpot(f, i) }));
    this.places = places.map((p) => ({ id: p.id, name: p.name, ...this.polar(p.angleDeg, p.radiusSec) }));
  }

  // ---------- Зоны ----------

  /** Расстояние от центра острова. */
  radiusOf(p: Vec): number {
    return Math.hypot(p.x - this.island.x, p.y - this.island.y);
  }

  ringAt(p: Vec): ZoneRing {
    const r = this.radiusOf(p);
    return this.rings.find((ring) => r < ring.outer) ?? (this.rings[this.rings.length - 1] as ZoneRing);
  }

  zoneAt(p: Vec): ZoneDef {
    return this.ringAt(p).zone;
  }

  ring(zoneId: string): ZoneRing | undefined {
    return this.rings.find((r) => r.zone.id === zoneId);
  }

  /** Ближайшее именованное место (вторая строка плашки зоны). */
  nearestPlace(p: Vec): WorldPlace | undefined {
    let best: WorldPlace | undefined;
    let bestD = Number.POSITIVE_INFINITY;
    for (const pl of this.places) {
      const d = dist(p, pl);
      if (d < bestD) {
        best = pl;
        bestD = d;
      }
    }
    return best;
  }

  // ---------- Причал ----------

  distanceToDock(p: Vec): number {
    return dist(p, this.dock);
  }

  /** Метры до причала (указатель «Причал 250м»). */
  metersToDock(p: Vec): number {
    return this.distanceToDock(p) / this.b.world.pxPerMeter;
  }

  /** Стартовая точка лодки — у конца пирса, носом от острова; корма не касается пирса. */
  startPose(): { x: number; y: number; heading: number } {
    const stern = Math.max(...this.b.boat.hull.map((c) => c.r - c.along));
    return { x: this.dock.x, y: this.dock.y + stern + 24, heading: Math.PI / 2 };
  }

  // ---------- Препятствия ----------

  /** Препятствия рядом с точкой (по сетке — дёшево при любом размере мира). */
  hazardsNear(p: Vec, radius: number): Hazard[] {
    const cell = this.b.hazards.cell;
    const out: Hazard[] = [];
    const span = Math.ceil(radius / cell) + 1;
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    for (let y = cy - span; y <= cy + span; y++)
      for (let x = cx - span; x <= cx + span; x++) for (const h of this.hazardGrid.get(`${x},${y}`) ?? []) out.push(h);
    return out;
  }

  /** Свободна ли точка (для всплесков и находок): не на острове, не в скале, не за стеной. */
  isOpenWater(p: Vec, margin = 0): boolean {
    if (this.onShore(p, margin)) return false;
    if (this.radiusOf(p) > this.edgeRadius - margin) return false;
    return !this.hazardsNear(p, margin + 200).some((h) => h.parts.some((c) => dist(p, c) < c.r + margin));
  }

  /**
   * Вытолкнуть круг (лодку) из препятствий. pos меняется на месте. maxRadius — граница, дальше которой нельзя
   * (стена тумана или закрытая зона). Возвращает самый сильный контакт за шаг (для анимации упора).
   */
  resolve(pos: Vec, vel: Vec, radius: number, maxRadius: number, limitKind: 'edge' | 'locked'): Contact | null {
    let best: Contact | null = null;
    const keep = (c: Contact) => {
      if (!best || c.impact > best.impact) best = c;
    };
    // Остров — по контуру берега, пирс — прямоугольник; лодка снаружи. Несколько проходов по очереди: во внутренних
    // углах (берег + берег, берег + пирс) одна сторона выталкивает лодку в другую.
    for (let i = 0; i < 8; i++) {
      let touched = this.pushOutShore(pos, vel, radius, (c) => keep({ ...c, kind: 'island' }));
      pushOutBox(pos, vel, this.pier, radius, (c) => {
        touched = true;
        keep({ ...c, kind: 'dock' });
      });
      if (!touched) break;
    }
    // Препятствия — по кругам формы (скала, обломок по силуэту картинки).
    for (const h of this.hazardsNear(pos, radius + 200))
      for (const part of h.parts) pushOut(pos, vel, part, radius, (c) => keep({ ...c, kind: 'hazard', hazardId: h.id }));
    // Внешняя граница — лодка внутри круга.
    const r = this.radiusOf(pos);
    const limit = maxRadius - radius;
    if (r > limit && r > 0) {
      const nx = -(pos.x - this.island.x) / r;
      const ny = -(pos.y - this.island.y) / r;
      const impact = -(vel.x * nx + vel.y * ny);
      pos.x = this.island.x - nx * limit;
      pos.y = this.island.y - ny * limit;
      if (impact > 0) {
        vel.x += impact * nx;
        vel.y += impact * ny;
      }
      keep({ nx, ny, impact: Math.max(0, impact), kind: limitKind });
    }
    return best;
  }

  /** Точка на острове или ближе margin к берегу. */
  onShore(p: Vec, margin = 0): boolean {
    if (dist(p, this.island) > this.island.r + margin) return false;
    return insidePolygon(p, this.shore) || dist(p, closestOnPolygon(p, this.shore)) < margin;
  }

  /** Вытолкнуть круг из острова: к ближайшей точке берега, наружу. Возвращает, был ли контакт. */
  private pushOutShore(pos: Vec, vel: Vec, radius: number, onHit: (c: Omit<Contact, 'kind'>) => void): boolean {
    if (dist(pos, this.island) > this.island.r + radius) return false;
    const inside = insidePolygon(pos, this.shore);
    const q = closestOnPolygon(pos, this.shore);
    const d = dist(pos, q);
    if (!inside && d >= radius) return false;
    let nx: number;
    let ny: number;
    if (d > 1e-6) {
      nx = ((pos.x - q.x) / d) * (inside ? -1 : 1);
      ny = ((pos.y - q.y) / d) * (inside ? -1 : 1);
    } else {
      const r = Math.hypot(pos.x - this.island.x, pos.y - this.island.y) || 1;
      nx = (pos.x - this.island.x) / r;
      ny = (pos.y - this.island.y) / r;
    }
    pos.x = q.x + nx * radius;
    pos.y = q.y + ny * radius;
    const impact = -(vel.x * nx + vel.y * ny);
    if (impact > 0) {
      vel.x += impact * nx;
      vel.y += impact * ny;
    }
    onHit({ nx, ny, impact: Math.max(0, impact) });
    return true;
  }

  // ---------- Генерация ----------

  private cellKey(x: number, y: number): string {
    const c = this.b.hazards.cell;
    return `${Math.floor(x / c)},${Math.floor(y / c)}`;
  }

  private generateHazards(): Hazard[] {
    const hz = this.b.hazards;
    const out: Hazard[] = [];
    // Уже поставленные — по клеткам: новое препятствие не ставится, если налезает на соседнее (порядок обхода
    // постоянный — расстановка одинакова при каждом запуске).
    const placed = new Map<string, Hazard[]>();
    const overlaps = (x: number, y: number, r: number, gx: number, gy: number) => {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          for (const o of placed.get(`${gx + dx},${gy + dy}`) ?? []) if (Math.hypot(o.x - x, o.y - y) < o.r + r + hz.minGap) return true;
      return false;
    };
    const n = Math.ceil(this.edgeRadius / hz.cell);
    for (let gy = -n; gy <= n; gy++) {
      for (let gx = -n; gx <= n; gx++) {
        const x = (gx + 0.15 + hash01(gx, gy, hz.seed) * 0.7) * hz.cell;
        const y = (gy + 0.15 + hash01(gx, gy, hz.seed + 1) * 0.7) * hz.cell;
        const p = { x, y };
        const r0 = this.radiusOf(p);
        if (r0 < hz.clearRadius || dist(p, this.dock) < hz.clearRadius) continue;
        const ringIndex = this.rings.indexOf(this.ringAt(p));
        const chance = hz.chanceByZone[Math.min(ringIndex, hz.chanceByZone.length - 1)] ?? 0;
        if (hash01(gx, gy, hz.seed + 2) >= chance) continue;
        const kind: HazardKind = hash01(gx, gy, hz.seed + 3) < hz.wreckShare ? 'wreck' : 'rock';
        const [lo, hi] = kind === 'rock' ? hz.rockRadius : hz.wreckRadius;
        const r = lo + (hi - lo) * hash01(gx, gy, hz.seed + 4);
        if (r0 + r > this.edgeRadius - 150) continue;
        if (overlaps(x, y, r, gx, gy)) continue;
        const variant = Math.floor(hash01(gx, gy, hz.seed + 5) * 1000);
        const angle = hash01(gx, gy, hz.seed + 6) * Math.PI * 2;
        const shapes = this.hazardShapes[kind] ?? [];
        const look = shapes.length ? variant % shapes.length : variant;
        const parts = shapePartsInWorld(shapes[look], x, y, r * hz.imageScale, angle) ?? [{ x, y, r }];
        const h: Hazard = { id: `h${gx}_${gy}`, kind, x, y, r, variant, look, angle, parts };
        out.push(h);
        const key = `${gx},${gy}`;
        placed.set(key, [...(placed.get(key) ?? []), h]);
      }
    }
    return out;
  }

  /** Точка по полярным координатам: угол (0° — восток, по часовой на экране) и удалённость в секундах хода от причала. */
  private polar(angleDeg: number, radiusSec: number): Vec {
    const r = this.dock.y + radiusSec * this.b.boat.maxSpeed;
    const a = (angleDeg * Math.PI) / 180;
    return { x: this.island.x + Math.cos(a) * r, y: this.island.y + Math.sin(a) * r };
  }

  /** Место находки: в её зоне (или в первой), по хешу от номера; сдвигается, пока не окажется на открытой воде. */
  private findingSpot(f: FindingDef, i: number): Vec {
    const ring = (f.zone && this.ring(f.zone)) || this.rings[0];
    if (!ring) return { ...this.dock };
    const inner = Math.max(ring.inner, this.island.r + 900);
    for (let attempt = 0; attempt < 32; attempt++) {
      const a = hash01(i, attempt, 77) * Math.PI * 2;
      const r = inner + (ring.outer - inner) * (0.2 + 0.6 * hash01(i, attempt, 78));
      const p = { x: this.island.x + Math.cos(a) * r, y: this.island.y + Math.sin(a) * r };
      if (this.isOpenWater(p, 160)) return p;
    }
    return { x: this.island.x, y: this.island.y + inner };
  }
}

/** Круги формы препятствия в мире: доли стороны картинки × side, поворот angle вокруг центра (как у картинки). */
function shapePartsInWorld(
  shape: readonly (readonly [number, number, number])[] | undefined,
  x: number,
  y: number,
  side: number,
  angle: number,
): Circle[] | null {
  if (!shape?.length) return null;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return shape.map(([sx, sy, sr]) => ({
    x: x + (sx * c - sy * s) * side,
    y: y + (sx * s + sy * c) * side,
    r: sr * side,
  }));
}

/** Вытолкнуть круг из прямоугольника (пирс): нормаль — от ближайшей точки прямоугольника к центру круга. */
function pushOutBox(pos: Vec, vel: Vec, box: Pier, radius: number, onHit: (c: Omit<Contact, 'kind'>) => void): void {
  const ax = Math.cos(box.angle);
  const ay = Math.sin(box.angle);
  const dx = pos.x - box.x;
  const dy = pos.y - box.y;
  // Координаты лодки вдоль оси пирса (u) и поперёк (v).
  const u = dx * ax + dy * ay;
  const v = -dx * ay + dy * ax;
  const hu = box.length / 2;
  const hv = box.width / 2;
  if (Math.abs(u) >= hu + radius || Math.abs(v) >= hv + radius) return;
  const cu = Math.max(-hu, Math.min(hu, u));
  const cv = Math.max(-hv, Math.min(hv, v));
  let nu: number;
  let nv: number;
  let pu: number;
  let pv: number;
  const ou = u - cu;
  const ov = v - cv;
  const d = Math.hypot(ou, ov);
  if (d > 1e-6) {
    // Центр снаружи прямоугольника: толкаем от ближайшей точки.
    if (d >= radius) return;
    nu = ou / d;
    nv = ov / d;
    pu = cu + nu * radius;
    pv = cv + nv * radius;
  } else if (hu - Math.abs(u) < hv - Math.abs(v)) {
    // Центр внутри: наружу через ближайшую сторону.
    nu = u >= 0 ? 1 : -1;
    nv = 0;
    pu = nu * (hu + radius);
    pv = v;
  } else {
    nu = 0;
    nv = v >= 0 ? 1 : -1;
    pu = u;
    pv = nv * (hv + radius);
  }
  const nx = nu * ax - nv * ay;
  const ny = nu * ay + nv * ax;
  pos.x = box.x + pu * ax - pv * ay;
  pos.y = box.y + pu * ay + pv * ax;
  const impact = -(vel.x * nx + vel.y * ny);
  if (impact > 0) {
    vel.x += impact * nx;
    vel.y += impact * ny;
  }
  onHit({ nx, ny, impact: Math.max(0, impact) });
}

function pushOut(pos: Vec, vel: Vec, c: Circle, radius: number, onHit: (c: Omit<Contact, 'kind'>) => void): void {
  const dx = pos.x - c.x;
  const dy = pos.y - c.y;
  const d = Math.hypot(dx, dy);
  const min = c.r + radius;
  if (d >= min) return;
  const nx = d > 1e-6 ? dx / d : 0;
  const ny = d > 1e-6 ? dy / d : 1;
  pos.x = c.x + nx * min;
  pos.y = c.y + ny * min;
  const impact = -(vel.x * nx + vel.y * ny);
  if (impact > 0) {
    vel.x += impact * nx;
    vel.y += impact * ny;
  }
  onHit({ nx, ny, impact: Math.max(0, impact) });
}
