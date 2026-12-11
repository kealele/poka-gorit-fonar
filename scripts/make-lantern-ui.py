"""Полоса фонаря из картинок автора: две рамки (обычная и «свет на исходе»), маска канала под заливку, фонарь.

Вход — уже вырезанные с фона PNG (scripts/cutout-chroma.py):
  frames  — обе рамки одна под другой (сверху обычная, снизу со щупальцами и рунами);
  lantern — фонарь без огня.
Рамки совмещаются по оси канала и центру (одна общая «коробка»), чтобы одна перетекала в другую без скачка.
Маска — пустой канал рамки (вместе с острыми концами) + полоса сквозь кольцо: под ней игра рисует дорожку и заливку.
Печатает геометрию для src/ui/components/lanternBar.ts (доли коробки и фонаря).

Пример:
  python scripts/cutout-chroma.py assets/source/ui/lantern-frame.jpeg assets/source/ui/lantern-frames.png --min-part 3000
  python scripts/cutout-chroma.py assets/source/ui/lantern.jpeg assets/source/ui/lantern.png
  python scripts/make-lantern-ui.py assets/source/ui/lantern-frames.png assets/source/ui/lantern.png
"""
import argparse

import numpy as np
from PIL import Image, ImageFilter

p = argparse.ArgumentParser()
p.add_argument('frames')
p.add_argument('lantern')
p.add_argument('--out', default='assets/ui/lantern')
p.add_argument('--width', type=int, default=1600, help='ширина рамки в игре, px (на экране ≈ 722 × uiScale, с запасом на DPR 2)')
p.add_argument('--lantern-height', type=int, default=640, help='высота фонаря в игре, px')
p.add_argument('--quality', type=int, default=92)
p.add_argument(
    '--panes',
    default='180,760,472,1248;522,770,655,1248',
    help='окна фонаря «x0,y0,x1,y1;…» в px исходной картинки фонаря (между стойками)',
)
a = p.parse_args()
a.panes = [tuple(int(v) for v in r.split(',')) for r in a.panes.split(';')]

src = Image.open(a.frames).convert('RGBA')
A = np.asarray(src)[..., 3] > 128
H, W = A.shape

# Две рамки разделены пустыми строками.
filled = A.any(axis=1)
gap = [y for y in range(H // 4, H * 3 // 4) if not filled[y]]
split = (gap[0] + gap[-1]) // 2


def runs(col: np.ndarray) -> list[tuple[int, int]]:
    out, y = [], 0
    while y < len(col):
        if col[y]:
            s = y
            while y < len(col) and col[y]:
                y += 1
            out.append((s, y - 1))
        else:
            y += 1
    return out


def measure(y0: int, y1: int) -> dict:
    sub = A[y0:y1]
    xs = np.nonzero(sub.any(axis=0))[0]
    ys = np.nonzero(sub.any(axis=1))[0]
    # Канал: на четверти ширины — две стенки, между ними пусто.
    walls = runs(sub[:, W // 8])
    (t0, t1), (b0, b1) = walls[0], walls[-1]
    return {
        'x0': int(xs.min()), 'x1': int(xs.max()), 'top': int(ys.min()) + y0, 'bottom': int(ys.max()) + y0,
        'cy': (t1 + 1 + b0) / 2 + y0, 'inner': (t1 + 1 + y0, b0 + y0), 'wall': t1 - t0 + 1,
    }  # fmt: skip


top = measure(0, split)
low = measure(split, H)
up = max(top['cy'] - top['top'], low['cy'] - low['top']) + 4
down = max(top['bottom'] - top['cy'], low['bottom'] - low['cy']) + 4
x0 = min(top['x0'], low['x0']) - 4
x1 = max(top['x1'], low['x1']) + 5
bw, bh = x1 - x0, round(up + down)


def frame_box(m: dict) -> Image.Image:
    y = round(m['cy'] - up)
    return src.crop((x0, y, x1, y + bh))


normal, ominous = frame_box(top), frame_box(low)


def interior(img: Image.Image) -> np.ndarray:
    """Пустой канал: заливка прозрачного от точек внутри канала слева и справа (концы-стрелки замкнуты)."""
    al = np.asarray(img)[..., 3] < 128
    cy = round(up)
    seeds = [(cy, bw // 8), (cy, bw - bw // 8)]
    reg = np.zeros_like(al)
    for sy, sx in seeds:
        reg[sy, sx] = al[sy, sx]
    while True:
        n = reg.copy()
        n[1:] |= reg[:-1]
        n[:-1] |= reg[1:]
        n[:, 1:] |= reg[:, :-1]
        n[:, :-1] |= reg[:, 1:]
        n &= al
        if (n == reg).all():
            break
        reg = n
    if reg[0].any() or reg[-1].any():
        raise SystemExit('канал не замкнут — заливка вытекла наружу')
    return reg


m1, m2 = interior(normal), interior(ominous)
mask = m1 & m2
# Сквозь кольцо (под фонарём) — полоса той же высоты, что канал: заливка идёт непрерывно.
inner_h = top['inner'][1] - top['inner'][0] + 1
cy = round(up)
cols = np.nonzero(mask[cy])[0]
gap_cols = [x for x in range(cols.min(), cols.max()) if not mask[cy, x]]
ring_l, ring_r = (min(gap_cols), max(gap_cols)) if gap_cols else (bw // 2, bw // 2)
mask[cy - inner_h // 2 : cy - inner_h // 2 + inner_h, ring_l : ring_r + 1] = True


def walls_through_ring(img: Image.Image) -> Image.Image:
    """Стенки канала продолжаются сквозь кольцо (за фонарём): кусок стенок с гладкого участка обычной рамки
    повторяется под кольцом; рамка (кольцо, щупальца) остаётся сверху."""
    wall = top['wall']
    y0 = cy - inner_h // 2 - wall - 8
    y1 = cy - inner_h // 2 + inner_h + wall + 8
    sx = int(bw * 0.08)
    # Профиль стенок — медиана по 300 колонкам гладкого участка: ровная стенка без повторяющихся царапин и стыков.
    strip = np.asarray(normal.crop((sx, y0, sx + 300, y1)), dtype=np.float32)
    column = np.median(strip, axis=1, keepdims=True).round().astype(np.uint8)
    span = ring_r - ring_l + 80
    piece = Image.fromarray(np.repeat(column, span, axis=1), 'RGBA')
    under = Image.new('RGBA', img.size, (0, 0, 0, 0))
    under.alpha_composite(piece, (ring_l - 40, y0))
    # Только под кольцом: за его пределами канал уже нарисован.
    cut = Image.new('L', img.size, 0)
    cut.paste(255, (ring_l - 40, 0, ring_r + 40, bh))
    under.putalpha(Image.fromarray(np.minimum(np.asarray(under)[..., 3], np.asarray(cut))))
    under.alpha_composite(img)
    return under


normal_walls, ominous_walls = walls_through_ring(normal), walls_through_ring(ominous)
# Чуть заходит под стенки (мягкий край прячется под рамкой — без ступенек).
grow = 4
for _ in range(grow):
    n = mask.copy()
    n[1:] |= mask[:-1]
    n[:-1] |= mask[1:]
    n[:, 1:] |= mask[:, :-1]
    n[:, :-1] |= mask[:, 1:]
    mask = n
mask_img = Image.fromarray((mask * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(1.2))
mask_rgba = Image.new('RGBA', (bw, bh), (255, 255, 255, 0))
mask_rgba.putalpha(mask_img)

k = a.width / bw
size = (a.width, round(bh * k))
for img, name in ((normal_walls, 'frame'), (ominous_walls, 'frame-low'), (mask_rgba, 'frame-mask')):
    img.resize(size, Image.LANCZOS).save(f'{a.out}/{name}.webp', 'WEBP', quality=a.quality, method=6)

# Кольцо: внешний диаметр — по строке оси канала (стенки кольца у центра).
row = np.asarray(normal)[cy, :, 3] > 128
ring_runs = [r for r in runs(row) if r[0] > bw * 0.3 and r[1] < bw * 0.7]
ring_outer = (ring_runs[0][0], ring_runs[-1][1]) if ring_runs else (ring_l, ring_r)

lan = Image.open(a.lantern).convert('RGBA')
kl = a.lantern_height / lan.height
lan_size = (round(lan.width * kl), a.lantern_height)
lan.resize(lan_size, Image.LANCZOS).save(f'{a.out}/lantern.webp', 'WEBP', quality=a.quality, method=6)

# Стекло: серо-голубые пиксели в средней части фонаря; дыры (задняя рама сквозь стекло) заполняются —
# под маской игра зажигает стекло и рисует огонь (металл рамы остаётся сверху тёмным).
L = np.asarray(lan, dtype=np.float32)
lh = L.shape[0]
yy = np.arange(lh)[:, None] / lh
lum = L[..., :3].mean(axis=2)
glass = (L[..., 3] > 200) & (L[..., 2] > L[..., 0] + 3) & (lum > 35) & (lum < 140) & (yy > 0.38) & (yy < 0.70)


def morph(m: np.ndarray, steps: int, grow_: bool) -> np.ndarray:
    for _ in range(steps):
        n = m.copy()
        op = np.logical_or if grow_ else np.logical_and
        n[1:] = op(n[1:], m[:-1])
        n[:-1] = op(n[:-1], m[1:])
        n[:, 1:] = op(n[:, 1:], m[:, :-1])
        n[:, :-1] = op(n[:, :-1], m[:, 1:])
        m = n
    return m


def components(m: np.ndarray, min_size: int) -> list[np.ndarray]:
    """Связные куски маски (4-соседство), не мельче min_size px."""
    from collections import deque

    lab = np.zeros(m.shape, np.int32)
    out, cur = [], 0
    for y, x in zip(*np.nonzero(m), strict=True):
        if lab[y, x]:
            continue
        cur += 1
        q, pix = deque([(y, x)]), []
        lab[y, x] = cur
        while q:
            cy_, cx_ = q.popleft()
            pix.append((cy_, cx_))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = cy_ + dy, cx_ + dx
                if 0 <= ny < m.shape[0] and 0 <= nx < m.shape[1] and m[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = cur
                    q.append((ny, nx))
        if len(pix) >= min_size:
            out.append(np.array(pix))
    return out


# Окна фонаря (между стойками, px исходной картинки) — измерены по картинке, для новой картинки — заново.
# В окне стекло — всё, что не металл: металл — коричнево-серый обод овала и рама (красное ≥ синего и светлее)
# и чёрная обводка. Тёмная задняя балка, видная сквозь стекло, металлом не считается — она уходит под свет.
src_l = np.asarray(Image.open(a.lantern).convert('RGBA'), dtype=np.float32)
s_lum = src_l[..., :3].mean(axis=2)
metal = ((src_l[..., 0] >= src_l[..., 2] + 2) & (s_lum > 52)) | (s_lum < 20) | (src_l[..., 3] < 200)
glass_src = np.zeros(metal.shape, bool)
for x0_, y0_, x1_, y1_ in a.panes:
    glass_src[y0_:y1_, x0_:x1_] = ~metal[y0_:y1_, x0_:x1_]
# Убрать крошки металла внутри стекла (царапины) и крошки стекла на металле; затем отступ от металла.
glass_src = morph(morph(glass_src, 2, False), 2, True)
glass_src = morph(morph(glass_src, 4, True), 4, False)
glass_src = [c for c in components(glass_src, 4000)]
glass_full = np.zeros(metal.shape, bool)
for c in glass_src:
    # Стёкла — выпуклые овалы: заполнить каждое по строкам и столбцам — дыры от самых тёмных мест балки закрываются.
    one = np.zeros(metal.shape, bool)
    one[c[:, 0], c[:, 1]] = True
    rows = one.copy()
    for y in np.unique(c[:, 0]):
        xs_row = np.nonzero(one[y])[0]
        rows[y, xs_row.min() : xs_row.max() + 1] = True
    cols = one.copy()
    for x in np.unique(c[:, 1]):
        ys_col = np.nonzero(one[:, x])[0]
        cols[ys_col.min() : ys_col.max() + 1, x] = True
    glass_full |= rows & cols
glass_full = morph(glass_full, 2, False)
print(f'стекло: {len(glass_src)} кусков')
glass = np.asarray(Image.fromarray((glass_full * 255).astype(np.uint8), 'L').resize(lan.size)) > 127
gy, gx = np.nonzero(glass)
glass_img = Image.fromarray((glass * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(1.2))
glass_rgba = Image.new('RGBA', lan.size, (255, 255, 255, 0))
glass_rgba.putalpha(glass_img)
glass_rgba.resize(lan_size, Image.LANCZOS).save(f'{a.out}/lantern-glass.webp', 'WEBP', quality=a.quality, method=6)

ys_fill = np.nonzero(mask.any(axis=0))[0]
print(f'рамки: {size[0]}x{size[1]} (коробка {bw}x{bh}, масштаб {k:.4f}); фонарь {round(lan.width * kl)}x{a.lantern_height}')
print('GEOMETRY = {')
print(f'  frameAspect: {bw / bh:.4f},')
print(f'  channelY: {up / bh:.4f}, channelH: {inner_h / bh:.4f},')
print(f'  fillFrom: {ys_fill.min() / bw:.4f}, fillTo: {(ys_fill.max() + 1) / bw:.4f},')
print(f'  ringX: {(ring_outer[0] + ring_outer[1]) / 2 / bw:.4f}, ringD: {(ring_outer[1] - ring_outer[0]) / bw:.4f},')
print(f'  lanternAspect: {lan.width / lan.height:.4f},')
print(f'  glassTop: {gy.min() / lan.height:.4f}, glassBottom: {(gy.max() + 1) / lan.height:.4f},')
print(f'  glassLeft: {gx.min() / lan.width:.4f}, glassRight: {(gx.max() + 1) / lan.width:.4f},')
print('}')
