"""Нарезать лист прямых щупалец на ленты для игры: картинка + карта свечения пятен.

Щупальца на листе лежат горизонтально: основание слева, кончик справа, присоски снизу. В игре каждая лента гнётся вдоль
кривой (src/game/view/tentacles.ts), поэтому:
- ось ленты — по середине картинки: ряд кончика ставится ровно посередине высоты;
- торец основания (чёрный контур среза) отрезается — щупальце уходит под воду, срез не виден;
- по верхнему и нижнему краю — прозрачный запас, чтобы край ленты был сглажен.
Карта свечения (glow) — только бирюзовые пятна с мягким ореолом: в игре накладывается сложением и пульсирует.

Пример:
  python scripts/cutout-chroma.py assets/source/world/tentacles.jpeg assets/source/world/tentacles.png --min-part 2000
  python scripts/make-tentacles.py assets/source/world/tentacles.png assets/world/tentacles/tentacle --count 3
→ tentacle1.webp, tentacle1-glow.webp …
"""
import argparse

import numpy as np
from PIL import Image, ImageFilter

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst_prefix')
p.add_argument('--count', type=int, required=True)
p.add_argument('--width', type=int, default=1024, help='ширина картинки для игры, px')
p.add_argument('--cut', type=float, default=0.025, help='сколько отрезать от основания (доля длины)')
p.add_argument('--pad', type=int, default=10, help='прозрачный запас, px исходника')
p.add_argument('--quality', type=int, default=92)
a = p.parse_args()

src = Image.open(a.src).convert('RGBA')
A = np.asarray(src)[..., 3]

# Щупальца — по строкам: полосы непрозрачного, разделённые пустыми рядами.
busy = np.concatenate([[False], (A > 40).sum(axis=1) > 3, [False]])
edges = np.flatnonzero(np.diff(busy.astype(int)))
bands = [(t, b) for t, b in zip(edges[::2], edges[1::2]) if b - t > 40]
assert len(bands) == a.count, f'найдено {len(bands)} щупалец, ожидалось {a.count}'

for n, (top, bottom) in enumerate(bands, 1):
    xs = np.flatnonzero((A[top:bottom] > 40).any(axis=0))
    x0, x1 = xs[0], xs[-1] + 1
    x0 += round((x1 - x0) * a.cut)
    tip = np.flatnonzero((A[top:bottom, x1 - 12 : x1] > 40).any(axis=1))
    axis = top + (tip[0] + tip[-1]) / 2
    half = int(np.ceil(max(axis - top, bottom - axis))) + a.pad
    cy = round(axis)
    piece = Image.new('RGBA', (x1 - x0 + a.pad, half * 2), (0, 0, 0, 0))
    piece.paste(src.crop((x0, cy - half, x1, cy + half)), (0, 0))
    k = a.width / piece.width
    size = (a.width, round(piece.height * k))

    img = piece.resize(size, Image.LANCZOS)
    img.save(f'{a.dst_prefix}{n}.webp', 'WEBP', quality=a.quality, method=6)

    # Свечение: бирюза — зелёный и синий много выше красного, и ярко. Ореол — размытие.
    c = np.asarray(piece).astype(np.float32)
    teal = np.minimum(c[..., 1], c[..., 2]) - c[..., 0]
    g = np.clip((teal - 70) / 60, 0, 1) * np.clip((c[..., 1] - 120) / 70, 0, 1) * (c[..., 3] / 255)
    # Самая яркая середина пятна почти белая — бирюзы в ней мало, берём по яркости.
    g = np.maximum(g, np.clip((teal - 25) / 40, 0, 1) * np.clip((c[..., 1] - 190) / 30, 0, 1) * (c[..., 3] / 255))
    core = Image.fromarray((g * 255).astype(np.uint8))
    halo = np.asarray(core.filter(ImageFilter.GaussianBlur(16)), dtype=np.float32) / 255
    soft = np.asarray(core.filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float32) / 255
    al = np.clip(soft * 0.75 + halo * 0.9, 0, 1)
    out = np.zeros((*al.shape, 4), np.uint8)
    out[..., :3] = (96, 240, 224)
    out[..., 3] = (al * 255).astype(np.uint8)
    Image.fromarray(out).resize(size, Image.LANCZOS).save(f'{a.dst_prefix}{n}-glow.webp', 'WEBP', quality=85, method=6)
    print(f'{n}: {size}, длина/ширина основания {piece.width / (bottom - top):.2f}')
