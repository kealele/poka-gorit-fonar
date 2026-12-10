import * as Phaser from 'phaser';

/**
 * Шейдеры моря (game-concept 5.1, 13): вода и свет фонаря. Оба — прямоугольник на весь видимый мир (сцена каждый
 * кадр ставит его на worldView камеры), координаты внутри шейдера — мировые px. Параметры вида — anim/config.ts.
 *
 * Вода: бесшовный тайл из water.png в два слоя разного масштаба с медленным дрейфом и лёгким искажением (живая
 * поверхность), мерцание гребней, туман дальних вод и тёмная полоса с бурунами у закрытой зоны / стены тумана.
 * Свет: тьма вокруг, тёплый круг у лодки, чуть вытянутый вперёд по курсу; снаружи вода едва видна (решение 2026-12-09).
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
void main() {
  vec2 w = worldPos();
  vec2 uv = w / uTile;
  float t = uTime;
  vec2 d = vec2(sin(uv.y * 6.3 + t * 0.7) + sin(uv.x * 3.1 - t * 0.45),
                cos(uv.x * 5.2 + t * 0.55) + sin(uv.y * 4.1 + t * 0.4)) * uDistort;
  vec3 a = texture2D(uTex, uv + d + vec2(t * 0.011, t * 0.006) * uDrift).rgb;
  vec3 b = texture2D(uTex, uv * 0.71 + vec2(0.37, 0.11) - d * 0.8 + vec2(-t * 0.008, t * 0.012) * uDrift).rgb;
  float m = vnoise(w * 0.00045 + vec2(t * 0.02, -t * 0.015));
  vec3 col = mix(a, b, uLayerMix * (0.4 + 0.6 * m));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col += smoothstep(0.28, 0.55, l) * uShimmer * (0.5 + 0.5 * sin(t * 2.3 + w.x * 0.021 + w.y * 0.017));
  col *= uTint;

  float r = length(w);
  float fog = smoothstep(uFogStart, uFogFull, r) * uFogMax * (0.75 + 0.25 * m);
  col = mix(col, uFogColor, fog);

  // Граница: закрытая зона (буруны и тёмная вода) или стена тумана.
  float edge = uLimitR - r;
  float n = vnoise(w * 0.01 + vec2(t * 0.3, t * 0.2));
  float beyond = smoothstep(uBand * 0.2, -uBand * 0.6, edge);
  if (uLimitLocked > 0.5) {
    col = mix(col, col * 0.35, beyond);
    float foam = smoothstep(uBand * 0.5, 0.0, abs(edge - uBand * 0.25 + (n - 0.5) * uBand * 0.6));
    col += vec3(0.75, 0.9, 0.95) * foam * (0.25 + 0.35 * n);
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
  float alpha = uDark * (1.0 - lit);
  vec3 col = uDarkColor;
  // Тёплое свечение у фонаря — поверх воды (премультиплицированный альфа: цвет добавляется).
  float warm = (1.0 - smoothstep(0.0, rad * 0.8, dist)) * uWarmAmount * (0.85 + 0.3 * n);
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
  }
}

/** '#RRGGBB' → [r, g, b] 0..1 для шейдера. */
export function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
