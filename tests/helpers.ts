import { evaluateCriteria } from '../src/case-solutions.ts';
import type { Game } from '../src/sim.ts';

export interface RunReport {
  won: boolean;
  /** Criteria text that never held while the run was live */
  neverMet: string[];
  steps: number;
}

/**
 * Runs a live traffic simulation and records whether each criterion held on at least one tick.
 * Criteria are live-state checks (they need a running system), so they are sampled during the run.
 */
export function runAndVerify(game: Game, maxSeconds = 120, dt = 0.1): RunReport {
  const texts = (game.S.criteria ?? []).slice();
  const everMet = new Set<string>();
  let steps = 0;
  if (!game.startTraffic()) return { won: false, neverMet: texts, steps };
  for (let t = 0; t < maxSeconds / dt && !game.won && game.lives > 0; t++) {
    game.tick(dt);
    steps++;
    for (const c of evaluateCriteria(game)) if (c.met) everMet.add(c.text);
  }
  return { won: game.won, neverMet: texts.filter(t => !everMet.has(t)), steps };
}
