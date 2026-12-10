"""Бесшовный тайл моря из assets/source/water.png (решение автора 2026-12-09: тайл + шейдер).

1. Вырезается квадрат из центра (без затемнения краёв и без заметных деталей - глаза слева и тени справа,
   которые бросались бы в глаза при повторе).
2. Освещение выравнивается: картинка делится на сильно размытую копию себя (убирает виньетку и светлое пятно),
   средний цвет возвращается.
3. Края сшиваются: картинка смешивается со своей копией, сдвинутой на половину, по маске, которая у краёв
   берёт сдвинутую копию (её центр там бесшовный), а в середине - оригинал.
4. Размер - степень двойки (1024): в WebGL1 повтор текстуры работает только для таких размеров.

Пример (параметры по умолчанию - те, что в игре):
  python scripts/make-water-tile.py assets/source/water.png assets/world/water-tile.webp
"""
import argparse

import numpy as np
from PIL import Image, ImageFilter

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst')
p.add_argument('--crop', type=int, nargs=4, default=[1700, 340, 1800, 1800], metavar=('X', 'Y', 'W', 'H'))
p.add_argument('--size', type=int, default=1024)
p.add_argument('--flatten-blur', type=float, default=180, help='радиус размытия для выравнивания освещения, px')
p.add_argument('--flatten', type=float, default=0.85, help='сила выравнивания 0..1')
p.add_argument('--quality', type=int, default=88)
a = p.parse_args()

x, y, w, h = a.crop
im = Image.open(a.src).convert('RGB').crop((x, y, x + w, y + h))
arr = np.asarray(im).astype(np.float32)

# 2. Выравнивание освещения (по яркости, цвет сохраняется).
lum = arr.mean(axis=2, keepdims=True)
blur = np.asarray(Image.fromarray(lum[..., 0].astype(np.uint8)).filter(ImageFilter.GaussianBlur(a.flatten_blur))).astype(np.float32)[..., None]
target = lum.mean()
gain = (target / np.maximum(blur, 1.0)) ** a.flatten
arr = np.clip(arr * gain, 0, 255)

# 3. Сшивка краёв: сначала по X, потом по Y. У сдвинутой копии шов проходит по центру, там её вес 0;
#    у краёв вес 1 - там сдвинутая копия непрерывна при повторе. Сшивка по Y не портит уже бесшовный X.
def edge_weight(n: int) -> np.ndarray:
    d = np.abs(np.arange(n, dtype=np.float32) / (n - 1) - 0.5) * 2  # 0 в центре, 1 у края
    m = np.clip((d - 0.35) / 0.55, 0, 1)
    return m * m * (3 - 2 * m)  # smoothstep


wx = edge_weight(w)[None, :, None]
arr = arr * (1 - wx) + np.roll(arr, w // 2, axis=1) * wx
wy = edge_weight(h)[:, None, None]
out = arr * (1 - wy) + np.roll(arr, h // 2, axis=0) * wy

tile = Image.fromarray(out.astype(np.uint8)).resize((a.size, a.size), Image.LANCZOS)
tile.save(a.dst, 'WEBP', quality=a.quality, method=6)
print(a.dst, tile.size, 'средняя яркость', round(float(np.asarray(tile).mean()), 1))
