import * as Phaser from 'phaser';

/**
 * Шейдеры моря (game-concept 5.1, 13): вода и свет фонаря. Оба — прямоугольник на весь видимый мир (сцена каждый
 * кадр ставит его на worldView камеры), координаты внутри шейдера — мировые px. Параметры вида — anim/config.ts.
 *
 * Вода: бесшовный тайл из water.png в два слоя разного масштаба с медленным дрейфом и лёгким искажением (живая
 * поверхность), мерцание гребней, туман дальних вод и тёмная полоса с бурунами у закрытой зоны / стены тумана.
 * Объём (решение автора 2026-12-11, реф. Don't Starve): объём даёт движение самой воды, а не наложенный свет —
 * крупная зыбь (swell.ts) перекатывает нарисованные волны: у гребня рисунок сжимается, во впадине растягивается;
 * гребни чуть светлее (толща). Бликов нет. След лодки — отдельно (wakeView.ts).
 * Под водой местами проглядывает подводный мир (решение автора 2026-12-12): куски рисунка 'world.depths' из
 * src/content/depths.ts. Зыбь их преломляет, волны закрывают, муть то прячет, то открывает.
 * Рыбные места бурлят сами (решение автора 2026-12-12, реф. Dredge): вода вспухает снизу и раздвигает нарисованные
 * волны, из глубины поднимаются и лопаются редкие пузырьки — без пены и накладок поверх моря.
 */

const HEADER = `
varying vec2 outTexCoord;
uniform vec2 uOrigin;
uniform vec2 uSize;
uniform float uTime;
vec2 worldPos() { return uOrigin + vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const WATER_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
${HEADER}
uniform sampler2D uTex;
uniform float uTile;
uniform float uDrift;
uniform float uDistort;
uniform float uShimmer;
uniform float uLayerMix;
uniform vec3 uTint;
uniform vec3 uFogColor;
uniform float uFogStart;
uniform float uFogFull;
uniform float uFogMax;
uniform float uLimitR;
uniform float uLimitLocked;
uniform float uBand;
// Зыбь: три волны [dirX, dirY, k, ω] и их высоты; крутизна (сдвиг рисунка к гребням).
uniform vec4 uWave0;
uniform vec4 uWave1;
uniform vec4 uWave2;
uniform vec3 uWaveAmp;
uniform float uSteep;
// Толща: гребни зыби чуть светлее впадин — вода там «толще» и пропускает больше света.
uniform float uCrest;
// Подводный мир: рисунок, цвет пустой воды на нём и до 4 кусков: [центр x, y, полуширина, полувысота] в мире,
// [лево, верх, право, низ] на рисунке (0..1), видимость.
uniform sampler2D uDeep;
uniform vec3 uDeepBase;
uniform vec4 uDeepBox0;
uniform vec4 uDeepBox1;
uniform vec4 uDeepBox2;
uniform vec4 uDeepBox3;
uniform vec4 uDeepArt0;
uniform vec4 uDeepArt1;
uniform vec4 uDeepArt2;
uniform vec4 uDeepArt3;
uniform vec4 uDeepAlpha;
uniform float uDeepGain;
uniform float uDeepVeil;
uniform float uDeepMurk;
uniform float uDeepMurkSize;
uniform float uDeepRefract;
uniform float uDeepRipple;
uniform float uDeepFeather;

// Точка внутри куска (> 0)? Дёшево: шум и рисунок считаются только там, где под водой что-то есть.
float deepIn(vec4 box, float alpha, vec2 p) {
  vec2 e = box.zw - abs(p - box.xy);
  return alpha > 0.0 ? min(e.x, e.y) : -1.0;
}

// Кусок рисунка в точке p: насколько он светлее или темнее пустой воды. n — шум 0..1: края растворяются неровно.
vec3 deepPart(vec4 box, vec4 art, float alpha, vec2 p, float n) {
  vec2 loc = p - box.xy;
  vec2 e = box.zw - abs(loc);
  if (alpha <= 0.0 || e.x <= 0.0 || e.y <= 0.0) return vec3(0.0);
  float f = min(box.z, box.w) * uDeepFeather;
  vec2 m = smoothstep(vec2(0.0), vec2(f), e - n * f * 0.5);
  vec2 uv = mix(art.xy, art.zw, loc / (box.zw * 2.0) + 0.5);
  return (texture2D(uDeep, vec2(uv.x, 1.0 - uv.y)).rgb - uDeepBase) * (m.x * m.y * alpha);
}

// Рыбные места: [x, y, радиус, сила 0..1]; время бурления у них общее.
uniform vec4 uBoil0;
uniform vec4 uBoil1;
uniform vec4 uBoil2;
uniform vec4 uBoil3;
uniform vec4 uBoil4;
uniform vec4 uBoil5;
uniform float uBoilTime;
uniform float uBoilPush;
uniform float uBoilShiver;
uniform float uBoilRim;
uniform float uBoilBubbles;
uniform float uBoilCloud;
uniform vec3 uBoilColor;

// Пузырь «от руки» — как всё в игре: неровная форма, мазок-полумесяц разной толщины, тёмный край, блик. q — от центра,
// R — радиус, px мира; age 0..1: всплывает и растёт, в конце лопается — мазок рвётся на штрихи, они разлетаются.
void bubble(vec2 q, float R, float age, float rnd, float keep, inout float bub, inout float ink) {
  float len = length(q);
  if (len > R * 2.1) return;
  vec2 dir = q / max(len, 0.001);
  float a = atan(q.y, q.x);
  float t = uBoilTime;
  float up = smoothstep(0.0, 0.5, age);
  float pop = smoothstep(0.68, 1.0, age);
  // Форма дышит, круглой не бывает.
  float wob = 1.0 + 0.11 * sin(a * 2.0 + rnd * 9.0 + t * 1.7) + 0.07 * sin(a * 3.0 - rnd * 17.0 - t * 1.3);
  float r = R * mix(0.35, 1.0, up) * wob * (1.0 + 0.55 * pop);
  // Свет слева сверху: с той стороны мазок тонкий и рвётся, снизу справа — жирный.
  float side = dot(dir, vec2(0.64, 0.77));
  float thick = R * mix(0.05, 0.3, smoothstep(-0.5, 0.95, side + 0.25 * sin(a * 5.0 + rnd * 30.0))) * (1.0 - 0.65 * pop);
  float tear = smoothstep(-0.95, -0.6, side + 0.3 * sin(a * 2.0 + rnd * 12.0));
  // Лопнул: остаются три-четыре штриха.
  float dash = smoothstep(pop * 1.5 - 0.75, pop * 1.5 - 0.35, sin(a * 3.0 + rnd * 20.0) + 0.35 * sin(a * 5.0 + rnd * 7.0));
  float gap = abs(len - r + thick * 0.4);
  float line = (1.0 - smoothstep(thick * 0.5, thick * 0.5 + 1.1, gap)) * max(tear, pop) * mix(1.0, dash, step(0.001, pop));
  // Блик — косой мазок.
  vec2 g = vec2(q.x * 0.77 - q.y * 0.64, q.x * 0.64 + q.y * 0.77) - vec2(0.0, -0.5 * r);
  float glint = 1.0 - smoothstep(0.55, 1.15, length(g / vec2(R * 0.3, R * 0.13)));
  float vis = keep * (1.0 - smoothstep(0.82, 1.0, age));
  float deep = mix(0.25, 1.0, up);
  bub = max(bub, max(line, glint * (1.0 - smoothstep(0.0, 0.35, pop)) * up) * vis * deep);
  // Тёмный край и тень внутри: пузырь лежит в воде, а не поверх неё.
  float rimInk = 1.0 - smoothstep(0.4, 1.9, abs(len - r - thick * 0.25 - 0.9));
  float body = (1.0 - smoothstep(r * 0.5, r, len)) * 0.4;
  ink = max(ink, max(rimInk * 0.8 * mix(1.0, dash, step(0.001, pop)), body * (1.0 - pop)) * vis * deep);
}

// Пузыри слоя: сетка с шагом size px, в клетке не больше одного; гроздьями — в одних местах много, в других нет.
void bubbles(vec2 v, float size, float share, vec2 seed, float area, inout float bub, inout float ink) {
  float t = uBoilTime;
  vec2 g = vec2(v.x * 0.94 - v.y * 0.342, v.x * 0.342 + v.y * 0.94) / size;
  vec2 cell = floor(g);
  float life = 1.9 + 1.9 * hash(cell + seed);
  float q = t / life + hash(cell + 11.0 + seed);
  float born = floor(q);
  float crowd = vnoise(cell * size * 0.013 + vec2(born * 0.37, t * 0.06) + seed);
  if (hash(cell + born * 1.37 + seed) >= share * 0.9 * smoothstep(0.36, 0.7, crowd)) return;
  float rnd = hash(cell * 1.3 + born + seed);
  vec2 c = cell + 0.34 + 0.32 * vec2(hash(cell + born), hash(cell - born - 5.0));
  // Поворот сетки возвращаем: свет у всех пузырей с одной стороны.
  vec2 o = (g - c) * size;
  vec2 back = vec2(o.x * 0.94 + o.y * 0.342, -o.x * 0.342 + o.y * 0.94);
  bubble(back, size * mix(0.09, 0.21, rnd * rnd), q - born, rnd, area, bub, ink);
}

// Бурление места s в точке w: shift — куда сдвинут рисунок воды, rim — светлый край вспухшей воды,
// dome — мутная взбитая вода, что поднимается снизу, bub — пузыри (мазки), ink — их тёмный край.
void boil(vec4 s, vec2 w, inout vec2 shift, inout float rim, inout float bub, inout float ink, inout float dome) {
  vec2 v = w - s.xy;
  float d = length(v) / s.z;
  if (s.w <= 0.0 || d > 1.3) return;
  float t = uBoilTime;
  vec2 seed = fract(s.xy * 0.0137);
  float n = vnoise(w * 0.011 + vec2(t * 0.12, -t * 0.1));
  float area = s.w * (1.0 - smoothstep(0.5, 1.05, d + (n - 0.5) * 0.45));
  if (area <= 0.0) return;
  // Мелкая дрожь поверхности: рисунок волн шевелится сильнее, чем вокруг.
  vec2 shiver = vec2(vnoise(w * 0.03 + vec2(t * 0.9, 0.0)), vnoise(w * 0.03 + vec2(7.0, -t * 0.8))) - 0.5;
  shift += shiver * uBoilShiver * area;
  // «Котлы»: вода поднимается снизу, вспухает куполом и расходится.
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float life = 2.0 + 1.6 * hash(vec2(fi, seed.x));
    float q = t / life + hash(vec2(seed.y, fi + 3.0));
    float born = floor(q);
    float ph = q - born;
    float a = hash(vec2(born, fi * 1.7) + seed) * 6.2832;
    float far = sqrt(hash(vec2(fi * 2.3, born) + seed.yx)) * 0.78 * s.z;
    vec2 c = v - vec2(cos(a), sin(a)) * far;
    float size = mix(10.0, 48.0 + 46.0 * hash(vec2(born + 5.0, fi)), 1.0 - (1.0 - ph) * (1.0 - ph));
    float r = length(c + shiver * 22.0);
    if (r > size * 1.4) continue;
    float fade = smoothstep(0.0, 0.2, ph) * (1.0 - ph) * area;
    shift -= c / (r + 6.0) * size * uBoilPush * fade * (1.0 - smoothstep(0.0, size, r)) * smoothstep(0.0, size * 0.3, r);
    dome = max(dome, (1.0 - smoothstep(size * 0.1, size, r)) * fade * (0.55 + 0.45 * n));
    float edge = smoothstep(size * 0.72, size, r) * (1.0 - smoothstep(size, size * 1.22, r));
    rim = max(rim, edge * fade * smoothstep(0.3, 0.62, vnoise(w * 0.035 + born * 3.1)));
  }
  bubbles(v, 46.0, 1.0, seed, area, bub, ink);
  bubbles(v + 19.0, 25.0, 0.5, seed + 3.7, area, bub, ink);
}

void wave(vec4 wv, float a, vec2 w, float t, inout float h, inout vec2 g, inout vec2 disp) {
  float ph = wv.z * dot(wv.xy, w) - wv.w * t;
  float c = cos(ph);
  h += a * sin(ph);
  g += a * wv.z * c * wv.xy;
  disp += wv.xy * (a * uSteep * c);
}

void main() {
  vec2 w = worldPos();
  float t = uTime;

  // Зыбь: высота, наклон и сдвиг рисунка к гребням (рисунок текстуры изгибается по волне).
  float h = 0.0;
  vec2 g = vec2(0.0);
  vec2 disp = vec2(0.0);
  wave(uWave0, uWaveAmp.x, w, t, h, g, disp);
  wave(uWave1, uWaveAmp.y, w, t, h, g, disp);
  wave(uWave2, uWaveAmp.z, w, t, h, g, disp);
  float ampSum = max(1.0, uWaveAmp.x + uWaveAmp.y + uWaveAmp.z);

  // Рыбные места: вода вспухает и раздвигает нарисованные волны.
  vec2 shift = vec2(0.0);
  float rim = 0.0;
  float bub = 0.0;
  float ink = 0.0;
  float dome = 0.0;
  boil(uBoil0, w, shift, rim, bub, ink, dome);
  boil(uBoil1, w, shift, rim, bub, ink, dome);
  boil(uBoil2, w, shift, rim, bub, ink, dome);
  boil(uBoil3, w, shift, rim, bub, ink, dome);
  boil(uBoil4, w, shift, rim, bub, ink, dome);
  boil(uBoil5, w, shift, rim, bub, ink, dome);

  vec2 p = w + disp + shift;
  vec2 uv = p / uTile;
  vec2 d = vec2(sin(uv.y * 6.3 + t * 0.7) + sin(uv.x * 3.1 - t * 0.45),
                cos(uv.x * 5.2 + t * 0.55) + sin(uv.y * 4.1 + t * 0.4)) * uDistort;
  vec2 uvA = uv + d + vec2(t * 0.011, t * 0.006) * uDrift;
  vec3 a = texture2D(uTex, uvA).rgb;
  vec3 b = texture2D(uTex, uv * 0.71 + vec2(0.37, 0.11) - d * 0.8 + vec2(-t * 0.008, t * 0.012) * uDrift).rgb;
  float m = vnoise(w * 0.00045 + vec2(t * 0.02, -t * 0.015));
  vec3 col = mix(a, b, uLayerMix * (0.4 + 0.6 * m));

  float l = dot(col, vec3(0.299, 0.587, 0.114));

  // Толща воды: на гребнях светлее, во впадинах темнее (без наложенного света — объём даёт само движение воды).
  col *= 1.0 + uCrest * h / ampSum;

  col += smoothstep(0.28, 0.55, l) * uShimmer * (0.5 + 0.5 * sin(t * 2.3 + w.x * 0.021 + w.y * 0.017));
  col *= uTint;

  float r = length(w);
  float fog = smoothstep(uFogStart, uFogFull, r) * uFogMax * (0.75 + 0.25 * m);
  col = mix(col, uFogColor, fog);

  // Подводный мир: виден в прозрачной воде между волнами, зыбь его преломляет, муть медленно плывёт.
  // После тумана — иначе он закрасил бы провалы, и в дальних водах дна не было бы видно.
  if (dot(uDeepAlpha, vec4(1.0)) > 0.0) {
    vec2 rip = vec2(sin(w.y * 0.031 + w.x * 0.011 + t * 1.1), cos(w.x * 0.027 - w.y * 0.009 - t * 0.9));
    vec2 q = w - g * uDeepRefract + rip * uDeepRipple;
    float inside = max(max(deepIn(uDeepBox0, uDeepAlpha.x, q), deepIn(uDeepBox1, uDeepAlpha.y, q)),
      max(deepIn(uDeepBox2, uDeepAlpha.z, q), deepIn(uDeepBox3, uDeepAlpha.w, q)));
    if (inside > 0.0) {
      float n1 = vnoise(w / uDeepMurkSize + vec2(t * 0.05, -t * 0.035));
      float n2 = vnoise(w / (uDeepMurkSize * 0.4) - vec2(t * 0.06, t * 0.045));
      vec3 deep = deepPart(uDeepBox0, uDeepArt0, uDeepAlpha.x, q, n2) + deepPart(uDeepBox1, uDeepArt1, uDeepAlpha.y, q, n2)
        + deepPart(uDeepBox2, uDeepArt2, uDeepAlpha.z, q, n2) + deepPart(uDeepBox3, uDeepArt3, uDeepAlpha.w, q, n2);
      float murk = n1 * 0.65 + n2 * 0.35;
      float clear = mix(1.0, smoothstep(0.3, 0.62, murk), uDeepMurk);
      float veil = 1.0 - uDeepVeil * smoothstep(0.12, 0.34, l);
      float k = uDeepGain * clear * veil * (1.0 - 0.4 * fog);
      // Светлое прибавляется, тёмное (провалы) глубже затемняет саму воду — оттенок воды сохраняется.
      vec3 lum = vec3(0.299, 0.587, 0.114);
      float pit = dot(min(deep, 0.0), lum) / dot(uDeepBase, lum);
      col = col * max(0.1, 1.0 + pit * k) + max(deep, 0.0) * k;
    }
  }

  // Вспухшая вода и её края светлеют цветом гребней волн, пузырьки — он же, ярче.
  col = mix(col, uBoilColor, max(rim * uBoilRim, dome * uBoilCloud));
  col *= 1.0 - 0.6 * ink * uBoilBubbles;
  col = mix(col, uBoilColor, bub * uBoilBubbles);

  // Граница: закрытая зона (буруны и тёмная вода) или стена тумана.
  float edge = uLimitR - r;
  float nn = vnoise(w * 0.01 + vec2(t * 0.3, t * 0.2));
  float beyond = smoothstep(uBand * 0.2, -uBand * 0.6, edge);
  if (uLimitLocked > 0.5) {
    col = mix(col, col * 0.35, beyond);
    float foam = smoothstep(uBand * 0.5, 0.0, abs(edge - uBand * 0.25 + (nn - 0.5) * uBand * 0.6));
    col += vec3(0.75, 0.9, 0.95) * foam * (0.25 + 0.35 * nn);
  } else {
    col = mix(col, uFogColor, smoothstep(uBand * 3.0, -uBand, edge));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

const LIGHT_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
${HEADER}
uniform vec2 uCenter;
uniform vec2 uDir;
uniform float uRadius;
uniform float uSoft;
uniform float uStretch;
uniform float uDark;
uniform vec3 uDarkColor;
uniform vec3 uWarm;
uniform float uWarmAmount;
uniform float uFlicker;
// Фонарь на конце пирса: свой тёплый круг, горит всегда (решение автора 2026-12-11).
uniform vec2 uLamp;
uniform float uLampRadius;
uniform float uLampSoft;
uniform float uLampWarm;
uniform float uLampFlicker;
// Рыбные места: тьма над ними чуть прозрачнее — бурление можно заметить издали.
uniform vec4 uBoil0;
uniform vec4 uBoil1;
uniform vec4 uBoil2;
uniform vec4 uBoil3;
uniform vec4 uBoil4;
uniform vec4 uBoil5;
uniform float uBoilNight;
float spot(vec4 s, vec2 w) { return s.w * (1.0 - smoothstep(0.25, 1.05, length(w - s.xy) / s.z)); }
void main() {
  vec2 w = worldPos();
  vec2 p = w - uCenter;
  // Вытянуть круг вперёд по курсу: вдоль курса расстояние «короче».
  float along = dot(p, uDir);
  float side = dot(p, vec2(-uDir.y, uDir.x));
  float k = along > 0.0 ? 1.0 / uStretch : 1.0;
  float dist = length(vec2(along * k, side));
  float n = vnoise(w * 0.004 + vec2(uTime * 0.8, -uTime * 0.6));
  float rad = max(0.0, uRadius * (1.0 + uFlicker * (n - 0.5)));
  float lit = 1.0 - smoothstep(rad * (1.0 - uSoft), rad, dist);
  // Фонарь причала: круг со своим мерцанием; освещённое — где светит хоть один из фонарей.
  float ld = length(w - uLamp);
  float ln = vnoise(uLamp * 0.01 + vec2(uTime * 1.3, uTime * 0.9));
  float lrad = max(0.0, uLampRadius * (1.0 + uLampFlicker * (ln - 0.5)));
  float lampLit = lrad > 0.0 ? 1.0 - smoothstep(lrad * (1.0 - uLampSoft), lrad, ld) : 0.0;
  lit = max(lit, lampLit);
  float seen = max(max(spot(uBoil0, w), spot(uBoil1, w)), max(spot(uBoil2, w), spot(uBoil3, w)));
  seen = max(seen, max(spot(uBoil4, w), spot(uBoil5, w)));
  float alpha = uDark * (1.0 - lit) * (1.0 - uBoilNight * seen);
  vec3 col = uDarkColor;
  // Тёплое свечение у фонаря — поверх воды (премультиплицированный альфа: цвет добавляется).
  float warm = (1.0 - smoothstep(0.0, rad * 0.8, dist)) * uWarmAmount * (0.85 + 0.3 * n);
  warm += lrad > 0.0 ? (1.0 - smoothstep(0.0, lrad * 0.85, ld)) * uLampWarm * (0.8 + 0.4 * ln) : 0.0;
  gl_FragColor = vec4(col * alpha + uWarm * warm, alpha);
}
`;

/** Прямоугольник-шейдер на весь видимый мир. */
abstract class WorldQuad {
  readonly obj: Phaser.GameObjects.Shader;
  protected time = 0;

  constructor(scene: Phaser.Scene, name: string, frag: string, textures: string[] = []) {
    this.obj = scene.add.shader(
      {
        name,
        shaderName: name,
        fragmentSource: frag,
        setupUniforms: (set: (n: string, v: unknown) => void) => this.uniforms(set),
      },
      0,
      0,
      16,
      16,
      textures,
    );
    this.obj.setOrigin(0, 0);
  }

  /** Поставить на видимую область камеры (с запасом — на тряску и зум-толчок). */
  fit(view: Phaser.Geom.Rectangle, timeSec: number): void {
    const pad = Math.max(view.width, view.height) * 0.08;
    this.obj.setPosition(view.x - pad, view.y - pad);
    this.obj.setSize(view.width + pad * 2, view.height + pad * 2);
    this.time = timeSec;
  }

  protected base(set: (n: string, v: unknown) => void): void {
    set('uOrigin', [this.obj.x, this.obj.y]);
    set('uSize', [this.obj.width, this.obj.height]);
    set('uTime', this.time);
  }

  protected abstract uniforms(set: (n: string, v: unknown) => void): void;
}

export interface WaterParams {
  tile: number;
  drift: number;
  distort: number;
  shimmer: number;
  layerMix: number;
  tint: readonly [number, number, number];
  fogColor: readonly [number, number, number];
  fogStart: number;
  fogFull: number;
  fogMax: number;
  limitR: number;
  limitLocked: boolean;
  band: number;
  waves: readonly { v: readonly [number, number, number, number]; amp: number }[];
  steep: number;
  crest: number;
  depths: DepthsParams;
  boil: BoilParams;
}

/** Рыбное место для шейдеров: где, радиус, сила бурления 0..1. */
export interface BoilSpot {
  x: number;
  y: number;
  r: number;
  level: number;
}

/** Сколько рыбных мест шейдеры рисуют одновременно. */
export const BOIL_SLOTS = 6;

export interface BoilParams {
  spots: readonly BoilSpot[];
  time: number;
  push: number;
  shiver: number;
  rim: number;
  bubbles: number;
  cloud: number;
  color: readonly [number, number, number];
}

function setBoilSpots(set: (n: string, v: unknown) => void, spots: readonly BoilSpot[]): void {
  for (let i = 0; i < BOIL_SLOTS; i++) {
    const s = spots[i];
    set(`uBoil${i}`, s ? [s.x, s.y, s.r, s.level] : [0, 0, 1, 0]);
  }
}

/** Сколько подводных мест шейдер воды рисует одновременно. */
export const DEPTH_SLOTS = 4;

export interface DepthsParams {
  base: readonly [number, number, number];
  /** Видимые места (не больше DEPTH_SLOTS): box — центр и половины размера в мире, art — кусок рисунка 0..1. */
  items: readonly { box: readonly [number, number, number, number]; art: readonly [number, number, number, number]; alpha: number }[];
  gain: number;
  veil: number;
  murk: number;
  murkSize: number;
  refract: number;
  ripple: number;
  feather: number;
}

export class WaterLayer extends WorldQuad {
  params!: WaterParams;

  constructor(scene: Phaser.Scene, texture: string, depths: string) {
    super(scene, 'pgf-water', WATER_FRAG, [texture, depths]);
  }

  protected uniforms(set: (n: string, v: unknown) => void): void {
    const p = this.params;
    if (!p) return;
    this.base(set);
    set('uTex', 0);
    set('uTile', p.tile);
    set('uDrift', p.drift);
    set('uDistort', p.distort);
    set('uShimmer', p.shimmer);
    set('uLayerMix', p.layerMix);
    set('uTint', [...p.tint]);
    set('uFogColor', [...p.fogColor]);
    set('uFogStart', p.fogStart);
    set('uFogFull', p.fogFull);
    set('uFogMax', p.fogMax);
    set('uLimitR', p.limitR);
    set('uLimitLocked', p.limitLocked ? 1 : 0);
    set('uBand', p.band);
    const w = (i: number) => p.waves[i] ?? { v: [1, 0, 0, 0] as const, amp: 0 };
    set('uWave0', [...w(0).v]);
    set('uWave1', [...w(1).v]);
    set('uWave2', [...w(2).v]);
    set('uWaveAmp', [w(0).amp, w(1).amp, w(2).amp]);
    set('uSteep', p.steep);
    set('uCrest', p.crest);
    const d = p.depths;
    set('uDeep', 1);
    set('uDeepBase', [...d.base]);
    for (let i = 0; i < DEPTH_SLOTS; i++) {
      const it = d.items[i];
      set(`uDeepBox${i}`, it ? [...it.box] : [0, 0, 1, 1]);
      set(`uDeepArt${i}`, it ? [...it.art] : [0, 0, 1, 1]);
    }
    set(
      'uDeepAlpha',
      Array.from({ length: DEPTH_SLOTS }, (_, i) => d.items[i]?.alpha ?? 0),
    );
    set('uDeepGain', d.gain);
    set('uDeepVeil', d.veil);
    set('uDeepMurk', d.murk);
    set('uDeepMurkSize', d.murkSize);
    set('uDeepRefract', d.refract);
    set('uDeepRipple', d.ripple);
    set('uDeepFeather', d.feather);
    const b = p.boil;
    setBoilSpots(set, b.spots);
    set('uBoilTime', b.time);
    set('uBoilPush', b.push);
    set('uBoilShiver', b.shiver);
    set('uBoilRim', b.rim);
    set('uBoilBubbles', b.bubbles);
    set('uBoilCloud', b.cloud);
    set('uBoilColor', [...b.color]);
  }
}

export interface LightParams {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  radius: number;
  soft: number;
  stretch: number;
  dark: number;
  darkColor: readonly [number, number, number];
  warm: readonly [number, number, number];
  warmAmount: number;
  flicker: number;
  /** Фонарь причала: где, радиус круга (0 — нет), мягкость края, тёплый отсвет, мерцание. */
  lamp: { x: number; y: number; radius: number; soft: number; warm: number; flicker: number };
  /** Рыбные места и насколько тьма над ними прозрачнее, 0..1. */
  spots: readonly BoilSpot[];
  spotsSeen: number;
}

export class LightLayer extends WorldQuad {
  params!: LightParams;

  constructor(scene: Phaser.Scene) {
    super(scene, 'pgf-light', LIGHT_FRAG);
    // Шейдер выдаёт премультиплицированный цвет: тьма поверх + тёплое свечение добавляется.
    this.obj.setBlendMode(Phaser.BlendModes.NORMAL);
  }

  protected uniforms(set: (n: string, v: unknown) => void): void {
    const p = this.params;
    if (!p) return;
    this.base(set);
    set('uCenter', [p.x, p.y]);
    set('uDir', [p.dirX, p.dirY]);
    set('uRadius', p.radius);
    set('uSoft', p.soft);
    set('uStretch', p.stretch);
    set('uDark', p.dark);
    set('uDarkColor', [...p.darkColor]);
    set('uWarm', [...p.warm]);
    set('uWarmAmount', p.warmAmount);
    set('uFlicker', p.flicker);
    set('uLamp', [p.lamp.x, p.lamp.y]);
    set('uLampRadius', p.lamp.radius);
    set('uLampSoft', p.lamp.soft);
    set('uLampWarm', p.lamp.warm);
    set('uLampFlicker', p.lamp.flicker);
    setBoilSpots(set, p.spots);
    set('uBoilNight', p.spotsSeen);
  }
}

/** '#RRGGBB' → [r, g, b] 0..1 для шейдера. */
export function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
