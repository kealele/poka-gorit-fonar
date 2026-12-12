/**
 * Форма щупальца — чистая математика (без Phaser): лента вдоль кривой, заданной изгибом по длине.
 * u — место на щупальце (0 — основание, 1 — кончик). Поза: lean — наклон у воды, bend — общий изгиб, tip — насколько
 * закручен кончик; всё в радианах, «+» — в сторону присосок. Из воды щупальце выдвигается кончиком вперёд: точка у
 * поверхности — u0 = 1 − emerge, всё до неё — под водой (прямой хвост за точкой выхода).
 */
export interface TentaclePose {
  lean: number;
  bend: number;
  tip: number;
}

/** С какой доли длины закручивается кончик. */
const TIP_FROM = 0.4;

/** Накопленный изгиб от основания до u. */
function bendAt(p: TentaclePose, u: number): number {
  const v = Math.max(0, (u - TIP_FROM) / (1 - TIP_FROM));
  return p.bend * u + p.tip * v * v;
}

export function mixPose(a: TentaclePose, b: TentaclePose, k: number): TentaclePose {
  return { lean: a.lean + (b.lean - a.lean) * k, bend: a.bend + (b.bend - a.bend) * k, tip: a.tip + (b.tip - a.tip) * k };
}

export interface TentacleState {
  /** Длина, px мира. */
  length: number;
  /** Насколько вышло из воды, 0..1. */
  emerge: number;
  /** Направление, рад, и сторона изгиба (1 — присоски по часовой, −1 — зеркально). */
  dir: number;
  side: 1 | -1;
  pose: TentaclePose;
  /** Волна вдоль щупальца: размах у кончика (рад) и фаза (рад). */
  wave: number;
  phase: number;
}

/** Точки оси относительно точки выхода из воды (0, 0): out[2i], out[2i+1]. */
export function tentacleCurve(out: Float32Array, n: number, s: TentacleState): void {
  const u0 = 1 - s.emerge;
  const k0 = bendAt(s.pose, u0);
  const start = s.dir + s.side * s.pose.lean;
  const angle = (u: number): number => {
    if (u <= u0) return start;
    const w = u - u0;
    return start + s.side * (bendAt(s.pose, u) - k0) + s.wave * w * Math.sin(Math.PI * 2 * 0.9 * u - s.phase);
  };
  // До поверхности хвост прямой, поэтому точка выхода известна точно.
  let x = -Math.cos(start) * u0 * s.length;
  let y = -Math.sin(start) * u0 * s.length;
  out[0] = x;
  out[1] = y;
  const du = 1 / (n - 1);
  for (let i = 1; i < n; i++) {
    // Отрезок, в котором лежит точка выхода, делим на две части — иначе основание «гуляет» при выдвижении.
    const a = (i - 1) * du;
    const b = i * du;
    const cut = Math.min(b, Math.max(a, u0));
    x += Math.cos(start) * (cut - a) * s.length;
    y += Math.sin(start) * (cut - a) * s.length;
    const th = angle((cut + b) / 2);
    x += Math.cos(th) * (b - cut) * s.length;
    y += Math.sin(th) * (b - cut) * s.length;
    out[i * 2] = x;
    out[i * 2 + 1] = y;
  }
}

/**
 * Где поставить щупальце, чтобы в позе захвата его завиток лёг на цель: направление и точка выхода из воды.
 * approach — с какой стороны (рад, от цели к основанию).
 */
export function placeForGrab(
  target: { x: number; y: number },
  approach: number,
  length: number,
  side: 1 | -1,
  grab: TentaclePose,
): { x: number; y: number; dir: number } {
  const n = 48;
  const pts = new Float32Array(n * 2);
  tentacleCurve(pts, n, { length, emerge: 1, dir: 0, side, pose: grab, wave: 0, phase: 0 });
  // Середина завитка — среднее точек последней половины.
  let cx = 0;
  let cy = 0;
  let m = 0;
  for (let i = Math.floor(n * 0.55); i < n; i++) {
    cx += pts[i * 2]!;
    cy += pts[i * 2 + 1]!;
    m++;
  }
  cx /= m;
  cy /= m;
  const dist = Math.hypot(cx, cy);
  return {
    x: target.x + Math.cos(approach) * dist,
    y: target.y + Math.sin(approach) * dist,
    dir: approach + Math.PI - Math.atan2(cy, cx),
  };
}
