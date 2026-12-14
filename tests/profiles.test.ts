import { describe, expect, it } from 'vitest';
import { Game, type ChatMsg } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { agentProfile, fmtAgo, pickAgent, wealthBracket } from '../src/game/profile';
import { makeItem } from '../src/game/loot';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';

function game() {
  return new Game(newGame('Tester'));
}

describe('adventurer profiles', () => {
  it('records deeds from real sim events and caps the memory', () => {
    const g = game();
    const a = g.s.agents[0];
    a.deeds = [];
    // a real level-up through the sim's xp path
    a.xp.combat = xpForLevel(9);
    g.sim.grantXp(a, 'combat', xpForLevel(10) - xpForLevel(9));
    expect(a.deeds.some((d) => d.text === 'Reached Combat 10.')).toBe(true);
    // a real death
    a.online = true;
    const m = g.monsters[0];
    g.sim.hurtAgent(a.id, 1e9, m);
    expect(a.deeds[a.deeds.length - 1].text).toContain('Was slain by');
    for (let i = 0; i < 30; i++) g.sim.recordDeed(a, `deed ${i}`);
    expect(a.deeds.length).toBe(8);
    expect(a.deeds[7].text).toBe('deed 29');
  });

  it('a whisper gets a delayed whisper reply', () => {
    const g = game();
    const a = g.s.agents[0];
    a.online = true;
    a.toggleAt = g.now + 1e6;
    const got: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => got.push(m));
    g.sim.whisper(a, 'hello there');
    expect(got.length).toBe(1);
    expect(got[0]).toMatchObject({ kind: 'whisper', out: true, from: a.name });
    g.sim.update(0.01);
    expect(got.filter((m) => m.kind === 'whisper' && !m.out).length).toBe(0);
    g.s.time += 10;
    g.sim.update(0.01);
    const reply = got.find((m) => m.kind === 'whisper' && !m.out);
    expect(reply?.from).toBe(a.name);
    expect(reply!.text.length).toBeGreaterThan(0);
    expect(reply!.text).not.toMatch(/\{\w+\}/);
  });

  it('whispering an offline adventurer gives a system notice', () => {
    const g = game();
    const a = g.s.agents[0];
    a.online = false;
    const got: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => got.push(m));
    g.sim.whisper(a, 'hi');
    expect(got.some((m) => m.kind === 'system' && m.text.includes('not online'))).toBe(true);
  });

  it('profile data exposes gear, levels, wealth and deeds', () => {
    const g = game();
    const a = g.s.agents[0];
    a.gear.weapon = makeItem(new RNG(3), 'sword', 1, 5, 1, 'x');
    a.deeds = [{ t: g.now - 300, text: 'Crafted something.' }];
    const p = agentProfile(g, a);
    expect(p.name).toBe(a.name);
    expect(p.gear.find((s) => s.slot === 'weapon')?.item).toBe(a.gear.weapon);
    expect(p.skills.find((s) => s.id === 'combat')?.lvl).toBe(p.combat);
    expect(p.total).toBeGreaterThanOrEqual(p.skills.length);
    expect(p.deeds[0]).toEqual({ ago: '5m ago', text: 'Crafted something.' });
    expect(typeof p.wealth).toBe('string');
    expect(fmtAgo(30)).toBe('just now');
    expect(wealthBracket(0)).toBe('Scraping by');
  });

  it('picks an online adventurer under the cursor', () => {
    const g = game();
    g.monsters = [];
    const a = g.s.agents[0];
    a.online = true;
    a.x = 10.5;
    a.y = 10.5;
    expect(pickAgent(g, 10.5, 10.1)?.id).toBe(a.id);
  });

  it('old saves without deeds still load', () => {
    const s = newGame('Old');
    const raw = JSON.parse(JSON.stringify(s));
    for (const a of raw.agents) delete a.deeds;
    const g = new Game(migrate(raw));
    expect(agentProfile(g, g.s.agents[0]).deeds).toEqual([]);
  });
});
