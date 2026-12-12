import type { CellShape, GameContent } from './types';

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Проверка данных контента: уникальные ID нужного вида, ссылки между сущностями, формы клеток.
 * Возвращает список ошибок (пустой — всё хорошо). Запускается в тестах и при старте в dev-сборке.
 */
export function validateContent(c: GameContent): string[] {
  const errors: string[] = [];
  const ids = (kind: string, list: readonly { id: string }[]): Set<string> => {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (!ID_RE.test(id)) errors.push(`${kind}: ID «${id}» — только латиница, цифры и дефис (kebab-case)`);
      if (seen.has(id)) errors.push(`${kind}: повторяющийся ID «${id}»`);
      seen.add(id);
    }
    return seen;
  };
  const fish = ids('fish', c.fish);
  const zones = ids('zones', c.zones);
  const figures = ids('figures', c.figures);
  const upgrades = ids('upgrades', c.upgrades);
  const findings = ids('findings', c.findings);
  ids('orders', c.orders);
  ids('places', c.places);

  const nums = new Set<number>();
  for (const f of c.fish) {
    if (nums.has(f.num)) errors.push(`fish: повторяющийся номер ${f.num}`);
    nums.add(f.num);
    const s = f.stats;
    if (!s) continue;
    if (!zones.has(s.zone)) errors.push(`fish ${f.id}: неизвестная зона «${s.zone}»`);
    for (const fig of s.figures) if (!figures.has(fig)) errors.push(`fish ${f.id}: неизвестная фигура «${fig}»`);
    if (s.figures.length === 0) errors.push(`fish ${f.id}: пустой пул фигур`);
    if (!(s.hp > 0 && s.reelTimeSec > 0 && s.price >= 0)) errors.push(`fish ${f.id}: hp и время > 0, цена ≥ 0`);
    errors.push(...shapeErrors(`fish ${f.id}: holdShape`, s.holdShape));
  }
  for (const z of c.zones) {
    if (z.unlockedBy && !upgrades.has(z.unlockedBy)) errors.push(`zone ${z.id}: неизвестное улучшение «${z.unlockedBy}»`);
  }
  for (const fig of c.figures) {
    if (fig.path.length < 2) errors.push(`figure ${fig.id}: контур короче 2 точек`);
    if (!(fig.speed.slowMs > fig.speed.fastMs && fig.speed.fastMs >= 0)) errors.push(`figure ${fig.id}: нужно 0 ≤ fastMs < slowMs`);
  }
  for (const u of c.upgrades) {
    if (u.levels.length === 0) errors.push(`upgrade ${u.id}: нет уровней`);
    for (const lvl of u.levels) {
      for (const e of lvl.effects) {
        if (e.type === 'zoneAccess' && !zones.has(e.zone)) errors.push(`upgrade ${u.id}: неизвестная зона «${e.zone}»`);
        if (e.type === 'holdShape') errors.push(...shapeErrors(`upgrade ${u.id}: holdShape`, e.shape));
      }
    }
  }
  for (const p of c.places) {
    if (!p.name) errors.push(`place ${p.id}: нет названия`);
    if (!(p.radiusSec >= 0)) errors.push(`place ${p.id}: radiusSec ≥ 0`);
  }
  for (const f of c.findings) if (f.zone && !zones.has(f.zone)) errors.push(`finding ${f.id}: неизвестная зона «${f.zone}»`);
  for (const o of c.orders) {
    for (const item of o.fish ?? []) if (!fish.has(item.fishId)) errors.push(`order ${o.id}: неизвестная рыба «${item.fishId}»`);
    if (o.findingId && !findings.has(o.findingId)) errors.push(`order ${o.id}: неизвестная находка «${o.findingId}»`);
  }
  if (c.depths) {
    const { artSize, scenes, scatter } = c.depths;
    ids('depths', [...scenes, ...scatter.items]);
    for (const { id, art } of [...scenes, ...scatter.items]) {
      const [x0, y0, x1, y1] = art;
      if (!(x0 >= 0 && y0 >= 0 && x0 < x1 && y0 < y1 && x1 <= artSize[0] && y1 <= artSize[1]))
        errors.push(`depths ${id}: кусок рисунка — [лево, верх, право, низ] в пределах ${artSize.join('×')}`);
    }
  }
  if (c.island.shore.length < 3) errors.push('island: в контуре берега меньше 3 точек');
  const outside = (v: number) => !(Math.abs(v) <= 0.5);
  if ([...c.island.shore.flat(), ...c.island.landing].some(outside))
    errors.push('island: координаты берега и схода — в пределах картинки (−0.5…0.5)');
  if (!c.holds.start) errors.push('holds: нет стартовой формы трюма «start»');
  for (const [id, shape] of Object.entries(c.holds)) errors.push(...shapeErrors(`holds.${id}`, shape));
  return errors;
}

function shapeErrors(where: string, shape: CellShape): string[] {
  if (shape.length === 0 || !shape.some((r) => r.includes('#'))) return [`${where}: пустая фигура`];
  if (shape.some((r) => /[^#.]/.test(r))) return [`${where}: допустимы только «#» и «.»`];
  return [];
}
