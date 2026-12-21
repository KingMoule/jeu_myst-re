// S3.3b Old Rootgrubber: one boar of the realm, woken by one player, each paid player's own first kill. docs/design/
// server-s3.md "Build plan S3.3b" §4 "Old Rootgrubber". Staging: tests/s33b-kit.ts; kills: set m.contrib, then
// m.hp = 1 and g.hitMonster(m, 1e6, ref) (the blow adds 1 to the striker's entry).
import { describe, it } from 'vitest';

describe('S3.3b Old Rootgrubber', () => {
  it.todo('b wakes him (combat xp 9000, standing by gw_den): target and boarBy are b\'s ref; a\'s click then is "none"; rootgrubber(g) is the same monster for both');
  it.todo('the under-levelled warning is each player\'s own: a "warn", then b "warn" (not "wake"), then a "wake"');
  it.todo('a and b at half his health each: gw_den found for both (g.s.places and b.mine.places); each owns one ROOTGRUBBER_GOLD pile and at least one gear item of rarity 1 or more (loot `owner` = their ref); GOALS "rootgrubber" check true for both');
  it.todo('b already beat him (gw_den in b.mine found): a and b at half each: a gets the first-kill hoard, b none of it (no ROOTGRUBBER_GOLD pile, no "Old Rootgrubber is down!" toast), b\'s kill still counts (stats.kills +1)');
  it.todo('b dealt under 5%: a paid and found; b not found, hears "Old Rootgrubber fell to someone else\'s blade..." once, a does not; b may wake him again');
  it.todo('an adventurer kills him alone (m.contrib empty of players): his waker b hears the line once, a (never on him) hears nothing; nobody has found gw_den; a may wake him');
  it.todo('b woke him, a struck him: b walks SLEEP_RANGE + 2 tiles off, placesTick(g, true): still awake; a walks off too: asleep (dead, rootgrubber null), "lumbers back into the wallow" said once to each');
  it.todo('a bystander does not keep him awake: b woke him and walks off, a stands by the wallow without a blow: asleep, only b is told');
  it.todo('his waker b leaves the game (removeActor("bryn")), nobody else on him: asleep at the next placesTick, no line to a, no crash');
  it.todo('his waker falls (hp 0) or goes below the Stair (rt.delve = {} as never), alone on him: asleep at the next placesTick');
});
