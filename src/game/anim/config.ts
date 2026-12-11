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
    /**
     * Тряска по цвету штриха (решение автора 2026-12-11): зелёный — полная (по силе), жёлтый — слабее, красный — нет.
     * Множитель силы тряски; вспышка, толчок зума и всплеск — как прежде, по силе удара.
     */
    shakeByGrade: { green: 1, yellow: 0.2, red: 0 },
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
    /** Сила всплеска, когда рыбу отпустили (0..1). */
    releaseStrength: 0.35,
  },
  /** Заброс: замах, подёргивания поплавка, поклёвка, смотка. */
  cast: {
    windupMs: 110,
    windupPx: 40,
    nibbleEveryMs: [700, 2100] as Range,
    nibbleDip: 0.55,
    biteDipMs: 220,
    reelInMs: 320,
  },
  /** Вываживание: кадр, контур «водой», штрих, силуэт рыбы под водой, прыжок при поимке. */
  reel: {
    /** Центр кадра: доля пути от лодки к поплавку и сдвиг вниз, px (лодка видна у верхнего края). */
    focusK: 0.75,
    focusDown: 70,
    /** Фигура: доля высоты и ширины кадра. */
    figureHeightK: 0.46,
    figureWidthK: 0.62,
    /**
     * Контур проявляется вдоль пути (на «пишущем» конце — брызги) с постоянной скоростью, px мира в секунду: длинные
     * фигуры (звезда, прямоугольник, восьмёрка ≈1200 px) пишутся дольше коротких, глаз успевает следить
     * (просьба автора 2026-12-11; раньше — 380 мс на любую фигуру). Длительность — в пределах min..max.
     */
    revealPxPerSec: 1400,
    revealMinMs: 200,
    revealMaxMs: 1500,
    revealEase: 'Linear',
    /**
     * Линии в стиле Figma (Вываживание, Рисунок, Результат): плоская лента с рваным краем, край течёт как у
     * подложек интерфейса. Размеры — px мира (на экране ×1.6 при зуме к воде): контур ≈15 px, штрих ≈14 px.
     */
    contourWidth: 9.4,
    /** Контур полупрозрачный (Figma ≈ белый 47%). */
    contourAlpha: 0.47,
    strokeWidth: 8.8,
    /** Рваный край: насколько гуляет каждый край и длина волны неровностей, px мира. */
    roughAmp: 1.4,
    roughWave: 8,
    /** Мягкость края линий (фильтр Blur, px экрана): заодно сглаживает ступеньки; 0 — без размытия. */
    lineSoft: 0.5,
    /** Точка старта — рваное белое пятно (Figma ≈ 37 px): радиус, px мира; медленно «дышит». */
    startDotRadius: 11.5,
    startDotBreath: 0.1,
    startDotBreathMs: 1800,
    /** После штриха контур быстро тает, а следующая фигура проявляется чуть позже (Figma «Результат»), мс. */
    contourFadeMs: 180,
    nextFigureDelayMs: 220,
    /** Окрашенный штрих держится и тает, мс. */
    strokeHoldMs: 350,
    strokeFadeMs: 450,
    /**
     * Рыба под водой: размер в мире (px), прозрачность, под центром на px. Тёмный силуэт во время боя убран
     * (решение автора 2026-12-11) — fishAlpha 0: рыба невидима, но по-прежнему бьётся и дёргается от ударов
     * (за ней следуют леска и всплески); при поимке выпрыгивает из воды уже видимой.
     */
    fishSize: 360,
    fishAlpha: 0,
    fishBelow: 40,
    /** Как сильно бьётся при полном HP, px. */
    thrashAmp: 26,
    /** Рывок от удара (по силе) и его затухание. */
    fishJerk: [0.4, 1.4] as Range,
    fishJerkMs: 380,
    /** Тянет прочь от лодки к концу времени, px; последние мс — уходит. */
    pullPx: 90,
    leavePx: 160,
    leaveLastMs: 3000,
    /** Поимка: прыжок из воды. */
    leapPx: 180,
    leapMs: 700,
  },
  /** Переход к вываживанию: зум к воде. */
  biteZoom: {
    zoom: 1.6,
    inMs: 600,
    outMs: 450,
    ease: 'Sine.easeInOut',
  },
  /** Камера следует за лодкой с опережением по ходу (скилл camera-systems: сглаживание 1 − e^(−k·dt)). */
  camera: {
    /** Скорость догоняния, 1/с: больше — жёстче. */
    followRate: 3.2,
    /** Опережение: камера смотрит вперёд на столько секунд хода. */
    lookAheadSec: 0.55,
    lookAheadMax: 240,
  },
  /** Ночь: появление из темноты, затемнение при гибели. */
  night: {
    fadeInMs: 900,
    /** Гибель: щупальца поднимаются столько мс, потом экран темнеет за lanternOutFadeMs. */
    lostFadeDelayMs: 1500,
    lanternOutFadeMs: 1400,
    /** Вернулся к причалу: экран медленно темнеет под окном итогов. */
    returnFadeMs: 1100,
  },
  /** Вода (шейдер): масштаб тайла, дрейф, искажение, блики, туман дальних вод. */
  water: {
    /** Размер тайла в мире, px (тайл 1024 = 1800 px оригинала; в макете море ≈ 0.44 оригинала → ~790). */
    tile: 800,
    drift: 1,
    distort: 0.0045,
    shimmer: 0.05,
    /** Смешивание второго слоя (ломает повтор тайла), 0..1. */
    layerMix: 0.45,
    /** Туман: доля от радиуса начала Тумана, где он начинается и где становится полным. */
    fogStartK: 0.85,
    fogFullK: 1.12,
    fogMax: 0.55,
    /** Ширина бурунов у закрытой зоны, px. */
    band: 160,
  },
  /** Свет фонаря: радиус от полного к почти погасшему, мягкость края, вытянутость вперёд, мерцание. */
  light: {
    radiusFull: 760,
    radiusLow: 260,
    /** Кривая сужения: радиус = low + (full − low) · свет^power (меньше 1 — дольше держится широким). */
    power: 0.75,
    soft: 0.68,
    stretch: 1.4,
    /** Насколько темно снаружи круга (1 — чёрное). Решение автора: вода едва видна. */
    dark: 0.86,
    warmAmount: 0.12,
    flicker: 0.04,
    /** Мерцание, когда света мало (последние 20%). */
    flickerLow: 0.16,
    /** Свет погас: радиус в «шанс успеть» (доля от radiusLow) — тусклый огонёк. */
    darkRadiusK: 0.45,
    /** Опережение центра света вперёд по курсу, px на полной скорости. */
    leadPx: 70,
  },
  /** Лодка: покачивание, крен в поворотах, след, брызги, упор. */
  boat: {
    bobAmp: 0.022,
    bobHz: 0.32,
    /** Крен (сжатие поперёк) от скорости поворота. */
    rollFromTurn: 0.08,
    /** След за кормой: частиц в секунду на полной скорости. */
    wakeRate: 46,
    wakeLifeMs: 1700,
    /** Брызги у носа: частиц в секунду на полной скорости. */
    sprayRate: 30,
    sprayLifeMs: 520,
    /** Упор: сжатие лодки, длительность, тряска камеры (по силе удара). */
    bumpSquash: [0.04, 0.14] as Range,
    bumpMs: 280,
    bumpShake: [0.0015, 0.007] as Range,
    bumpShakeMs: [90, 220] as Range,
  },
  /** Всплеск — рыбное место: пульс колец, подпрыгивающие капли, свечение. */
  fishSpot: {
    ringMs: 1600,
    jumpEveryMs: [500, 1500] as Range,
    glowAlpha: 0.32,
    appearMs: 700,
  },
  /** Щупальца, когда «шанс успеть» кончился. */
  tentacles: {
    count: 7,
    radius: 230,
    scale: 0.9,
    riseMs: 900,
    staggerMs: 110,
    sway: 0.22,
  },
  /** Атмосфера: голубые светящиеся частицы в воде (макеты; решение автора — атмосфера). */
  ambient: {
    specksPerScreen: 26,
    speckLifeMs: [2200, 5200] as Range,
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
