// The hand-drawn towns, by hub (docs/design/town/layout.md §3). A hub without a plan keeps the generated stamp.
import { BRINDLEHOLLOW } from './brindlehollow';
import type { TownPlan } from './types';

export const TOWN_PLANS: Readonly<Record<string, TownPlan>> = { [BRINDLEHOLLOW.hub]: BRINDLEHOLLOW };
