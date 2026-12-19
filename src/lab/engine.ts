import { mean } from './rng.ts';
import type { CaseDef, CaseOutcome, Params, StressProfile } from './types.ts';
import { AXES } from './types.ts';

export const GATE_SCORE = 60;

export function defaultParams(def: CaseDef): Params {
  const p: Params = {};
  for (const v of def.vars) p[v.key] = v.value;
  return p;
}

export function applyStress(def: CaseDef, base: Params, stress: StressProfile): Params {
  const p: Params = { ...base };
  for (const [key, factor] of Object.entries(stress.scale ?? {})) {
    const v = def.vars.find(x => x.key === key);
    if (v?.kind === 'num') {
      p[key] = Math.min(v.max, Math.max(v.min, Number(p[key]) * factor));
    }
  }
  for (const [key, value] of Object.entries(stress.set ?? {})) p[key] = value;
  return p;
}

export function evaluateCase(def: CaseDef, params: Params): CaseOutcome {
  const base = def.simulate(params);
  const stress = def.stress.map(s => {
    const result = def.simulate(applyStress(def, params, s));
    const failing = result.metrics.filter(m => !m.pass).map(m => m.label);
    return { id: s.id, label: s.label, note: s.note, pass: failing.length === 0, failing };
  });
  const overall = Math.round(mean(AXES.map(a => base.scores[a])));
  const gate = base.metrics.every(m => m.pass) && overall >= GATE_SCORE;
  return { base, stress, overall, gate };
}
