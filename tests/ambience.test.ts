import { describe, expect, it } from 'vitest';
import { Ambience, ambienceFor } from '../src/audio/ambience';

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
