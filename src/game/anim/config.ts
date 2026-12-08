/**
 * Параметры игровых анимаций (game-concept.md, раздел 13): длительности, сила, кривые.
 * Меняются БЕЗ правки кода: здесь (значения по умолчанию) или вживую в отладочной панели
 * (переопределения хранятся в localStorage, кнопка «Скопировать JSON» — чтобы перенести подобранное сюда).
 *
 * Диапазон [слабо, сильно] — значение выбирается по силе события 0..1 (например, результату штриха).
 * ВНИМАНИЕ: значения — стартовые для демо каркаса; вид каждой анимации согласуется с автором в п. 3.
 * Кривые — имена easing Phaser ('Quad.easeOut', 'Sine.easeInOut', 'Back.easeOut', …).
 */
export type Range = readonly [number, number];

export const ANIM_DEFAULTS = {
  /** Удар по рыбе: тряска камеры, вспышка, «толчок» зума, всплеск. */
  impact: {
    shakeMs: [90, 280] as Range,
    /** Доля размера экрана. */
    shakeIntensity: [0.002, 0.012] as Range,
    flashMs: [80, 160] as Range,
    /** Прозрачность вспышки 0..1. */
    flashAlpha: [0.08, 0.4] as Range,
    zoomPunch: [0.01, 0.06] as Range,
    zoomPunchMs: 220,
    zoomPunchEase: 'Quad.easeOut',
    splashParticles: [8, 28] as Range,
    splashSpeed: [80, 260] as Range,
  },
  /** Промах (точность ниже порога) — читается иначе, чем удар: без тряски, «размытие» кругами. */
  miss: {
    rings: 2,
    ringMs: 520,
    ringScale: 2.2,
    ringEase: 'Sine.easeOut',
  },
  /** Всплеск на воде (приводнение поплавка, рыбное место). */
  splash: {
    particles: 14,
    speed: [60, 180] as Range,
    lifespanMs: 650,
    gravityY: 420,
    rings: 2,
    ringMs: 700,
    ringScale: 2.6,
  },
  /** Переход к вываживанию: зум к воде. */
  biteZoom: {
    zoom: 1.6,
    inMs: 600,
    outMs: 450,
    ease: 'Sine.easeInOut',
  },
  /** Камера следует за лодкой. 0..1: 1 — жёстко, меньше — плавнее. */
  camera: {
    followLerp: 0.12,
  },
  /** Ночь: появление из темноты, затемнение при погасшем фонаре. */
  night: {
    fadeInMs: 900,
    lanternOutFadeMs: 1400,
  },
};

export type AnimConfig = typeof ANIM_DEFAULTS;

const STORAGE_KEY = 'poka-gorit-fonar.anim-overrides';

/** Текущие параметры: значения по умолчанию + переопределения из отладочной панели. */
export class AnimTuning {
  private current: AnimConfig;

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
    this.current = structuredClone(ANIM_DEFAULTS);
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      if (raw) deepAssign(this.current, JSON.parse(raw));
    } catch {
      /* битые переопределения игнорируем */
    }
  }

  get config(): AnimConfig {
    return this.current;
  }

  /** Поменять значение по пути 'impact.shakeMs.1'. */
  set(path: string, value: number | string): void {
    const keys = path.split('.');
    const last = keys.pop();
    let obj = this.current as unknown as Record<string, unknown>;
    for (const k of keys) obj = obj[k] as Record<string, unknown>;
    if (last === undefined || !(last in obj)) throw new Error(`Нет параметра анимации ${path}`);
    obj[last] = value;
    this.persist();
  }

  reset(): void {
    this.current = structuredClone(ANIM_DEFAULTS);
    this.storage?.removeItem(STORAGE_KEY);
  }

  toJSON(): AnimConfig {
    return this.current;
  }

  private persist(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      /* не критично */
    }
  }
}

/** Значение диапазона по силе 0..1. */
export const pick = (r: Range, strength: number): number => r[0] + (r[1] - r[0]) * Math.min(1, Math.max(0, strength));

function deepAssign(dst: Record<string, unknown>, src: unknown): void {
  if (!src || typeof src !== 'object') return;
  for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
    if (!(k in dst)) continue;
    const d = dst[k];
    if (Array.isArray(d) && Array.isArray(v) && v.length === d.length && v.every((x) => typeof x === 'number')) dst[k] = [...v];
    else if (d && typeof d === 'object' && !Array.isArray(d)) deepAssign(d as Record<string, unknown>, v);
    else if (typeof d === typeof v) dst[k] = v;
  }
}
