import type { GameModel } from '@core/model/game';
import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { type AnimConfig, pick } from '../anim/config';
import { FX_SOFT_SIZE, FX_TEXTURES } from '../anim/director';
import { DEPTH } from './boatView';
import { CastRipples } from './castRipples';

/** Точек вдоль лески. */
const LINE_POINTS = 28;
const TEX_LINE = 'fx.line';
const TEX_LINE_H = 8;
const TEX_GLINT = 'fx.glint';
const TEX_GLINT_SIZE = 256;

/**
 * Заброс (game-concept 6, 13 «Заброс»): замах, полёт крючка по дуге к точке — в полёте он ловит свет фонаря и
 * коротко вспыхивает бликом, тонкая леска от удилища, приводнение. Поплавка нет (решение автора 2026-12-12, реф.
 * Don't Starve): леска уходит прямо в воду, вокруг неё расходятся лёгкие волны (castRipples.ts). Ожидание —
 * подёргивания лески, поклёвка — рывок и беспокойная вода, отмена — смотка лески.
 * Во время вываживания леска тянется к рыбе и дрожит сильнее, когда время на исходе.
 * Только показывает события и состояние модели (sea.cast, sea.fight).
 */
export class CastView {
  private readonly line: Phaser.GameObjects.Rope;
  private readonly glint: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly ripples: CastRipples;
  private rippleIn = 0;
  /** Блик крючка: 0 — нет, 1 — пик. */
  private flash = 0;
  /** Случайный у каждого заброса: наклон искры (рад) и размер (px мира). */
  private glintTurn = 0;
  private glintSize = 0;
  /** Где крючок сейчас (в мире) и «высота» над водой (полёт), 0..1. */
  private fx = 0;
  private fy = 0;
  private lift = 0;
  private flying = false;
  private flight: Phaser.Tweens.TweenChain | null = null;
  private visible = false;
  private bobT = 0;
  private nibbleIn = 0;
  private dip = 0;
  /** Куда тянется леска во время боя (рыба). */
  private target: { x: number; y: number } | null = null;
  /** Насколько точка входа лески ушла от места заброса к рыбе, 0..1. */
  private pull = 1;
  private slack = 0;
  private tension = 0;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly model: GameModel,
    private readonly cfg: () => AnimConfig,
  ) {
    ensureCastTextures(scene);
    this.ripples = new CastRipples(scene, cfg);
    this.line = scene.add
      .rope(0, 0, TEX_LINE)
      .setPoints(LINE_POINTS)
      .setDepth(DEPTH.line)
      .setColors(hex(TOKENS.color.foam))
      .setVisible(false);
    const fx = (key: string, tint: number) =>
      scene.add.image(0, 0, key).setDepth(DEPTH.fx).setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.glow = fx(FX_TEXTURES.soft, 0xffffff);
    this.glint = fx(TEX_GLINT, 0xffffff);
    const ev = model.events;
    this.offs.push(
      ev.on('cast:thrown', (p) => this.throw(p.x, p.y, p.flightMs)),
      ev.on('cast:landed', (p) => this.land(p.x, p.y)),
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
    this.flash = 0;
    // Замах: крючок чуть назад к корме, затем полёт по дуге (подъём = высота «к камере»).
    const b = this.model.sea.boat;
    const back = { x: tip.x - Math.cos(b.heading) * c.windupPx, y: tip.y - Math.sin(b.heading) * c.windupPx };
    const dist = Math.hypot(x - tip.x, y - tip.y);
    const state = { t: 0 };
    const flightOnly = Math.max(120, flightMs - c.windupMs);
    // Блик: крючок в полёте крутится и ловит свет — каждый раз в другой миг, под другим углом и другой силы.
    this.glintTurn = Math.random() * Math.PI;
    this.glintSize = pick(c.glint.size, Math.random());
    const glintAt = pick(c.glint.at, Math.random());
    this.scene.tweens.chain({
      targets: this,
      tweens: [
        { flash: 1, duration: c.glint.inMs, delay: c.windupMs + flightOnly * glintAt, ease: 'Quad.easeOut' },
        { flash: 0, duration: c.glint.outMs, ease: 'Quad.easeIn' },
      ],
    });
    this.flight?.stop();
    this.flight = this.scene.tweens.chain({
      targets: this,
      tweens: [
        { fx: back.x, fy: back.y, duration: c.windupMs, ease: 'Quad.easeOut' },
        {
          targets: state,
          t: 1,
          duration: flightOnly,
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

  private land(x: number, y: number): void {
    // Точно в точку заброса: при просадке кадров твин полёта мог отстать от модели.
    this.flight?.stop();
    this.flight = null;
    this.fx = x;
    this.fy = y;
    this.flying = false;
    this.lift = 0;
    const c = this.cfg().cast;
    this.nibbleIn = pick(c.nibbleEveryMs, Math.random());
    // Крючок ушёл под воду: две волны вдогонку, дальше — лёгкие, пока ждём.
    this.ripples.add(this.fx, this.fy, 1);
    this.ripples.add(this.fx, this.fy, 0.6, 220);
    this.rippleIn = c.ripple.everyMs;
    this.dip = 1;
    this.scene.tweens.add({ targets: this, dip: 0, duration: 520, ease: 'Sine.easeOut' });
  }

  private bite(): void {
    const c = this.cfg().cast;
    // Леску резко дёргает, вода вскипает; дальше леска натягивается к рыбе (ReelView задаёт цель).
    this.scene.tweens.add({ targets: this, dip: 1.6, duration: c.biteDipMs, ease: 'Quad.easeIn' });
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = i === 0 ? 0 : 10 + Math.random() * 16;
      this.ripples.add(this.fx + Math.cos(a) * d, this.fy + Math.sin(a) * d * c.ripple.flat, i === 0 ? 1 : 0.35, i * 70);
    }
    // Только капли: ровные круги всплеска спорили бы с рваными волнами.
    this.scene.events.emit('fx:drops', this.fx, this.fy, c.biteDrops);
    // Рыба повела: точка входа лески плавно уходит за ней, а не перескакивает.
    this.pull = 0;
    this.scene.tweens.add({ targets: this, pull: 1, duration: c.pullMs, ease: 'Sine.easeInOut' });
  }

  /** Цель лески во время боя (рыба) и напряжение 0..1 (сколько времени осталось). */
  setFightTarget(p: { x: number; y: number } | null, tension: number): void {
    this.target = p;
    this.tension = tension;
  }

  private reelIn(): void {
    this.flight?.stop();
    this.flight = null;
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
    this.flash = 0;
    this.line.setVisible(false);
    this.glint.setVisible(false);
    this.glow.setVisible(false);
    if (now) this.ripples.clear();
  }

  update(dtMs: number): void {
    // Волны дотаивают и после того, как леску убрали.
    this.ripples.update(dtMs);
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
        this.ripples.add(this.fx, this.fy, 0.8);
        this.rippleIn = c.ripple.everyMs;
      }
    }
    // Лёгкие волны, пока леска в воде; не клюнуло (затихло) — реже и слабее.
    if (cast?.stage === 'waiting' || cast?.stage === 'empty') {
      const calm = cast.stage === 'empty';
      this.rippleIn -= dtMs;
      if (this.rippleIn <= 0) {
        this.rippleIn = c.ripple.everyMs * (calm ? 1.9 : 1) * (0.8 + 0.4 * Math.random());
        this.ripples.add(this.fx, this.fy, calm ? 0.1 : 0.4);
      }
    }
    // Леска: от кончика удилища к точке входа в воду (или к рыбе), с провисом; рывок тянет её дальше от лодки.
    const tip = this.rodTip();
    const away = Math.hypot(this.fx - tip.x, this.fy - tip.y) || 1;
    const tug = this.dip * c.tugPx;
    const end = {
      x: this.fx + ((this.fx - tip.x) / away) * tug,
      y: this.fy + ((this.fy - tip.y) / away) * tug - this.lift * 60,
    };
    if (this.target) {
      end.x += (this.target.x - end.x) * this.pull;
      end.y += (this.target.y - end.y) * this.pull;
    }
    const dx = end.x - tip.x;
    const dy = end.y - tip.y;
    const len = Math.hypot(dx, dy) || 1;
    const shake = this.target ? Math.sin(this.bobT * (30 + 40 * this.tension)) * (1 + 5 * this.tension) : 0;
    const sag = (this.flying ? 0.04 : this.target ? 0.02 : 0.12) * len + this.slack * 0.35 * len;
    const mx = tip.x + dx * 0.5 + (-dy / len) * shake;
    const my = tip.y + dy * 0.5 + sag + (dx / len) * shake;
    this.drawLine(tip, { x: mx, y: my }, end, len);
    this.drawGlint(end);
  }

  /**
   * Тонкая леска — лента с мягким краем (Rope): толщина lineWidth, но не тоньше lineMinPx физических пикселей — иначе
   * на телефоне рвётся в пунктир. У воды чуть бледнее: уходит вглубь.
   */
  private drawLine(a: { x: number; y: number }, m: { x: number; y: number }, b: { x: number; y: number }, len: number): void {
    const c = this.cfg().cast;
    this.line.setVisible(len > 4);
    if (len <= 4) return;
    const width = Math.max(c.lineWidth, c.lineMinPx / this.scene.cameras.main.zoom);
    // Видимая толщина (по половине яркости) — половина высоты текстуры.
    const k = (width * 2) / TEX_LINE_H;
    const inWater = !this.flying && !this.target;
    const alphas: number[] = [];
    for (let i = 0; i < LINE_POINTS; i++) {
      const t = i / (LINE_POINTS - 1);
      const u = 1 - t;
      const p = this.line.points[i]!;
      p.x = (u * u * a.x + 2 * u * t * m.x + t * t * b.x) / k;
      p.y = (u * u * a.y + 2 * u * t * m.y + t * t * b.y) / k;
      alphas.push(inWater && t > 0.9 ? 1 - ((t - 0.9) / 0.1) * 0.6 : 1);
    }
    this.line.setScale(k).setAlphas(alphas).setDirty();
    this.line.setAlpha(c.lineAlpha * (1 - this.slack * 0.7));
  }

  /** Блик крючка: белая четырёхконечная искра со слабым ореолом, летит вместе с крючком. */
  private drawGlint(p: { x: number; y: number }): void {
    const g = this.cfg().cast.glint;
    const f = this.flash;
    const on = f > 0.01;
    this.glint.setVisible(on);
    this.glow.setVisible(on);
    if (!on) return;
    this.glint
      .setPosition(p.x, p.y)
      .setScale((this.glintSize * (0.35 + 0.65 * f)) / TEX_GLINT_SIZE)
      .setRotation(this.glintTurn + (1 - f) * 0.35)
      .setAlpha(Math.min(1, f * 1.2));
    this.glow
      .setPosition(p.x, p.y)
      .setScale((this.glintSize * g.glowK * (0.6 + 0.4 * f)) / FX_SOFT_SIZE)
      .setAlpha(f * g.glowAlpha);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.ripples.destroy();
    this.line.destroy();
    this.glint.destroy();
    this.glow.destroy();
  }
}

/** Текстуры заброса рисуются кодом: поперечник лески с мягким краем и искра блика. */
function ensureCastTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(TEX_LINE)) {
    const tex = scene.textures.createCanvas(TEX_LINE, 4, TEX_LINE_H);
    if (tex) {
      const ctx = tex.getContext();
      for (let y = 0; y < TEX_LINE_H; y++) {
        const v = Math.abs((y + 0.5) / TEX_LINE_H - 0.5) * 2;
        ctx.fillStyle = `rgba(255,255,255,${(0.5 + 0.5 * Math.cos(Math.PI * v)).toFixed(3)})`;
        ctx.fillRect(0, y, 4, 1);
      }
      tex.refresh();
    }
  }
  if (!scene.textures.exists(TEX_GLINT)) {
    const S = TEX_GLINT_SIZE;
    const tex = scene.textures.createCanvas(TEX_GLINT, S, S);
    if (tex) {
      const ctx = tex.getContext();
      const img = ctx.createImageData(S, S);
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const u = Math.abs((x + 0.5) / S - 0.5) * 2;
          const v = Math.abs((y + 0.5) / S - 0.5) * 2;
          // Луч сужается к концу; поперечный луч короче — искра живая, не «прицел».
          const ray = (along: number, across: number, reach: number) => {
            const l = Math.max(0, 1 - along / reach);
            const half = 0.05 * l ** 1.4 + 0.002;
            return l ** 0.7 * Math.exp(-((across / half) ** 2));
          };
          const core = Math.exp(-((u * u + v * v) / 0.006));
          const a = Math.min(1, ray(v, u, 0.96) + ray(u, v, 0.62) + core);
          const i = (y * S + x) * 4;
          img.data[i] = 255;
          img.data[i + 1] = 255;
          img.data[i + 2] = 255;
          img.data[i + 3] = Math.round(a * 255);
        }
      ctx.putImageData(img, 0, 0);
      tex.refresh();
    }
  }
}
