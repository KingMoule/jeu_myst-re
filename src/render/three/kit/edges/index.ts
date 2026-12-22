import type { Edge, EdgeBuilder } from '../kit';
import { SOFT } from './soft';
import { wall } from './wall';

export const EDGES: Partial<Record<Edge, EdgeBuilder>> = { wall, ...SOFT };
