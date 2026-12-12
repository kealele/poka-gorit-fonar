import { DEPTHS } from '@content/depths';
import { DepthMap, swimAt } from '@core/world/depths';
import { TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetEntry } from '../../assets/registry';
import { CameraRig } from '../anim/cameraRig';
import { pick } from '../anim/config';
import { AnimationDirector, ensureFxTextures } from '../anim/director';
import { StrokeCapture } from '../input/strokeCapture';
import { type GameServices, services } from '../services';
import { BoatView, DEPTH } from '../view/boatView';
import { CastView } from '../view/castView';
import { ReelView } from '../view/reelView';
import { SeaObjects } from '../view/seaObjects';
import { type BoilSpot, DEPTH_SLOTS, type DepthsParams, LightLayer, rgb, WaterLayer } from '../view/seaShaders';
import { type SwellWave, waveUniform } from '../view/swell';
import { Tentacles } from '../view/tentacles';
import { SCENES } from './BootScene';

/** Тап короче этого смещения (CSS px) и времени — заброс, а не жест. */
const TAP_SLOP = 14;
const TAP_MS = 300;

/**
 * Море (game-concept.md, разделы 5–7): вода, остров с причалом, зоны, скалы и обломки, всплески, находки, лодка,
 * свет фонаря, заброс, вываживание, щупальца. Сцена только рисует модель (model.sea, model.world) и передаёт ввод;
 * правила — в src/core, анимации — по событиям модели с параметрами из anim/config.ts.
 */
export class SeaScene extends Phaser.Scene {
  private svc!: GameServices;
  private rig!: CameraRig;
  private director!: AnimationDirector;
  private water!: WaterLayer;
  private depths: DepthMap | null = null;
  private boilSpots: BoilSpot[] = [];
  private light!: LightLayer;
  private boat!: BoatView;
  private objects!: SeaObjects;
  private castView!: CastView;
  private reel!: ReelView;
  private tentacles!: Tentacles;
  private stroke!: StrokeCapture;
  private readonly cam = { x: 0, y: 0 };
  private readonly view = new Phaser.Geom.Rectangle();
  private timeSec = 0;
  private strokeReadyAt = 0;
  private cursor: { x: number; y: number } | null = null;
  private readonly offs: (() => void)[] = [];

  constructor() {
    super(SCENES.sea);
  }

  private get model() {
    return this.svc.model;
  }
  private get cfg() {
    return this.svc.anim.config;
  }

  create(): void {
    this.svc = services(this);
    ensureFxTextures(this);
    this.water = new WaterLayer(this, 'world.water', 'world.depths');
    // Нет рисунка подводного мира — вода просто пустая (заглушка под водой не нужна).
    this.depths = assetEntry('world.depths')?.file ? new DepthMap(this.model.world, DEPTHS) : null;
    this.water.obj.setDepth(DEPTH.water);
    this.objects = new SeaObjects(this, this.model, () => this.cfg);
    this.boat = new BoatView(this, () => this.cfg);
    this.castView = new CastView(this, this.model, () => this.cfg);
    this.reel = new ReelView(this, this.model, () => this.cfg);
    this.tentacles = new Tentacles(this, () => this.cfg);
    this.light = new LightLayer(this);
    this.light.obj.setDepth(DEPTH.light);

    const cam = this.cameras.main;
    this.rig = new CameraRig(this, cam);
    this.director = new AnimationDirector(
      this,
      this.model.events,
      this.rig,
      () => this.cfg,
      () => this.reel.fishPos ?? this.boatPos(),
    );
    this.registry.set('director', this.director);

    const ev = this.model.events;
    this.offs.push(
      ev.on('night:started', () => this.snapCamera()),
      ev.on('boat:bump', (e) => {
        this.boat.bump(e.x, e.y, e.nx, e.ny, e.strength);
        const c = this.cfg.boat;
        cam.shake(pick(c.bumpShakeMs, e.strength) / Math.max(0.01, this.director.currentTimeScale), pick(c.bumpShake, e.strength));
      }),
      ev.on('finding:picked', (e) => this.objects.pickFinding(e.findingId, this.model.sea.boat.x, this.model.sea.boat.y)),
      ev.on('fish:bite', () => {
        // Пока камера едет к воде, штрих не начинается (иначе фигура «уплывает» из-под пальца).
        this.strokeReadyAt = this.time.now + this.cfg.biteZoom.inMs / Math.max(0.01, this.director.currentTimeScale);
      }),
      ev.on('darkness:taken', () => this.tentacles.rise(this.model.sea.boat)),
      ev.on('night:started', () => this.tentacles.clear()),
    );
    this.events.on('fx:splash', (x: number, y: number, n: number) => this.director.splash(x, y, Math.min(1, n / 30)));
    this.events.on('fx:drops', (x: number, y: number, n: number) => this.director.drops(x, y, n));
    this.events.on('fx:ring', (x: number, y: number, s: number) => {
      const c = this.cfg.splash;
      this.director.rings(x, y, 1, c.ringMs, c.ringScale * s, 'Sine.easeOut', 0.6);
    });

    this.setupInput();
    this.snapCamera();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.offs) off();
      this.stroke.destroy();
      this.director.destroy();
      this.boat.destroy();
      this.objects.destroy();
      this.castView.destroy();
      this.reel.destroy();
      this.registry.remove('director');
    });
    this.game.events.emit('scene-ready', SCENES.sea);
  }

  private boatPos(): { x: number; y: number } {
    return { x: this.model.sea.boat.x, y: this.model.sea.boat.y };
  }

  private snapCamera(): void {
    const b = this.model.sea.boat;
    this.cam.x = b.x;
    this.cam.y = b.y;
    this.rig.apply();
    this.cameras.main.centerOn(b.x, b.y);
  }

  // ---------- Ввод ----------

  /** CSS-координаты окна → мир. */
  private toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const canvas = this.game.canvas;
    const r = canvas.getBoundingClientRect();
    const px = (clientX - r.left) * (canvas.width / r.width);
    const py = (clientY - r.top) * (canvas.height / r.height);
    const cam = this.cameras.main;
    return { x: this.view.x + px / cam.zoom, y: this.view.y + py / cam.zoom };
  }

  /** Мир → CSS-координаты окна. */
  private toClient(x: number, y: number): { x: number; y: number } {
    const canvas = this.game.canvas;
    const r = canvas.getBoundingClientRect();
    const cam = this.cameras.main;
    return {
      x: r.left + (x - this.view.x) * cam.zoom * (r.width / canvas.width),
      y: r.top + (y - this.view.y) * cam.zoom * (r.height / canvas.height),
    };
  }

  private setupInput(): void {
    const canvas = this.game.canvas;
    // Заброс: ПКМ по воде (ПК) или короткий тап (телефон).
    let down: { x: number; y: number; t: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      const ui = this.svc.ui;
      const isRmb = e.pointerType === 'mouse' && e.button === 2;
      // Открыт трюм: нажатие по воде закрывает его, ПКМ — ещё и забрасывает. Нажатие должно начаться на воде (d).
      if (ui.isBlocking()) {
        if (!ui.isOnlyHoldOpen() || d?.id !== e.pointerId) return;
        ui.closeHold();
        if (isRmb) this.castAtClient(e.clientX, e.clientY);
        return;
      }
      const isTap =
        e.pointerType !== 'mouse' &&
        d?.id === e.pointerId &&
        Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP &&
        performance.now() - d.t < TAP_MS;
      if (isRmb || isTap) this.castAtClient(e.clientX, e.clientY);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.cursor = { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => {
      this.cursor = null;
    };
    const onTap = (x: number, y: number) => {
      const ui = this.svc.ui;
      if (ui.isOnlyHoldOpen()) ui.closeHold();
      else if (!ui.isBlocking()) this.castAtClient(x, y);
    };
    const onSplash = (x: number, y: number) => {
      const p = this.toWorld(x, y);
      this.director.splash(p.x, p.y, this.cfg.splash.discardStrength);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    this.game.events.on('ui:tap', onTap);
    this.game.events.on('ui:splash', onSplash);

    // Вываживание: штрих ЛКМ / пальцем (pointer events, coalesced — без пропусков при низком FPS).
    this.stroke = new StrokeCapture(
      canvas,
      () => ({ x: -1e9, y: -1e9, width: 2e9, height: 2e9 }),
      (cx, cy) => this.toWorld(cx, cy),
      {
        onStart: () => this.reel.setLive([]),
        onMove: (pts) => this.reel.setLive(pts),
        onEnd: (pts) => {
          this.reel.setLive(pts);
          if (pts.length >= 2) this.model.sea.submitStroke(pts, this.reel.contour);
        },
        onCancel: () => this.reel.setLive([]),
        isBlocked: () => this.svc.ui.isBlocking() || this.time.now < this.strokeReadyAt || this.reel.contour.length === 0,
      },
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      this.game.events.off('ui:tap', onTap);
      this.game.events.off('ui:splash', onSplash);
    });
  }

  private castAtClient(clientX: number, clientY: number): void {
    const p = this.toWorld(clientX, clientY);
    this.model.sea.castAt(p.x, p.y);
  }

  // ---------- Кадр ----------

  override update(_time: number, delta: number): void {
    const ts = this.director.currentTimeScale;
    const dt = this.model.paused ? 0 : delta;
    this.timeSec += (dt * ts) / 1000;
    const sea = this.model.sea;
    const b = sea.boat;

    // Камера: в море — за лодкой с опережением; на вываживании — на воде между лодкой и точкой заброса.
    const cc = this.cfg.camera;
    let tx: number;
    let ty: number;
    if (this.reel.active) {
      tx = this.reel.focus.x;
      ty = this.reel.focus.y;
    } else {
      const ahead = Math.min(cc.lookAheadMax, b.speed * cc.lookAheadSec);
      const sp = b.speed || 1;
      tx = b.x + (b.vx / sp) * ahead;
      ty = b.y + (b.vy / sp) * ahead;
    }
    const k = 1 - Math.exp(-cc.followRate * (this.reel.active ? 1.6 : 1) * (dt / 1000));
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.rig.apply();
    const cam = this.cameras.main;
    cam.centerOn(this.cam.x, this.cam.y);
    // worldView камеры обновляется только при отрисовке — считаем видимую область сами (иначе на кадр отстаёт).
    const vw = cam.width / cam.zoom;
    const vh = cam.height / cam.zoom;
    this.view.setTo(this.cam.x - vw / 2, this.cam.y - vh / 2, vw, vh);
    const view = this.view;

    this.boat.update(b, dt, ts);
    this.objects.update(view, dt, ts);
    const fight = sea.fight;
    this.castView.setFightTarget(this.reel.fishPos, fight ? 1 - fight.timeFraction : 0);
    this.castView.update(dt * ts);
    this.reel.update(dt * ts);
    this.tentacles.update(dt * ts);
    this.stroke.setEnabled(sea.phase === 'reel');
    this.boilSpots = this.objects.boilSpots(view);
    this.updateLight(view);
    this.updateWater(view);
    this.updateUi();
  }

  private updateUi(): void {
    const ui = this.svc.ui;
    const sea = this.model.sea;
    const dock = this.toClient(this.model.world.dock.x, this.model.world.dock.y);
    ui.dockMarker(dock.x, dock.y, this.model.world.metersToDock(sea.boat));
    const c = this.cursor;
    if (!c || sea.phase !== 'sail' || sea.dark || (ui.isBlocking() && !ui.isOnlyHoldOpen())) {
      ui.cursorHint(null);
      return;
    }
    // Трюм мог выехать под неподвижную мышь: подсказка — только если под курсором вода, а не панель.
    if (ui.isOnlyHoldOpen() && document.elementFromPoint(c.x, c.y) !== this.game.canvas) {
      ui.cursorHint(null);
      return;
    }
    const p = this.toWorld(c.x, c.y);
    ui.cursorHint(c, sea.canCastAt(p) !== 'ok');
  }

  private swellWaves(): SwellWave[] {
    return Object.values(this.cfg.water.swell);
  }

  private updateWater(view: Phaser.Geom.Rectangle): void {
    const w = this.model.world;
    const c = this.cfg.water;
    const f = this.cfg.fishSpot;
    const fogRing = w.rings[w.rings.length - 1];
    const fogInner = fogRing?.inner ?? w.edgeRadius;
    const limit = this.model.sea.reachLimit();
    this.water.params = {
      tile: c.tile,
      drift: c.drift,
      distort: c.distort,
      shimmer: c.shimmer,
      layerMix: c.layerMix,
      tint: [1, 1, 1],
      fogColor: rgb(TOKENS.color.fog),
      fogStart: fogInner * c.fogStartK,
      fogFull: fogInner * c.fogFullK,
      fogMax: c.fogMax,
      limitR: limit.radius,
      limitLocked: limit.locked,
      band: c.band,
      waves: this.swellWaves().map(waveUniform),
      steep: c.steep,
      crest: c.crest,
      depths: this.depthsParams(view),
      boil: {
        spots: this.boilSpots,
        time: this.timeSec * f.boilSpeed,
        push: f.push,
        shiver: f.shiver,
        rim: f.rim,
        bubbles: f.bubbles,
        cloud: f.cloud,
        color: rgb(TOKENS.color.crest),
      },
    };
    this.water.fit(view, this.timeSec);
  }

  /** Подводный мир под видимой частью моря: дно отстаёт от поверхности (параллакс) — вода кажется глубокой. */
  private depthsParams(view: Phaser.Geom.Rectangle): DepthsParams {
    const c = this.cfg.water.depths;
    const eye = { x: view.centerX, y: view.centerY, hw: view.width / 2, hh: view.height / 2 };
    const [aw, ah] = DEPTHS.artSize;
    const items = (this.depths?.visible(eye, c.parallax, DEPTH_SLOTS) ?? []).map((s) => {
      const swim = swimAt(s, this.timeSec);
      const [x0, y0, x1, y1] = s.art;
      return {
        box: [s.screen.x + swim.dx, s.screen.y + swim.dy, s.hw, s.hh] as const,
        art: [(s.flip ? x1 : x0) / aw, y0 / ah, (s.flip ? x0 : x1) / aw, y1 / ah] as const,
        alpha: swim.alpha * s.power,
      };
    });
    const [r, g, b] = DEPTHS.base;
    const base = [r * c.sink, g * c.sink, b * c.sink] as const;
    const { gain, veil, murk, murkSize, refract, ripple, feather } = c;
    return { base, items, gain, veil, murk, murkSize, refract, ripple, feather };
  }

  /** Свет фонаря причала из конфига анимаций (правится вживую в отладке). */
  private dockLamp(): { radius: number; soft: number; warm: number; flicker: number } {
    const d = this.cfg.dockLamp;
    return { radius: d.radius, soft: d.soft, warm: d.warmAmount, flicker: d.flicker };
  }

  private updateLight(view: Phaser.Geom.Rectangle): void {
    const c = this.cfg.light;
    const sea = this.model.sea;
    const b = sea.boat;
    const lantern = this.model.lantern;
    const f = lantern.fraction;
    let radius = c.radiusLow + (c.radiusFull - c.radiusLow) * f ** c.power;
    if (sea.dark) radius = c.radiusLow * c.darkRadiusK * (0.75 + 0.25 * Math.sin(this.timeSec * 9) * Math.sin(this.timeSec * 3.7));
    if (sea.phase === 'ended' && sea.summary?.reason === 'lost') radius = this.cfg.tentacles.emberRadius * this.tentacles.ember;
    const flicker = f < this.model.balance.lantern.lowFraction || sea.dark ? c.flickerLow : c.flicker;
    const lead = c.leadPx * b.speedFraction;
    const dir = { x: Math.cos(b.heading), y: Math.sin(b.heading) };
    this.light.params = {
      x: b.x + dir.x * lead,
      y: b.y + dir.y * lead,
      dirX: dir.x,
      dirY: dir.y,
      radius,
      soft: c.soft,
      stretch: c.stretch,
      dark: c.dark,
      darkColor: rgb(TOKENS.color.darkness),
      warm: rgb(TOKENS.color.lanternGlow),
      warmAmount: c.warmAmount * (sea.dark ? 0.3 : 0.4 + 0.6 * f),
      flicker,
      lamp: { ...this.objects.lamp, ...this.dockLamp() },
      spots: this.boilSpots,
      spotsSeen: this.cfg.fishSpot.night,
    };
    this.light.fit(view, this.timeSec);
  }
}
