import type { Splash } from '@core/fishing/splashes';
import { hex, TOKENS } from '@ui/tokens';
import * as Phaser from 'phaser';
import { assetVariants } from '../../assets/registry';
import type { AnimConfig } from '../anim/config';
import { DEPTH } from './boatView';
import { FishSchool, fishBody, type SchoolEnv } from './fishSchool';
import type { BoilSpot } from './seaShaders';

/** Точек вдоль тела рыбы: ≈ 50 px на экране — изгиб гладкий. */
const BODY = 9;

/**
 * Рыбное место (game-concept 5.7, решение автора 2026-12-12, реф. Dredge): под водой кружат маленькие тени рыб (вид
 * сверху). Бурлит сама вода — шейдер моря берёт отсюда место и силу (spot). Поведение рыб — fishSchool.ts.
 */
export class FishSpotView {
  private readonly school: FishSchool;
  private readonly ropes: Phaser.GameObjects.Rope[];
  private readonly body = new Float32Array(BODY * 2);
  /** Сила бурления 0..1: появляется, стихает на время боя, уходит. */
  private level = 0;
  private leaving = false;
  private scared = false;

  constructor(
    scene: Phaser.Scene,
    private readonly s: Splash,
    private readonly cfg: () => AnimConfig,
  ) {
    const kinds = assetVariants('world.fish-shadow');
    this.school = new FishSchool(s.x, s.y, s.r, kinds.length, cfg().fishSpot.fish);
    this.ropes = this.school.fish.map((f) => {
      const r = scene.add
        .rope(s.x, s.y, kinds[f.kind] as string)
        .setPoints(BODY)
        .setDepth(DEPTH.spots);
      r.setScale(f.size / r.frame.width)
        .setTintMode(Phaser.TintModes.FILL)
        .setColors(hex(TOKENS.color.darkness));
      return r;
    });
  }

  /** Место и сила бурления для шейдера воды. */
  get spot(): BoilSpot {
    const l = this.level;
    return { x: this.s.x, y: this.s.y, r: this.s.r, level: l * l * (3 - 2 * l) };
  }

  /** Кадр. false — место исчезло полностью, можно удалять. */
  update(dtMs: number, env: SchoolEnv, view: Phaser.Geom.Rectangle): boolean {
    const c = this.cfg().fishSpot;
    const want = this.leaving ? 0 : env.scared ? c.calm : 1;
    const ms = want < this.level ? c.vanishMs : c.appearMs;
    this.level += Math.sign(want - this.level) * Math.min(Math.abs(want - this.level), dtMs / ms);
    if (this.leaving && this.level <= 0) return false;
    // Распуганные в бою уже не возвращаются; место исчезло само — рыбы спокойно плывут, уходя в глубину.
    if (!this.leaving) this.scared = env.scared;
    this.school.step(dtMs / 1000, { ...env, scared: this.scared }, c.fish);

    const seen = isSeen(this.s, view);
    for (const r of this.ropes) r.setVisible(seen);
    if (seen) this.draw();
    return true;
  }

  private draw(): void {
    const c = this.cfg().fishSpot.fish;
    const shown = Math.min(1, this.spot.level * 1.6);
    this.school.fish.forEach((f, i) => {
      const rope = this.ropes[i] as Phaser.GameObjects.Rope;
      fishBody(this.body, BODY, f, c.wave);
      const scale = rope.scaleX;
      for (let p = 0; p < BODY; p++) {
        const pt = rope.points[p] as Phaser.Math.Vector2;
        pt.x = (this.body[p * 2]! - this.s.x) / scale;
        pt.y = (this.body[p * 2 + 1]! - this.s.y) / scale;
      }
      // Одни рыбы глубже других — бледнее.
      rope.setAlpha(c.alpha * (0.6 + 0.4 * ((f.seed * 7.3) % 1)) * f.alpha * shown);
      rope.setDirty();
    });
  }

  /** Место исчезает: рыбы уходят в глубину, вода успокаивается. */
  leave(): void {
    this.leaving = true;
  }

  destroy(): void {
    for (const r of this.ropes) r.destroy();
  }
}

/** Попадает ли место в кадр (с запасом на разбегающихся рыб). */
export function isSeen(s: { x: number; y: number; r: number }, view: Phaser.Geom.Rectangle): boolean {
  const pad = s.r * 1.5;
  return s.x > view.x - pad && s.x < view.right + pad && s.y > view.y - pad && s.y < view.bottom + pad;
}
