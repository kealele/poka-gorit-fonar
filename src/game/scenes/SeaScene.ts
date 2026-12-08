import * as Phaser from 'phaser';
import { CameraRig } from '../anim/cameraRig';
import { AnimationDirector } from '../anim/director';
import { type GameServices, services } from '../services';
import { makeVisual } from '../view/visual';
import { SCENES } from './BootScene';

/**
 * ДЕМО-СТЕНД КАРКАСА (п. 2). Показывает, что части каркаса работают вместе: ассеты из реестра и заглушки,
 * масштаб экрана, единый ввод (WASD/стрелки/стик), камера, анимации по событиям модели, пауза.
 * Это НЕ механики игры: настоящие море, лодка, заброс и вываживание делаются в п. 3 и заменят этот файл.
 */
const DEMO = {
  /** Мир = water.webp × 2 (размер оригинального water.png), координаты — px макета. */
  worldScale: 2,
  boatSpeed: 420,
  boatResponse: 3,
  /** Тап короче этого смещения (px) — заброс-пробник; длиннее — не тап. */
  tapSlop: 12,
};

export class SeaScene extends Phaser.Scene {
  private svc!: GameServices;
  private rig!: CameraRig;
  private director!: AnimationDirector;
  private boat!: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  private vel = new Phaser.Math.Vector2();
  private focus = { x: 0, y: 0 };
  private worldW = 0;
  private worldH = 0;

  constructor() {
    super(SCENES.sea);
  }

  create(): void {
    this.svc = services(this);
    const water = this.add.image(0, 0, 'world.water').setOrigin(0).setScale(DEMO.worldScale);
    this.worldW = water.displayWidth;
    this.worldH = water.displayHeight;

    const cx = this.worldW / 2;
    const cy = this.worldH / 2;
    makeVisual(this, 'world.dock', cx, cy - 260);
    this.boat = makeVisual(this, 'world.boat', cx, cy)
      .setDepth(10)
      .setRotation(-Math.PI / 2);
    this.focus = { x: cx, y: cy + 200 };

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.worldW, this.worldH);
    const lerp = this.svc.anim.config.camera.followLerp;
    cam.startFollow(this.boat, false, lerp, lerp);
    this.rig = new CameraRig(this, cam);
    this.rig.apply();

    this.director = new AnimationDirector(
      this,
      this.svc.model.events,
      this.rig,
      () => this.svc.anim.config,
      () => this.focus,
    );
    this.registry.set('director', this.director);

    this.setupPointer();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.director.destroy();
      this.registry.remove('director');
    });
    this.game.events.emit('scene-ready', SCENES.sea);
  }

  override update(_time: number, delta: number): void {
    const dt = (delta * this.director.currentTimeScale) / 1000;
    const input = this.svc.controls.moveVector();
    const k = 1 - Math.exp(-DEMO.boatResponse * dt);
    this.vel.x += (input.x * DEMO.boatSpeed - this.vel.x) * k;
    this.vel.y += (input.y * DEMO.boatSpeed - this.vel.y) * k;
    this.boat.x = Phaser.Math.Clamp(this.boat.x + this.vel.x * dt, 0, this.worldW);
    this.boat.y = Phaser.Math.Clamp(this.boat.y + this.vel.y * dt, 0, this.worldH);
    if (this.vel.lengthSq() > 100) {
      const target = Math.atan2(this.vel.y, this.vel.x);
      this.boat.rotation = Phaser.Math.Angle.RotateTo(this.boat.rotation, target, 4 * dt);
    }
    this.rig.apply();
  }

  /** ПКМ по воде (ПК) или тап (телефон) → пробник «приводнение поплавка»: всплеск через событие модели. */
  private setupPointer(): void {
    let downAt: { x: number; y: number } | null = null;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      downAt = { x: p.x, y: p.y };
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => {
      const isTap = p.wasTouch && downAt && Phaser.Math.Distance.Between(downAt.x, downAt.y, p.x, p.y) < DEMO.tapSlop;
      const isRmb = !p.wasTouch && p.button === 2;
      downAt = null;
      if (!isTap && !isRmb) return;
      this.focus = { x: p.worldX, y: p.worldY };
      this.svc.model.events.emit('cast:landed', { x: p.worldX, y: p.worldY });
    });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return this.svc.ui.cursorHint(null);
      const canvas = this.game.canvas.getBoundingClientRect();
      this.svc.ui.cursorHint({
        x: canvas.left + p.x * (canvas.width / this.scale.width),
        y: canvas.top + p.y * (canvas.height / this.scale.height),
      });
    });
    this.input.on(Phaser.Input.Events.GAME_OUT, () => this.svc.ui.cursorHint(null));
  }
}
