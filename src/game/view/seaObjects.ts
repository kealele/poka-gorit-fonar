import { HAZARD_OUTLINES } from '@content/hazardShapes';
import { PIER_PROFILE } from '@content/pierShape';
import type { Splash } from '@core/fishing/splashes';
import type { GameModel } from '@core/model/game';
import type { Hazard } from '@core/world/world';
import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetEntry, assetVariants } from '../../assets/registry';
import { type AnimConfig, pick } from '../anim/config';
import { FX_RING_RADIUS, FX_SOFT_SIZE, FX_TEXTURES } from '../anim/director';
import { DEPTH } from './boatView';
import { makeVisual } from './visual';
import { WaterRims } from './waterRim';

/** Масштаб картинки под размер в мире (worldSize из реестра или заданный). */
function fitTo(obj: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, id: string, size?: number): number {
  const e = assetEntry(id);
  const want = size ?? (e?.kind === 'image' && e.worldSize ? e.worldSize : Math.max(obj.width, obj.height));
  const s = want / Math.max(obj.width, obj.height);
  obj.setScale(s);
  return s;
}

/**
 * Неподвижные и живые объекты моря: остров с деревней, причал, скалы и обломки (создаются только рядом с камерой),
 * находки (покачиваются и поблёскивают), всплески — рыбные места (кольца, прыжки капель, свечение),
 * светящиеся частицы-атмосфера. Всё читает модель; анимации — по anim/config.ts.
 */
export class SeaObjects {
  private readonly hazardViews = new Map<string, Phaser.GameObjects.Container>();
  private readonly findingViews = new Map<string, Phaser.GameObjects.Container>();
  private readonly spotViews = new Map<number, SpotView>();
  private readonly specks: Phaser.GameObjects.Particles.ParticleEmitter;
  /** Каёмка воды вокруг скал, обломков и пирса (вместо пульсирующих кругов). */
  private readonly rims: WaterRims;
  private cullTimer = 0;
  private speckAcc = 0;
  private t = 0;
  /** Огонь фонаря на конце пирса, px мира: оттуда светит свет причала (SeaScene → LightLayer). */
  readonly lamp: { x: number; y: number };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly model: GameModel,
    private readonly cfg: () => AnimConfig,
  ) {
    const w = model.world;
    const island = makeVisual(scene, 'world.island', w.island.x, w.island.y).setDepth(DEPTH.island);
    const k = fitTo(island, 'world.island', w.islandSize);
    this.rims = new WaterRims(scene, cfg);
    this.lamp = this.buildPier(k);
    // Вода плещется и у берега острова — по контуру берега (тот же, что граница столкновений; со сходом к пирсу).
    this.rims.set('island', w.shore, 3.1);

    this.specks = scene.add.particles(0, 0, FX_TEXTURES.dot, {
      emitting: false,
      lifespan: { min: 2200, max: 5200 },
      scale: { start: 0.18, end: 0.05 },
      alpha: { values: [0, 0.9, 0.6, 0] },
      speed: { min: 2, max: 10 },
      tint: hex(TOKENS.color.glow),
      blendMode: Phaser.BlendModes.ADD,
    });
    this.specks.setDepth(DEPTH.specks);
  }

  /**
   * Пирс — продолжение схода с картинки острова (решение автора 2026-12-11): от края досок острова на юг повторяется
   * полоса досок, внизу — конец со столбиками и фонарём. Масштаб k — как у острова (те же пиксели картинки).
   * Возвращает огонь фонаря в мире.
   */
  private buildPier(k: number): { x: number; y: number } {
    const pier = this.model.world.pier;
    const top = pier.y - pier.length / 2;
    const endTex = this.scene.textures.get('world.pier.end').getSourceImage();
    const planksTex = this.scene.textures.get('world.pier.planks').getSourceImage();
    const endH = endTex.height * k;
    const planksLen = Math.max(0, pier.length - endH);
    this.scene.add
      .tileSprite(pier.x, top, planksTex.width, planksLen / k, 'world.pier.planks')
      .setOrigin(0.5, 0)
      .setScale(k)
      .setDepth(DEPTH.dock);
    const endY = top + planksLen;
    this.scene.add.image(pier.x, endY, 'world.pier.end').setOrigin(0.5, 0).setScale(k).setDepth(DEPTH.dock);
    // Вода обтекает пирс по его контуру: края досок (профиль повторяется, как картинка) и конец со столбиками.
    this.rims.set('pier', pierOutline(pier.x, top, planksLen, endY, k, planksTex.height), 7.3);
    const e = assetEntry('world.pier.end');
    const glow = (e?.kind === 'image' && e.glow) || { x: 0.5, y: 0.5 };
    return { x: pier.x + (glow.x - 0.5) * endTex.width * k, y: endY + glow.y * endH };
  }

  update(view: Phaser.Geom.Rectangle, dtMs: number, timeScale: number): void {
    const dt = (dtMs * timeScale) / 1000;
    this.t += dt;
    this.cullTimer -= dtMs;
    if (this.cullTimer <= 0) {
      this.cullTimer = 200;
      this.cullHazards(view);
      this.cullFindings(view);
    }
    for (const [id, v] of this.findingViews) {
      const k = Number.parseInt(id.replace(/\D/g, ''), 10) || 0;
      v.y = (v.getData('y') as number) + Math.sin(this.t * 1.3 + k) * 4;
      v.rotation = Math.sin(this.t * 0.9 + k) * 0.18;
    }
    this.syncSpots(dtMs * timeScale);
    this.rims.update(dtMs, timeScale, view);
    // Атмосфера: искры вокруг видимой области.
    const a = this.cfg().ambient;
    const area = view.width * view.height;
    const perSec = (a.specksPerScreen * area) / (1920 * 900) / 3.5;
    this.speckAcc += perSec * dt;
    this.specks.setParticleLifespan({ min: a.speckLifeMs[0], max: a.speckLifeMs[1] });
    while (this.speckAcc >= 1) {
      this.speckAcc -= 1;
      const x = view.x + Math.random() * view.width;
      const y = view.y + Math.random() * view.height;
      if (this.model.world.isOpenWater({ x, y }, 20)) this.specks.emitParticleAt(x, y, 1 + Math.floor(Math.random() * 3));
    }
    this.specks.timeScale = timeScale;
  }

  private cullHazards(view: Phaser.Geom.Rectangle): void {
    const cx = view.centerX;
    const cy = view.centerY;
    const radius = Math.hypot(view.width, view.height) * 0.75 + 300;
    const near = new Set<string>();
    for (const h of this.model.world.hazardsNear({ x: cx, y: cy }, radius)) {
      near.add(h.id);
      if (!this.hazardViews.has(h.id)) this.hazardViews.set(h.id, this.makeHazard(h));
    }
    for (const [id, v] of this.hazardViews) {
      if (!near.has(id)) {
        this.scene.tweens.killTweensOf(v.list);
        v.destroy();
        this.hazardViews.delete(id);
        this.rims.remove(id);
      }
    }
  }

  private makeHazard(h: Hazard): Phaser.GameObjects.Container {
    // Вариант картинки — тот же номер, что у формы столкновения в ядре (h.look): world.rock.1…N / world.wreck.1…N.
    const ids = assetVariants(h.kind === 'rock' ? 'world.rock' : 'world.wreck');
    const id = ids[h.look % ids.length] as string;
    const img = makeVisual(this.scene, id, 0, 0);
    // Размер — как у формы столкновения в ядре (квадратная картинка, сторона r × imageScale).
    fitTo(img, id, h.r * this.model.balance.hazards.imageScale);
    img.setRotation(h.angle);
    // Вода обтекает объект по контуру его силуэта (тот же вариант, масштаб и поворот, что у картинки).
    this.rims.set(h.id, hazardOutline(h, this.model.balance.hazards.imageScale), (h.variant % 97) * 0.37);
    return this.scene.add.container(h.x, h.y, [img]).setDepth(DEPTH.hazards);
  }

  private cullFindings(view: Phaser.Geom.Rectangle): void {
    const pad = 400;
    for (const f of this.model.world.findings) {
      const visible =
        !this.model.hasFinding(f.id) && f.x > view.x - pad && f.x < view.right + pad && f.y > view.y - pad && f.y < view.bottom + pad;
      const v = this.findingViews.get(f.id);
      if (visible && !v) {
        const img = makeVisual(this.scene, 'world.finding', 0, 0);
        fitTo(img, 'world.finding');
        const glint = this.scene.add.image(0, 0, FX_TEXTURES.dot).setTint(0xffffff).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2);
        const c = this.scene.add.container(f.x, f.y, [img, glint]).setDepth(DEPTH.findings).setData('y', f.y);
        // Блеск в свете фонаря: короткие вспышки.
        this.scene.tweens.add({
          targets: glint,
          alpha: { from: 0, to: 1 },
          scale: { from: 0.1, to: 1.1 },
          duration: 260,
          yoyo: true,
          repeat: -1,
          repeatDelay: 1400,
          ease: 'Quad.easeOut',
        });
        this.findingViews.set(f.id, c);
      } else if (!visible && v) {
        this.scene.tweens.killTweensOf(v.list);
        v.destroy();
        this.findingViews.delete(f.id);
      }
    }
  }

  /** Подобрана находка: предмет подлетает к лодке и исчезает. */
  pickFinding(id: string, toX: number, toY: number): void {
    const v = this.findingViews.get(id);
    if (!v) return;
    this.findingViews.delete(id);
    this.scene.tweens.add({
      targets: v,
      x: toX,
      y: toY,
      scale: 0.3,
      alpha: 0,
      duration: 420,
      ease: 'Back.easeIn',
      onComplete: () => v.destroy(),
    });
  }

  // ---------- Всплески ----------

  private syncSpots(dtMs: number): void {
    const live = new Set<number>();
    for (const s of this.model.sea.activeSplashes) {
      live.add(s.id);
      let v = this.spotViews.get(s.id);
      if (!v) {
        v = new SpotView(this.scene, s, this.cfg);
        this.spotViews.set(s.id, v);
      }
      v.update(dtMs);
    }
    for (const [id, v] of this.spotViews) {
      if (!live.has(id)) {
        v.vanish();
        this.spotViews.delete(id);
      }
    }
  }

  spotAt(id: number): { x: number; y: number } | undefined {
    const v = this.spotViews.get(id);
    return v ? { x: v.x, y: v.y } : undefined;
  }

  destroy(): void {
    for (const v of this.hazardViews.values()) v.destroy();
    for (const v of this.findingViews.values()) v.destroy();
    for (const v of this.spotViews.values()) v.vanish();
    this.specks.destroy();
    this.rims.destroy();
  }
}

/** Рыбное место: пульсирующие кольца, свечение и подпрыгивающие капли (рыба плещется). */
class SpotView {
  readonly x: number;
  readonly y: number;
  private readonly root: Phaser.GameObjects.Container;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly drops: Phaser.GameObjects.Particles.ParticleEmitter;
  private nextJump = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    s: Splash,
    private readonly cfg: () => AnimConfig,
  ) {
    this.x = s.x;
    this.y = s.y;
    const c = cfg().fishSpot;
    const foam = hex(TOKENS.color.foam);
    this.glow = scene.add
      .image(0, 0, FX_TEXTURES.soft)
      .setTint(hex(TOKENS.color.glow))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale((s.r * 1.6 * 2) / FX_SOFT_SIZE)
      .setAlpha(0);
    const rings = [0, 1, 2].map((i) => {
      const ring = scene.add.image(0, 0, FX_TEXTURES.ring).setTint(foam).setAlpha(0);
      scene.tweens.add({
        targets: ring,
        scale: { from: (s.r * 0.2) / FX_RING_RADIUS, to: (s.r * 1.1) / FX_RING_RADIUS },
        alpha: { from: 0.55, to: 0 },
        duration: c.ringMs,
        delay: (i * c.ringMs) / 3,
        repeat: -1,
        ease: 'Sine.easeOut',
      });
      return ring;
    });
    this.root = scene.add
      .container(s.x, s.y, [this.glow, ...rings])
      .setDepth(DEPTH.spots)
      .setScale(0.2)
      .setAlpha(0);
    scene.tweens.add({ targets: this.root, scale: 1, alpha: 1, duration: c.appearMs, ease: 'Back.easeOut' });
    scene.tweens.add({ targets: this.glow, alpha: c.glowAlpha, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.drops = scene.add.particles(s.x, s.y, FX_TEXTURES.dot, {
      emitting: false,
      lifespan: { min: 380, max: 650 },
      speed: { min: 50, max: 150 },
      angle: { min: 200, max: 340 },
      gravityY: 380,
      scale: { start: 0.5, end: 0.12 },
      alpha: { start: 0.95, end: 0 },
      tint: foam,
    });
    this.drops.setDepth(DEPTH.spots + 0.1);
    this.nextJump = pick(c.jumpEveryMs, Math.random());
  }

  update(dtMs: number): void {
    this.nextJump -= dtMs;
    if (this.nextJump <= 0) {
      const c = this.cfg().fishSpot;
      this.nextJump = pick(c.jumpEveryMs, Math.random());
      const ox = (Math.random() - 0.5) * 60;
      const oy = (Math.random() - 0.5) * 40;
      this.drops.emitParticleAt(this.x + ox, this.y + oy, 4 + Math.floor(Math.random() * 7));
    }
  }

  vanish(): void {
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      scale: 1.3,
      duration: 600,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.scene.tweens.killTweensOf(this.root.list);
        this.root.destroy();
      },
    });
    this.scene.time.delayedCall(900, () => this.drops.destroy());
  }
}

/** Контур силуэта препятствия в мире: вариант h.look из HAZARD_OUTLINES, сторона r × imageScale, поворот h.angle. */
function hazardOutline(h: Hazard, imageScale: number): { x: number; y: number }[] {
  const shape = HAZARD_OUTLINES[h.kind]?.[h.look];
  const side = h.r * imageScale;
  if (!shape?.length) {
    return Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return { x: h.x + Math.cos(a) * h.r, y: h.y + Math.sin(a) * h.r };
    });
  }
  const c = Math.cos(h.angle);
  const sn = Math.sin(h.angle);
  return shape.map(([x, y]) => ({ x: h.x + (x * c - y * sn) * side, y: h.y + (x * sn + y * c) * side }));
}

/**
 * Контур пирса в мире по профилю краёв (PIER_PROFILE, снят с картинок): вниз по левому краю досок (профиль полосы
 * повторяется с её периодом tileH), конец со столбиками, низ конца по столбцам, вверх по правому краю. Верх закрыт поперёк —
 * эта часть каёмки прячется под островом и досками.
 */
function pierOutline(cx: number, top: number, planksLen: number, endY: number, k: number, tileH: number): { x: number; y: number }[] {
  const { step, planks, end, endBottom } = PIER_PROFILE;
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  for (let y = 0; y < planksLen / k; y += step) {
    const row = planks[Math.floor((y % tileH) / step) % planks.length]!;
    left.push({ x: cx - row[0] * k, y: top + y * k });
    right.push({ x: cx + row[1] * k, y: top + y * k });
  }
  end.forEach((row, i) => {
    left.push({ x: cx - row[0] * k, y: endY + i * step * k });
    right.push({ x: cx + row[1] * k, y: endY + i * step * k });
  });
  // Низ конца — по столбцам: огибает столбики и поднимается к доскам между ними.
  const bottom = endBottom.map(([x, y]) => ({ x: cx + x * k, y: endY + y * k }));
  return [...left, ...bottom, ...right.reverse()];
}
