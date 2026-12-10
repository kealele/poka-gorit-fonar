import type { GameModel } from '@core/model/game';
import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetEntry } from '../../assets/registry';
import { type AnimConfig, pick } from '../anim/config';
import { DEPTH } from './boatView';
import { makeVisual } from './visual';

/**
 * Заброс (game-concept 6, 13 «Заброс»): замах, полёт поплавка по дуге к точке, леска от удилища, приводнение,
 * покачивание и подёргивания в ожидании, поклёвка (поплавок уходит под воду), смотка лески при отмене.
 * Во время вываживания леска тянется к рыбе и дрожит сильнее, когда время на исходе.
 * Только показывает события и состояние модели (sea.cast, sea.fight).
 */
export class CastView {
  private readonly float: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  private readonly line: Phaser.GameObjects.Graphics;
  private readonly floatScale: number;
  /** Где поплавок сейчас (в мире) и «высота» над водой (полёт), 0..1. */
  private fx = 0;
  private fy = 0;
  private lift = 0;
  private flying = false;
  private visible = false;
  private bobT = 0;
  private nibbleIn = 0;
  private dip = 0;
  /** Куда тянется леска во время боя (рыба). */
  private target: { x: number; y: number } | null = null;
  private slack = 0;
  private tension = 0;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly model: GameModel,
    private readonly cfg: () => AnimConfig,
  ) {
    this.float = makeVisual(scene, 'world.float', 0, 0)
      .setDepth(DEPTH.line + 0.2)
      .setVisible(false);
    const e = assetEntry('world.float');
    const size = e?.kind === 'image' && e.worldSize ? e.worldSize : 34;
    this.floatScale = size / Math.max(this.float.width, this.float.height);
    this.float.setScale(this.floatScale);
    this.line = scene.add.graphics().setDepth(DEPTH.line);
    const ev = model.events;
    this.offs.push(
      ev.on('cast:thrown', (p) => this.throw(p.x, p.y, p.flightMs)),
      ev.on('cast:landed', () => this.land()),
      ev.on('cast:cancelled', () => this.reelIn()),
      ev.on('fish:bite', () => this.bite()),
      ev.on('fish:escaped', () => this.snap()),
      ev.on('fish:caught', () => this.hide()),
      ev.on('night:ended', () => this.hide(true)),
      ev.on('night:started', () => this.hide(true)),
    );
  }

  /** Кончик удилища: у борта лодки, чуть впереди. */
  private rodTip(): { x: number; y: number } {
    const b = this.model.sea.boat;
    const side = 34;
    return {
      x: b.x + Math.cos(b.heading) * 40 - Math.sin(b.heading) * side,
      y: b.y + Math.sin(b.heading) * 40 + Math.cos(b.heading) * side,
    };
  }

  private throw(x: number, y: number, flightMs: number): void {
    const c = this.cfg().cast;
    const tip = this.rodTip();
    this.scene.tweens.killTweensOf(this);
    this.visible = true;
    this.flying = true;
    this.slack = 0;
    this.target = null;
    this.fx = tip.x;
    this.fy = tip.y;
    this.lift = 0;
    this.float.setVisible(true).setAlpha(1);
    // Замах: поплавок чуть назад к корме, затем полёт по дуге (подъём = высота «к камере»).
    const b = this.model.sea.boat;
    const back = { x: tip.x - Math.cos(b.heading) * c.windupPx, y: tip.y - Math.sin(b.heading) * c.windupPx };
    const dist = Math.hypot(x - tip.x, y - tip.y);
    const state = { t: 0 };
    this.scene.tweens.chain({
      targets: this,
      tweens: [
        { fx: back.x, fy: back.y, duration: c.windupMs, ease: 'Quad.easeOut' },
        {
          targets: state,
          t: 1,
          duration: Math.max(120, flightMs - c.windupMs),
          ease: 'Sine.easeOut',
          onUpdate: () => {
            const t = state.t;
            this.fx = back.x + (x - back.x) * t;
            this.fy = back.y + (y - back.y) * t;
            this.lift = Math.sin(Math.PI * t) * Math.min(1, dist / 500);
          },
        },
      ],
    });
  }

  private land(): void {
    this.flying = false;
    this.lift = 0;
    this.nibbleIn = pick(this.cfg().cast.nibbleEveryMs, Math.random());
    // Поплавок «ныряет» и всплывает.
    this.dip = 1;
    this.scene.tweens.add({ targets: this, dip: 0, duration: 520, ease: 'Back.easeOut' });
  }

  private bite(): void {
    const c = this.cfg().cast;
    // Поплавок резко уходит под воду; леска натягивается к рыбе (ReelView задаёт цель).
    this.scene.tweens.add({ targets: this, dip: 1.6, duration: c.biteDipMs, ease: 'Quad.easeIn' });
    this.scene.tweens.add({ targets: this.float, alpha: 0, duration: c.biteDipMs, delay: c.biteDipMs * 0.6 });
    this.burst(this.fx, this.fy, 18);
  }

  /** Цель лески во время боя (рыба) и напряжение 0..1 (сколько времени осталось). */
  setFightTarget(p: { x: number; y: number } | null, tension: number): void {
    this.target = p;
    this.tension = tension;
  }

  private reelIn(): void {
    const tip = this.rodTip();
    this.flying = false;
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.add({
      targets: this,
      fx: tip.x,
      fy: tip.y,
      duration: this.cfg().cast.reelInMs,
      ease: 'Quad.easeIn',
      onComplete: () => this.hide(),
    });
  }

  /** Срыв: леска провисает и опадает. */
  private snap(): void {
    this.target = null;
    this.slack = 0;
    this.scene.tweens.add({ targets: this, slack: 1, duration: 700, ease: 'Sine.easeOut', onComplete: () => this.hide() });
  }

  private hide(now = false): void {
    if (now) this.scene.tweens.killTweensOf(this);
    this.visible = false;
    this.flying = false;
    this.target = null;
    this.float.setVisible(false);
    this.line.clear();
  }

  private burst(x: number, y: number, n: number): void {
    this.scene.events.emit('fx:splash', x, y, n);
  }

  update(dtMs: number): void {
    if (!this.visible) return;
    const c = this.cfg().cast;
    this.bobT += dtMs / 1000;
    const cast = this.model.sea.cast;
    // Подёргивания в ожидании поклёвки.
    if (cast?.stage === 'waiting') {
      this.nibbleIn -= dtMs;
      if (this.nibbleIn <= 0) {
        this.nibbleIn = pick(c.nibbleEveryMs, Math.random()) * (cast.inSplash ? 0.6 : 1);
        this.scene.tweens.add({ targets: this, dip: c.nibbleDip, duration: 120, yoyo: true, ease: 'Sine.easeInOut' });
        this.scene.events.emit('fx:ring', this.fx, this.fy, 0.35);
      }
    }
    const bob = cast?.stage === 'empty' ? 0.3 : 1;
    const by = Math.sin(this.bobT * 2.4) * 2.2 * bob;
    const s = this.floatScale * (1 + this.lift * 0.9) * (1 - Math.min(1, this.dip) * 0.35);
    this.float.setPosition(this.fx, this.fy + by + this.dip * 6 - this.lift * 60).setScale(s);

    // Леска: от кончика удилища к поплавку (или к рыбе), с провисом.
    const tip = this.rodTip();
    const end = this.target ?? { x: this.fx, y: this.fy - this.lift * 60 };
    const dx = end.x - tip.x;
    const dy = end.y - tip.y;
    const len = Math.hypot(dx, dy) || 1;
    const shake = this.target ? Math.sin(this.bobT * (30 + 40 * this.tension)) * (1 + 5 * this.tension) : 0;
    const sag = (this.flying ? 0.04 : this.target ? 0.02 : 0.12) * len + this.slack * 0.35 * len;
    const mx = tip.x + dx * 0.5 + (-dy / len) * shake;
    const my = tip.y + dy * 0.5 + sag + (dx / len) * shake;
    this.line.clear();
    this.line.lineStyle(2.2, hex(TOKENS.color.foam), 0.75 * (1 - this.slack * 0.7));
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(tip.x, tip.y),
      new Phaser.Math.Vector2(mx, my),
      new Phaser.Math.Vector2(end.x, end.y),
    );
    curve.draw(this.line, 24);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.float.destroy();
    this.line.destroy();
  }
}
