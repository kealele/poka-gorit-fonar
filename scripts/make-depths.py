"""Подводный мир для шейдера воды: assets/source/world/undersea.png -> assets/world/depths.webp.

Картинка одна на все сцены: какой её кусок - какая сцена, записано в src/content/depths.ts (px рисунка 2000x1125, при
другом размере исходника координаты не меняются - важно только то же соотношение сторон 16:9 и та же композиция).

1. Увеличение/уменьшение до --width (Lanczos, в float): в мире рисунок растянут ~ в 3 раза, крупнее файл - мягче края.
2. Из-под косяка рыб убирается камень (косяк в игре плывёт, камень плыл бы вместе с ним).
3. Осветление --gain: рисунок очень тёмный, в тёмных тонах 8 бит и WebP дают ступеньки; шейдер вычитает цвет пустой
   воды (--base печатается в конце -> DEPTHS.base в src/content/depths.ts).

Пример:
  python scripts/make-depths.py assets/source/world/undersea.png assets/world/depths.webp
"""
import argparse

import numpy as np
from PIL import Image, ImageDraw

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst')
p.add_argument('--width', type=int, default=4096, help='лимит текстур телефонов - 4096')
p.add_argument('--gain', type=float, default=2.2)
p.add_argument('--quality', type=int, default=90)
a = p.parse_args()

ART_W, ART_H = 2000, 1125  # система координат рисунка (как в src/content/depths.ts)

im = Image.open(a.src).convert('RGB')
if abs(im.width / im.height - ART_W / ART_H) > 0.01:
    raise SystemExit(f'Соотношение сторон {im.width}x{im.height} не 16:9 - координаты сцен не совпадут')
W, H = a.width, round(a.width * ART_H / ART_W)
k = W / ART_W
arr = np.stack(
    [np.asarray(Image.fromarray(np.asarray(im, dtype=np.float32)[..., c]).resize((W, H), Image.LANCZOS)) for c in range(3)], axis=-1
)

# 2. Камень и кораллы справа внизу от косяка: многоугольник -> размытая вода вокруг него (без самих камней), мягкий край.
poly = [(1588, 722), (1598, 683), (1624, 666), (1664, 648), (1671, 628), (1700, 618), (1700, 722)]
x0, y0, x1, y1 = (round(v * k) for v in (1400, 540, 1740, 760))
mask = Image.new('L', (W, H), 0)
ImageDraw.Draw(mask).polygon([(x * k, y * k) for x, y in poly], fill=255)


def blur(v: np.ndarray, r: float) -> np.ndarray:
    n = int(r * 3)
    g = np.exp(-0.5 * (np.arange(-n, n + 1) / r) ** 2)
    g /= g.sum()
    for axis in (0, 1):
        v = np.apply_along_axis(lambda line: np.convolve(np.pad(line, n, mode='edge'), g, mode='valid'), axis, v)
    return v


part = arr[y0:y1, x0:x1]
hole = np.asarray(mask, dtype=np.float32)[y0:y1, x0:x1] / 255
# Откуда брать воду: левее и выше косяка — справа внизу начинаются скалы водоворота.
yy, xx = np.mgrid[y0:y1, x0:x1] / k
water = ((xx < 1692) & (yy < 716)).astype(np.float32) * (1 - hole)
weight = blur(water, 30 * k) + 1e-4
fill = np.stack([blur(part[..., c] * water, 30 * k) / weight for c in range(3)], axis=-1)
m = blur(hole, 4 * k)[..., None]
arr[y0:y1, x0:x1] = part * (1 - m) + fill * m

arr = np.clip(arr * a.gain, 0, 255)
out = Image.fromarray(np.round(arr).astype(np.uint8))
out.save(a.dst, 'WEBP', quality=a.quality, method=6)

# Цвет пустой воды рисунка - середина, где объектов нет.
x0, y0, x1, y1 = (round(v * k) for v in (980, 380, 1200, 600))
base = np.median(arr[y0:y1, x0:x1].reshape(-1, 3), axis=0) / 255
print(a.dst, out.size, 'base:', [round(float(v), 3) for v in base])
