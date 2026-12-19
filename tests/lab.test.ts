import { describe, it, expect } from 'vitest';
import { CASES, getCase } from '../src/lab/cases/index.ts';
import { applyStress, defaultParams, evaluateCase } from '../src/lab/engine.ts';
import { buildGuide } from '../src/lab/guide.ts';
import { gini, mulberry32, percentile, fit } from '../src/lab/rng.ts';
import { AXES, type CaseDef, type Params } from '../src/lab/types.ts';

const netcode = getCase('extraction-desync') as CaseDef;
const economy = getCase('mmo-hyperinflation') as CaseDef;
const engine = getCase('ecs-frame-spikes') as CaseDef;

describe('lab math helpers', () => {
  it('rng is deterministic for a seed', () => {
    const a = mulberry32(99);
    const b = mulberry32(99);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('percentile and gini behave on known inputs', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 100], 0.99)).toBe(100);
    expect(gini([5, 5, 5, 5])).toBeCloseTo(0, 6);
    expect(gini([0, 0, 0, 10])).toBeGreaterThan(0.7);
  });

  it('fit maps the limit to a mid score and small ratios to the top', () => {
    expect(fit(0)).toBe(100);
    expect(fit(1)).toBeLessThan(40);
    expect(fit(5)).toBe(0);
  });
});

describe('case registry and schema', () => {
  it('ships three cases with unique ids and complete schemas', () => {
    expect(CASES).toHaveLength(3);
    expect(new Set(CASES.map(c => c.id)).size).toBe(3);
    for (const def of CASES) {
      expect(def.vars.length).toBeGreaterThan(0);
      expect(def.stress.length).toBeGreaterThan(0);
      expect(def.references.length).toBeGreaterThan(0);
      for (const axis of AXES) expect(def.axisLabels[axis]).toBeTruthy();
      for (const v of def.vars) {
        if (v.kind === 'choice') expect(v.options.some(o => o.id === v.value)).toBe(true);
      }
    }
  });

  it('every stress profile targets a real variable', () => {
    for (const def of CASES) {
      for (const s of def.stress) {
        for (const key of Object.keys(s.scale ?? {})) {
          expect(def.vars.some(v => v.key === key && v.kind === 'num')).toBe(true);
        }
        for (const key of Object.keys(s.set ?? {})) {
          expect(def.vars.some(v => v.key === key)).toBe(true);
        }
      }
    }
  });
});

describe('simulation models', () => {
  it('are deterministic for identical parameters', () => {
    for (const def of CASES) {
      const p = defaultParams(def);
      expect(def.simulate(p)).toEqual(def.simulate(p));
    }
  });

  it('netcode: default snapshot model breaks the latency and desync budgets', () => {
    const r = netcode.simulate(defaultParams(netcode));
    const failing = r.metrics.filter(m => !m.pass).map(m => m.key);
    expect(failing).toEqual(expect.arrayContaining(['latency']));
  });

  it('netcode: rollback with AOI and delta-quant compression passes the gate', () => {
    const o = evaluateCase(netcode, { ...defaultParams(netcode), model: 'rollback', compression: 'delta-quant', interest: 'aoi' });
    expect(o.base.metrics.every(m => m.pass)).toBe(true);
    expect(o.gate).toBe(true);
  });

  it('economy: default faucet and sinks inflate the price index well past budget', () => {
    const r = economy.simulate(defaultParams(economy));
    const infl = r.metrics.find(m => m.key === 'inflation');
    expect(infl?.pass).toBe(false);
  });

  it('economy: a throttled faucet with tax and flat repairs reaches the gate', () => {
    const o = evaluateCase(economy, {
      ...defaultParams(economy),
      faucet: 300,
      taxRate: 15,
      repairCost: 90,
      faucetMode: 'throttled',
      sinkMix: 'tax-repair',
    });
    expect(o.gate).toBe(true);
  });

  it('engine: per-spawn OOP with no broadphase fails the frame budget badly', () => {
    const r = engine.simulate(defaultParams(engine));
    expect(r.metrics.find(m => m.key === 'p99')?.pass).toBe(false);
    expect(r.findings.join(' ')).toMatch(/quadratically/);
  });

  it('engine: SoA with pooled allocation and BVH passes the gate', () => {
    const o = evaluateCase(engine, { ...defaultParams(engine), layout: 'soa', alloc: 'pool', broadphase: 'bvh' });
    expect(o.gate).toBe(true);
  });

  it('stress profiles actually change the result', () => {
    const base = defaultParams(economy);
    const stressed = applyStress(economy, base, economy.stress[1]);
    expect(stressed.botShare).toBe(15);
    expect(economy.simulate(stressed).metrics).not.toEqual(economy.simulate(base).metrics);
  });

  it('stress scaling clamps to the variable range', () => {
    const p = applyStress(engine, defaultParams(engine), { id: 'x', label: 'x', note: '', scale: { spawnRate: 100 } });
    expect(p.spawnRate).toBe(5000);
  });

  it('stays finite for extreme but valid inputs', () => {
    for (const def of CASES) {
      const extreme: Params = {};
      for (const v of def.vars) extreme[v.key] = v.kind === 'num' ? v.max : v.options[v.options.length - 1].id;
      const r = def.simulate(extreme);
      for (const m of r.metrics) expect(Number.isFinite(m.value)).toBe(true);
      for (const a of AXES) expect(Number.isFinite(r.scores[a])).toBe(true);
    }
  });
});

describe('guide synthesis', () => {
  it('builds an RFC with decisions, metrics, stress and references', () => {
    const p = { ...defaultParams(netcode), model: 'rollback', compression: 'delta-quant', interest: 'aoi' };
    const o = evaluateCase(netcode, p);
    const md = buildGuide(netcode, p, o, '2026-12-19');
    expect(md.startsWith('# RFC:')).toBe(true);
    for (const section of ['## Context', '## Decisions', '## Metrics', '## Stress tests', '## Trade-off scores', '## Theoretical foundations', '## Next steps']) {
      expect(md).toContain(section);
    }
    expect(md).toContain('Client prediction + rollback');
    expect(md).toContain('**Status:** Accepted (gate met)');
  });

  it('marks unsolved configurations as drafts', () => {
    const o = evaluateCase(netcode, defaultParams(netcode));
    const md = buildGuide(netcode, defaultParams(netcode), o, '2026-12-19');
    expect(md).toContain('Draft (gate not met)');
  });
});
