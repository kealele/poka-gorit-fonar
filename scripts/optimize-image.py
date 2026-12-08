"""Уменьшить картинку для игры: длинная сторона ≤ max (по умолчанию 2048, лимит текстур телефонов — 4096) и WebP.

Оригинал не трогается. Пример:
  python scripts/optimize-image.py assets/source/water.png assets/world/water.webp --max 2200
"""
import argparse
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst')
p.add_argument('--max', type=int, default=2048)
p.add_argument('--quality', type=int, default=85)
a = p.parse_args()
im = Image.open(a.src)
k = min(1.0, a.max / max(im.size))
if k < 1:
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
if im.mode == 'RGBA' and im.getchannel('A').getextrema() == (255, 255):
    im = im.convert('RGB')
im.save(a.dst, 'WEBP', quality=a.quality, method=6)
print(a.dst, im.size)
