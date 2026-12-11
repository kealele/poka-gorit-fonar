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

  vec2 p = w + disp;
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
  float alpha = uDark * (1.0 - lit);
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
}

export class WaterLayer extends WorldQuad {
  params!: WaterParams;

  constructor(scene: Phaser.Scene, texture: string) {
    super(scene, 'pgf-water', WATER_FRAG, [texture]);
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
  }
}

/** '#RRGGBB' → [r, g, b] 0..1 для шейдера. */
export function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
