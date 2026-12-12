import type { GameContent } from '@core/content/types';
import { DEPTHS } from './depths';
import { FIGURES } from './figures';
import { FINDINGS } from './findings';
import { FISH } from './fish';
import { HAZARD_SHAPES } from './hazardShapes';
import { HOLDS } from './holds';
import { ISLAND } from './island';
import { ORDERS } from './orders';
import { PLACES } from './places';
import { UPGRADES } from './upgrades';
import { ZONES } from './zones';

/** Весь контент игры одним объектом — передаётся в модель (в тестах можно подставить свой). */
export const CONTENT: GameContent = {
  fish: FISH,
  zones: ZONES,
  figures: FIGURES,
  upgrades: UPGRADES,
  findings: FINDINGS,
  orders: ORDERS,
  places: PLACES,
  island: ISLAND,
  hazardShapes: HAZARD_SHAPES,
  depths: DEPTHS,
  holds: HOLDS,
};

export { TEXTS } from './texts';
