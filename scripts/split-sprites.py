"""Разрезать вырезанный лист (PNG с прозрачностью, несколько объектов) на отдельные картинки.

Объекты — связные куски непрозрачного (мелкие оторванные части вроде водорослей присоединяются к ближайшему
объекту в радиусе --join). Порядок — по строкам слева направо. Каждый объект кладётся в КВАДРАТ с центром в середине
объекта: в игре он поворачивается вокруг своего центра (скалы, обломки).

Пример (лист скал из генератора на маджента-фоне):
  python scripts/cutout-chroma.py assets/source/world/rocks.jpeg assets/source/world/rocks.png
  python scripts/split-sprites.py assets/source/world/rocks.png assets/world/rocks/rock --count 6
→ assets/world/rocks/rock1.webp … rock6.webp
"""
import argparse
from collections import deque

import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst_prefix', help='путь без номера и расширения, например assets/world/rocks/rock')
p.add_argument('--count', type=int, required=True, help='сколько объектов ожидается (проверка)')
p.add_argument('--join', type=int, default=24, help='на сколько px расширять куски при поиске объектов')
p.add_argument('--pad', type=int, default=6, help='поле вокруг объекта в квадрате, px')
p.add_argument('--quality', type=int, default=92)
a = p.parse_args()

im = Image.open(a.src).convert('RGBA')
A = np.asarray(im)[..., 3] > 8
H, W = A.shape

# Огрубить маску (по блокам), расширить на join и найти связные куски — так оторванные мелочи прилипают к объекту.
s = 4
gh, gw = (H + s - 1) // s, (W + s - 1) // s
grid = np.zeros((gh * s, gw * s), bool)
grid[:H, :W] = A
grid = grid.reshape(gh, s, gw, s).any(axis=(1, 3))
for _ in range(max(1, a.join // s)):
    g = grid.copy()
    g[1:] |= grid[:-1]
    g[:-1] |= grid[1:]
    g[:, 1:] |= grid[:, :-1]
    g[:, :-1] |= grid[:, 1:]
    grid = g
lab = np.zeros(grid.shape, np.int32)
boxes = []
for y, x in zip(*np.nonzero(grid), strict=True):
    if lab[y, x]:
        continue
    n = len(boxes) + 1
    q = deque([(y, x)])
    lab[y, x] = n
    ys, xs = [y], [x]
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < gh and 0 <= nx < gw and grid[ny, nx] and not lab[ny, nx]:
                lab[ny, nx] = n
                q.append((ny, nx))
                ys.append(ny)
                xs.append(nx)
    boxes.append((n, min(ys) * s, min(xs) * s, (max(ys) + 1) * s, (max(xs) + 1) * s))

# Только крупные объекты (мелочь, не прилипшую ни к чему, — отбросить), по строкам слева направо.
big = [b for b in boxes if (b[3] - b[1]) * (b[4] - b[2]) > (H * W) * 0.002]
if len(big) != a.count:
    raise SystemExit(f'нашлось объектов: {len(big)}, ожидалось {a.count}')
row_h = np.median([b[3] - b[1] for b in big])
big.sort(key=lambda b: (round(((b[1] + b[3]) / 2) / row_h), (b[2] + b[4]) / 2))

full_lab = np.kron(lab, np.ones((s, s), np.int32))[:H, :W]
for i, (n, y0, x0, y1, x1) in enumerate(big, 1):
    own = (full_lab == n) & A
    ys, xs = np.nonzero(own)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    arr = np.asarray(im).copy()
    arr[..., 3] = np.where(own, arr[..., 3], 0)
    obj = Image.fromarray(arr, 'RGBA').crop((x0, y0, x1, y1))
    side = max(obj.width, obj.height) + 2 * a.pad
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(obj, ((side - obj.width) // 2, (side - obj.height) // 2))
    out = f'{a.dst_prefix}{i}.webp'
    sq.save(out, 'WEBP', quality=a.quality, method=6)
    print(out, sq.size, f'объект {obj.width}x{obj.height}')
