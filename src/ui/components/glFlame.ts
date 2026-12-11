import { TOKENS } from '../tokens';
import { Flame } from './flame';

/**
 * Огонь фонаря шейдером (решение автора 2026-12-11: «реалистичнее, больше деталей и движения»).
 * Своя маленькая WebGL-канва поверх стекла (класс lantern__flame — размер и положение в styles.css):
 *  - по пламени снизу вверх бежит турбулентный шум (два слоя с искажением) — рвёт края, отрывает языки у кончика;
 *  - цвет — по «температуре»: красный край → оранжевый → золотой → почти белая сердцевина (цвета — токены);
 *  - голубое основание, тёмная зона прямо над фитилём, фитиль с тлеющим концом, мягкий ореол;
 *  - всё пламя медленно гнётся потоком воздуха, кончик мелко дрожит; agitation — неспокойнее на исходе света.
 * Разрешение канвы — по её размеру на экране × DPR (гладко на любом масштабе). Нет WebGL — векторный Flame.
 */

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uTime;
uniform float uAgit;
uniform vec3 uCore;
uniform vec3 uGold;
uniform vec3 uOrange;
uniform vec3 uEmber;
uniform vec3 uBlue;
uniform vec3 uDark;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  float t = uTime;
  // Одни единицы по x и y (канва 1:2), фитиль — в 7 % от низа.
  vec2 p = vec2((vUv.x - 0.5) * 0.5, vUv.y - 0.07);
  // Высота «дышит».
  float H = 0.66 * (1.0 + 0.09 * uAgit * (noise(vec2(t * 2.3, 3.1)) - 0.5) * 2.0);
  float h = p.y / H;
  float hc = clamp(h, 0.0, 1.0);
  // Поток воздуха гнёт пламя: сильнее к кончику; медленная волна + быстрая дрожь.
  float sway = (noise(vec2(t * 0.8, 1.3)) - 0.5) * 0.11 + (noise(vec2(t * 3.3, 7.7)) - 0.5) * 0.04;
  p.x -= sway * uAgit * hc * hc;
  // Турбулентность поднимается вверх (искажённый шум).
  vec2 q = vec2(p.x * 7.0, p.y * 4.2 - t * 2.4);
  float warp = fbm(q + vec2(0.0, -t * 0.8));
  float turb = fbm(q * 1.7 + vec2(warp * 1.9, -t * 3.6));
  p.x += (turb - 0.5) * 0.075 * smoothstep(0.08, 1.0, h) * uAgit;
  // Капля: круглое брюшко (центр чуть выше фитиля) и вытянутый кончик.
  float R0 = 0.122;
  float cy = 0.07;
  float k = clamp((p.y - cy) / (H - cy), 0.0, 1.0);
  float r = R0 * pow(1.0 - k, 0.9) * (1.0 + 0.12 * sin(k * 3.1416));
  float dist = p.y >= cy ? abs(p.x) : length(vec2(p.x, (p.y - cy) * 1.25));
  float shape = 1.0 - smoothstep(r * 0.42, r, dist);
  shape *= 1.0 - smoothstep(0.9, 1.05, h);
  // «Температура»: к кончику остывает; шум внутри пламени выедает край — у кончика отрываются языки.
  float T = shape * (1.1 - 0.6 * hc + (0.47 - turb) * 1.1 * hc);
  T = clamp(T, 0.0, 1.0);
  // Сердцевина горячее в середине тела; над самим фитилём — тёмная зона.
  float core = (1.0 - smoothstep(r * 0.08, r * 0.42, abs(p.x))) * smoothstep(0.08, 0.22, h) * (1.0 - smoothstep(0.26, 0.6, h));
  float dark = exp(-pow(p.x / (r * 0.42 + 0.001), 2.0)) * exp(-pow((p.y - 0.032) / 0.032, 2.0));
  float heat = T * 0.86 + 0.32 * core - 0.5 * dark * shape;
  vec3 col = uEmber;
  col = mix(col, uOrange, smoothstep(0.2, 0.48, heat));
  col = mix(col, uGold, smoothstep(0.5, 0.76, heat));
  col = mix(col, uCore, smoothstep(0.84, 1.02, heat));
  // Край мягкий: красноватая полупрозрачная кайма переходит в прозрачность.
  float a = smoothstep(0.02, 0.42, T);
  // Голубое основание у фитиля.
  float blue = exp(-pow(p.x / (r * 1.1 + 0.001), 2.0)) * exp(-pow((p.y + 0.004) / 0.028, 2.0)) * 0.8;
  col = mix(col, uBlue, blue * (1.0 - smoothstep(0.3, 0.65, heat)));
  a = max(a, blue * 0.55);
  // Мягкий ореол вокруг (премультиплицированный альфа).
  float halo = exp(-pow(p.x / 0.15, 2.0)) * exp(-pow((h - 0.36) / 0.55, 2.0)) * 0.2 * (0.9 + 0.2 * noise(vec2(t * 4.0, 0.5)));
  // Ореол гаснет до нуля к краям канвы — без видимого прямоугольника.
  halo *= (1.0 - smoothstep(0.15, 0.245, abs(p.x))) * smoothstep(-0.07, 0.0, p.y) * (1.0 - smoothstep(0.78, 0.92, vUv.y));
  vec3 outc = col * a + uOrange * halo * (1.0 - a);
  float outa = a + halo * (1.0 - a);
  // Фитиль: тёмный, чуть загнут, конец тлеет.
  float bend = 0.012 * clamp((p.y + 0.035) / 0.06, 0.0, 1.0);
  float wick = (1.0 - smoothstep(0.0022, 0.0042, abs(p.x - bend))) * step(-0.035, p.y) * step(p.y, 0.024);
  outc = mix(outc, uDark, wick * 0.92);
  outa = max(outa, wick * 0.92);
  float ember = exp(-pow(length(vec2(p.x - 0.012, p.y - 0.024)) / 0.006, 2.0)) * (0.75 + 0.25 * noise(vec2(t * 6.0, 2.0)));
  outc += uEmber * ember;
  outa = max(outa, ember);
  gl_FragColor = vec4(outc, outa);
}`;

/** '#RRGGBB' → [r, g, b] 0..1. */
function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Огонь фонаря: шейдер, а где WebGL нет — векторный. */
export interface FlameView {
  readonly el: Element;
  draw(t: number, agitation: number): void;
}

export function createFlame(): FlameView {
  return GlFlame.create() ?? new Flame();
}

/** Предел разрешения канвы (высота, px): огонь на экране не крупнее ≈ 100 px × uiScale × DPR. */
const MAX_H = 512;

class GlFlame implements FlameView {
  readonly el: HTMLCanvasElement;
  private readonly uTime: WebGLUniformLocation | null;
  private readonly uAgit: WebGLUniformLocation | null;

  static create(): GlFlame | null {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const program = link(gl);
    if (!program) return null;
    return new GlFlame(canvas, gl, program);
  }

  private constructor(
    canvas: HTMLCanvasElement,
    private readonly gl: WebGLRenderingContext,
    program: WebGLProgram,
  ) {
    this.el = canvas;
    canvas.className = 'lantern__flame';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = 64;
    canvas.height = 128;
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const c = TOKENS.color;
    const colors: Record<string, string> = {
      uCore: c.flameCore,
      uGold: c.lanternGlow,
      uOrange: c.lanternTo,
      uEmber: c.flameEmber,
      uBlue: c.flameBase,
      uDark: c.lanternTrack,
    };
    for (const [name, hex] of Object.entries(colors)) gl.uniform3fv(gl.getUniformLocation(program, name), rgb(hex));
    this.uTime = gl.getUniformLocation(program, 'uTime');
    this.uAgit = gl.getUniformLocation(program, 'uAgit');
    gl.clearColor(0, 0, 0, 0);
  }

  draw(t: number, agitation: number): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.fitResolution();
    gl.viewport(0, 0, this.el.width, this.el.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(this.uTime, t);
    gl.uniform1f(this.uAgit, agitation);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Разрешение — по размеру на экране × DPR (без учёта CSS-масштаба огня: при уменьшении запас остаётся). */
  private fitResolution(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const h = Math.min(MAX_H, Math.max(32, Math.round(this.el.clientHeight * dpr)));
    const w = Math.round(h / 2);
    if (this.el.height !== h) {
      this.el.height = h;
      this.el.width = w;
    }
  }
}

function link(gl: WebGLRenderingContext): WebGLProgram | null {
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('Огонь фонаря: шейдер не собрался —', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const p = gl.createProgram();
  if (!vs || !fs || !p) return null;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}
