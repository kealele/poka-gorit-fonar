"""Разрезать деревянный сход на картинке острова на части, из которых игра собирает пирс нужной длины.

Из картинки острова (после cutout-chroma.py):
  1) остров без конца схода (конец со столбиками и фонарём срезается по стыку досок) → --island-out (PNG);
  2) полоса досок для повторения (обычная + отражённая, чтобы повтор не бросался в глаза) → --planks-out (WebP);
  3) конец пирса со столбиками и фонарём → --end-out (WebP); печатает, где на нём огонь фонаря (доли картинки).
Размер холста острова не меняется (координаты берега и масштаб в мире остаются прежними).
Длину пирса задаёт BALANCE.world.pierLength — сцена повторяет полосу досок, сколько нужно.

Строки и колонки сняты с island1 (стыки досок — тёмные линии); для новой картинки острова их надо измерить заново.
Пример (дальше — optimize-image.py для острова и make-island-shape.py по --island-out):
  python scripts/make-pier.py assets/source/world/island1.png
"""
import argparse

import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('--island-out', default='assets/source/world/island1-cut.png')
p.add_argument('--planks-out', default='assets/world/pier-planks.webp')
p.add_argument('--end-out', default='assets/world/pier-end.webp')
p.add_argument('--center-x', type=float, default=920.5, help='ось досок схода (= landing из make-island-shape.py), px картинки')
p.add_argument('--strip', type=int, nargs=2, default=(1633, 1668), help='полоса досок для повтора: строки [от, до)')
p.add_argument('--strip-half', type=int, default=100, help='полуширина полосы досок, px')
p.add_argument('--end', type=int, nargs=2, default=(1668, 1792), help='конец пирса: строки [от, до); от — линия среза острова')
p.add_argument('--end-half', type=int, default=122, help='полуширина конца (со столбиками), px')
p.add_argument('--shape-out', default='src/content/pierShape.ts', help='профиль краёв пирса (для каёмки воды)')
p.add_argument('--quality', type=int, default=92)
a = p.parse_args()

im = Image.open(a.src).convert('RGBA')
W, H = im.size
cx = a.center_x


def box(half: int, y0: int, y1: int) -> tuple[int, int, int, int]:
    return (round(cx - half), y0, round(cx + half), y1)


# 2) Полоса досок: обычная + отражённая по горизонтали — период вдвое длиннее, повтор незаметнее.
strip = im.crop(box(a.strip_half, *a.strip))
planks = Image.new('RGBA', (strip.width, strip.height * 2))
planks.paste(strip, (0, 0))
planks.paste(strip.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (0, strip.height))
planks.save(a.planks_out, 'WEBP', quality=a.quality, method=6)

# 3) Конец пирса и огонь фонаря на нём (самые яркие тёплые пиксели).
end = im.crop(box(a.end_half, *a.end))
e = np.asarray(end, dtype=np.float32)
warm = (e[..., 0] - e[..., 2]) * (e[..., 0] > 180) * (e[..., 3] > 200)
ys, xs = np.nonzero(warm > np.percentile(warm[warm > 0], 80)) if (warm > 0).any() else ([], [])
end.save(a.end_out, 'WEBP', quality=a.quality, method=6)

# 1) Остров без конца схода: срезать всё ниже линии среза в полосе конца.
arr = np.asarray(im).copy()
x0, _, x1, _ = box(a.end_half + 6, 0, 0)
arr[a.end[0] :, max(0, x0) : min(W, x1), 3] = 0
Image.fromarray(arr, 'RGBA').save(a.island_out, optimize=True)

# 4) Профиль краёв (для каёмки воды по контуру пирса): по строкам — насколько влево и вправо от оси досок
#    тянется непрозрачное, px картинки. Доски повторяются в игре — их профиль тоже.
STEP = 2


def profile(img: Image.Image) -> list[tuple[int, int]]:
    al = np.asarray(img)[..., 3] > 128
    c = img.width / 2
    out, last = [], (0, 0)
    for y in range(0, img.height, STEP):
        xs_ = np.nonzero(al[y])[0]
        if len(xs_):
            last = (round(c - xs_.min()), round(xs_.max() + 1 - c))
        out.append(last)
    return out


pl, en = profile(planks), profile(end)
# Нижний край конца — по столбцам (самая нижняя непрозрачная точка): между столбиками каёмка поднимается к доскам.
al_end = np.asarray(end)[..., 3] > 128
bottom = []
for x in range(0, end.width, STEP):
    ys_ = np.nonzero(al_end[:, x])[0]
    if len(ys_):
        bottom.append((round(x - end.width / 2), int(ys_.max()) + 1))
row = lambda prof: ', '.join(f'[{l}, {r}]' for l, r in prof)  # noqa: E731
ts = f"""/**
 * Профиль краёв пирса — снят с картинок досок и конца (scripts/make-pier.py), НЕ ПРАВИТЬ РУКАМИ.
 * По строкам через step px картинки: [влево, вправо] от оси досок, px картинки. В игре × масштаб острова; доски
 * повторяются вниз (как картинка), затем конец — так складывается контур, по которому плещется каёмка воды.
 */
export const PIER_PROFILE = {{
  step: {STEP},
  planks: [{row(pl)}],
  end: [{row(en)}],
  /** Нижний край конца слева направо: [x от оси, y от верха картинки конца], px картинки. */
  endBottom: [{', '.join(f'[{x}, {y}]' for x, y in bottom)}],
}} as const;
"""
open(a.shape_out, 'w', encoding='utf-8', newline='\n').write(ts)

print(f'{a.planks_out}: {planks.size}; {a.end_out}: {end.size}; {a.island_out}: {W}x{H}; профиль {a.shape_out}')
if len(xs):
    print(f"огонь фонаря на конце: glow: {{ x: {xs.mean() / end.width:.3f}, y: {ys.mean() / end.height:.3f} }}")
