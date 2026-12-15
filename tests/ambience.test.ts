import { describe, expect, it } from 'vitest';
import { Ambience, ambienceFor, stepKind, ZONE_STINGS } from '../src/audio/ambience';
import { T } from '../src/game/world';

describe('ambience', () => {
  it('each zone has its own bed', () => {
    const beds = [0, 1, 2, 3, 4].map((z) => ambienceFor(z, 0, false, false).freq);
    expect(new Set(beds).size).toBe(5);
  });
  it('birds by day, crickets and owls at night in the Greenwood', () => {
    const day = ambienceFor(1, 0, false, false);
    const night = ambienceFor(1, 1, false, false);
    expect(day.events.bird).toBeGreaterThan(0);
    expect(day.events.cricket ?? 0).toBe(0);
    expect(night.events.bird ?? 0).toBe(0);
    expect(night.events.cricket).toBeGreaterThan(0);
    expect(night.events.owl).toBeGreaterThan(0);
  });
  it('frogs in the marsh, embers in the ash, wind in the frost, drips below ground', () => {
    expect(ambienceFor(2, 0, false, false).events.frog).toBeGreaterThan(0);
    expect(ambienceFor(3, 0, false, false).events.crackle).toBeGreaterThan(0);
    expect(ambienceFor(4, 0, false, false).gust).toBe(1);
    const cave = ambienceFor(1, 0, true, true);
    expect(cave.events.drip).toBeGreaterThan(0);
    expect(cave.events.bird ?? 0).toBe(0);
    expect(cave.events.lap ?? 0).toBe(0);
  });
  it('water laps beside a shore', () => {
    expect(ambienceFor(1, 0, false, true).events.lap).toBeGreaterThan(0);
    expect(ambienceFor(1, 0, false, false).events.lap ?? 0).toBe(0);
  });
  it('is a safe no-op without audio (tests, locked context, sound off)', () => {
    const a = new Ambience();
    expect(() => a.update(0.016, ambienceFor(1, 0, false, false), null)).not.toThrow();
    expect(() => a.setHidden(true, null)).not.toThrow();
  });
});

describe('ambience: footsteps, weather, stings', () => {
  it('footsteps sound like the ground', () => {
    expect(stepKind(T.GRASS)).toBe('grass');
    expect(stepKind(T.DARKGRASS)).toBe('grass');
    expect(stepKind(T.ROAD)).toBe('stone');
    expect(stepKind(T.SAND)).toBe('sand');
    expect(stepKind(T.SWAMP)).toBe('mud');
    expect(stepKind(T.ASH)).toBe('ash');
    expect(stepKind(T.SNOW)).toBe('snow');
    expect(stepKind(T.ICE)).toBe('snow');
    expect(stepKind(T.BRIDGE)).toBe('wood');
    expect(stepKind(T.FLOOR)).toBe('stone');
  });
  it('the drizzle patters and the snow muffles, but not below ground', () => {
    expect(ambienceFor(1, 0, false, false, 2).events.patter).toBeGreaterThan(0);
    expect(ambienceFor(1, 0, true, false, 2).events.patter ?? 0).toBe(0);
    expect(ambienceFor(1, 0, false, false, 3).freq).toBeLessThan(ambienceFor(1, 0, false, false, 0).freq);
  });
  it('each zone has its own figure', () => {
    expect(ZONE_STINGS.length).toBe(5);
    expect(new Set(ZONE_STINGS.map((n) => n.join())).size).toBe(5);
    const a = new Ambience();
    expect(() => a.step('grass', null)).not.toThrow();
    expect(() => a.sting(2, null)).not.toThrow();
  });
});
