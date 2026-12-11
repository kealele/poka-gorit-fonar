"""Снять с картинок препятствий (скалы, обломки) форму для столкновений → src/content/hazardShapes.ts.

Форма — несколько кругов, вписанных в силуэт: сначала самый крупный круг, который помещается в картинку, затем
следующий по величине в ещё не закрытой части — пока круги не закроют ≈ 88 % силуэта или не станут слишком мелкими.
Тонкое (верёвки, сеть, щепки) в круги не попадает: в нём не помещается крупный круг.
Координаты — доли стороны квадратной картинки, центр картинки — (0, 0); в мире × (r препятствия × imageScale).

Пример (порядок файлов = варианты 1…N, как в реестре):
  python scripts/make-hazard-shapes.py src/content/hazardShapes.ts \
    rock=assets/world/rocks/rock{1..6}.webp wreck=assets/world/wrecks/wreck{1..6}.webp
"""
import argparse
import glob
import math

import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('dst')
p.add_argument('kinds', nargs='+', help='вид=файлы (glob или фигурные скобки уже раскрыты оболочкой)')
p.add_argument('--grid', type=int, default=128, help='разрешение сетки поиска кругов')
p.add_argument('--cover', type=float, default=0.88, help='какую долю силуэта закрыть')
p.add_argument('--min-r', type=float, default=0.06, help='мельче этого (доля стороны) круги не добавляются')
p.add_argument('--max-circles', type=int, default=6)
p.add_argument('--grow', type=float, default=1.08, help='насколько раздуть вписанный круг к краю силуэта')
p.add_argument('--close', type=int, default=6, help='закрыть щели уже этого (px сетки) между частями объекта')
a = p.parse_args()

# Разобрать «вид=файл файл …»: оболочка раскрывает {1..6} в отдельные аргументы после первого.
kinds: dict[str, list[str]] = {}
cur = None
for arg in a.kinds:
    if '=' in arg:
        # «вид=файл»; оболочка повторяет «вид=» у каждого файла из {1..6} — складываем в один вид по порядку.
        cur, first = arg.split('=', 1)
        kinds.setdefault(cur, []).extend(sorted(glob.glob(first)) if any(c in first for c in '*?[') else [first])
    elif cur:
        kinds[cur].append(arg)

G = a.grid


def dilate(m: np.ndarray, k: int) -> np.ndarray:
    for _ in range(k):
        n = m.copy()
        n[1:] |= m[:-1]
        n[:-1] |= m[1:]
        n[:, 1:] |= m[:, :-1]
        n[:, :-1] |= m[:, 1:]
        m = n
    return m


def erode(m: np.ndarray, k: int) -> np.ndarray:
    return ~dilate(~m, k)


def close_mask(m: np.ndarray, k: int) -> np.ndarray:
    """Закрыть щели уже 2k (расширить и сузить обратно) — с полями, чтобы у края картинки маска не прилипала к нему."""
    pad = np.pad(m, k + 1)
    return (erode(dilate(pad, k), k) | pad)[k + 1 : -k - 1, k + 1 : -k - 1]


def chamfer(mask: np.ndarray) -> np.ndarray:
    """Расстояние до ближайшего пикселя вне силуэта (двухпроходная фаска 3-4, в пикселях сетки)."""
    big = 10**6
    d = np.where(mask, big, 0).astype(np.int64)
    h, w = d.shape
    for y in range(h):
        for x in range(w):
            if d[y, x]:
                v = d[y, x]
                if x > 0:
                    v = min(v, d[y, x - 1] + 3)
                if y > 0:
                    v = min(v, d[y - 1, x] + 3)
                    if x > 0:
                        v = min(v, d[y - 1, x - 1] + 4)
                    if x < w - 1:
                        v = min(v, d[y - 1, x + 1] + 4)
                d[y, x] = v
    for y in range(h - 1, -1, -1):
        for x in range(w - 1, -1, -1):
            if d[y, x]:
                v = d[y, x]
                if x < w - 1:
                    v = min(v, d[y, x + 1] + 3)
                if y < h - 1:
                    v = min(v, d[y + 1, x] + 3)
                    if x < w - 1:
                        v = min(v, d[y + 1, x + 1] + 4)
                    if x > 0:
                        v = min(v, d[y + 1, x - 1] + 4)
                d[y, x] = v
    return d / 3.0


def outline_of(mask: np.ndarray) -> list[tuple[float, float]]:
    """Внешний контур силуэта (обход соседей по Муру по сетке, затем упрощение) — для каёмки воды в игре."""
    m = close_mask(mask, a.close * 2)  # куча целиком, без щелей
    m = np.pad(m, 1)
    ys, xs = np.nonzero(m)
    i0 = int(np.lexsort((xs, ys))[0])
    start = (int(ys[i0]), int(xs[i0]))
    n8 = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    pts, cur, back = [start], start, 6
    while True:
        for k in range(8):
            d = (back + 1 + k) % 8
            ny, nx = cur[0] + n8[d][0], cur[1] + n8[d][1]
            if m[ny, nx]:
                back, cur = (d + 4) % 8, (ny, nx)
                break
        if cur == start:
            break
        pts.append(cur)
    xy = [((x - 1 + 0.5) / G - 0.5, (y - 1 + 0.5) / G - 0.5) for y, x in pts]

    def dp(seg: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
        if len(seg) < 3:
            return seg
        (x1, y1), (x2, y2) = seg[0], seg[-1]
        n = math.hypot(x2 - x1, y2 - y1) or 1e-9
        ds = [abs((y2 - y1) * (x - x1) - (x2 - x1) * (y - y1)) / n for x, y in seg[1:-1]]
        j = int(np.argmax(ds))
        if ds[j] <= tol:
            return [seg[0], seg[-1]]
        return dp(seg[: j + 2], tol)[:-1] + dp(seg[j + 1 :], tol)

    half = len(xy) // 2
    tol = 0.8 / G
    return dp(xy[: half + 1], tol)[:-1] + dp(xy[half:] + [xy[0]], tol)[:-1]


def shape_of(file: str) -> list[tuple[float, float, float]]:
    im = Image.open(file).convert('RGBA')
    if im.width != im.height:
        raise SystemExit(f'{file}: картинка должна быть квадратной (split-sprites.py)')
    alpha = np.asarray(im.getchannel('A').resize((G, G), Image.BOX), dtype=np.float32) / 255
    mask = alpha > 0.6  # сеть, тонкие верёвки и полупрозрачная кайма — не препятствие
    # Щели между досками кучи — тоже препятствие (лодка не проплывёт между перекрещенными досками): закрыть их.
    mask = close_mask(mask, a.close)
    dt = chamfer(np.pad(mask, 1))[1:-1, 1:-1]
    total = mask.sum()
    covered = np.zeros_like(mask)
    yy, xx = np.mgrid[0:G, 0:G]
    circles: list[tuple[float, float, float]] = []
    while len(circles) < a.max_circles:
        cand = np.where(mask & ~covered, dt, 0)
        i = int(np.argmax(cand))
        r = float(cand.flat[i])
        if r < a.min_r * G:
            break
        cy, cx = divmod(i, G)
        r *= a.grow
        circles.append(((cx + 0.5) / G - 0.5, (cy + 0.5) / G - 0.5, r / G))
        covered |= (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
        if (covered & mask).sum() >= a.cover * total:
            break
    cov = (covered & mask).sum() / max(1, total)
    outlines.append(outline_of(mask))
    print(f'{file}: {len(circles)} кругов, закрыто {cov:.0%} силуэта, контур {len(outlines[-1])} точек')
    return circles


lines = []
olines = []
outlines: list[list[tuple[float, float]]] = []
for kind, files in kinds.items():
    lines.append(f'  {kind}: [')
    olines.append(f'  {kind}: [')
    for f in files:
        name = f.replace(chr(92), '/').split('/')[-1]
        cs = ', '.join(f'[{x:.4f}, {y:.4f}, {r:.4f}]' for x, y, r in shape_of(f))
        lines.append(f'    [{cs}], // {name}')
        os_ = ', '.join(f'[{x:.4f}, {y:.4f}]' for x, y in outlines[-1])
        olines.append(f'    [{os_}], // {name}')
    lines.append('  ],')
    olines.append('  ],')

ts = f"""import type {{ HazardShapes }} from '@core/content/types';

/**
 * Форма препятствий для столкновений — круги, вписанные в силуэт картинки (по вариантам, в порядке реестра:
 * world.rock.1…N, world.wreck.1…N). Сняты скриптом scripts/make-hazard-shapes.py — НЕ ПРАВИТЬ РУКАМИ:
 * заменил или добавил картинку — перезапусти. [x, y, r] — доли стороны картинки, центр картинки — (0, 0);
 * в мире × (радиус препятствия × BALANCE.hazards.imageScale), с тем же поворотом, что картинка.
 */
export const HAZARD_SHAPES: HazardShapes = {{
{chr(10).join(lines)}
}};

/**
 * Контур силуэта тех же картинок (внешний, куча целиком) — по нему вокруг препятствия плещется каёмка воды, как у
 * лодки. [x, y] — доли стороны картинки, центр — (0, 0); только для отрисовки (столкновение — HAZARD_SHAPES).
 */
export const HAZARD_OUTLINES: Readonly<Record<'rock' | 'wreck', readonly (readonly (readonly [number, number])[])[]>> = {{
{chr(10).join(olines)}
}};
"""
open(a.dst, 'w', encoding='utf-8', newline='\n').write(ts)
print(a.dst)
