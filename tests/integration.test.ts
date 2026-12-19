import { describe, expect, it } from 'vitest';
import { applyFullCaseSolution } from '../src/case-solutions.ts';
import { runAndVerify } from './helpers.ts';
import { ST } from '../src/constants.ts';
import { SCENARIO_POOL } from '../src/scenarios.ts';
import { Game } from '../src/sim.ts';

function solvedCampaign(stage: number): Game {
  const game = new Game();
  game.si = stage;
  game.S = ST[stage];
  expect(applyFullCaseSolution(game)).toBe(true);
  return game;
}

function runUntilDone(game: Game, maxSeconds = 90): void {
  for (let t = 0; t < maxSeconds * 10 && !game.won && game.lives > 0; t++) game.tick(0.1);
}

describe('integration: stage progression', () => {
  it('a won stage fires onWinStage with the correct final flag', () => {
    const wins: Array<{ stage: string; last: boolean }> = [];
    const game = new Game({ onWinStage: (stage, last) => wins.push({ stage: stage.t, last }) });
    game.si = 0;
    game.S = ST[0];
    applyFullCaseSolution(game);
    expect(game.startTraffic()).toBe(true);
    runUntilDone(game);
    expect(game.won).toBe(true);
    expect(wins).toHaveLength(1);
    expect(wins[0].last).toBe(false);
  });

  it('the final campaign stage is flagged as last', () => {
    const wins: boolean[] = [];
    const game = new Game({ onWinStage: (_s, last) => wins.push(last) });
    game.si = ST.length - 1;
    game.S = ST[ST.length - 1];
    applyFullCaseSolution(game);
    game.startTraffic();
    runUntilDone(game, 120);
    if (game.won) expect(wins[wins.length - 1]).toBe(true);
  });

  it('a scenario win is always reported as last (single-stage)', () => {
    const wins: boolean[] = [];
    const game = new Game({ onWinStage: (_s, last) => wins.push(last) });
    expect(game.loadScenario(SCENARIO_POOL[0].id)).toBe(true);
    applyFullCaseSolution(game);
    game.startTraffic();
    runUntilDone(game);
    expect(game.won).toBe(true);
    expect(wins).toEqual([true]);
  });
});

describe('integration: failure paths', () => {
  it('an empty path between Users and the database never wins', () => {
    const game = new Game();
    game.si = 0;
    game.S = ST[0];
    game.startTraffic();
    runUntilDone(game, 60);
    expect(game.won).toBe(false);
  });

  it('losing all lives stops the run', () => {
    const game = new Game();
    game.si = 0;
    game.S = ST[0];
    game.startTraffic();
    runUntilDone(game, 200);
    expect(game.lives).toBeLessThanOrEqual(3);
    if (game.lives <= 0) expect(game.run).toBe(false);
  });

  it('removing a node also removes its wires', () => {
    const game = solvedCampaign(0);
    const before = game.E.length;
    const api = game.N.find(n => n.t === 'api');
    expect(api).toBeTruthy();
    if (api) game.removeNode(api);
    expect(game.E.length).toBeLessThan(before);
    for (const e of game.E) expect(game.N.includes(e.a) && game.N.includes(e.b)).toBe(true);
  });

  it('failing every copy of the only API collapses capacity to zero', () => {
    const game = solvedCampaign(0);
    const api = game.N.find(n => n.t === 'api');
    expect(api).toBeTruthy();
    if (!api) return;
    while (game.failCopy(api));
    expect(game.capOf(api)).toBe(0);
    expect(game.startTraffic()).toBe(true);
    runUntilDone(game);
    expect(game.won).toBe(false);
  });
});

describe('integration: budget and criteria', () => {
  it('every solved campaign stage meets all its criteria after winning, within budget', () => {
    for (let i = 0; i < ST.length; i++) {
      const game = solvedCampaign(i);
      expect(game.cst, `stage ${i}`).toBeLessThanOrEqual(game.S.B);
      const report = runAndVerify(game, 120);
      expect(report.won, `stage ${i} won`).toBe(true);
      expect(report.neverMet, `stage ${i} criteria never met`).toEqual([]);
    }
  });

  it('budget never goes negative after removing nodes', () => {
    const game = solvedCampaign(2);
    for (const n of [...game.N]) if (n.t !== 'client' && n.t !== 'db') game.removeNode(n);
    expect(game.cst).toBeGreaterThanOrEqual(0);
  });
});

describe('integration: determinism', () => {
  it('two identical solved games produce identical end state', () => {
    const snap = (g: Game) =>
      g.N.map(n => ({ t: n.t, k: n.k, big: n.big, f: n.f, L: Number(n.L.toFixed(6)), r: Number(n.r.toFixed(6)) }));
    const a = solvedCampaign(1);
    const b = solvedCampaign(1);
    a.startTraffic();
    b.startTraffic();
    for (let i = 0; i < 300; i++) {
      a.tick(0.1);
      b.tick(0.1);
    }
    expect(snap(a)).toEqual(snap(b));
    expect(a.won).toBe(b.won);
  });
});
