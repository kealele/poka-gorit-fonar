"""Силуэты рыб сверху для рыбных мест: assets/world/fish-shadows/shadow1…3.webp (обычная, длинная, широкая).

Белая форма с прозрачностью (цвет тени задаёт игра), голова СПРАВА, спина вверху картинки не нужна - вид сверху.
Край мягкий: рыба под водой, а в игре картинка уменьшается в 2-4 раза - жёсткий край дрожал бы.
Заменить своей: картинка той же ориентации (голова вправо) на место файла или строка в src/assets/manifest.ts.

Пример: python scripts/make-fish-shadows.py assets/world/fish-shadows/shadow
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H, SS = 192, 112, 8
prefix = sys.argv[1]
os.makedirs(os.path.dirname(prefix), exist_ok=True)

# Половина ширины тела (доли длины) по точкам вдоль тела: 0 - нос, 1 - начало хвоста. Плавники: [где, размах, длина, снос].
KINDS = [
    {'body': [(0, 0.0), (0.04, 0.045), (0.14, 0.088), (0.32, 0.112), (0.55, 0.088), (0.8, 0.036), (1, 0.014)],
     'fins': [(0.27, 0.15, 0.15, 0.13), (0.6, 0.075, 0.08, 0.07)], 'tail': (0.2, 0.085), 'len': 0.8},
    {'body': [(0, 0.0), (0.05, 0.026), (0.16, 0.044), (0.35, 0.056), (0.65, 0.05), (0.86, 0.024), (1, 0.01)],
     'fins': [(0.24, 0.07, 0.09, 0.08), (0.7, 0.06, 0.09, 0.07)], 'tail': (0.15, 0.055), 'len': 0.85},
    {'body': [(0, 0.0), (0.04, 0.07), (0.15, 0.14), (0.36, 0.175), (0.6, 0.125), (0.82, 0.042), (1, 0.016)],
     'fins': [(0.3, 0.2, 0.2, 0.17), (0.64, 0.1, 0.1, 0.1)], 'tail': (0.22, 0.11), 'len': 0.76},
]

for n, kind in enumerate(KINDS, 1):
    im = Image.new('L', (W * SS, H * SS), 0)
    d = ImageDraw.Draw(im)
    length = W * SS * 0.9 * kind['len']
    nose = W * SS * 0.95
    cy = H * SS / 2
    px = lambda s, off: (nose - s * length, cy + off * length)
    s = np.linspace(0, 1, 160)
    xs, ys = zip(*kind['body'])
    # Сгладить ломаную профиля.
    half = np.interp(s, xs, ys)
    g = np.exp(-0.5 * (np.arange(-14, 15) / 6) ** 2)
    half = np.convolve(np.pad(half, 14, mode='edge'), g / g.sum(), mode='valid')
    half[0] = 0
    d.polygon([px(a, -b) for a, b in zip(s, half)] + [px(a, b) for a, b in zip(s[::-1], half[::-1])], fill=255)
    for at, span, flen, sweep in kind['fins']:
        base = float(np.interp(at, s, half)) * 0.6
        for sign in (-1, 1):
            q = np.linspace(0, 1, 30)
            lead = [px(at + sweep * t**1.5, sign * (base + span * np.sin(t * np.pi / 2))) for t in q]
            trail = [px(at + flen * 0.75 + (sweep - flen * 0.35) * t, sign * (base + span * t)) for t in q[::-1]]
            d.polygon(lead + trail, fill=190)
    tl, tw = kind['tail']
    q = np.linspace(0, 1, 30)
    top = [px(0.95 + tl * t, -(0.012 + tw * t**1.6)) for t in q]
    notch = [px(0.95 + tl * 0.66, 0)]
    d.polygon(top + notch + [px(0.95 + tl * t, 0.012 + tw * t**1.6) for t in q[::-1]], fill=205)
    a = im.filter(ImageFilter.GaussianBlur(2.6 * SS)).resize((W, H), Image.LANCZOS)
    out = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    out.putalpha(a)
    out.save(f'{prefix}{n}.webp', 'WEBP', quality=95, method=6, exact=True)
    print(f'{prefix}{n}.webp', out.size)
