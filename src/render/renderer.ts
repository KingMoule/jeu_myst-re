import { hash2, valueNoise } from '../core/rng';
import { toEnd } from '../core/util';
import { agentTitle } from '../game/contracts';
import { MAT, RARITY_COLORS, type Item } from '../data/items';
import { crownOf, figureFrame, figureOf, figurePic, figureTold, LYING, PLAYER_CLOTH, PLAYER_HAIR, PLAYER_SKIN, shieldTint, SITTING, sweepFigures, type Figure, type Pic } from './figures';
import type { BurstOpts } from './three/debris';
import { layNames, type MapName } from './mapnames';
import { isPlayerRef, mine, refOf } from '../game/actor';
import { bandOf } from '../game/realm/bandkit';
import { othersOf, wornGuessed } from '../net/folkview';
import type { Fx, Game, GroundLoot, Monster } from '../game/game';
import { blowReach, burrowed, chargeWindup, dragRadius, dragWindup, dustWindup, emberBurning, hazardMonsters, heaveWindup, jawRadius, leapHeight, leapWindup, MEND_CAST, mendTarget, midMove, plantWindup, rallyWindup, rootWindup, skyLift, smokeLive, smokeWindup, snapWindup, SPLIT_FORM, surgeWindup, sweepWindup, swoopWindup, thornWindup, thrumWindup, volleyWindup, webWindup, winded, SWOOP_WIND } from '../game/behaviors';
import { stompWindup, unstirred } from '../game/wild/cairn';
import { boulderAt, CHAIN_LINKS, chainWindup, crouchGlow, crouchShiver, drawChainLane, drawDen, drawHazards, emberColor, linkAt, linkSprite, posed, SILT, SILT_DARK, SMOKE_GREY, smokeLook, SOOT, type GroundHost } from './hazards';
import { BEHAVIOR_HINTS, HALF_HINT } from '../data/monsters';
import { ARROW_MID, ARROW_THIN, arcVy, bump, flightYaw, HOWL_ECHO, howlSparks, mendProgress, moteRate, PLATE_ANGLES, PLATE_R, PLATE_SCALE, PLATE_TALL, plateAngle, plateDelay, plateGlow, plateRise, plateSprite, plateYaw, threadPhase } from './behaviorfx';
import type { AgentState } from '../game/state';
import { activityText } from '../game/profile';
import { MAP_H, MAP_W, T, TOWN_R, TOWN_X, TOWN_Y, soloMap, type HiddenSite, type LandmarkSite, type PlaceSite, type Station } from '../game/world';
import { isFullMoon, isFullMoonNight, moonLine, ringAt, ruinKey, ruinSearched, untilNextDay } from '../game/ruins';
import { bareAt } from './crag';
import { paintDebris } from './debris2d';
import { paintLitter, soloLook } from './litter';
import { EDGE_FELL, EDGE_GATHER, EDGE_STONE, EDGE_WILD, boulderOf, bushLeaf, cappedIn, footOf, reedOf, offTile, rockScaleAt, stoneOf, treeScaleAt, variantAt, woodAt, type BoulderKind } from './plants';
import { STRIDES, boulderSprite, cragSprite, fromMatrix, hasPicture, headroom, herbSprite, humanSprite, lookOfMonster, monsterSprite, rockSprite, shade, smallSprite, spritePixels, treeSprite, wildStone } from './sprites';
import { CROWD_CAP, LINE_REST, PAL_PRIO, PARTY_PRIO, RESIDENT_NAME, RESIDENT_PRIO, TAG_RADIUS, crowdCap, crowdTagged, lineRest, palsOf, plainBody, secondLine, takeLifted, takeLine, takePlace } from './crowdlod';
import { townUnder } from '../game/townpick';
import { HELD_FROM, HELD_RANK, FRONT_NEAR, crowdFar, crowdReach, drawBack, easeSign, houseFronts, liftOver, nameGap, onRects } from './nameroom';
import { FOUND, foeMost, foundLight, foundMost, foundSpark, glintInk, glintLevel, glintOf, type Ink } from './nightglint';
import { LabelSpace, clearHud, clearShift, holdName, labelOpacity, slideClear } from './labelspace';
import { barFade, crowdDim, easeSee, hidesFeet, labelFade, zoomOut } from './seethrough';
import { ELITE_COLOR, ELITE_MOD } from '../data/elites';
import { drawWorldBossGround } from './worldboss';
import { drawGatheringGround } from './gathering';
import { currentGathering } from '../game/gatherings';
import { activeWorldBoss, telegraphs } from '../game/worldboss';
import { drawPools } from './stairpools';
import { DELVE_TILE_COLORS, DT_FLOOR, DT_WALL, delveAnchors, delveGround, delveLabels, delveProps, drawDelveDark, drawStairwell, type PropHost } from './delve';
import { floorPalette, nearAt } from '../game/dungeon';
import { itemColor } from '../game/sets';
import { drawFieldSoil, fieldDrawables } from './field';
import { WORK_LOOKS, workSites, workStage } from './workstages';
import { catchMul, coursesDone } from '../game/works';
import { WORK } from '../data/works';
import { warrenDrawables } from './trapping';
import { bodyUnder, middleOf } from './bossaim';
import { drawnAside, HOVER_CSS, HOVER_CURSOR, HOVER_RGB, newHoverHit, pickHover, stationRingRect, treeOver, type HoverHit, type HoverKind } from './hover';
import { raidLabel, raidedWarren } from '../game/raids';
import { RAID_COLOR, TRAP_TIER } from '../data/trapping';
import { snareAt, snareCatches, snareNext } from '../game/trapping';
import { clayCut, clayDug, digTime, type ClayCut } from '../game/kiln';
import { fireAt, kilnWind } from '../game/kilnfire';
import { CUT_HOLDS, WARE } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { CLODS, clodSprite, CUT_REACH, cutHollow, cutState, cutTiles, drawKilnFire, drawKilnSmoke, drawYardKiln, HEARTH, hearthDisc, hearthGlow, HOLLOW, KILN_MOUTH, kilnLight, paintCut, postSpot } from './kiln';
import type { GatherNode } from '../game/world';
import { kindLoreBadge, loreBadge, warrenLore } from '../game/lore';
import { beastBadge } from '../game/beastlore';
import { isRestless, RESTLESS_WORD, seasonAt, wornFlourish } from '../game/seasons';
import { drawFlourish } from './flourish';
import { fillSigned, signWidth, strokeSigned } from './signart';
import { Color } from 'three';
import { World3D, windAt, type Host3D } from './three/world3d';
import { fadeStep, RAIN_AIR, rainFalls, rainLean, SNOW_AIR, snowDrift, snowFalls } from './three/weather';
import { PX, type VoxelOpts } from './three/voxel';
import { PITCH, VS } from './three/consts';
import { forgeHearth } from './three/kit/types/forge';
import { tuftMask } from './three/grass';
import { contactShade, HOVERING, hoverLift, hoverShade, shadeDisc, skyShade, TREE_SHADE, type Shade } from './groundshade';
import { WATER_Y } from './three/water';
import { arrowSprite, blowTrail, HELD_DEFS, heldAngle, heldSprite, NOCK_BACK, nockedArrow, rhythmTrail, strike, tipOffset, toolKind, trailArc, twoHanded, trailColor, trailGlow, trailInner, weaponKind, workSwing, type HeldKind, type TrailSpan } from './weapons';
import { dayPhase, daylight, edgeOfDay, lerpHex, overSnow, overWild, WILD_LOW, windowGlow, type Daylight } from './daylight';
import { townGround } from './townground';
import { townGroundSteps } from './townsurface';
import { CUTS, lampMoth, paintCrossing, paintMark, paintShop, shopLight, townMark } from './towncraft';
import { FlatTowns, type TownPicture } from './kit2d';
import type { GameWorld, PlannedTown } from '../game/worldlike';
import { cutPlate, PLATE_INK } from './cutplate';
import { dart } from './dart';
import { homeOver, pointOn, stationUnder } from './roofaim';
import { DROP_FORE, dropPicture, dropUnder } from './dropaim';
import { BASELINE, layoutNames, nameAt, ROW_H, type DropSpot, type NameRow } from './lootnames';
import { ARMS, bodyBlow, mixOf, newStage, stage, type Bent, type Blow } from './blows';
import { DAMP, DAMP_TINT, dampBlock, edgeAmt, fillAround, fillCorners, iceAmt, overWater, snowAmt, SOFT } from './groundedge';
import { groundId, GroundPaint, mountainAt, RIMES, stoneId } from './groundpaint';

/** `lookTileColor` as numbers, by look (-1 first) and tile kind, filled as asked for. */
const LOOK_COLOURS: number[] = [];
/** The stone of each look's mountains (`stoneId`), likewise. */
const LOOK_STONES: number[] = [];

/** A hand lantern carried after dark: rows top (handle) to bottom, handle at row 0, column 1. */
const LANTERN_ROWS = ['.k.', 'kyk', 'yYy', 'kyk', 'kkk'];
const LANTERN_PAL = { k: '#3a3028', y: '#ffb347', Y: '#fff3b0' };
/** How dark it must be before lanterns come out, and how quickly they reach full glow. */
const LANTERN_FROM = 0.4;
const LANTERN_RAMP = 0.35;

/** Stable 0..1 from a string (who carries a lantern). */
function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Lantern glow strength for a night factor (0 by day, 1 deep in the night). */
export function lanternGlow(night: number): number {
  return Math.max(0, Math.min(1, (night - LANTERN_FROM) / LANTERN_RAMP));
}

/** Inside the town walls the lamp posts light the streets: lanterns are lit only past them (a 2-tile fade). */
export function lanternOutside(x: number, y: number): number {
  const d = Math.max(Math.abs(x - TOWN_X), Math.abs(y - TOWN_Y)) - (TOWN_R - 0.5);
  return Math.max(0, Math.min(1, d / 2));
}

/** Chip colors for a gathering node id (wood, stone and ore, leaves and petals, water). */
export function chipColors(id?: string): string[] {
  if (id && TREE_LOOK[id]) return ['#c89a62', TREE_LOOK[id][2], TREE_LOOK[id][1]];
  if (id && CRAG_LOOK[id]) return [CRAG_LOOK[id][0], shade(CRAG_LOOK[id][0], 0.25), CRAG_LOOK[id][0]];
  if (id && ROCK_LOOK[id]) return [ROCK_LOOK[id][0], ROCK_LOOK[id][1], ROCK_LOOK[id][0]];
  if (id && HERB_LOOK[id]) return [HERB_LOOK[id][1], HERB_LOOK[id][2]];
  if (id?.startsWith('fish')) return ['#d8f0ff', '#ffffff', '#7fbfe8'];
  return ['#c8b89a', '#9a8a6a'];
}

/** A monster's knockback state (renderer only). */
interface Kick {
  t: number;
  dx: number;
  dy: number;
  k: number;
  flash: number;
}

/** Hit-stop on a crit (seconds) and the whole recoil's length. */
/** A dying monster's fall: it tips over (TOPPLE_FALL s, accelerating), lies a beat, then sinks and fades. */
export const TOPPLE_FALL = 0.28;
export const TOPPLE_TIME = 1.3;
const MAX_CORPSES = 24;
/** A frame this long (seconds: the most main.ts tells of) is a gap: nothing was drawn for a while. */
const GAP = 0.25;
/** How far the player reels when hurt (a knockCurve strength). */
const PLAYER_REEL = 0.45;
interface Fallen {
  spr: HTMLCanvasElement;
  x: number;
  y: number;
  scale: number;
  /** +1: leans to the right (screen) as it falls, -1: to the left. */
  dir: number;
  t0: number;
  frame: number;
  /** Time scale of the fall (bosses go down slower). */
  slow: number;
  /** A boss's light colour: a burst and a fading shaft as it falls ('' for none). */
  light: string;
  /** An adventurer's death count when last drawn. */
  deaths: number;
  /** It has reached the ground. */
  down: boolean;
  how: Fall;
}
/** Dust off the ground by zone (the town and below ground first). */
const DUSTS = [['#a89a80', '#8d806a'], ['#8f8a5c', '#a59a70'], ['#5f6144', '#77775a'], ['#7d736c', '#5c534e'], ['#f2f7fc', '#d6e2ee']];
const STEP_DUST: BurstOpts = { n: 2, speed: 0.35, up: 0.55, life: 0.4, size: 0.045, grav: 0.5 };
const FALL_DUST: BurstOpts = { n: 10, speed: 1.1, up: 0.9, life: 0.55, size: 0.065, grav: 0.6 };
/** The grounds, beside snow and ice, too pale for a lit figure to show on (`overWild`), by the look's index. */
const PALE_LOOK: readonly boolean[] = LOOK_NAMES.map((l) => l === 'rock' || l === 'snow' || l === 'frost' || l === 'saltflat');
/** The player as drawn, whatever they wear over it. */
const PLAYER_LOOK = { tunic: PLAYER_CLOTH, hair: PLAYER_HAIR, skin: PLAYER_SKIN };
/** Where a shield is worn: tiles behind the middle, up (as on screen) and in front. */
const SHIELD_X = 0.2;
const SHIELD_H = 0.36;
/** 3D: higher by this, as what stands in front of the body is seen lower. */
const SHIELD_UP = 0.07;
const SHIELD_DZ = 0.17;
/** Where a find is held out: tiles ahead, and up (as on screen). */
const FIND_X = 0.42;
const FIND_H = 0.5;
/** Zoomed out further than this, an ordinary adventurer's is left out: a few pixels, and a model each. */
const SHIELD_ZOOM = 1.6;
/** Somebody's figure and its pictures, for as long as what they wear is the same. */
interface Dressed {
  look: { tunic: string; hair: string; skin: string };
  told: number;
  head?: Item;
  chest?: Item;
  legs?: Item;
  hands?: Item;
  feet?: Item;
  /** The rarity of the first two when it was made. */
  r0: number;
  r1: number;
  f: Figure;
  /** Their pictures, by frame and facing (one let go of since has no `spr`: figures.ts). */
  c: Pic[];
  /** How far over a bare head what they wear on it reaches (`crownOf`). */
  crown: number;
  /** When to look again at what they wear. */
  next: number;
}
const newFallen = (spr: HTMLCanvasElement): Fallen => ({ spr, x: 0, y: 0, scale: 1, dir: 1, t0: 0, frame: 0, slow: 1, light: '', deaths: 0, down: false, how: 'side' });
/**
 * Foliage in the wind (3D): tiles of sideways bend per (tile of height)², so a tree's crown moves a few pixels at
 * most and its trunk stays planted; small plants are lighter and bend more for their size.
 */
const SWAY_TREE: VoxelOpts = { sway: 0.03, edge: EDGE_WILD };
const SWAY_PINE: VoxelOpts = { sway: 0.015, edge: EDGE_WILD };
/** The same for one that can be felled, and a herb: the moon finds them. */
const FELL_TREE: VoxelOpts = { sway: 0.03, edge: EDGE_FELL };
const FELL_PINE: VoxelOpts = { sway: 0.015, edge: EDGE_FELL };
const SWAY_HERB: VoxelOpts = { sway: 0.2, edge: EDGE_GATHER };
/** A dead tree's boughs are thin: as deep as wide they were a clump. */
const DEAD_VOX: VoxelOpts = { maxHalf: 2, sway: 0.005, edge: EDGE_WILD };
/** How deep a boulder is: the depths where its model has the fewest triangles for its bulk (hundreds stand in a far view). */
const STONE_VOX: Readonly<Record<BoulderKind, VoxelOpts>> = { split: { maxHalf: 4, edge: EDGE_STONE }, slab: { maxHalf: 4, edge: EDGE_STONE }, stones: { maxHalf: 2, edge: EDGE_STONE } };
const SWAY_BUSH: VoxelOpts = { sway: 0.1 };
const SWAY_REED: VoxelOpts = { sway: 0.2 };
/** A boss falls at this fraction of the normal speed, with a burst of sparks in its colour. */
const BOSS_FALL_SLOW = 0.55;
/** How strong a light's halo is at its middle, for a strength of 1. */
const GLOW_PEAK = 0.42;
const BOSS_BURST = { n: 40, speed: 2.2, up: 3, life: 1.4, size: 0.08, grav: 1, glow: 1.8 };

/** A fallen body's pose `since` seconds after death: how far it has tipped back (radians), sink (tiles), opacity. */
/** How far a body is tipped once it is down (radians): 1 of `falling`'s way. */
const FULL = 1.35;
export function toppleAt(since: number): { angle: number; sink: number; alpha: number } {
  if (since <= 0) return { angle: 0, sink: 0, alpha: 1 };
  if (since < TOPPLE_FALL) {
    const u = since / TOPPLE_FALL;
    return { angle: FULL * u * u, sink: 0, alpha: 1 };
  }
  // a small bounce as it lands, then still
  const after = since - TOPPLE_FALL;
  const bounce = after < 0.12 ? Math.sin((after / 0.12) * Math.PI) * 0.08 : 0;
  const fadeFrom = 0.55;
  const k = Math.max(0, Math.min(1, (after - fadeFrom) / (TOPPLE_TIME - TOPPLE_FALL - fadeFrom)));
  return { angle: FULL - bounce, sink: 0.25 * k, alpha: 1 - k };
}

/** Hit sparks on a normal blow (3D): a pinch of white-gold, short and bright. */
const HIT_SPARKS = ['#ffffff', '#fff0c0', '#ffd070'];
const ANVIL_SPARKS = ['#fff0c0', '#ffd070', '#ff9a3a'];
const HIT_BURST = { n: 4, speed: 2.2, up: 1, life: 0.2, size: 0.035, grav: 3, glow: 1.3 };
/** Adventurers' gathering chips: at most this many bursts a second across the view. */
export const AGENT_CHIPS_PER_S = 6;

/** In 3D, how high projectiles fly (the 2D path is drawn this far up the screen), and a bolt's spark trail. */
const PROJ_LIFT = 0.45;
const PROJ_TRAIL = { n: 1, speed: 0.25, up: 0.2, life: 0.18, size: 0.05, grav: 0, glow: 1.6 };

/** Where a held item's grip sits: this far ahead of the body, this high (tiles), and in 3D this far in front. */
const HELD_X = 0.3;
const HELD_H = 0.3;
const HELD_DZ = 0.12;
/** Motion trails: strength in 3D (additive), opacity in 2D, segments of the 2D crescent. */
const TRAIL_3D = 1.15;
const TRAIL_2D = 0.9;
const TRAIL_2D_SEGS = 6;

/** What a point of a station's ground would pick (Renderer.aim). */
const STAND = newHoverHit();
/** Creatures whose picture never rests, standing or not. */
const RESTLESS = new Set(['wisp', 'serpent', 'horror', 'colossus']);
export const HIT_STOP = 0.07;
const RECOIL = 0.26;
/**
 * Knockback distance (tiles) `since` seconds after a blow of strength `k` (1 = crit): out fast, back with an ease; a crit
 * first holds still at full recoil for HIT_STOP. The second value says whether the monster is frozen.
 */
export function knockCurve(since: number, k: number): [number, boolean] {
  if (!(since >= 0) || !(k > 0)) return [0, false];
  const reach = 0.2 * k;
  const hold = k >= 1 ? HIT_STOP : 0;
  if (since < 0.04) return [reach * (since / 0.04), false];
  if (since < 0.04 + hold) return [reach, true];
  const u = (since - 0.04 - hold) / RECOIL;
  if (u >= 1) return [0, false];
  return [reach * (1 - u) * (1 - u), false];
}

/** 0 → 1 → 0 strike curve, `since` seconds after a blow landed (render/weapons.ts: its timing drives the trails). */
export { strike };
import { lampBurns } from './townmarks';
import { POSTS, extraSprite } from './trades';
import { Residents, residentSprite, scrollSprite, type Resident } from './townsfolk';
import { TownSpeech, plateRow, SPEECH_FADE, SPEECH_SHOWN, wrapSpeech } from './townspeech';
import { Waysiders, type Wayside } from './waysiders';
import { SACK } from '../data/firstlands';
import { WAYSIDERS, type WaysideId } from '../data/waysiders';
import { landNear } from '../game/firstlands';
import { sackAt, sackRun, type SackSwing } from '../game/firstlands/sack';
import { waysideBubble, type BubbleMemory } from '../game/townanswers/wayside';
import { TOWN_BODIES, tradeOf } from '../data/townsfolk';
import { BRAZIER_LIGHT_H, LAMP_LIGHT_H, bannerSprite, brazierSprite, lampSprite, menhirSprite, pillarSprite, ragSprite, signpostSprite } from './props';
import { ragNear } from '../game/rags';
import { signpostAt, signpostWays } from './signposts';
import { drawFarMarks, drawGoalPin, GOLD, INK, plate } from './realmmarks';
import { labelSpot } from './labelspot';
import { MeetingFires, Pastimes, bear, findSprite, handsFree, restFrame, seated, type Rest } from './pastimes';
import { GATHER, HURT, STRIKE } from './strides';
import { PERSON, aloft, blowShown, bodyPose, follow, footfall, idleFace, gladHop, grow, holdAt, mood, moveOf, newGait, newPose, sight, sinceBlow, squeeze, stepOf, stepTo, stung, falling, fallOf, type Down, type Fall, thrown, watch, type Gait, type Pose } from './bodylang';
import { farMarks, type FarMark } from '../game/farmarks';
import { BASE_TILE_COLORS, dangerOf, lookTileColor, type LookName, type RealmTiles, LOOK_NAMES } from './realmlooks';
import { REGIONAL_COLOR } from '../game/regionals';
import { drawPoolGround, poolRope } from './keepingpool';
import { nightInk } from './nightink';
import { sweepHung, thornNear } from './firstlands';
import { LOOKOUT_HALF, LOOKOUT_LIFT, denAsleep, hiddenSprite, liveOmen, lookoutBead, lookoutLamp, lookoutPart, omenGlow, placeBadge, placeHeight, placeSprite } from './places';
import { HIDDEN_DEF, PLACE, placeDef } from '../data/places';
import { beaconLit, hiddenBadge, hiddenName, hiddenShows, hiddenSites, lampHung, lampLit, lanternLit, placeOmen, placeSeen, placeSpent, thirdLight, usedToday } from '../game/places';
import { FIREBOWL_LIGHT_H, FIRE_LIGHT_H, firebowlSprite, lintelSprite, stakeSprite, watchfireSprite } from './outpost';
import { outpostSeen } from '../game/outpost';
import { OUTPOST_NAME, SCORCH_ID, SCORCH_NAME } from '../data/outpost';
import { STAKE_POST_L, STAKE_SIDE, STAKE_STONE } from '../game/world';

/** Thin props (posts, cloth): a slimmer voxel profile than the default pillow. */
const THIN: VoxelOpts = { maxHalf: 1 };
/** A war banner (Realm 2.0, land G): the soot of its device on the red, its size, where its bearer grips it (tiles ahead). */
const BANNER_SOOT = '#2a2024';
const BANNER_SCALE = 1.15;
const BANNER_GRIP = 0.27;
/** How far on its way to its spot a war banner is: held for the first half of the planting, then flung (1 it stands). */
const bannerFlight = (plant: number) => (plant < 0 ? 1 : Math.max(0, (plant - 0.5) * 2));
/** The lookout's posts and boards: a boxy frame rather than a pillow (classic 2D keeps the flat sprite). */
const LOOKOUT_VOX: VoxelOpts = { maxHalf: 3, flat: true };
/** The 3D lookout's parts: thin braced faces, a plank deck and a roof as deep as the tower (render/places.ts). */
const LOOKOUT_FACE: VoxelOpts = { maxHalf: 1, flat: true };
/** The third light's bead in 3D: brighter than the night on it, against the lamp's warm light. */
const BEAD_SHINE = new Color(1.7, 2.1, 2.6);
const LOOKOUT_SLAB: VoxelOpts = { maxHalf: 7, flat: true };
const LOOKOUT_ROOF_VOX: VoxelOpts = { maxHalf: 9, flat: true };
/** Deeper voxel models for the places that are more than a board: a boat's hull, a forge's hearth, a boulder. */
/** Quests Q4: the Sunk Chest is low and wide (a shallow block, not a billboard). */
const HIDDEN_VOX: VoxelOpts = { maxHalf: 4 };
/** Quests Q4: a hidden thing's slow glint, 0..1 (about six seconds a swell; `x` keeps two out of step). */
const hiddenPulse = (t: number, x: number) => 0.5 + 0.5 * Math.sin(t * 1.1 + x);
const PLACE_VOX: Record<string, VoxelOpts> = { skiff: { maxHalf: 5 }, forge: { maxHalf: 5 }, frozen: { maxHalf: 5 }, page: { maxHalf: 2 }, beacon: { maxHalf: 4 }, harp: { maxHalf: 2, flat: true }, lantern: { maxHalf: 2 }, hive: { maxHalf: 4 }, pool: { maxHalf: 2 }, sett: { maxHalf: 7 }, cairnrow: { maxHalf: 4 }, thorn: { maxHalf: 1 } };
/** What stands out of the thorn's boughs (thornNear). */
const THORN_NEAR_VOX: VoxelOpts = { maxHalf: 3 };
/** A hair larger than the tree it is laid over, so that no two of their faces share a plane (they would flicker). */
const THORN_NEAR = 1.006;
/** The size of a place's ground shadow. */
const PLACE_SHADOW: Record<string, number> = { den: 1.4, lookout: 1.3, shrine: 1.1, skiff: 1.4, forge: 1.3, frozen: 1.2, page: 0.6, beacon: 1.0, harp: 1.3, lantern: 0.9, hive: 1.2, pool: 1.0, sett: 2.2, cairnrow: 1.6, hut: 2.4, thorn: 1.7 };
/** A landmark's omen motes (3D): per second while its threat is abroad (before the quality scale), and their colours. */
const OMEN_MOTES = 3;
const OMEN_MOTE_COLORS = { rift: [new Color('#c878ff'), new Color('#f0d0ff'), new Color('#9a5aff')], boss: [new Color('#ff7846'), new Color('#ffc070'), new Color('#ff4a2a')] };
/** The stockade's trunks: round-ish logs, a quarter tile thick. */
const STAKE_VOX: VoxelOpts = { maxHalf: 2 };
import { FACADE_PAD_BOTTOM, FACADE_PAD_TOP, FACADE_PAD_X, groundUnder, houseSmokes, markAnchor, houseStyle, houseWindows, serviceLabel, stationLabelAnchor, stationLabelPx, wallTop } from './three/buildings3d';
import { delveAllies, type DelveAlly } from '../game/delveallies';
import { avoidRects, covered, edgePoint, markerQuiet, pageGoals, throughGate, type GoalTarget, type Rect } from '../game/goalmarker';
import { markerTarget, shownMarker } from '../game/goaltarget';
import { shownTitle } from '../game/quests';
import { ROLE_INFO } from '../game/parties';
import { campDrawables } from './camps';
import { croftDrawables, drawCroftGround, type CroftHost } from './homestead';
import { roadCampMarks, roadCampDrawables } from './roadcamps';
import { drawSeasonWork } from './seasonlooks';
import { drawRaising, hidesHands } from './raisinglooks';
import { campPose, campSleepers, roadCampDoing, roadCamps, type CampPose, type RoadCamp } from '../game/roadcamps';
import { talePin } from '../game/camptales';
import { TALE_COLOR, TALE_PIN_PREFIX } from '../data/camptales';
import { CROFT_NAME } from '../data/homestead';
import { travelPurpose } from '../game/travel';
import { activeCaravan, caravanLabel, caravanTelegraph, type Caravan } from '../game/caravans';
import { AMBUSH_COLOR, CARAVAN_COLOR, CARAVAN_NAME, DROVERS } from '../data/caravans';
import { caravanSprite, drawCaravanGround } from './caravan';

/** '#rrggbb' + alpha -> rgba() string. */
function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const TS = 16; // native tile size in pixels
/** The caravan's wagon is drawn a little larger than a 1:1 sprite (an ox and a wagon dwarf a walker). */
const CARAVAN_SCALE = 1.3;
const FLASH = new Color(2.4, 2.4, 2.4);
/** Hidden ambushers in 3D: darkened into the ground. */
const LURK = new Color(0.45, 0.45, 0.5);
/** Behaviour effects in 3D: a mender's green motes, a howl's amber sparks, an arrow's thin shaft (held-item voxels). */
const MEND_MOTES = [new Color('#5dff7a'), new Color('#b8ffc8'), new Color('#2fd25a')];
const HOWL_SPARKS = [new Color('#ffcc66'), new Color('#ffe08a'), new Color('#ff9a3a')];
/** Motes a standing stone gives off per second at night (before the quality scale). */
const STONE_MOTES = 0.5;
/** Adventurers within this many tiles of the player part the grass too (World3D has a few slots for feet). */
const PART_NEAR = 9;
/** Tiles around the cursor that pick a signpost (its board stands a little above its own tile). */
/** Side of the name-tag atlas canvas, in pixels. */
const ATLAS = 1024;
/**
 * A queued name label. `far`: how visible its distance from the player leaves it (seethrough labelFade); always 1 for
 * the player, their party, their target, hovered units, bosses, elites, camp leaders and whoever fights the player.
 */
interface Label {
  /** A level line placed after every name (flushLabels): did its name take a place, and at what opacity. */
  free?: boolean;
  shown?: number;
  sx: number;
  sy: number;
  text: string;
  color: string;
  sub?: string;
  key: string;
  prio: number;
  far: number;
  glyph?: { t: string; c: string };
  /** An ordinary adventurer's name (not party, hovered or pinned): it dims a little in a crowd (seethrough crowdDim). */
  crowd: boolean;
  /** Tiles from the player. */
  d: number;
  /** One of the player's company: refused its place, the name goes up instead of out. */
  pal: boolean;
}
/** The name colour of adventurers outside the player's party. */
const ADV_NAME = '#9fd8ff';
/** What stands under a resident's name, by body. */
const trades: Record<string, string> = Object.fromEntries(TOWN_BODIES.map(({ seat, body }) => [body.key, tradeOf(seat)]));
/** A waysider's hover line, as a resident's (render/hover.ts). */
const waysideLabels = Object.fromEntries(Object.values(WAYSIDERS).map((w) => [w.id, `${w.name}, ${w.trade} · "${w.question}"`])) as Record<WaysideId, string>;
/** A place's plate moves this many of its lines at most, to lie on nobody. */
const PLATE_MOST = 8;
/** What is open over the world: no waysider speaks up behind it. */
const WAYSIDE_COVERED = '#wayside.open, #resident.open, #bigmap.open, #realmmap.open, .modal-back';
/** The player's own name colour; it is also drawn bold, so it stands out in a crowd. */
const PLAYER_NAME = '#ffd75a';

/** A pre-drawn text on the label atlas: its rectangle there and its baseline's offset from the top. */
interface AtlasText {
  x: number;
  y: number;
  w: number;
  h: number;
  base: number;
  /** The measured width of its text (of the name, for a tag) and of a tag's second line: the label layout reuses them. */
  tw: number;
  sw: number;
}
/** A drawn town's service name (or its fingerpost's) laid out for this frame, and its size and lines at a zoom. */
interface TownSign {
  sx: number;
  sy: number;
  edge: number;
  half: number;
  wide: number;
  badge: HTMLCanvasElement | null;
  text: SignText;
}
interface SignText {
  zoom: number;
  px: number;
  font: string;
  lines: string[];
}
const isHouse = (st: Station) => wallTop(st) !== null;
/** The top of a drawn town's fingerpost (tiles up: three/kit/props/square.ts). */
const POST_TOP = 1.96;
/** The map under `k` in `m`, made on first use (keys of the atlas caches, one level per argument). */
function level<V>(m: Map<string, Map<string, V>>, k: string): Map<string, V> {
  let n = m.get(k);
  if (!n) m.set(k, (n = new Map()));
  return n;
}
const SIGN_PICK: readonly (readonly [number, number])[] = [[0, 0], [0, 1]];
const STONE_MOTE_COLORS = [new Color('#8ff0d8'), new Color('#b8fff0'), new Color('#7ad0ff')];
const MEND_GREEN = '#5dff7a';
/** The white soft disc: tinted per pool, it is any colour's `tintDisc` (light pools on the ground in 3D). */
const WHITE = '#ffffff';
/** The outline of name tags and texts copied from the label atlas. */
const STROKE = 'rgba(0,0,0,0.75)';
/** A mender's motes: the column's and the thread's rates (per second, at full quality), a thread mote's flight. */
const MEND_COLUMN = 26;
const MEND_THREAD = 18;
const MEND_FLIGHT = 0.55;
const MEND_GRAV = 6;
const MEND_THREAD_2D = 6;
/** The sparks a guard's plates throw when a blow glances off them. */
const GUARD_SPARKS = { n: 9, speed: 2.4, up: 1.4, life: 0.3, size: 0.045, grav: 4, glow: 1.6 };
const GUARD_SPARK_COLS = ['#ffffff', '#d4ebff', '#9cc4f0'];
/** Monsters 5.0: sparks (or bubbles) rising off burning embers per second each (3D, before the quality scale). */
const EMBER_MOTES = 2.5;
/** A leaper's landing: dust and chips flung out of the ground (3D). */
const SLAM_DUST = { n: 18, speed: 2.4, up: 2.6, life: 0.7, size: 0.085 };
/** A hurler's boulder breaking up (3D): chunks of it, and a little dust off the ground. */
const CRUMBLE_CHUNKS = { n: 14, speed: 2.2, up: 2.8, life: 0.8, size: 0.11 };
const CRUMBLE_DUST = { n: 8, speed: 1.4, up: 1.2, life: 0.55, size: 0.07 };
/** Monsters 7 (3D): silt motes swirling in a siltcoil's whirl, and puffs rising off a bank of smoke, per second. */
const WHIRL_MOTES = 16;
const SMOKE_MOTES = 7;
/** A hoarwisp splitting (3D): splinters of rime flung out; a sootshell's belch: a burst of soot. */
const SHATTER_SHARDS = { n: 16, speed: 2.6, up: 2.4, life: 0.7, size: 0.07, glow: 1.3 };
/** The works stand a little larger than the props around them: public stonework. */
const WORK_SCALE = 1.2;
/** A work's fine wire in 3D: one of its own small pixels thick, hung at its height above the ground. */
const WIRE_VOX: VoxelOpts = { maxHalf: 1, flat: true, air: true, ao: false, crease: false };
const STONE_DUST = { n: 10, speed: 1.1, up: 1.3, life: 0.7, size: 0.08, grav: -0.3 };
const STONE_DUST_BIG = { n: 22, speed: 1.6, up: 1.8, life: 0.95, size: 0.1, grav: -0.3 };
const PUFF_SOOT = { n: 14, speed: 1.6, up: 1.1, life: 0.9, size: 0.12, grav: -0.6 };
const ARROW_VOX: VoxelOpts = { maxHalf: 1, ao: false };
const CHUNK = 16; // tiles per chunk
/** A chunked realm's 2D terrain canvases kept (most recent, never fewer than the view holds and a margin). */
const CHUNK_CAP = 160;
/** Classic 2D: how far off the view (tiles) a planned town's pictures start to be drawn up, and milliseconds a frame for it. */
const TOWN_AHEAD = 70;
const TOWN_RAISE = 3;
/** A chunked realm: milliseconds of 2D terrain canvases built a frame (at least one); the rest stand in meanwhile. */
const BUILD_BUDGET = 4;
/** A chunked realm's minimap window, in tiles. */
const MINI_WIN = 192;

const TILE_COLORS: Record<number, string> = {
  ...BASE_TILE_COLORS,
  ...DELVE_TILE_COLORS,
};

const TREE_LOOK: Record<string, [string, string, string]> = {
  tree_pine: ['pine', '#285a3c', '#5a3a22'],
  tree_oak: ['mast', '#4f862c', '#6b4423'],
  tree_ash: ['ash', '#c9c3a4', '#4f463e'],
  tree_iron: ['iron', '#3e4a52', '#2a2a30'],
};
/** Stonewright crags: stone, and the moss at its foot. */
const CRAG_LOOK: Record<string, [string, string]> = {
  crag_field: ['#a8a090', '#6f8a4a'],
  crag_slate: ['#5e6a6c', '#4f6a48'],
};
const ROCK_LOOK: Record<string, [string, string]> = {
  rock_copper: ['#7a6a5c', '#d88a4a'],
  rock_iron: ['#6a6a70', '#c8c8d0'],
  rock_cobalt: ['#4f5560', '#4d82ec'],
  rock_star: ['#3a3a50', '#efe8ff'],
};
const HERB_LOOK: Record<string, [string, string, string]> = {
  herb_dawnpetal: ['bloom', '#5f9a3a', '#f2d36b'],
  herb_mirewort: ['spike', '#4f7a3a', '#9ad07a'],
  herb_emberthistle: ['spike', '#5a5a3a', '#ff6a3a'],
  herb_rimebell: ['bell', '#6a8aa0', '#d8e8ff'],
};

/** The colour a node is mostly of: its leaf or its stone. */
const nodeColor = (id: string) => TREE_LOOK[id]?.[1] ?? ROCK_LOOK[id]?.[0] ?? CRAG_LOOK[id]?.[0] ?? HERB_LOOK[id]?.[1] ?? '#808080';

/** Building colours by station id (2D art and 3D houses). */
const BUILDING_LOOKS: Record<string, { roof: string; wall: string; trim: string }> = {
  market: { roof: '#9b2d2d', wall: '#c9b48a', trim: '#e8d8a8' },
  forge: { roof: '#3a3634', wall: '#6a625a', trim: '#ff8a3d' },
  hearth: { roof: '#7a4a2a', wall: '#b89a72', trim: '#ffc070' },
  workbench: { roof: '#5a6b3a', wall: '#a88a5a', trim: '#e0c890' },
  vendor: { roof: '#2d6b4a', wall: '#c4b08a', trim: '#e8d8a8' },
  vault: { roof: '#3a4a6b', wall: '#8a8a94', trim: '#d8c070' },
  board: { roof: '#5a3a22', wall: '#8a6a40', trim: '#e8d8a8' },
  contracts: { roof: '#3a2a1a', wall: '#6a4a2a', trim: '#d8b060' },
  alembic: { roof: '#3a5a4a', wall: '#b8a88a', trim: '#8ae0b0' },
  lodge: { roof: '#4a3a2c', wall: '#8a6844', trim: '#e8dcc0' },
  tannery: { roof: '#5a4630', wall: '#9c7c56', trim: '#e0c898' },
  // the Mason's Yard (Stonewright): dressed-stone walls under a slate roof
  yard: { roof: '#4e5560', wall: '#a49c8c', trim: '#e8e0cc' },
  guildhall: { roof: '#4a3a66', wall: '#9a9080', trim: '#e8c860' },
  // the stockade out in the fen (outpost.ts): log walls under reed thatch
  outpost_market: { roof: '#8c7c46', wall: '#7e6446', trim: '#d8c890' },
  outpost_vendor: { roof: '#6e7a40', wall: '#866c4a', trim: '#e0d0a0' },
  outpost_hearth: { roof: '#7c6a3a', wall: '#7a5e40', trim: '#ffc070' },
  // Scorchwell Redoubt out in the ash (Outpost 2): ash-grey stone under dark slate, ember trim
  scorchwell_scorch_factor: { roof: '#4a3c36', wall: '#8a827a', trim: '#ff9a4a' },
  scorchwell_scorch_qm: { roof: '#5a3a2e', wall: '#7e766c', trim: '#e8c890' },
  scorchwell_scorch_board: { roof: '#3a2a20', wall: '#5e4632', trim: '#ff9a4a' },
  scorchwell_scorch_well: { roof: '#4a4440', wall: '#8a847c', trim: '#bfe8f0' },
};

/**
 * Scorchwell's Steaming Well (Outpost 2), flat-on as classic 2D sees it: a ring of ash-grey stone round a hot spring,
 * a timber frame with a windlass and a bucket over it, a wisp of steam.
 */
function drawSteamingWell(ctx: CanvasRenderingContext2D, ox: number, oy: number, W: number, H: number, L: { roof: string; wall: string; trim: string }) {
  // the frame's two posts and its beam (behind the ring)
  ctx.fillStyle = '#3a2a1e';
  ctx.fillRect(ox + 3, oy + 2, 3, H - 12);
  ctx.fillRect(ox + W - 6, oy + 2, 3, H - 12);
  ctx.fillStyle = L.roof;
  ctx.fillRect(ox + 1, oy + 1, W - 2, 3);
  // the rope and the bucket
  ctx.fillStyle = '#c8a870';
  ctx.fillRect(ox + W / 2, oy + 4, 1, 9);
  ctx.fillStyle = '#5a4030';
  ctx.fillRect(ox + W / 2 - 2, oy + 13, 5, 4);
  // the stone ring and the hot water in it
  ctx.fillStyle = shade(L.wall, -0.3);
  ctx.fillRect(ox + 1, oy + H - 14, W - 2, 13);
  ctx.fillStyle = L.wall;
  ctx.fillRect(ox + 2, oy + H - 13, W - 4, 11);
  ctx.fillStyle = shade(L.wall, -0.25);
  for (let x = 6; x < W - 2; x += 7) ctx.fillRect(ox + x, oy + H - 13, 1, 11);
  ctx.fillRect(ox + 2, oy + H - 8, W - 4, 1);
  ctx.fillStyle = '#3a7a8a';
  ctx.fillRect(ox + 5, oy + H - 12, W - 10, 3);
  ctx.fillStyle = L.trim;
  ctx.fillRect(ox + 8, oy + H - 12, 4, 1);
  ctx.fillRect(ox + W - 13, oy + H - 11, 3, 1);
  // a wisp of steam
  ctx.fillStyle = 'rgba(235,240,240,0.55)';
  ctx.fillRect(ox + 9, oy + 6, 3, 3);
  ctx.fillRect(ox + 11, oy + 3, 3, 3);
  ctx.fillRect(ox + W - 12, oy + 8, 3, 3);
}

/** The townsfolk's houses in the realm's hubs: plaster and timber under thatch, tile or slate. */
const HOUSE_LOOKS = [
  { roof: '#8a4a34', wall: '#c8b48e', trim: '#e8d8b0' },
  { roof: '#5c6672', wall: '#b4a68c', trim: '#dcd0b4' },
  { roof: '#94793e', wall: '#bfa87e', trim: '#e6d6a4' },
  { roof: '#56683f', wall: '#b89c72', trim: '#e0c890' },
  { roof: '#6e4a3a', wall: '#cdbfa2', trim: '#c0a070' },
];

/** A station's colours: an outpost's buildings have their own (keyed site_id). */
const lookOf = (st: Station) => (st.id === 'house' ? HOUSE_LOOKS[houseStyle(st) % HOUSE_LOOKS.length] : undefined) || (st.site && BUILDING_LOOKS[st.site + '_' + st.id]) || BUILDING_LOOKS[st.id] || BUILDING_LOOKS.market;

/**
 * The Trophy Lodge's own touches (Talismanry): a curing-smoke chimney and a stag's antlers on the roof, an antler
 * trophy over the door, a string of carved charms beside it, and a hide stretched on a frame where the second window
 * would be. The wall band (everything below the eaves) is also the 3D house's front.
 */
function drawLodgeDetails(ctx: CanvasRenderingContext2D, ox: number, oy: number, W: number, roofH: number, bone: string) {
  const cx = ox + W / 2;
  const antlers = (y: number) => {
    ctx.fillStyle = bone;
    ctx.fillRect(cx - 2, y + 3, 4, 3);
    ctx.fillRect(cx - 1, y + 6, 2, 1);
    for (const [dx, dy] of [[-3, 2], [-4, 1], [-5, 0], [-6, -1], [-4, 0], [-4, -1]]) {
      ctx.fillRect(cx + dx, y + dy, 1, 1);
      ctx.fillRect(cx - 1 - dx, y + dy, 1, 1);
    }
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(cx - 2, y + 4, 1, 1);
    ctx.fillRect(cx + 1, y + 4, 1, 1);
  };
  // roof: chimney (smoke rises from it in 3D) and the stag on the ridge
  ctx.fillStyle = '#4a3a2a';
  ctx.fillRect(ox + W - 14, oy - 6, 6, 10);
  ctx.fillStyle = '#2e241a';
  ctx.fillRect(ox + W - 15, oy - 7, 8, 2);
  antlers(oy - 6);
  // wall: the trophy over the door
  antlers(oy + roofH + 2);
  // a string of carved charms by the door
  ctx.fillStyle = '#5a4030';
  ctx.fillRect(cx - 9, oy + roofH + 1, 1, 9);
  ctx.fillStyle = bone;
  for (const y of [3, 5, 7]) ctx.fillRect(cx - 10, oy + roofH + y, 3, 1);
  ctx.fillStyle = '#b48cff';
  ctx.fillRect(cx - 9, oy + roofH + 10, 1, 2);
  // a hide stretched on a frame of poles
  const fx = ox + W - 15;
  const fy = oy + roofH + 1;
  ctx.fillStyle = '#4a3020';
  ctx.fillRect(fx, fy, 11, 1);
  ctx.fillRect(fx, fy + 11, 11, 1);
  ctx.fillRect(fx, fy, 1, 12);
  ctx.fillRect(fx + 10, fy, 1, 12);
  ctx.fillStyle = '#a87a4e';
  ctx.fillRect(fx + 2, fy + 2, 7, 8);
  ctx.fillRect(fx + 1, fy + 4, 9, 4);
  ctx.fillStyle = '#c89a68';
  ctx.fillRect(fx + 4, fy + 4, 3, 4);
  ctx.fillStyle = '#d8c8a8';
  for (const [lx, ly] of [[2, 1], [8, 1], [1, 3], [9, 3], [1, 8], [9, 8], [2, 10], [8, 10]]) ctx.fillRect(fx + lx, fy + ly, 1, 1);
}

/** Something that grows wild: its picture, foot, scale and model, and how wide a shadow it has under it (0: none, and no tall crown). */
interface Grown { spr: HTMLCanvasElement; cx: number; by: number; size: number; vox?: VoxelOpts; shadow: number }
/** A thing of the land in its chunk's list; `item`: how it goes in the frame's list of what stands (made once, by `decorItem`). */
interface DecorThing { x: number; y: number; draw: () => void; kind: string; v?: number; item?: { y: number; f: () => void } }
/** How many beasts and things on the ground a frame keeps clear of tree crowns, at most. */
const SHY_MAX = 24;
/** Tiles from the player within which a plain monster wears its name tag (any distance once zoomed in past 2.8). */
export const TAG_NEAR = 7;
/** Whether a plain (not boss, elite or leader) monster shows its name tag. */
export function plainTagged(m: { x: number; y: number; hp: number; maxHp: number; target?: unknown }, px: number, py: number, zoom: number): boolean {
  if (zoom > 2.8 || m.target === 'player' || m.hp < m.maxHp) return true;
  return (m.x - px) ** 2 + (m.y - py) ** 2 <= TAG_NEAR * TAG_NEAR;
}

/** A herd of the season's restless kind says its name once: the nearest of them, held until another is this much nearer. */
const RESTLESS_HOLD = 0.8;
export class NearestTag<M extends { x: number; y: number }> {
  one: M | null = null;
  private next: M | null = null;
  private d = 0;
  begin() {
    this.next = null;
    this.d = TAG_NEAR;
  }
  see(m: M, px: number, py: number) {
    const d = Math.hypot(m.x - px, m.y - py) - (m === this.one ? RESTLESS_HOLD : 0);
    if (d < this.d) (this.next = m), (this.d = d);
  }
  end() {
    this.one = this.next;
  }
}

/**
 * The Tannery's own touches (Leatherwork): a louvred vent along the ridge (the drying loft breathes) and a stack for
 * the bark boil on the roof; on the wall, hides of the four tannages drying on a pole under the eaves where the second
 * window would be, and a vat of bark liquor with a bundle of bark strips by the door. The wall band (everything below
 * the eaves) is also the 3D house's front.
 */
/** The solo kiln's foot, in facade pixels from the yard's left side. */
const YARD_KILN_X = 1;
/** The Kiln's hearth, in mouths of the yard's kiln. */
const HEARTH_WIDE = 2.5;
/** The Mason's Yard's facade: coursed stone lines on the wall, a stack of dressed blocks and a mallet by the door. */
function drawYardDetails(ctx: CanvasRenderingContext2D, ox: number, oy: number, W: number, H: number, kiln: boolean) {
  // Kilncraft, solo: the yard holds the kiln too, at the facade's left (the blocks shift right and make one fewer)
  if (kiln) drawYardKiln(ctx, ox + YARD_KILN_X, oy + H);
  // the stack: two courses of blocks, light faces and dark joints
  const sx = ox + (kiln ? 13 : 3);
  const sy = oy + H - 9;
  for (let r = 0; r < 2; r++)
    for (let k = 0; k < (kiln ? 2 : 3) - r; k++) {
      const bx = sx + k * 6 + r * 3;
      const by = sy - r * 4;
      ctx.fillStyle = '#6e685c';
      ctx.fillRect(bx, by, 6, 4);
      ctx.fillStyle = '#c8c0ae';
      ctx.fillRect(bx, by, 5, 3);
    }
  // the mallet leaning on the wall, right of the door
  ctx.fillStyle = '#6a4a2a';
  ctx.fillRect(ox + W - 9, oy + H - 11, 1, 10);
  ctx.fillStyle = '#8a8478';
  ctx.fillRect(ox + W - 11, oy + H - 13, 5, 3);
}

function drawTanneryDetails(ctx: CanvasRenderingContext2D, ox: number, oy: number, W: number, H: number, roofH: number) {
  // roof: the vent and the stack (smoke rises from it in 3D)
  ctx.fillStyle = '#3e3020';
  ctx.fillRect(ox + 12, oy - 3, 22, 4);
  ctx.fillStyle = '#7a6040';
  for (let x = 0; x < 20; x += 4) ctx.fillRect(ox + 13 + x, oy - 2, 2, 2);
  ctx.fillStyle = '#4a3a2a';
  ctx.fillRect(ox + W - 14, oy - 6, 6, 10);
  ctx.fillStyle = '#2e241a';
  ctx.fillRect(ox + W - 15, oy - 7, 8, 2);
  // wall: a pole under the eaves, hides drying on it (barktan, miretan, smokecured, rimecured)
  const py = oy + roofH + 1;
  const px = ox + W / 2 + 7;
  ctx.fillStyle = '#4a3020';
  ctx.fillRect(px - 1, py, W / 2 - 8, 1);
  const hides: [string, string][] = [['#a8784a', '#c89a68'], ['#6e7a4a', '#8a9460'], ['#8a4a32', '#a8664a'], ['#b8d0dc', '#dceaf0']];
  hides.forEach(([c, hi], k) => {
    const hx = px + k * 6;
    ctx.fillStyle = c;
    ctx.fillRect(hx, py + 1, 5, 8 + (k % 2) * 2);
    ctx.fillRect(hx + 1, py + 9 + (k % 2) * 2, 3, 2);
    ctx.fillStyle = hi;
    ctx.fillRect(hx + 1, py + 3, 2, 4);
  });
  // the vat of bark liquor by the door, hooped, and a bundle of bark strips leaning on it
  const vx = ox + W / 2 - 17;
  const vy = oy + H - 10;
  ctx.fillStyle = '#5a3e22';
  ctx.fillRect(vx, vy, 10, 10);
  ctx.fillStyle = '#34240f';
  ctx.fillRect(vx, vy + 3, 10, 1);
  ctx.fillRect(vx, vy + 7, 10, 1);
  ctx.fillStyle = '#7a3e1a';
  ctx.fillRect(vx + 1, vy, 8, 2);
  ctx.fillStyle = '#b07a48';
  ctx.fillRect(vx - 4, vy + 2, 2, 8);
  ctx.fillRect(vx - 2, vy + 3, 1, 7);
  ctx.fillStyle = '#8a5a30';
  ctx.fillRect(vx - 3, vy + 1, 1, 9);
}

/**
 * Realm 2.0 R1.7: the threshold haze over a land not yet woven in, painted on its ground (2D and the 3D ground): a pale
 * veil with slow drifts of thicker mist (pure per tile, so chunk edges meet). TODO(R1.7+): a moving haze in 3D.
 * `on`: the blocks of the tile that lie under it, all of them if left out. `whole`: the veil covers the tile all the same,
 * and only the grain keeps to those blocks.
 */
function hazeTile(ctx: CanvasRenderingContext2D, x: number, y: number, ox: number, oy: number, on?: (px: number, py: number) => boolean, whole = !on) {
  ctx.fillStyle = 'rgba(218,224,234,0.42)';
  if (whole) ctx.fillRect(ox, oy, TS, TS);
  else for (let py = 0; py < TS; py += 2) for (let px = 0; px < TS; px += 2) if (on!(px, py)) ctx.fillRect(ox + px, oy + py, 2, 2);
  // a grain of brighter mist, thicker where a slow noise gathers it (pure per tile, so chunk edges meet)
  const thick = 0.62 - 0.3 * valueNoise(x / 7, y / 7, 31);
  ctx.fillStyle = 'rgba(244,247,252,0.4)';
  for (let py = 0; py < TS; py += 2) for (let px = 0; px < TS; px += 2) if ((!on || on(px, py)) && hash2(x * 8 + (px >> 1), y * 8 + (py >> 1), 29) > thick) ctx.fillRect(ox + px, oy + py, 2, 2);
}

/** A pattern tile of diagonal lines `n` pixels apart (the minimap's danger hatching), made once per kind. */
const hatches = new Map<string, HTMLCanvasElement>();
function hatch(n: number, color: string): HTMLCanvasElement {
  const key = n + color;
  let c = hatches.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) ctx.fillRect(i, n - 1 - i, 1, 1);
  hatches.set(key, c);
  return c;
}

/** Seconds a minimap ping lasts. */
export const PING_SECS = 4;

/** A picture of the classic view's town on a canvas of its own. */
function pictureCanvas(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(w, h);
  img.data.set(rgba);
  ctx.putImageData(img, 0, 0);
  return c;
}

export class Renderer implements Host3D {
  ctx: CanvasRenderingContext2D;
  zoom = 2.5;
  camX = TOWN_X;
  camY = TOWN_Y;
  private chunks = new Map<number, HTMLCanvasElement>();
  private decorBins = new Map<number, DecorThing[]>();
  /** The furniture revision the decor was binned for (a chunked realm's changes as its awake ring moves). */
  private decorRev = 0;
  /** A chunked realm's minimap: a window of the awake ground round the player, and its origin in tiles. */
  private miniWin: { c: HTMLCanvasElement; x0: number; y0: number; rev: string } | null = null;
  /** A chunked realm (R1.6): its colour tiles and chunk stream (realmstream.ts), set by main.ts. */
  realmTiles: RealmTiles | null = null;
  /** The view and the minimap's window (tiles: x0, y0, x1, y1) handed to the stream each frame (no garbage). */
  private viewRect: [number, number, number, number] = [0, 0, 0, 0];
  private miniRect: [number, number, number, number] = [0, 0, 0, 0];
  /** A chunked realm's 3D stand-in canvas (colour tiles round the camera) and its key. */
  private standInWin: { c: HTMLCanvasElement; key: string; rev: number; t: number } | null = null;
  private t = 0;
  /** A spot pinged on the minimap (a place named in chat): world tile coords and the renderer time it started. */
  private mapPing: { x: number; y: number; t: number } | null = null;
  /** Ping a spot on the minimap for PING_SECS. */
  pingMap(x: number, y: number) {
    this.mapPing = { x, y, t: this.t };
  }
  get pinging(): boolean {
    return !!this.mapPing;
  }
  private eliteTint = new WeakMap<HTMLCanvasElement, { key: string; c: HTMLCanvasElement }>();
  hover: { wx: number; wy: number; named?: GroundLoot | null } | null = null;
  /** What can be read beside the player (ui/towncard.ts): said on the hover's plate while the mouse is on nothing. */
  word: { text: string; x: number; y: number } | null = null;
  /** The place whose card is open (ui/waysidecard.ts), which says its name and its line: no plate over it meanwhile. */
  placeRead = '';
  /** This frame's queued name labels (objects reused from `labelPool`: no allocation per label per frame). */
  private labels: Label[] = [];
  private labelPool: Label[] = [];
  /**
   * Label work in the last frame (Scale 4 crowd LOD, read by tools and `npm run prof`): labels queued, overlap tests
   * run, labels drawn, adventurers drawn plainer.
   */
  labelStats = { queued: 0, tests: 0, drawn: 0, plain: 0 };
  /** Screen boxes (x0, y0, x1, y1) of badges drawn this frame before the names: names keep clear of them. */
  private badgeRoom: number[] = [];
  /** The drops on screen this frame and the names laid over them (lootnames.ts); `namedUnder`: whose name the last point asked for was on. */
  private dropSpots: DropSpot[] = [];
  private dropLoot: GroundLoot[] = [];
  private dropN = 0;
  private dropsNamed = 0;
  private nameRows: NameRow[] = [];
  private nameN = 0;
  namedUnder: GroundLoot | null = null;
  private nameWide = new Map<string, number>();
  private namePx = 0;
  private nameFont = '';
  /** Scratch for flushLabels: the boxes placed so far, and the keys seen this frame. */
  private placed = new LabelSpace();
  private seenKeys = new Set<string>();
  private labelAlpha = new Map<string, number>();
  /** The player stands in a drawn town: its rules for names hold this frame (docs/design/town/ui.md §3). */
  private inTown = false;
  /** They stand in a town, drawn or not: a crowd's names thin out as they do there. */
  private nameTown = false;
  /** Adventurers' level lines waiting until every name has its place (flushLabels), and their eased opacity. */
  private lines: Label[] = [];
  private lineAlpha = new Map<string, number>();
  private lineUntil = new Map<string, number>();
  /** This frame's service names of drawn towns (the first `signN`; reused), and each one's lines, made on a zoom step. */
  private signs: TownSign[] = [];
  private signN = 0;
  private readonly held = { dx: 0, dy: 0, edge: 0 };
  private signText = new WeakMap<object, SignText>();
  /** Every station's name and plate on the screen this frame (the first `n`; reused), and those that are see-through now. */
  private signBoxes: Rect[] = [];
  private signBoxN = 0;
  /** Whose each of them is. */
  private signKeys: object[] = [];
  private signSee = new Map<object, number>();
  /** The boxes (x0, y0, x1, y1) of the player, their target and their company, name and all: no station's name covers them. */
  private standBoxes = [0, 0, 0, 0, 0, 0, 0, 0];
  private bodyN = 0;
  /** Who goes with the player (crowdlod.ts palsOf), and those drawn this frame (the first `palN`; reused): feet and name key. */
  private pals = new Set<string>();
  private palFeet: { x: number; y: number; key: string }[] = [];
  private palN = 0;
  /** Their names that went up over another (takeLifted): by name key, how many lines, and how far that is by now. */
  private lifts = new Map<string, { n: number; at: number }>();
  /** Names in a town (nameroom.ts): the ordinary adventurers in view, counted and eased, and until when each lost name rests. */
  private crowdN = 0;
  private crowdEased = 0;
  private nameUntil = new Map<string, number>();
  private sightAt = new Map<string, number>();
  /** This frame: how far those names reach, and half the view (tiles). */
  private reach = TAG_RADIUS;
  private viewHW = 0;
  private viewHH = 0;
  /** The house fronts in view this frame (the first `frontN`; reused). */
  private frontBoxes: Rect[] = [];
  private frontN = 0;
  /** How zoomed out the view is for the far-label fade (seethrough zoomOut), eased so a wheel step never pops a label. */
  private farZo = 0;
  /** Feet that trees and walls must not hide this frame (x, y of the soles): the player's, then their target's. */
  private feet = [0, 0, 0, 0];
  private feetN = 0;
  /** Beasts and things on the ground near the player, which no tree may hide (x, y pairs; the first `shyN`). */
  private shy = new Float64Array(SHY_MAX * 2);
  private shyN = 0;
  /** Classic 2D: the planned towns' pictures (kit2d.ts). */
  private flats = new FlatTowns(pictureCanvas);
  /** The residents of the planned town and its marks (townsfolk.ts): nothing of them shows while `residents.on` is false. */
  readonly residents = new Residents();
  private readonly speech = new TownSpeech();
  /** The three outside the walls (waysiders.ts): nobody where no town is. */
  private readonly waysiders = new Waysiders();
  /** Their one bubble (game/townanswers/wayside.ts): asked a few times a second, up as long as a resident's. */
  private readonly heard: BubbleMemory = { said: [] };
  private spoken: { who: WaysideId; lines: string[]; until: number } | null = null;
  private askAt = 0;
  /** The Swinging Sack's ring: the kites' own, so what `drawHazards` reads of a swooper over its mark. */
  private readonly sackMark = { swoopOff: 0, swoopX: 0, swoopY: 0, size: (SACK.ring - 0.7) / 0.25 } as Monster;
  private readonly sackMarks: readonly Monster[] = [this.sackMark];
  private readonly sackSw = {} as SackSwing;
  private readonly sackHost: GroundHost = {
    toScreen: (x, y) => this.worldToScreen(x, y),
    ry: (x, y, sy, r) => (this.decalMode ? this.groundRy(x, y, sy, r) : this.scale * r * 0.46),
    inView: () => true,
  };
  private readonly sackPaint = (ctx: CanvasRenderingContext2D, s: number) => drawHazards(this.g, ctx, s, this.t, this.sackMarks, this.sackHost);
  /** Trees and walls being seen through (by tile), with their eased opacity; absent: opaque. */
  private seeA = new Map<number, number>();
  private lowHp = 0;
  minimap: HTMLCanvasElement;
  private minimapBase: HTMLCanvasElement;
  private shake = 0;
  /** Knockback of monsters that were just hit: when, which way, how hard, and the flash last seen (a new hit resets it). */
  /** Adventurers' last tool-swing cycle (gathering chips) and the chips budget window. */
  private chipCycle = new WeakMap<AgentState, number>();
  private chipWindow = 0;
  private chipsThisWindow = 0;
  private kicks = new WeakMap<Monster, Kick>();
  /** When the player was last hurt, and the way they reel (away from the striker). */
  private hurtAt = -9;
  private hurtDx = 0;
  private hurtDy = 1;
  /** Monsters drawn last frame (their look, kept to topple them when they die) and the falling dead. */
  private drawnMons = new Map<Monster, Fallen>();
  private drawnAgents = new Map<string, Fallen>();
  /** Banner cloth phase: advances faster in the gusts. */
  private flap = 0;
  private corpses: Fallen[] = [];
  private frameNo = 0;
  private corpseDelve = false;
  private critAt = -1;
  private cacheWorld: object | null = null;
  /** The 3D view (null: classic 2D, by choice or when WebGL is missing). */
  three: World3D | null = null;
  /** Pin the day/night cycle to a phase in [0, 1) (testing, screenshots); null follows the clock. */
  dayOverride: number | null = null;
  /** Pin the wind's strength (windAt's 0.55 … 1: banners, trees, rain) for testing and screenshots; null follows the gusts. */
  windOverride: number | null = null;
  /** Classic 2D: the drizzle's strength (0..1, fading as the season turns; -1 at first) and its streaks' seeds. */
  private rain2dK = -1;
  private rainSeeds: Float32Array | null = null;
  private rainStyle = '';
  private rainStyleKey = -1;
  /** Classic 2D: the Stillwhite's snow (0..1, -1 at first), its flakes' seeds, its travel downwind (pixels, folded). */
  private snow2dK = -1;
  private snowSeeds: Float32Array | null = null;
  private snowOff = 0;
  private snowStyle = '';
  private snowStyleKey = -1;
  private night = 0;
  /** Highlight applied by drawSprite to the thing under the cursor (0 = none). */
  private hl = 0;
  private lanternTint = new Color();
  private glowDisc: HTMLCanvasElement | null = null;
  /** Effects already turned into 3D particles. */
  private fxSeen = new WeakSet<object>();
  /** Stonewright works (workstages.ts): sprites per work and stage, voxel looks, badges, courses last seen, last puff. */
  private workSpr = new Map<string, HTMLCanvasElement[]>();
  private workVox = new Map<string, VoxelOpts>();
  private workBadge = new Map<string, string[]>();
  private workSeen = new Map<string, number>();
  private workPuffAt = new Map<string, number>();
  /** The monster a behaviour effect belongs to (looked up once: a guard's plates follow their bearer). */
  private fxOwner = new WeakMap<object, Monster | null>();
  /** Howls whose echo ring has gone out (3D). */
  private fxEcho = new WeakSet<object>();
  private plateTint = new Color();
  /** The yoked pairs whose lane, then whose chain, is drawn this frame (by the lower id of the two), and where the link in hand lies. */
  private pairs = new Set<number>();
  private link = { x: 0, y: 0, h: 0, yaw: 0 };
  private linkTint = new Color();
  private crouchTint = new Color();
  /** A war banner's red holds after dark (it is what to go for). */
  private bannerTint = new Color();
  /** Monsters 7 (3D): silt and smoke mote colours. */
  private siltCols = [new Color(SILT), new Color(SILT_DARK), new Color(lerpHex(SILT, '#ffffff', 0.3))];
  private smokeCols = [new Color(SOOT), new Color(SMOKE_GREY), new Color(lerpHex(SMOKE_GREY, SOOT, 0.5))];
  private emberCols = new Map<string, Color[]>();
  private dustCols = new Map<string, Color>();
  /** This frame's dt (emitters in the drawables run at a steady rate). */
  private frameDt = 0;
  /** What a click would hit right now (filled in place by pickHover), for the hover highlight and the cursor. */
  private pick: HoverHit = newHoverHit();
  private hot: object | null = null;
  /** The name key of that person or monster ('' when it is neither). */
  private hotKey = '';
  private restless = new NearestTag<Monster>();
  /** The moon is full today (ruins.ts); the standing stones sing after dusk. */
  fullMoon = false;
  /** Pin the full moon on (true) or off (false) when testing; undefined follows the clock. */
  moonOverride?: boolean;
  /** The kind of the thing being highlighted while drawSprite runs (its tint). */
  private hlKind: HoverKind = 'foe';
  private hlCol = new Color();
  /** The light drawSprite gives what is found in the dark (1: none): a tint in 3D, the picture added to itself in 2D. */
  private lit = 1;
  private litCol = new Color();
  /** Classic 2D: each sprite's silhouette in a hover colour, built once. */
  private hlSil = new WeakMap<HTMLCanvasElement, Partial<Record<HoverKind, HTMLCanvasElement>>>();
  /** The CSS cursor last set on the canvas (changed only when it differs). */
  private cursor = '';
  private readonly glowSprites = new Map<string, HTMLCanvasElement>();
  /** Light glows, drawn after the world (and after the classic-2D night tint, so lamps shine through it). */
  private glows: { x: number; y: number; r: number; rgb: string; k: number; moth?: number; star?: number }[] = [];
  /** How every body in view moves (bodylang.ts), the pose of the one being drawn, and whether to keep them still. */
  private gaits = new WeakMap<object, Gait>();
  private pose = newPose();
  private calm = false;
  /** When something last came to the player's hand (a drop, a haul from a node). */
  private gladAt = -9;
  private readonly reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
  /** How the Hollow Stair's props draw (delve.ts): through drawSprite, the glow overlay and the 3D lamp lights. */
  private propHost!: PropHost;
  /** How Thistledown Croft's pieces draw (render/homestead.ts). */
  private croftHost!: CroftHost;
  private worldCaches = new WeakMap<object, { chunks: Map<number, HTMLCanvasElement>; decorBins: Map<number, DecorThing[]>; minimapBase: HTMLCanvasElement }>();

  constructor(
    public canvas: HTMLCanvasElement,
    public g: Game,
  ) {
    this.ctx = canvas.getContext('2d')!;
    drawnAside(this.pastimes.aside);
    this.minimap = document.createElement('canvas');
    this.minimapBase = this.buildMinimapBase();
    this.cacheWorld = g.world;
    // a chunked realm: start the camera on the player (a glide from the solo town's spot would make every chunk between)
    if (!soloMap(g.world)) ((this.camX = g.p.x), (this.camY = g.p.y));
    g.on('hurt', () => {
      this.shake = Math.max(this.shake, 0.15);
      // the player reels back from whoever struck (the nearest monster on them)
      let best = 9;
      this.hurtDx = 0;
      this.hurtDy = 1;
      for (const m of g.monsters) {
        if (m.dead || m.target !== 'player') continue;
        const d = Math.hypot(g.p.x - m.x, g.p.y - m.y);
        if (d < best && d > 1e-3) ((best = d), (this.hurtDx = (g.p.x - m.x) / d), (this.hurtDy = (g.p.y - m.y) / d));
      }
      this.hurtAt = this.t;
    });
    // a crit kicks the camera a hair and marks the blow for the knockback below
    g.on('sfx', (k: string) => {
      if (k === 'pickup' || k === 'loot' || k === 'gather') this.gladAt = this.t;
      if (k !== 'crit') return;
      this.critAt = this.t;
      this.shake = Math.max(this.shake, 0.05);
    });
    // a block laid on a work raises a puff of stone dust at its site (a bigger one when a course is finished)
    g.on('works', (id: string) => this.workPuff(id));
    if (!g.s.settings.classic2d && !/[?&]2d\b/.test(location.search)) this.three = World3D.create(this, canvas);
    World3D.ahead(false);
    this.propHost = {
      solid: !!this.three,
      sprite: (spr, x, y, vox, at) => {
        this.hl = at ? this.doorHl(at) : 0;
        this.drawSprite(spr, x, y, 1, 1, undefined, vox);
        this.hl = 0;
      },
      glow: (x, y, h, rgb, k, r) => {
        const [sx, sy] = this.worldToScreen(x, y, h);
        this.glows.push({ x: sx, y: sy, r: this.scale * r, rgb, k });
      },
      light: (x, y, h, rgb, k) => this.three?.lamp(x, y, h, `rgb(${rgb})`, k),
    };
    const r = this;
    this.croftHost = {
      three: !!this.three,
      get t() {
        return r.t;
      },
      get night() {
        return r.night;
      },
      draw: (spr, x, y, vox) => this.drawSprite(spr, x, y, 1, 1, undefined, vox),
      turned: (spr, x, y, vox) => this.three?.turned(spr, x, y, 0, Math.PI / 2, 1, 1, undefined, vox),
      shadow: (x, y, rr) => this.shadow(x, y, rr),
      light: (x, y, h, k, fire) => {
        if (this.three) this.three.lamp(x, y, h, fire ? '#ffa04a' : '#ffc27a', fire ? 1.1 * k : 0.7 * k, fire, !fire);
        const [sx, sy] = this.worldToScreen(x, y, h);
        this.glows.push({ x: sx, y: sy, r: this.scale * (fire ? 1.3 + 0.5 * this.night : 1.6), rgb: fire ? '255,170,80' : '255,200,120', k: fire ? 0.6 + 0.5 * this.night : 0.6 * k });
      },
      smoke: (x, y, h) => this.three?.chimney(x, y, h),
    };
  }

  // ------------------------------------------------------------- 3D host
  get world() {
    return this.g.world;
  }
  ground(cx: number, cy: number): HTMLCanvasElement {
    return this.buildChunk(cx, cy, true);
  }
  groundSteps(cx: number, cy: number) {
    return this.chunkSteps(cx, cy, true);
  }
  floor() {
    return this.g.delve?.floor ?? null;
  }
  overview(): HTMLCanvasElement | undefined {
    return soloMap(this.g.world) ? this.minimapBase : undefined;
  }
  /**
   * A chunked realm's 3D stand-ins (R1.7): the colour tiles round the terrain chunks still on their way, one pixel a
   * tile, on a window snapped to the generation chunks (at most 8 x 8 of them). Painted again when the window moves,
   * or at most four times a second as tiles come.
   */
  standInWindow(missing: readonly (readonly [number, number, number])[]) {
    const tiles = this.realmTiles;
    if (!tiles || soloMap(this.g.world)) return undefined;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [cx, cy] of missing) {
      x0 = Math.min(x0, cx * CHUNK);
      y0 = Math.min(y0, cy * CHUNK);
      x1 = Math.max(x1, (cx + 1) * CHUNK);
      y1 = Math.max(y1, (cy + 1) * CHUNK);
    }
    const gx0 = Math.floor(x0 / 64) * 64;
    const gy0 = Math.floor(y0 / 64) * 64;
    const w = Math.min(512, Math.ceil(x1 / 64) * 64 - gx0);
    const h = Math.min(512, Math.ceil(y1 / 64) * 64 - gy0);
    const at = `${gx0},${gy0},${w},${h}`;
    const sw = this.standInWin;
    if (sw && sw.key.startsWith(at + ':') && (sw.rev === tiles.rev || this.t - sw.t < 0.25)) return { c: sw.c, x0: gx0, y0: gy0, w, h, key: sw.key };
    const c = sw && sw.c.width === w && sw.c.height === h ? sw.c : document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#1a2a22';
    ctx.fillRect(0, 0, w, h);
    for (let gy = gy0; gy < gy0 + h; gy += 64)
      for (let gx = gx0; gx < gx0 + w; gx += 64) {
        const t = tiles.tile((gy >> 6) * 32 + (gx >> 6));
        if (t) ctx.drawImage(t, 0, 0, t.width, t.height, gx - gx0, gy - gy0, 64, 64);
      }
    this.standInWin = { c, key: `${at}:${tiles.rev}`, rev: tiles.rev, t: this.t };
    return { c, x0: gx0, y0: gy0, w, h, key: this.standInWin.key };
  }
  look(st: Station) {
    return lookOf(st);
  }
  facade(st: Station): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = st.w * TS + FACADE_PAD_X * 2;
    c.height = st.h * TS + FACADE_PAD_TOP + FACADE_PAD_BOTTOM;
    // (in main memory: the 3D view reads its pixels right back, which took 10 ms when a town came into view)
    this.drawBuilding(c.getContext('2d', { willReadFrequently: true })!, st, FACADE_PAD_X, FACADE_PAD_TOP);
    return c;
  }

  get scale() {
    return this.decalMode && this.three ? this.three.decalPpt : TS * this.zoom;
  }

  private decalMode = false;
  /** 3D: the ground marks of the frame, painted together by flushGround. */
  private marks: ((ctx: CanvasRenderingContext2D, s: number) => void)[] = [];
  /**
   * Draw ground marks: in 3D onto the ground layer (so feet and walls cover them), in 2D straight on screen. In 3D `f`
   * runs at the end of the frame, twice (once to measure it, three/groundlayer.ts): it only paints. One call per mark
   * (or per few marks close together) keeps the painted patches small.
   */
  private onGround(f: (ctx: CanvasRenderingContext2D, s: number) => void) {
    if (!this.three) return f(this.ctx, this.scale);
    this.marks.push(f);
  }
  /** How dark a ground mark made of earth, cloth or water paints itself (3D's ground layer is unlit; 2D tints the whole view). */
  private get markNight() {
    return this.three ? this.night : 0;
  }
  private flushGround() {
    this.three?.paintGround(this.marks, this.paintMark);
    this.marks.length = 0;
  }
  private paintMark = (f: (ctx: CanvasRenderingContext2D, s: number) => void, ctx: CanvasRenderingContext2D) => {
    const prev = this.ctx;
    this.ctx = ctx;
    this.decalMode = true;
    try {
      f(ctx, this.scale);
    } finally {
      this.ctx = prev;
      this.decalMode = false;
    }
  };

  private nameWidth(text: string): number {
    let w = this.nameWide.get(text);
    if (w === undefined) {
      if (this.nameWide.size > 300) this.nameWide.clear();
      this.ctx.font = this.nameFont;
      this.nameWide.set(text, (w = this.ctx.measureText(text).width));
    }
    return w;
  }
  private moreWidth = (k: number) => this.nameWidth(`+${k} more`);
  /** The drops' names find their room, and the names of the living step aside of them. */
  private layDropNames(cw: number, ch: number) {
    if (!this.dropsNamed) return;
    this.nameN = layoutNames(this.dropSpots, this.dropN, this.nameRows, this.moreWidth, this.scale * 1.5, cw, ch);
    for (let i = 0; i < this.nameN; i++) {
      const r = this.nameRows[i];
      this.badgeRoom.push(r.x, r.y, r.x + r.w, r.y + ROW_H);
    }
  }
  private paintDropNames() {
    if (!this.nameN) return;
    const ctx = this.ctx;
    ctx.font = this.nameFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < this.nameN; i++) {
      const r = this.nameRows[i], e = r.spot < 0 ? null : this.dropLoot[r.spot].entry;
      const color = e?.kind === 'item' ? itemColor(e.item) : '#c8c8c8';
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(r.x, r.y, r.w, ROW_H);
      if (r.spot >= 0 && this.dropSpots[r.spot].hovered) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, ROW_H - 1);
      }
      ctx.fillStyle = color;
      ctx.fillText(e?.kind === 'item' ? e.item.name : `+${r.more} more`, r.x + r.w / 2, r.y + BASELINE);
    }
  }

  /** The world point under a screen point; on a drop's name, that drop's (the click and the hover both come this way). */
  screenToWorld(sx: number, sy: number): [number, number] {
    const i = this.nameN ? nameAt(this.nameRows, this.nameN, sx, sy) : -1;
    const l = (this.namedUnder = i >= 0 ? this.dropLoot[i] : null);
    return l ? [l.x, l.y] : this.groundPoint(sx, sy);
  }
  private groundPoint(sx: number, sy: number): [number, number] {
    if (this.three) return this.three.unproject(sx, sy);
    const s = this.scale;
    return [(sx - this.canvas.width / 2) / s + this.camX, (sy - this.canvas.height / 2) / s + this.camY];
  }
  private aimed: HoverHit = newHoverHit();
  private treeSize = (id: string, x: number, y: number) => {
    const [kind, leaf, trunk] = TREE_LOOK[id] ?? TREE_LOOK.tree_pine;
    const spr = treeSprite(kind, leaf, trunk, variantAt(x, y)), k = treeScaleAt(x, y) / TS;
    return { w: spr.width * k, h: spr.height * k };
  };
  /**
   * The world point the pointer means: the ground under it, the boss whose drawn body it is on (bossaim.ts), or the tree
   * whose crown it is on. Whatever else a click would act on there (a monster, a person, a house) keeps it from the tree;
   * what stands or lies before a boss keeps it from the boss. A station's roof, sign and name are the station (roofaim.ts). A drop's painted name (`namedUnder`) lies over them all; where
   * the ground would mean a drop, a node or nothing, the drop whose picture is there is meant as if by its name (dropaim.ts).
   * For the click and the hover alike.
   */
  aim(sx: number, sy: number): [number, number] {
    const at = this.screenToWorld(sx, sy);
    if (this.namedUnder) return at;
    const g = this.g;
    if (this.waysiderAt(at[0], at[1])) return at;
    const hit = pickHover(g, at[0], at[1], this.aimed, !!this.three), onScreen = (x: number, y: number, h?: number) => this.worldToScreen(x, y, h);
    const on = bodyUnder(this.drawnMons, hit, sx, sy, onScreen, !!this.three);
    // (a tree standing before it hides it)
    const before = on && !g.delve ? treeOver(g.world, at[0], at[1], sx, sy, onScreen, this.treeSize) : null;
    if (on && !(before && before.y + 0.95 > on.y)) return middleOf(on);
    // (a house before a drop hides it, and so does a tree, unless the ground there is the drop's own)
    const pick = (!hit.kind && !hit.label) || hit.kind === 'loot' || hit.kind === 'gather' ? dropUnder(g.loot, at[0], at[1], sx, sy, onScreen, !!this.three) : null;
    const hides = pick && hit.kind !== 'loot' && !g.delve ? treeOver(g.world, at[0], at[1], sx, sy, onScreen, this.treeSize) : null;
    const drop = pick && !(hides && hides.y + 0.95 > pick.y + DROP_FORE) ? pick : null;
    const st = g.delve ? null : stationUnder(g.world, this.signAt(sx, sy), drop ? { kind: 'loot', obj: drop } : hit, at, sx, sy, onScreen, !!this.three, g.p);
    if (st && hit.obj !== st) {
      const tree = treeOver(g.world, at[0], at[1], sx, sy, onScreen, this.treeSize), on = tree && tree.y >= st.by + st.h ? null : pointOn(st, (x, y) => pickHover(g, x, y, STAND, !!this.three).obj === st);
      if (on) return on;
    }
    // (a house that is no station hides a drop behind it too: the click is on the house, which opens nothing)
    const lies = drop ?? (hit.kind === 'loot' ? (hit.obj as GroundLoot) : null);
    const home = lies && !g.delve ? homeOver(g.world.houses, lies.y, at, sx, sy, onScreen, !!this.three, g.p) : null;
    const wall = home && pointOn(home, (x, y) => !pickHover(g, x, y, STAND, !!this.three).kind);
    if (wall) return wall;
    if (drop) return (this.namedUnder = drop), [drop.x, drop.y];
    if (g.delve) return at;
    if (hit.kind && !(hit.kind === 'gather' && hit.obj === g.world.nodeOn(Math.floor(at[0]), Math.floor(at[1])))) return at;
    const n = treeOver(g.world, at[0], at[1], sx, sy, onScreen, this.treeSize);
    return n ? [n.x + 0.5, n.y + 0.5] : at;
  }
  /** `h`: height above the ground, in tiles as seen on screen (the 2D view just shifts it up). */
  worldToScreen(wx: number, wy: number, h = 0): [number, number] {
    if (this.three) return this.decalMode ? this.three.decalPoint(wx, wy - h) : this.three.project(wx, wy, h);
    const s = this.scale;
    return [(wx - this.camX) * s + this.canvas.width / 2, (wy - h - this.camY) * s + this.canvas.height / 2];
  }

  // ------------------------------------------------------------- static layers
  /** `look`: a chunked realm's base colour for the tile (its land's shade of the kind, realmlooks.ts). */
  private tileColor(t: number, x: number, y: number, px: number, py: number, over = 0): string {
    const base = floorPalette(this.g.world)?.[t] ?? TILE_COLORS[t] ?? '#ff00ff';
    const amt = over || this.tileAmt(t, x, y, px, py);
    return amt === 0 ? base : shade(base, amt);
  }

  /** The shade (sprites.ts `shade` amount) of a tile's 2-pixel block: its grain, cobbles, planks and courses. */
  private tileAmt(t: number, x: number, y: number, px: number, py: number): number {
    const n = hash2(x * 16 + px, y * 16 + py, 7);
    let amt = (n - 0.5) * 0.12;
    if (t === T.GRASS || t === T.DARKGRASS) {
      if (n > 0.93) amt = 0.18;
    } else if (t === T.FLOOR) {
      // cobblestones
      const bx = (px + (py >> 2) % 2 * 4) % 8;
      if (py % 4 === 0 || bx === 0) amt = -0.22;
    } else if (t === DT_FLOOR) {
      // worn flagstones
      const bx = (px + ((py >> 3) % 2) * 8) % 16;
      if (py % 8 === 0 || bx === 0) amt = -0.3;
    } else if (t === T.WALL || t === DT_WALL) {
      const bx = (px + ((py >> 2) % 2) * 4) % 8;
      if (py % 4 === 0 || bx === 0) amt = -0.35;
      else amt += 0.05;
    } else if (t === T.BRIDGE) {
      if (px % 4 === 0) amt = -0.3;
    } else if (t === T.ROAD) {
      if (n > 0.9) amt = -0.18;
    } else if (t === T.WATER || t === T.DEEP) {
      amt = (n - 0.5) * 0.05;
    } else if (t === T.LAVA) {
      amt = (n - 0.5) * 0.4;
    } else if (t === T.SWAMP) {
      // (peat, in patches of its own shape)
      if (n > 0.6 && valueNoise((x * 16 + px) / 23, (y * 16 + py) / 17, 3) > 0.6) amt = -0.25;
    } else if (t === T.SNOW) amt = snowAmt(x, y, px, py, n);
    else if (t === T.ICE) amt = iceAmt(x, y, px, py, n);
    return amt;
  }

  /**
   * A chunked realm's terrain art (R1.6, R1.7): what the solo painter draws, pixel for pixel the same rules, but each
   * land in its own shade of the ground (realmlooks.ts), the lands not yet woven in under their haze, and the tiles'
   * pixels written straight into an image (a few hundred microseconds instead of 16,000 rectangles a chunk).
   */
  private *paintChunked(ctx: CanvasRenderingContext2D, cx: number, cy: number, ground3d: boolean): Generator<void, GroundPaint> {
    const w = this.g.world;
    const W = CHUNK * TS;
    const img = ctx.createImageData(W, W);
    const d = img.data;
    // (a pixel a number: red in the low byte)
    const quad = new Uint32Array(d.buffer);
    // what a town's plan lays beyond its gates: the road's own earth goes on under its paving and shows where it ends,
    // grass under a track that is lost in it
    const towns = (w.towns ?? []).filter(({ plan: { origin: [ox, oy], rows }, x, y }) => cx * CHUNK + CHUNK >= x + ox && cy * CHUNK + CHUNK >= y + oy && cx * CHUNK <= x + ox + rows[0].length && cy * CHUNK <= y + oy + rows.length);
    const paved = (x: number, y: number) => towns.some((t) => { const c = t.plan.rows[y - t.y - t.plan.origin[1]]?.[x - t.x - t.plan.origin[0]]; return !!c && t.plan.legend[c] !== 'own'; });
    const tileAt = (x: number, y: number) => { const t = w.tile(x, y); return t === T.FLOOR && paved(x, y) ? T.ROAD : t === T.ROAD && paved(x, y) && towns.every((p) => !townGround(p.plan, [p.x, p.y]).tile(x, y)) ? T.GRASS : t; };
    const land = towns.length ? { tile: tileAt } : w;
    const wet = 1 - DAMP_TINT.a;
    const colour = (x: number, y: number, k: number) => { const l = w.lookAt!(x, y); return (LOOK_COLOURS[(l + 1) * 16 + k] ??= parseInt(lookTileColor(l, k).slice(1), 16)); };
    // the chunk's tiles and one round them, read once: the kind, and the colour it is painted in (under the 3D water: the bed's)
    const N = CHUNK + 2, x0 = cx * CHUNK - 1, y0 = cy * CHUNK - 1;
    const kinds = new Uint8Array(N * N), hues = new Int32Array(N * N);
    for (let j = 0, i = 0; j < N; j++)
      for (let u = 0; u < N; u++, i++) {
        const t = (kinds[i] = land.tile(x0 + u, y0 + j));
        hues[i] = colour(x0 + u, y0 + j, ground3d && (t === T.WATER || t === T.DEEP) ? T.SAND : t);
      }
    // borders between grounds, and the mountains' stone (groundpaint.ts)
    const paint = new GroundPaint({
      ground: (x, y) => {
        const i = (y - y0) * N + x - x0, t = kinds[i], k = ground3d && (t === T.WATER || t === T.DEEP) ? T.SAND : t;
        return SOFT.has(k) ? groundId(k, hues[i]) : -1;
      },
      rock: (x, y) => (x >= x0 && y >= y0 && x < x0 + N && y < y0 + N && kinds[(y - y0) * N + x - x0] !== T.WALL ? false : mountainAt(w, x, y)),
      stone: (x, y) => { const l = w.lookAt!(x, y); return (LOOK_STONES[l + 1] ??= stoneId(parseInt(stoneOf(LOOK_NAMES[l]).slice(1), 16), LOOK_NAMES[l])); },
    }, cx * CHUNK, cy * CHUNK, CHUNK, !ground3d);
    for (let ty = 0; ty < CHUNK; ty++)
      for (let tx = 0; tx < CHUNK; tx++) {
        if (!tx && ty % 4 === 0) yield;
        const x = cx * CHUNK + tx;
        const y = cy * CHUNK + ty;
        const at = (ty + 1) * N + tx + 1;
        const t = kinds[at];
        // under the 3D water sheet: the lakebed, sand that darkens toward the waterline (as the shore's own sand does)
        const bed = ground3d && (t === T.WATER || t === T.DEEP);
        const k = bed ? T.SAND : t;
        const n = hues[at];
        const r0 = (n >> 16) & 255;
        const g0 = (n >> 8) & 255;
        const b0 = n & 255;
        const mix = paint.tile(x, y);
        const edged = !bed && (t === T.LAVA || t === T.FLOOR);
        const around = edged ? fillAround(land, x, y, this.around) : this.around;
        const shore = ground3d && k === T.SAND ? fillCorners(tileAt, x, y, this.corners) : null;
        for (let py = 0; py < TS; py += 2)
          for (let px = 0; px < TS; px += 2) {
            // near a border a block may be the neighbouring ground's; on a mountain it is stone
            let kk = k;
            let rb = r0;
            let gb = g0;
            let bb = b0;
            let over = 0;
            if (mix) {
              over = paint.block(px, py);
              kk = paint.kind;
              rb = (paint.rgb >> 16) & 255;
              gb = (paint.rgb >> 8) & 255;
              bb = paint.rgb & 255;
            }
            // (sprites.ts shade's sums, so the pixels are the ones a fillRect of tileColor paints)
            const amt = over || (edged ? edgeAmt(t, around, x, y, px, py) : 0) || this.tileAmt(kk, x, y, px, py);
            const lo = amt < 0;
            let r = amt === 0 ? rb : Math.max(0, Math.min(255, Math.round(lo ? rb * (1 + amt) : rb + (255 - rb) * amt)));
            let g = amt === 0 ? gb : Math.max(0, Math.min(255, Math.round(lo ? gb * (1 + amt) : gb + (255 - gb) * amt)));
            let b = amt === 0 ? bb : Math.max(0, Math.min(255, Math.round(lo ? bb * (1 + amt) : bb + (255 - bb) * amt)));
            if (shore && dampBlock(shore, bed, x, y, px, py)) {
              r = Math.round(r * wet + DAMP_TINT.r * DAMP_TINT.a);
              g = Math.round(g * wet + DAMP_TINT.g * DAMP_TINT.a);
              b = Math.round(b * wet + DAMP_TINT.b * DAMP_TINT.a);
            }
            const o = (ty * TS + py) * W + tx * TS + px;
            quad[o] = quad[o + 1] = quad[o + W] = quad[o + W + 1] = -0x1000000 | (b << 16) | (g << 8) | r;
          }
      }
    // a planned town's streets, squares and yards over the land's own ground
    for (const t of towns) yield* townGroundSteps(d, W, cx * CHUNK, cy * CHUNK, townGround(t.plan, [t.x, t.y]), TS);
    yield;
    ctx.putImageData(img, 0, 0);
    // what lies over a tile (each within its own tile, so after all the pixels is the same as tile by tile)
    const bare = (px: number, py: number) => bareAt(this.cutAt, px, py);
    const dry = (px: number, py: number) => overWater(this.corners, px, py);
    const veiledBank = (tx: number, ty: number) => {
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 3; i++) {
          const k = kinds[(ty + j) * N + tx + i];
          if (k !== T.WATER && k !== T.DEEP && w.hazeAt?.(x0 + tx + i, y0 + ty + j)) return true;
        }
      return false;
    };
    for (let ty = 0; ty < CHUNK; ty++)
      for (let tx = 0; tx < CHUNK; tx++) {
        const x = cx * CHUNK + tx;
        const y = cy * CHUNK + ty;
        const t = w.tile(x, y);
        if (ground3d && (t === T.WATER || t === T.DEEP)) {
          // the strip of bank in a water tile is veiled as the land beside it (open water is no land's), down to the waterline
          if (veiledBank(tx, ty)) {
            fillCorners(tileAt, x, y, this.corners);
            hazeTile(ctx, x, y, tx * TS, ty * TS, dry);
          }
          continue;
        }
        if (w.hazeAt?.(x, y)) {
          // a mountain stands clear of the mist: in the classic view of all of it (its outline is all the shape it has
          // there), in 3D of its grain, which hid the stone; the ground its cut corners lay bare is veiled as any other
          const rock = paint.crags.any && paint.crags.rock(x, y);
          if (rock) paint.crags.cut(x, y, this.cutAt);
          hazeTile(ctx, x, y, tx * TS, ty * TS, rock ? bare : undefined, !rock || ground3d);
        }
        if (t === T.WATER || t === T.DEEP) {
          ctx.fillStyle = 'rgba(220,235,255,0.25)';
          if (w.walkable(x, y - 1) || w.tile(x, y - 1) === T.SAND) ctx.fillRect(tx * TS, ty * TS, TS, 2);
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          if (w.tile(x, y - 1) !== T.WATER && w.tile(x, y - 1) !== T.DEEP) ctx.fillRect(tx * TS, ty * TS + 2, TS, 3);
        }
        if (t === T.WALL && !paint.crags.rock(x, y)) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(tx * TS, ty * TS + TS - 3, TS, 3);
        }
      }
    return paint;
  }

  /** `ground3d`: the 3D view's ground texture (buildings are modelled in 3D, only what lies flat is painted). */
  private buildChunk(cx: number, cy: number, ground3d = false): HTMLCanvasElement {
    return toEnd(this.chunkSteps(cx, cy, ground3d));
  }
  private *chunkSteps(cx: number, cy: number, ground3d = false): Generator<void, HTMLCanvasElement> {
    const c = document.createElement('canvas');
    c.width = CHUNK * TS;
    c.height = CHUNK * TS;
    // the 3D view's is read back once and never shown: kept in main memory
    const ctx = c.getContext('2d', ground3d ? { willReadFrequently: true } : undefined)!;
    const w = this.g.world;
    const tileAt = (x: number, y: number) => w.tile(x, y);
    const paint = w.lookAt ? null : new GroundPaint({
      ground: (x, y) => {
        const t = w.tile(x, y), k = ground3d && (t === T.WATER || t === T.DEEP) ? T.SAND : t;
        return SOFT.has(k) ? groundId(k, 0) : -1;
      },
      rock: (x, y) => !this.g.delve && mountainAt(w, x, y),
      stone: (x, y) => { const look = soloLook(w.zoneAt(x, y)); return stoneId(parseInt(stoneOf(look).slice(1), 16), look); },
    }, cx * CHUNK, cy * CHUNK, CHUNK, !ground3d);
    const painted = paint ?? (yield* this.paintChunked(ctx, cx, cy, ground3d));
    if (paint) for (let ty = 0; ty < CHUNK; ty++)
      for (let tx = 0; tx < CHUNK; tx++) {
        const x = cx * CHUNK + tx;
        const y = cy * CHUNK + ty;
        const t = w.tile(x, y);
        // under the 3D water sheet (which colours the water itself): a sandy lakebed that shows through the shallows.
        // It and the shore's own sand darken toward the waterline
        const bed = ground3d && (t === T.WATER || t === T.DEEP);
        const own = bed ? T.SAND : t;
        const mix = paint.tile(x, y);
        const shore = ground3d && own === T.SAND ? fillCorners(tileAt, x, y, this.corners) : null;
        const edged = t === T.LAVA || t === T.FLOOR;
        const around = edged ? fillAround(w, x, y, this.around) : this.around;
        for (let py = 0; py < TS; py += 2)
          for (let px = 0; px < TS; px += 2) {
            const stone = mix ? paint.block(px, py) : 0;
            const over = edged ? edgeAmt(t, around, x, y, px, py) : 0;
            ctx.fillStyle = stone ? shade('#' + (0x1000000 + paint.rgb).toString(16).slice(1), stone) : this.tileColor(mix ? paint.kind : own, x, y, px, py, over);
            ctx.fillRect(tx * TS + px, ty * TS + py, 2, 2);
          }
        if (shore && (bed || Math.min(shore[0], shore[1], shore[2], shore[3]) < DAMP.from)) {
          ctx.fillStyle = `rgba(${DAMP_TINT.r},${DAMP_TINT.g},${DAMP_TINT.b},${DAMP_TINT.a})`;
          if (Math.max(shore[0], shore[1], shore[2], shore[3]) <= DAMP.full) ctx.fillRect(tx * TS, ty * TS, TS, TS); // open water
          else
            for (let py = 0; py < TS; py += 2)
              for (let px = 0, from = 0; px <= TS; px += 2) {
                // a row's damp blocks in runs (`from`: where the run began)
                if (px < TS && dampBlock(shore, bed, x, y, px, py)) continue;
                if (px > from) ctx.fillRect(tx * TS + from, ty * TS + py, px - from, 2);
                from = px + 2;
              }
        }
        if (bed) continue;
        // shorelines
        if (t === T.WATER || t === T.DEEP) {
          ctx.fillStyle = 'rgba(220,235,255,0.25)';
          if (w.walkable(x, y - 1) || w.tile(x, y - 1) === T.SAND) ctx.fillRect(tx * TS, ty * TS, TS, 2);
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          if (w.tile(x, y - 1) !== T.WATER && w.tile(x, y - 1) !== T.DEEP) ctx.fillRect(tx * TS, ty * TS + 2, TS, 3);
        }
        if (t === T.WALL && (this.g.delve || !mountainAt(w, x, y))) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(tx * TS, ty * TS + TS - 3, TS, 3);
        }
      }
    // what lies about on the open ground (litter.ts)
    if (!this.g.delve) paintLitter(ctx, cx * CHUNK, cy * CHUNK, CHUNK, tileAt, w.lookAt ? (x, y) => LOOK_NAMES[w.lookAt!(x, y)] : (x, y) => soloLook(w.zoneAt(x, y)));
    // and the rubble at the foot of a cliff (debris2d.ts)
    if (!this.g.delve) paintDebris(ctx, cx * CHUNK, cy * CHUNK, CHUNK, tileAt, (x, y) => (w.tile(x, y) === T.WALL ? !painted.crags.rock(x, y) : w.safeAt(x, y)));
    // Kilncraft: the clay cuts are the ground's own (those of the next chunks reach over the edge)
    if (KILN_OPEN && !this.g.delve)
      for (const n of w.nodesIn(cx * CHUNK - CUT_REACH - 1, cy * CHUNK - CUT_REACH - 1, (cx + 1) * CHUNK + CUT_REACH + 1, (cy + 1) * CHUNK + CUT_REACH + 1)) {
        const cut = clayCut(w, n);
        if (cut) paintCut(ctx, w, cut, cx * CHUNK * TS, cy * CHUNK * TS);
      }
    const crossX = TOWN_X + 0.5 - cx * CHUNK, crossY = TOWN_Y + 0.5 - cy * CHUNK;
    if (!this.g.delve && soloMap(w) && crossX > -2 && crossY > -2 && crossX < CHUNK + 2 && crossY < CHUNK + 2)
      paintCrossing(ctx, crossX * TS, crossY * TS);
    if (this.g.delve) drawPools(this.g.delve.floor, ctx, cx * CHUNK, cy * CHUNK, CHUNK, ground3d);
    drawStairwell(this.g, ctx, cx * CHUNK, cy * CHUNK, CHUNK);
    // buildings intersecting this chunk
    for (const st of w.houses?.length ? [...w.houses, ...w.stations] : w.stations) {
      if (st.bx + st.w < cx * CHUNK || st.bx > (cx + 1) * CHUNK || st.by + st.h < cy * CHUNK || st.by > (cy + 1) * CHUNK) continue;
      const ox = (st.bx - cx * CHUNK) * TS;
      const oy = (st.by - cy * CHUNK) * TS;
      if (ground3d && groundUnder(ctx, st, ox, oy)) continue;
      this.drawBuilding(ctx, st, ox, oy);
    }
    RIMES.set(c, painted.rimes);
    return c;
  }

  drawBuilding(ctx: CanvasRenderingContext2D, st: Station, ox: number, oy: number) {
    // in a planned town it stands among the town's own pictures (townDrawables)
    if (st.plot && this.g.world.towns) return;
    const W = st.w * TS;
    const H = st.h * TS;
    if (st.id === 'field') return drawFieldSoil(ctx, st, ox, oy, TS);
    if (st.id === 'homestead') return drawCroftGround(ctx, st, ox, oy, TS);
    const L = lookOf(st);
    if (st.id === 'scorch_well') return drawSteamingWell(ctx, ox, oy, W, H, L);
    if (st.id === 'board' || st.id === 'scorch_board') {
      ctx.fillStyle = '#4a3020';
      ctx.fillRect(ox + 3, oy + 8, 2, H + 8);
      ctx.fillRect(ox + W - 5, oy + 8, 2, H + 8);
      ctx.fillStyle = L.wall;
      ctx.fillRect(ox + 1, oy, W - 2, H + 4);
      ctx.fillStyle = '#f0e6c8';
      for (let i = 0; i < 4; i++) ctx.fillRect(ox + 4 + i * 7, oy + 3 + (i % 2) * 3, 5, 6);
      return;
    }
    if (st.id === 'runestone') {
      // open-air ring of standing stones on a flagstone dais, runes glowing violet
      ctx.fillStyle = '#5a5866';
      ctx.fillRect(ox + 2, oy + 6, W - 4, H - 4);
      ctx.fillStyle = '#6e6c7c';
      ctx.fillRect(ox + 4, oy + 8, W - 8, H - 8);
      ctx.fillStyle = '#a98cff';
      ctx.fillRect(ox + W / 2 - 3, oy + H / 2 + 1, 6, 6);
      ctx.fillStyle = '#e8dcff';
      ctx.fillRect(ox + W / 2 - 1, oy + H / 2 + 3, 2, 2);
      const stones: [number, number][] = [[3, -4], [W / 2 - 3, -8], [W - 9, -4], [1, H - 12], [W - 7, H - 12]];
      for (const [sx, sy] of stones) {
        ctx.fillStyle = '#3a3846';
        ctx.fillRect(ox + sx, oy + sy, 6, 14);
        ctx.fillStyle = '#8a889a';
        ctx.fillRect(ox + sx + 1, oy + sy, 4, 13);
        ctx.fillStyle = '#c9a8ff';
        ctx.fillRect(ox + sx + 2, oy + sy + 3, 2, 2);
        ctx.fillRect(ox + sx + 2, oy + sy + 7, 2, 3);
      }
      return;
    }
    if (st.id === 'contracts') {
      // darker board with a brass trim and wax-sealed notices
      ctx.fillStyle = '#3a2416';
      ctx.fillRect(ox + 3, oy + 8, 2, H + 8);
      ctx.fillRect(ox + W - 5, oy + 8, 2, H + 8);
      ctx.fillStyle = L.trim;
      ctx.fillRect(ox, oy - 1, W, H + 6);
      ctx.fillStyle = L.wall;
      ctx.fillRect(ox + 1, oy, W - 2, H + 4);
      for (let i = 0; i < 4; i++) {
        const nx = ox + 3 + i * 7;
        const ny = oy + 2 + ((i + 1) % 2) * 4;
        ctx.fillStyle = '#e8dcb8';
        ctx.fillRect(nx, ny, 6, 8);
        ctx.fillStyle = '#b03a2a';
        ctx.fillRect(nx + 2, ny + 5, 2, 2);
      }
      return;
    }
    const roofH = Math.floor(H * 0.55);
    // wall
    ctx.fillStyle = L.wall;
    ctx.fillRect(ox, oy + roofH - 2, W, H - roofH + 2);
    ctx.fillStyle = shade(L.wall, -0.25);
    // the Trophy Lodge and the stockade's huts are built of stacked logs; the town's houses of upright planks
    if (st.id === 'lodge' || st.id === 'tannery' || st.id === 'yard' || st.site) for (let y = roofH + 1; y < H; y += 4) ctx.fillRect(ox, oy + y, W, 1);
    else for (let x = 0; x < W; x += 8) ctx.fillRect(ox + x, oy + roofH - 2, 1, H - roofH + 2);
    // door
    ctx.fillStyle = '#3a2414';
    ctx.fillRect(ox + W / 2 - 5, oy + H - 12, 10, 12);
    ctx.fillStyle = L.trim;
    ctx.fillRect(ox + W / 2 - 6, oy + H - 13, 12, 1);
    // windows
    ctx.fillStyle = '#ffd890';
    for (const w of houseWindows(st)) ctx.fillRect(ox + w.x, oy + roofH + 4, w.w, 5);
    // roof
    for (let y = 0; y < roofH; y++) {
      const inset = Math.floor((roofH - y) * 0.25);
      ctx.fillStyle = y % 4 === 0 ? shade(L.roof, -0.25) : shade(L.roof, (y / roofH) * 0.15);
      ctx.fillRect(ox - 2 + inset, oy + y, W + 4 - inset * 2, 1);
    }
    ctx.fillStyle = shade(L.roof, -0.45);
    ctx.fillRect(ox - 2, oy + roofH - 1, W + 4, 2);
    const mark = townMark(st);
    if (mark) paintShop(ctx, st, L, ox, oy, roofH, houseWindows(st), mark);
    if (st.id === 'market') {
      // (the factor's awning is patched hide and fen-green)
      const [c1, c2] = st.site ? [L.trim, '#56663a'] : ['#e8d8a8', '#9b2d2d'];
      for (let x = 0; x < W + 4; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? c1 : c2;
        ctx.fillRect(ox - 2 + x, oy + roofH + 1, 6, 4);
        if (mark) {
          ctx.fillRect(ox - 1 + x, oy + roofH + 5, 4, 1);
          ctx.fillStyle = shade(x % 12 === 0 ? c1 : c2, -0.25);
          ctx.fillRect(ox - 2 + x, oy + roofH + 4, 6, 1);
        }
      }
    }
    if (st.site === 'scorchwell') {
      // Scorchwell's houses are dressed stone: the courses above get staggered joints, an ember-lit sign over the door
      ctx.fillStyle = shade(L.wall, -0.25);
      for (let y = roofH + 1, k = 0; y < H; y += 4, k++) for (let x = (k % 2) * 4; x < W; x += 8) ctx.fillRect(ox + x, oy + y, 1, 4);
      ctx.fillStyle = L.trim;
      ctx.fillRect(ox + W / 2 - 3, oy + H - 16, 6, 2);
      if (st.id === 'scorch_factor')
        for (let x = 0; x < W + 4; x += 6) {
          ctx.fillStyle = x % 12 === 0 ? '#d8b070' : '#7a3a26';
          ctx.fillRect(ox - 2 + x, oy + roofH + 1, 6, 4);
        }
    }
    if (st.id === 'forge') {
      ctx.fillStyle = '#2a2624';
      ctx.fillRect(ox + W - 14, oy - 8, 8, 14);
      ctx.fillStyle = '#ff7a2d';
      ctx.fillRect(ox + 10, oy + H - 10, 8, 6);
      if (mark) {
        ctx.fillStyle = '#9c4930';
        ctx.fillRect(ox + 11, oy + H - 12, 6, 2);
        ctx.fillStyle = '#ffce67';
        ctx.fillRect(ox + 11, oy + H - 7, 6, 3);
        ctx.fillStyle = '#382b2b';
        for (let i = 0; i < 3; i++) ctx.fillRect(ox + 11 + i * 2, oy + H - 9, 1, 5);
        ctx.fillRect(ox + 9, oy + H - 5, 10, 1);
      }
    }
    if (st.id === 'vault') {
      // iron-banded door and a lock plate
      ctx.fillStyle = '#5a5a64';
      ctx.fillRect(ox + W / 2 - 5, oy + H - 9, 10, 1);
      ctx.fillRect(ox + W / 2 - 5, oy + H - 5, 10, 1);
      ctx.fillStyle = L.trim;
      ctx.fillRect(ox + W / 2 - 1, oy + H - 8, 2, 2);
    }
    if (st.id === 'guildhall') {
      // dressed-stone hall: block courses, a gilded ridge, an arched double door under a shield crest,
      // and two bare poles at the eaves (the guilds' banners are hung live in the overlay)
      ctx.fillStyle = shade(L.wall, -0.18);
      for (let y = roofH + 3; y < H; y += 5) ctx.fillRect(ox, oy + y, W, 1);
      for (let y = roofH + 3, k = 0; y < H; y += 5, k++) for (let x = (k % 2) * 6; x < W; x += 12) ctx.fillRect(ox + x, oy + y, 1, 5);
      ctx.fillStyle = L.trim;
      ctx.fillRect(ox + 2, oy + 1, W - 4, 1);
      const dx = ox + W / 2 - 8;
      ctx.fillStyle = '#5a5248';
      ctx.fillRect(dx - 2, oy + H - 17, 20, 17);
      ctx.fillStyle = '#3a2414';
      ctx.fillRect(dx, oy + H - 14, 16, 14);
      ctx.fillRect(dx + 2, oy + H - 16, 12, 2);
      ctx.fillStyle = '#24160c';
      ctx.fillRect(dx + 7, oy + H - 14, 2, 14);
      ctx.fillStyle = L.trim;
      ctx.fillRect(dx + 5, oy + H - 7, 2, 2);
      ctx.fillRect(dx + 9, oy + H - 7, 2, 2);
      // crest: a small heater shield with a gold chevron
      const cx = ox + W / 2;
      const cy = oy + roofH - 9;
      ctx.fillStyle = '#2a2236';
      ctx.fillRect(cx - 6, cy, 12, 8);
      ctx.fillRect(cx - 4, cy + 8, 8, 2);
      ctx.fillRect(cx - 2, cy + 10, 4, 2);
      ctx.fillStyle = '#7a5aa8';
      ctx.fillRect(cx - 5, cy + 1, 10, 7);
      ctx.fillRect(cx - 3, cy + 8, 6, 2);
      ctx.fillStyle = L.trim;
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - 4 + i, cy + 6 - i, 2, 1), ctx.fillRect(cx + 2 - i, cy + 6 - i, 2, 1);
      // poles
      ctx.fillStyle = '#4a3020';
      ctx.fillRect(ox + 3, oy + 2, 2, roofH + 8);
      ctx.fillRect(ox + W - 5, oy + 2, 2, roofH + 8);
      ctx.fillStyle = L.trim;
      ctx.fillRect(ox + 3, oy + 1, 2, 2);
      ctx.fillRect(ox + W - 5, oy + 1, 2, 2);
    }
    if (st.id === 'hearth' || (st.id === 'house' && houseSmokes(st))) {
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(ox + 6, oy - 6, 6, 10);
    }
    if (st.id === 'lodge') drawLodgeDetails(ctx, ox, oy, W, roofH, L.trim);
    if (st.id === 'tannery') drawTanneryDetails(ctx, ox, oy, W, H, roofH);
    if (st.id === 'yard') drawYardDetails(ctx, ox, oy, W, H, KILN_OPEN && !this.g.chunked);
    if (st.id === 'alembic') {
      // copper still on the roof, and a row of coloured flasks by the door
      ctx.fillStyle = '#b8703a';
      ctx.fillRect(ox + W - 14, oy - 7, 7, 8);
      ctx.fillRect(ox + W - 8, oy - 10, 2, 5);
      ctx.fillRect(ox + W - 8, oy - 10, 6, 2);
      ctx.fillStyle = '#e09a5a';
      ctx.fillRect(ox + W - 13, oy - 6, 2, 3);
      const flasks = ['#e86a6a', '#f0c84a', '#7a9a4a', '#9ad8ff'];
      flasks.forEach((c, i) => {
        const fx = ox + 3 + i * 5;
        ctx.fillStyle = '#d8e8e0';
        ctx.fillRect(fx + 1, oy + H - 9, 2, 2);
        ctx.fillStyle = c;
        ctx.fillRect(fx, oy + H - 7, 4, 5);
      });
    }
  }

  /** Banners of the realm's most renowned guilds hang on the Guild Hall (live: colours change as guilds rise and fall). */
  private guildBanners() {
    const g = this.g;
    const st = g.world.stations.find((s) => s.id === 'guildhall');
    // (a planned town's hall wears the kit's own banners)
    if (!st || st.plot) return;
    const top = [...g.sim.guilds.list].sort((a, b) => b.renown - a.renown).slice(0, 4);
    if (!top.length) return;
    const wt = this.three ? wallTop(st) : null;
    const [sx, sy] = wt !== null ? this.worldToScreen(st.bx, st.by + st.h, wt) : this.worldToScreen(st.bx, st.by);
    const s = this.scale / TS;
    if (sx < -200 || sy < -200 || sx > this.canvas.width + 200 || sy > this.canvas.height + 200) return;
    const ctx = this.ctx;
    const slots = [8, 19, st.w * TS - 28, st.w * TS - 17];
    const wave = (i: number) => Math.round(Math.sin(this.t * 2 + i * 1.7) * 1.2);
    top.forEach((gd, i) => {
      const bx = sx + slots[i] * s;
      const by = wt !== null ? sy + 2 * s : sy + (Math.floor(st.h * TS * 0.55) + 2) * s;
      const w = 9 * s;
      const h = (13 + wave(i)) * s;
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(bx - s, by - s, w + 2 * s, 2 * s);
      ctx.fillStyle = gd.color;
      ctx.fillRect(bx, by, w, h);
      // swallowtail
      ctx.fillStyle = shade(gd.color, -0.35);
      ctx.fillRect(bx + 3 * s, by + h - 3 * s, 3 * s, 3 * s);
      ctx.fillRect(bx, by, w, s);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(bx + 3 * s, by + 3 * s, 3 * s, 3 * s);
    });
  }

  /**
   * S2.3: the ground of the current map changed under the caches (the realm server wove a land in: its haze lifts),
   * so the terrain is drawn again from the world (2D chunks, the minimap's base, the 3D ground).
   */
  dropTerrain() {
    this.chunks = new Map();
    this.minimapBase = this.buildMinimapBase();
    this.three?.dropTerrain();
  }

  /** The Game swaps maps (Hollow Stair floors): keep one set of terrain caches per map. */
  private syncWorld() {
    const w = this.g.world;
    if (w === this.cacheWorld) return;
    if (this.cacheWorld) this.worldCaches.set(this.cacheWorld, { chunks: this.chunks, decorBins: this.decorBins, minimapBase: this.minimapBase });
    const c = this.worldCaches.get(w);
    if (c) ({ chunks: this.chunks, decorBins: this.decorBins, minimapBase: this.minimapBase } = c);
    else {
      this.chunks = new Map();
      this.decorBins = new Map();
      this.minimapBase = this.buildMinimapBase();
    }
    this.cacheWorld = w;
  }

  private chunk(cx: number, cy: number) {
    const k = cy * 1000 + cx;
    let c = this.chunks.get(k);
    if (!c) {
      c = this.buildChunk(cx, cy);
      this.chunks.set(k, c);
      // a chunked realm keeps the most recent canvases only (the solo map's all fit)
      if (!soloMap(this.g.world) && this.chunks.size > this.chunkCap) this.chunks.delete(this.chunks.keys().next().value!);
    } else if (!soloMap(this.g.world)) {
      // most recently used last
      this.chunks.delete(k);
      this.chunks.set(k, c);
    }
    return c;
  }

  /** A chunked realm's 2D terrain canvases kept: never fewer than the view holds, and a margin (streamTerrain2d). */
  private chunkCap = CHUNK_CAP;
  private readyMemo = { id: -1, ok: true };
  /** The ground painters' neighbour kinds of the tile being painted (groundedge.ts `fillAround`), reused. */
  private around = new Int16Array(4);
  /** The 3D ground's corner heights of the tile being painted (groundedge.ts `fillCorners`), reused. */
  private corners = new Float32Array(4);
  /** A mountain tile's cut corners, reused by its haze. */
  private readonly cutAt = [0, 0, 0, 0];

  /** A chunked realm: is the tile's generation chunk in memory (one lookup per chunk crossed, reset each frame)? */
  private tileReady(x: number, y: number): boolean {
    const w = this.g.world;
    if (!w.ready) return true;
    const id = (y >> 6) * 4096 + (x >> 6);
    if (id !== this.readyMemo.id) ((this.readyMemo.id = id), (this.readyMemo.ok = w.ready(x, y)));
    return this.readyMemo.ok;
  }

  /** Is everything a terrain chunk's art reads (its tiles and 3 round them: how deep a mountain is) in memory? Always, but on a chunked realm. */
  chunkReady(cx: number, cy: number): boolean {
    const w = this.g.world;
    // (no chunk stream: the chunk is made on the spot, as before R1.6)
    if (!w.ready || !this.realmTiles) return true;
    const x0 = cx * CHUNK - 3;
    const y0 = cy * CHUNK - 3;
    const x1 = (cx + 1) * CHUNK + 2;
    const y1 = (cy + 1) * CHUNK + 2;
    return w.ready(x0, y0) && w.ready(x1, y0) && w.ready(x0, y1) && w.ready(x1, y1);
  }

  /** Hand the chunk stream the player, the view and the minimap's window (R1.6). */
  private pumpRealm(dt: number, wx0: number, wy0: number, wx1: number, wy1: number) {
    const g = this.g;
    const v = this.viewRect;
    v[0] = wx0;
    v[1] = wy0;
    v[2] = wx1;
    v[3] = wy1;
    const [mx, my] = this.miniOrigin();
    const m = this.miniRect;
    m[0] = mx;
    m[1] = my;
    m[2] = mx + MINI_WIN - 1;
    m[3] = my + MINI_WIN - 1;
    this.realmTiles!.pump(g.p.x, g.p.y, dt, v, m);
  }

  /**
   * A chunked realm's 2D terrain: the canvases already built, then new ones whose ground is in memory within
   * BUILD_BUDGET ms (at least one a frame); the others stand in as their colour tile (realmlooks.ts) until their turn.
   */
  private streamTerrain2d(cx0: number, cy0: number, cx1: number, cy1: number) {
    const ctx = this.ctx;
    const s = this.scale;
    this.chunkCap = Math.max(CHUNK_CAP, (cx1 - cx0 + 1) * (cy1 - cy0 + 1) + 32);
    const t0 = performance.now();
    let built = 0;
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const [sx, sy] = this.worldToScreen(cx * CHUNK, cy * CHUNK);
        const dx = Math.floor(sx);
        const dy = Math.floor(sy);
        const size = Math.ceil(CHUNK * s) + 1;
        const have = this.chunks.has(cy * 1000 + cx);
        if (have || (this.chunkReady(cx, cy) && (built === 0 || performance.now() - t0 < BUILD_BUDGET))) {
          if (!have) built++;
          ctx.drawImage(this.chunk(cx, cy), dx, dy, size, size);
          continue;
        }
        const tile = this.realmTiles?.tile(((cy * CHUNK) >> 6) * 32 + ((cx * CHUNK) >> 6));
        if (!tile) continue;
        const k = tile.width / 64;
        ctx.drawImage(tile, ((cx * CHUNK) & 63) * k, ((cy * CHUNK) & 63) * k, CHUNK * k, CHUNK * k, dx, dy, size, size);
      }
  }

  private buildMinimapBase(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    const w = soloMap(this.g.world);
    // (a chunked realm has no whole-map image: its minimap is drawn from the awake tiles, minimapWindow)
    if (!w) return c;
    c.width = MAP_W;
    c.height = MAP_H;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(MAP_W, MAP_H);
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) {
        const t = w.tile(x, y);
        let col = TILE_COLORS[t] ?? '#000';
        if (w.solid[w.idx(x, y)]) col = t === T.FLOOR ? '#a08050' : w.outpostAt(x, y) ? '#5e4a30' : '#2a4a22';
        const n = parseInt(col.slice(1), 16);
        const i = (y * MAP_W + x) * 4;
        img.data[i] = (n >> 16) & 255;
        img.data[i + 1] = (n >> 8) & 255;
        img.data[i + 2] = n & 255;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /** `land`: the full map's sheet (ui/bigmap.ts), printed at the canvas's own size; without it, the tiles as they are. */
  drawMinimap(target: HTMLCanvasElement, full = false, land: HTMLCanvasElement | null = null) {
    const ctx = target.getContext('2d')!;
    const g = this.g;
    this.syncWorld();
    ctx.imageSmoothingEnabled = false;
    const W = target.width;
    const H = target.height;
    // the base image and its origin in tiles: the whole solo map, or a chunked realm's window round the player
    const win = !g.delve && !soloMap(g.world) ? this.minimapWindow() : null;
    const base = win ? win.c : this.minimapBase;
    const bx0 = win ? win.x0 : 0;
    const by0 = win ? win.y0 : 0;
    const bw = win ? MINI_WIN : MAP_W;
    const bh = win ? MINI_WIN : MAP_H;
    let sx = bx0;
    let sy = by0;
    let sw = bw;
    let sh = bh;
    if (!full) {
      const view = 70;
      sx = Math.max(bx0, Math.min(bx0 + bw - view, g.p.x - view / 2));
      sy = Math.max(by0, Math.min(by0 + bh - view, g.p.y - view / 2));
      sw = view;
      sh = view;
    }
    if (land) ctx.drawImage(land, 0, 0, W, H);
    else if (base.width) ctx.drawImage(base, sx - bx0, sy - by0, sw, sh, 0, 0, W, H);
    const k = W / sw;
    // (the full map's names are laid out together, at the end: no two on the same spot)
    const names = this.mapNames;
    names.length = 0;
    const named = (text: string, x: number, y: number, gap: number, more?: Partial<MapName>) => void names.push({ text, x, y, gap, w: 0, ...more });
    const dot = (x: number, y: number, col: string, r: number) => {
      // (on the printed sheet a mark keeps a black edge, whatever ink it lies on)
      if (land) (ctx.fillStyle = '#15120e'), ctx.fillRect((x - sx) * k - r / 2 - 2, (y - sy) * k - r / 2 - 2, r + 4, r + 4);
      ctx.fillStyle = col;
      ctx.fillRect((x - sx) * k - r / 2, (y - sy) * k - r / 2, r, r);
    };
    if (!g.delve) for (const a of g.s.agents) if (a.online) dot(a.x, a.y, '#7fd0ff', full ? 3 : 3);
    if (g.s.rift.active && !g.delve) {
      const pulse = 5 + Math.sin(this.t * 6) * 2;
      dot(g.s.rift.x, g.s.rift.y, '#ff4fd8', pulse * (full ? 1.5 : 1));
    }
    const cvm = g.delve ? null : activeCaravan(g);
    if (cvm) dot(cvm.x, cvm.y, CARAVAN_COLOR, (5 + Math.sin(this.t * 4) * 1.5) * (full ? 1.5 : 1));
    // road camps' fires at night: small flickering points of firelight beside the roads
    if (!g.delve) for (const c of roadCamps(g)) if (c.lit) dot(c.x, c.y, '#ffb050', (full ? 4 : 3) * (0.85 + 0.15 * Math.sin(this.t * 7 + c.x)));
    const wb = g.delve ? null : activeWorldBoss(g);
    if (wb) dot(wb.boss.x, wb.boss.y, '#ffb347', (6 + Math.sin(this.t * 5) * 2) * (full ? 1.5 : 1));
    const rw = g.delve ? undefined : raidedWarren(g);
    const rwr = rw === undefined ? undefined : g.world.warrens[rw];
    if (rwr) dot(rwr.x + 0.5, rwr.y + 0.5, RAID_COLOR, (4 + Math.sin(this.t * 7) * 1.5) * (full ? 1.5 : 1));
    if (!g.delve) for (const s of g.p.snares ?? []) {
      const w = g.world.warrens[s.w];
      if (w) dot(w.x + 0.5, w.y + 0.5, '#e8c890', full ? 4 : 3);
    }
    // the places the player has found or seen (from the lookout, a skiff's note...): a small diamond, gold while they
    // still hold something, faded once spent (the full map names them)
    if (!g.delve)
      for (const site of g.world.places ?? []) {
        if (!placeSeen(g, site.id)) continue;
        const px = (site.x + 0.5 - sx) * k;
        const py = (site.y + 0.5 - sy) * k;
        // an omen: the pin takes the threat's colour (and pulses while it is abroad)
        const om = placeOmen(g, site.id);
        const r = (full ? 5 : 3.5) * (om && om.endAt === 0 ? 1 + 0.25 * Math.sin(this.t * 5) : 1);
        ctx.fillStyle = om && !om.claimed ? (om.kind === 'rift' ? '#d890ff' : '#ff8a5a') : placeSpent(g, site.id) ? '#a89c80' : '#ffd47a';
        ctx.strokeStyle = 'rgba(20,14,10,0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.lineTo(px + r, py);
        ctx.lineTo(px, py + r);
        ctx.lineTo(px - r, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // (the sleeper's pages go unnamed: three labels around him would bury his own)
        if (full && placeDef(site)?.kind !== 'page') named(placeDef(site)?.name ?? '', px, py, r);
      }
    // the outposts out in the wilds, once seen: a small walled square (named on the full map); Scorchwell's in stone
    for (const op of g.delve ? [] : g.world.outposts) {
      if (!outpostSeen(g, op.id)) continue;
      const stone = op.id === SCORCH_ID;
      const px = (op.bx + op.w / 2 - sx) * k;
      const py = (op.by + op.h / 2 - sy) * k;
      const r = full ? 6 : 4;
      ctx.fillStyle = 'rgba(20,14,10,0.9)';
      ctx.fillRect(px - r - 1, py - r - 1, 2 * r + 2, 2 * r + 2);
      ctx.fillStyle = stone ? '#9a928a' : '#c8a46a';
      ctx.fillRect(px - r, py - r, 2 * r, 2 * r);
      ctx.fillStyle = stone ? '#ff7a3a' : '#ffb04a';
      ctx.fillRect(px - r / 3, py - r / 3, (2 * r) / 3, (2 * r) / 3);
      if (full) named(stone ? SCORCH_NAME : OUTPOST_NAME, px, py, r);
    }
    // Thistledown Croft: a little fenced square (green once it is the player's; named on the full map)
    const cr = g.delve ? null : g.world.croft;
    if (cr) {
      const px = (cr.bx + cr.w / 2 - sx) * k;
      const py = (cr.by + cr.h / 2 - sy) * k;
      const r = full ? 5 : 3.5;
      ctx.fillStyle = 'rgba(20,14,10,0.9)';
      ctx.fillRect(px - r - 1, py - r - 1, 2 * r + 2, 2 * r + 2);
      ctx.fillStyle = g.s.homestead ? '#9ccf6a' : '#a89a78';
      ctx.fillRect(px - r, py - r, 2 * r, 2 * r);
      ctx.fillStyle = g.s.homestead ? '#e8d8a8' : '#6e6452';
      ctx.fillRect(px - r / 2, py - r / 2, r, r * 0.9);
      if (full) named(CROFT_NAME, px, py, r);
    }
    // a spot a camp tale pointed at (camptales.ts): a small pulsing parchment diamond with a dark heart, named on the full map
    const tp = g.delve ? null : talePin(g);
    if (tp) {
      const px = (tp.x - sx) * k;
      const py = (tp.y - sy) * k;
      const r = (full ? 6 : 4) * (0.9 + 0.12 * Math.sin(this.t * 4));
      ctx.fillStyle = TALE_COLOR;
      ctx.strokeStyle = 'rgba(20,14,10,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, py - r);
      ctx.lineTo(px + r, py);
      ctx.lineTo(px, py + r);
      ctx.lineTo(px - r, py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(60,40,20,0.95)';
      ctx.fillRect(px - 1, py - 1, 2, 2);
      if (full) named(TALE_PIN_PREFIX + tp.label, px, py, r);
    }
    // a place pinged from chat (ui/chatplaces.ts): rings rolling out from it for PING_SECS; off the small map's view, an
    // arrow on its rim points the way
    const pg = this.mapPing;
    if (pg && (g.delve || this.t - pg.t > PING_SECS)) this.mapPing = null;
    else if (pg) {
      const age = this.t - pg.t;
      let px = (pg.x - sx) * k;
      let py = (pg.y - sy) * k;
      const m = 7;
      const off = px < m || py < m || px > W - m || py > H - m;
      ctx.save();
      ctx.strokeStyle = '#ffe8a0';
      ctx.fillStyle = '#ffe8a0';
      ctx.shadowColor = 'rgba(20,14,10,0.9)';
      ctx.shadowBlur = 3;
      if (off) {
        const a = Math.atan2(py - H / 2, px - W / 2);
        px = Math.max(m, Math.min(W - m, px));
        py = Math.max(m, Math.min(H - m, py));
        ctx.translate(px, py);
        ctx.rotate(a);
        ctx.globalAlpha = 0.65 + 0.35 * Math.sin(age * 8);
        dart(ctx, 7);
        ctx.fill();
      } else {
        ctx.lineWidth = 2;
        for (let i = 0; i < 2; i++) {
          const f = ((age + i * 0.6) % 1.2) / 1.2;
          ctx.globalAlpha = 1 - f;
          ctx.beginPath();
          ctx.arc(px, py, 3 + f * (full ? 22 : 14), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillRect(px - 2, py - 2, 4, 4);
      }
      ctx.restore();
    }
    if (win) this.miniRealmMarks(ctx, sx, sy, k, W, H, full);
    // the goal the arrow points to (a chunked realm has its own pin, above)
    const goal = !win && !g.delve ? this.gm.tgt : null;
    // (the full map is drawn smaller on a phone: its two names keep a size to read)
    const em = full ? Math.max(1, W / (target.clientWidth || W)) : 1;
    if (goal && goal.kind !== 'zone') this.goalPin(ctx, (goal.x - sx) * k, (goal.y - sy) * k, W, H, full, em);
    if (goal && goal.kind !== 'zone' && full) named(`Goal: ${goal.label}`, (goal.x - sx) * k, (goal.y - sy) * k, 22 * em, { first: true });
    dot(g.p.x, g.p.y, '#ffe040', full ? 12 * em : 5);
    if (full && !g.delve && !win) named('Brindlehollow', (TOWN_X - sx) * k, (TOWN_Y - 13 - sy) * k, 0);
    // (you, on the mark's own yellow)
    if (full && !g.delve && !win) named('You', (g.p.x - sx) * k, (g.p.y - sy) * k, 9 * em, { first: true, ground: '#ffe040' });
    if (names.length) this.writeMapNames(ctx, (g.p.x - sx) * k, (g.p.y - sy) * k, W, H, em);
  }

  private readonly mapNames: MapName[] = [];
  /** The full map's names, each on a slip (black; yours yellow) beside its mark, where no other lies (mapnames.ts); (x0, y0): the player on it. */
  private writeMapNames(ctx: CanvasRenderingContext2D, x0: number, y0: number, W: number, H: number, em: number) {
    const px = Math.round(14 * em), h = Math.round(20 * em);
    ctx.save();
    ctx.font = `bold ${px}px 'Cut Line', sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const n of this.mapNames) (n.w = ctx.measureText(n.text).width + 14 * em), (n.gap += 3 * em);
    for (const { n, x, y } of layNames(this.mapNames, x0, y0, W, H, h)) {
      const w = n.w;
      ctx.fillStyle = n.ground ?? '#15120e';
      ctx.beginPath();
      ctx.moveTo(x, y + 2 * em);
      ctx.lineTo(x + w * 0.4, y);
      ctx.lineTo(x + w, y + em);
      ctx.lineTo(x + w - 2 * em, y + h);
      ctx.lineTo(x + w * 0.3, y + h - 2 * em);
      ctx.lineTo(x + em, y + h);
      ctx.fill();
      ctx.fillStyle = n.ground ? '#15120e' : '#eef0e2';
      ctx.fillText(n.text, x + 7 * em, y + h / 2 + em);
    }
    ctx.restore();
  }

  /** The goal on a map: a gold pin whose point is the place; nothing off the small map's view. */
  private goalPin(ctx: CanvasRenderingContext2D, x: number, y: number, W: number, H: number, name: boolean, em: number) {
    if (x < 0 || y < 0 || x > W || y > H) return;
    const r = name ? 7 * em : 5;
    // (near the top edge it hangs under its place)
    const up = y > r * 3 ? -1 : 1;
    ctx.save();
    ctx.fillStyle = '#ffd34a';
    ctx.strokeStyle = 'rgba(20,14,10,0.95)';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - r * 0.9, y + up * r * 1.5);
    ctx.arc(x, y + up * r * 1.8, r, Math.PI - up * 0.3, up * 0.3, up > 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = 'rgba(20,14,10,0.95)';
    ctx.beginPath();
    ctx.arc(x, y + up * r * 1.8, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * A chunked realm's minimap marks (R1.6, map2 §7): the elites about (a diamond in their colour, a regional one
   * larger) and the goal pin: a gold flag on its hub when the map shows it, else an arrow on the rim pointing there.
   */
  private miniRealmMarks(ctx: CanvasRenderingContext2D, sx: number, sy: number, k: number, W: number, H: number, full: boolean) {
    const g = this.g;
    ctx.save();
    ctx.strokeStyle = 'rgba(20,14,10,0.9)';
    ctx.lineWidth = 1;
    for (const m of g.monsters) {
      if (!m.elite || m.dead || unstirred(m)) continue;
      const px = (m.x - sx) * k;
      const py = (m.y - sy) * k;
      if (px < -4 || py < -4 || px > W + 4 || py > H + 4) continue;
      const regional = !!m.def.regional;
      const r = (regional ? 4.5 : 3) * (full ? 1.4 : 1);
      ctx.fillStyle = regional ? REGIONAL_COLOR : ELITE_COLOR;
      ctx.beginPath();
      ctx.moveTo(px, py - r);
      ctx.lineTo(px + r, py);
      ctx.lineTo(px, py + r);
      ctx.lineTo(px - r, py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    const pin = g.world.guide?.pin;
    if (pin && !pin.arrived) {
      const ox = (g.p.x - sx) * k;
      const oy = (g.p.y - sy) * k;
      const hx = (pin.x - sx) * k;
      const hy = (pin.y - sy) * k;
      const m = 7;
      ctx.fillStyle = '#ffd34a';
      ctx.shadowColor = 'rgba(20,14,10,0.95)';
      ctx.shadowBlur = 3;
      if (hx >= m && hy >= m && hx <= W - m && hy <= H - m) {
        // the hub: a little pennant on a pole
        const r = full ? 1.4 : 1;
        ctx.fillRect(hx - 0.75, hy - 9 * r, 1.5, 9 * r);
        ctx.beginPath();
        ctx.moveTo(hx + 0.75, hy - 9 * r);
        ctx.lineTo(hx + 7 * r, hy - 6.5 * r);
        ctx.lineTo(hx + 0.75, hy - 4 * r);
        ctx.closePath();
        ctx.fill();
      } else {
        // on the rim, where the line from the player toward the hub leaves the map
        const dx = hx - ox;
        const dy = hy - oy;
        let t = Infinity;
        if (dx > 0) t = Math.min(t, (W - m - ox) / dx);
        if (dx < 0) t = Math.min(t, (m - ox) / dx);
        if (dy > 0) t = Math.min(t, (H - m - oy) / dy);
        if (dy < 0) t = Math.min(t, (m - oy) / dy);
        if (Number.isFinite(t)) {
          ctx.translate(ox + dx * t, oy + dy * t);
          ctx.rotate(Math.atan2(dy, dx));
          ctx.globalAlpha = 0.8 + 0.2 * Math.sin(this.t * 4);
          const r = full ? 1.4 : 1;
          ctx.beginPath();
          ctx.moveTo(6 * r, 0);
          ctx.lineTo(-4 * r, -5 * r);
          ctx.lineTo(-2 * r, 0);
          ctx.lineTo(-4 * r, 5 * r);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  /** A chunked realm's minimap window's corner: MINI_WIN tiles square round the player, snapped to 32 tiles. */
  private miniOrigin(): [number, number] {
    const w = this.g.world;
    const x0 = Math.max(0, Math.min(w.mapW - MINI_WIN, (Math.floor(this.g.p.x - MINI_WIN / 2) >> 5) << 5));
    const y0 = Math.max(0, Math.min(w.mapH - MINI_WIN, (Math.floor(this.g.p.y - MINI_WIN / 2) >> 5) << 5));
    return [x0, y0];
  }

  /**
   * A chunked realm's minimap base: MINI_WIN tiles square round the player. R1.6: drawn from the chunks' colour tiles
   * (each land in its own colours; a coarse tile from the plan's looks for a chunk still on its way), with the danger
   * of each district's band against the player's level tinted over it (map2 §7: calm, fair, hard). Built again when the
   * window moves, a colour tile comes, or the player's level changes. Without a chunk stream: painted from the ground
   * already in memory, as before (unmade chunks stay dark: the minimap never makes one).
   */
  private minimapWindow(): { c: HTMLCanvasElement; x0: number; y0: number } {
    const w = this.g.world;
    const [x0, y0] = this.miniOrigin();
    const tiles = this.realmTiles;
    const lvl = this.g.level('combat');
    const rev = tiles ? `${tiles.rev}:${lvl}` : `${w.layoutRev ?? 0}`;
    const mw = this.miniWin;
    if (mw && mw.x0 === x0 && mw.y0 === y0 && mw.rev === rev) return mw;
    const c = mw?.c ?? document.createElement('canvas');
    c.width = MINI_WIN;
    c.height = MINI_WIN;
    const ctx = c.getContext('2d')!;
    if (tiles) {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#0d1a2a';
      ctx.fillRect(0, 0, MINI_WIN, MINI_WIN);
      for (let cy = y0 >> 6; cy <= (y0 + MINI_WIN - 1) >> 6; cy++)
        for (let cx = x0 >> 6; cx <= (x0 + MINI_WIN - 1) >> 6; cx++) {
          const t = tiles.tile(cy * 32 + cx);
          if (t) ctx.drawImage(t, 0, 0, t.width, t.height, cx * 64 - x0, cy * 64 - y0, 64, 64);
        }
      // the danger of the ground's band, by blocks of 8 tiles (ground in memory only): hatched over the land's colours,
      // sparse amber where it is fair, close red where it is hard
      const B = 8;
      const tint = ['', ctx.createPattern(hatch(6, 'rgba(255,200,90,0.55)'), 'repeat')!, ctx.createPattern(hatch(4, 'rgba(255,72,48,0.7)'), 'repeat')!];
      for (let by = 0; by < MINI_WIN; by += B)
        for (let bx = 0; bx < MINI_WIN; bx += B) {
          const x = x0 + bx + B / 2;
          const y = y0 + by + B / 2;
          if (!(w.ready?.(x, y) ?? true) || w.regionAt(x, y) < 0 || w.safeAt(x, y)) continue;
          // a land not yet woven in: veiled in its haze
          if (w.hazeAt?.(x, y)) {
            ctx.fillStyle = 'rgba(226,232,240,0.55)';
            ctx.fillRect(bx, by, B, B);
            continue;
          }
          const d = dangerOf(w.bandAt(x, y), lvl);
          if (!d) continue;
          ctx.fillStyle = tint[d];
          ctx.fillRect(bx, by, B, B);
        }
    } else {
      const img = ctx.createImageData(MINI_WIN, MINI_WIN);
      for (let y = 0; y < MINI_WIN; y++)
        for (let x = 0; x < MINI_WIN; x++) {
          const i = (y * MINI_WIN + x) * 4;
          img.data[i + 3] = 255;
          if (!(w.ready?.(x0 + x, y0 + y) ?? true)) continue;
          const t = w.tile(x0 + x, y0 + y);
          const n = parseInt((TILE_COLORS[t] ?? '#000').slice(1), 16);
          img.data[i] = (n >> 16) & 255;
          img.data[i + 1] = (n >> 8) & 255;
          img.data[i + 2] = n & 255;
        }
      ctx.putImageData(img, 0, 0);
    }
    this.miniWin = { c, x0, y0, rev };
    return this.miniWin;
  }

  private binDecor() {
    const rev = this.g.world.layoutRev ?? 0;
    if (rev !== this.decorRev) ((this.decorRev = rev), this.decorBins.clear());
    if (this.decorBins.size) return;
    const add = (x: number, y: number, kind: string, draw: () => void, v?: number) => {
      const k = Math.floor(y / CHUNK) * 1000 + Math.floor(x / CHUNK);
      let b = this.decorBins.get(k);
      if (!b) this.decorBins.set(k, (b = []));
      b.push({ x, y, draw, kind, v });
    };
    const bare = KILN_OPEN && !this.g.delve ? this.cutGround() : null;
    for (const d of this.g.world.decor) {
      if (bare?.has(`${d.x},${d.y}`) && (d.kind === 'bush' || d.kind === 'reed' || d.kind === 'flower')) continue;
      // (a signpost steps off a cut's ground)
      const [x, y] = bare && d.kind === 'signpost' ? postSpot(this.g.world, d.x, d.y) : [d.x, d.y];
      add(x, y, d.kind, () => {}, d.v);
    }
  }

  /** Whether a plain boulder lies on a tile. */
  private rockAt(x: number, y: number): boolean {
    return !!this.decorBins.get(Math.floor(y / CHUNK) * 1000 + Math.floor(x / CHUNK))?.some((d) => d.x === x && d.y === y && d.kind === 'rock');
  }

  /** Kilncraft: the tiles the clay cuts keep bare; the solo map's grass tufts are taken off them too. */
  private cutGround(): Set<string> {
    const w = this.g.world;
    const solo = this.three && soloMap(w);
    const tufts = solo && tuftMask(solo);
    const bare = new Set<string>();
    for (const n of w.nodes) {
      const cut = clayCut(w, n);
      if (cut) cutTiles(cut, (x, y) => (bare.add(`${x},${y}`), tufts && (tufts[y * w.mapW + x] = 0)));
    }
    return bare;
  }

  // ------------------------------------------------------------- frame
  /** The 3D view's graphics started ahead of it. */
  static ahead() {
    if (!/[?&]2d\b/.test(location.search)) World3D.ahead();
  }
  /** The first frame's making a piece at a time, behind the loading bar (World3D.prepare; `bar` false: another world's, in play); the classic view spreads its own. */
  *prepare(bar = true): Generator<true | void> {
    this.syncWorld();
    this.binDecor();
    this.residents.update(this.g, 0);
    yield;
    if (!this.three) return;
    this.three.marks = this.residents.marks;
    yield* this.three.prepare(this.camX, this.camY, this.zoom, bar);
    if (!bar) return;
    // the frame is laid out, each thing of it drawn by itself, then `render` draws it as a whole
    yield;
    this.three.hold = true;
    try {
      this.render(0);
    } finally {
      this.three.hold = false;
    }
    yield;
    yield* this.three.firstDraws();
  }
  /** Waits (yielding true) until the picture just drawn is on the screen's way: the graphics card is done with it. */
  *settle(): Generator<true> {
    if (this.three) yield* this.three.settle();
  }

  /** Another world on its way (the stair, up or down), and which. */
  private making: { world: GameWorld; steps: Generator<true | void> } | null = null;
  /** Makes another world's town and ground a few milliseconds a frame; true while the last picture is to stay up for it. */
  private changing(): boolean {
    const { world, p } = this.g;
    if (this.making?.world !== world) {
      this.making = this.three?.elsewhere ? { world, steps: this.prepare(false) } : null;
      // (the view cuts to where one arrives: a glide there from the other map's place would cross ground nobody made)
      if (this.making) ((this.camX = p.x), (this.camY = p.y));
    }
    if (!this.making) return false;
    const t0 = performance.now();
    while (performance.now() - t0 < 8) {
      const r = this.making.steps.next();
      if (r.done) return (this.making = null), false;
      if (r.value) break;
    }
    return true;
  }

  render(dt: number) {
    const g = this.g;
    const ctx = this.ctx;
    this.shades.length = this.marks.length = 0; // (a frame that threw midway never flushed its own)
    this.t += dt;
    figureFrame(this.t);
    const wind = this.windOverride ?? windAt(this.t);
    this.flap += dt * (1.2 + 2.6 * wind);
    if (this.three) this.three.windOverride = this.windOverride;
    this.frameDt = dt;
    this.calm = !!this.reducedMotion && this.reducedMotion.matches;
    if (this.three) this.three.calm = this.calm;
    this.farZo += (zoomOut(this.zoom) - this.farZo) * Math.min(1, dt * 6);
    this.syncWorld();
    this.binDecor();
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    // camera follows the player smoothly (a chunked realm cuts to a far jump: a glide would make every chunk between)
    if (!soloMap(g.world) && Math.abs(g.p.x - this.camX) + Math.abs(g.p.y - this.camY) > 48) ((this.camX = g.p.x), (this.camY = g.p.y));
    this.camX += (g.p.x - this.camX) * Math.min(1, dt * 10);
    this.camY += (g.p.y - this.camY) * Math.min(1, dt * 10);
    if (this.changing()) return;
    let shx = 0;
    let shy = 0;
    if (this.shake > 0) {
      this.shake -= dt;
      shx = (Math.random() - 0.5) * 4;
      shy = (Math.random() - 0.5) * 4;
    }
    const s = this.scale;
    const three = this.three;
    const day = g.delve ? null : daylight(this.dayOverride ?? dayPhase(g.wallClock()));
    if (day) {
      const low = edgeOfDay(day), wild = this.wildShare(dt), snow = this.snowShare(dt);
      if (three) overSnow(day, snow);
      overWild(day, wild, low, snow, this.paleK);
    }
    this.night = day?.night ?? 0;
    this.fullMoon = !g.delve && (this.moonOverride ?? isFullMoon(g.wallClock()));
    this.residents.update(g, this.t, this.calm);
    this.waysiders.watching = !!g.chunked && sackRun(g) !== null;
    this.waysiders.update(g);
    if (three) (three.day = day), (three.marks = this.residents.marks);
    this.glows.length = 0;
    // a frame that threw may have left the context mid-save: start clean
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    if (three) {
      // the camera shakes instead of the overlay
      three.begin(dt, this.camX - shx / s, this.camY - shy / s, this.zoom, !!g.delve);
      shx = shy = 0;
      ctx.clearRect(0, 0, cw, ch);
    } else {
      ctx.fillStyle = '#0d1a2a';
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.save();
    ctx.translate(shx, shy);
    const [wx0, wy0, wx1, wy1] = three ? three.viewBounds() : [...this.groundPoint(0, 0), ...this.groundPoint(cw, ch)];
    const cx0 = Math.max(0, Math.floor(wx0 / CHUNK));
    const cy0 = Math.max(0, Math.floor(wy0 / CHUNK));
    const cx1 = Math.min(Math.ceil(g.world.mapW / CHUNK) - 1, Math.floor(wx1 / CHUNK));
    const cy1 = Math.min(Math.ceil(g.world.mapH / CHUNK) - 1, Math.floor(wy1 / CHUNK));
    const inView = (x: number, y: number, pad = 2) => x > wx0 - pad && x < wx1 + pad && y > wy0 - pad && y < wy1 + pad + 1;
    // a chunked realm with its chunk stream (R1.6): its chunks come off the frame, and stand in until they are here
    const streamed = !soloMap(g.world) && !!this.realmTiles;
    this.readyMemo.id = -1;
    if (streamed && !g.delve) this.pumpRealm(dt, wx0, wy0, wx1, wy1);
    if (three) three.ensureTerrain(wx0, wy0, wx1, wy1);
    else if (!streamed)
      for (let cy = cy0; cy <= cy1; cy++)
        for (let cx = cx0; cx <= cx1; cx++) {
          const [sx, sy] = this.worldToScreen(cx * CHUNK, cy * CHUNK);
          ctx.drawImage(this.chunk(cx, cy), Math.floor(sx), Math.floor(sy), Math.ceil(CHUNK * s) + 1, Math.ceil(CHUNK * s) + 1);
        }
    else this.streamTerrain2d(cx0, cy0, cx1, cy1);
    // animated water sparkles (the 3D water has its own)
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    if (!three) for (let y = Math.floor(wy0); y <= wy1; y++)
      for (let x = Math.floor(wx0); x <= wx1; x++) {
        if (streamed && !this.tileReady(x, y)) continue;
        const t = g.world.tile(x, y);
        if (t !== T.WATER && t !== T.DEEP && t !== T.LAVA) continue;
        const h = hash2(x, y, 11);
        const phase = (this.t * 0.6 + h * 10) % 3;
        if (phase < 0.6) {
          const [sx, sy] = this.worldToScreen(x + h, y + ((h * 7) % 1));
          ctx.fillStyle = t === T.LAVA ? 'rgba(255,220,80,0.7)' : 'rgba(255,255,255,0.35)';
          ctx.fillRect(sx, sy, s * 0.25 * (1 - phase / 0.6) + 2, 2);
        }
      }

    if (!three && day?.low) this.lowTint(day, cw, ch);

    // ground marks (3D: painted on the ground, under feet and behind walls)
    // rift glow on the ground
    if (g.s.rift.active && !g.delve)
      this.onGround((ctx, s) => {
        const [rx, ry] = this.worldToScreen(g.s.rift.x, g.s.rift.y);
        const rad = s * (3 + Math.sin(this.t * 3) * 0.3);
        const grd = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
        grd.addColorStop(0, 'rgba(255,79,216,0.45)');
        grd.addColorStop(1, 'rgba(255,79,216,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
      });
    // target ring
    if (g.action?.type === 'attack' && !g.action.monster.dead) {
      const m = g.action.monster;
      this.onGround((ctx, s) => {
        const [mx, my] = this.worldToScreen(m.x, m.y);
        ctx.strokeStyle = 'rgba(255,80,80,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(mx, my, s * 0.45 * m.size, s * 0.2 * m.size, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
    }
    // destination marker
    if (g.path.length) {
      const [px, py] = g.path[g.path.length - 1];
      this.onGround((ctx, s) => {
        const [sx, sy] = this.worldToScreen(px + 0.5, py + 0.5);
        ctx.strokeStyle = 'rgba(255,230,120,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy, s * 0.25, s * 0.12, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    // onboarding: a soft ring under the current goal's target
    const gm = this.updateGoalMarker(dt);
    // (a whole land has no spot to ring: its marker is the edge arrow alone)
    if (gm && gm.kind !== 'zone') this.onGround((ctx, s) => this.goalRing(ctx, s, gm));
    // the Hollow Stair's stairwells and pools of light (its standing props join the y-sorted drawables below)
    if (delveAnchors(g).some(([x, y]) => inView(x, y))) this.onGround((ctx, s) => delveGround(g, ctx, (x, y) => this.worldToScreen(x, y), s, this.t, !three, inView));
    // Monsters 5.0: leap marks and embers (under feet, before anything stands on them)
    const hz = hazardMonsters(g);
    if (hz.length) this.hazardGround(hz, inView);
    // a yoked pair walking apart: the lane its chain will sweep, once for the two of them
    this.pairs.clear();
    for (const m of g.monsters) if (m.chain && !m.dead && chainWindup(g.now, m) >= 0 && this.firstOfPair(m)) this.chainGround(m, inView);
    this.pairs.clear();
    // the wild between the towns: a pilferer's hole or two, for as long as it lives (not a hazard: nothing in the game asks after it)
    for (const m of g.monsters) {
      if (!m.den || m.dead) continue;
      if (inView(m.den[0], m.den[1])) this.denGround(m.den, inView);
      if (m.den2 && inView(m.den2[0], m.den2[1])) this.denGround(m.den2, inView);
    }
    // Caravans 2: an ambush telegraphed ahead of the trade caravan (the brush stirs where its raiders will rise)
    const cvt = g.delve ? null : caravanTelegraph(g);
    if (cvt)
      this.onGround((gc, gs) =>
        drawCaravanGround(gc, (x, y) => this.worldToScreen(x, y), (x, y, sy, r) => (this.decalMode ? this.groundRy(x, y, sy, r) : gs * r * 0.46), gs, cvt, this.t, AMBUSH_COLOR, Math.max(1, Math.min(1.7, 2.5 / this.zoom))),
      );
    // road camps: scorched ground under their fires, bedrolls round the lit ones (game/roadcamps.ts)
    if (!g.delve) roadCampMarks(g, (x, y) => this.worldToScreen(x, y), inView, (f) => this.onGround(f), this.markNight);
    // Quests Q4: a hidden thing the player's quest step looks for: dark, bubbling mud (and the chest in it once it shows)
    const hid = hiddenSites(g).filter((h) => inView(h.x, h.y));
    for (const h of hid) this.onGround((gc, gs) => (h.id === 'dg_flagstone' ? this.flagstoneGround(gc, gs, h.x + 0.5, h.y + 0.5) : this.hiddenGround(gc, gs, h.x + 0.5, h.y + 0.3)));
    // the Keeping Pool: the black water under its frame
    if (!g.delve) for (const p of g.world.places ?? []) if (placeDef(p)?.kind === 'pool' && inView(p.x, p.y)) this.onGround((gc, gs) => this.poolGround(gc, gs, p));

    if (g.chunked && !g.delve) this.sackRing(inView);
    // Kilncraft: the clay cuts beside the shoals
    if (KILN_OPEN && !g.delve) for (const n of g.world.nodes) if (n.def.skill === 'fishing' && inView(n.x, n.y)) this.clayMark(n);

    this.hoverPick();
    // the player's feet part the grass first; adventurers close by take the remaining slots as they are drawn
    if (three && !g.delve) three.parting(g.p.x, g.p.y);
    if (three) three.season = seasonAt(g.now).idx;
    // a station under the cursor: a soft ring traced on the ground around its house (the click walks there and opens it)
    const hs = !g.delve && this.pick.kind === 'friend' && this.hot && 'bx' in this.hot ? (this.hot as Station) : null;
    if (hs) this.onGround((ctx, s) => this.stationRing(ctx, s, hs));
    // ground loot (its names are laid out and painted after everything that stands: layDropNames, paintDropNames)
    this.dropN = this.dropsNamed = this.nameN = 0;
    const naming = this.zoom > 1.5, onName = this.hover?.named ?? null, namePx = Math.round(9 + this.zoom * 1.5);
    if (namePx !== this.namePx) (this.nameWide.clear(), (this.namePx = namePx), (this.nameFont = `${namePx}px 'Cut Line', sans-serif`));
    for (const l of g.loot) {
      if (l.x < wx0 - 1 || l.x > wx1 + 1 || l.y < wy0 - 1 || l.y > wy1 + 1) continue;
      const [sx, sy] = this.worldToScreen(l.x, l.y);
      let color = '#ffd700';
      let rarity = -1;
      if (l.entry?.kind === 'item') {
        rarity = l.entry.item.rarity;
        color = itemColor(l.entry.item);
      } else if (l.entry?.kind === 'mat') color = MAT[l.entry.id].color;
      if (rarity >= 2 && three) {
        // loot beam: a shaft of light in 3D, and a pool of its colour on the ground
        const pulse = 0.68 + Math.sin(this.t * 4 + l.x) * 0.12;
        three.beam(l.x, l.y + 0.3, color, pulse, 2 + rarity * 0.4);
        three.lightPool(l.x, l.y + 0.3, 1.4, 1.12, pulse, this.tintDisc(WHITE), color);
      } else if (rarity >= 2) {
        // loot beam
        const grd = ctx.createLinearGradient(sx, sy - s * 3, sx, sy);
        grd.addColorStop(0, 'rgba(0,0,0,0)');
        grd.addColorStop(1, color);
        ctx.globalAlpha = 0.35 + Math.sin(this.t * 4) * 0.1;
        ctx.fillStyle = grd;
        ctx.fillRect(sx - s * 0.08, sy - s * 3, s * 0.16, s * 3);
        ctx.globalAlpha = 1;
      } else if (rarity === 1) {
        // the picture wears the thing's own colours, not its rarity's: a small pool of green says uncommon
        if (three) three.lightPool(l.x, l.y + 0.3, 0.9, 0.75, 0.85, this.tintDisc(WHITE), color);
        else ctx.drawImage(this.tintDisc(color), sx - s * 0.45, sy - s * 0.2, s * 0.9, s * 0.6);
      }
      // the room its picture takes on screen: the names keep off it
      let px = sx, hw = s * 0.22, top = sy - s * 0.15, foot = sy + s * 0.15;
      if (!l.entry && l.gold) {
        ctx.fillStyle = '#ffd700';
        ctx.beginPath();
        ctx.arc(sx, sy, s * 0.1, 0, Math.PI * 2);
        ctx.arc(sx + s * 0.12, sy + s * 0.04, s * 0.08, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // the thing itself (dropsprite.ts); the bag only for what has no picture
        const { spr, k } = dropPicture(l)!;
        if (three) {
          // (on a name, the drop named lights up, whichever of the heap the ground there would pick)
          this.hl = !onName ? this.hlFor(l) : l === onName && this.hot ? this.hlFor(this.hot) : 0;
          this.drawSprite(spr, l.x, l.y + DROP_FORE, k);
          this.hl = 0;
          if (naming) {
            const [bx, by] = this.worldToScreen(l.x, l.y + DROP_FORE);
            ((px = bx), (hw = (spr.width * k * s) / (2 * TS)), (foot = by), (top = this.worldToScreen(l.x, l.y + DROP_FORE, (spr.height * k) / TS)[1]));
          }
        } else {
          const bw = spr.width * this.zoom * k, bh = spr.height * this.zoom * k;
          ctx.drawImage(spr, sx - bw / 2, sy - bh / 2, bw, bh);
          ((hw = bw / 2), (top = sy - bh / 2), (foot = sy + bh / 2));
        }
      }
      if (naming) {
        const p = (this.dropSpots[this.dropN] ??= { x0: 0, y0: 0, x1: 0, y1: 0, nx: 0, ny: 0, w: 0, rarity: 0, hovered: false });
        ((p.x0 = px - hw), (p.x1 = px + hw), (p.y0 = top), (p.y1 = foot), (p.nx = sx), (p.ny = sy - s * 0.75), (p.rarity = rarity));
        p.w = rarity >= 1 && l.entry?.kind === 'item' ? this.nameWidth(l.entry.item.name) : 0;
        p.hovered = onName ? l === onName : l === this.hot;
        if (p.w) this.dropsNamed++;
        this.dropLoot[this.dropN++] = l;
      }
    }

    // ---- y-sorted drawables
    type D = { y: number; f: () => void };
    const list: D[] = [];
    // decor
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const b = this.decorBins.get(cy * 1000 + cx);
        if (!b) continue;
        for (const d of b) list.push((d.item ??= this.decorItem(d)));
      }
    if (KILN_OPEN && !g.delve) for (const n of g.world.nodes) if (n.def.skill === 'fishing' && inView(n.x, n.y)) this.clayClods(n, list);
    for (const n of g.world.nodes) {
      if (!inView(n.x, n.y)) continue;
      list.push({ y: n.y + 0.95, f: () => this.drawNode(n) });
    }
    for (const d of fieldDrawables(g, (spr, x, y) => this.drawSprite(spr, x, y))) list.push(d);
    for (const d of croftDrawables(g, this.croftHost, inView)) list.push(d);
    for (const d of roadCampDrawables(g, this.croftHost, inView, (text, x, y, col) => this.badge(text, x, y, col))) list.push(d);
    for (const draw of [drawSeasonWork, drawRaising]) for (const d of draw(g, this.croftHost, inView, (text, x, y, col) => this.badge(text, x, y, col))) list.push(d);
    for (const d of warrenDrawables(g, inView, (spr, x, y) => this.drawWarrenPart(spr, x, y), (text, x, y, col) => this.badge(text, x, y, col))) list.push(d);
    if (!g.delve)
      for (const site of workSites(g.world)) {
        if (!inView(site.x, site.y)) continue;
        list.push({ y: site.y + 0.9, f: () => this.drawWork(site.id, site.x, site.y) });
      }
    for (const h of hid) if (hiddenShows(g, HIDDEN_DEF[h.id])) list.push({ y: h.y + 0.45, f: () => this.drawHidden(h) });
    for (const d of campDrawables(g, inView, (spr, x, y) => this.drawSprite(spr, x, y, 1, 1, undefined, THIN), (text, x, y, col) => this.badge(text, x, y, col), this.t)) list.push(d);
    this.restless.begin();
    for (const m of g.monsters) {
      if (m.dead || !inView(m.x, m.y)) continue;
      list.push({ y: m.y, f: () => this.drawMonster(m) });
      if (isRestless(m)) this.restless.see(m, g.p.x, g.p.y);
    }
    this.restless.end();
    // Monsters 5.1: boulders rolling down their lanes stand in the world on their own
    for (const m of hz) {
      const L0 = m.hurl;
      if (!L0 || g.now < L0.off) continue;
      // (Monsters 5.2: an elite's split boulder rolls down both its lanes)
      for (const L of L0.twin ? [L0, L0.twin] : [L0]) {
        if (L.at >= L.len) continue;
        const bx = L.x0 + L.ux * L.at;
        const by = L.y0 + L.uy * L.at;
        if (inView(bx, by)) list.push({ y: by + 0.01, f: () => this.drawBoulder(m, 0, L) });
      }
    }
    // Realm 2.0, land G: a war banner, held high as its bearer rears back, flung to its spot, then standing there
    for (const m of hz) {
      const B = m.banner;
      if (!B || !inView(B.x, B.y)) continue;
      const u = bannerFlight(plantWindup(g.now, m));
      const x = u < 1 ? (m.x + BANNER_GRIP * m.size * (m.face < 0 ? -1 : 1)) * (1 - u) + B.x * u : B.x;
      const y = u < 1 ? m.y * (1 - u) + B.y * u : B.y;
      const lift = u < 1 ? 0.3 * m.size * (1 - u) + 3 * u * (1 - u) : 0;
      list.push({ y: y + 0.01, f: () => this.drawSprite(bannerSprite(Math.floor(this.t * 4 + m.id), false, m.accent, BANNER_SOOT), x, y + 0.05, BANNER_SCALE, 1, this.bannerTint.setScalar(1.25 + 1.1 * this.night), THIN, lift) });
    }
    const cv = g.delve ? null : activeCaravan(g);
    if (cv && inView(cv.x, cv.y)) this.caravanDrawables(cv, list);
    // Keep the two rosters exclusive. An unbraced else here binds to the visibility test.
    if (!g.delve) {
      for (const a of g.s.agents) if (a.online && inView(a.x, a.y)) list.push({ y: a.y, f: () => this.drawAgent(a) });
      for (const a of othersOf(g)) if (inView(a.x, a.y)) list.push({ y: a.y, f: () => this.drawAgent(a) });
    } else {
      for (const al of delveAllies(g)) {
        const a = g.sim.byId(al.id);
        if (a && !al.down && inView(al.x, al.y)) list.push({ y: al.y, f: () => this.drawAgent(a, al) });
      }
    }
    for (const d of delveProps(g, this.t, this.propHost, inView)) list.push(d);
    this.residents.supper.drawables(list, this.croftHost, this.propHost, inView);
    if (!g.delve) {
      // (dusk to dawn, and all day in winter)
      const lit = this.night > 0.25 || seasonAt(g.now).def.id === 'winter';
      this.pastimes.frame(this.t, lit, this.residents.supper.out, this.calm);
      this.meetingFires.drawables(list, g, this.croftHost, lit, this.residents.supper.out, inView);
    }
    for (const r of this.residents.list) if (r.out && inView(r.x, r.y)) list.push({ y: r.y, f: () => this.drawResident(r) });
    if (!g.delve) this.waysiders.drawables(list, this.croftHost, inView, this.drawWayside);
    if (!three) this.townDrawables(list, wx0, wy0, wx1, wy1);
    this.fallen(list, inView);
    list.push({ y: g.p.y, f: () => this.drawPlayer() });
    list.sort((a, b) => a.y - b.y);
    if (three && telegraphs(g).length) this.onGround((gc, gs) => drawWorldBossGround(g, gc, (x, y) => this.worldToScreen(x, y), gs));
    else if (!three) drawWorldBossGround(g, ctx, (x, y) => this.worldToScreen(x, y), s);
    if (three && currentGathering(g.s) && !g.delve) this.onGround((gc, gs) => drawGatheringGround(g, gc, (x, y) => this.worldToScreen(x, y), gs));
    else if (!three) drawGatheringGround(g, ctx, (x, y) => this.worldToScreen(x, y), s);
    this.labels.length = 0;
    this.badgeRoom.length = 0;
    this.labelStats.queued = this.labelStats.tests = this.labelStats.drawn = this.labelStats.plain = 0;
    this.inTown = !g.delve && !!g.world.towns && !!townUnder(g.world.towns, g.p.x, g.p.y);
    // (the starter town of a solo world is as crowded: the same rules for its people's names)
    this.nameTown = this.inTown || (!g.delve && !g.world.towns && g.world.inTown(Math.floor(g.p.x), Math.floor(g.p.y)));
    this.crowdN = 0;
    this.reach = crowdReach(this.crowdEased);
    this.viewHW = cw / (2 * this.scale);
    this.viewHH = ch / (2 * this.scale);
    this.footing();
    for (const d of list) d.f();
    if (!three && day && day.night > 0.01) {
      this.nightTint(day, cw, ch);
      this.litWindows(windowGlow(day.night), wx0, wy0, wx1, wy1);
    }
    if (!three) {
      const se = seasonAt(g.now).idx;
      this.rain2d(dt, se, !!g.delve, wind, day?.night ?? 0, cw, ch);
      this.snow2d(dt, se, !!g.delve, wind, day?.night ?? 0, cw, ch);
    }
    this.flushGlows();
    if (KILN_OPEN) this.kilnFire(cw, ch);
    this.standing();
    this.townNames(cw, ch);
    this.stationNames(cw, ch);
    this.layDropNames(cw, ch);
    this.flushLabels(dt);
    this.flushScrolls();
    // what a resident says aloud, over the plates already placed
    this.speech.draw(ctx, g, this.residents, this.placed, this, !!this.reducedMotion && this.reducedMotion.matches);
    this.waysideSpeech(cw, ch);
    delveLabels(g, ctx, (x, y, h) => this.worldToScreen(x, y, h), s, inView);
    if (g.delve) drawDelveDark(g, ctx, (x, y) => this.worldToScreen(x, y), s, this.t, cw, ch);

    // projectiles (their path rides PROJ_LIFT tiles up the 2D screen: in 3D that is a height over the ground below,
    // a bolt or a spit trails sparks and lights the ground under it, an arrow flies as a thin voxel shaft)
    for (const p of g.projectiles) {
      const k = p.t / p.dur;
      const x = p.x + (p.tx - p.x) * k;
      const y = p.y + (p.ty - p.y) * k;
      const lift = three ? PROJ_LIFT : 0;
      const [sx, sy] = this.worldToScreen(x, y + lift, lift);
      if (p.kind === 'arrow') {
        // a little arrow turned along its flight: in 3D a thin voxel shaft, its middle on the path
        const spr = this.flyingArrow(p.color);
        const yaw = flightYaw(p.x, p.y, p.tx, p.ty);
        if (three) three.turned(spr, x, y + lift, lift - ARROW_MID, yaw, 1, ARROW_THIN, undefined, ARROW_VOX);
        else {
          const z = this.zoom;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(yaw);
          ctx.drawImage(spr, (-spr.width * z) / 2, (-spr.height * z) / 2, spr.width * z, spr.height * z);
          ctx.restore();
        }
        continue;
      }
      if (three) {
        if (three.quality >= 1 && Math.random() < dt * 50) three.burst(x, y + lift, lift, [p.color, '#ffffff'], PROJ_TRAIL, true, false);
        three.lightPool(x, y + lift, 1.2, 0.96, 0.6, this.tintDisc(WHITE), p.color);
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, s * (p.kind === 'bolt' ? 0.14 : 0.1), 0, Math.PI * 2);
      ctx.fill();
    }
    // effects (in 3D, bursts become voxel particles once, when they appear)
    for (const f of g.fx) {
      if (this.three) {
        const fresh = !this.fxSeen.has(f);
        if (fresh) {
          this.fxSeen.add(f);
          this.burst3d(f.kind, f.x, f.y, f.tag);
        }
        if (this.behaviorFx3d(f, fresh, inView(f.x, f.y))) continue;
        if (f.kind === 'death' || f.kind === 'levelup' || f.kind === 'chip' || f.kind === 'dig' || f.kind === 'crit' || f.kind === 'crumble' || f.kind === 'shatter' || f.kind === 'stonedust') continue;
        // rings that run along the ground are ground marks: feet and walls cover them
        if (f.kind === 'sweep' || f.kind === 'quake' || f.kind === 'puff') {
          this.onGround(() => this.drawFx(f.kind, f.x, f.y, f.t, f.tag));
          continue;
        }
      }
      this.drawFx(f.kind, f.x, f.y, f.t, f.tag);
    }
    // floaters (outlined texts copied from the name-tag atlas)
    for (const f of g.floaters) {
      const [sx, sy] = this.worldToScreen(f.x, f.y - f.t * 1.2);
      ctx.globalAlpha = Math.max(0, 1 - f.t / 1.2);
      const px = f.small ? Math.round(10 + this.zoom * 1.2) : Math.round((f.big ? 16 : 12) + this.zoom * 1.5);
      if (f.small) ctx.globalAlpha *= 0.85;
      // (a wound or a cure starts over the hero's name, never on it)
      const lift = f.color === '#ff5555' || f.color === '#5dff7a' ? px * 1.7 + this.crown(this) * this.scale : 0;
      this.outlinedText(f.small ? `${px}px 'Cut Line', sans-serif` : `bold ${px}px 'Cut Line', sans-serif`, px, f.color, f.text, sx, sy - lift, 'rgba(0,0,0,0.85)', undefined, true);
    }
    ctx.globalAlpha = 1;
    // (in a drawn town the pointer goes over the service names, below)
    if (gm && !this.inTown) this.goalPointer(gm, cw, ch);
    if (g.chunked) this.realmMarks(cw, ch);
    this.guildBanners();
    // the stations' names, laid out before the people's (townNames, stationNames)
    this.drawTownNames();
    if (gm && this.inTown) this.goalPointer(gm, cw, ch);
    // the drops' names over all of these: what a click takes is what is seen on top
    this.paintDropNames();
    ctx.restore();

    // hover badge for trapping warrens (the cursor is set by hoverPick, only when it changes)
    if (this.hover && !g.delve && this.pick.kind === 'gather') {
      const wr = g.world.warrenAt?.get(g.world.idx(Math.floor(this.hover.wx), Math.floor(this.hover.wy)));
      if (wr && wr === this.hot) {
        const t = TRAP_TIER[wr.tier];
        const s = snareAt(g, wr.i);
        const now = Date.now();
        let line = `Lv ${t.level} · click to set a snare`;
        if (g.level('trapping') < t.level) line = `Needs Trapping ${t.level}`;
        if (s) {
          const cm = catchMul(g, wr.x, wr.y);
          const n = snareCatches(s, t, now, cm);
          const nx = snareNext(s, t, now, cm);
          const nm = s.k ? MAT[s.k].name : 'Your snare';
          line = n > 0 ? `${nm}: ${n} catch${n > 1 ? 'es' : ''}${nx ? ` · next in ${Math.ceil(nx / 60)}m` : ' · full'} · click to collect` : `${nm}: next catch in ${Math.ceil(nx / 60)}m · click to lift`;
        }
        this.badge(t.name, wr.x + 0.5, wr.y - 0.7, '#e8d8a8');
        this.badge(line, wr.x + 0.5, wr.y - 0.25, '#cfc6b0');
        // what the player knows of this kind of warren (Gathering 3), at its foot like a gathering node's
        const lb = g.level('trapping') >= t.level ? kindLoreBadge(g, warrenLore(wr.tier)) : null;
        if (lb) this.badge(lb, wr.x + 0.5, wr.y + 1.3, '#e0d4a8');
        const rl = raidLabel(g, wr.i);
        if (rl) this.badge(`${rl} · drive them off for the spoils`, wr.x + 0.5, wr.y - 1.15, RAID_COLOR);
      }
    }
    // a hovered gathering node: what the player knows of its kind (Gathering 2), on the ground at its foot
    if (this.hover && !g.delve && this.pick.kind === 'gather' && this.hot) {
      const nd = g.world.nodeOn(Math.floor(this.hover.wx), Math.floor(this.hover.wy));
      const line = nd && nd === this.hot ? loreBadge(g, nd.def) : null;
      if (line) this.badge(line, nd!.x + 0.5, nd!.y + 1.3, '#e0d4a8');
    }
    // a drawn town's door or fingerpost under the cursor: what a click would open (townpick.ts)
    if (this.hover && this.pick.label) this.badge(this.pick.label, this.pick.lx, this.pick.ly, '#cfe0ff');
    else if (this.word && !this.hot) this.badge(this.word.text, this.word.x, this.word.y, '#cfe0ff');
    // a hovered adventurer: what they are up to, under their feet (their name is already above them)
    if (this.pick.kind === 'ally' && this.hot) {
      const a = this.hot as AgentState;
      this.badge(`${activityText(g, a)} · click for their profile`, a.x, a.y + 0.62, '#cfe8d8');
    }
    // a hovered monster with a trick of its own: how to read it, under its feet (Monsters 7; not while it hides)
    if (this.pick.kind === 'foe' && this.hot) {
      const m = this.hot as Monster;
      const hint = m.half ? HALF_HINT : m.def.behavior && !m.boss ? BEHAVIOR_HINTS[m.def.behavior] : undefined;
      if (hint && !m.dead && !m.lurk && !burrowed(m) && !unstirred(m)) {
        this.badge(hint, m.x, m.y + 0.62, '#e8c8b8');
      }
      // the hunter's notes on its kind (not met: what the realm says of it)
      const notes = m.dead || m.lurk || burrowed(m) || unstirred(m) ? '' : beastBadge(g, m);
      if (notes) this.badge(notes, m.x, m.y + (hint ? 1.07 : 0.62), '#b8b0a0');
    }
    this.placeOverlays(inView);
    // old-realm ruins: searchable once a realm day
    if (this.hover && !g.delve && this.pick.kind === 'gather' && this.hot && (g.world.ruins ?? []).includes(this.hot as LandmarkSite)) {
      const site = this.hot as LandmarkSite;
      const i = g.world.ruins.indexOf(site);
      const by = ruinSearched(g, i) ? g.s.ruins?.by?.[ruinKey(site, i)] : undefined;
      const line = ruinSearched(g, i) ? `${by ? `Picked over by ${by}` : 'Searched today'} · new finds in ${Math.ceil(untilNextDay(g.now) / 3600)}h` : 'Click to search (once a day)';
      this.badge('Old-realm ruins', site.x + 0.5, site.y - 1.6, '#e8d8a8');
      this.badge(line, site.x + 0.5, site.y - 1.15, ruinSearched(g, i) ? '#a8a090' : '#cfc6b0');
    }
    // a Greenwood place: its name and what a click would do
    const under = this.hover && !g.delve && this.pick.kind === 'gather' && this.hot && (g.world.places ?? []).includes(this.hot as PlaceSite) ? (this.hot as PlaceSite) : null;
    if (under && under.id !== this.placeRead) this.placePlate(under);
    // the nearest first land says its name and its line with no mouse on it, on every device
    const near = g.chunked ? landNear(g) : null;
    if (near && near !== under && near.id !== this.placeRead) this.placePlate(near);
    // a red rag on a stake says what lives past it, likewise
    const rag = g.delve ? null : ragNear(g);
    if (rag) {
      const px = Math.round(9 + this.zoom * 1.2); // (a row above the line, in pixels: 3D's low tilt would lay one on the other)
      this.badge(rag.title, rag.x + 0.5, rag.y - 0.5, '#ff9a86', 1, -Math.ceil(px * 1.3) - 1);
      this.badge(rag.line, rag.x + 0.5, rag.y - 0.5, '#cfc6b0');
    }
    if (hid.length) this.hiddenMarks(hid);
    // Quests Q4: a hidden thing under the cursor: dark mud out of its hours, then itself
    if (this.hover && this.pick.kind === 'gather' && this.hot && (g.world.hidden ?? []).includes(this.hot as HiddenSite)) {
      const h = this.hot as HiddenSite;
      const [title, line] = hiddenBadge(g, h);
      // (above the chest, over the lantern's pole: the chest itself stays in sight)
      this.badge(title, h.x + 0.5, h.y - 1.05, '#e8d8a8');
      this.badge(line, h.x + 0.5, h.y - 0.6, '#cfc6b0');
    }
    // a lit road camp's fire: campfire barter with the campers
    if (this.hover && !g.delve && this.pick.kind === 'gather' && this.hot && roadCamps(g).includes(this.hot as RoadCamp)) {
      const c = this.hot as RoadCamp;
      this.badge('Campfire', c.x, c.y - 1.3, '#ffc27a');
      this.badge('Click to barter with the campers', c.x, c.y - 0.85, '#cfc6b0');
    }
    // the standing stones under the cursor tell of the moon
    if (this.hover && !g.delve && !this.pick.kind) {
      const ring = ringAt(g, this.hover.wx, this.hover.wy);
      if (ring) {
        this.badge('Standing stones', ring.x + 0.5, ring.y - 3.2, '#e8d8a8');
        this.badge(moonLine(g.wallClock()), ring.x + 0.5, ring.y - 2.75, isFullMoonNight(g.wallClock()) ? '#cfe6ff' : '#cfc6b0');
      }
    }
    // a signpost under the cursor names its ways: back to town, and out to the next zone (a chunked realm's signposts
    // wear their own plates: realmMarks)
    if (this.hover && !g.delve && !this.pick.kind && !g.chunked) {
      const tx = Math.floor(this.hover.wx);
      const ty = Math.floor(this.hover.wy + 0.4);
      for (const [ox, oy] of SIGN_PICK)
        if (signpostAt(g.world, tx + ox, ty + oy, postSpot)) {
          const [home, out] = signpostWays(g.world, tx + ox, ty + oy);
          this.badge(home, tx + ox + 0.5, ty + oy - 0.75, '#e8d8a8');
          this.badge(out, tx + ox + 0.5, ty + oy - 0.3, '#cfc6b0');
          break;
        }
    }
    // vignette
    const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.45, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, cw, ch);
    this.flushShades();
    this.flushGround();
    three?.end();
    for (const spr of sweepFigures()) three?.forget(spr);
    for (let spr = sweepHung(); spr; spr = sweepHung()) three?.forget(spr);
    // low health: a slow red heartbeat creeping in from the screen edges (eased in, never a hard flash)
    const hpPct = Math.max(0, g.p.hp / g.stats.maxHp);
    this.lowHp += ((hpPct < 0.3 && g.p.hp > 0 ? 1 : 0) - this.lowHp) * Math.min(1, dt * 3);
    if (this.lowHp > 0.01) {
      const danger = Math.min(1, 0.55 + ((0.3 - Math.min(0.3, hpPct)) / 0.3) * 0.45);
      const beat = 0.5 + 0.5 * Math.sin(this.t * (3.2 + danger * 1.6)) ** 2;
      const a = this.lowHp * danger * (0.42 + 0.24 * beat);
      const inner = Math.min(cw, ch) * (0.42 - 0.06 * beat);
      const lg = ctx.createRadialGradient(cw / 2, ch / 2, inner, cw / 2, ch / 2, Math.hypot(cw, ch) * 0.55);
      lg.addColorStop(0, 'rgba(150,0,0,0)');
      lg.addColorStop(0.6, `rgba(150,0,0,${(a * 0.45).toFixed(3)})`);
      lg.addColorStop(1, `rgba(120,0,0,${a.toFixed(3)})`);
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  /** The share of snow and ice on the ground in view, eased (a few seconds) as the view moves; -1 until first looked at. */
  private snowK = -1;
  /** The same for all pale ground: the snow, the bare rock about it, the salt flats. */
  private paleK = 0;
  private snowShare(dt: number): number {
    let n = 0;
    let pale = 0;
    const w = this.g.world;
    const x0 = Math.floor(this.camX);
    const y0 = Math.floor(this.camY);
    for (let y = -6; y <= 6; y += 3)
      for (let x = -10; x <= 10; x += 5) {
        const t = w.tile(x0 + x, y0 + y);
        if (t === T.SNOW || t === T.ICE) n++;
        else if (w.lookAt && PALE_LOOK[w.lookAt(x0 + x, y0 + y)]) pale++;
      }
    const k = Math.min(1, n / 18); // (a wood or a pond on the snow does not bring the orange back)
    const p = Math.min(1, (n + pale) / 18);
    const ease = this.snowK < 0 ? 1 : Math.min(1, dt * 1.2);
    this.paleK += (p - this.paleK) * ease;
    this.snowK = this.snowK < 0 ? k : this.snowK + (k - this.snowK) * ease;
    return this.snowK;
  }

  /** 1 outside the towns, 0 in one (they keep their own evening), eased as one walks through the gate; -1 until first looked at. */
  private wildK = -1;
  private wildShare(dt: number): number {
    const w = this.g.world, x = this.camX, y = this.camY;
    const k = (w.towns ? townUnder(w.towns, x, y) : w.inTown(x, y)) ? 0 : 1;
    this.wildK = this.wildK < 0 ? k : this.wildK + (k - this.wildK) * Math.min(1, dt * 0.9);
    return this.wildK;
  }

  /**
   * Classic 2D, the low sun in the wild: a cool haze on the ground alone, before anything stands on it. It lifts dark
   * ground as it cools it: a figure's outline is dark, and a ground made darker swallowed it.
   */
  private lowTint(day: Daylight, cw: number, ch: number) {
    const ctx = this.ctx;
    const to = day.sunX > 0 ? WILD_LOW.dawn : WILD_LOW.dusk;
    ctx.globalAlpha = to.haze * day.low!;
    ctx.fillStyle = to.flat;
    ctx.fillRect(-20, -20, cw + 40, ch + 40);
    ctx.globalAlpha = 1;
  }

  /** Classic 2D has no lights: dusk and night tint the world instead (warm, then moonlit blue). */
  private nightTint(day: Daylight, cw: number, ch: number) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = Math.min(1, 0.5 * day.night);
    ctx.fillStyle = lerpHex('#ffb07a', '#4a5596', Math.min(1, Math.max(0, (day.night - 0.2) / 0.6)));
    ctx.fillRect(-20, -20, cw + 40, ch + 40);
    if (day.low) {
      ctx.globalAlpha = 0.4 * day.low;
      ctx.fillStyle = (day.sunX > 0 ? WILD_LOW.dawn : WILD_LOW.dusk).up;
      ctx.fillRect(-20, -20, cw + 40, ch + 40);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /**
   * Classic 2D: the Greyrun's drizzle as light slanted streaks over the world (the 3D view has its sheet of streaks,
   * three/sky.ts), on the same rule (weather.ts rainFalls) and leaning with the same gusts. They keep their place in the
   * world as the view moves; one stroked path for all of them.
   */
  private rain2d(dt: number, season: number, delve: boolean, wind: number, night: number, cw: number, ch: number) {
    this.rain2dK = delve ? 0 : fadeStep(this.rain2dK, rainFalls(season, delve) ? 1 : 0, dt, RAIN_AIR.fade);
    const k = this.rain2dK;
    if (k <= 0.01) return;
    const MAX = 600;
    let seeds = this.rainSeeds;
    if (!seeds) {
      // a fixed little generator (cosmetic): the same rain every session
      let r = 0x2f6b1d;
      seeds = this.rainSeeds = new Float32Array(MAX * 3);
      for (let i = 0; i < seeds.length; i++) seeds[i] = (r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296;
    }
    const n = Math.min(MAX, Math.round(((cw * ch) / 10000) * RAIN_AIR.per2d));
    const s = this.scale;
    // a world unit of height is 1/VS tiles of screen (cos of the 3D view's pitch, ~0.84)
    const v = RAIN_AIR.speed * 0.84 * s;
    const len = RAIN_AIR.len * 0.84 * s;
    const lean = rainLean(wind);
    const W = cw + 80;
    const H = ch + 80;
    const ox = this.camX * s;
    const oy = this.camY * s;
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sw = seeds[i * 3 + 2];
      const fy = seeds[i * 3 + 1] * H + this.t * v * (0.8 + 0.4 * sw) - oy;
      const cyc = Math.floor(fy / H);
      const y = fy - cyc * H - 40;
      // a new column every fall, drifting downwind as it falls
      const fx = (seeds[i * 3] + cyc * 0.6180339) * W - ox + lean * (y + 40);
      const x = fx - Math.floor(fx / W) * W - 40;
      const l = len * (0.7 + 0.6 * sw);
      ctx.moveTo(x, y);
      ctx.lineTo(x - lean * l, y - l);
    }
    // pale grey-blue, dimmer and bluer at night (the strings are made only when the look changes)
    const key = Math.round(k * 20) * 100 + Math.round(night * 20);
    if (key !== this.rainStyleKey) {
      this.rainStyleKey = key;
      const a = (0.34 - 0.1 * night) * k;
      this.rainStyle = `rgba(${Math.round(205 - 90 * night)},${Math.round(216 - 80 * night)},${Math.round(236 - 60 * night)},${a.toFixed(3)})`;
    }
    ctx.strokeStyle = this.rainStyle;
    ctx.lineWidth = Math.max(1, s / 30);
    ctx.stroke();
  }

  /**
   * Classic 2D: the Stillwhite's snow as light flakes over the world (the 3D view has its sheet of flakes,
   * three/sky.ts), on the same rule (weather.ts snowFalls), drifting downwind with the same gusts and fluttering each on
   * its own. They keep their place in the world as the view moves; one filled path for all of them.
   */
  private snow2d(dt: number, season: number, delve: boolean, wind: number, night: number, cw: number, ch: number) {
    this.snow2dK = delve ? 0 : fadeStep(this.snow2dK, snowFalls(season, delve) ? 1 : 0, dt, SNOW_AIR.fade);
    const k = this.snow2dK;
    if (k <= 0.01) return;
    const MAX = 1200;
    let seeds = this.snowSeeds;
    if (!seeds) {
      // a fixed little generator (cosmetic): the same snow every session
      let r = 0x5a0f3c;
      seeds = this.snowSeeds = new Float32Array(MAX * 3);
      for (let i = 0; i < seeds.length; i++) seeds[i] = (r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296;
    }
    const n = Math.min(MAX, Math.round(((cw * ch) / 10000) * SNOW_AIR.per2d));
    const s = this.scale;
    const W = cw + 40;
    const H = ch + 40;
    // the whole snowfall drifts downwind (folded into the screen's width: a whole turn moves no flake)
    this.snowOff = (this.snowOff + snowDrift(wind) * s * Math.max(0, dt)) % W;
    // a world unit of height is 1/VS tiles of screen (cos of the 3D view's pitch, ~0.84)
    const v = SNOW_AIR.speed * 0.84 * s;
    const wob = SNOW_AIR.wob * s;
    const ox = this.camX * s - this.snowOff;
    const oy = this.camY * s;
    const big = Math.max(SNOW_AIR.minPx, SNOW_AIR.size * s);
    const t = this.t % 3600;
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sw = seeds[i * 3 + 2];
      const fy = seeds[i * 3 + 1] * H + t * v * (0.75 + 0.5 * sw) - oy;
      const cyc = Math.floor(fy / H);
      const y = fy - cyc * H - 20;
      // a new column every fall, fluttering as it falls
      const fx = (seeds[i * 3] + cyc * 0.6180339) * W - ox + Math.sin(t * SNOW_AIR.wobHz * (0.7 + 0.6 * sw) + seeds[i * 3] * 40) * wob;
      const x = fx - Math.floor(fx / W) * W - 20;
      const d = big * (0.6 + 0.4 * sw);
      ctx.rect(x - d / 2, y - d / 2, d, d);
    }
    // white, dimmer and bluer at night (the strings are made only when the look changes)
    const key = Math.round(k * 20) * 100 + Math.round(night * 20);
    if (key !== this.snowStyleKey) {
      this.snowStyleKey = key;
      const a = (0.85 - 0.15 * night) * k;
      this.snowStyle = `rgba(${Math.round(248 - 70 * night)},${Math.round(250 - 62 * night)},255,${a.toFixed(3)})`;
    }
    ctx.fillStyle = this.snowStyle;
    ctx.fill();
  }

  /** Classic 2D: a planned town's buildings, yards, gates and wall, each sorted at the y of its base. */
  private townDrawables(list: { y: number; f: () => void }[], wx0: number, wy0: number, wx1: number, wy1: number) {
    this.g.world.towns?.forEach((t, i) => {
      const [ox, oy] = t.plan.origin;
      if (t.x + ox > wx1 + TOWN_AHEAD || t.y + oy > wy1 + TOWN_AHEAD || t.x + ox + t.plan.rows[0].length < wx0 - TOWN_AHEAD || t.y + oy + t.plan.rows.length < wy0 - TOWN_AHEAD) return;
      this.flats.step(t.plan, wx0 - 1 - t.x, wy0 - 1 - t.y, wx1 + 1 - t.x, wy1 + 1 - t.y, TOWN_RAISE, this.residents.marks);
      this.townPictures(t, wx0, wy0, wx1, wy1, (p) => {
        // (a negative key: the trees' and walls' own are their tiles')
        const key = -1 - (i * 1e7 + p.key);
        list.push({ y: t.y + p.base, f: () => this.drawTownPicture(key, t, p) });
      });
    });
  }

  /** The pictures of a town, so far as it is drawn up, that reach into the view. */
  private townPictures(t: PlannedTown, wx0: number, wy0: number, wx1: number, wy1: number, f: (p: TownPicture<HTMLCanvasElement>) => void) {
    for (const p of this.flats.of(t.plan)) {
      const x = t.x + p.x, y = t.y + p.y;
      if (x < wx1 + 1 && x + p.w / TS > wx0 - 1 && y < wy1 + 1 && y + p.h / TS > wy0 - 1) f(p);
    }
  }

  /** One picture of a town: see-through, as trees are, while it hides the feet of the player or their target, or of those who haul beside the player. */
  private drawTownPicture(key: number, t: PlannedTown, p: TownPicture<HTMLCanvasElement>) {
    const x = t.x + p.x, y = t.y + p.y, back = t.y + p.base;
    const over = (fx: number, fy: number) => hidesFeet(p.data, p.w, p.h, x + p.w / TS / 2, y + p.h / TS, 1, back, fx, fy);
    let hid = hidesHands(over);
    for (let i = 0; i < this.feetN && !hid; i++) hid = over(this.feet[i * 2], this.feet[i * 2 + 1]);
    const cur = this.seeA.get(key);
    let a = 1;
    if (hid || cur !== undefined) {
      a = easeSee(cur ?? 1, hid, this.frameDt);
      if (a >= 1) this.seeA.delete(key);
      else this.seeA.set(key, a);
    }
    const [sx, sy] = this.worldToScreen(x, y), k = this.scale / TS;
    if (a < 1) this.ctx.globalAlpha = a;
    this.ctx.drawImage(p.pic, sx, sy, p.w * k, p.h * k);
    if (a < 1) this.ctx.globalAlpha = 1;
  }

  /** Classic 2D: after dusk the house windows shine through the night tint (the 3D view lights its own panes). */
  private litWindows(k: number, wx0: number, wy0: number, wx1: number, wy1: number) {
    if (k <= 0.01) return;
    const ctx = this.ctx;
    const p = this.scale / TS;
    const w = this.g.world;
    w.towns?.forEach((t, i) => this.townPictures(t, wx0, wy0, wx1, wy1, (pic) => {
      if (!pic.glass && !pic.glows.length) return;
      const light = shopLight(t.x + pic.at[0], t.y + pic.at[1], k, this.t) * (this.seeA.get(-1 - (i * 1e7 + pic.key)) ?? 1);
      if (light < 0.01) return;
      const lit = this.flats.lit(pic);
      if (lit) {
        const [sx, sy] = this.worldToScreen(t.x + pic.x, t.y + pic.y);
        ctx.globalAlpha = light;
        ctx.drawImage(lit, sx, sy, pic.w * p, pic.h * p);
      }
      for (const l of pic.glows) {
        const [x, y] = this.worldToScreen(t.x + l.x, t.y + l.y);
        this.glows.push({ x, y, r: this.scale * (l.pool ? 0.92 : 0.55), rgb: l.pool ? '255,151,60' : '255,170,80', k: (l.pool ? 1 : 0.9) * light });
      }
    }));
    for (const st of w.houses?.length ? [...w.houses, ...w.stations] : w.stations) {
      if (st.plot && w.towns) continue;
      if (st.bx + st.w < wx0 - 1 || st.bx > wx1 + 1 || st.by + st.h < wy0 - 1 || st.by > wy1 + 1) continue;
      const light = shopLight(st.bx, st.by, k, this.t);
      if (light < 0.01) continue;
      const detailed = townMark(st);
      if (detailed) {
        const [x, y] = this.worldToScreen(st.bx + st.w / 2, st.by + st.h);
        ctx.globalAlpha = light;
        ctx.fillStyle = '#ffbe56';
        ctx.fillRect(x - 4 * p, y - p, 8 * p, p);
        this.glows.push({ x, y, r: this.scale * 0.92, rgb: '255,151,60', k: light });
      }
      for (const w of houseWindows(st)) {
        const [sx, sy] = this.worldToScreen(st.bx + w.x / TS, st.by + w.y / TS);
        ctx.globalAlpha = light;
        if (detailed) {
          for (let dx = 0; dx < w.w; dx += 4) {
            ctx.fillStyle = '#fff0b8';
            ctx.fillRect(sx + dx * p, sy, 2 * p, 2 * p);
            ctx.fillStyle = '#ffbe63';
            ctx.fillRect(sx + dx * p, sy + (w.h - 2) * p, 2 * p, 2 * p);
          }
        } else {
          ctx.fillStyle = '#ffc463';
          ctx.fillRect(sx, sy, w.w * p, w.h * p);
          ctx.fillStyle = '#fff0b8';
          ctx.fillRect(sx + p, sy + p, (w.w - 2) * p, Math.max(1, w.h - 3) * p);
        }
        this.glows.push({ x: sx + (w.w * p) / 2, y: sy + (w.h * p) / 2, r: this.scale * 0.55, rgb: '255,170,80', k: 0.9 * light });
      }
    }
    ctx.globalAlpha = 1;
  }

  private flushGlows() {
    if (!this.glows.length) return;
    const ctx = this.ctx;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    for (const o of this.glows) {
      ctx.globalAlpha = Math.max(0, Math.min(1, GLOW_PEAK * o.k));
      ctx.drawImage(this.glowSprite(o.rgb), o.x - o.r, o.y - o.r, o.r * 2, o.r * 2);
      ctx.globalAlpha = 1;
      if (o.moth !== undefined && !(this.reducedMotion && this.reducedMotion.matches))
        lampMoth(ctx, o.x, o.y, this.scale, o.moth, this.t, this.night);
      if (o.star) this.glowStar(o.x, o.y, o.star);
    }
    ctx.imageSmoothingEnabled = smooth;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** A four-armed glint on a light, `k` 0..1 of its reach: whole game pixels, over a bright core. */
  private glowStar(x: number, y: number, k: number) {
    const ctx = this.ctx;
    const px = Math.max(1, Math.round(this.zoom * 0.7));
    const arm = Math.round(1 + 3 * k) * px;
    const h = px >> 1;
    x = Math.round(x);
    y = Math.round(y);
    ctx.fillStyle = '#ffe9a0';
    ctx.globalAlpha = 0.35 + 0.65 * k;
    ctx.fillRect(x - arm - h, y - h, 2 * arm + px, px);
    ctx.fillRect(x - h, y - arm - h, px, 2 * arm + px);
    ctx.fillRect(x - px - h, y - px - h, 3 * px, 3 * px);
    ctx.globalAlpha = 1;
  }

  /** A light's halo at full strength, one picture a colour (a town at night draws some fifty a frame). */
  private glowSprite(rgb: string): HTMLCanvasElement {
    let c = this.glowSprites.get(rgb);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const gl = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gl.addColorStop(0, `rgb(${rgb})`);
    gl.addColorStop(0.18, `rgba(${rgb},${0.16 / GLOW_PEAK})`);
    gl.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = gl;
    x.fillRect(0, 0, 128, 128);
    this.glowSprites.set(rgb, c);
    return c;
  }

  /** A small label on a dark plate, centred on a world position (`dy` px under it). */
  private badge(text: string, x: number, y: number, color: string, alpha = 1, dy = 0, dx = 0) {
    const ctx = this.ctx;
    const [mid, foot0] = this.worldToScreen(x, y);
    const sx = mid + dx;
    const sy = foot0 + dy;
    const px = Math.round(9 + this.zoom * 1.2);
    const font = `${px}px 'Cut Line', sans-serif`;
    const half = this.textW(ctx, font, text) / 2 + 4;
    const foot = Math.ceil(px * 0.3);
    alpha *= labelOpacity(sx - half, sy - px, sx + half, sy + foot, this.canvas.width, this.canvas.height);
    if (!alpha) return;
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.fillStyle = PLATE_INK;
    cutPlate(ctx, Math.round(sx - half), Math.round(sy - px), Math.ceil(2 * half), px + foot);
    ctx.fill();
    this.badgeRoom.push(sx - half, sy - px, sx + half, sy + foot);
    ctx.fillStyle = color;
    fillSigned(ctx, text, Math.round(sx), Math.round(sy));
    ctx.restore();
  }

  /**
   * The names of drawn towns' services and fingerposts (docs/design/town/ui.md §3): laid out before the people's names
   * and booked in badgeRoom, so those step aside; painted with the other stations' names (drawTownNames).
   */
  private townNames(cw: number, ch: number) {
    this.signN = 0;
    const towns = this.g.world.towns;
    if (!towns) return;
    this.nameHud.length = 0;
    for (const r of this.hudRects()) this.nameHud.push(r);
    if (this.chip) this.nameHud.push(this.chip);
    for (const st of this.g.world.stations) {
      if (!townUnder(towns, st.x, st.y)) continue;
      const a = this.three ? stationLabelAnchor(st, this.labelAt) : null;
      const top = a && st.plot ? this.three!.plotTop(st) : undefined;
      if (a && top) (a.y = st.by + st.h / 2), (a.h = top + 0.1);
      const [sx, sy] = a ? this.worldToScreen(a.x, a.y, a.h) : this.worldToScreen(st.bx + st.w / 2, st.by - 0.3);
      const [dx, dy] = this.worldToScreen(st.x + 0.5, st.y + 0.5);
      this.townName(st, st.name, st.w, sx, sy, dx, dy, !!st.plot, st.plot && Object.hasOwn(CUTS, st.id) ? this.plate(st.id) : null, cw, ch);
    }
    for (const t of towns)
      for (const p of t.plan.props) {
        if (p.kind !== 'fingerpost') continue;
        const [sx, sy] = this.worldToScreen(t.x + p.rect[0] + 0.5, t.y + p.rect[1] + 0.55, POST_TOP + 0.1);
        const [dx, dy] = this.worldToScreen(t.x + p.rect[0] + 0.5, t.y + p.rect[1] + 0.9);
        this.townName(p, 'Fingerpost', 1, sx, sy, dx, dy, false, null, cw, ch);
      }
  }

  private townName(key: object, name: string, tilesW: number, sx: number, sy: number, doorX: number, doorY: number, roof: boolean, badge: HTMLCanvasElement | null, cw: number, ch: number) {
    if ((sx < -100 || sx > cw + 100 || sy < -50 || sy > ch + 50) && (doorX < 0 || doorX > cw || doorY < 0 || doorY > ch)) return;
    const ctx = this.ctx;
    let text = this.signText.get(key);
    if (!text || text.zoom !== this.zoom) {
      const { px, lines } = serviceLabel(name, (size) => this.textW(ctx, this.stationFont(size), name), tilesW, this.zoom);
      this.signText.set(key, (text = { zoom: this.zoom, px, font: this.stationFont(px), lines }));
    }
    const { px, font, lines } = text;
    const wide = badge ? badge.width * Math.max(1, Math.ceil(this.zoom - 0.1)) : 0;
    let w = 0;
    for (let i = 0; i < lines.length; i++) w = Math.max(w, this.textW(ctx, font, lines[i]));
    const half = (w + (wide && wide + 5)) / 2 + 2;
    const up = px + (lines.length - 1) * (px + 1);
    const held = this.held;
    holdName(sx - half, sy - up, sx + half, sy + px * 0.35, doorX, doorY, roof, cw, ch, held);
    const edge = held.edge;
    if (!edge) return;
    // (the panels and the road's chip lie over the names: the name steps aside, its plate with it, which is the taller)
    const mid = sy - up / 2 - px * 0.34;
    clearHud(sx - half + held.dx, Math.min(sy - up, mid - wide / 2) + held.dy, sx + half + held.dx, Math.max(sy + px * 0.35, mid + wide / 2) + held.dy, doorX, doorY, roof, cw, this.nameHud, held);
    sx += held.dx;
    sy += held.dy;
    this.bookSign(key, sx, sy, edge, half, wide, badge, text, sy - up);
  }

  /**
   * The names of the other stations (the starter town's, the outposts'): laid out before the people's names and booked in
   * badgeRoom like a drawn town's, so an adventurer's tag steps aside instead of lying under "Contract Board".
   */
  private stationNames(cw: number, ch: number) {
    const { ctx, three } = this;
    const { towns, stations } = this.g.world;
    const stPx = Math.round(10 + this.zoom * 2);
    const stFont = this.stationFont(stPx);
    for (const st of stations) {
      if (towns && townUnder(towns, st.x, st.y)) continue;
      const a = three ? stationLabelAnchor(st, this.labelAt) : null;
      const top = a && st.plot ? three!.plotTop(st) : undefined;
      if (a && top) (a.y = st.by + st.h / 2), (a.h = top + 0.1);
      const [sx, sy] = a ? this.worldToScreen(a.x, a.y, a.h) : this.worldToScreen(st.bx + st.w / 2, st.by - 0.3);
      if (sx < -100 || sx > cw + 100 || sy < -50 || sy > ch + 50) continue;
      // 3D, zoomed out: a name wider than its station (or a small roof) shrinks to fit, or hides
      const px = three ? stationLabelPx(stPx, this.textW(ctx, stFont, st.name), st.w, this.zoom) : stPx;
      if (!px) continue;
      let text = this.signText.get(st);
      if (!text || text.px !== px) this.signText.set(st, (text = { zoom: this.zoom, px, font: this.stationFont(px), lines: [st.name] }));
      // a planned town's roofs come from the kit, so the trade's brass plate stands beside the name instead of on them
      const badge = st.plot && Object.hasOwn(CUTS, st.id) ? this.plate(st.id) : null;
      const wide = badge ? badge.width * Math.max(1, Math.ceil(this.zoom - 0.1)) : 0;
      const half = (this.textW(ctx, text.font, st.name) + (wide && wide + 5)) / 2 + 2;
      const edge = labelOpacity(sx - half, sy - px, sx + half, sy + px * 0.35, cw, ch);
      if (edge) this.bookSign(st, sx, sy, edge, half, wide, badge, text, sy - px);
      // (elsewhere the plate is part of the roof, under the name: the people's names keep off it too)
      if (edge && !badge && townMark(st)) {
        const m = three ? markAnchor(st, this.labelAt) : null;
        const [mx, my] = m ? this.worldToScreen(m.x, m.y, m.h) : this.worldToScreen(st.bx + st.w / 2, st.by + (Math.floor(st.h * TS * 0.55) - 7.5) / TS);
        const r = (6 / TS) * this.scale;
        this.bookBox(st, mx - r, my - r, mx + r, my + r);
      }
    }
  }

  /** Books a box of a station's name or plate: the people's names step aside for it, and so does the goal's pointer. */
  private bookBox(key: object, x0: number, y0: number, x1: number, y1: number) {
    this.badgeRoom.push(x0, y0, x1, y1);
    this.signKeys[this.signBoxN] = key;
    const b = (this.signBoxes[this.signBoxN++] ??= { x: 0, y: 0, w: 0, h: 0 });
    b.x = x0;
    b.y = y0;
    b.w = x1 - x0;
    b.h = y1 - y0;
  }

  /** Where the player, their target and their company stand on the screen, up to the top of their names (`standBoxes`). */
  private standing() {
    this.signBoxN = this.bodyN = 0;
    const a = this.g.action;
    const foe = a?.type === 'attack' ? 'm' + a.monster.id : '';
    for (let i = 0; i < this.feetN + this.palN; i++) {
      const pal = i < this.feetN ? null : this.palFeet[i - this.feetN];
      const [sx, sy] = pal ? this.worldToScreen(pal.x, pal.y) : this.worldToScreen(this.feet[i * 2], this.feet[i * 2 + 1]);
      let half = 0.4 * this.scale;
      let top = sy - 1.1 * this.scale;
      const key = pal ? pal.key : i ? foe : 'p';
      for (const l of this.labels)
        if (l.key === key) {
          const px = Math.round(9 + this.zoom * 1.4);
          half = Math.max(half, this.textW(this.ctx, `${i ? '' : 'bold '}${px}px 'Cut Line', sans-serif`, l.text) / 2);
          top = Math.min(top, l.sy - px);
          break;
        }
      const b = this.standBoxes;
      b[this.bodyN++] = sx - half;
      b[this.bodyN++] = top;
      b[this.bodyN++] = sx + half;
      b[this.bodyN++] = sy;
    }
  }

  /** The house fronts round the player, on the screen (`frontBoxes`). */
  private fronts() {
    const { p, world } = this.g;
    this.frontN = 0;
    for (const f of houseFronts(world, isHouse)) {
      if (f.x0 > p.x + 20 || f.x1 < p.x - 20 || Math.abs(f.y - p.y) > 16) continue;
      const [x0, y1] = this.worldToScreen(f.x0, f.y);
      const [x1, y0] = this.worldToScreen(f.x1, f.y, f.up);
      const b = (this.frontBoxes[this.frontN++] ??= { x: 0, y: 0, w: 0, h: 0 });
      b.x = x0;
      b.y = y0;
      b.w = x1 - x0;
      b.h = y1 - y0;
    }
  }

  /** Books a station's name (top at `y0`) in badgeRoom and files it for drawTownNames. */
  private bookSign(key: object, sx: number, sy: number, edge: number, half: number, wide: number, badge: HTMLCanvasElement | null, text: TownSign['text'], y0: number) {
    // (its plate is the taller)
    const mid = sy - (text.lines.length - 1) * (text.px + 1) / 2 - text.px * 0.34;
    const y1 = Math.max(sy + text.px * 0.35, mid + wide / 2);
    y0 = Math.min(y0, mid - wide / 2);
    this.bookBox(key, sx - half, y0, sx + half, y1);
    // over the player, their target or their company it turns see-through with its plate, as the building does
    let over = false;
    for (let i = 0; i < this.bodyN; i += 4) over ||= sx - half < this.standBoxes[i + 2] && sx + half > this.standBoxes[i] && y0 < this.standBoxes[i + 3] && y1 > this.standBoxes[i + 1];
    const was = this.signSee.get(key) ?? 1;
    if (over || was < 1) {
      const see = easeSign(was, over, this.frameDt);
      if (see < 1) this.signSee.set(key, see);
      else this.signSee.delete(key);
      edge *= see;
    }
    const s = (this.signs[this.signN++] ??= { sx, sy, edge, half, wide, badge, text });
    s.sx = sx;
    s.sy = sy;
    s.edge = edge;
    s.half = half;
    s.wide = wide;
    s.badge = badge;
    s.text = text;
  }

  private drawTownNames() {
    const ctx = this.ctx;
    for (let i = 0; i < this.signN; i++) {
      const { sx, sy, edge, half, wide, badge, text } = this.signs[i];
      const { px, font, lines } = text;
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * edge;
      // the last line stands where the name would, the others over it; the trade's plate beside them all
      const up = (lines.length - 1) * (px + 1);
      for (let j = 0; j < lines.length; j++) this.outlinedText(font, px, '#ffe6a8', lines[j], sx + (wide && (wide + 5) / 2), sy - up + j * (px + 1), 'rgba(0,0,0,0.8)');
      if (badge) (ctx.imageSmoothingEnabled = false), ctx.drawImage(badge, Math.round(sx - half + 2), Math.round(sy - up / 2 - px * 0.34 - wide / 2), wide, wide);
      ctx.globalAlpha = alpha;
    }
  }

  /** `tint` (3D only) multiplies the model's colours: above 1 it glows (hit flash). `lift`: off the ground (tiles). */
  private drawSprite(spr: HTMLCanvasElement, x: number, y: number, scaleMul = 1, alpha = 1, tint?: Color, vox?: VoxelOpts, lift = 0, pose?: Pose) {
    if (pose) lift += pose.lift;
    if (this.three) {
      if (this.lit > 1) {
        const c = this.litCol.setScalar(this.lit);
        if (tint) c.multiply(tint);
        tint = c;
      }
      if (this.hl > 0) {
        // brighten towards the kind's hue (reused colour: no allocation per frame)
        const k = HOVER_RGB[this.hlKind];
        const c = this.hlCol.setRGB(1 + this.hl * k[0], 1 + this.hl * k[1], 1 + this.hl * k[2]);
        if (tint) c.multiply(tint);
        tint = c;
      }
      return this.three.sprite(spr, x, y, scaleMul, alpha, tint, vox, lift, pose);
    }
    const ctx = this.ctx;
    const z = this.zoom * scaleMul;
    const [sx, sy] = this.worldToScreen(x, y, lift);
    const w = spr.width * z;
    const h = spr.height * z;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    this.blit(spr, sx, sy, w, h, pose);
    if (this.lit > 1) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (this.lit - 1) * alpha;
      this.blit(spr, sx, sy, w, h, pose);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
    }
    if (this.hl > 0) {
      // the sprite's silhouette in the kind's colour, added on top: a soft tinted brightening
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, this.hl * 1.05) * alpha;
      this.blit(this.silhouette(spr, this.hlKind), sx, sy, w, h, pose);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (alpha !== 1 || this.hl > 0 || this.lit > 1) ctx.globalAlpha = 1;
  }

  /** Classic 2D: a picture standing on (sx, sy), `w` by `h`, bent to its pose (the 3D view bends the model's matrix). */
  private blit(img: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, pose?: Pose) {
    const ctx = this.ctx;
    if (pose) ((w = Math.round(w * pose.sx)), (h = Math.round(h * pose.sy)));
    const x = Math.round(sx - w / 2);
    const y = Math.round(sy - h);
    // (a lean under a pixel at the top of the head is not worth a transform)
    if (!pose || Math.abs(pose.lean) * h < 1) return void ctx.drawImage(img, x, y, w, h);
    ctx.save();
    ctx.transform(1, 0, -pose.lean, 1, pose.lean * sy, 0);
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();
  }

  /** The walk of the body `o`, brought up to where it is drawn this frame. */
  private gait(o: object, x: number, y: number, stride: number): Gait {
    let b = this.gaits.get(o);
    if (!b) this.gaits.set(o, (b = newGait(x, y)));
    sight(b, x, y, this.t);
    follow(b, x, y, this.frameDt, stride);
    return b;
  }

  /**
   * The pose of a person walking, breathing or at work: `effort` (0..1) is the blow or the stroke they are putting their
   * weight into, towards `face`. The shared `pose`: use it before the next body's.
   */
  private personPose(b: Gait, seed: number, face: number, effort: number): Pose {
    const p = bodyPose(b, PERSON, this.t, seed, this.pose);
    if (this.calm) return this.still();
    p.lean += face * 0.13 * effort;
    return grow(p, -0.05 * effort);
  }

  /** The blow of the body being drawn and where it stands (blows.ts): this body's until the next one's is worked out. */
  private readonly blowSt = newStage();
  private blowK: Blow = ARMS.fist;
  private readonly stepXY: [number, number] = [0, 0];

  /** One number of the pose of that blow (all 0 without one). */
  private blowOf(what: keyof Bent): number {
    return mixOf(this.blowK, this.blowSt, what);
  }

  /** A person's blow with `kind` in hand, `left` seconds before it lands and `since` after the last (blows.ts `stage`): are they in one. */
  private personBlow(b: Gait, kind: HeldKind | undefined, left: number, since: number, every: number): boolean {
    this.blowK = kind && kind in ARMS ? ARMS[kind as keyof typeof ARMS] : ARMS.fist;
    stage(this.blowK, b, left, since, every, this.frameDt, this.blowSt);
    return this.blowSt.back + this.blowSt.hit > 0.001;
  }

  /** The blow's bend on top of a pose, towards `face`; a great one (`size`) leaves the ground the higher. */
  private blowBend(p: Pose, face: number, size = 1): void {
    p.lean += face * this.blowOf('lean');
    grow(p, this.blowOf('grow'));
    p.lift += this.blowSt.lift * size;
  }

  /** How far from its resting angle a person holds `kind` (bodylang.ts holdAt), raised while it is in `use`. */
  private hold(b: Gait, kind: HeldKind | undefined, use: boolean): number {
    if (!kind) return 0;
    const d = HELD_DEFS[kind];
    return holdAt(b, d.rest, d.carry, use, this.frameDt, this.calm);
  }

  /** The shared pose, upright and still. */
  private still(): Pose {
    const p = this.pose;
    p.lean = p.lift = 0;
    p.sx = p.sy = 1;
    return p;
  }

  /** What a click would hit right now (mirrors Game.clickWorld via pickHover); also sets the canvas cursor. */
  private hoverPick() {
    const h = this.hover;
    const p = h ? pickHover(this.g, h.wx, h.wy, this.pick, !!this.three, h.named) : ((this.pick.kind = null), (this.pick.obj = null), this.pick);
    const who = h && !(h.named && p.obj === h.named) ? this.waysiderAt(h.wx, h.wy) : null;
    const at = who && this.g.residentAt(who);
    if (who && at) {
      p.kind = 'friend';
      p.obj = WAYSIDERS[who].bodies[0];
      p.label = waysideLabels[who];
      p.lx = at.x;
      p.ly = at.y + 0.62;
    }
    if (this.hot !== p.obj || !p.obj) {
      this.hot = p.obj;
      this.hotKey = !p.obj ? '' : p.kind === 'ally' ? 'a' + (p.obj as AgentState).id : p.kind === 'foe' ? 'm' + (p.obj as Monster).id : '';
    }
    if (p.kind) this.hlKind = p.kind;
    const cur = p.kind ? HOVER_CURSOR[p.kind] : '';
    if (cur !== this.cursor) {
      this.cursor = cur;
      this.canvas.style.cursor = cur;
    }
  }

  /** A sprite's shape filled with a hover colour (cached per sprite and kind). */
  private silhouette(spr: HTMLCanvasElement, kind: HoverKind): HTMLCanvasElement {
    let e = this.hlSil.get(spr);
    if (!e) this.hlSil.set(spr, (e = {}));
    let c = e[kind];
    if (!c) {
      c = document.createElement('canvas');
      c.width = spr.width;
      c.height = spr.height;
      const x = c.getContext('2d')!;
      x.drawImage(spr, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = HOVER_CSS[kind];
      x.fillRect(0, 0, c.width, c.height);
      e[kind] = c;
    }
    return c;
  }

  /** A Stonewright work at its site (workstages.ts): the stage of its finished courses, a badge when the player is near. */
  private drawWork(id: string, x: number, y: number) {
    const look = WORK_LOOKS[id];
    const def = WORK[id];
    if (!look || !def) return;
    const stage = workStage(coursesDone(this.g.s, id));
    let sprs = this.workSpr.get(id);
    if (!sprs) this.workSpr.set(id, (sprs = look.stages.map((m, i) => fromMatrix(`work:${id}:${i}`, m, look.pal))));
    let vox = this.workVox.get(id);
    if (!vox) this.workVox.set(id, (vox = { maxHalf: look.half, flat: true }));
    const spr = sprs[stage];
    const solid = this.three && look.solid;
    if (solid) {
      // 3D: the fence's posts, and its wire as a finer model strung between them (two instances)
      const posts = fromMatrix(`work3:${id}:${stage}`, solid.stages[stage], look.pal);
      this.drawSprite(posts, x + 0.5, y + 0.95, WORK_SCALE, 1, undefined, vox);
      const wire = solid.wire[stage];
      if (wire) this.drawSprite(fromMatrix(`work3w:${id}:${stage}`, wire, solid.pal), x + 0.5, y + 0.95, WORK_SCALE / solid.fine, 1, undefined, WIRE_VOX);
    } else this.drawSprite(spr, x + 0.5, y + 0.95, WORK_SCALE, 1, undefined, vox);
    const p = this.g.p;
    if (Math.abs(p.x + 0.5 - x) < 6 && Math.abs(p.y - y) < 6) {
      let b = this.workBadge.get(id);
      if (!b) this.workBadge.set(id, (b = [0, 1, 2, 3].map((c) => (c >= 3 ? def.name : `${def.name} · ${c}/3`))));
      this.badge(b[stage], x + 0.5, y + 0.6 - (spr.height / TS) * WORK_SCALE, stage >= 3 ? '#ffd27a' : '#e8d8a8');
    }
  }

  /** Stone dust at a work's site when blocks are laid on it (a bigger puff on a finished course; at most ~3 a second). */
  private workPuff(id: string) {
    const g = this.g;
    if (g.delve) return;
    const site = workSites(g.world).find((s) => s.id === id);
    if (!site) return;
    const c = coursesDone(g.s, id);
    const big = c > (this.workSeen.get(id) ?? c);
    this.workSeen.set(id, c);
    if (!big && this.t - (this.workPuffAt.get(id) ?? -9) < 0.3) return;
    this.workPuffAt.set(id, this.t);
    g.addFx('stonedust', site.x + 0.5, site.y + 0.8, (MAT[WORK[id]?.block]?.color ?? '#b8b09c') + (big ? '!' : ''));
  }

  /** A warren's mound or snare: highlighted when that warren (the tile it stands on) is under the cursor. */
  private drawWarrenPart(spr: HTMLCanvasElement, x: number, y: number) {
    const w = this.hot;
    if (w && this.pick.kind === 'gather' && this.g.world.warrenAt?.get(this.g.world.idx(Math.floor(x), Math.floor(y))) === w) this.hl = this.hlFor(w);
    this.drawSprite(spr, x, y);
    this.hl = 0;
  }

  /** The highlight of a Hollow Stair prop whose tile `at` a click under the cursor would act on (as hlFor). */
  private doorHl(at: readonly [number, number]): number {
    const h = this.hover;
    return h && this.pick.kind === 'door' && nearAt(h.wx, h.wy, at) ? 0.26 + Math.sin(this.t * 5) * 0.08 : 0;
  }

  /** The highlight strength for `o` this frame: a gentle pulse when it is under the cursor. */
  private hlFor(o: object): number {
    return o === this.hot ? 0.26 + Math.sin(this.t * 5) * 0.08 : 0;
  }

  /** Scratch for a station label's 3D anchor (no allocation per label per frame). */
  private labelAt = { x: 0, y: 0, h: 0 };
  /** Station-name fonts by size (px), built once: a shrunk name must not build a font string every frame. */
  private stationFonts: string[] = [];
  private stationFont(px: number): string {
    return (this.stationFonts[px] ??= `bold ${px}px 'Cut Line', sans-serif`);
  }
  private shadeTmp: Shade = { rx: 0, ry: 0, a: 0 };
  /** 3D: contact shades queued this frame, 5 numbers each (x, y, rx, ry, strength); see flushShades. */
  private shades: number[] = [];
  /** 3D: a soft contact shade on the ground around (x, y) this frame (groundshade.ts). */
  private groundShade(x: number, y: number, sh: Shade) {
    if (this.three && sh.a > 0.01) this.shades.push(x, y, sh.rx, sh.ry, sh.a);
  }
  /** Hand the queued contact shades to the 3D view (one instanced draw, beneath every ground mark of the frame). */
  private flushShades() {
    const q = this.shades;
    if (this.three) for (let i = 0; i < q.length; i += 5) this.three.shade(q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], shadeDisc());
    q.length = 0;
  }

  /** The trade caravan: the ox-drawn wagon, its two drovers walking beside it, its health bar and name tag. */
  private caravanDrawables(cv: Caravan, list: { y: number; f: () => void }[]) {
    const moving = cv.phase === 'out' || cv.phase === 'back';
    const frame = moving ? Math.floor(this.t * 5) & 1 : 0;
    const flip = cv.face < 0;
    const hit = this.g.now - cv.lastHit < 0.15;
    list.push({
      y: cv.y,
      f: () => {
        this.shadow(cv.x, cv.y, 2.6);
        const spr = caravanSprite(frame, flip);
        this.drawSprite(spr, cv.x, cv.y + 0.05, CARAVAN_SCALE, 1, this.three && hit ? FLASH : undefined);
        const top = cv.y - (spr.height * CARAVAN_SCALE) / TS - 0.25;
        this.hpBar(cv.x, top, cv.hp / cv.maxHp, 1.8, CARAVAN_COLOR, true);
        this.nameTag(cv.x, top - 0.15, CARAVAN_NAME, CARAVAN_COLOR, caravanLabel(this.g, cv), 'caravan', -950);
      },
    });
    // the drovers: one leads the ox, one walks behind the tailgate (y-sorted on their own)
    DROVERS.forEach((d, k) => {
      const dx = (k === 0 ? 1.45 : -1.4) * (flip ? -1 : 1);
      const dy = k === 0 ? 0.45 : -0.35;
      const x = cv.x + dx;
      const y = cv.y + dy;
      const step = moving ? Math.floor(this.t * 8 + k) & 1 : 0;
      list.push({ y, f: () => (this.shadow(x, y, 1), this.drawSprite(humanSprite(d.tunic, d.hair, d.skin, step, flip), x, y + 0.05)) });
    });
  }

  private shadow(x: number, y: number, r: number) {
    if (this.three) {
      // the sun casts the real shadows; a faint contact shade under the feet keeps walkers grounded whatever the hour
      // and at every quality (the lowest has no sun shadows at all)
      const sh = contactShade(r, this.shadeTmp);
      this.groundShade(x, y, sh);
      return;
    }
    const [sx, sy] = this.worldToScreen(x, y);
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, this.scale * 0.32 * r, this.scale * 0.12 * r, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * A tree or a wall standing with its bottom centre at (cx, by) for tile (x, y): see-through while it hides the feet
   * of the player or their target (seeThrough), never just for standing in front of them.
   */
  private drawTall(spr: HTMLCanvasElement, x: number, y: number, cx: number, by: number, scale = 1, vox?: VoxelOpts) {
    this.drawSprite(spr, cx, by, scale, this.seeThrough(y * 65536 + x, spr, cx, by, scale, by - 0.05, true), undefined, vox);
  }

  private plates = new Map<string, HTMLCanvasElement>();
  /** The brass plate of a trade (towncraft.ts CUTS), painted once. */
  private plate(id: string): HTMLCanvasElement {
    let c = this.plates.get(id);
    if (!c) {
      this.plates.set(id, (c = document.createElement('canvas')));
      c.width = c.height = 11;
      const q = c.getContext('2d')!;
      paintMark(CUTS[id], (x, y, w, h, color) => ((q.fillStyle = color), q.fillRect(x, y, w, h)));
    }
    return c;
  }

  /** A planned town's one lamp of another colour: the last of its plan's (docs/design/town/voice.md, a mystery). It burns day and night, as all do. */
  private oddLamp(x: number, y: number): boolean {
    for (const t of this.g.world.towns ?? []) { const l = t.plan.lamps[t.plan.lamps.length - 1]; if (l && t.x + l[0] === x && t.y + l[1] === y) return true; }
    return false;
  }
  /** A planned town's lamp that has gone out: its mark is not mended that far (townmarks.ts). */
  private lampOut(x: number, y: number): boolean {
    const stage = this.residents.marks.lamps;
    if (stage === undefined) return false;
    for (const t of this.g.world.towns ?? []) for (let i = 0; i < t.plan.lamps.length; i++) { const l = t.plan.lamps[i]; if (t.x + l[0] === x && t.y + l[1] === y) return !lampBurns(t.plan, i, stage); }
    return false;
  }

  /** The land of a tile by name, for what grows there (plants.ts). */
  private landAt(x: number, y: number): LookName {
    const w = this.g.world;
    return w.lookAt ? LOOK_NAMES[w.lookAt(x, y)] : soloLook(w.zoneAt(x, y));
  }

  /** The shape, size and place of what grows on a tile, so that a wood has no rows. Null: `kind` does not grow. */
  private grown(kind: string, x: number, y: number): Grown | null {
    const cx = x + 0.5 + offTile(x, y, 0), by = y + 1 + offTile(x, y, 1), v = variantAt(x, y);
    const tree = (of: string, leaf: string, bark: string, vox: VoxelOpts): Grown => {
      const size = treeScaleAt(x, y);
      return { spr: treeSprite(of, leaf, bark, v), cx, by, size, vox, shadow: 1.3 * size };
    };
    const small = (spr: HTMLCanvasElement, vox?: VoxelOpts, size = 1, dx = 0, dy = 0): Grown => ({ spr, cx: cx + dx, by: by + dy, size, vox, shadow: 0 });
    switch (kind) {
      case 'tree': {
        const [of, leaf, bark] = woodAt(this.landAt(x, y), x, y);
        return tree(of, leaf, bark, SWAY_TREE);
      }
      case 'pine':
        return tree('pine', '#1f4a36', '#4a3020', SWAY_PINE);
      case 'snowpine':
        return tree('snowpine', '#427468', '#4a3020', SWAY_PINE);
      case 'deadtree':
        return tree('dead', '#5c4a3a', '#5c4a3a', DEAD_VOX);
      case 'rock': {
        const look = this.landAt(x, y), w = this.g.world, { kind: of, size } = boulderOf(x, y, this.g.delve ? 0 : footOf((i, j) => mountainAt(w, i, j), x, y));
        // (a slab that falls to the east against a rock there would make a bow tie with it: another slab)
        const lie = of === 'slab' && v === 1 && this.rockAt(x + 1, y) ? 2 : v;
        return { spr: wildStone(of, stoneOf(look), cappedIn(look), lie), cx, by, size, vox: STONE_VOX[of], shadow: of === 'split' ? 0.9 * size : 0 };
      }
      case 'bush':
        return small(smallSprite('bush', bushLeaf(this.landAt(x, y)), v), SWAY_BUSH);
      case 'reed':
        return small(smallSprite(reedOf(x, y), '#7a8a3a', v), SWAY_REED, rockScaleAt(x, y), offTile(x, y, 0) * 0.4, offTile(x, y, 1) * 0.6);
      case 'flower':
        return small(smallSprite('flower', '#3f7a35', v), SWAY_REED, 1, 0, -0.2);
      case 'crystal':
        return small(smallSprite('crystal', this.g.world.zoneAt(x, y) === 3 ? '#ff7a3d' : '#a6e4ff', v), undefined, rockScaleAt(x, y), 0, -0.1);
    }
    return null;
  }

  /** (hundreds in a far view, and nothing changes about what grows: worked out the first time it is drawn) */
  private decorItem({ kind, x, y, v }: DecorThing) {
    let w: Grown | null | undefined;
    const f = () => {
      if (w === undefined) w = this.grown(kind, x, y);
      if (!w) return this.drawDecor(kind, x, y, v);
      if (!w.shadow) return this.drawSprite(w.spr, w.cx, w.by, w.size, 1, undefined, w.vox);
      this.shadow(w.cx, w.by - 0.1, w.shadow);
      this.drawTall(w.spr, x, y, w.cx, w.by, w.size, w.vox);
    };
    return { y: y + 0.9, f };
  }

  private drawDecor(kind: string, x: number, y: number, v = 0) {
    const cx = x + 0.5;
    const by = y + 1;
    switch (kind) {
      case 'lamp': {
        const biome = this.g.delve?.floor.biome;
        const flame = biome?.def.torch ?? '255,150,60';
        const h = biome ? BRAZIER_LIGHT_H : LAMP_LIGHT_H;
        if (biome) this.drawSprite(brazierSprite(Math.floor(this.t * 6 + x * 3) & 1, flame), cx, by, 1, 1, undefined, THIN);
        const odd = !biome && this.oddLamp(x, y);
        const out = !biome && this.lampOut(x, y);
        if (!biome) this.drawSprite(lampSprite(odd, !out), cx, by, 1, 1, undefined, THIN);
        if (out) return;
        if (this.three) this.three.lamp(cx, by - 0.1, h, biome ? `rgb(${flame})` : odd ? '#c4e85a' : '#ffc27a', 1, !!biome);
        // the glow around the light (an effect: a 2D overlay at the lantern's height), brighter after dusk
        const [sx, sy] = this.worldToScreen(cx, by - 0.05, h);
        const r = this.scale * (biome ? 1.1 : 1.5 + 0.4 * this.night) * (1 + Math.sin(this.t * 3 + x) * 0.04);
        this.glows.push({ x: sx, y: sy, r, rgb: biome ? flame : odd ? '170,225,80' : '255,210,120', k: biome ? 1 : 0.8 + 0.45 * this.night,
          moth: !biome && this.night > 0.45 ? (x * 17 + y * 7) % 29 : undefined });
        return;
      }
      case 'signpost':
        return this.drawSprite(signpostSprite(v === 1), cx, by - 0.15, 1, 1, undefined, THIN);
      case 'rag':
        return this.drawSprite(ragSprite(), cx, by - 0.15, 1, 1, undefined, THIN);
      case 'menhir': {
        this.shadow(cx, by - 0.1, 0.8);
        this.drawSprite(menhirSprite(v), cx, by - 0.05);
        // after dusk the old stones hum: a pale glow on each, and (3D) motes drifting up from their feet
        // on a full-moon night they sing: a wider, paler, stronger glow and more motes
        const k = this.g.delve ? 0 : lanternGlow(this.night);
        if (k > 0) {
          const full = this.fullMoon;
          const pulse = 0.65 + 0.35 * Math.sin(this.t * (full ? 2.2 : 1.1) + x * 1.7 + y);
          const [sx, sy] = this.worldToScreen(cx, by - 0.1, 0.55);
          this.glows.push({ x: sx, y: sy, r: this.scale * (full ? 1.45 : 1.0), rgb: full ? '200,230,255' : '140,235,215', k: (full ? 1.15 : 0.75) * k * pulse });
          const three = this.three;
          // (3D) under a full moon each stone also sheds a pale light on the ring's ground and on its neighbours
          if (three && full) three.lamp(cx, by - 0.1, 0.9, '#bcd8ff', 0.6 * k * pulse, false, false);
          if (three && Math.random() < STONE_MOTES * (full ? 2.5 : 1) * k * moteRate(three.quality) * this.frameDt) {
            const c = STONE_MOTE_COLORS[(Math.random() * STONE_MOTE_COLORS.length) | 0];
            three.mote(cx + (Math.random() - 0.5) * 0.5, by - 0.2 + (Math.random() - 0.5) * 0.3, 0.1, (Math.random() - 0.5) * 0.08, 0.3 + Math.random() * 0.25, (Math.random() - 0.5) * 0.08, c, 2.4, 0.045, -0.04, 1.3);
          }
        }
        return;
      }
      case 'pillar':
        this.shadow(cx, by - 0.1, 0.8);
        return this.drawSprite(pillarSprite(v), cx, by - 0.05);
      case 'lookout':
      case 'cairn':
      case 'stump':
      case 'den':
      case 'shrine':
      case 'skiff':
      case 'forge':
      case 'frozen':
      case 'page':
      case 'beacon':
      case 'harp':
      case 'lantern':
      case 'hive':
      case 'pool':
      case 'gauge':
      case 'weir':
      case 'sack':
      case 'bowl':
      case 'knock':
      case 'rub':
      case 'rows':
      case 'hut':
      case 'thorn':
      case 'reeds':
      case 'wrecklamp':
      case 'sett':
      case 'cairnrow':
        return this.drawPlace(kind, x, y);
      case 'stake': {
        // the stockade's palisade (outpost.ts): in 3D a side wall is the same run of trunks turned along it
        // (Scorchwell's stone-footed wall: the same runs, + STAKE_STONE)
        const stone = v >= STAKE_STONE ? STAKE_STONE : 0;
        const b = v - stone;
        const side = b >= STAKE_SIDE && b < STAKE_SIDE * 2;
        if (side && this.three) this.three.turned(stakeSprite(b - STAKE_SIDE + stone), cx, y + 0.5, 0, Math.PI / 2, 1, 1, undefined, STAKE_VOX);
        else this.drawTall(stakeSprite(v), x, y, cx, y + 0.5, 1, STAKE_VOX);
        // the beam over the gate rests on the two gateposts
        if (b === STAKE_POST_L) this.drawSprite(lintelSprite(!!stone), x + 2.5, y + 0.5, 1, 1, undefined, STAKE_VOX);
        return;
      }
      case 'watchfire': {
        this.shadow(cx, by - 0.15, 0.9);
        this.drawSprite(watchfireSprite(Math.floor(this.t * 6 + x * 3)), cx, by - 0.15, 1, 1, undefined, THIN);
        if (this.three) this.three.lamp(cx, by - 0.2, FIRE_LIGHT_H, '#ffa04a', 1.3, true);
        const [sx, sy] = this.worldToScreen(cx, by - 0.2, FIRE_LIGHT_H * 0.7);
        const r = this.scale * (1.5 + 0.6 * this.night) * (1 + Math.sin(this.t * 5 + x) * 0.06);
        this.glows.push({ x: sx, y: sy, r, rgb: '255,170,80', k: 0.75 + 0.5 * this.night });
        return;
      }
      case 'firebowl': {
        // Scorchwell's beacon brazier (Outpost 2): a taller fire than the fen's, lit day and night
        this.shadow(cx, by - 0.15, 0.7);
        this.drawSprite(firebowlSprite(Math.floor(this.t * 6 + x * 3)), cx, by - 0.15, 1, 1, undefined, THIN);
        if (this.three) this.three.lamp(cx, by - 0.2, FIREBOWL_LIGHT_H, '#ff9a3a', 1.4, true);
        const [sx, sy] = this.worldToScreen(cx, by - 0.2, FIREBOWL_LIGHT_H * 0.8);
        const r = this.scale * (1.6 + 0.7 * this.night) * (1 + Math.sin(this.t * 5 + x) * 0.06);
        this.glows.push({ x: sx, y: sy, r, rgb: '255,150,60', k: 0.8 + 0.5 * this.night });
        return;
      }
      case 'banner':
        // the cloth flaps faster in the gusts (the same wind the trees bend in)
        return this.drawSprite(bannerSprite(Math.floor(this.flap + x * 1.3), x < TOWN_X), cx, by, 1, 1, undefined, THIN);
    }
  }

  /** A place's piece (places.ts): its look follows the place's state; it glows when a click would use it. */
  private drawPlace(kind: string, x: number, y: number) {
    const g = this.g;
    const site = (g.world.places ?? []).find((p) => p.x === x && p.y === y);
    if (!site) return;
    this.hl = this.pick.kind === 'gather' && this.hot === site ? this.hlFor(site) : 0;
    try {
      this.shadow(x + 0.5, y + 0.9, PLACE_SHADOW[kind] ?? 0.9);
      if (kind === 'lookout' && this.three) this.drawLookout3D(this.three, x + 0.5, y + 0.95);
      else this.drawSprite(placeSprite(g, site, this.t), x + 0.5, y + 0.95, 1, 1, undefined, kind === 'lookout' ? LOOKOUT_VOX : PLACE_VOX[kind]);
      if (kind === 'thorn' && this.three) this.drawSprite(thornNear(g), x + 0.5, y + 0.95, THORN_NEAR, 1, undefined, THORN_NEAR_VOX);
    } finally {
      this.hl = 0;
    }
    if (kind === 'forge') this.forgeLight(site, x, y);
    if (kind === 'beacon') this.beaconLight(site, x, y);
    if (kind === 'lantern') this.lanternLight(site, x, y);
    if (kind === 'lookout') this.lookoutLight(x, y);
    this.omenLight(site, x, y);
  }

  /** Quests Q4: a hidden thing once it shows (the Sunk Chest at night): its sprite (a voxel model in 3D) and a glint. */
  private drawHidden(h: HiddenSite) {
    const spr = hiddenSprite(h.id, this.t);
    if (!spr) return;
    const cx = h.x + 0.5;
    const by = h.y + 0.45;
    this.hl = this.pick.kind === 'gather' && this.hot === h ? this.hlFor(h) : 0;
    try {
      this.drawSprite(spr, cx, by, 1, 1, undefined, HIDDEN_VOX);
    } finally {
      this.hl = 0;
    }
    // the flagstone's dust is its tell (flagstoneGround): no glint or lid light below ground
    if (h.id === 'dg_flagstone') return;
    // the hasp catches what light there is: a warm, slow glow (it is night: the voxel model alone reads dark), a small
    // light on the lid in 3D, and the sparkle and quiet name of hiddenMarks over everything
    const pulse = hiddenPulse(this.t, h.x);
    if (this.three) this.three.lamp(cx, by - 0.05, 0.45, '#f0d290', 0.55 + 0.35 * pulse, false, false);
    const [sx, sy] = this.worldToScreen(cx + 0.02, by - 0.1, 0.25);
    this.glows.push({ x: sx, y: sy, r: this.scale * (0.7 + 0.25 * pulse), rgb: '245,215,140', k: 0.55 + 0.45 * this.night * (0.6 + 0.4 * pulse) });
  }

  /**
   * Quests Q4: over a hidden thing that shows (the player seeks it): a slow sparkle on its hasp (a 2D effect, after the
   * night tint) and, near enough, its quiet name at its foot. The hover's badges replace the name.
   */
  private hiddenMarks(hid: HiddenSite[]) {
    const g = this.g;
    for (const h of hid) {
      if (!hiddenShows(g, HIDDEN_DEF[h.id])) continue;
      const cx = h.x + 0.5;
      const by = h.y + 0.45;
      const [sx, sy] = this.worldToScreen(cx + 0.02, by - 0.1, 0.25);
      // (the flagstone has no hasp to catch the light: only its quiet name, like the chest's)
      const nm = this.hot === h ? null : hiddenName(g, h);
      if (h.id === 'dg_flagstone') {
        if (nm) this.badge(nm[0], cx, h.y + 1.1, '#e8d8a8', nm[1] * 0.85);
        continue;
      }
      const pulse = hiddenPulse(this.t, h.x);
      const flare = pulse * pulse * pulse;
      const r = this.scale * (0.1 + 0.22 * flare);
      const ctx = this.ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.45 + 0.55 * flare;
      ctx.fillStyle = '#fff0c0';
      // a four-point star: long arms up-down and across, a bright core
      ctx.beginPath();
      const w = Math.max(1, r * 0.16);
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + w, sy - w);
      ctx.lineTo(sx + r * 0.8, sy);
      ctx.lineTo(sx + w, sy + w);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - w, sy + w);
      ctx.lineTo(sx - r * 0.8, sy);
      ctx.lineTo(sx - w, sy - w);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (nm) this.badge(nm[0], cx, h.y + 1.1, '#e8d8a8', nm[1] * 0.85);
    }
  }

  /**
   * Quests Q9: the loose flagstone's seam on the Hollow Stair floor (a ground mark under its slab): a dark gap round
   * it, grit kicked out at one corner, and a slow pale breath of dust from the crack (it moves when you look at it).
   */
  private flagstoneGround(ctx: CanvasRenderingContext2D, s: number, x: number, y: number) {
    const [sx, sy] = this.worldToScreen(x, y);
    const rx = s * 0.52;
    const ry = this.decalMode ? this.groundRy(x, y, sy, 0.5) : s * 0.5 * 0.46;
    ctx.save();
    ctx.fillStyle = 'rgba(10,8,12,0.6)';
    ctx.fillRect(sx - rx * 1.08, sy - ry * 1.08, rx * 2.16, ry * 2.16);
    // grit kicked out of the seam, pale on the dark floor
    ctx.fillStyle = 'rgba(214,206,186,0.55)';
    for (let i = 0; i < 5; i++) ctx.fillRect(sx + rx * (1.15 + (i % 2) * 0.12), sy - ry * (0.9 - i * 0.35), Math.max(1, s * 0.03), Math.max(1, s * 0.03));
    ctx.strokeStyle = 'rgba(214,206,186,0.6)';
    ctx.lineWidth = Math.max(1, s * 0.02);
    ctx.beginPath();
    ctx.moveTo(sx + rx * 0.9, sy - ry * 0.9);
    ctx.lineTo(sx + rx * 1.25, sy - ry * 1.3);
    ctx.moveTo(sx - rx * 0.95, sy + ry * 0.8);
    ctx.lineTo(sx - rx * 1.3, sy + ry * 1.1);
    ctx.stroke();
    const ph = (this.t * 0.35 + x * 0.13) % 1;
    ctx.fillStyle = `rgba(220,212,192,${0.55 * (1 - ph)})`;
    ctx.beginPath();
    ctx.ellipse(sx + rx * 0.7, sy - ry * (0.6 + ph * 0.8), Math.max(1, s * 0.08 * (0.5 + ph)), Math.max(1, s * 0.04 * (0.5 + ph)), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Quests Q4: the dark, bubbling mud a hidden thing lies in (a ground mark: feet and the chest cover it). */
  private hiddenGround(ctx: CanvasRenderingContext2D, s: number, x: number, y: number) {
    const [sx, sy] = this.worldToScreen(x, y);
    const rx = s * 0.55;
    const ry = this.decalMode ? this.groundRy(x, y, sy, 0.42) : s * 0.42 * 0.46;
    ctx.save();
    const n = this.markNight;
    ctx.fillStyle = `rgba(${nightInk(26, 24, 16, n)},0.55)`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(${nightInk(40, 38, 24, n)},0.6)`;
    ctx.beginPath();
    ctx.ellipse(sx - rx * 0.15, sy - ry * 0.1, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // bubbles rise and burst, three at a time
    for (let i = 0; i < 3; i++) {
      const ph = (this.t * 0.5 + i / 3 + x * 0.17) % 1;
      const bx = sx + Math.sin(i * 2.3 + x) * rx * 0.45;
      const byy = sy + Math.cos(i * 1.7 + y) * ry * 0.4;
      const r = Math.max(1, s * 0.05 * (0.4 + ph));
      ctx.strokeStyle = `rgba(${nightInk(150, 160, 120, n)},${0.7 * (1 - ph)})`;
      ctx.lineWidth = Math.max(1, s * 0.015);
      ctx.beginPath();
      ctx.ellipse(bx, byy, r, r * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The Keeping Pool's water (a ground mark, wide enough to show round the frame's feet). */
  private poolGround(ctx: CanvasRenderingContext2D, s: number, p: PlaceSite) {
    const [x, y] = [p.x + 0.5, p.y + 0.75];
    const [sx, sy] = this.worldToScreen(x, y);
    drawPoolGround(ctx, sx, sy, s * 0.95, this.decalMode ? this.groundRy(x, y, sy, 0.75) : s * 0.44, poolRope(this.g, p.id), this.t, this.markNight);
  }

  /** The Stilt Lantern once lit: a small green-gold light at its crook (a real light in 3D), stronger at night. */
  private lanternLight(site: PlaceSite, x: number, y: number) {
    if (!lanternLit(this.g)) return;
    const cx = x + 0.5 + 0.2;
    const by = y + 0.95;
    const h = 1.45;
    const flick = 0.9 + Math.sin(this.t * 5.3 + x) * 0.07;
    if (this.three) this.three.lamp(cx, by - 0.05, h, '#e8f08a', 0.9 * flick, true);
    const [sx, sy] = this.worldToScreen(cx, by - 0.05, h);
    this.glows.push({ x: sx, y: sy, r: this.scale * (1.1 + 0.7 * this.night) * flick, rgb: '220,240,140', k: 0.5 + 0.6 * this.night });
  }

  /** The lamp a player hung on the Old Lookout (`q_light_past_the_wall`): it burns from Dusk to Dawn, and with it the
   * third light's bead (`q_three_lights`): a glow of its own, no real light. */
  private lookoutLight(x: number, y: number) {
    if (!lampHung(this.g) || !lampLit(this.g)) return;
    const cx = x + 0.5 + 0.5;
    const by = y + 0.95 + (this.three ? LOOKOUT_HALF : 0);
    const h = (LOOKOUT_LIFT.deck + 2) / 16;
    const flick = 0.93 + Math.sin(this.t * 3.1 + x) * 0.05;
    if (this.three) this.three.lamp(cx, by, h, '#ffe08a', 1.1 * flick, true);
    const [sx, sy] = this.worldToScreen(cx, by, h);
    this.glows.push({ x: sx, y: sy, r: this.scale * (1.2 + 0.8 * this.night) * flick, rgb: '255,224,138', k: 0.5 + 0.6 * this.night });
    if (!thirdLight(this.g)) return;
    const dim = 0.9 + Math.sin(this.t * 1.7 + x) * 0.08; // (slower than the lamp: it answers another)
    const [tx, ty] = this.worldToScreen(x + 0.5 - (this.three ? 0.56 : 0.5), by, (LOOKOUT_LIFT.deck + (this.three ? 0.5 : 2.5)) / 16);
    this.glows.push({ x: tx, y: ty, r: this.scale * (0.7 + 0.45 * this.night) * dim, rgb: '90,170,255', k: 0.45 + 0.5 * this.night });
  }

  /** The Old Beacon's fire once lit (or flaring for an omen): a real fire light and a column of smoke in 3D, a glow. */
  private beaconLight(site: PlaceSite, x: number, y: number) {
    const om = liveOmen(this.g, site.id);
    if (!om && !beaconLit(this.g)) return;
    const cx = x + 0.5;
    const by = y + 0.95;
    const h = 1.62;
    const flick = 0.85 + Math.sin(this.t * 6.1 + x) * 0.09 + Math.sin(this.t * 14.3 + y) * 0.05;
    const col = om ? (om.kind === 'rift' ? '#c070ff' : '#ff5a2a') : '#ffa04a';
    if (this.three) {
      this.three.lamp(cx, by - 0.05, h, col, 1.25 * flick, true);
      if (!om) this.three.chimney(cx, by - 0.05, h + 0.3);
    }
    const [sx, sy] = this.worldToScreen(cx, by - 0.05, h);
    this.glows.push({ x: sx, y: sy, r: this.scale * (1.5 + 0.6 * this.night) * flick, rgb: om ? (om.kind === 'rift' ? '200,120,255' : '255,110,60') : '255,170,80', k: 0.7 + 0.5 * this.night });
  }

  /** A landmark's omen (places.ts): a pulsing glow in the threat's colour, motes rising off it in 3D; fainter once it passed. */
  private omenLight(site: PlaceSite, x: number, y: number) {
    const glow = omenGlow(this.g, site.id);
    if (!glow) return;
    const live = glow.k >= 1;
    const cx = x + 0.5;
    const by = y + 0.95;
    const h = placeHeight(site.id) * 0.6;
    const pulse = 0.7 + 0.3 * Math.sin(this.t * (live ? 3.2 : 1.4) + x * 1.3);
    const k = glow.k * pulse;
    const three = this.three;
    if (three) {
      three.lamp(cx, by - 0.1, h, glow.css, 0.9 * k, false, false);
      const om = liveOmen(this.g, site.id);
      if (om && Math.random() < OMEN_MOTES * moteRate(three.quality) * this.frameDt) {
        const cs = OMEN_MOTE_COLORS[om.kind];
        three.mote(cx + (Math.random() - 0.5) * 0.8, by - 0.2 + (Math.random() - 0.5) * 0.4, 0.2, (Math.random() - 0.5) * 0.1, 0.45 + Math.random() * 0.35, (Math.random() - 0.5) * 0.1, cs[(Math.random() * cs.length) | 0], 2.2, 0.05, -0.04, 1.4);
      }
    }
    const [sx, sy] = this.worldToScreen(cx, by - 0.1, h);
    this.glows.push({ x: sx, y: sy, r: this.scale * (live ? 1.8 : 1.3), rgb: glow.rgb, k: k * (0.75 + 0.45 * this.night) });
  }

  /** The 3D tint of a hovered model (the kind's hue brightening it), or none. */
  private hlTint(): Color | undefined {
    if (this.hl <= 0) return undefined;
    const k = HOVER_RGB[this.hlKind];
    return this.hlCol.setRGB(1 + this.hl * k[0], 1 + this.hl * k[1], 1 + this.hl * k[2]);
  }

  /**
   * The Old Lookout in 3D: four braced faces (the ladder in front), a plank deck and a gabled roof, built from the
   * same rows as its 2D sprite, so it stands as a tower from every side instead of one board.
   */
  private drawLookout3D(three: World3D, cx: number, by: number) {
    const tint = this.hlTint();
    const D = LOOKOUT_HALF;
    const PX = 1 / 16;
    const F = Math.PI / 2;
    three.turned(lookoutPart('legs'), cx, by + D, 0, 0, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('back'), cx, by - D, 0, 0, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('slegs'), cx - D, by, 0, F, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('slegs'), cx + D, by, 0, F, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('deck'), cx, by, LOOKOUT_LIFT.deck * PX, 0, 1, 1, tint, LOOKOUT_SLAB);
    const rail = LOOKOUT_LIFT.rail * PX;
    three.turned(lookoutPart('rail'), cx, by + D, rail, 0, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('rail'), cx, by - D, rail, 0, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('srail'), cx - D, by, rail, F, 1, 1, tint, LOOKOUT_FACE);
    three.turned(lookoutPart('srail'), cx + D, by, rail, F, 1, 1, tint, LOOKOUT_FACE);
    if (lampHung(this.g)) {
      three.turned(lookoutLamp(lampLit(this.g)), cx + 8 * PX, by + D, LOOKOUT_LIFT.deck * PX, 0, 1, 1, tint, LOOKOUT_FACE);
      if (thirdLight(this.g) && lampLit(this.g)) three.turned(lookoutBead(), cx - 9 * PX, by + D, (LOOKOUT_LIFT.deck - 1) * PX, 0, 1, 1, tint ?? BEAD_SHINE, LOOKOUT_FACE);
    }
    three.turned(lookoutPart('roof'), cx, by, LOOKOUT_LIFT.roof * PX, 0, 1, 1, tint, LOOKOUT_ROOF_VOX);
  }

  /** The banked forge's coals: a warm light in its mouth (a real light and rising embers in 3D), low once read today. */
  private forgeLight(site: PlaceSite, x: number, y: number) {
    const dim = usedToday(this.g, site.id);
    const mx = x + 0.5 - 0.3;
    const by = y + 0.95;
    const flick = 0.85 + Math.sin(this.t * 5.3 + x) * 0.08 + Math.sin(this.t * 13.1 + y) * 0.05;
    if (this.three) this.three.lamp(mx, by, 0.35, dim ? '#c0502a' : '#ff8a3a', (dim ? 0.35 : 0.8) * flick, !dim, false);
    const [sx, sy] = this.worldToScreen(mx, by, 0.35);
    this.glows.push({ x: sx, y: sy, r: this.scale * (0.7 + 0.3 * this.night), rgb: '255,140,60', k: (dim ? 0.25 : 0.55 + 0.5 * this.night) * flick });
  }

  /** Overlays over the places in view: z's drifting up from a sleeping boar's wallow, sparks from the forge's flue. */
  private placeOverlays(inView: (x: number, y: number) => boolean) {
    const g = this.g;
    if (g.delve) return;
    const ctx = this.ctx;
    for (const site of g.world.places ?? []) {
      if (!inView(site.x, site.y)) continue;
      // classic 2D: a few sparks out of the broken flue while the coals are unread (3D lifts embers off its light)
      if (!this.three && PLACE[site.id]?.kind === 'forge' && !usedToday(g, site.id)) {
        for (let i = 0; i < 3; i++) {
          const ph = (this.t * 0.6 + i / 3 + site.x * 0.11) % 1;
          const [sx, sy] = this.worldToScreen(site.x + 0.5 - 0.4 + Math.sin(ph * 7 + i) * 0.08, site.y + 0.95, 0.95 + ph * 0.8);
          ctx.globalAlpha = (1 - ph) * 0.9;
          ctx.fillStyle = i === 1 ? '#ffd27a' : '#ff8a3a';
          const r = Math.max(1, Math.round(this.zoom * 0.8));
          ctx.fillRect(Math.round(sx), Math.round(sy), r, r);
        }
        ctx.globalAlpha = 1;
      }
      if (!denAsleep(g, site)) continue;
      for (let i = 0; i < 2; i++) {
        const ph = (this.t * 0.45 + i * 0.5 + site.x * 0.13) % 1;
        const [sx, sy] = this.worldToScreen(site.x + 0.7 + ph * 0.5, site.y + 0.6, 0.5 + ph * 0.9);
        ctx.save();
        ctx.globalAlpha = Math.min(1, ph * 4) * (1 - ph) * 0.95;
        ctx.font = `bold ${Math.round(7 + this.zoom * (2 + ph * 2))}px 'Cut Line', sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(20,14,10,0.8)';
        ctx.strokeText('z', sx, sy);
        ctx.fillStyle = '#efe6c8';
        ctx.fillText('z', sx, sy);
        ctx.restore();
      }
    }
  }

  private drawNode(n: GatherNode) {
    this.hl = n.charges > 0 ? this.hlFor(n) : 0;
    // (after dark, what can be gathered now near the player is found: nightglint.ts)
    const found = this.night > 0 && n.charges > 0 && this.g.level(n.def.skill) >= n.def.level;
    this.lit = found ? foundLight(this.night, Math.hypot(n.x + 0.5 - this.g.p.x, n.y + 0.5 - this.g.p.y), foundMost(nodeColor(n.def.id))) : 1;
    try {
      this.drawNodeModel(n);
      if (this.lit > 1 && !this.calm) this.foundGlint(n);
    } finally {
      this.hl = 0;
      this.lit = 1;
    }
  }

  /** A small glint now and then on what was found in the dark. */
  private foundGlint(n: GatherNode) {
    const k = this.night * foundSpark(this.t, n.x, n.y);
    if (k < 0.05) return;
    const [sx, sy] = this.worldToScreen(n.x + 0.62, n.y + 1, n.def.skill === 'logging' ? 0.9 : n.def.skill === 'fishing' ? 0.4 : 0.45);
    const px = Math.max(1, Math.round(this.zoom));
    const { ctx } = this;
    ctx.fillStyle = '#fff3c4';
    ctx.globalAlpha = k;
    ctx.fillRect(sx - px, sy, 3 * px, px);
    ctx.fillRect(sx, sy - px, px, 3 * px);
    ctx.globalAlpha = 1;
  }

  private drawNodeModel(n: { def: { id: string; skill: string }; x: number; y: number; charges: number }) {
    const cx = n.x + 0.5;
    const by = n.y + 1;
    const dep = n.charges <= 0;
    if (n.def.skill === 'logging') {
      const [kind, leaf, trunk] = TREE_LOOK[n.def.id];
      this.shadow(cx, by - 0.1, 1.3);
      if (dep) this.drawSprite(treeSprite('stump', leaf, trunk, variantAt(n.x, n.y)), cx, by);
      else {
        // 3D: the crown keeps the sky off the ground around the trunk (felled trees take their shade with them)
        this.groundShade(cx, by - 0.05, TREE_SHADE);
        this.drawTall(treeSprite(kind, leaf, trunk, variantAt(n.x, n.y)), n.x, n.y, cx, by, treeScaleAt(n.x, n.y), kind === 'pine' || kind === 'iron' ? FELL_PINE : FELL_TREE);
      }
    } else if (n.def.skill === 'herbalism') {
      const [shape, leaf, flower] = HERB_LOOK[n.def.id] ?? HERB_LOOK.herb_dawnpetal;
      // in 3D the herb bends in the wind (vertex sway); classic 2D nudges the whole sprite
      const sway = dep || this.three ? 0 : Math.sin(this.t * 1.6 + n.x * 1.7 + n.y) * 0.03;
      this.drawSprite(herbSprite(shape, leaf, flower, dep), cx + sway, by - 0.05, 1, 1, undefined, dep ? undefined : SWAY_HERB);
      if (!dep && n.def.id === 'herb_emberthistle' && Math.sin(this.t * 3 + n.y) > 0.9) {
        const [sx, sy] = this.worldToScreen(cx + 0.1, by - 0.6);
        this.ctx.fillStyle = '#ffb060';
        this.ctx.fillRect(sx, sy, 2, 2);
      }
    } else if (n.def.skill === 'stonewright') {
      const [rock, moss] = CRAG_LOOK[n.def.id] ?? CRAG_LOOK.crag_field;
      this.shadow(cx, by - 0.1, 1.1);
      this.drawSprite(cragSprite(rock, moss, dep, variantAt(n.x, n.y)), cx, by);
    } else if (n.def.skill === 'mining') {
      const [rock, ore] = ROCK_LOOK[n.def.id];
      this.drawSprite(rockSprite(rock, ore, dep, variantAt(n.x, n.y)), cx, by);
      if (!dep && Math.sin(this.t * 2 + n.x) > 0.95) {
        const [sx, sy] = this.worldToScreen(cx + 0.15, by - 0.5);
        this.ctx.fillStyle = '#fff';
        this.ctx.fillRect(sx, sy, 2, 2);
      }
    } else {
      if (dep) return;
      const [sx, sy] = this.worldToScreen(cx, n.y + 0.55);
      const ctx = this.ctx;
      const s = this.scale;
      // in 3D the rings spread on the water itself (2D rings where it cannot: ice holes, the lowest quality)
      const rings3d = !!this.three?.fishSpot(cx, n.y + 0.55, n.def.id === 'fish_glow');
      ctx.strokeStyle = n.def.id === 'fish_glow' ? 'rgba(120,255,230,0.8)' : 'rgba(230,245,255,0.7)';
      ctx.lineWidth = 1.5;
      if (!rings3d) for (let i = 0; i < 2; i++) {
        const ph = (((this.t * 0.7 + i * 0.5) % 1) + 1) % 1;
        ctx.globalAlpha = 1 - ph;
        ctx.beginPath();
        ctx.ellipse(sx, sy, s * 0.15 + ph * s * 0.35, s * 0.07 + ph * s * 0.15, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // little fish flick
      if (Math.sin(this.t * 1.3 + n.x * 3) > 0.97) {
        ctx.fillStyle = '#cfe8ff';
        ctx.fillRect(sx - 3, sy - s * 0.3, 6, 3);
      }
    }
  }

  /** The clay cut beside each shoal, looked up once (a shoal with none is asked again), and its hollow (half, whole). */
  private cuts = new WeakMap<GatherNode, { cut: ClayCut; hollow: [HTMLCanvasElement?, HTMLCanvasElement?] }>();

  private cutOf(n: GatherNode) {
    let e = this.cuts.get(n);
    if (!e) {
      const cut = clayCut(this.g.world, n);
      if (!cut) return undefined;
      this.cuts.set(n, (e = { cut, hollow: [] }));
    }
    return e;
  }
  private cutStateOf(n: GatherNode) {
    const d = clayDug(this.g, n);
    return d ? cutState(CUT_HOLDS - d[0], this.g.now - d[1]) : 0;
  }

  /** What was dug of a cut, over its painted ground. */
  private clayMark(n: GatherNode) {
    const e = this.cutOf(n);
    const st = e ? this.cutStateOf(n) : 0;
    if (!e || !st) return;
    const pic = (e.hollow[st - 1] ??= cutHollow(this.g.world, e.cut, st === 1));
    // (in 3D a quad of its own, not the ground layer: that one is filtered soft)
    if (this.three) return this.three.lightPool(e.cut.x + 0.5, e.cut.y + 0.5, HOLLOW, HOLLOW * Math.sin(PITCH), 1, pic);
    const [sx, sy] = this.worldToScreen(e.cut.x - CUT_REACH, e.cut.y - CUT_REACH);
    this.ctx.drawImage(pic, sx, sy, HOLLOW * this.scale, HOLLOW * this.scale);
  }

  /** The clods stacked by a cut's lip: all, one, or none left. */
  private clayClods(n: GatherNode, list: { y: number; f: () => void }[]) {
    const e = this.cutOf(n);
    const st = e ? this.cutStateOf(n) : 2;
    if (!e || st === 2) return;
    const { x, y, clay } = e.cut;
    const [ix, iy] = [x - n.x, y - n.y];
    for (let i = 0; i < (st ? 1 : CLODS.length); i++) {
      const [along, back] = CLODS[i];
      const cx = x + 0.5 + ix * back + iy * along;
      const cy = y + 0.65 + iy * back + ix * along;
      list.push({ y: cy, f: () => this.drawSprite(clodSprite(clay), cx, cy) });
    }
  }

  /** The heat of the player's fire, worked out once a second (or a new log): fireAt walks the seconds since the last one. */
  private fireSeen = { now: -1, at: -1, h: -1, f: 0, heat: 0 };

  /** The mouth's glow and smoke while the player's own fire burns: in the Kiln's own hearth, in the solo world the yard's kiln. */
  private kilnFire(cw: number, ch: number) {
    const g = this.g;
    const k = g.p.kiln;
    const ware = k && WARE[k.w];
    if (!k || !ware || g.delve) return;
    let st: Station | undefined;
    for (const x of g.world.stations)
      if (x.id === 'kiln' || (!g.chunked && x.id === 'yard')) {
        st = x;
        break;
      }
    if (!st) return;
    const c = this.fireSeen;
    const now = Math.floor(g.now);
    if (c.now !== now || c.at !== k.at || c.h !== k.h || c.f !== (k.f ?? 0)) {
      c.now = now;
      c.at = k.at;
      c.h = k.h;
      c.f = k.f ?? 0;
      c.heat = fireAt(k, ware, g.level('kilncraft'), now).heat;
    }
    if (c.heat <= 0) return;
    // the yard's stands on the house's front: found from the foot of the wall, the same in both views; the Kiln's is a forge's
    const own = st.id === 'kiln' ? forgeHearth(st.w, st.h) : null;
    const mx = st.bx + (own ? own.x : (YARD_KILN_X + KILN_MOUTH.x) / TS);
    const my = st.by + (own ? own.z : st.h);
    const [sx, foot] = this.worldToScreen(mx, my);
    const s = this.scale;
    const sy = own ? this.worldToScreen(mx, my, own.h)[1] : foot + (KILN_MOUTH.y * s) / TS;
    if (sx < -s * 3 || sx > cw + s * 3 || sy < -s * 3 || sy > ch + s * 3) return;
    // firelight on the grass, low and wide, as a lantern's pool is (3D: on the ground, with a lamp for the wall)
    const a = hearthGlow(c.heat, this.night, this.t);
    if (this.three) {
      this.three.lamp(mx, my + 0.2, 0.7, kilnLight(c.heat), 0.15 + c.heat / 900, false, false);
      this.three.lightPool(mx, my + 0.5, HEARTH.w, HEARTH.h, a, hearthDisc());
      if (own) this.three.chimney(mx, st.by + own.topZ, own.top * VS);
      else this.three.chimney(mx, my + 0.12, 0.72);
    } else {
      this.ctx.globalAlpha = a;
      this.ctx.drawImage(hearthDisc(), sx - (HEARTH.w * s) / 2, foot + 0.35 * s - (HEARTH.h * s) / 2, HEARTH.w * s, HEARTH.h * s);
      this.ctx.globalAlpha = 1;
      // (it rises from 9 px over the point it is given: the yard kiln's dome)
      drawKilnSmoke(this.ctx, sx, own ? this.worldToScreen(mx, st.by + own.topZ, own.top)[1] + (9 * s) / TS : sy, s, c.heat, kilnWind(g.now), this.t, this.night);
    }
    drawKilnFire(this.ctx, sx, sy, s, c.heat, this.t, own ? HEARTH_WIDE : 1);
  }

  /** Coloured ring under a party member's feet (shared per party). */
  private partyRing(x: number, y: number, color: string) {
    const [sx, sy] = this.worldToScreen(x, y);
    const ctx = this.ctx;
    const t = this.scale;
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, this.zoom * 0.6);
    ctx.beginPath();
    ctx.ellipse(sx, sy, t * 0.42, t * 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private textWidths = new Map<string, Map<string, number>>();
  private textWidthN = 0;
  /** Text width in `font`, measured once (names repeat every frame); a zoom change brings new fonts, so it is capped. */
  private textW(ctx: CanvasRenderingContext2D, font: string, text: string): number {
    let m = this.textWidths.get(font);
    if (!m) this.textWidths.set(font, (m = new Map()));
    let w = m.get(text);
    if (w === undefined) {
      if (++this.textWidthN > 4000) {
        this.textWidths.clear();
        this.textWidths.set(font, (m = new Map()));
        this.textWidthN = 1;
      }
      ctx.font = font;
      w = signWidth(ctx, text);
      m.set(text, w);
    }
    return w;
  }

  /** Queue a name label; `flushLabels` places them by priority so busy spots stay readable. */
  /** `h`: how high over their feet (tiles) a tag at (x, y) stands, for it to keep over their head all over the 3D view. */
  private nameTag(x: number, y: number, text: string, color: string, sub?: string, key = text, prio = 0, glyph?: { t: string; c: string }, h = 0) {
    if (this.zoom < 1.6) return;
    const p = this.g.p;
    const d = Math.hypot(x - p.x, y - p.y);
    // the one under the pointer jumps the queue, then those beside it, then nearer ones
    const rank = key === this.hotKey ? Math.min(prio, -450) : this.hoveredTag(x, y) ? Math.min(prio, -400) : prio;
    // the player, their party, their target, hovered units and named foes never recede; others fade with distance
    const crowd = color === ADV_NAME && rank >= -100;
    // (Scale 4) an ordinary adventurer beyond the tag radius wears no name: it eases out (crowdlod.ts)
    let far = rank < -100 ? 1 : crowd && !crowdTagged(d, false) ? 0 : labelFade(d, this.farZo);
    if (crowd && far > 0) {
      // (counted before they thin out, or the count would sway with what it decides)
      if (Math.abs(x - p.x) < this.viewHW && Math.abs(y + h - p.y) < this.viewHH) this.crowdN++;
      far *= crowdFar(d, this.reach);
      if (far > 0 && this.three && this.unseen(key, x, y + h)) far = 0;
    }
    // far away and already faded out: no label work at all
    if (far < 0.03 && !this.labelAlpha.has(key)) return;
    const [sx, sy] = this.worldToScreen(x, y + h, h);
    let l = this.labelPool[this.labels.length];
    if (!l) this.labelPool.push((l = { free: false, shown: 0, sx: 0, sy: 0, text: '', color: '', key: '', prio: 0, far: 1, crowd: false, d: 0, pal: false }));
    l.sx = sx;
    l.sy = sy;
    l.text = text;
    l.color = color;
    l.sub = sub;
    l.key = key;
    l.prio = rank + d - (crowd && (this.labelAlpha.get(key) ?? 0) > HELD_FROM ? HELD_RANK : 0);
    l.d = d;
    l.far = far;
    l.glyph = glyph;
    l.crowd = crowd;
    l.pal = prio === PAL_PRIO;
    this.labels.push(l);
  }

  /** Whether that person is out of sight behind a house: asked five times a second, each in their own time. */
  private unseen(key: string, x: number, y: number): boolean {
    // (the time to ask again, below 0 while they are hidden)
    const was = this.sightAt.get(key);
    if (was !== undefined && this.t < Math.abs(was)) return was < 0;
    if (this.sightAt.size > 400) this.sightAt.clear();
    const hid = this.three!.outOfSight(x, y);
    const next = this.t + 0.15 + (this.sightAt.size % 8) * 0.0125;
    this.sightAt.set(key, hid ? -next : next);
    return hid;
  }

  /** Is the cursor over the unit whose name tag would stand at (x, y)? */
  private hoveredTag(x: number, y: number): boolean {
    const h = this.hover;
    return !!h && Math.hypot(x - h.wx, y + 1 - h.wy) < 1.2;
  }

  /** Would a unit's name tag at (x, y) show at all (always when `keep`)? Lets callers skip building its text. */
  private tagShows(x: number, y: number, keep: boolean): boolean {
    if (this.zoom < 1.6) return false;
    if (keep || this.farZo <= 0) return true;
    const p = this.g.p;
    return labelFade(Math.hypot(x - p.x, y - p.y), this.farZo) >= 0.03 || this.hoveredTag(x, y);
  }

  /**
   * tagShows for an adventurer's name (Scale 4 crowd LOD): an ordinary one well past the tag radius skips building its
   * text at all (just past it, its tag is still queued so it can ease out).
   */
  private advTagShows(x: number, y: number, keep: boolean): boolean {
    if (!keep) {
      const p = this.g.p;
      if (!crowdTagged(Math.hypot(x - p.x, y - p.y) - 1.5, false) && !this.hoveredTag(x, y)) return false;
    }
    return this.tagShows(x, y, keep);
  }

  /** Is this adventurer of the player's own company? Then where they stand is noted: no station's name covers them (`standing`). */
  private company(id: string, x: number, y: number): boolean {
    if (!this.pals.has(id)) return false;
    const f = (this.palFeet[this.palN++] ??= { x, y, key: '' });
    f.x = x;
    f.y = y + 0.05;
    f.key = 'a' + id;
    return true;
  }

  /** The feet trees and walls must not hide this frame: the player's, and their target's while they fight it. */
  private footing() {
    const g = this.g;
    const f = this.feet;
    f[0] = g.p.x;
    f[1] = g.p.y + 0.05;
    this.feetN = 1;
    this.palN = 0;
    palsOf(this.pals, refOf(g), g.sim.parties.playerParty?.members, bandOf(g)?.run?.mates);
    const a = g.action;
    if (a?.type === 'attack' && !a.monster.dead) {
      f[2] = a.monster.x;
      f[3] = a.monster.y + 0.05;
      this.feetN = 2;
    }
    // what a tall tree must not swallow near the player either: a beast on its feet, a thing to pick up
    let k = 0;
    const s = this.shy;
    const near = (x: number, y: number, d: number) => {
      if (k < SHY_MAX && Math.abs(x - g.p.x) < d && Math.abs(y - g.p.y) < d) (s[k * 2] = x), (s[k * 2 + 1] = y), k++;
    };
    for (const l of g.loot) near(l.x, l.y + 0.3, 8);
    for (const m of g.monsters) if (!m.dead && !m.lurk) near(m.x, m.y + 0.05, 6);
    this.shyN = k;
    if (this.seeA.size > 64) this.seeA.clear();
    // (3D) houses turn see-through over the target's feet too, not only the player's
    this.three?.alsoSee(this.feetN > 1, f[2], f[3]);
  }

  /**
   * The opacity of a tree or a wall (sprite `spr` with its bottom centre at (cx, by), drawn `scale` times, sorted at
   * depth `back`; `key` its tile) this frame: see-through only while it hides the feet of the player or their target,
   * eased in and out. Cheap when nothing is near: a box test per foot, the pixels only over the feet.
   */
  private seeThrough(key: number, spr: HTMLCanvasElement, cx: number, by: number, scale: number, back: number, tall = false): number {
    let hid = false;
    const f = this.feet;
    const k = TS / scale;
    for (let i = 0; i < this.feetN && !hid; i++) {
      const fx = f[i * 2];
      const fy = f[i * 2 + 1];
      if (fy >= back || fy <= by - spr.height / k || Math.abs(fx - cx) > spr.width / (2 * k) + 0.15) continue;
      const px = spritePixels(spr)?.data;
      hid = !!px && hidesFeet(px, spr.width, spr.height, cx, by, scale, back, fx, fy);
    }
    if (tall) for (let i = 0; i < this.shyN && !hid; i++) {
      const fx = this.shy[i * 2], fy = this.shy[i * 2 + 1];
      if (fy >= back || fy <= by - spr.height / k || Math.abs(fx - cx) > spr.width / (2 * k) + 0.15) continue;
      const px = spritePixels(spr)?.data;
      hid = !!px && hidesFeet(px, spr.width, spr.height, cx, by, scale, back, fx, fy);
    }
    const cur = this.seeA.size ? this.seeA.get(key) : undefined;
    if (cur === undefined && !hid) return 1;
    const a = easeSee(cur ?? 1, hid, this.frameDt);
    if (a >= 1) this.seeA.delete(key);
    else this.seeA.set(key, a);
    return a;
  }

  /** Draw queued labels: most important first, skipping any that would overlap one already placed; fades smoothly. */
  // ------------------------------------------------------------- goal marker
  private gm: { tgt: GoalTarget | null; at: number; x: number; y: number; a: number; key: string } = { tgt: null, at: 0, x: 0, y: 0, a: 0, key: '' };
  /** Finds (a few times a second) and eases the current goal's target; null when there is nothing to show. */
  private updateGoalMarker(dt: number): (GoalTarget & { a: number; h: number }) | null {
    const g = this.g;
    const m = this.gm;
    // one marker: the guided goal's, else the pinned quest's (quests.ts markerSpec, the coexistence rule)
    const goal = shownMarker(g);
    if (this.t >= m.at || (goal?.key ?? '') !== m.key) {
      m.at = this.t + 0.4;
      const key = goal?.key ?? '';
      const found = goal?.spec ? markerTarget(g, goal.spec) : null;
      // out of a walled town the way is by a gate
      const w = g.world;
      const tgt = found && throughGate(found, g.p.x, g.p.y, w.gates, w.inWalls && ((x, y) => w.inWalls!(x, y)));
      // a new target (or the first one) appears in place instead of gliding across the map
      if (tgt && (!m.tgt || key !== m.key || Math.hypot(tgt.x - m.x, tgt.y - m.y) > 6)) (m.x = tgt.x), (m.y = tgt.y), (m.a = Math.min(m.a, 0.2));
      m.tgt = tgt;
      m.key = key;
    }
    const tgt = m.tgt;
    // calm down once the player is doing it (standing by it is not enough: goalmarker.ts)
    const want = !tgt || markerQuiet(tgt, g.action, g.p.x, g.p.y) ? 0 : 1;
    m.a += (want - m.a) * Math.min(1, dt * 4);
    if (!tgt || m.a < 0.02) return null;
    const k = Math.min(1, dt * 6);
    m.x += (tgt.x - m.x) * k;
    m.y += (tgt.y - m.y) * k;
    // chevron height above the target (the 3D camera looks down more steeply, so things read shorter)
    const flat = !this.three ? 1 : 0.6;
    const h = tgt.kind === 'station' ? 1.1 : tgt.kind === 'monster' ? 0.9 : tgt.kind === 'spot' ? (PLACE[tgt.ref] ? placeHeight(tgt.ref) * flat + 0.5 : 0.6) : tgt.ref.startsWith('tree_') ? 2.1 * flat : tgt.ref.startsWith('rock_') ? 1.1 * flat : 0.75;
    return { ...tgt, x: m.x, y: m.y, a: m.a, h };
  }

  /** A chunked realm (dev, the R1 gate walk): the far marks (refreshed 5 times a second) and the goal pin. */
  private farList: FarMark[] = [];
  private farAt = -1;
  private realmMarks(cw: number, ch: number) {
    const g = this.g;
    if (g.delve) return;
    if (this.t >= this.farAt) {
      this.farAt = this.t + 0.2;
      farMarks(g, this.farList);
    }
    const v = { ctx: this.ctx, cw, ch, t: this.t, px: g.p.x, py: g.p.y, toScreen: (x: number, y: number, h?: number) => this.worldToScreen(x, y, h), hud: () => this.hudRects() };
    drawFarMarks(v, this.farList);
    const pin = g.world.guide?.pin;
    this.chip = pin && !pageGoals.way && !pageGoals.look ? drawGoalPin(v, pin) : null;
  }

  /** Where the road's chip was painted last (it goes over the names), and what the services' names keep clear of. */
  private chip: Rect | null = null;
  private nameHud: Rect[] = [];
  private hudCache: { at: number; rects: Rect[] } = { at: -1, rects: [] };
  /** Screen rectangles of the HUD panels, so the edge arrow never hides under them (refreshed twice a second). */
  private hudRects(): Rect[] {
    const c = this.hudCache;
    if (this.t < c.at) return c.rects;
    c.at = this.t + 0.5;
    c.rects = [];
    const cr = this.canvas.getBoundingClientRect();
    for (const el of document.querySelectorAll<HTMLElement>('#pframe, #mapbox, #menubar, #goals, #hotbar, #actionbar, #chat, #rift, #wboss, #resident, #towncard, #wayside')) {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) c.rects.push({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height });
    }
    return c.rects;
  }

  /** The hovered station's ground ring: a rounded outline around its footprint, gently pulsing, in the hover blue. */
  private stationRing(ctx: CanvasRenderingContext2D, s: number, st: Station) {
    const r = stationRingRect(st, !!this.three);
    const [x0, y0] = this.worldToScreen(r.x0, r.y0);
    const [x1, y1] = this.worldToScreen(r.x1, r.y1);
    const pulse = 0.75 + 0.25 * Math.sin(this.t * 5);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x0, y0, x1 - x0, y1 - y0, s * 0.35);
    ctx.fillStyle = `rgba(110,160,255,${(0.1 * pulse).toFixed(3)})`;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, s * 0.06);
    ctx.strokeStyle = `rgba(150,190,255,${(0.75 * pulse).toFixed(3)})`;
    ctx.stroke();
    ctx.restore();
  }

  private goalRing(ctx: CanvasRenderingContext2D, s: number, gm: { x: number; y: number; a: number; kind: string }) {
    const [x, y] = this.worldToScreen(gm.x, gm.y);
    const base = gm.kind === 'station' ? 0.55 : 0.42;
    ctx.save();
    ctx.lineWidth = Math.max(1.5, s * 0.05);
    // a steady faint ring plus one slow ripple
    ctx.strokeStyle = `rgba(255,226,150,${0.45 * gm.a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s * base, s * base * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ph = (this.t * 0.6) % 1;
    ctx.strokeStyle = `rgba(255,226,150,${0.6 * (1 - ph) * gm.a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s * base * (1 + ph * 0.6), s * base * 0.5 * (1 + ph * 0.6), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** The station whose name or plate is painted at the screen point (none that is see-through: the player is under it). */
  private signAt(sx: number, sy: number): Station | null {
    for (let i = this.signBoxN - 1; i >= 0; i--) {
      const b = this.signBoxes[i], key = this.signKeys[i];
      if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h && !this.signSee.has(key) && 'bx' in key) return key as Station;
    }
    return null;
  }
  /** The stations' names and plates of this frame, for the pointer to keep off. */
  private signRects(): Rect[] {
    this.signBoxes.length = this.signBoxN;
    return this.signBoxes;
  }
  /** How far the goal's pointer and its label stand from their plain places (px), eased; at once when the pointer is new. */
  private goalAt: Record<'up' | 'back' | 'x' | 'y', { v: number; t: number }> = { up: { v: 0, t: -1 }, back: { v: 0, t: -1 }, x: { v: 0, t: -1 }, y: { v: 0, t: -1 } };
  private heroBox: Rect[] = [{ x: 0, y: 0, w: 0, h: 0 }];
  private glide(k: 'up' | 'back' | 'x' | 'y', to: number): number {
    const o = this.goalAt[k];
    o.v = this.calm || this.t - o.t > 0.3 ? to : o.v + (to - o.v) * Math.min(1, this.frameDt * 8);
    o.t = this.t;
    return o.v;
  }

  /** A bobbing chevron over the target when on screen, a small edge arrow toward it when not. */
  private goalPointer(gm: GoalTarget & { a: number; h: number }, cw: number, ch: number) {
    const ctx = this.ctx;
    const g = this.g;
    const [gx, gy] = this.worldToScreen(gm.x, gm.y);
    const pad = cw < 600 ? 30 : 44;
    // a land is pointed at by direction only: the arrow at the screen's edge, even when its border is in view
    const inView = gm.kind !== 'zone' && gx > pad && gx < cw - pad && gy > pad && gy < ch - pad;
    // (a door under a HUD panel is out of sight too: an arrow beside the panel says where)
    const [mx, my] = this.worldToScreen(gm.x, gm.y, gm.h + 0.35);
    const onScreen = inView && !covered(mx, my, this.hudRects(), 6);
    const gold = GOLD;
    ctx.save();
    ctx.globalAlpha = 0.9 * gm.a;
    ctx.lineJoin = 'round';
    if (onScreen) {
      const bob = Math.sin(this.t * 2.6) * 0.12;
      const at = this.worldToScreen(gm.x, gm.y, gm.h + 0.35 + bob);
      const r = Math.max(6, Math.min(11, 5 + this.zoom * 2));
      // (it goes up over a station's name, and glides there)
      const hw = r * 2 + 4, hh = r * 0.9 + 4;
      const signs = this.signRects();
      let up = liftOver(at[0], at[1], hw, hh, signs);
      // (and over the player's head and name when they stand before it)
      const [ux, uy] = this.worldToScreen(g.p.x, g.p.y);
      const u = this.heroBox[0], tall = this.scale * (this.three ? 1.25 : 1.6) + 14;
      (u.x = ux - this.scale * 0.45), (u.y = uy - tall), (u.w = this.scale * 0.9), (u.h = tall);
      const over = liftOver(at[0], at[1] - up, hw, hh, this.heroBox);
      if (over) up += over + liftOver(at[0], at[1] - up - over, hw, hh, signs);
      const x = at[0], y = at[1] - this.glide('up', up);
      ctx.beginPath();
      ctx.moveTo(x - r, y - r * 0.9);
      ctx.lineTo(x, y);
      ctx.lineTo(x + r, y - r * 0.9);
      ctx.lineTo(x, y - r * 0.45);
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20,14,6,0.75)';
      ctx.stroke();
      ctx.fillStyle = gold;
      ctx.fill();
    } else {
      // direction on screen from the player toward the target (robust in 3D: project a short step, not the far point)
      const d = Math.hypot(gm.x - g.p.x, gm.y - g.p.y) || 1;
      const [ax, ay] = this.worldToScreen(g.p.x, g.p.y);
      const [bx, by] = this.worldToScreen(g.p.x + ((gm.x - g.p.x) / d) * 3, g.p.y + ((gm.y - g.p.y) / d) * 3);
      let e = inView ? ([mx, my] as [number, number]) : edgePoint(ax, ay, bx - ax, by - ay, cw, ch, pad);
      if (e) e = avoidRects(ax, ay, e[0], e[1], this.hudRects(), 18);
      if (e) {
        const ang = Math.atan2(by - ay, bx - ax);
        const pulse = 1 + Math.sin(this.t * 2.6) * 0.06;
        // off the stations' names: a little back along its way
        const back = this.glide('back', drawBack(ax, ay, e[0], e[1], this.signRects(), 18, 110));
        const far = Math.hypot(ax - e[0], ay - e[1]) || 1;
        const ex = e[0] + ((ax - e[0]) / far) * back, ey = e[1] + ((ay - e[1]) / far) * back;
        // a gold dart, cut out of the black block
        ctx.translate(ex, ey);
        ctx.rotate(ang);
        dart(ctx, 14 * pulse);
        ctx.lineWidth = 8;
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        // the target's name, on the inner side of the arrow
        const label = `${gm.label} · ${Math.round(gm.dist)}m`;
        ctx.font = "700 14px 'Cut Line', sans-serif";
        const tw = ctx.measureText(label).width;
        const town = this.inTown;
        const spot = labelSpot(ex, ey, ang, tw / 2 + (town ? 9 : 2), town ? 13 : 9, 19, cw, ch, this.hudRects(), this.signRects());
        const lx = ex + this.glide('x', spot[0] - ex), ly = ey + this.glide('y', spot[1] - ey);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (town) {
          // on the plate of the road's marks (realmmarks.ts): it reads over the roofs' names
          plate(ctx, lx - tw / 2 - 9, ly - 11, tw + 18, 21, gold);
        } else {
          ctx.lineWidth = 3;
          ctx.strokeStyle = INK;
          ctx.strokeText(label, lx, ly);
        }
        ctx.fillStyle = '#eef0e2';
        ctx.fillText(label, lx, ly);
      }
    }
    ctx.restore();
  }

  /**
   * Name tags pre-drawn with their dark outline into one atlas canvas (shelf-packed rows), by font, colour and text.
   * One big source keeps drawImage on the GPU (small canvases each cost an upload); full or zoomed: start over.
   */
  /** Pre-drawn outlined texts in the atlas, by font, colour, outline colour and text (maps: no key string per call). */
  private textSprites = new Map<string, Map<string, Map<string, Map<string, AtlasText>>>>();
  /** Pre-drawn name tags with their second line (a level), by colour, name and line: one copy per tag, not two. */
  private tagSprites = new Map<string, Map<string, Map<string, AtlasText>>>();
  private labelFont = '';
  private tagKey = '';
  private atlas: HTMLCanvasElement | null = null;
  private atlasCtx: CanvasRenderingContext2D | null = null;
  private shelf = { x: 0, y: 0, h: 0 };

  private resetAtlas() {
    this.textSprites.clear();
    this.tagSprites.clear();
    this.shelf.x = this.shelf.y = this.shelf.h = 0;
    this.atlasCtx?.clearRect(0, 0, ATLAS, ATLAS);
  }

  /**
   * Outlined text centred on x with its baseline at y, as strokeText + fillText would draw it, but copied from the
   * atlas: a busy view redraws a hundred name tags every frame.
   */
  private outlinedText(font: string, px: number, color: string, text: string, x: number, y: number, stroke = STROKE, t?: AtlasText, inside = false) {
    t ??= level(level(level(this.textSprites, font), color), stroke).get(text);
    if (!t) {
      const pad = 3;
      const tw = this.textW(this.ctx, font, text);
      const w = Math.min(ATLAS, Math.ceil(tw) + pad * 2);
      const base = pad + px;
      const o = this.atlasRoom(w, Math.ceil(px * 1.45) + pad * 2);
      o.font = font;
      o.textAlign = 'center';
      o.textBaseline = 'alphabetic';
      o.lineWidth = 3;
      o.strokeStyle = stroke;
      strokeSigned(o, text, this.shelf.x + w / 2, this.shelf.y + base);
      o.fillStyle = color;
      fillSigned(o, text, this.shelf.x + w / 2, this.shelf.y + base);
      t = this.atlasTake(w, Math.ceil(px * 1.45) + pad * 2, base, tw, 0);
      // a reset while making room dropped the maps: file it in the live ones
      level(level(level(this.textSprites, font), color), stroke).set(text, t);
    }
    if (inside) {
      // (what it is said of is on the screen: so are all its words. What happens out of sight stays there)
      const cw = this.canvas.width;
      if (x >= 0 && x <= cw) x = Math.max(Math.min(x, cw - t.w / 2 - 2), t.w / 2 + 2);
      if (y >= 0) y = Math.max(y, t.base + 2);
    }
    this.ctx.drawImage(this.atlas!, t.x, t.y, t.w, t.h, Math.round(x - t.w / 2), Math.round(y - t.base), t.w, t.h);
  }

  /**
   * A name tag and its second line in the label fonts (`big` over `small`, `lh` apart) as one copy from the atlas,
   * centred on x with the name's baseline at y: exactly what two outlinedText calls would draw.
   */
  private tagText(big: string, bigPx: number, small: string, smallPx: number, lh: number, color: string, text: string, sub: string, x: number, y: number, t?: AtlasText, key = color) {
    t ??= level(level(this.tagSprites, key), text).get(sub);
    if (!t) {
      const pad = 3;
      const tw = this.textW(this.ctx, big, text);
      const sw = this.textW(this.ctx, small, sub);
      const w = Math.min(ATLAS, Math.ceil(Math.max(tw, sw)) + pad * 2);
      const base = pad + bigPx;
      const h = base + lh + Math.ceil(smallPx * 0.45) + pad;
      const o = this.atlasRoom(w, h);
      const cx = this.shelf.x + w / 2;
      const cy = this.shelf.y + base;
      o.textAlign = 'center';
      o.textBaseline = 'alphabetic';
      o.lineWidth = 3;
      o.strokeStyle = 'rgba(0,0,0,0.75)';
      o.font = big;
      strokeSigned(o, text, cx, cy);
      o.fillStyle = color;
      fillSigned(o, text, cx, cy);
      o.font = small;
      strokeSigned(o, sub, cx, cy + lh);
      o.fillStyle = '#c8c8c8';
      fillSigned(o, sub, cx, cy + lh);
      t = this.atlasTake(w, h, base, tw, sw);
      level(level(this.tagSprites, key), text).set(sub, t);
    }
    this.ctx.drawImage(this.atlas!, t.x, t.y, t.w, t.h, Math.round(x - t.w / 2), Math.round(y - t.base), t.w, t.h);
  }

  /** Room for a w × h text on the atlas shelf (`shelf.x/y` is where it goes; a full atlas starts over). */
  private atlasRoom(w: number, h: number): CanvasRenderingContext2D {
    if (!this.atlas) {
      this.atlas = document.createElement('canvas');
      this.atlas.width = this.atlas.height = ATLAS;
      this.atlasCtx = this.atlas.getContext('2d')!;
    }
    const sh = this.shelf;
    if (sh.x + w > ATLAS) {
      sh.x = 0;
      sh.y += sh.h;
      sh.h = 0;
    }
    if (sh.y + h > ATLAS) this.resetAtlas();
    return this.atlasCtx!;
  }
  /** Book the w × h text just drawn at the shelf's spot. */
  private atlasTake(w: number, h: number, base: number, tw: number, sw: number): AtlasText {
    const sh = this.shelf;
    const t = { x: sh.x, y: sh.y, w, h, base, tw, sw };
    sh.x += w;
    sh.h = Math.max(sh.h, h);
    return t;
  }

  /** The scrolls over the residents and waysiders who have a quest for this player: the same size at any zoom, over the name or the head. */
  private flushScrolls() {
    const { scrolls, list } = this.residents;
    if (!scrolls.size) return;
    let last = '';
    for (const r of list) {
      // (the wardens are one card: one scroll, over the first)
      if (!r.out || r.seat === last || !scrolls.has(r.seat)) continue;
      last = r.seat;
      this.scrollOver(r.x, r.y - r.top, r.body.key);
    }
    if (this.g.delve) return;
    // (scrollsOf gives every person with something for you, the three outside the walls with the seats)
    for (const p of this.waysiders.list) if (p.out && (scrolls as ReadonlySet<string>).has(p.id)) this.scrollOver(p.x, p.y - p.top, p.body.key);
  }

  /** One scroll, over the head at (x, y), clear of the name `key` while it shows. */
  private scrollOver(x: number, y: number, key: string) {
    const spr = scrollSprite(), w = spr.width * 2, h = spr.height * 2;
    const bob = this.reducedMotion && this.reducedMotion.matches ? 0 : Math.round(Math.sin(this.t * 2.6) * 2);
    const named = this.zoom < 1.6 ? 0 : this.labelAlpha.get(key) ?? 0;
    const [sx, sy] = this.worldToScreen(x, y);
    const over = sy - 4 - named * (2 * (11 + this.zoom) + 5);
    this.ctx.drawImage(spr, Math.round(sx - w / 2), Math.round(over - h) + bob, w, h);
  }

  private flushLabels(dt: number) {
    const L = this.labels;
    if (!L.length && !this.labelAlpha.size) return this.placed.clear();
    const ctx = this.ctx;
    L.sort((a, b) => a.prio - b.prio);
    const bigPx = Math.round(9 + this.zoom * 1.4);
    const smallPx = Math.round(8 + this.zoom);
    const big = `${bigPx}px 'Cut Line', sans-serif`;
    const bold = `bold ${big}`;
    const small = `${smallPx}px 'Cut Line', sans-serif`;
    // zooming changes the fonts: the pre-drawn texts of the old size are of no more use
    if (big !== this.labelFont) {
      this.labelFont = big;
      this.resetAtlas();
    }
    const lh = Math.round(11 + this.zoom);
    // the tags drawn with their second line depend on its font and spacing too
    const tagKey = `${small}|${lh}`;
    if (tagKey !== this.tagKey) {
      this.tagKey = tagKey;
      this.resetAtlas();
    }
    // badges (a camp's name) were drawn first: names that would cover one step aside, unless hovered or pinned
    const placed = this.placed;
    placed.clear();
    const badges = this.badgeRoom;
    for (let i = 0; i < badges.length; i += 4) placed.reserve(badges[i], badges[i + 1], badges[i + 2], badges[i + 3], true);
    const seen = this.seenKeys;
    seen.clear();
    const k = Math.min(1, dt * 8);
    // a crowd of ordinary adventurers' names on screen dims them a little (the alpha easing below smooths the count)
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const st = this.labelStats;
    st.queued = L.length;
    // ordinary adventurers' names placed so far: past CROWD_CAP the rest ease out without an overlap test (crowdlod.ts)
    let crowdShown = 0;
    // a drawn town: the cap follows the screen, and an adventurer's level line waits until every name has its place
    const town = this.nameTown || this.inTown;
    const cap = town ? crowdCap(cw, ch) : CROWD_CAP;
    const later = this.lines;
    later.length = 0;
    this.crowdEased += (this.crowdN - this.crowdEased) * Math.min(1, dt * 2);
    const dim = crowdDim(this.crowdEased);
    const hud = this.hudRects();
    // (the road's chip lies over the names, as the panels do)
    if (this.chip) placed.reserve(this.chip.x, this.chip.y, this.chip.x + this.chip.w, this.chip.y + this.chip.h, true);
    if (town) this.fronts();
    else this.frontN = 0;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    for (const l of L) {
      const prev = this.labelAlpha.get(l.key) ?? 0;
      // faded out by its distance: no room taken, nothing drawn, and forgotten (nameTag skips it until it comes near)
      if (l.far < 0.03 && prev < 0.03) continue;
      seen.add(l.key);
      // a role glyph (party members) sits just left of the name, in its own colour
      const gw = l.glyph ? this.textW(ctx, big, l.glyph.t + ' ') : 0;
      // the player's own name is bold (its tag sprites are filed under their own colour key)
      const me = l.key === 'p';
      const font = me ? bold : big;
      const tcol = me ? 'b' + l.color : l.color;
      // a tag drawn before carries its widths on its atlas sprite: no width lookup per label per frame
      const tag = !!l.sub && !l.glyph;
      const spr = tag ? this.tagSprites.get(tcol)?.get(l.text)?.get(l.sub!) : this.textSprites.get(font)?.get(l.color)?.get(STROKE)?.get(l.text);
      const tw = spr ? spr.tw : this.textW(ctx, font, l.text);
      let w = tw + gw;
      if (l.sub) w = Math.max(w, spr && tag ? spr.sw : this.textW(ctx, small, l.sub));
      const x0 = l.sx - w / 2 - 2;
      const x1 = l.sx + w / 2 + 2;
      const y0 = l.sy - lh;
      const y1 = l.sy + (l.sub ? lh : 0) + 3;
      // Fade the whole tag at the edge, including its second line. A disappearing
      // tag must not reserve space or leave an isolated level on the screen.
      const edge = labelOpacity(x0, y0, x1, y1 + 2, cw, ch);
      if (!edge) {
        this.labelAlpha.delete(l.key);
        continue;
      }
      const after = town && l.crowd && !!l.sub;
      let sub = after ? undefined : l.sub;
      const nw = tw + gw;
      const held = prev > HELD_FROM;
      const until = l.crowd ? (this.nameUntil.get(l.key) ?? 0) : 0;
      // an ordinary name rests after it lost its place, and keeps off the panels and (a far one) the house fronts
      const off = l.crowd && (this.t < until || onRects(x0, y0, x1, y1, hud) || (l.d > FRONT_NEAR && onRects(x0, y0, x1, y1, this.frontBoxes, this.frontN)));
      const lifted = l.pal && (this.lifts.get(l.key)?.n ?? 0) > 0;
      let free = !off && takePlace(placed, l.sx, l.sy, after ? nw : w, lh, !!sub, l.prio, l.crowd, crowdShown, cap, l.crowd ? nameGap(held, l.d) : lifted ? 6 : 0);
      // there a resident's trade (a partymate's level) gives way before their name does
      if (!free && (town || l.pal) && sub && !me && takePlace(placed, l.sx, l.sy, nw, lh, false, l.prio, l.crowd, crowdShown, cap, lifted ? 6 : 0)) (free = true), (sub = undefined);
      if (l.pal) {
        const up = this.lifts.get(l.key);
        // (it comes down once there is some room to spare, or it would hop)
        const n = free ? 0 : takeLifted(placed, l.sx, l.sy, nw, lh, l.prio, up?.n ?? 0);
        if (n > 0) (free = true), (sub = undefined);
        if (up || n > 0) {
          const q = up ?? { n: 0, at: 0 };
          if (!up) this.lifts.set(l.key, q);
          if (n >= 0) q.n = n;
          q.at = this.calm || prev < 0.03 ? q.n : q.at + (q.n - q.at) * k;
          if (!q.n && q.at < 0.02) this.lifts.delete(l.key);
          else l.sy -= q.at * (lh + 3);
        }
      }
      if (free && l.crowd) crowdShown++;
      if (l.crowd && held && !free && this.t >= until) this.nameUntil.set(l.key, this.t + LINE_REST);
      // eased toward shown (free) times what its distance leaves of it: overlaps, distance, zoom steps and hover
      // changes never pop a name in or out
      const alpha = prev + ((free ? Math.max(0, l.far) * (l.crowd ? dim : 1) : 0) - prev) * k;
      this.labelAlpha.set(l.key, alpha);
      if (alpha * edge < 0.03) continue;
      st.drawn++;
      ctx.globalAlpha = alpha * edge;
      if (after) (l.free = free), (l.shown = alpha * edge), later.push(l);
      const tx = l.sx + gw / 2;
      if (l.glyph) {
        const gx = tx - tw / 2 - gw / 2;
        this.outlinedText(big, bigPx, l.glyph.c, l.glyph.t, gx, l.sy);
      }
      if (tag && sub) this.tagText(font, bigPx, small, smallPx, lh, l.color, l.text, sub, l.sx, l.sy, spr, tcol);
      else {
        // (the glyph drawn just before may have filled the atlas and started it over: look the name up again then; a
        // tag's sprite holds both lines, so it is no use for the name alone)
        this.outlinedText(font, bigPx, l.color, l.text, tx, l.sy, STROKE, l.glyph || tag ? undefined : spr);
        if (sub) this.outlinedText(small, smallPx, '#c8c8c8', sub, l.sx, l.sy + lh);
      }
    }
    // the level lines, under the names that took a place and where no name is
    for (const l of later) {
      const until = this.lineUntil.get(l.key) ?? 0;
      const fits = !!l.free && this.t >= until && takeLine(placed, l.sx, l.sy, this.textW(ctx, small, l.sub!), lh);
      const prev = this.lineAlpha.get(l.key) ?? 0;
      this.lineUntil.set(l.key, lineRest(fits, prev, until, this.t));
      const alpha = prev + ((fits ? 1 : 0) - prev) * k;
      this.lineAlpha.set(l.key, alpha);
      if (alpha * l.shown! < 0.03) continue;
      ctx.globalAlpha = alpha * l.shown!;
      this.outlinedText(small, smallPx, '#c8c8c8', l.sub!, l.sx, l.sy + lh);
    }
    ctx.restore();
    st.tests += placed.tests;
    for (const key of this.labelAlpha.keys()) if (!seen.has(key)) this.labelAlpha.delete(key), this.nameUntil.delete(key), this.sightAt.delete(key), this.lifts.delete(key);
    for (const key of this.lineAlpha.keys()) if (!seen.has(key)) this.lineAlpha.delete(key), this.lineUntil.delete(key);
    L.length = 0;
  }

  /** A bar over a unit at (x, y); zoomed out, far ones fade like the names unless `keep` (see nameTag). */
  private hpBar(x: number, y: number, pct: number, w = 0.9, color = '#d33', keep = false, h = 0) {
    let f = 1;
    if (!keep && this.farZo > 0) {
      const p = this.g.p;
      f = barFade(Math.hypot(x - p.x, y - p.y), this.farZo);
      if (f < 0.03) return;
    }
    const [sx, sy] = this.worldToScreen(x, y + h, h);
    const s = this.scale;
    const ctx = this.ctx;
    const ga = ctx.globalAlpha;
    if (f < 1) ctx.globalAlpha = ga * f;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(sx - (s * w) / 2 - 1, sy - 1, s * w + 2, 5);
    ctx.fillStyle = color;
    ctx.fillRect(sx - (s * w) / 2, sy, s * w * Math.max(0, pct), 3);
    if (f < 1) ctx.globalAlpha = ga;
  }

  private tipOff = { x: 0, y: 0 };
  private arc = { r: 0, a0: 0, a1: 0 };
  /** Screen point of the tip of the last item drawn by weaponOverlay (a fishing line hangs from it). */
  private tipX = 0;
  private tipY = 0;
  /** A trail span for callers to fill (one at a time: weaponOverlay uses it at once). */
  private span: TrailSpan = { from: 0, to: 0, a: 0 };
  private trailCols = new Map<string, Color>();

  /**
   * The weapon or tool in a character's hand: a voxel model in 3D, the same pixel sprite rotated in 2D. A big blade
   * leaves `trail` behind it (when its strength is above 0); a bow in a fight shows its next arrow, `nock` of the way
   * onto the string (0 none).
   */
  private weaponOverlay(x: number, y: number, face: number, kind: HeldKind | undefined, swing: number, tint: string, trail: TrailSpan | null = null, nock = 0, pose?: Pose, hold = 0) {
    if (!kind) return;
    const flip = face < 0;
    const held = heldSprite(kind, tint, flip);
    const ang = heldAngle(held, face, swing) + (face < 0 ? -hold : hold);
    // the hand goes where the body bends, and up and forward with a blow
    const armed = kind in ARMS;
    const up = HELD_H + (pose ? pose.lift : 0) + (armed ? this.blowOf('raise') : 0);
    // (a bow is held out ahead: nearer, its stave lay across the face)
    const hx = x + face * (kind === 'bow' ? HELD_X + 3 * PX : HELD_X) + (pose ? pose.lean * HELD_H : 0) + (armed ? face * this.blowOf('reach') : 0);
    const gy = y + 0.05;
    const three = this.three;
    if (kind === 'rod') {
      const t = tipOffset(kind, flip, ang, this.tipOff);
      [this.tipX, this.tipY] = this.worldToScreen(hx + t.x * PX, gy + (three ? HELD_DZ : 0), up + t.y * PX);
    }
    const arrow = kind === 'bow' && nock > 0 ? arrowSprite(tint, flip) : null;
    // a sliding arrow starts a few pixels back along the shaft (backward is -x facing right)
    // (and is drawn back with the string)
    const back = arrow ? ((1 - nock) * NOCK_BACK + 2.5 * this.blowSt.back) * (flip ? -1 : 1) : 0;
    const tr = trail && trail.a > 0 && HELD_DEFS[kind].trail ? trailArc(kind, face, trail, this.arc) : null;
    if (three) {
      three.held(held.spr, hx, gy, up, ang, held.pivX, held.pivY, HELD_DZ);
      if (arrow) three.held(arrow.spr, hx, gy, up, ang, arrow.pivX + back * PX, arrow.pivY, HELD_DZ + 0.01);
      if (tr) three.trail(hx, gy, up, HELD_DZ + 0.05, tr.r * PX, tr.a0, tr.a1, trail!.a * TRAIL_3D, this.trailCol(tint));
      return;
    }
    const ctx = this.ctx;
    const z = this.zoom;
    let [sx, sy] = this.worldToScreen(hx, gy - up);
    sx = Math.round(sx);
    sy = Math.round(sy);
    // the trail behind the blade that made it
    if (tr) this.trail2d(sx, sy, tr.r * z, tr.a0, tr.a1, trail!.a, trailColor(tint));
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-ang);
    ctx.drawImage(held.spr, -held.gripX * z, -held.gripY * z, held.spr.width * z, held.spr.height * z);
    if (arrow) ctx.drawImage(arrow.spr, -(arrow.gripX + back) * z, -arrow.gripY * z, arrow.spr.width * z, arrow.spr.height * z);
    ctx.restore();
  }

  private trailCol(tint: string): Color {
    let c = this.trailCols.get(tint);
    if (!c) this.trailCols.set(tint, (c = new Color(trailColor(tint))));
    return c;
  }

  /** Classic 2D: a motion trail as a fading crescent of a few additive segments around the grip at (sx, sy). */
  private trail2d(sx: number, sy: number, r: number, a0: number, a1: number, k: number, color: string) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    const n = TRAIL_2D_SEGS;
    let ca = Math.cos(a0);
    let sa = Math.sin(a0);
    let ri = r * trailInner(0);
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const a = a0 + (a1 - a0) * u;
      const cb = Math.cos(a);
      const sb = Math.sin(a);
      const rj = r * trailInner(u);
      ctx.globalAlpha = Math.min(1, k * TRAIL_2D * trailGlow(u));
      ctx.beginPath();
      ctx.moveTo(sx + ca * r, sy - sa * r);
      ctx.lineTo(sx + cb * r, sy - sb * r);
      ctx.lineTo(sx + cb * rj, sy - sb * rj);
      ctx.lineTo(sx + ca * ri, sy - sa * ri);
      ctx.closePath();
      ctx.fill();
      ca = cb;
      sa = sb;
      ri = rj;
    }
    ctx.restore();
  }

  /**
   * A fishing line from the rod tip (the last weaponOverlay of a rod) down to a bobber on the fishing spot, sagging a
   * little; the bobber rides the water (in 3D at the water's surface).
   */
  private fishLine(node: { x: number; y: number }, seed: number) {
    const bx = node.x + 0.5;
    const by = node.y + 0.5;
    const t = this.g.world.tile(node.x, node.y);
    const surface = this.three && (t === T.WATER || t === T.DEEP) ? WATER_Y / VS : 0;
    const [ex, ey] = this.worldToScreen(bx, by, surface + Math.sin(this.t * 3.1 + seed) * 0.02);
    const ax = this.tipX;
    const ay = this.tipY;
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(232,228,216,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + ex) / 2, (ay + ey) / 2 + Math.abs(ex - ax) * 0.25, ex, ey);
    ctx.stroke();
    // the bobber: a pixel block, red over white, outlined
    const s = Math.max(1, Math.round(this.zoom * 0.6));
    const x0 = Math.round(ex) - s;
    const y0 = Math.round(ey) - s * 2 + 1;
    ctx.fillStyle = 'rgba(20,14,10,0.85)';
    ctx.fillRect(x0 - 1, y0 - 1, s * 2 + 2, s * 2 + 2);
    ctx.fillStyle = '#e04a3a';
    ctx.fillRect(x0, y0, s * 2, s);
    ctx.fillStyle = '#f4f0e6';
    ctx.fillRect(x0, y0 + s, s * 2, s);
  }

  private drawPlayer() {
    const g = this.g;
    const p = g.p;
    // (kept by the game, not the character: the realm's page puts a new one in place with every word of it)
    const walk = this.gait(g, p.x, p.y, PERSON.stride);
    this.shadow(p.x, p.y, 1);
    if (g.moving && footfall(walk, PERSON)) this.stepDust(p.x, p.y, 1);
    // gold ring under the player
    const [sx, sy] = this.worldToScreen(p.x, p.y);
    this.ctx.strokeStyle = 'rgba(255,215,0,0.55)';
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.ellipse(sx, sy, this.scale * 0.36, this.scale * 0.14, 0, 0, Math.PI * 2);
    this.ctx.stroke();
    // a blow drawn back, thrown as it lands and brought home (blows.ts), with a step, instead of an endless wave
    const act = g.action;
    const interval = g.stats.atkInterval / (g.buffs.trance > g.now ? 1.5 : 1);
    const fights = act?.type === 'attack' && !act.monster.dead;
    const since = sinceBlow(walk, g.atkTimer, fights, this.t);
    const strikeK = strike(since);
    const wk = weaponKind(p.equip.weapon?.base);
    const inReach = fights && Math.hypot(act.monster.x - p.x, act.monster.y - p.y) <= g.stats.range + 0.6 + act.monster.size * 0.3;
    // (with reduced motion there is only the stroke of the weapon, as the blow lands)
    const blowing = this.personBlow(walk, wk, inReach && !this.calm ? g.atkTimer : Infinity, this.calm ? -1 : since, interval);
    const into = stepTo(this.stepXY, this.blowOf('step'), p.x, p.y, fights ? act.monster : null, g.face, fights ? act.monster.size : 1);
    const [hoff] = knockCurve(this.t - this.hurtAt, PLAYER_REEL);
    const lx = into[0] + this.hurtDx * hoff;
    const ly = into[1] + this.hurtDy * hoff;
    const spr = this.agentBody(this, PLAYER_LOOK, p.equip, 0, stepOf(walk), g.face < 0)!;
    const tagY = p.y - 1.25 - this.crown(this);
    // 3D: wading through the shallows or the marsh leaves a trail of rings
    this.three?.wade(p.x, p.y, g.moving, 0);
    // (digging clay swings like mining)
    const gathering = act?.type === 'gather' ? act.node.def.skill : act?.type === 'dig' ? 'mining' : undefined;
    const held = gathering ? toolKind(gathering, wk) : wk;
    const swing = blowing ? this.blowOf('swing') : this.calm && strikeK > 0 ? strikeK : gathering ? workSwing(held, this.t * 9) : 0;
    const tint = p.equip.weapon && held === wk ? RARITY_COLORS[p.equip.weapon.rarity] : '#ccc';
    // their weight goes into the blow (or the stroke of the tool); a hurt squeezes them, a find lifts them
    const pose = this.personPose(walk, 0, g.face, !blowing && gathering && !g.path.length && held !== 'rod' ? Math.max(0, swing) * 0.7 : 0);
    if (!this.calm) this.blowBend(pose, g.face);
    if (!this.calm) gladHop(this.t - this.gladAt, grow(pose, -squeeze(this.t - this.hurtAt, PLAYER_REEL)));
    this.drawSprite(spr, p.x + lx, p.y + 0.05 + ly, 1, g.invuln > 0 ? 0.5 + Math.sin(this.t * 20) * 0.3 : 1, undefined, undefined, 0, pose);
    // a blow (or a tool landing at the node) leaves a short trail; a bow in a fight holds its next arrow
    const atNode = (act?.type === 'gather' || act?.type === 'dig') && !g.path.length;
    const trail = fights || strikeK > 0 ? blowTrail(since, this.span) : atNode ? rhythmTrail(this.t * 9, 9, this.span) : null;
    const nock = held === 'bow' && act?.type === 'attack' ? nockedArrow(since, interval) : 0;
    this.weaponOverlay(p.x + lx, p.y + ly, g.face, held, swing, tint, trail, nock, pose, this.hold(walk, held, act?.type === 'attack' || strikeK > 0 || blowing || !!atNode));
    const shield = this.shield(p.x + lx, p.y + ly, g.face, p.equip.offhand, held, pose);
    this.lantern(p.x + lx, p.y + ly, g.face, 0, shield || twoHanded(held));
    if (held === 'rod' && atNode) this.fishLine(act.node, 0);
    // a festival flourish, if one is worn (cosmetic)
    const fl = wornFlourish(mine(g));
    if (fl) {
      const [fx, fy] = this.worldToScreen(p.x, p.y + 0.05, pose.lift);
      drawFlourish(this.ctx, fl.id, fx, fy, this.scale, this.t, g.moving, !!this.three);
    }
    const ppc = g.sim.parties.colorOf('player');
    if (ppc) this.partyRing(p.x, p.y, ppc);
    const pgt = g.sim.guilds.playerGuild?.tag;
    const pname = fl ? `${fl.icon} ${p.name} ${fl.icon}` : p.name;
    this.nameTag(p.x, tagY, pgt ? `<${pgt}> ${pname}` : pname, PLAYER_NAME, shownTitle(g.s) ?? undefined, 'p', -1000, ppc ? this.roleGlyph('player') : undefined, p.y - tagY);
    // action progress bar
    const a = g.action;
    if (a && (a.type === 'gather' || a.type === 'craft' || a.type === 'dig') && !g.path.length) {
      const cut = a.type === 'dig' ? this.cutOf(a.node)?.cut : undefined;
      const need = a.type === 'gather' ? g.playerGatherTime(a.node) : a.type === 'craft' ? a.recipe.time : cut ? digTime(g, cut.clay) : Infinity;
      this.hpBar(p.x, p.y + 0.15, a.timer / need, 0.8, '#e8c860', true);
    }
  }

  /** The party role glyph shown before a member's name tag (none outside a party). */
  private roleGlyph(ref: string): { t: string; c: string } | undefined {
    const r = this.g.sim.parties.roleOf(ref);
    return r ? { t: ROLE_INFO[r].icon, c: ROLE_INFO[r].color } : undefined;
  }

  /** An adventurer; `al` draws them as the player's companion on a delve floor instead of at their overworld spot. */
  private bodies = new WeakMap<object, Dressed>();
  /**
   * A person's body sprite (a walk frame, facing) in what they wear (figures.ts), kept on the person: a busy view asks
   * for a hundred every frame, and working out the picture's key each time would cost more than the drawing.
   * `told`: their combat level where an older server does not tell what they wear (figures.ts `figureTold`), else -1.
   * Null: too many are new this frame, theirs is made on one of the next (never so for the player).
   */
  private agentBody(key: object, look: { tunic: string; hair: string; skin: string }, gear: AgentState['gear'], style: number, frame: number, flip: boolean, told = -1): HTMLCanvasElement | null {
    let e = this.bodies.get(key);
    const i = frame * 2 + (flip ? 1 : 0);
    // (what they wear is looked at a few times a second, not every frame; the player's at once)
    if (e && this.t < e.next && this.t > e.next - 1) {
      const p = e.c[i];
      if (p?.spr) {
        p.used = this.t;
        return p.spr;
      }
    }
    // (an item is changed in place when it is ascended or reforged: only its rarity shows)
    if (!e || e.told !== told || e.look !== look || e.head !== gear.head || e.chest !== gear.chest || e.legs !== gear.legs || e.hands !== gear.hands || e.feet !== gear.feet || e.r0 !== (gear.head?.rarity ?? -1) || e.r1 !== (gear.chest?.rarity ?? -1)) {
      const f = told < 0 ? figureOf(look, style, gear) : figureTold(look, style, gear, told, isPlayerRef((key as AgentState).id));
      e = { look, told, head: gear.head, chest: gear.chest, legs: gear.legs, hands: gear.hands, feet: gear.feet, r0: gear.head?.rarity ?? -1, r1: gear.chest?.rarity ?? -1, f, c: [], crown: crownOf(f), next: 0 };
      this.bodies.set(key, e);
    }
    if (key !== this) e.next = this.t + 0.3 + style * 1e-4;
    let p: Pic | null | undefined = e.c[i];
    if (!p?.spr) {
      p = figurePic(e.f, frame, flip, key === this);
      if (p) e.c[i] = p;
      // (until the next frame: another picture of them, in the same clothes)
      else p = frame < SITTING || frame > LYING ? e.c.find((q, k) => q?.spr && k < SITTING * 2) : undefined;
      if (!p) return null;
    }
    p.used = this.t;
    return p.spr;
  }

  /** How far their helm reaches over a bare head (tiles): their name and health bar stand that much higher. */
  private crown(key: object): number {
    return this.bodies.get(key)?.crown ?? 0;
  }

  /** Their level, where what they wear is guessed from it (`agentBody`'s `told`). */
  private toldLevel(a: AgentState): number {
    return this.g.sim.mirrored && wornGuessed(a) ? this.g.sim.combatLevel(a) : -1;
  }

  /** The shield on somebody's other arm (none while both hands are busy). True when one is drawn. */
  private shield(x: number, y: number, face: number, it: Item | undefined, kind: HeldKind | undefined, pose: Pose): boolean {
    if (!it || it.base !== 'shield' || twoHanded(kind)) return false;
    const s = heldSprite('shield', shieldTint(it), face < 0);
    const up = SHIELD_H + pose.lift;
    const hx = x - face * SHIELD_X + pose.lean * SHIELD_H;
    if (this.three) this.three.held(s.spr, hx, y + 0.05, up + SHIELD_UP, 0, s.pivX, s.pivY, SHIELD_DZ);
    else {
      const z = this.zoom;
      const [sx, sy] = this.worldToScreen(hx, y + 0.05 - up);
      this.ctx.drawImage(s.spr, Math.round(sx - s.gripX * z), Math.round(sy - s.gripY * z), s.spr.width * z, s.spr.height * z);
    }
    return true;
  }

  /** A puff off dry ground as a foot, or with `o` a whole body, comes down (3D, zoomed in enough for it to be seen). */
  private stepDust(x: number, y: number, size: number, o: BurstOpts = STEP_DUST) {
    const three = this.three;
    if (!three || three.quality < 1 || this.calm || this.zoom < 1.8) return;
    const t = this.g.world.tile(Math.floor(x), Math.floor(y));
    if (t === T.WATER || t === T.DEEP || t === T.SWAMP) return;
    three.burst(x, y, 0.03 * size, this.g.delve ? DUSTS[0] : (DUSTS[this.g.world.zoneAt(Math.floor(x), Math.floor(y))] ?? DUSTS[0]), o, false, false);
  }

  /** What adventurers at rest in the starting town are at (pastimes.ts), and the fires they stand round. */
  readonly pastimes = new Pastimes();
  private readonly meetingFires = new MeetingFires();
  /** What this one is at, if they are at rest: not in the player's company. At the Hearth's table they sit and eat. */
  private restOf(ag: AgentState, rnd: number, busy: boolean): Rest | null {
    const { supper } = this.residents;
    const spot = busy || isPlayerRef(ag.id) || this.pals.has(ag.id) || this.g.sim.parties.colorOf(ag.id) ? null : supper.faceAt(ag.x, ag.y) ? supper.seatAt(ag.x, ag.y) : this.pastimes.spotAt(this.g, ag);
    return spot ? this.pastimes.at(ag, rnd, ag.x, ag.y, spot, this.t, this.frameDt) : this.pastimes.walked(ag, this.frameDt);
  }

  /** What they hold out for another to see. */
  private showFind(x: number, y: number, face: number, find: number, pose: Pose) {
    const spr = findSprite(find);
    const h = FIND_H + pose.lift;
    const hx = x + face * FIND_X + pose.lean * FIND_H;
    if (this.three) return this.three.held(spr, hx, y + 0.05, h, 0, 0, 0, 0.06);
    const z = this.zoom;
    const [sx, sy] = this.worldToScreen(hx, y + 0.05 - h);
    this.ctx.drawImage(spr, Math.round(sx - (spr.width * z) / 2), Math.round(sy - spr.height * z), spr.width * z, spr.height * z);
  }

  private drawAgent(ag: AgentState, al?: DelveAlly) {
    const g = this.g;
    const rt = al ? undefined : g.sim.rt.get(ag.id);
    const a = al ? { ...ag, x: al.x, y: al.y, hp: al.hp } : ag;
    // settled by a roadside fire (game/roadcamps.ts): sitting up or asleep on a bedroll
    const camp = al ? null : campPose(g, ag);
    if (camp) return this.drawCamper(ag, camp);
    const moving = al ? al.moving : !!rt && rt.path.length > 0;
    const walk = this.gait(al ?? ag, a.x, a.y, PERSON.stride);
    let face = al ? al.face : 0;
    if (rt?.path?.length) face = rt.path[0][0] + 0.5 < a.x ? -1 : 1;
    else if (rt?.target) face = rt.target.x < a.x ? -1 : 1;
    else if (rt?.node) face = rt.node.x + 0.5 < a.x ? -1 : 1;
    // (a guest at the Hearth's supper looks to their table)
    else if (!al) face = this.residents.supper.faceAt(a.x, a.y);
    const rnd = hash01(ag.id);
    // at rest in town: something of their own to do, and drawn a little aside for it (against the wall they lean on)
    const settled = al ? null : this.restOf(ag, rnd, moving || !!rt?.target || !!rt?.node);
    const rest = settled?.until ? settled : null;
    let px = a.x + (settled ? settled.ox : 0);
    let py = a.y + (settled ? settled.oy : 0);
    const free = !rest || handsFree(rest.kind);
    if (rest) face = rest.face;
    // (with nothing to look at, they look about them)
    face = idleFace(walk, face, this.t, rnd * 6.3, this.calm);
    const body = this.agentBody(ag, a.look, a.gear, Math.floor(rnd * 1000), rest ? restFrame(rest, this.t, this.calm) : stepOf(walk), face < 0, this.toldLevel(ag));
    if (!body) return;
    // (one who sits further up than they stand must not wear their name on their face)
    const tagY = Math.min(a.y - (rest && seated(rest.kind) ? 1.1 : 1.25), rest?.seat ? py - (rest.seat.up ?? 0) - 1 : Infinity) - this.crown(ag);
    const tagX = rest?.seat ? px : a.x;
    this.shadow(px, py, 1);
    if (rest?.seat?.table) this.residents.supper.sitDown(px, py);
    const pc = al ? '#9fd8ff' : g.sim.parties.colorOf(a.id);
    // another player (net/folkview.ts): never drawn plainer, their name in the players' colour behind a mark
    const mate = !al && isPlayerRef(ag.id);
    const pal = !al && this.company(a.id, a.x, a.y);
    const near = !!pc || mate || pal;
    if (pc) this.partyRing(a.x, a.y, pc);
    // hovered: a click opens their profile
    this.hl = this.hlFor(a);
    // (Scale 4) far from the player, an ordinary adventurer is drawn plainer: no held weapon or tool, chips, ripples
    const plain = !al && plainBody(Math.hypot(a.x - g.p.x, a.y - g.p.y), near || this.hl > 0);
    if (plain) this.labelStats.plain++;
    const maxHp = al ? al.maxHp : g.sim.stats(ag).maxHp;
    const seed = rnd * 6.3;
    const wk = weaponKind(a.gear.weapon?.base);
    const busy = al ? !!al.target : rt?.target || (rt?.node && !rt.path.length);
    // fighting: the weapon strikes when the blow lands (the sim's attack timer); gathering keeps its rhythm
    const aHeld = rt?.node ? toolKind(rt.node.def.skill, wk) : wk;
    const since = rt ? sinceBlow(walk, rt.timer, !!rt.target, this.t) : -1;
    const struck = strike(since);
    const ph = this.t * 8 + a.x * 3;
    // (the plainer ones far off, those at rest and a delve's company keep the simple stroke; with reduced motion, all do)
    const blows = !!rt && !plain && !rest && !this.calm;
    const foe = blows ? rt.target : null;
    const inReach = !!foe && !rt!.path.length && Math.hypot(foe.x - a.x, foe.y - a.y) <= rt!.stats.range + 0.6 + (foe.size ?? 1) * 0.3;
    // (worked out for every one of them: the weapon drawn next reads it)
    const blowing = this.personBlow(walk, aHeld, inReach ? rt!.timer : Infinity, blows ? since : -1, rt ? rt.stats.atkInterval : 1.6);
    const swing = blowing ? this.blowOf('swing') : !blows && (rt?.target || struck > 0) ? struck : busy && !rt?.target ? workSwing(aHeld, ph) : 0;
    const working = !!rt?.node && !!busy && !rt.target;
    const pose = this.personPose(walk, seed, face, !blows && (rt?.target || struck > 0) ? struck : !blowing && working && aHeld !== 'rod' ? Math.max(0, swing) * 0.7 : 0);
    if (!this.calm) this.blowBend(pose, face);
    const into = stepTo(this.stepXY, this.blowOf('step'), a.x, a.y, rt?.target, face, rt?.target?.size ?? 1);
    px += into[0];
    py += into[1];
    if (rest) bear(rest, this.t, pose, this.calm);
    // a blow taken shows on them as on the player: pressed down, and away from the one they face
    const hurt = stung(walk, a.hp, maxHp, this.t);
    if (!this.calm && hurt < 0.4) {
      grow(pose, -squeeze(hurt, PLAYER_REEL));
      px -= face * knockCurve(hurt, PLAYER_REEL)[0];
    }
    this.drawSprite(body, px, py + 0.05, 1, 1, undefined, undefined, 0, pose);
    this.hl = 0;
    if (!al) this.seenAgent(a, body, face);
    if (this.three && working && !plain) this.agentChips(ag, a.x, rt!.node!);
    // their blows leave a trail too, and an archer holds the next arrow (always ready on a delve)
    const trail = rt?.target || struck > 0 ? blowTrail(since, this.span) : working || al?.target ? rhythmTrail(ph, 8, this.span) : null;
    const nock = aHeld !== 'bow' ? 0 : rt?.target ? nockedArrow(since, rt.stats.atkInterval) : al?.target ? 1 : 0;
    if (rest?.kind === 'show' && !plain) this.showFind(px, py, face, rest.find, pose);
    if (!plain && free) this.weaponOverlay(px, py, face, aHeld, swing, a.gear.weapon && aHeld === wk ? RARITY_COLORS[a.gear.weapon.rarity] : '#bbb', trail, nock, pose, this.hold(walk, aHeld, !!busy || struck > 0 || blowing));
    if (aHeld === 'rod' && working && !plain) this.fishLine(rt!.node!, a.x * 3);
    const shield = !plain && free && (this.zoom >= SHIELD_ZOOM || near) && this.shield(px, py, face, a.gear.offhand, aHeld, pose);
    const ah = al ? 0 : rnd;
    if (!al && ah < 0.7) this.lantern(px, py, face, hash01(a.id + 'l') * 10, shield || !free || twoHanded(aHeld));
    if (this.three && !al && !plain) this.three.wade(a.x, a.y, moving, ah);
    if (this.three && !al && Math.abs(a.x - this.g.p.x) < PART_NEAR && Math.abs(a.y - this.g.p.y) < PART_NEAR) this.three.parting(a.x, a.y);
    if (g.s.settings.showNames && this.advTagShows(tagX, tagY, near)) {
      const lvl = g.sim.combatLevel(a);
      const gt = g.sim.guilds.guildOf(a.id)?.tag;
      let at: string | null = null;
      const rg = al ? undefined : (this.roleGlyph(a.id) ?? (mate ? { t: '❖', c: PLAYER_NAME } : undefined));
      // a hovered adventurer on the road says where they are going and why (travel.ts)
      const hv = this.hover;
      const trip = !al && hv && Math.abs(a.x - hv.wx) < 0.9 && Math.abs(a.y - 0.6 - hv.wy) < 1.1 ? travelPurpose(g, a.id) ?? roadCampDoing(g, a) : null;
      const line = secondLine(this.nameTown, this.zoom, near || this.hoveredTag(tagX, tagY));
      this.nameTag(tagX, tagY, (pc && !rg ? '◆ ' : '') + (gt ? `<${gt}> ` : '') + a.name, pc ?? (mate ? PLAYER_NAME : ADV_NAME), trip ?? (line ? `Lv ${lvl}${(at = agentTitle(a)) ? ` · ${at}` : ''}` : undefined), 'a' + a.id, pal ? PAL_PRIO : pc || mate ? PARTY_PRIO : 0, rg, a.y - tagY);
    }
    if (a.hp < maxHp * 0.98) this.hpBar(tagX, tagY + 0.15, a.hp / maxHp, 0.7, '#4c4', !!pc || (this.farZo > 0 && this.hoveredTag(tagX, tagY)), a.y - tagY - 0.15);
  }

  /**
   * The waysider a click at (wx, wy) is for: after a monster and a door, before anything else. The hover here and the tap
   * (main.ts) both ask it.
   */
  waysiderAt(wx: number, wy: number): WaysideId | null {
    const g = this.g;
    // (nobody drawn near the point: nothing is worked out)
    if (g.delve || !this.waysiders.list.some((w) => w.out && Math.abs(w.x - wx) < 2 && Math.abs(w.y - wy) < 2)) return null;
    const tx = Math.floor(wx), ty = Math.floor(wy);
    if (g.world.stations.some((s) => s.x === tx && s.y === ty)) return null;
    for (const m of g.monsters) if (!m.dead && Math.hypot(m.x - wx, m.y - 0.3 * m.size - wy) / m.size < 0.6) return null;
    return g.waysideUnder(wx, wy);
  }

  /** One of the three outside the walls, what is in their hands and their name, as a resident's. */
  private readonly drawWayside = (w: Wayside) => {
    if (!w.spr) return;
    this.shadow(w.x, w.y, 1.15);
    this.hl = this.hlFor(w.body);
    this.drawSprite(w.spr, w.x, w.y + 0.05);
    this.waysiders.drawTool(w);
    this.hl = 0;
    this.nameTag(w.x, w.y - w.top - 0.1 - (14 + this.zoom) / this.scale, w.body.name, RESIDENT_NAME, WAYSIDERS[w.id].trade, w.body.key, RESIDENT_PRIO);
  };

  /** What one of them says to this player alone, over their name (as townspeech.ts draws a resident's). */
  private waysideSpeech(cw: number, ch: number) {
    const g = this.g;
    if (!g.chunked || g.delve) return;
    if (this.t >= this.askAt) {
      this.askAt = this.t + 0.25;
      // (nothing is asked behind a card: a first word is said once, and would be lost)
      const said = document.querySelector(WAYSIDE_COVERED) ? null : waysideBubble(g, this.heard);
      if (said) this.spoken = { who: said.who, lines: wrapSpeech(`"${said.text}"`), until: this.t + SPEECH_SHOWN };
    }
    const b = this.spoken;
    const w = b && this.t < b.until ? this.waysiders.list.find((p) => p.id === b.who) : undefined;
    if (!b || !w?.out) return;
    const ctx = this.ctx;
    const px = Math.round(8 + this.zoom), step = px + 2;
    ctx.save();
    ctx.font = `${px}px 'Cut Line', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const half = Math.max(...b.lines.map((l) => ctx.measureText(l).width)) / 2 + 6, tall = b.lines.length * step + 6;
    const [sx, sy] = this.worldToScreen(w.x, w.y - w.top - 0.1 - (14 + this.zoom) / this.scale);
    const x = Math.round(Math.min(cw - half, Math.max(half, sx)));
    // (over the scroll, where one shows)
    let bottom = sy - Math.round(11 + this.zoom) - 2 - ((this.residents.scrolls as ReadonlySet<string>).has(w.id) ? 20 : 0);
    for (let lift = 0; lift < 4 && !this.placed.fits(x - half, bottom - tall, x + half, bottom); lift++) bottom -= step;
    if (sx > 0 && sx < cw && bottom - tall >= 0 && bottom <= ch) {
      this.placed.reserve(x - half, bottom - tall, x + half, bottom);
      ctx.globalAlpha = this.reducedMotion && this.reducedMotion.matches ? 1 : Math.max(0, Math.min(1, (this.t - b.until + SPEECH_SHOWN) / SPEECH_FADE, (b.until - this.t) / SPEECH_FADE));
      ctx.fillStyle = PLATE_INK;
      cutPlate(ctx, x - half, bottom - tall, 2 * half, tall);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.fillStyle = RESIDENT_NAME;
      b.lines.forEach((l, j) => {
        const y = Math.round(bottom - 6 - (b.lines.length - 1 - j) * step);
        strokeSigned(ctx, l, x, y);
        fillSigned(ctx, l, x, y);
      });
    }
    ctx.restore();
  }

  /** The ring round the Swinging Sack's post, on the ground while it shows: the same ring as a kite's. */
  private sackRing(inView: (x: number, y: number) => boolean) {
    const g = this.g;
    for (const site of g.world.places ?? []) {
      if (site.id !== 'fl_sack' || !inView(site.x, site.y)) continue;
      const sw = sackAt(g.wallClock(), sackRun(g) ?? 0, this.sackSw);
      if (!sw.on) continue;
      this.sackMark.swoopX = site.x + 0.5;
      this.sackMark.swoopY = site.y + 0.5;
      this.sackMark.swoopOff = g.now + (1 - sw.fill) * SWOOP_WIND;
      this.onGround(this.sackPaint);
    }
  }

  /** A place's name, and what a click would do. */
  private placePlate(site: PlaceSite) {
    const [title, line, col] = placeBadge(this.g, site);
    const x = site.x + 0.5;
    const top = site.y + 0.2 - placeHeight(site.id);
    const px = Math.round(9 + this.zoom * 1.2);
    const row = px + Math.ceil(px * 0.3) + 1;
    const dy = this.plateShift(site.id, x, top, title, line, px, row);
    this.badge(title, x, top, '#e8d8a8', 1, dy - row, this.plateWas.dx);
    this.badge(line, x, top, col, 1, dy, this.plateWas.dx);
  }

  /** The plate shown last: where it was to go, and where it is on its way there (px). */
  private readonly plateWas = { id: '', to: 0, dy: 0, dx: 0 };
  /**
   * How far a place's plate moves (px) so that it lies on none of the names and words drawn this frame, nor on the
   * player, another plate or a panel of the HUD: they were all booked before it. It eases there.
   */
  private plateShift(id: string, x: number, y: number, title: string, line: string, px: number, row: number): number {
    const { ctx, placed } = this;
    const { p } = this.g;
    const [hx, hy] = this.worldToScreen(p.x, p.y - 1.25);
    placed.reserve(hx - this.scale * 0.45, hy, hx + this.scale * 0.45, this.worldToScreen(p.x, p.y + 0.1)[1]);
    for (const r of this.hudRects()) placed.reserve(r.x, r.y, r.x + r.w, r.y + r.h);
    const font = `${px}px 'Cut Line', sans-serif`;
    const half = Math.max(this.textW(ctx, font, title), this.textW(ctx, font, line)) / 2 + 4;
    const [sx, sy] = this.worldToScreen(x, y);
    const y0 = sy - px - row, y1 = sy + Math.ceil(px * 0.3);
    const was = this.plateWas;
    const same = was.id === id;
    const to = clearShift(placed, sx - half, y0, sx + half, y1, row, PLATE_MOST, same ? was.to : 0, this.canvas.height);
    was.id = id;
    was.to = to;
    was.dy = same ? was.dy + (to - was.dy) * 0.25 : to;
    if (Math.abs(to - was.dy) < 0.5) was.dy = to;
    // (a wide plate by a panel, on a phone: nothing above or below was free, so it slides out from under it)
    const dx = slideClear(sx - half, y0 + to, sx + half, y1 + to, this.canvas.width, this.hudRects());
    was.dx = same && Math.abs(dx - was.dx) >= 0.5 ? was.dx + (dx - was.dx) * 0.25 : dx;
    placed.reserve(sx - half + dx, y0 + to, sx + half + dx, y1 + to);
    return was.dy;
  }

  /** A resident, and what they hold (townsfolk.ts). Their name and scroll are ticket U4's: `r.top` is how high the head is. */
  private drawResident(r: Resident) {
    if (!r.spr) return;
    this.shadow(r.x, r.y, 1.15);
    // hovered: a click walks to them and opens their card
    this.hl = this.hlFor(r.body);
    const walk = this.gait(r, r.x, r.y, PERSON.stride);
    const pose = this.personPose(walk, r.x, r.face, 0), work = r.work;
    pose.lean += r.face * work.lean;
    grow(pose, -work.dip);
    this.drawSprite(residentSprite(r.body, stepOf(walk) ? 1 : 0, r.face < 0) ?? r.spr, r.x, r.y + 0.05, 1, 1, undefined, undefined, 0, pose);
    this.hl = 0;
    // (high enough that the trade under the name clears a hat)
    this.nameTag(r.x, plateRow(r, this.zoom, this.scale), r.body.name, RESIDENT_NAME, trades[r.body.key], r.body.key, RESIDENT_PRIO);
    const held = heldSprite(work.tool ?? r.tool, '#bbb', r.face < 0), ang = heldAngle(held, r.face, work.swing) - r.face * work.tilt;
    const [ahead, hand, front] = r.hand, up = hand + work.up + pose.lift, hx = r.x + r.face * (ahead + work.ahead) + pose.lean * hand, gy = r.y + 0.05, three = this.three;
    this.inHand(held.spr, hx, gy, up, ang, held.pivX, held.pivY, held.gripX, held.gripY, front);
    if (work.extra) {
      // (the quill's point on the page; a letter at arm's length, beside the face and not over it)
      const quill = work.extra === 'quill', spr = extraSprite(work.extra), wide = spr.width / 2, t = this.t * 9;
      const x = hx + r.face * (quill ? 0.1 + 0.05 * Math.sin(t) : 0.22), h = up + (quill ? 0.12 + 0.02 * Math.sin(t * 1.7) : 0.24 * work.k - 0.2);
      this.inHand(spr, x, gy, h, 0, 0, 0, wide, spr.height - 1, front + 0.08);
    }
    const post = r.post ? POSTS[r.body.key] : undefined;
    if (post) {
      const px = r.x + (r.work.turned ? -r.face : r.face) * post.ahead, py = r.y + post.front;
      this.shadow(px, py, 0.7);
      this.drawSprite(post.spr(), px, py);
      if (three && work.hit && this.zoom >= 1.8) three.burst(px, py, post.top, ANVIL_SPARKS, HIT_BURST, true, false);
    }
    const k = r.tool === 'lantern' ? lanternGlow(this.night) : 0;
    if (k <= 0) return;
    // the watch's lantern: a wide warm pool at their feet, and a glow round the glass
    const t = tipOffset(r.tool, r.face < 0, ang, this.tipOff), lx = hx + t.x * PX, h = up + (t.y - 5) * PX;
    if (three) {
      three.lamp(lx, gy, h, '#ffc27a', 0.8);
      three.lightPool(lx, gy, 4.2, 3.4, 0.8 * k, this.glowDiscCanvas());
    }
    const [sx, sy] = this.worldToScreen(lx, gy, h);
    this.glows.push({ x: sx, y: sy, r: this.scale * 1.3, rgb: '255,200,110', k: 0.9 * k });
  }

  /** A thing in a hand: `up` tiles over the ground at (x, y), turned by `ang` about its grip (`front`: tiles nearer to us). */
  private inHand(spr: HTMLCanvasElement, x: number, y: number, up: number, ang: number, pivX: number, pivY: number, gripX: number, gripY: number, front: number) {
    if (this.three) return this.three.held(spr, x, y, up, ang, pivX, pivY, front);
    const ctx = this.ctx, z = this.zoom, [sx, sy] = this.worldToScreen(x, y - up);
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    ctx.rotate(-ang);
    ctx.drawImage(spr, -gripX * z, -gripY * z, spr.width * z, spr.height * z);
    ctx.restore();
  }

  /** A camper settled by a road camp's fire: sitting up, or asleep under a blanket with their feet to the fire. */
  private drawCamper(a: AgentState, pose: CampPose) {
    const g = this.g;
    const lie = pose.kind === 'lie';
    // (nobody keeps a helm on by the fire)
    const body = this.agentBody(a, a.look, a.gear, Math.floor(hash01(a.id) * 1000), lie ? LYING : SITTING, pose.face < 0, this.toldLevel(a));
    if (!body) return;
    this.shadow(a.x, a.y, lie ? 1.1 : 0.85);
    const pc = g.sim.parties.colorOf(a.id);
    const pal = this.company(a.id, a.x, a.y);
    this.hl = this.hlFor(a);
    this.drawSprite(body, a.x, a.y + 0.05);
    this.hl = 0;
    this.seenAgent(a, body, pose.face);
    if (g.s.settings.showNames) {
      const gt = g.sim.guilds.guildOf(a.id)?.tag;
      const hv = this.hover;
      const hovered = !!hv && Math.abs(a.x - hv.wx) < 0.9 && Math.abs(a.y - 0.3 - hv.wy) < 0.8;
      const doing = hovered ? roadCampDoing(g, a) : null;
      // sleepers keep their names to themselves (a crowded camp's tags piled up): they show on hover, or for party
      // members; whoever sits up by the fire carries "N asleep" under their own name instead
      if (!lie || hovered || pc || pal) {
        const asleep = !lie && !doing ? campSleepers(g, a) : 0;
        const sub = doing ?? (asleep ? `${asleep} asleep by the fire` : undefined);
        this.nameTag(a.x, a.y - (lie ? 0.6 : 1.0), (gt ? `<${gt}> ` : '') + a.name, pc ?? ADV_NAME, sub, 'a' + a.id, pal ? PAL_PRIO : pc ? PARTY_PRIO : 0, this.roleGlyph(a.id));
      }
    }
    const maxHp = g.sim.stats(a).maxHp;
    if (a.hp < maxHp * 0.98) this.hpBar(a.x, a.y - (lie ? 0.48 : 0.86), a.hp / maxHp, 0.7, '#4c4', !!pc || (this.farZo > 0 && this.hoveredTag(a.x, a.y - 1.0)));
  }

  private drawMonster(m: Monster) {
    const [kx, ky, frozen] = this.knock(m);
    const now = this.g.now;
    // Monsters 6: a kite in the air flaps quicker (flight frames 2-3), wings back as it dives
    const sky = m.skyAt !== undefined ? skyLift(now, m) : 0;
    const diving = m.swoopOff !== undefined && now >= m.swoopOff;
    // hit-stop: a monster reeling from a crit holds its pose for a beat
    const look = lookOfMonster(m.def.id, m.def.shape, m.color);
    const move = moveOf(look);
    const walk = this.gait(m, m.x, m.y, move.stride * m.size);
    const step = stepOf(walk);
    // (standing, only what is never still keeps stirring; the rest breathe: bodylang.ts)
    const tick = Math.floor(this.t * 4 + m.id);
    const frame =
      m.skyAt !== undefined ? (diving ? 2 : 2 + (Math.floor(this.t * 9 + m.id) % 2))
      : frozen || move.hops ? 0
      : STRIDES.has(look) ? step
      : RESTLESS.has(look) ? tick % 2
      : walk.walk > 0 ? +(walk.phase < 0.5)
      : look === 'bird' && tick % 11 === 0 ? 1 : 0;
    // (in 3D a flier aloft and a floating wraith get their own shade below, groundshade.ts)
    if (!this.three || (sky <= 0 && !HOVERING.has(m.def.shape))) this.shadow(m.x, m.y, m.size * (sky > 0 ? Math.max(0.55, 1 - sky * 0.3) : this.calm ? 1 : 1 - aloft(walk, move) * 1.4));
    if ((move.hops || m.size >= 1.2) && !burrowed(m) && footfall(walk, move)) this.stepDust(m.x, m.y, m.size);
    // a wraith floats: in 3D it hovers over a soft shade on the ground, classic 2D bobs it up and down the screen
    // a leaper in the air rides its arc (its shade stays on the ground); crouched over its mark, it shivers and glows
    // (as does a kite hanging over its mark, a weaver rearing to spit and a snagroot drawing in its roots)
    const jump = (m.leapOff !== undefined ? leapHeight(now, m) : 0) + sky;
    // (Monsters 7: a siltcoil churning its whirl and a sootshell drawing its breath glow and shiver too)
    const crouch =
      m.leapOff !== undefined
        ? leapWindup(now, m)
        : m.hurl
          ? heaveWindup(now, m)
          : m.swoopOff !== undefined
            ? swoopWindup(now, m)
            : m.webOff !== undefined
              ? webWindup(now, m)
              : m.rootOff !== undefined
                ? rootWindup(now, m)
                : m.dragOff !== undefined
                  ? dragWindup(now, m)
                  : m.smokeOff !== undefined
                    ? smokeWindup(now, m)
                    : m.charge
                      ? chargeWindup(now, m)
                      : m.rallyOff !== undefined
                        ? rallyWindup(now, m)
                        : m.volley
                          ? volleyWindup(now, m)
                          : m.surge
                            ? surgeWindup(now, m)
                            : m.sweep
                              ? sweepWindup(now, m)
                              : m.thornOff !== undefined
                                ? thornWindup(now, m)
                                : m.shellSnap
                                  ? snapWindup(now, m)
                                  : m.dustOff !== undefined
                                    ? dustWindup(now, m)
                                    : m.thrum
                                      ? thrumWindup(now, m)
                                      : m.ring
                                        ? 1
                                        : m.banner
                                          ? plantWindup(now, m)
                                          : m.stompOff !== undefined
                                            ? stompWindup(now, m)
                                            : m.chain
                                              ? chainWindup(now, m)
                                              : -1;
    const lift = (this.three ? hoverLift(m.def.shape, this.t, m.id, frozen) : 0) + jump + (sky > 0 && !diving ? Math.sin(this.t * 5 + m.id) * 0.05 : 0);
    const bob = !this.three && HOVERING.has(m.def.shape) && !frozen ? Math.sin(this.t * 3 + m.id) * 0.1 : 0;
    // a hoarwisp's half still forming out of the shards: it grows into its size (Monsters 7)
    const form = m.formUntil !== undefined ? Math.max(0, Math.min(1, 1 - (m.formUntil - now) / SPLIT_FORM)) : 1;
    const size = m.size * (0.45 + 0.55 * form);
    // a sleeping snagroot is just a stump (frame 2): no tag, no bar, full colour; a careful eye may spot it
    // (Realm 2.0: a ram pawing over its line and running it, head down; a captain with the horn at his lips)
    const pose = posed(m, now, this.t, frozen);
    // it gathers itself for a blow, throws itself into it, and one of the great ones shows a hard one taken (strides.ts;
    // what flies has its own pictures)
    const kick = this.kicks.get(m);
    const bk = bodyBlow(look, !!m.def.ranged);
    const since = this.calm ? Infinity : Math.min(sinceBlow(walk, m.atkTimer, !!m.target, this.t), m.worldBoss ? this.sinceSlam() : Infinity);
    // (its own blow is shown while it is thrown and stopped there, a boss's twice as long; else one it took)
    const threw = since < (bk.in + bk.hold) * (m.boss ? 2 : 1);
    const blow = this.calm || sky > 0 ? 0 : threw ? 1 : blowShown(-1, kick ? this.t - kick.t : -1, kick?.k ?? 0, !!m.boss);
    const act = blow === 1 ? STRIKE : blow ? HURT : !this.calm && sky <= 0 && walk.back > 0.25 ? GATHER : 0;
    const spr = monsterSprite(look, m.color, m.accent, m.lurk && m.def.behavior === 'root' ? 2 : pose >= 0 ? pose : act && hasPicture(look, act) ? act : frame, m.face < 0, m.elite?.mods[0]);
    // hidden or not, what it is after is followed: it starts as it bursts out, not as it comes into view
    if (m.lurk || burrowed(m)) watch(walk, this.t, !m.lurk && !!m.target && !m.boss);
    if (m.lurk && m.def.behavior === 'root') {
      this.drawSprite(spr, m.x, m.y + 0.05, m.size);
      this.seen(m, spr, 0);
      return;
    }
    if (m.dennedUntil !== undefined) return; // down its hole: only the hole is there to see
    if (burrowed(m)) {
      // underground: only a small, dark mound of churned earth moving after its quarry
      this.drawSprite(monsterSprite('slime', '#6b5536', '#4a3a26', tick % 2, m.face < 0), m.x, m.y + 0.05, m.size * 0.45, this.three ? 1 : 0.7, this.three ? LURK : undefined);
      return;
    }
    if (m.lurk && !m.boss) {
      // a hidden ambusher: half sunk, dim and still, no name or bar (a boss never hides, whatever kind it was made from)
      this.drawSprite(monsterSprite(look, m.color, m.accent, 0, m.face < 0), m.x, m.y + 0.05, m.size * 0.7, this.three ? 1 : 0.5, this.three ? LURK : undefined);
      return;
    }
    // a boss's own light: in 3D a pool under its feet (painted over the view it lay on the model like a fog)
    if (m.boss && this.three) this.three.lightPool(m.x, m.y + 0.1, m.size * 2.8, m.size * 2.3, 0.4 + 0.5 * this.night, this.tintDisc(WHITE), m.accent);
    else if (m.boss) {
      const [sx, sy] = this.worldToScreen(m.x, m.y - 0.8);
      const gl = this.ctx.createRadialGradient(sx, sy, 0, sx, sy, this.scale * 2);
      gl.addColorStop(0, hexA(m.accent, m.worldBoss ? 0.3 : 0.35));
      gl.addColorStop(1, hexA(m.accent, 0));
      this.ctx.fillStyle = gl;
      this.ctx.fillRect(sx - this.scale * 2, sy - this.scale * 2, this.scale * 4, this.scale * 4);
    }
    // its body language: the walk, what it is about, the blow it draws back for and the one it takes
    let lunge = 0;
    const bent = bodyPose(walk, move, this.t, m.id, this.pose);
    if (this.calm) this.still();
    else {
      mood(walk, move, this.t, m.id, !!m.target && !m.boss, m.hp / m.maxHp, bent);
      if (jump > 0 || form < 1) bent.lift = 0;
      const coming = !!m.target && crouch < 0 && m.atkTimer < bk.wind && !midMove(this.g, m) && (!!m.def.ranged || this.reaches(m));
      this.blowK = bk;
      stage(bk, walk, coming ? m.atkTimer : Infinity, since, (m.boss ? 1.3 : 1.6) * (m.elite?.atkMul ?? 1), this.frameDt, this.blowSt);
      this.blowBend(bent, Math.sign(m.face), m.size);
      lunge = this.blowOf('step') * m.size;
      const hit = this.kicks.get(m);
      if (hit) {
        const q = squeeze(this.t - hit.t, hit.k, hit.k >= 1 ? HIT_STOP : 0) / (m.boss ? 3 : 1);
        if (q > 0) (grow(bent, -q), (bent.lean += hit.dx * q * 0.6));
      }
    }
    // (a cairn that has not stirred is a heap of stones: no aura, no elite's colour, no plate)
    const heap = unstirred(m);
    if (m.elite && !heap) this.eliteAura(m, spr, bob, bent);
    if (this.three && lift <= 0) {
      // wading: moving since last frame (where it was drawn then), rings as wide as the monster
      const was = this.drawnMons.get(m);
      this.three.wade(m.x, m.y, !!was && (was.x !== m.x || was.y !== m.y + 0.05), (m.id * 0.618) % 1, m.size);
    }
    let tint = !this.three ? undefined : m.flash > 0 ? FLASH : m.elite && !heap ? new Color(1, 1, 1).lerp(new Color(m.elite.color), 0.3).multiplyScalar(1.25) : undefined;
    if (this.three && crouch >= 0 && m.flash <= 0) {
      const k = crouchGlow(crouch);
      tint = this.crouchTint.setRGB(1 + k * 0.9, 1 + k * 0.45, 1 + k * 0.1);
    }
    // a cracked hoarwisp flickers cold and bright: it is about to split (Monsters 7)
    const crack = m.cracked && !m.half ? 0.5 + 0.5 * Math.sin(this.t * 9 + m.id) : 0;
    if (this.three && crack > 0 && m.flash <= 0) tint = this.crouchTint.setRGB(1 + crack * 0.35, 1 + crack * 0.6, 1 + crack * 0.9);
    // back as it draws, then at its quarry (the realm's page is not told whom it is after, if not the player: the way it faces);
    // held by a hit-stop it does not lunge
    const quarry = !lunge || !m.target ? null : m.target === 'player' ? this.g.p : this.g.sim.byId(m.target);
    const into = stepTo(this.stepXY, frozen ? Math.min(0, lunge) : lunge, m.x, m.y, quarry, m.face, m.size);
    const lx = into[0] + crouchShiver(this.t, crouch);
    const ly = into[1];
    // the weight of a smash raises dust, once, as it comes down
    if (bk.dust && since >= bk.in && since - this.frameDt < bk.in) this.stepDust(m.x + into[0], m.y + ly, m.size);
    this.hl = this.hlFor(m);
    if (lift > 0 && this.three) this.groundShade(m.x + lx + kx, m.y + 0.05 + ly + ky, sky > 0 ? skyShade(sky, m.size, this.shadeTmp) : hoverShade(lift, size, this.shadeTmp));
    // (near the player the night does not swallow a foe either: a little light in 3D; in 2D its ink outline tells it, and light
    // would only grey that, but for the one that is as black as the ink)
    if (this.night > 0 && !m.boss && form >= 1 && (this.three || m.def.id === 'ember_skulk'))
      this.lit = foundLight(this.night, Math.hypot(m.x - this.g.p.x, m.y - this.g.p.y), this.three ? foeMost(m.def.id, m.def.color) : FOUND);
    this.drawSprite(spr, m.x + lx + kx, m.y + 0.05 + bob + ly + ky, size, form < 1 ? 0.55 + 0.45 * form : 1, tint, undefined, lift, bent);
    this.lit = 1;
    if (this.night > 0.35 && !m.boss && form >= 1) this.nightGlint(m, spr, m.x + lx + kx, m.y + 0.05 + bob + ly + ky, size, lift, bent);
    this.seen(m, spr, kx);
    if (m.def.shape === 'moth' || m.def.shape === 'salamander') this.ownLight(m, m.x + lx + kx, m.y + 0.05 + bob + ly + ky, lift);
    if (m.mate !== undefined && m.mate >= 0) this.drawChain(m);
    if (m.gleam) this.findGleam(m, m.x + lx + kx, m.y + 0.05 + bob + ly + ky, lift);
    if (crack > 0 && !this.three && m.flash <= 0) {
      // classic 2D: the cold flicker added over the sprite
      const z = this.zoom * size;
      const [sx, sy] = this.worldToScreen(m.x + lx + kx, m.y + 0.05 + bob + ly + ky, lift + bent.lift);
      this.ctx.globalCompositeOperation = 'lighter';
      this.ctx.globalAlpha = 0.35 * crack;
      this.blit(spr, sx, sy, spr.width * z, spr.height * z, bent);
      this.ctx.globalAlpha = 1;
      this.ctx.globalCompositeOperation = 'source-over';
    }
    // a hurler heaving its boulder holds it overhead (once thrown, the boulder is drawn on its own: drawBoulder)
    if (crouch >= 0 && m.hurl) this.drawBoulder(m, lx + kx);
    this.hl = 0;
    if (m.mendCast !== undefined) this.mendChannel(m);
    if (winded(this.g, m)) this.windedStars(m);
    if (m.flash > 0 && !this.three) {
      const z = this.zoom * m.size;
      const [sx, sy] = this.worldToScreen(m.x + lx + kx, m.y + 0.05 + bob + ly + ky, jump + bent.lift);
      this.ctx.globalCompositeOperation = 'lighter';
      this.ctx.globalAlpha = 0.6;
      this.blit(spr, sx, sy, spr.width * z, spr.height * z, bent);
      this.ctx.globalAlpha = 1;
      this.ctx.globalCompositeOperation = 'source-over';
    }
    if (m.worldBoss) {
      const wtop = m.y - (spr.height * m.size) / TS - 0.05;
      this.hpBar(m.x, wtop, m.hp / m.maxHp, 2.2, m.accent, true, m.y - wtop);
      this.nameTag(m.x, wtop - 0.15, m.name, '#ffb347', `World boss · Lv ${m.level}`, 'm' + m.id, -950, undefined, m.y - wtop + 0.15);
      return;
    }
    // a boulder held overhead: the name and the bar ride above it
    const held = crouch >= 0 && m.hurl ? boulderAt(this.g.now, m) : null;
    const top = m.y - (m.size * (0.95 + headroom(look)) + 0.1) - jump - (held ? Math.max(0, held.lift + held.scale * 0.875 - m.size * 0.95) : 0);
    if (heap) {
      // struck, it shows how much is left of it, and still not what it is
      if (m.hp < m.maxHp) this.hpBar(m.x, top, m.hp / m.maxHp, 0.8 * m.size, '#d33', false, m.y - top);
      return;
    }
    if (m.elite) {
      // (a regional elite of a chunked realm wears its own colour, as on its far mark)
      const ec = m.def.regional ? REGIONAL_COLOR : ELITE_COLOR;
      this.hpBar(m.x, top, m.hp / m.maxHp, 0.8 * m.size, ec, true, m.y - top);
      if (m.elite.shield > 0) this.hpBar(m.x, top - 0.09, m.elite.shield / (m.maxHp * 0.2), 0.8 * m.size, '#a98bff', true, m.y - top + 0.09);
      const mods = m.elite.mods.map((id) => ELITE_MOD[id].label).join(' · ');
      // (a regional elite of Realm 2.0 wears no rolled affixes: what it is instead, e.g. "Hedge Captain")
      const sub = m.def.regional ? `${m.def.name} · Lv ${m.level}` : `Lv ${m.level} ${mods}`;
      this.nameTag(m.x, top - 0.2, m.name, m.elite.enraged ? '#ff6a3d' : ec, sub, 'm' + m.id, -200 + this.targetPrio(m), undefined, m.y - top + 0.2);
      return;
    }
    if (m.leader) {
      this.hpBar(m.x, top, m.hp / m.maxHp, 0.8 * m.size, '#ffb35a', true, m.y - top);
      this.nameTag(m.x, top - 0.15, m.name, '#ffb35a', `Camp leader · Lv ${m.level}`, 'm' + m.id, -150 + this.targetPrio(m), undefined, m.y - top + 0.15);
      return;
    }
    if (m.hp < m.maxHp || m.boss || m.target === 'player') this.hpBar(m.x, top, m.hp / m.maxHp, 0.8 * m.size, m.boss ? '#ff4fd8' : '#d33', m.boss || (this.farZo > 0 && (this.targetPrio(m) < 0 || this.hoveredTag(m.x, top - 0.15))), m.y - top);
    const pl = this.g.level('combat');
    const col = m.boss ? '#ff7fe5' : m.level > pl + 5 ? '#ff5050' : m.level > pl + 2 ? '#ffa040' : m.level < pl - 8 ? '#9a9a9a' : '#f0f0f0';
    // a plain monster is named when it matters: close by, after you, hurt, or with the view zoomed right in (a herd
    // of boars across the screen no longer wears a forest of tags; hovering one still shows its card)
    if (!m.boss && isRestless(m)) {
      // (the season's restless kind comes in herds: one name among them, and what the word means on the one that is meant)
      const a = this.g.action;
      const fought = a?.type === 'attack' ? a.monster : null;
      const meant = m === fought || 'm' + m.id === this.hotKey;
      if (this.zoom > 2.0 && (meant || (m === this.restless.one && !(fought && isRestless(fought)))))
        this.nameTag(m.x, top - 0.15, m.name, col, meant ? RESTLESS_WORD : undefined, 'm' + m.id, this.targetPrio(m), undefined, m.y - top + 0.15);
      return;
    }
    if (m.boss || (this.zoom > 2.0 && plainTagged(m, this.g.p.x, this.g.p.y, this.zoom)))
      this.nameTag(m.x, top - 0.15, `${m.name}`, col, m.boss || this.zoom > 2.8 ? `Lv ${m.level}` : undefined, 'm' + m.id, (m.boss ? -200 : 0) + this.targetPrio(m), undefined, m.y - top + 0.15);
  }

  /** After dark: the eyes of a foe near the player, and a slime's wet crown, give their light back (nightglint.ts). */
  private nightGlint(m: Monster, spr: HTMLCanvasElement, x: number, y: number, size: number, lift: number, pose: Pose) {
    const a = this.g.action;
    const k = glintLevel(this.night, Math.hypot(m.x - this.g.p.x, m.y - this.g.p.y), m === this.hot || (a?.type === 'attack' && a.monster === m));
    if (k < 0.05) return;
    const g = glintOf(spr, m.def.shape === 'slime');
    if (!g) return;
    const ink = glintInk(m.color);
    if (this.three) return this.three.glint(g, k, ink);
    const { ctx } = this;
    const z = this.zoom * size;
    const [sx, sy] = this.worldToScreen(x, y, lift + pose.lift);
    const zx = z * pose.sx, zy = z * pose.sy;
    const paint = (list: number[], c: Ink, alpha: number) => {
      ctx.fillStyle = `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
      ctx.globalAlpha = alpha;
      for (let i = 0; i < list.length; i += 2) {
        const up = (spr.height - list[i + 1]) * zy;
        ctx.fillRect(Math.round(sx + (list[i] - g.w / 2) * zx + pose.lean * up), Math.round(sy - up), Math.ceil(zx), Math.ceil(zy));
      }
    };
    paint(g.rim, ink.rim, 0.8 * k);
    paint(g.eyes, ink.eyes, k);
    ctx.globalAlpha = 1;
  }

  /**
   * Realm 2.0: the light a creature carries. A lampmoth's lamp (faint by day, brighter as it sheds its dust) and the
   * coals down an Ashrunner's back (dull after dark, ablaze round its ring), each with a pool on the ground at night.
   */
  private ownLight(m: Monster, x: number, y: number, lift: number) {
    const moth = m.def.shape === 'moth';
    const lit = moth ? m.dustOff !== undefined : !!m.ring;
    const k = (moth ? 0.35 : 0) + (lit ? 0.4 : 0) + (moth ? 0.6 : 0.5) * this.night;
    if (k <= 0) return;
    const [sx, sy] = this.worldToScreen(x, y, lift + (moth ? (lit ? 0.3 : 0.2) - (this.three ? 0.12 : 0) : 0.35) * m.size);
    this.glows.push({ x: sx, y: sy, r: this.scale * m.size * (0.45 + (moth ? 0.35 : 0.1) * this.night + (lit ? 0.35 : 0)), rgb: moth ? '255,224,138' : '255,138,61', k });
    // (after dark the lamp itself shines out of the dusk, not only the air round it)
    if (moth && this.night > 0) this.glows.push({ x: sx, y: sy, r: this.scale * m.size * (lit ? 0.5 : 0.38), rgb: '255,224,138', k: 1.7 * this.night });
    if (this.three && this.night > 0) this.three.lightPool(x, y, lit ? 3.2 : moth ? 2.6 : 1.7, lit ? 2.6 : moth ? 2.1 : 1.35, (moth || lit ? 0.8 : 0.45) * this.night, this.tintDisc(WHITE), m.accent);
  }

  /** What gleams in a pilferer's jaws: a glint by day, that swells and dies and swells again; a small light after dark. */
  private findGleam(m: Monster, x: number, y: number, lift: number) {
    const wink = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.t * 4.2 + m.id);
    const fx = x + (m.face < 0 ? -0.42 : 0.42) * m.size;
    const [sx, sy] = this.worldToScreen(fx, y, lift + 0.16 * m.size);
    this.glows.push({ x: sx, y: sy, r: this.scale * m.size * (0.42 + 0.2 * wink + 0.15 * this.night), rgb: '255,214,102', k: 0.6 + 0.4 * wink + 0.3 * this.night, star: wink });
    if (this.three && this.night > 0) this.three.lightPool(fx, y, 1.8, 1.4, 0.5 * this.night, this.tintDisc(WHITE), '#ffd666');
  }

  /**
   * After dark, a lantern swinging in the off hand and a warm pool of light on the ground around it. With both hands
   * busy (`belt`: a bow, a staff, a tool at work) it hangs lower from the belt, closer in, swinging less.
   */
  private lantern(x: number, y: number, face: number, seed: number, belt = false) {
    const k = this.g.delve ? 0 : lanternGlow(this.night) * lanternOutside(x, y);
    if (k <= 0) return;
    const lx = x - face * (belt ? 0.15 : 0.27);
    const ly = y + (belt ? 0.07 : 0.04);
    const h = (belt ? 0.27 : 0.4) + Math.sin(this.t * 4 + seed) * 0.015;
    const sway = Math.sin(this.t * 2.3 + seed) * (belt ? 0.09 : 0.16);
    const spr = fromMatrix('lantern', LANTERN_ROWS, LANTERN_PAL);
    if (this.three) {
      // the handle (row 0, column 1) is the pivot; tinted past white so the glass glows in the dark
      this.three.held(spr, lx, ly, h + 0.32, sway, 0, 4.5 * PX, 0.1, this.lanternTint.setScalar(1 + 1.6 * k));
      // its pool of light: 3 tiles across, 2.4 deep on the ground layer (an instanced quad, not painted on the layer)
      this.three.lightPool(lx, ly, 3, 2.4, 0.85 * k, this.glowDiscCanvas());
      return;
    }
    const z = this.zoom;
    const [sx, sy] = this.worldToScreen(lx, ly, h + 0.32);
    this.ctx.save();
    this.ctx.translate(sx, sy);
    this.ctx.rotate(-sway);
    this.ctx.drawImage(spr, -(spr.width * z) / 2, -z, spr.width * z, spr.height * z);
    this.ctx.restore();
    this.glows.push({ x: sx, y: sy + 2.5 * z, r: this.scale * 1.2, rgb: '255,170,80', k: 0.75 * k });
  }

  private discs = new Map<string, HTMLCanvasElement>();
  /** A soft disc of one colour (cached per colour), for light pools on the ground (in 3D, white and tinted per pool). */
  private tintDisc(hex: string): HTMLCanvasElement {
    let c = this.discs.get(hex);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 48;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, hex);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalAlpha = 0.7;
    x.fillStyle = gr;
    x.fillRect(0, 0, 48, 48);
    this.discs.set(hex, c);
    return c;
  }

  /** A soft warm disc (cached) for lantern light on the ground. */
  private glowDiscCanvas(): HTMLCanvasElement {
    if (this.glowDisc) return this.glowDisc;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,190,110,0.85)');
    gr.addColorStop(0.35, 'rgba(255,160,70,0.35)');
    gr.addColorStop(1, 'rgba(255,140,60,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return (this.glowDisc = c);
  }

  /**
   * A monster that was just hit is knocked back from its attacker and springs back (a crit harder, and it holds still for
   * a beat: hit-stop). Purely visual. Returns the offset and whether the monster is frozen mid-recoil.
   */
  /** Chips fly off an adventurer's node each time their tool lands (3D; rate-limited across the view). */
  private agentChips(agent: AgentState, x: number, node: { x: number; y: number; def: { id: string; skill: string } }) {
    if (node.def.skill === 'fishing') return;
    // the tool lands at the top of each swing (renderer swing: sin(t * 8 + x * 3))
    const cycle = Math.floor((this.t * 8 + x * 3 - Math.PI / 2) / (Math.PI * 2));
    const was = this.chipCycle.get(agent);
    this.chipCycle.set(agent, cycle);
    if (was === undefined || was === cycle) return;
    if (this.t - this.chipWindow > 1) ((this.chipWindow = this.t), (this.chipsThisWindow = 0));
    if (this.chipsThisWindow >= AGENT_CHIPS_PER_S) return;
    this.chipsThisWindow++;
    this.three!.burst(node.x + 0.5, node.y + 0.9, 0.45, chipColors(node.def.id), { n: 3, speed: 1, up: 2, life: 0.5, size: 0.05 });
  }

  /** Remember how a monster looked this frame: if it dies, it topples from there. */
  private seen(m: Monster, spr: HTMLCanvasElement, kx: number) {
    let c = this.drawnMons.get(m);
    if (!c) this.drawnMons.set(m, (c = newFallen(spr)));
    c.spr = spr;
    c.x = m.x;
    c.y = m.y + 0.05;
    c.scale = m.size;
    c.how = fallOf(m.def.shape);
    // a boss goes down slowly, in a burst of its own light
    c.slow = m.boss ? BOSS_FALL_SLOW : 1;
    c.light = m.boss ? m.accent : '';
    // fall away from the last blow (the knockback's way), else backwards from where it faced
    c.dir = Math.abs(kx) > 1e-4 ? Math.sign(kx) : -(m.face || 1);
    c.frame = this.frameNo;
  }

  /** Turn last frame's newly dead into falling bodies and queue those still falling for drawing. */
  private fallen(list: { y: number; f: () => void }[], inView: (x: number, y: number) => boolean) {
    const g = this.g;
    if (this.corpseDelve !== !!g.delve) {
      // a new map: nothing carries over
      this.corpseDelve = !!g.delve;
      this.corpses.length = 0;
      this.drawnMons.clear();
      this.drawnAgents.clear();
    } else if (this.frameDt >= GAP) {
      // back from a hidden tab: whoever fell meanwhile fell long ago
      this.drawnMons.clear();
      this.drawnAgents.clear();
    }
    for (const [m, c] of this.drawnMons) {
      if (m.dead) {
        this.fall(c);
        this.drawnMons.delete(m);
      } else if (c.frame !== this.frameNo) this.drawnMons.delete(m);
    }
    // an adventurer whose death count went up since last frame was struck down (the sim sends them back to town)
    for (const [id, c] of this.drawnAgents) {
      const a = g.sim.byId(id);
      if (a && a.deaths > c.deaths) {
        this.fall(c);
        this.drawnAgents.delete(id);
      } else if (!a || c.frame !== this.frameNo) this.drawnAgents.delete(id);
    }
    this.frameNo++;
    let n = 0;
    for (const c of this.corpses) if ((this.t - c.t0) * c.slow < TOPPLE_TIME) this.corpses[n++] = c;
    this.corpses.length = n;
    for (const c of this.corpses) if (inView(c.x, c.y)) list.push({ y: c.y, f: () => this.drawFallen(c) });
  }

  /** A body starts falling now (a fallen boss also bursts with its light). */
  private fall(c: Fallen) {
    c.t0 = this.t;
    if (this.corpses.length < MAX_CORPSES) this.corpses.push(c);
    if (c.light && this.three) this.three.burst(c.x, c.y, 0.8 * c.scale, [c.light, '#fff4c0', '#ffffff'], BOSS_BURST, true, false);
  }

  /** Remember how an adventurer looked this frame: if they are struck down, they fall from there. */
  private seenAgent(a: AgentState, spr: HTMLCanvasElement, face: number) {
    let c = this.drawnAgents.get(a.id);
    if (!c) this.drawnAgents.set(a.id, (c = newFallen(spr)));
    c.spr = spr;
    c.x = a.x;
    c.y = a.y + 0.05;
    c.dir = -face;
    c.deaths = a.deaths;
    c.frame = this.frameNo;
  }

  private drawFallen(c: Fallen) {
    const since = (this.t - c.t0) * c.slow;
    const { angle, sink, alpha } = toppleAt(since);
    const d = falling(c.how, c.spr.width / TS, c.spr.height / TS, angle / FULL, c.dir, this.downPose);
    // the last blow carries it along; for its first moment it still burns white
    const x = c.x + c.dir * thrown(since / TOPPLE_FALL) * Math.min(1.4, c.scale) * (c.light ? 0.3 : 1);
    const lit = since < 0.09;
    // the ground answers as it lands
    if (!c.down && since >= TOPPLE_FALL) ((c.down = true), this.stepDust(x, c.y - 0.3 * c.scale, c.scale, FALL_DUST));
    if (c.light && this.three && since < TOPPLE_TIME) this.three.beam(x, c.y, c.light, 0.9 * alpha, 3.2 * c.scale);
    if (this.three) return this.three.topple(c.spr, x, c.y, c.scale, d, sink, alpha, lit ? FLASH : undefined);
    // classic 2D: the picture turned about its middle, as the model is
    const ctx = this.ctx;
    const z = this.zoom * c.scale;
    const w = c.spr.width * z;
    const h = c.spr.height * z;
    const [sx, sy] = this.worldToScreen(x, c.y + sink * 0.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(sx), Math.round(sy - d.mid * TS * z));
    ctx.rotate(d.roll);
    ctx.scale(d.sx, d.sy);
    ctx.drawImage(c.spr, -w / 2, -h / 2, w, h);
    if (lit) ((ctx.globalCompositeOperation = 'lighter'), (ctx.globalAlpha = 0.6), ctx.drawImage(c.spr, -w / 2, -h / 2, w, h));
    ctx.restore();
  }
  private readonly downPose: Down = { roll: 0, mid: 0, sx: 1, sy: 1 };

  private knock(m: Monster): [number, number, boolean] {
    let e = this.kicks.get(m);
    if (!e) this.kicks.set(m, (e = { t: -9, dx: 0, dy: 0, k: 0, flash: m.flash }));
    if (m.flash > e.flash + 1e-6) {
      // a new blow: away from whoever it is fighting
      const src = m.target === 'player' ? this.g.p : m.target ? this.g.sim.byId(m.target) : null;
      let dx = src ? m.x - src.x : 0;
      let dy = src ? m.y - src.y : 1;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      e.t = this.t;
      e.dx = dx;
      e.dy = dy;
      e.k = m.target === 'player' && this.t - this.critAt < 0.05 ? 1 : 0.5;
      if (m.boss && e.k >= 1) this.shake = Math.max(this.shake, 0.14);
      // a few tiny sparks where the blow landed (a crit throws its own spray)
      if (this.three && e.k < 1 && this.three.quality >= 1) {
        const r = 0.3 * Math.max(1, m.size);
        this.three.burst(m.x - dx * r, m.y - dy * r * 0.5, 0.45 * Math.max(1, m.size), HIT_SPARKS, HIT_BURST, true, false);
      }
    }
    e.flash = m.flash;
    const [off, frozen] = knockCurve(this.t - e.t, e.k);
    // big things barely budge: bosses take a third of the push (a crit on one shakes the camera instead)
    const mass = Math.max(1, m.size) * (m.boss ? 3 : 1);
    return [(e.dx * off) / mass, (e.dy * off) / mass, frozen];
  }

  /** Is its quarry within its blow's reach (Game.updateMonsters)? Whom the page is not told of is taken to be. */
  private reaches(m: Monster): boolean {
    const t = m.target === 'player' ? this.g.p : this.g.sim.byId(m.target!);
    return !t || Math.hypot(t.x - m.x, t.y - m.y) <= blowReach(m) + 0.3;
  }

  /** Seconds since a world boss's last slam or ring came down. */
  private sinceSlam(): number {
    let s = Infinity;
    for (const t of telegraphs(this.g)) if (t.hit) s = Math.min(s, this.g.now - t.at);
    return s;
  }

  /** Label priority boost for the player's current target and for monsters fighting them. */
  private targetPrio(m: Monster) {
    const a = this.g.action;
    return a?.type === 'attack' && a.monster === m ? -500 : m.target === 'player' ? -120 : 0;
  }

  /** Pulsing glow + coloured outline for elite champions. */
  private eliteAura(m: Monster, spr: HTMLCanvasElement, bob: number, pose: Pose) {
    const e = m.elite!;
    const ctx = this.ctx;
    const pulse = 0.75 + Math.sin(this.t * 4 + m.id) * 0.25;
    const [gx, gy] = this.worldToScreen(m.x, m.y - 0.45 * m.size);
    const rad = this.scale * 1.1 * m.size;
    const gl = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
    gl.addColorStop(0, hexA(e.color, 0.38 * pulse));
    gl.addColorStop(1, hexA(e.color, 0));
    ctx.fillStyle = gl;
    ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    if (this.three) return; // the 3D model glows instead (tint)
    // outline: draw the sprite tinted, offset in 4 directions
    const key = e.color;
    let tinted = this.eliteTint.get(spr);
    if (!tinted || tinted.key !== key) {
      const c = document.createElement('canvas');
      c.width = spr.width;
      c.height = spr.height;
      const cx = c.getContext('2d')!;
      cx.drawImage(spr, 0, 0);
      cx.globalCompositeOperation = 'source-in';
      cx.fillStyle = key;
      cx.fillRect(0, 0, c.width, c.height);
      tinted = { key, c };
      this.eliteTint.set(spr, tinted);
    }
    const z = this.zoom * m.size;
    const [sx, sy] = this.worldToScreen(m.x, m.y + 0.05 + bob, pose.lift);
    const w = spr.width * z;
    const h = spr.height * z;
    const o = Math.max(1, Math.round(z * 0.8));
    ctx.globalAlpha = 0.55 + 0.45 * pulse;
    for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o]]) this.blit(tinted.c, sx + dx, sy + dy, w, h, pose);
    ctx.globalAlpha = 1;
  }

  private arrowSprs = new Map<string, HTMLCanvasElement>();
  /** An arrow in flight (the nocked arrow's art, fletched in the shot's colour), cached per colour. */
  private flyingArrow(color: string): HTMLCanvasElement {
    let c = this.arrowSprs.get(color);
    if (!c) this.arrowSprs.set(color, (c = arrowSprite(color).spr));
    return c;
  }

  /** The monster an effect belongs to: the nearest living one where it appeared (looked up once), null once gone. */
  private ownerOf(f: Fx): Monster | null {
    let m = this.fxOwner.get(f);
    if (m === undefined) {
      m = null;
      let best = 0.36; // squared: within 0.6 tiles
      for (const o of this.g.monsters) {
        if (o.dead) continue;
        const d = (o.x - f.x) ** 2 + (o.y - f.y) ** 2;
        if (d < best) {
          best = d;
          m = o;
        }
      }
      this.fxOwner.set(f, m);
    }
    return m && !m.dead ? m : null;
  }

  /**
   * Monster behaviours in 3D, each frame while their effect lasts: true when drawn here (instead of a 2D stroke).
   * A guard raises shield-plates, a howl sends out rings of sparks, a heal leaves a glow on the ground; a mender's
   * channel is drawn from the mender itself (mendChannel), so its 'mendcast' needs nothing more.
   */
  private behaviorFx3d(f: Fx, fresh: boolean, seen: boolean): boolean {
    const t3 = this.three!;
    switch (f.kind) {
      case 'guard': {
        if (!seen) return true;
        const m = this.ownerOf(f);
        const x = m ? m.x : f.x;
        const y = m ? m.y : f.y;
        const size = m ? m.size : 1;
        const dir = f.tag === 'L' ? -1 : 1;
        // the blow glances off: pale steel sparks where it meets the plates
        if (fresh) t3.burst(x + dir * PLATE_R * size, y + 0.05, 0.45 * size, GUARD_SPARK_COLS, GUARD_SPARKS, true);
        this.guardPlates(x, y, size, dir, f.t);
        return true;
      }
      case 'howl':
        if (!seen) return true;
        if (fresh) this.howlRing(f, false);
        if (f.t >= HOWL_ECHO && !this.fxEcho.has(f)) {
          this.fxEcho.add(f);
          this.howlRing(f, true);
        }
        return true;
      case 'mendcast':
        return true;
      case 'slam':
        // a leaper comes down: the ring of its mark flashes out along the ground (dust from burst3d)
        if (seen) this.onGround(() => this.drawFx(f.kind, f.x, f.y, f.t, f.tag));
        return true;
      case 'heal': {
        // a soft green glow on the ground under whoever was healed (the motes rise from burst3d)
        if (!seen) return true;
        const k = 1 - f.t / 0.8;
        t3.lightPool(f.x, f.y, 1.7, 1.36, 0.75 * k, this.tintDisc(WHITE), MEND_GREEN);
        return true;
      }
    }
    return false;
  }

  /** A guard's shield-plates (3D): a short curved wall springing up on the struck side `dir`, then sinking back. */
  private guardPlates(x: number, y: number, size: number, dir: number, t: number) {
    const t3 = this.three!;
    const spr = plateSprite();
    const k = plateGlow(t);
    const tint = this.plateTint.setRGB(k * 0.92, k, k * 1.1);
    for (let i = 0; i < PLATE_ANGLES.length; i++) {
      const up = plateRise(t - plateDelay(i));
      if (up <= 0) continue;
      const a = plateAngle(i, dir);
      const r = PLATE_R * size;
      t3.turned(spr, x + Math.cos(a) * r, y + Math.sin(a) * r, -(1 - up) * PLATE_TALL * size, plateYaw(a), PLATE_SCALE * size, 1, tint, THIN);
    }
  }

  /** A ring of amber sparks flung out level from a howling monster's head (3D); the echo ring is lower and slower. */
  private howlRing(f: Fx, echo: boolean) {
    const t3 = this.three!;
    const m = this.ownerOf(f);
    const x = m ? m.x : f.x;
    const y = m ? m.y : f.y;
    const size = m ? m.size : 1;
    const n = howlSparks(t3.quality);
    const sp = echo ? 2.1 : 2.9;
    const h = (echo ? 0.55 : 0.68) * size;
    for (let i = 0; i < n; i++) {
      const a = ((i + (echo ? 0.5 : 0)) / n) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      t3.mote(x + c * 0.22 * size, y + sn * 0.22 * size, h, c * sp, 0.3, sn * sp, HOWL_SPARKS[i % HOWL_SPARKS.length], 0.6, 0.06, 0, 1.1);
    }
  }

  /**
   * Monsters 5.0 on the ground: leap marks and embers (hazards.ts) as one ground mark; in 3D burning embers also give
   * off sparks (a slime's goo, bubbles) that rise and wink out.
   */
  private denGround(den: readonly [number, number], inView: (x: number, y: number) => boolean) {
    this.onGround((ctx, s) => drawDen(ctx, s, den[0], den[1], { toScreen: (x, y) => this.worldToScreen(x, y), ry: (x, y, sy, r) => (this.decalMode ? this.groundRy(x, y, sy, r) : s * r * 0.46), inView }));
  }
  private chainGround(m: Monster, inView: (x: number, y: number) => boolean) {
    this.onGround((ctx, s) => drawChainLane(ctx, s, this.t, this.g.now, m, { toScreen: (x, y) => this.worldToScreen(x, y), ry: (x, y, sy, r) => (this.decalMode ? this.groundRy(x, y, sy, r) : s * r * 0.46), inView }));
  }
  /** Is it the first of its yoked pair to be asked about, since `pairs` was cleared? */
  private firstOfPair(m: Monster): boolean {
    const key = m.mate !== undefined && m.mate >= 0 ? Math.min(m.id, m.mate) : m.id;
    if (this.pairs.has(key)) return false;
    this.pairs.add(key);
    return true;
  }
  /**
   * The chain between a yoked pair, collar to collar (hazards.ts linkAt), drawn once with whichever of the two is drawn first:
   * the farther one, so that in the classic view the nearer stands before it. In 3D its links are models, all in two draw calls.
   */
  private drawChain(m: Monster) {
    let o: Monster | undefined;
    for (const n of this.g.monsters) if (n.id === m.mate) o = n;
    if (!o || o.dead || !this.firstOfPair(m)) return;
    const { three, link } = this, now = this.g.now;
    const x0 = m.x + m.face * 0.28 * m.size, x1 = o.x + o.face * 0.28 * o.size;
    const h0 = m.size * (posed(m, now, 0) === 4 ? 0.16 : 0.32), h1 = o.size * (posed(o, now, 0) === 4 ? 0.16 : 0.32);
    const taut = !!m.chain && now >= m.chain.off;
    const tint = this.linkTint.setScalar(three ? foundLight(this.night, Math.hypot((x0 + x1) / 2 - this.g.p.x, (m.y + o.y) / 2 - this.g.p.y), foeMost(m.def.id, m.def.color)) : 1);
    for (let i = 0; i < CHAIN_LINKS; i++) {
      linkAt(i, x0, m.y + 0.1, x1, o.y + 0.1, h0, h1, taut, link);
      const spr = linkSprite(i);
      if (three) three.turned(spr, link.x, link.y, link.h, link.yaw, 1, 1, tint, THIN);
      else this.inHand(spr, link.x, link.y, link.h, -link.yaw, 0, 0, spr.width / 2, spr.height / 2, 0);
    }
  }
  private hazardGround(list: readonly Monster[], inView: (x: number, y: number) => boolean) {
    const g = this.g;
    // (one mark per monster: two fights at the edges of the view stay two small patches)
    for (const m of list)
      this.onGround((ctx, s) =>
        drawHazards(g, ctx, s, this.t, [m], {
          toScreen: (x, y) => this.worldToScreen(x, y),
          ry: (x, y, sy, r) => (this.decalMode ? this.groundRy(x, y, sy, r) : s * r * 0.46),
          inView,
        }),
      );
    const three = this.three;
    if (!three) return;
    const rate = EMBER_MOTES * moteRate(three.quality) * this.frameDt;
    for (const m of list) {
      if (!m.embers?.length) continue;
      const col = emberColor(m.def);
      let cols = this.emberCols.get(col);
      if (!cols) this.emberCols.set(col, (cols = [new Color(col), new Color(lerpHex(col, '#fff4c8', 0.6)), new Color(lerpHex(col, '#ffffff', 0.3))]));
      for (const e of m.embers) {
        if (!emberBurning(g.now, e) || !inView(e.x, e.y) || Math.random() >= rate) continue;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.3;
        three.mote(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * 0.7, 0.04, (Math.random() - 0.5) * 0.25, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2, cols[Math.floor(Math.random() * 3)], 0.55 + Math.random() * 0.3, 0.05, -0.6, 1.5);
      }
    }
    // Monsters 7: silt swirling in toward a siltcoil's jaws; puffs of smoke rising off a sootshell's bank
    const q = moteRate(three.quality) * this.frameDt;
    for (const m of list) {
      if (m.dragOff !== undefined && inView(m.x, m.y)) {
        const R = dragRadius(m);
        const J = jawRadius(m);
        for (let n = WHIRL_MOTES * q; n > 0; n--) {
          if (n < 1 && Math.random() >= n) break;
          const a = Math.random() * Math.PI * 2;
          const r = J + Math.random() * (R - J);
          const spin = m.id % 2 ? 1 : -1;
          // tangent (the whirl turning) plus a pull inward
          const vx = -Math.sin(a) * spin * 1.4 - Math.cos(a) * 0.9;
          const vz = Math.cos(a) * spin * 1.4 - Math.sin(a) * 0.9;
          three.mote(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r, 0.05, vx, 0.25 + Math.random() * 0.3, vz, this.siltCols[Math.floor(Math.random() * 3)], 0.6, 0.06, 0.6, 1);
        }
      }
      const S = m.smoke;
      if (S && smokeLive(g.now, S) && inView(S.x, S.y)) {
        const look = smokeLook(g.now - S.at);
        for (let n = SMOKE_MOTES * q * look.a; n > 0; n--) {
          if (n < 1 && Math.random() >= n) break;
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * S.r * look.r * 0.9;
          three.mote(S.x + Math.cos(a) * r, S.y + Math.sin(a) * r, 0.15, (Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.35, (Math.random() - 0.5) * 0.3, this.smokeCols[Math.floor(Math.random() * 3)], 1.2 + Math.random() * 0.6, 0.16, -0.15, 0.7);
        }
      }
    }
  }

  /**
   * A hurler's boulder (Monsters 5.1, a voxel model in 3D): held overhead while it heaves, then rolling down its lane,
   * turning as it goes and kicking up a little dust in 3D. `dx`: the hurler's own sway, so the boulder stays in hand.
   */
  private drawBoulder(m: Monster, dx = 0, lane = m.hurl) {
    const b = boulderAt(this.g.now, m, lane);
    if (!b) return;
    const held = m.hurl !== undefined && this.g.now < m.hurl.off;
    this.drawSprite(boulderSprite(m.color, m.accent, b.frame), b.x + (held ? dx : 0), b.y, b.scale, 1, undefined, undefined, b.lift);
    const three = this.three;
    if (!three || held || b.lift > 0.2) return;
    const L = lane!;
    if (Math.random() < 14 * moteRate(three.quality) * this.frameDt) {
      const t = this.g.world.tile(Math.floor(b.x), Math.floor(b.y));
      const c = floorPalette(this.g.world)?.[t] ?? TILE_COLORS[t] ?? '#8a7552';
      let col = this.dustCols.get(c);
      if (!col) this.dustCols.set(c, (col = new Color(lerpHex(c, '#ffffff', 0.25))));
      const side = Math.random() - 0.5;
      three.mote(b.x - L.ux * 0.4 - L.uy * side * 0.6, b.y - L.uy * 0.4 + L.ux * side * 0.6, 0.05, -L.ux * 0.6 + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.5, -L.uy * 0.6 + (Math.random() - 0.5) * 0.4, col, 0.5, 0.07, 1.2, 1);
    }
  }

  /** A winded leaper: three little stars wheeling round its head, under its name (2D overlay in both views). */
  private windedStars(m: Monster) {
    const ctx = this.ctx;
    const d = Math.max(2, Math.round(this.scale * 0.07));
    for (let i = 0; i < 3; i++) {
      const a = this.t * 4.5 + (i / 3) * Math.PI * 2;
      // the far side of the wheel sits a little higher and dimmer (a ring seen from above)
      const [sx, sy] = this.worldToScreen(m.x + Math.cos(a) * 0.36 * m.size, m.y, m.size * 0.8 - Math.sin(a) * 0.09);
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(a);
      ctx.fillStyle = 'rgba(20,16,30,0.75)';
      ctx.fillRect(Math.round(sx - d), Math.round(sy - d * 2.5), d * 2, d * 5);
      ctx.fillRect(Math.round(sx - d * 2.5), Math.round(sy - d), d * 5, d * 2);
      ctx.fillStyle = i === 1 ? '#c8e0ff' : '#fff1a8';
      ctx.fillRect(Math.round(sx - d / 2), Math.round(sy - d * 2), d, d * 4);
      ctx.fillRect(Math.round(sx - d * 2), Math.round(sy - d / 2), d * 4, d);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * A mender channelling its heal. In 3D: a green glow and a ring closing in on the ground, motes rising around it
   * and arcing over to the kin it tends. In classic 2D (where the 'mendcast' ring shows the channel): a file of motes
   * running from the mender to that kin.
   */
  private mendChannel(m: Monster) {
    const g = this.g;
    const o = mendTarget(g, m);
    const three = this.three;
    if (three) {
      const u = mendProgress(g.now, m.mendCast!, MEND_CAST);
      this.onGround((gc, gs) => {
        const [gx, gy] = this.worldToScreen(m.x, m.y);
        const r = gs * (0.7 + 0.25 * u) * m.size;
        gc.globalAlpha = 0.35 + 0.5 * u;
        gc.drawImage(this.tintDisc(MEND_GREEN), gx - r, gy - r * 0.8, r * 2, r * 1.6);
        const rr = (1.3 - 0.85 * u) * m.size;
        gc.globalAlpha = 0.9 - 0.4 * u;
        gc.strokeStyle = '#8fe08a';
        gc.lineWidth = Math.max(2, gs * 0.07);
        gc.beginPath();
        gc.ellipse(gx, gy, gs * rr, this.groundRy(m.x, m.y, gy, rr), 0, 0, Math.PI * 2);
        gc.stroke();
        gc.globalAlpha = 1;
      });
      const rate = moteRate(three.quality) * this.frameDt;
      if (Math.random() < MEND_COLUMN * rate) {
        // the column: motes drifting up around the mender, gathering speed
        const a = Math.random() * Math.PI * 2;
        const r = (0.22 + Math.random() * 0.18) * m.size;
        const c = MEND_MOTES[Math.floor(Math.random() * MEND_MOTES.length)];
        three.mote(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r, 0.05, -Math.cos(a) * 0.12, 0.75 + Math.random() * 0.5, -Math.sin(a) * 0.12, c, 1, 0.05, -0.7, 1.1);
      }
      if (o && Math.random() < MEND_THREAD * rate) {
        // the thread: a mote thrown from the mender's hands, landing on its patient as it fades
        const h0 = 0.7 * m.size;
        const h1 = 0.45 * o.size;
        const x0 = m.x + (Math.random() - 0.5) * 0.15;
        const y0 = m.y + (Math.random() - 0.5) * 0.1;
        const c = MEND_MOTES[Math.floor(Math.random() * MEND_MOTES.length)];
        three.mote(x0, y0, h0, (o.x - x0) / MEND_FLIGHT, arcVy((h1 - h0) * VS, MEND_FLIGHT, MEND_GRAV), (o.y - y0) / MEND_FLIGHT, c, MEND_FLIGHT, 0.06, MEND_GRAV, 1.1);
      }
      return;
    }
    if (!o) return;
    const ctx = this.ctx;
    const d = Math.max(2, Math.round(this.scale * 0.09));
    const h0 = 0.7 * m.size;
    const h1 = 0.45 * o.size;
    for (let i = 0; i < MEND_THREAD_2D; i++) {
      const p = threadPhase(this.t, i, MEND_THREAD_2D);
      const b = bump(p);
      const [sx, sy] = this.worldToScreen(m.x + (o.x - m.x) * p, m.y + (o.y - m.y) * p, h0 + (h1 - h0) * p + 0.35 * b);
      ctx.globalAlpha = Math.min(1, b * 2.5);
      ctx.fillStyle = i % 2 ? '#b8ffc8' : MEND_GREEN;
      ctx.fillRect(Math.round(sx - d / 2), Math.round(sy - d / 2), d, d);
    }
    ctx.globalAlpha = 1;
  }

  /** Voxel particles for an effect that just appeared (3D view). */
  private burst3d(kind: string, x: number, y: number, tag?: string) {
    const t3 = this.three!;
    if (kind === 'death') {
      const c = tag ?? '#cfcfcf';
      t3.burst(x, y, 0.45, [c, lerpHex(c, '#000000', 0.35), lerpHex(c, '#ffffff', 0.3)], { n: 16, speed: 1.7, up: 2.6, life: 0.95, size: 0.09 });
    } else if (kind === 'chip') {
      t3.burst(x, y, 0.45, chipColors(tag), { n: 5, speed: 1.1, up: 2.2, life: 0.6, size: 0.06 });
    } else if (kind === 'dig') {
      t3.burst(x, y, 0.1, ['#6b5536', '#8a6d45', '#4a3a26'], { n: 12, speed: 1.3, up: 2.2, life: 0.7, size: 0.08 });
    } else if (kind === 'slam') {
      // dust and chips of the ground it lands on, thrown out of the ring
      const t = this.g.world.tile(Math.floor(x), Math.floor(y));
      const c = floorPalette(this.g.world)?.[t] ?? TILE_COLORS[t] ?? '#8a7552';
      t3.burst(x, y, 0.08, [c, lerpHex(c, '#ffffff', 0.35), lerpHex(c, '#000000', 0.3), '#ffb36a'], SLAM_DUST);
    } else if (kind === 'crumble') {
      // a hurler's boulder breaks up: chunks in its colours (tag: body then streak colour), and dust off the ground
      const body = tag?.slice(0, 7) || '#8a7552';
      const streak = tag?.slice(7, 14) || body;
      t3.burst(x, y, 0.35, [body, shade(body, -0.3), shade(body, 0.25), streak], CRUMBLE_CHUNKS);
      const t = this.g.world.tile(Math.floor(x), Math.floor(y));
      const c = floorPalette(this.g.world)?.[t] ?? TILE_COLORS[t] ?? '#8a7552';
      t3.burst(x, y, 0.06, [c, lerpHex(c, '#ffffff', 0.35)], CRUMBLE_DUST);
    } else if (kind === 'shatter') {
      // a hoarwisp splits (or a half melts): splinters of rime in its colours (tag: body then core colour)
      const body = tag?.slice(0, 7) || '#dceeff';
      const core = tag?.slice(7, 14) || body;
      t3.burst(x, y, 0.55, [body, lerpHex(body, '#ffffff', 0.5), core, lerpHex(core, '#ffffff', 0.4)], SHATTER_SHARDS, true);
    } else if (kind === 'puff') {
      // a sootshell belches: a burst of soot rolling out low over the ground
      t3.burst(x, y, 0.3, [SOOT, SMOKE_GREY, lerpHex(SMOKE_GREY, '#ffffff', 0.25), '#ff8a3d'], PUFF_SOOT, false, false);
    } else if (kind === 'stonedust') {
      // blocks laid on a work: dust of the stone rolling off its foot (tag: the block's colour, '!' on a finished course)
      const c = tag?.slice(0, 7) || '#b8b09c';
      const big = tag?.endsWith('!');
      t3.burst(x, y, 0.15, [c, lerpHex(c, '#ffffff', 0.4), '#e8e0cc'], big ? STONE_DUST_BIG : STONE_DUST, false, false);
    } else if (kind === 'crit') {
      // a spray of bright sparks at the blow's height (tag: the monster's size)
      const sz = Number(tag) || 1;
      t3.burst(x, y, 0.5 * sz, ['#fffbe0', '#ffe066', '#ffb02e'], { n: 12, speed: 3.2, up: 1.2, life: 0.3, size: 0.05, grav: 3, glow: 1.6 }, true);
    } else if (kind === 'heal') {
      // soft green motes drifting up around whoever was healed
      t3.burst(x, y, 0.35, ['#5dff7a', '#b8ffc8', '#2fd25a'], { n: 12, speed: 0.6, up: 1.4, life: 0.9, size: 0.075, grav: -1.2, glow: 1.3 }, true, false);
    } else if (kind === 'levelup') {
      t3.burst(x, y, 0.3, ['#ffe27a', '#fff4c0', '#ffb84a'], { n: 28, speed: 1.1, up: 3.2, life: 1.2, size: 0.07, grav: 2 }, true);
    }
  }

  /** Vertical radius, on the current layer, of a ground circle of radius `r` tiles centred at (x, y) drawn at `sy`. */
  private groundRy(x: number, y: number, sy: number, r: number): number {
    return Math.max(0.01, this.worldToScreen(x, y + r)[1] - sy);
  }

  private drawFx(kind: string, x: number, y: number, t: number, tag?: string) {
    const ctx = this.ctx;
    const s = this.scale;
    const [sx, sy] = this.worldToScreen(x, y);
    const k = t / 0.8;
    ctx.save();
    switch (kind) {
      case 'slash':
        if (k > 0.35) break;
        ctx.strokeStyle = `rgba(255,255,255,${1 - k / 0.35})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy - s * 0.5, s * 0.5, -1 + k * 3, 0.2 + k * 3);
        ctx.stroke();
        break;
      case 'rend':
        ctx.strokeStyle = `rgba(255,160,40,${1 - k})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx - s * 0.6, sy - s * 1.1);
        ctx.lineTo(sx + s * 0.6, sy + s * 0.1);
        ctx.stroke();
        break;
      case 'sweep': {
        const rx = s * 2.6 * (0.3 + k);
        ctx.strokeStyle = `rgba(180,220,255,${1 - k})`;
        ctx.lineWidth = this.decalMode ? Math.max(3, s * 0.18) : 4;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, this.decalMode ? this.groundRy(x, y, sy, 2.6 * (0.3 + k)) : s * 1.2 * (0.3 + k), 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'heal':
      case 'levelup': {
        const col = kind === 'heal' ? '93,255,122' : '255,230,120';
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + t * 2;
          ctx.fillStyle = `rgba(${col},${1 - k})`;
          ctx.fillRect(sx + Math.cos(a) * s * 0.5, sy - k * s * 1.5 - Math.sin(a) * s * 0.2 - s * 0.3, 3, 3);
        }
        break;
      }
      case 'trance':
        ctx.strokeStyle = `rgba(255,240,80,${1 - k})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy - s * 0.5, s * (0.4 + k), 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'quake':
        ctx.strokeStyle = `rgba(255,79,216,${1 - k})`;
        ctx.lineWidth = this.decalMode ? Math.max(3, s * 0.2) : 4;
        ctx.beginPath();
        ctx.ellipse(sx, sy, s * 3 * k, this.decalMode ? this.groundRy(x, y, sy, 3 * k) : s * 1.4 * k, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'crit': {
        // a star of short sparks bursting out from the blow (classic 2D)
        const k2 = t / 0.3;
        if (k2 >= 1) break;
        const h = s * 0.5 * (Number(tag) || 1);
        ctx.strokeStyle = '#ffe066';
        ctx.globalAlpha = 1 - k2;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + x;
          const r0 = s * (0.15 + k2 * 0.5);
          const r1 = r0 + s * 0.22 * (1 - k2);
          ctx.moveTo(sx + Math.cos(a) * r0, sy - h + Math.sin(a) * r0 * 0.7);
          ctx.lineTo(sx + Math.cos(a) * r1, sy - h + Math.sin(a) * r1 * 0.7);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      case 'chip': {
        // a few chips thrown up and falling back (classic 2D)
        const cols = chipColors(tag);
        const k2 = t / 0.6;
        if (k2 >= 1) break;
        for (let i = 0; i < 5; i++) {
          const a = i * 1.3 + x * 7;
          const vx = Math.cos(a) * 0.6;
          ctx.fillStyle = cols[i % cols.length];
          ctx.globalAlpha = 1 - k2;
          ctx.fillRect(sx + vx * s * t * 1.6, sy - s * 0.4 - s * (2.2 * t - 4.5 * t * t) * (0.7 + (i % 3) * 0.2), 3, 3);
        }
        ctx.globalAlpha = 1;
        break;
      }

      case 'guard': {
        // a shield-bearer's raised guard: a bright arc on the struck side
        const dir = tag === 'L' ? -1 : 1;
        ctx.strokeStyle = `rgba(200,225,255,${0.9 * (1 - k)})`;
        ctx.lineWidth = Math.max(2, s * 0.08);
        ctx.beginPath();
        ctx.arc(sx + dir * s * 0.25, sy - s * 0.5, s * (0.45 + k * 0.15), dir > 0 ? -Math.PI * 0.4 : Math.PI * 0.6, dir > 0 ? Math.PI * 0.4 : Math.PI * 1.4);
        ctx.stroke();
        break;
      }
      case 'mendcast':
        // a mender gathering its heal: a soft green ring closing in
        ctx.strokeStyle = `rgba(143,224,138,${0.8 * (1 - k)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy - s * 0.5, s * (1 - k * 0.7), s * (0.5 - k * 0.35), 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'slam': {
        // a leaper lands: its mark's ring flashes outward and fades, with a puff of dust (classic 2D)
        const r = Number(tag) || 1.25;
        const rr = r * (1 + k * 0.35);
        ctx.strokeStyle = `rgba(255,179,106,${0.95 * (1 - k)})`;
        ctx.lineWidth = this.decalMode ? Math.max(3, s * 0.16) : Math.max(2, s * 0.1);
        ctx.beginPath();
        ctx.ellipse(sx, sy, s * rr, this.decalMode ? this.groundRy(x, y, sy, rr) : s * rr * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (!this.decalMode)
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            ctx.fillStyle = `rgba(${i % 2 ? '170,150,120' : '120,104,84'},${1 - k})`;
            ctx.fillRect(sx + Math.cos(a) * s * r * (0.4 + k * 0.8), sy + Math.sin(a) * s * r * 0.46 * (0.4 + k * 0.8) - s * k * 0.4, 3, 3);
          }
        break;
      }
      case 'crumble': {
        // a boulder breaks up (classic 2D): chunks of it thrown out and falling, in its colours
        const body = tag?.slice(0, 7) || '#8a7552';
        const streak = tag?.slice(7, 14) || body;
        const d = Math.max(2, Math.round(s * 0.11));
        ctx.globalAlpha = Math.max(0, 1 - k);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + 0.3;
          const r = s * (0.15 + k * 0.75) * (i % 3 ? 1 : 0.7);
          ctx.fillStyle = i % 4 === 0 ? streak : i % 2 ? body : shade(body, -0.3);
          ctx.fillRect(Math.round(sx + Math.cos(a) * r - d / 2), Math.round(sy - s * 0.35 + Math.sin(a) * r * 0.6 + s * k * k * 0.6 - d / 2), d, d);
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'shatter': {
        // a hoarwisp splits (classic 2D): splinters of rime flung out and falling (tag: body then core colour)
        const body = tag?.slice(0, 7) || '#dceeff';
        const core = tag?.slice(7, 14) || body;
        const d = Math.max(2, Math.round(s * 0.08));
        ctx.globalAlpha = Math.max(0, 1 - k);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + 0.2;
          const r = s * (0.2 + k * 0.9) * (i % 3 ? 1 : 0.6);
          ctx.fillStyle = i % 3 === 0 ? core : i % 2 ? body : '#ffffff';
          ctx.fillRect(Math.round(sx + Math.cos(a) * r - d / 2), Math.round(sy - s * 0.55 + Math.sin(a) * r * 0.7 + s * k * k * 0.5 - d / 2), d, d);
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'puff': {
        // a sootshell's belch: a ring of soot rolling out to the bank's edge (tag: its radius)
        const r = (Number(tag) || 1.9) * (0.5 + 0.5 * k);
        ctx.fillStyle = `rgba(62,56,52,${0.45 * (1 - k)})`;
        ctx.beginPath();
        ctx.ellipse(sx, sy, s * r, this.decalMode ? this.groundRy(x, y, sy, r) : s * r * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'stonedust': {
        // blocks laid on a work (classic 2D): pale dust rolling out low and lifting (tag: the block's colour, '!' big)
        const big = tag?.endsWith('!');
        const n = big ? 16 : 10;
        const r = big ? 1.3 : 0.8;
        const d = Math.max(2, Math.round(s * 0.12));
        const col = tag?.slice(0, 7) || '#b8b09c';
        // a low cloud of dust spreading over the ground, then the motes thrown up out of it
        ctx.globalAlpha = Math.max(0, 0.4 * (1 - k));
        ctx.fillStyle = '#d8cfb8';
        ctx.beginPath();
        ctx.ellipse(sx, sy - s * 0.1, s * r * (0.5 + 0.6 * k), s * r * 0.3 * (0.5 + 0.6 * k), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = Math.max(0, 0.95 * (1 - k));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.4;
          const rr = s * r * (0.25 + k * 0.75) * (i % 3 ? 1 : 0.65);
          ctx.fillStyle = i % 3 === 0 ? '#e8e0cc' : col;
          ctx.fillRect(Math.round(sx + Math.cos(a) * rr - d / 2), Math.round(sy + Math.sin(a) * rr * 0.45 - s * k * (0.3 + (i % 4) * 0.12) - d / 2), d, d);
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'dig':
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI + Math.PI;
          ctx.fillStyle = `rgba(${i % 2 ? '120,92,58' : '160,128,86'},${1 - k})`;
          ctx.fillRect(sx + Math.cos(a) * s * (0.2 + k * 0.7), sy + Math.sin(a) * s * k * 0.6 - s * 0.1, 3, 3);
        }
        break;
      case 'howl':
        // a pack's call: two thin arcs of sound rising off the caller
        ctx.strokeStyle = `rgba(255,204,102,${0.7 * (1 - k)})`;
        ctx.lineWidth = 2;
        for (const o of [0, 0.35]) {
          const kk = Math.min(1, k + o);
          ctx.beginPath();
          ctx.arc(sx, sy - s * 0.9, s * (0.3 + kk * 1.2), Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        }
        break;
      case 'death':
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.fillStyle = `rgba(220,220,220,${0.8 - k})`;
          ctx.fillRect(sx + Math.cos(a) * s * k * 0.8, sy - s * 0.4 + Math.sin(a) * s * k * 0.5, 3, 3);
        }
        break;
    }
    ctx.restore();
  }
}
