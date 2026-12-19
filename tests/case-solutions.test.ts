import { describe, expect, it } from 'vitest';
import { applyFullCaseSolution } from '../src/case-solutions.ts';
import { findSnapTarget } from '../src/connection.ts';
import { ST } from '../src/constants.ts';
import { SCENARIO_POOL } from '../src/scenarios.ts';
import { Game } from '../src/sim.ts';

describe('Direction-agnostic wiring (smartConnect)', () => {
  it('snaps to Users (client) as well as any downstream component', () => {
    const game = new Game();
    const client = game.N[0];
    const api = game.mk('api', 270);

    const snap = findSnapTarget(game.N, game.E, api, client.x, client.y);
    expect(snap?.node).toBe(client);
  });

  it('automatically orients reverse-dragged connections into valid flow', () => {
    const game = new Game();
    const client = game.N[0];
    const db = game.N[1];
    const api = game.mk('api', 270);
    const redis = game.mk('redis', 170);
    const lb = game.mk('lb', 270);

    const res1 = game.smartConnect(api, client);
    expect(res1?.flipped).toBe(true);
    expect(res1?.edge.a).toBe(client);
    expect(res1?.edge.b).toBe(api);

    const res2 = game.smartConnect(db, api);
    expect(res2?.flipped).toBe(true);
    expect(res2?.edge.a).toBe(api);
    expect(res2?.edge.b).toBe(db);

    const res3 = game.smartConnect(db, redis);
    expect(res3?.flipped).toBe(true);
    expect(res3?.edge.a).toBe(redis);
    expect(res3?.edge.b).toBe(db);

    const res4 = game.smartConnect(api, lb);
    expect(res4?.flipped).toBe(true);
    expect(res4?.edge.a).toBe(lb);
    expect(res4?.edge.b).toBe(api);
  });
});

describe('Case solution blueprints', () => {
  it('solves and wins all 8 campaign stages within budget', () => {
    for (let i = 0; i < ST.length; i++) {
      const game = new Game();
      game.si = i;
      game.S = ST[i];
      expect(applyFullCaseSolution(game), `Campaign stage ${i}`).toBe(true);
      expect(game.cst, `Campaign stage ${i} budget`).toBeLessThanOrEqual(game.S.B);
      expect(game.startTraffic(), `Campaign stage ${i} start`).toBe(true);
      for (let step = 0; step < 800 && !game.won; step++) game.tick(0.1);
      expect(game.won, `Campaign stage ${i} (${game.S.t}) won`).toBe(true);
    }
  });

  it('solves and wins every scenario in SCENARIO_POOL within budget', () => {
    for (const scenario of SCENARIO_POOL) {
      const game = new Game();
      expect(game.loadScenario(scenario.id)).toBe(true);
      expect(applyFullCaseSolution(game), `Scenario ${scenario.id} apply`).toBe(true);
      expect(game.cst, `Scenario ${scenario.id} budget (${game.cst} <= ${game.S.B})`).toBeLessThanOrEqual(game.S.B);
      expect(game.startTraffic(), `Scenario ${scenario.id} start`).toBe(true);
      for (let step = 0; step < 800 && !game.won; step++) game.tick(0.1);
      expect(game.won, `Scenario ${scenario.id} (${scenario.title}) won`).toBe(true);
    }
  });
});
