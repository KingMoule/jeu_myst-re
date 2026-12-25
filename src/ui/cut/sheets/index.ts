/** The sheets of the stations and the town's windows, by the kind of the window that lies on them (one file each; the forge's is laid by crafting.ts, the vault's by ui.ts). */
import './soot.css';
import type { Sheet } from '../sheets';
import { alembic } from './alembic';
import { factor } from './factor';
import { field } from './field';
import { hearth } from './hearth';
import { homestead } from './homestead';
import { kiln } from './kiln';
import { lodge } from './lodge';
import { runestone } from './runestone';
import { tannery } from './tannery';
import { vendor } from './vendor';
import { workbench } from './workbench';
import { yard } from './yard';

export const TOWN: Readonly<Record<string, Sheet>> = { hearth, workbench, alembic, lodge, tannery, yard, kiln, field, homestead, runestone, scorch_factor: factor, vendor };
