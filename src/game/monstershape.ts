/**
 * One object shape for every monster. The realm walks thousands of them each tick, and a monster has some hundred
 * optional fields (its behaviour's state): made as they come, nearly each one had a shape of its own, and every read of
 * a field in the tick had to look for it anew. So all of them are there from birth, always in the same order, the ones
 * the tick reads first; one not set yet is `undefined`, as before.
 */
import type { Monster } from './game';

/** Every field of a monster named: the compiler refuses the class below when a new one is missing from it. */
type Whole = { [K in keyof Required<Monster>]: Monster[K] };

/** (a class and no literal: V8 makes a slow dictionary of a literal of 128 fields or more) */
class Body implements Whole {
  x: Whole['x']; y: Whole['y']; hp: Whole['hp']; maxHp: Whole['maxHp']; def: Whole['def']; target: Whole['target'];
  atkTimer: Whole['atkTimer']; flash: Whole['flash']; wanderAt: Whole['wanderAt']; wx: Whole['wx']; wy: Whole['wy'];
  homeX: Whole['homeX']; homeY: Whole['homeY']; face: Whole['face']; boss: Whole['boss']; dead: Whole['dead'];
  elite: Whole['elite']; scaledFor: Whole['scaledFor']; summoned: Whole['summoned']; lurk: Whole['lurk'];
  id: Whole['id']; name: Whole['name']; level: Whole['level']; dmg: Whole['dmg']; armor: Whole['armor'];
  xp: Whole['xp']; gold: Whole['gold']; spawner: Whole['spawner']; contrib: Whole['contrib']; size: Whole['size'];
  color: Whole['color']; accent: Whole['accent']; teleAt: Whole['teleAt']; worldBoss: Whole['worldBoss'];
  baseHp: Whole['baseHp']; bounty: Whole['bounty']; slowUntil: Whole['slowUntil']; slowPct: Whole['slowPct'];
  markUntil: Whole['markUntil']; raid: Whole['raid']; place: Whole['place']; camp: Whole['camp'];
  leader: Whole['leader']; ambushHit: Whole['ambushHit']; fleeUntil: Whole['fleeUntil']; fled: Whole['fled'];
  guardOpenUntil: Whole['guardOpenUntil']; guardFxAt: Whole['guardFxAt']; mendAt: Whole['mendAt'];
  mendCast: Whole['mendCast']; mends: Whole['mends']; burrowUntil: Whole['burrowUntil']; burrowAt: Whole['burrowAt'];
  dug: Whole['dug']; leapAt: Whole['leapAt']; leapX: Whole['leapX']; leapY: Whole['leapY']; leapOff: Whole['leapOff'];
  leapFromX: Whole['leapFromX']; leapFromY: Whole['leapFromY']; windedUntil: Whole['windedUntil'];
  embers: Whole['embers']; emberX: Whole['emberX']; emberY: Whole['emberY']; dartAt: Whole['dartAt'];
  dartX: Whole['dartX']; dartY: Whole['dartY']; dartUntil: Whole['dartUntil']; burnAt: Whole['burnAt'];
  hurlAt: Whole['hurlAt']; hurl: Whole['hurl']; swoopAt: Whole['swoopAt']; skyAt: Whole['skyAt']; skyA: Whole['skyA'];
  swoopX: Whole['swoopX']; swoopY: Whole['swoopY']; swoopOff: Whole['swoopOff']; swoopFromX: Whole['swoopFromX'];
  swoopFromY: Whole['swoopFromY']; webAt: Whole['webAt']; webX: Whole['webX']; webY: Whole['webY'];
  webOff: Whole['webOff']; webSpat: Whole['webSpat']; webs: Whole['webs']; rootAt: Whole['rootAt'];
  rootOff: Whole['rootOff']; rootHeld: Whole['rootHeld']; rootUntil: Whole['rootUntil']; dragAt: Whole['dragAt'];
  dragOff: Whole['dragOff']; smokeAt: Whole['smokeAt']; smokeOff: Whole['smokeOff']; smoke: Whole['smoke'];
  chokeAt: Whole['chokeAt']; cracked: Whole['cracked']; half: Whole['half']; formUntil: Whole['formUntil'];
  meltAt: Whole['meltAt']; chargeAt: Whole['chargeAt']; chargeBack: Whole['chargeBack']; charge: Whole['charge'];
  charges: Whole['charges']; rallyOff: Whole['rallyOff']; rallySpots: Whole['rallySpots']; rallied: Whole['rallied'];
  rallyTries: Whole['rallyTries']; rallyAt: Whole['rallyAt']; rallyHurt: Whole['rallyHurt'];
  volleyAt: Whole['volleyAt']; volley: Whole['volley']; volleys: Whole['volleys']; surgeAt: Whole['surgeAt'];
  surge: Whole['surge']; surges: Whole['surges']; sweepAt: Whole['sweepAt']; sweep: Whole['sweep'];
  sweeps: Whole['sweeps']; thornAt: Whole['thornAt']; thornOff: Whole['thornOff']; thornUntil: Whole['thornUntil'];
  thornPricked: Whole['thornPricked']; thornCoats: Whole['thornCoats']; thornBurst: Whole['thornBurst'];
  shellLost: Whole['shellLost']; shellCreaked: Whole['shellCreaked']; shellUntil: Whole['shellUntil'];
  shellShuts: Whole['shellShuts']; shellSnap: Whole['shellSnap']; lungeAt: Whole['lungeAt'];
  lungeOff: Whole['lungeOff']; lungeX: Whole['lungeX']; lungeY: Whole['lungeY']; lunges: Whole['lunges'];
  lungeWide: Whole['lungeWide']; dustAt: Whole['dustAt']; dustOff: Whole['dustOff']; dusted: Whole['dusted'];
  dustUntil: Whole['dustUntil']; thrumAt: Whole['thrumAt']; thrum: Whole['thrum']; thrums: Whole['thrums'];
  ringAt: Whole['ringAt']; ring: Whole['ring']; rings: Whole['rings']; bannerAt: Whole['bannerAt'];
  banner: Whole['banner'];
  earsAt: Whole['earsAt']; watch: Whole['watch']; boltX: Whole['boltX']; boltY: Whole['boltY']; bolts: Whole['bolts'];
  breathAt: Whole['breathAt']; stalkedBy: Whole['stalkedBy']; den: Whole['den']; carrying: Whole['carrying'];
  den2: Whole['den2']; find: Whole['find']; gleam: Whole['gleam']; runTo: Whole['runTo'];
  dennedUntil: Whole['dennedUntil']; findAt: Whole['findAt']; heaped: Whole['heaped']; upAt: Whole['upAt'];
  stompOff: Whole['stompOff']; roseHp: Whole['roseHp']; stomps: Whole['stomps']; woken: Whole['woken'];
  mate: Whole['mate']; chainAt: Whole['chainAt']; chain: Whole['chain']; sprawlUntil: Whole['sprawlUntil'];
  skirt: Whole['skirt'];
  constructor(m: Monster) {
    this.x = m.x; this.y = m.y; this.hp = m.hp; this.maxHp = m.maxHp; this.def = m.def; this.target = m.target;
    this.atkTimer = m.atkTimer; this.flash = m.flash; this.wanderAt = m.wanderAt; this.wx = m.wx; this.wy = m.wy;
    this.homeX = m.homeX; this.homeY = m.homeY; this.face = m.face; this.boss = m.boss; this.dead = m.dead;
    this.elite = m.elite; this.scaledFor = m.scaledFor; this.summoned = m.summoned; this.lurk = m.lurk; this.id = m.id;
    this.name = m.name; this.level = m.level; this.dmg = m.dmg; this.armor = m.armor; this.xp = m.xp;
    this.gold = m.gold; this.spawner = m.spawner; this.contrib = m.contrib; this.size = m.size; this.color = m.color;
    this.accent = m.accent; this.teleAt = m.teleAt; this.worldBoss = m.worldBoss; this.baseHp = m.baseHp;
    this.bounty = m.bounty; this.slowUntil = m.slowUntil; this.slowPct = m.slowPct; this.markUntil = m.markUntil;
    this.raid = m.raid; this.place = m.place; this.camp = m.camp; this.leader = m.leader; this.ambushHit = m.ambushHit;
    this.fleeUntil = m.fleeUntil; this.fled = m.fled; this.guardOpenUntil = m.guardOpenUntil;
    this.guardFxAt = m.guardFxAt; this.mendAt = m.mendAt; this.mendCast = m.mendCast; this.mends = m.mends;
    this.burrowUntil = m.burrowUntil; this.burrowAt = m.burrowAt; this.dug = m.dug; this.leapAt = m.leapAt;
    this.leapX = m.leapX; this.leapY = m.leapY; this.leapOff = m.leapOff; this.leapFromX = m.leapFromX;
    this.leapFromY = m.leapFromY; this.windedUntil = m.windedUntil; this.embers = m.embers; this.emberX = m.emberX;
    this.emberY = m.emberY; this.dartAt = m.dartAt; this.dartX = m.dartX; this.dartY = m.dartY;
    this.dartUntil = m.dartUntil; this.burnAt = m.burnAt; this.hurlAt = m.hurlAt; this.hurl = m.hurl;
    this.swoopAt = m.swoopAt; this.skyAt = m.skyAt; this.skyA = m.skyA; this.swoopX = m.swoopX; this.swoopY = m.swoopY;
    this.swoopOff = m.swoopOff; this.swoopFromX = m.swoopFromX; this.swoopFromY = m.swoopFromY; this.webAt = m.webAt;
    this.webX = m.webX; this.webY = m.webY; this.webOff = m.webOff; this.webSpat = m.webSpat; this.webs = m.webs;
    this.rootAt = m.rootAt; this.rootOff = m.rootOff; this.rootHeld = m.rootHeld; this.rootUntil = m.rootUntil;
    this.dragAt = m.dragAt; this.dragOff = m.dragOff; this.smokeAt = m.smokeAt; this.smokeOff = m.smokeOff;
    this.smoke = m.smoke; this.chokeAt = m.chokeAt; this.cracked = m.cracked; this.half = m.half;
    this.formUntil = m.formUntil; this.meltAt = m.meltAt; this.chargeAt = m.chargeAt; this.chargeBack = m.chargeBack;
    this.charge = m.charge; this.charges = m.charges; this.rallyOff = m.rallyOff; this.rallySpots = m.rallySpots;
    this.rallied = m.rallied; this.rallyTries = m.rallyTries; this.rallyAt = m.rallyAt; this.rallyHurt = m.rallyHurt;
    this.volleyAt = m.volleyAt; this.volley = m.volley; this.volleys = m.volleys; this.surgeAt = m.surgeAt;
    this.surge = m.surge; this.surges = m.surges; this.sweepAt = m.sweepAt; this.sweep = m.sweep;
    this.sweeps = m.sweeps; this.thornAt = m.thornAt; this.thornOff = m.thornOff; this.thornUntil = m.thornUntil;
    this.thornPricked = m.thornPricked; this.thornCoats = m.thornCoats; this.thornBurst = m.thornBurst;
    this.shellLost = m.shellLost; this.shellCreaked = m.shellCreaked; this.shellUntil = m.shellUntil;
    this.shellShuts = m.shellShuts; this.shellSnap = m.shellSnap; this.lungeAt = m.lungeAt; this.lungeOff = m.lungeOff;
    this.lungeX = m.lungeX; this.lungeY = m.lungeY; this.lunges = m.lunges; this.lungeWide = m.lungeWide;
    this.dustAt = m.dustAt; this.dustOff = m.dustOff; this.dusted = m.dusted; this.dustUntil = m.dustUntil;
    this.thrumAt = m.thrumAt; this.thrum = m.thrum; this.thrums = m.thrums; this.ringAt = m.ringAt; this.ring = m.ring;
    this.rings = m.rings; this.bannerAt = m.bannerAt; this.banner = m.banner;
    this.earsAt = m.earsAt; this.watch = m.watch; this.boltX = m.boltX; this.boltY = m.boltY; this.bolts = m.bolts;
    this.breathAt = m.breathAt; this.stalkedBy = m.stalkedBy; this.den = m.den; this.carrying = m.carrying;
    this.den2 = m.den2; this.find = m.find; this.gleam = m.gleam; this.runTo = m.runTo;
    this.dennedUntil = m.dennedUntil; this.findAt = m.findAt; this.heaped = m.heaped; this.upAt = m.upAt;
    this.stompOff = m.stompOff; this.roseHp = m.roseHp; this.stomps = m.stomps; this.woken = m.woken;
    this.mate = m.mate; this.chainAt = m.chainAt; this.chain = m.chain; this.sprawlUntil = m.sprawlUntil;
    this.skirt = m.skirt;
  }
}

/** Every field a monster can have, in the order of its shape. */
export const MONSTER_FIELDS = Object.keys(new Body({} as Monster)) as (keyof Monster)[];

export const wholeMonster = (m: Monster): Monster => new Body(m) as Monster;
