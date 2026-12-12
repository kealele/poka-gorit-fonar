import './showcase.css';
import { CONTENT } from '@content/index';
import { TEXTS } from '@content/texts';
import { BALANCE } from '@core/balance';
import { MemoryStorage } from '@core/deps';
import { GameModel } from '@core/model/game';
import { Controls } from '@game/input/controls';
import { assetIds, assetUrl } from '../../assets/registry';
import { hasUiAsset } from '../assetVars';
import { button } from '../components/button';
import { CursorHint } from '../components/cursorHint';
import { DockArrow } from '../components/dockArrow';
import { Hint } from '../components/hint';
import { hudButton } from '../components/hudButton';
import { icon, keycap } from '../components/icon';
import { LanternBar } from '../components/lanternBar';
import { MoneyCounter } from '../components/moneyCounter';
import { type PanelSkin, panel } from '../components/panel';
import { Toasts } from '../components/toast';
import { h } from '../dom';
import { pieceUnderlay, type UnderlayKind } from '../screens/holdPanel';
import { Hud } from '../screens/hud';
import { TOKENS } from '../tokens';

/**
 * Витрина дизайн-системы (адрес игры с `?ds`, решение автора 2026-12-10): все токены и компоненты во всех состояниях,
 * живые экраны на настоящей модели (без движка). Описание правил — docs/design-system.md.
 * Добавил токен или компонент — добавь его сюда.
 */
export function mountShowcase(root: HTMLElement): void {
  const nav = h('nav.ds__nav');
  const main = h('main.ds__main');
  const page = h(
    'div.ds',
    {},
    h(
      'header.ds__header',
      {},
      h('div.type-title', {}, 'Пока горит фонарь — дизайн-система'),
      h(
        'div.type-caption.text-muted',
        {},
        'Токены: src/ui/tokens.ts · стили: src/ui/styles.css · компоненты: src/ui/components · правила: docs/design-system.md',
      ),
      nav,
    ),
    main,
  );
  root.append(page);

  const section = (id: string, title: string, intro: string, ...children: Node[]) => {
    nav.append(h('a.ds__link.type-label', { href: `#${id}` }, title));
    main.append(h('section.ds__section', { id }, h('h2.type-heading', {}, title), h('p.type-caption.text-muted', {}, intro), ...children));
  };

  section('colors', 'Цвета', 'TOKENS.color → var(--color-…). Семантика: деньги, принять, нейтрально, опасно, акцент.', colors());
  section('type', 'Типографика', 'TOKENS.type: роль = шрифт + кегль (px макета) + межстрочный. Класс .type-<роль>.', typography());
  section(
    'space',
    'Отступы, радиусы, тени',
    'TOKENS.space / radius / shadow. Все размеры умножаются на масштаб интерфейса --u.',
    spacing(),
  );
  section('motion', 'Движение', 'TOKENS.motion — «тяжёлое, вязкое»: плавное замедление без отскоков. Нажмите, чтобы проиграть.', motion());
  section('buttons', 'Кнопки', 'button(): green / gray / danger × lg / sm. Состояния показаны принудительно классами.', buttons());
  section('hud', 'HUD', 'Кнопки HUD, хоткеи, иконки, деньги, полоса фонаря.', hudParts());
  section('panels', 'Панели', 'panel(skin): подложка back + чёрная front из Figma. Нет экспорта — запасная форма.', panels());
  section('hints', 'Подсказки и сообщения', 'Hint (внизу), CursorHint (у курсора), Toasts (плашки-сообщения).', hints());
  section(
    'hold',
    'Трюм',
    'Клетка: пустая / встанет / не встанет; подложка под рыбой, которую несут (встанет / не встанет); подложка предмета — по редкости рыбы и для снаряжения.',
    holdParts(),
  );
  section(
    'screens',
    'Экраны',
    'Живые экраны на настоящей модели: окно улова, трюм, «в руке», итоги, находка, пауза, поручения.',
    screens(),
  );
}

// ---------- Токены ----------

function colors(): HTMLElement {
  return h(
    'div.ds__grid.ds__grid--swatches',
    {},
    ...Object.entries(TOKENS.color).map(([k, v]) =>
      h(
        'div.ds__swatch',
        {},
        h('div.ds__swatch-chip', { style: { background: `var(--color-${kebab(k)})` } }),
        h('div.type-label', {}, k),
        h('div.type-caption.text-muted', {}, v),
      ),
    ),
  );
}

function typography(): HTMLElement {
  const sample: Record<string, string> = {
    title: 'Искрянка',
    button: 'Забрать',
    hint: 'Рисуйте фигуру для вываживания',
    price: '$2 157',
    heading: 'Поручения',
    zone: 'Зона локации',
    money: '$2 157',
    buttonSmall: 'Повернуть',
    label: 'Название локации',
    keycap: 'G',
    body: 'Записка размокла, но слова ещё можно разобрать.',
    caption: 'Улов лежит в трюме — продать его можно будет в деревне.',
  };
  return h(
    'div.ds__stack',
    {},
    ...Object.entries(TOKENS.type).map(([k, v]) =>
      h(
        'div.ds__type-row',
        {},
        h(
          'div.type-caption.text-muted.ds__type-spec',
          {},
          `${k} · ${fontName(v.font)} ${v.size} / ${v.line}${v.tracking ? ` · +${v.tracking} em` : ''}`,
        ),
        h(`div.type-${kebab(k)}`, {}, sample[k] ?? k),
      ),
    ),
  );
}

function spacing(): HTMLElement {
  return h(
    'div.ds__stack',
    {},
    ...Object.entries(TOKENS.space).map(([k, v]) =>
      h(
        'div.ds__space-row',
        {},
        h('div.type-caption.ds__type-spec', {}, `space.${k} · ${v}`),
        h('div.ds__space-bar', { style: { width: `var(--space-${kebab(k)})` } }),
      ),
    ),
    h(
      'div.ds__row',
      {},
      ...Object.keys(TOKENS.radius).map((k) =>
        h('div.ds__radius', { style: { borderRadius: `var(--radius-${kebab(k)})` } }, h('span.type-caption', {}, `radius.${k}`)),
      ),
      ...Object.keys(TOKENS.shadow).map((k) =>
        h(
          'div.ds__shadow',
          {},
          h('div.ds__shadow-chip', { style: { boxShadow: `var(--shadow-${kebab(k)})` } }),
          h('span.type-caption', {}, k),
        ),
      ),
    ),
    h(
      'div.type-caption.text-muted',
      {},
      `Слои (z): ${Object.entries(TOKENS.z)
        .map(([k, v]) => `${k} ${v}`)
        .join(' · ')}`,
    ),
  );
}

function motion(): HTMLElement {
  const durations = Object.entries(TOKENS.motion).filter(([, v]) => typeof v === 'number') as [string, number][];
  const easings = Object.entries(TOKENS.motion).filter(([, v]) => typeof v === 'string') as [string, string][];
  const rows: HTMLElement[] = [];
  for (const [ek] of easings)
    for (const [dk, dv] of durations) {
      const dot = h('div.ds__motion-dot', {
        style: { transition: `transform var(--motion-${kebab(dk)}) var(--motion-${kebab(ek)})` },
      });
      rows.push(
        h('div.ds__motion-row', {}, h('div.type-caption.ds__type-spec', {}, `${ek} · ${dk} ${dv} мс`), h('div.ds__motion-track', {}, dot)),
      );
    }
  const play = button({
    label: 'Проиграть',
    size: 'sm',
    onPress: () => {
      for (const d of wrap.querySelectorAll<HTMLElement>('.ds__motion-dot')) d.classList.toggle('is-moved');
    },
  });
  const wrap = h('div.ds__stack', {}, play, ...rows);
  return wrap;
}

// ---------- Компоненты ----------

const STATES: [string, string][] = [
  ['обычная', ''],
  ['наведение', 'is-hover'],
  ['нажатие', 'is-pressed'],
  ['фокус', 'is-focus'],
  ['выбрана', 'is-selected'],
  ['неактивна', 'disabled'],
];

function buttons(): HTMLElement {
  const noop = () => {};
  const table = h('div.ds__states');
  table.append(h('div'), ...STATES.map(([n]) => h('div.type-caption.text-muted', {}, n)));
  for (const variant of ['green', 'gray', 'danger'] as const)
    for (const size of ['lg', 'sm'] as const) {
      table.append(h('div.type-caption.text-muted', {}, `${variant} · ${size}`));
      for (const [, cls] of STATES) {
        const b = button({
          label: variant === 'green' ? 'Забрать' : variant === 'gray' ? 'Отпустить' : 'Выбросить',
          variant,
          size,
          onPress: noop,
        });
        if (cls === 'disabled') b.disabled = true;
        else if (cls) b.classList.add(cls);
        table.append(h('div', {}, b));
      }
    }
  const confirm = button({ label: TEXTS.hold.discardConfirm, variant: 'danger', size: 'sm', onPress: noop });
  confirm.classList.add('is-confirm');
  return h(
    'div.ds__stack',
    {},
    table,
    h(
      'div.ds__row',
      {},
      h('div.type-caption.text-muted', {}, 'Опасная ждёт подтверждения (.is-confirm):'),
      confirm,
      h('div.type-caption.text-muted', {}, 'С хоткеем:'),
      button({ label: 'Забрать', variant: 'green', key: 'Enter', onPress: noop }),
      button({ label: 'Повернуть', size: 'sm', key: 'R', onPress: noop }),
    ),
  );
}

function hudParts(): HTMLElement {
  const noop = () => {};
  const hb = (skin: PanelSkin, ic: string, key: string | undefined, cls = '', keyRound = false) => {
    const b = hudButton({ skin, icon: ic, key, keyRound, label: key ?? ic, className: 'ds__hud-button', onPress: noop });
    if (cls) b.classList.add(cls);
    return h('div.ds__hud-cell', {}, b, h('div.type-caption.text-muted', {}, cls || 'обычная'));
  };
  const money = new MoneyCounter(2157);
  const lantern = new LanternBar();
  lantern.set(0.72, true);
  const slider = h('input', { type: 'range', min: '0', max: '1000', value: '720' }) as HTMLInputElement;
  slider.addEventListener('input', () => lantern.set(Number(slider.value) / 1000, Number(slider.value) > 0));
  const icons = assetIds('svg').filter((id) => id.startsWith('ui.icon.'));
  return h(
    'div.ds__stack',
    {},
    h(
      'div.ds__row',
      {},
      hb('small', 'ui.icon.dock', 'G'),
      hb('small', 'ui.icon.dock', 'G', 'is-active'),
      hb('small', 'ui.icon.quests', 'Q', 'is-hover'),
      hb('circle', 'ui.icon.bag', 'B', '', true),
      // Стрелка указателя на причал: вниз, вниз-влево, влево, вверх.
      ...[90, 135, 180, 270].map((deg) => {
        const a = new DockArrow();
        a.point(deg);
        return h('div.ds__icon-cell', { style: 'width:60px;height:60px;display:grid;place-items:center' }, a.el);
      }),
    ),
    h('div.ds__row', {}, keycap('G'), keycap('Enter'), keycap('Esc'), h('span.type-caption.text-muted', {}, 'Хоткеи видны только на ПК.')),
    h(
      'div.ds__row',
      {},
      ...icons.map((id) => h('div.ds__icon-cell', {}, icon(id), h('div.type-caption.text-muted', {}, id.replace('ui.icon.', '')))),
    ),
    h(
      'div.ds__row',
      {},
      money.el,
      button({ label: '+150', size: 'sm', variant: 'green', onPress: () => money.set(Math.round(Number(moneyVal(money)) + 150)) }),
      button({
        label: '−90',
        size: 'sm',
        variant: 'danger',
        onPress: () => money.set(Math.max(0, Math.round(Number(moneyVal(money)) - 90))),
      }),
    ),
    h('div.ds__lantern', {}, lantern.el),
    h('div.ds__row', {}, h('span.type-caption.text-muted', {}, 'Свет фонаря (меньше 20% — «дышит», 0 — погас):'), slider),
  );
}

function moneyVal(m: MoneyCounter): string {
  return (m.el.querySelector('.money__value')?.textContent ?? '0').replace(/\D/g, '') || '0';
}

function panels(): HTMLElement {
  const skins: [PanelSkin, string][] = [
    ['small', 'кнопки HUD'],
    ['money', 'деньги'],
    ['circle', 'сумка'],
    ['hint', 'у курсора'],
    ['tip', 'подсказка внизу, плашки'],
    ['zone', 'плашка зоны (один слой, PNG)'],
    ['box', 'поручения, «В руке»'],
  ];
  return h(
    'div.ds__row.ds__row--top',
    {},
    ...skins.map(([s, note]) =>
      h(
        'div.ds__panel-cell',
        {},
        panel(s, `ds__panel ds__panel--${s}`, h('span.type-label', {}, s)),
        h('div.type-caption.text-muted', {}, note),
      ),
    ),
    h(
      'div.ds__panel-cell',
      {},
      panel('big', 'ds__panel--big', h('span.type-label', {}, 'big')),
      h('div.type-caption.text-muted', {}, 'окна (679×638)'),
    ),
  );
}

function hints(): HTMLElement {
  const hint = new Hint();
  hint.show(TEXTS.hints.reel, 'ui.icon.mouse-lmb');
  const cursor = new CursorHint(TEXTS.hints.cast);
  cursor.set({ x: 0, y: 0 });
  const dim = new CursorHint(TEXTS.hints.cast);
  dim.set({ x: 0, y: 0 }, true);
  const toasts = new Toasts();
  return h(
    'div.ds__stack',
    {},
    h('div.ds__hint-stage', {}, hint.el),
    h(
      'div.ds__row',
      {},
      h('div.ds__cursor-stage', {}, cursor.el),
      h('div.type-caption.text-muted', {}, 'можно'),
      h('div.ds__cursor-stage', {}, dim.el),
      h('div.type-caption.text-muted', {}, 'нельзя (далеко, суша)'),
    ),
    h(
      'div.ds__row',
      {},
      button({ label: 'Обычная', size: 'sm', onPress: () => toasts.show(TEXTS.hints.castEmpty) }),
      button({ label: 'Внимание', size: 'sm', onPress: () => toasts.show(TEXTS.hints.noRoom, { tone: 'warn' }) }),
      button({ label: 'Потеря', size: 'sm', variant: 'danger', onPress: () => toasts.show(TEXTS.hints.escaped, { tone: 'danger' }) }),
    ),
    h('div.ds__toast-stage', {}, toasts.el),
  );
}

function holdParts(): HTMLElement {
  const cell = (cls: string, note: string) =>
    h('div.ds__hud-cell', {}, h(`div.hold__cell${cls ? `.${cls}` : ''}.ds__cell`), h('div.type-caption.text-muted', {}, note));
  const has = hasUiAsset('ui.hold.cell') ? '.has-cell' : '';
  const piece = (kind: UnderlayKind, note: string, fish?: string) => {
    const url = fish ? assetUrl(fish) : undefined;
    return h(
      'div.ds__hud-cell',
      {},
      h(
        'div.hold__piece',
        { style: '--w: 2; --h: 1' },
        h('div.hold__cell', { style: { gridColumn: '1' } }),
        h('div.hold__cell', { style: { gridColumn: '2' } }),
        pieceUnderlay(
          [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
          ],
          kind,
        ),
        url ? h('img.hold__fish', { src: url, alt: '' }) : '',
      ),
      h('div.type-caption.text-muted', {}, note),
    );
  };
  return h(
    `div.hold.is-open${has}.ds__hold`,
    {},
    h(
      'div.ds__row',
      {},
      cell('', 'пустая'),
      cell('is-ok', 'сюда встанет'),
      cell('is-bad', 'не встанет'),
      piece('ok', 'несут: встанет', 'fish.herring'),
      piece('bad', 'несут: не встанет', 'fish.herring'),
      piece('common', 'обычная', 'fish.herring'),
      piece('uncommon', 'необычная', 'fish.pike'),
      piece('rare', 'редкая', 'fish.ink-ray'),
      piece('legendary', 'легендарная', 'fish.last-catch'),
      piece('gear', 'снаряжение'),
    ),
  );
}

// ---------- Живые экраны ----------

function screens(): HTMLElement {
  const open = () => openStage();
  return h(
    'div.ds__stack',
    {},
    h(
      'p.type-body',
      {},
      'Экраны открываются поверх витрины на настоящей модели игры (без движка: вместо моря — текстура воды). Сверху — панель кнопок для смены состояний.',
    ),
    button({ label: 'Открыть экраны', variant: 'green', onPress: open }),
  );
}

function openStage(): void {
  const storage = new MemoryStorage();
  const model = new GameModel({ clock: { now: () => performance.now() }, random: Math.random, storage }, CONTENT, BALANCE);
  const controls = new Controls(window);
  const hud = new Hud(model, controls);
  model.startNight();
  model.addMoney(2157);
  const water = assetUrl('world.water');
  const stage = h('div.ds-stage', { style: water ? { backgroundImage: `url("${water}")` } : {} }, hud.el);
  let raf = 0;
  const loop = () => {
    hud.update();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  const fishIds = CONTENT.fish.filter((f) => f.stats).map((f) => f.id);
  let n = 0;
  const catchFish = (): void => {
    if (model.sea.loot) return;
    if (model.sea.phase === 'ended') model.startNight();
    model.sea.debugBite(fishIds[n++ % fishIds.length]);
    model.sea.debugCatch();
  };
  const btn = (label: string, fn: () => void) => h('button.ds-stage__btn.type-caption', { type: 'button', onclick: fn }, label);
  const toolbar = h(
    'div.ds-stage__bar',
    {},
    btn('Улов', catchFish),
    btn('Рыба в руке', () => {
      for (let i = 0; i < 40 && !(model.sea.loot?.stage === 'hand'); i++) {
        catchFish();
        if (model.sea.loot?.stage === 'offer') model.sea.takeLoot();
      }
    }),
    btn('Трюм', () => controls.trigger('hold', 'pointer')),
    btn('Поручения', () => controls.trigger('quests', 'pointer')),
    btn('Причал', () => controls.trigger('dock', 'pointer')),
    btn('Вываживание', () => {
      if (model.sea.phase === 'sail') model.sea.debugBite(fishIds[0]);
    }),
    btn('Сорвалась', () => model.events.emit('fish:escaped', { fishId: fishIds[0] ?? '' })),
    btn('Не клюёт', () => model.events.emit('cast:empty', {})),
    btn('Нет прохода', () => model.events.emit('zone:blocked', { zoneId: 'fog' })),
    btn('Свет 10%', () => model.lantern.setFraction(0.1)),
    btn('Находка', () => model.events.emit('finding:picked', { findingId: CONTENT.findings[0]?.id ?? '', x: 0, y: 0 })),
    btn('Итоги', () => model.events.emit('night:ended', { reason: 'returned', fishCount: 3, value: 420 })),
    btn('Тьма', () => model.events.emit('night:ended', { reason: 'lost', fishCount: 2, value: 180 })),
    btn('Новая ночь', () => model.startNight()),
    btn('Пауза', () => controls.trigger('pause', 'pointer')),
    btn('+100', () => model.addMoney(100)),
    btn('× Закрыть', () => {
      cancelAnimationFrame(raf);
      hud.destroy();
      controls.destroy();
      stage.remove();
    }),
  );
  stage.append(toolbar);
  document.body.append(stage);
}

// ---------- Утилиты ----------

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const fontName = (_f: string) => 'Greengoth Regular';
