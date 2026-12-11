"""Вырезать объект с однотонного фона (хромакей, по умолчанию маджента #FF00FF) → PNG с прозрачностью.

Для картинок из генератора (остров и т.п.), где прозрачный фон не получить. Работает и с JPEG:
- прозрачность по «похожести на фон» с мягким краем (без ступенек);
- кайма фона на краях убирается (цвет края «вычитается» из смеси с фоном);
- остаются только куски, связанные с самым большим (мусорные точки вне объекта убираются);
- результат обрезается по объекту с запасом --pad.

Пример:
  python scripts/cutout-chroma.py assets/source/world/island.jpeg assets/source/world/island1.png
Дальше в игру — WebP: python scripts/optimize-image.py <png> <webp> --quality 92
"""
import argparse

import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst')
p.add_argument('--key', default='ff00ff', help='цвет фона, hex')
p.add_argument('--lo', type=float, default=25, help='«фоновость» ниже — полностью непрозрачно (шум JPEG)')
p.add_argument('--hi', type=float, default=235, help='«фоновость» выше — полностью прозрачно (шум JPEG фона)')
p.add_argument('--min-part', type=int, default=4000, help='отдельные куски меньше (px) — убрать')
p.add_argument('--pad', type=int, default=8)
a = p.parse_args()

key = np.array([int(a.key[i : i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)
rgb = np.asarray(Image.open(a.src).convert('RGB'), dtype=np.float32)

# «Фоновость» для мадженты: насколько красный и синий оба выше зелёного (тёмный рисунок острова так не окрашен).
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
if a.key.lower() == 'ff00ff':
    keyness = np.minimum(r, b) - g
else:
    keyness = 255 - np.linalg.norm(rgb - key, axis=-1) / np.sqrt(3)
# Край — смесь рисунка и фона: «фоновость» растёт линейно с долей фона, отсюда и прозрачность (мягкий край без ступенек).
alpha = 1 - np.clip((keyness - a.lo) / (a.hi - a.lo), 0, 1)

# Связность: оставить куски, достаточно большие, и всё, что связано с самым большим (геодезическая заливка).
solid = alpha > 0.5
h, w = solid.shape


def grow(seed: np.ndarray, mask: np.ndarray) -> np.ndarray:
    cur = seed & mask
    while True:
        nxt = cur.copy()
        nxt[1:, :] |= cur[:-1, :]
        nxt[:-1, :] |= cur[1:, :]
        nxt[:, 1:] |= cur[:, :-1]
        nxt[:, :-1] |= cur[:, 1:]
        nxt &= mask
        if (nxt == cur).all():
            return cur
        # ускорение: несколько шагов за раз
        for _ in range(15):
            n2 = nxt.copy()
            n2[1:, :] |= nxt[:-1, :]
            n2[:-1, :] |= nxt[1:, :]
            n2[:, 1:] |= nxt[:, :-1]
            n2[:, :-1] |= nxt[:, 1:]
            nxt = n2 & mask
        cur = nxt


def erode(mask: np.ndarray, steps: int) -> np.ndarray:
    m = mask.copy()
    for _ in range(steps):
        n2 = m.copy()
        n2[1:, :] &= m[:-1, :]
        n2[:-1, :] &= m[1:, :]
        n2[:, 1:] &= m[:, :-1]
        n2[:, :-1] &= m[:, 1:]
        m = n2
    return m


keep = np.zeros_like(solid)
rest = solid.copy()
while rest.any():
    ys, xs = np.nonzero(rest)
    # затравка — ближайшая к центру точка (первый кусок — сам объект)
    i = int(np.argmin((ys - h / 2) ** 2 + (xs - w / 2) ** 2))
    seed = np.zeros_like(rest)
    seed[ys[i], xs[i]] = True
    part = grow(seed, rest)
    n = int(part.sum())
    if n >= a.min_part or not keep.any():
        keep |= part
    else:
        print(f'убран кусок {n} px около ({xs[i]}, {ys[i]})')
    rest &= ~part

# Мягкий край — только вокруг оставленного (расширить маску на пару px).
near = keep.copy()
for _ in range(3):
    n2 = near.copy()
    n2[1:, :] |= near[:-1, :]
    n2[:-1, :] |= near[1:, :]
    n2[:, 1:] |= near[:, :-1]
    n2[:, :-1] |= near[:, 1:]
    near = n2
alpha = np.where(near, alpha, 0)

# Убрать кайму фона: наблюдаемое = a·цвет + (1−a)·фон → цвет = (набл − (1−a)·фон) / a.
a3 = alpha[..., None]
color = np.where(a3 > 0.02, (rgb - (1 - a3) * key) / np.maximum(a3, 0.02), 0)
color = np.clip(color, 0, 255)
# Остаток оттенка фона у края (тёмная обводка + фон дают фиолетовый): только в полосе края, внутри рисунок не трогаем.
if a.key.lower() == 'ff00ff':
    band = near & ~erode(alpha > 0.999, 4)
    spill = np.clip(np.minimum(color[..., 0], color[..., 2]) - color[..., 1], 0, None) * band
    color[..., 0] -= spill
    color[..., 2] -= spill

out = np.dstack([color, alpha * 255]).round().astype(np.uint8)
ys, xs = np.nonzero(alpha > 0)
y0, y1 = max(0, ys.min() - a.pad), min(h, ys.max() + 1 + a.pad)
x0, x1 = max(0, xs.min() - a.pad), min(w, xs.max() + 1 + a.pad)
img = Image.fromarray(out, 'RGBA').crop((x0, y0, x1, y1))
img.save(a.dst, optimize=True)
print(a.dst, img.size, f'обрезка ({x0}, {y0})–({x1}, {y1}) из {w}x{h}')
