"""Снять с картинки острова контур берега и точку схода к воде → src/content/island.ts (данные для ядра).

Контур — внешняя граница непрозрачной части (прозрачность > 50 %), упрощённая до --tolerance px картинки.
Координаты нормированы: центр картинки — (0, 0), длинная сторона картинки = 1 (в мире умножаются на
BALANCE.world.islandSize). Сход — нижний край настила у центра картинки: к нему примыкает пирс.
Заменил картинку острова — перезапусти скрипт (он перезаписывает src/content/island.ts).

Пример:
  python scripts/make-island-shape.py assets/source/world/island1-cut.png src/content/island.ts
"""
import argparse
import math

import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('dst')
p.add_argument('--step', type=int, default=4, help='шаг сетки трассировки, px картинки')
p.add_argument('--tolerance', type=float, default=5, help='допуск упрощения, px картинки')
p.add_argument('--landing-band', type=float, default=0.03, help='полуширина полосы поиска схода у центра (доля ширины)')
a = p.parse_args()

im = Image.open(a.src)
A = np.asarray(im.getchannel('A'), dtype=np.float32) / 255
H, W = A.shape
L = max(W, H)

# Сетка: клетка непрозрачна, если в среднем прозрачность > 50 % (сглаживает шум края).
s = a.step
gh, gw = H // s, W // s
grid = A[: gh * s, : gw * s].reshape(gh, s, gw, s).mean(axis=(1, 3)) > 0.5
grid = np.pad(grid, 1)

# Трассировка внешней границы (обход соседей по Муру) от самой верхней-левой непрозрачной клетки.
ys, xs = np.nonzero(grid)
i0 = int(np.lexsort((xs, ys))[0])
start = (int(ys[i0]), int(xs[i0]))
N8 = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
contour = [start]
cur, back = start, 6  # пришли «слева»
while True:
    for k in range(8):
        d = (back + 1 + k) % 8
        ny, nx = cur[0] + N8[d][0], cur[1] + N8[d][1]
        if grid[ny, nx]:
            back = (d + 4) % 8
            cur = (ny, nx)
            break
    else:
        break  # одиночная клетка
    if cur == start and len(contour) > 2:
        break
    contour.append(cur)
    if len(contour) > 200000:
        raise SystemExit('контур не замкнулся')

pts = [((x - 1 + 0.5) * s, (y - 1 + 0.5) * s) for y, x in contour]  # центр клетки, px картинки


def simplify(points, tol):
    """Дуглас — Пекер для замкнутого контура."""

    def dp(seg):
        if len(seg) < 3:
            return seg
        (x1, y1), (x2, y2) = seg[0], seg[-1]
        dx, dy = x2 - x1, y2 - y1
        n = math.hypot(dx, dy) or 1e-9
        dists = [abs(dy * (x - x1) - dx * (y - y1)) / n for x, y in seg[1:-1]]
        j = int(np.argmax(dists))
        if dists[j] <= tol:
            return [seg[0], seg[-1]]
        left = dp(seg[: j + 2])
        return left[:-1] + dp(seg[j + 1 :])

    far = max(range(len(points)), key=lambda k: (points[k][0] - points[0][0]) ** 2 + (points[k][1] - points[0][1]) ** 2)
    first = dp(points[: far + 1])
    second = dp(points[far:] + [points[0]])
    return first[:-1] + second[:-1]


shore = simplify(pts, a.tolerance)
# Обход по часовой на экране (y вниз) — для ядра неважно, но стабильно между запусками.
area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(shore, shore[1:] + shore[:1]))
if area < 0:
    shore.reverse()

# Сход: самый нижний непрозрачный пиксель в полосе у центра; середина настила — по строке чуть выше.
band = max(2, int(W * a.landing_band))
cols = range(W // 2 - band, W // 2 + band)
bottom = max(int(np.nonzero(A[:, x] > 0.5)[0].max()) for x in cols)
row = A[bottom - 6] > 0.5
# Середина настила — весь непрерывный ряд досок, в котором лежит центр полосы (не только сама полоса поиска).
x_lo = x_hi = W // 2
if row[W // 2]:
    while x_lo > 0 and row[x_lo - 1]:
        x_lo -= 1
    while x_hi < W - 1 and row[x_hi + 1]:
        x_hi += 1
landing_x = (x_lo + x_hi) / 2

norm = lambda x, y: (round((x - W / 2) / L, 4), round((y - H / 2) / L, 4))  # noqa: E731
shore_n = [norm(x, y) for x, y in shore]
landing_n = norm(landing_x, bottom + 1)

lines = '\n'.join('    ' + ' '.join(f'[{x}, {y}],' for x, y in shore_n[i : i + 6]) for i in range(0, len(shore_n), 6))
ts = f"""// biome-ignore-all lint/suspicious/noApproximativeNumericConstant: координаты сняты с картинки, совпадения с π и т.п. случайны
import type {{ IslandDef }} from '@core/content/types';

/**
 * Остров с деревней: контур берега и сход к воде, сняты с картинки 'world.island' скриптом
 *   python scripts/make-island-shape.py {a.src.replace(chr(92), '/')} src/content/island.ts
 * НЕ ПРАВИТЬ РУКАМИ — заменил картинку острова, перезапусти скрипт.
 * Координаты: центр картинки — (0, 0), длинная сторона картинки = 1; в мире × BALANCE.world.islandSize.
 * Берег — граница столкновений лодки; к сходу (landing) примыкает пирс причала.
 */
export const ISLAND: IslandDef = {{
  landing: [{landing_n[0]}, {landing_n[1]}],
  shore: [
{lines}
  ],
}};
"""
open(a.dst, 'w', encoding='utf-8', newline='\n').write(ts)
print(f'{a.dst}: берег {len(shore_n)} точек (из {len(pts)}), сход {landing_n}, картинка {W}x{H}')
