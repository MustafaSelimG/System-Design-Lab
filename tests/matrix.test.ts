import { describe, expect, it } from 'vitest';
import { applyFullCaseSolution } from '../src/case-solutions.ts';
import { runAndVerify } from './helpers.ts';
import { ST } from '../src/constants.ts';
import { SCENARIO_POOL } from '../src/scenarios.ts';
import { Game } from '../src/sim.ts';
import type { Stage } from '../src/types.ts';

/** Every playable unit: the eight campaign stages plus every primer scenario. */
const UNITS: Array<{ id: string; title: string; load: (g: Game) => void; stage: Stage }> = [
  ...ST.map((stage, i) => ({
    id: `campaign-${i}`,
    title: `${stage.c}: ${stage.t}`,
    stage,
    load: (g: Game) => {
      g.si = i;
      g.S = stage;
    },
  })),
  ...SCENARIO_POOL.map(sc => ({
    id: sc.id,
    title: sc.title,
    stage: sc.stage,
    load: (g: Game) => expect(g.loadScenario(sc.id)).toBe(true),
  })),
];

function winGame(game: Game): void {
  expect(game.startTraffic()).toBe(true);
  for (let t = 0; t < 900 && !game.won && game.lives > 0; t++) game.tick(0.1);
}

describe('matrix: every unit has a complete solution path', () => {
  it.each(UNITS)('$id solution applies and stays within budget', unit => {
    const game = new Game();
    unit.load(game);
    expect(applyFullCaseSolution(game)).toBe(true);
    expect(game.cst).toBeLessThanOrEqual(game.S.B);
  });

  it.each(UNITS)('$id is won by the solved topology and meets every criterion during the run', unit => {
    const game = new Game();
    unit.load(game);
    applyFullCaseSolution(game);
    const report = runAndVerify(game);
    expect(report.won).toBe(true);
    expect(report.neverMet).toEqual([]);
  });

  it.each(UNITS)('$id is NOT won by the bare starting board', unit => {
    const game = new Game();
    unit.load(game);
    winGame(game);
    expect(game.won).toBe(false);
  });

  it.each(UNITS)('$id has a complete learning payload', unit => {
    expect(unit.stage.hints).toHaveLength(3);
    if (unit.id.startsWith('campaign-')) return;
    expect(unit.stage.criteria?.length ?? 0).toBeGreaterThan(0);
    expect(unit.stage.solution?.length ?? 0).toBeGreaterThan(0);
    expect(unit.stage.unlocks?.length ?? 0).toBeGreaterThan(0);
  });
});
