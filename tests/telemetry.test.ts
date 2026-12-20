import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim.ts';

describe('throughput telemetry follows modeled successful requests', () => {
  it('distinguishes offered traffic from delivered throughput at a saturated database', () => {
    const game = new Game();
    game.loadFreeMode(10_000);
    game.connect(game.N.find(node => node.t === 'client')!, game.N.find(node => node.t === 'db')!);
    expect(game.startTraffic()).toBe(true);

    for (let i = 0; i < 120; i++) game.tick(0.1);

    expect(game.RR).toBeGreaterThan(9_900);
    expect(game.succ).toBeCloseTo(0.4, 1);
    expect(game.throughputRps).toBeCloseTo(game.RR * game.succ, 0);
    expect(game.throughputRps).toBeLessThan(game.RR);
    expect(game.throughputRps).toBeGreaterThan(3_990);
    expect(game.throughputRps).toBeLessThan(4_010);
  });

  it('reports zero delivered requests while no traffic is running', () => {
    const game = new Game();
    expect(game.throughputRps).toBe(0);
  });
});
