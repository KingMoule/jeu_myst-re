/** Every type of the kit by name. Complete: a ticket fills its own file and never touches this one. */
import type { KitDef, KitType } from '../kit';
import { gateposts } from '../props/gate';
import { axle } from '../props/axle';
import { fingerpost, noticeboard, readstone, seat, well } from '../props/square';
import { bell, lumber, stones, vats } from '../props/stock';
import { cart, pen, stall, trough } from '../props/trade';
import { garden, washing, yard } from '../props/yard';
import { barn } from './barn';
import { cottage } from './cottage';
import { forge } from './forge';
import { gatehouse } from './gatehouse';
import { hall } from './hall';
import { house } from './house';
import { inn } from './inn';
import { loft } from './loft';
import { market } from './market';
import { row } from './row';
import { shed } from './shed';
import { tower } from './tower';
import { oak } from '../props/oak';

export const KIT_DEFS: Record<KitType, KitDef> = {
  cottage, row, house, hall, inn, market, forge, shed, barn, loft, gatehouse, tower,
  yard, garden, washing,
  well, axle, stone: readstone, fingerpost, seat, board: noticeboard, stall, cart, trough, pen, gateposts,
  bell, lumber, stones, vats, oak,
};
