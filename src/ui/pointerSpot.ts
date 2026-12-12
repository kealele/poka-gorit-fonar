/**
 * Где стоит указатель на причал (чистая геометрия, без DOM; рисует src/ui/screens/dockPointer.ts).
 * Правила автора 2026-12-12: причал за краем — указатель ходит по эллипсу внутри экрана, с отступом от краёв (к краям
 * не прижимается); стрелка — снаружи, подпись — с внутренней стороны от неё.
 *  - на пути к эллипсу панель, полоса фонаря или нижняя подсказка — указатель останавливается перед ней;
 *  - причал прямо над лодкой — указатель под фонарём; тесно до лодки (телефон) — подпись сбоку от стрелки;
 *  - причал на экране — метка над ним, стрелка вниз.
 * Всё в CSS-пикселях окна; u — px на единицу макета.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SpotInput {
  /** Точка причала на экране (может быть далеко за краем). */
  x: number;
  y: number;
  W: number;
  H: number;
  u: number;
  /** Безопасные отступы экрана (вырез телефона). */
  inset: Box;
  /** Панели у краёв экрана (зона, деньги, кнопки). */
  panels: readonly Box[];
  /** Полоса фонаря целиком (кольцо — по центру). */
  lantern: Box | null;
  /** Нижняя подсказка, если видна. */
  hint: Box | null;
  /** Размер подписи. */
  text: { w: number; h: number };
}

export interface Spot {
  /** Центр стрелки и куда она смотрит, градусы (0 — вправо, 90 — вниз). */
  x: number;
  y: number;
  angle: number;
  /** Центр подписи относительно центра стрелки. */
  tx: number;
  ty: number;
  /** 'on' — причал на экране; иначе — что остановило указатель. Сменилось — место могло скакнуть, переход сгладить. */
  key: string;
}

/** Размеры указателя, px макета. */
export const POINTER = {
  /** Отступ центра стрелки от краёв экрана — доля меньшей стороны экрана. */
  margin: 0.09,
  /** От центра стрелки до кончика ореола (с вытягиванием — DOCK_ARROW.stretch). */
  arrow: 32,
  /** Зазор от стрелки до подписи и до панелей. */
  gap: 6,
  /** Полуширина кольца фонаря и низ полосы света от верха экрана. */
  ring: 80,
  bar: 125,
  /** Запас на границе «под фонарём», чтобы указатель не метался. */
  hold: 20,
  /** От центра экрана до носа или кормы лодки с запасом, px при высоте экрана 900 (масштаб мира). */
  boat: 130,
} as const;

/** Где луч из (0, 0) вдоль d впервые входит в прямоугольник (Infinity — мимо). */
function entry(d: { x: number; y: number }, b: Box): number {
  let t0 = 0;
  let t1 = Number.POSITIVE_INFINITY;
  for (const [v, lo, hi] of [
    [d.x, b.left, b.right],
    [d.y, b.top, b.bottom],
  ] as const) {
    if (Math.abs(v) < 1e-9) {
      if (lo >= 0 || hi <= 0) return Number.POSITIVE_INFINITY;
      continue;
    }
    t0 = Math.max(t0, Math.min(lo / v, hi / v));
    t1 = Math.min(t1, Math.max(lo / v, hi / v));
  }
  return t0 < t1 ? t0 : Number.POSITIVE_INFINITY;
}

export function pointerSpot(i: SpotInput, prev?: Spot): Spot {
  const { W, H, u, text } = i;
  const cx = W / 2;
  const cy = H / 2;
  const arrow = POINTER.arrow * u;
  const gap = POINTER.gap * u;
  const pad = arrow + gap;
  const ring = i.lantern ? POINTER.ring * u : 0;
  const barHalf = i.lantern ? (i.lantern.right - i.lantern.left) / 2 : 0;
  const beside = pad + text.w / 2;

  // Причал на экране: над ним хватает места на метку, и она не лезет на фонарь и подсказку.
  const label = pad * 2 + arrow + text.h;
  const off = Math.abs(i.x - cx);
  let top = i.inset.top;
  if (i.lantern) {
    if (off < ring + text.w / 2 + gap) top = i.lantern.bottom;
    else if (off < barHalf + text.w / 2) top += POINTER.bar * u + gap;
  }
  const floor = (i.hint?.top ?? H - i.inset.bottom) - gap;
  const aside = Math.max(text.w / 2, arrow) + gap;
  if (i.x > i.inset.left + aside && i.x < W - i.inset.right - aside && i.y - label > top && i.y < floor)
    return { x: i.x, y: i.y - pad, angle: 90, tx: 0, ty: -(pad + text.h / 2), key: 'on' };
  // Причал между фонарём и лодкой: метке над ним тесно — стрелка над причалом, подпись сбоку.
  const underY = i.lantern ? i.lantern.bottom + pad : 0;
  if (i.lantern && off < ring + pad && i.y > underY && i.y < cy)
    return { x: i.x, y: Math.max(i.y - pad, underY), angle: 90, tx: beside, ty: 0, key: 'on>' };

  // Луч из центра экрана (лодки) к причалу — до эллипса, вписанного в экран с отступом.
  const dx = i.x - cx;
  const dy = i.y - cy;
  const far = Math.hypot(dx, dy) || 1;
  const d = { x: dx / far, y: dy / far };
  const m = Math.max(POINTER.margin * Math.min(W, H), pad);
  const rx = cx - m - (dx < 0 ? i.inset.left : i.inset.right);
  const ry = cy - m - (dy < 0 ? i.inset.top : i.inset.bottom);
  const reach = Math.min(far, 1 / Math.hypot(d.x / rx, d.y / ry));

  const blocks: [string, Box][] = i.panels.map((p, n) => [`p${n}`, p]);
  if (i.hint) blocks.push(['hint', i.hint]);
  if (i.lantern) {
    const wide = ring + (prev?.key.startsWith('ring') ? POINTER.hold * u : 0);
    blocks.push(['ring', { left: cx - wide, top: 0, right: cx + wide, bottom: i.lantern.bottom }]);
    blocks.push(['bar', { left: i.lantern.left, top: 0, right: i.lantern.right, bottom: i.inset.top + POINTER.bar * u }]);
  }
  /** Как далеко по лучу можно уйти, чтобы ни стрелка, ни подпись (в стороне на tx, ty) ни на что не налезли. */
  const stop = (tx: number, ty: number): { r: number; key: string } => {
    let r = reach;
    let key = 'free';
    for (const [id, b] of blocks) {
      const grow = (hw: number, hh: number, ox: number, oy: number): Box => ({
        left: b.left - hw - ox - cx,
        top: b.top - hh - oy - cy,
        right: b.right + hw - ox - cx,
        bottom: b.bottom + hh - oy - cy,
      });
      const at = Math.min(entry(d, grow(pad, pad, 0, 0)), entry(d, grow(text.w / 2 + gap, text.h / 2 + gap, tx, ty)));
      if (at < r) {
        r = at;
        key = id;
      }
    }
    return { r, key };
  };
  // Подпись — с внутренней стороны, на том же луче: вплотную к стрелке при любом наклоне.
  const back = pad + (Math.abs(d.x) * text.w + Math.abs(d.y) * text.h) / 2;
  let tx = -d.x * back;
  let ty = -d.y * back;
  let { r, key } = stop(tx, ty);
  const boat = (POINTER.boat * H) / 900;
  if (key === 'ring' && Math.abs(d.y * r + ty) < boat + text.h / 2) {
    // До лодки тесно — подпись сбоку.
    tx = beside;
    ty = 0;
    ({ r, key } = stop(tx, ty));
    key += '>';
  }
  return { x: cx + d.x * r, y: cy + d.y * r, angle: (Math.atan2(dy, dx) * 180) / Math.PI, tx, ty, key };
}
