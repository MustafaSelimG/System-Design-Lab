import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim.ts';
import { scalingSummary, scalingTag } from '../src/scaling.ts';

describe('scaling labels', () => {
  it('describes standard single copy as no tag', () => {
    expect(scalingTag({ k: 1, big: 0 })).toBe('');
  });

  it('names copies and large instances in plain words', () => {
    expect(scalingTag({ k: 3, big: 0 })).toBe('3 copies');
    expect(scalingTag({ k: 1, big: 1 })).toBe('large');
    expect(scalingTag({ k: 10, big: 1 })).toBe('10 copies · large');
  });

  it('summary states the vertical trade-off explicitly', () => {
    expect(scalingSummary({ k: 2, big: 1 })).toContain('4× capacity, 3.5× cost');
    expect(scalingSummary({ k: 1, big: 0 })).toBe('1 copy · standard instance');
  });
});

describe('canScale', () => {
  const setup = (budget: number) => {
    const g = new Game();
    g.S = { ...g.S, B: 10_000 };
    const api = g.tryMk('api', 270, 560);
    if (!api) throw new Error('api node should fit');
    g.S = { ...g.S, B: budget };
    return { g, api };
  };

  it('agrees with trySetScale and never mutates the node', () => {
    const { g, api } = setup(10_000);
    expect(g.canScale(api, 2, 0)).toBe(true);
    expect(api.k).toBe(1);
    expect(g.trySetScale(api, 2, 0)).toBe(true);
    expect(api.k).toBe(2);
  });

  it('rejects scale changes that would exceed the budget', () => {
    const { g, api } = setup(150);
    expect(g.canScale(api, 2, 0)).toBe(false);
    expect(g.canScale(api, 1, 1)).toBe(false);
    expect(g.trySetScale(api, 2, 0)).toBe(false);
    expect(api.k).toBe(1);
  });
});
