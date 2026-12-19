import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim.ts';
import { estimate, ESTIMATE_DEFAULTS } from '../src/estimator.ts';
import { GLOSSARY, filterGlossary, highlightTerms } from '../src/glossary.ts';
import { KNOWLEDGE_GUIDE, PILLAR_SCENARIOS } from '../src/knowledge.ts';
import { findScenario } from '../src/scenarios.ts';

describe('capacity estimate', () => {
  it('derives average and peak RPS from daily activity', () => {
    const r = estimate({ ...ESTIMATE_DEFAULTS, dau: 1_000_000, actionsPerUser: 20, peakFactor: 3 });
    expect(r.avgRps).toBeCloseTo(231.48, 1);
    expect(r.peakRps).toBeCloseTo(694.44, 1);
    expect(r.readRps + r.writeRps).toBeCloseTo(r.peakRps, 6);
  });

  it('adds copies as peak traffic outgrows one copy', () => {
    const small = estimate({ ...ESTIMATE_DEFAULTS, dau: 10_000 });
    const large = estimate({ ...ESTIMATE_DEFAULTS, dau: 50_000_000 });
    expect(small.apiCopies).toBe(1);
    expect(large.apiCopies).toBeGreaterThan(10);
    expect(large.apiCopies).toBe(Math.ceil(large.peakRps / ESTIMATE_DEFAULTS.rpsPerApiCopy));
  });

  it('scales storage with retention and write share only', () => {
    const base = estimate({ ...ESTIMATE_DEFAULTS, readPct: 50, retentionDays: 10 });
    const longer = estimate({ ...ESTIMATE_DEFAULTS, readPct: 50, retentionDays: 20 });
    const allReads = estimate({ ...ESTIMATE_DEFAULTS, readPct: 100 });
    expect(longer.storageGb).toBeCloseTo(base.storageGb * 2, 6);
    expect(allReads.storageGb).toBe(0);
  });

  it('clamps invalid inputs instead of returning NaN', () => {
    const r = estimate({ ...ESTIMATE_DEFAULTS, readPct: 250, peakFactor: 0, rpsPerApiCopy: 0 });
    for (const v of Object.values(r)) expect(Number.isFinite(v)).toBe(true);
    expect(r.writeRps).toBe(0);
  });
});

describe('glossary', () => {
  it('every glossary scenario link resolves to a real scenario', () => {
    for (const t of GLOSSARY) {
      if (t.scenarioId) expect(findScenario(t.scenarioId), t.term).toBeTruthy();
    }
  });

  it('every primer pillar link resolves to a real scenario', () => {
    const headings = new Set(KNOWLEDGE_GUIDE.primer.pillars.map(p => p.heading));
    for (const [heading, ids] of Object.entries(PILLAR_SCENARIOS)) {
      expect(headings.has(heading), heading).toBe(true);
      for (const id of ids) expect(findScenario(id), `${heading} -> ${id}`).toBeTruthy();
    }
  });

  it('highlights terms with their definition as a tooltip', () => {
    const html = highlightTerms('Use a Shard per region and a circuit breaker.');
    expect(html).toContain('<abbr class="gloss" title="');
    expect(html).toContain('>Shard</abbr>');
    expect(html).toContain('>circuit breaker</abbr>');
  });

  it('does not highlight partial words', () => {
    expect(highlightTerms('Replicated sharding')).not.toContain('>Replica</abbr>');
  });

  it('filters by term, alias and definition text', () => {
    expect(filterGlossary('').length).toBe(GLOSSARY.length);
    expect(filterGlossary('scale up').map(t => t.term)).toContain('Vertical scaling');
    expect(filterGlossary('dedupe-nothing-matches-this')).toEqual([]);
  });
});

describe('fault injection', () => {
  const setup = () => {
    const g = new Game();
    g.S = { ...g.S, B: 10_000 };
    const api = g.tryMk('api', 270, 560);
    if (!api) throw new Error('api node should fit');
    api.k = 3;
    return { g, api };
  };

  it('failing a copy lowers capacity but not cost', () => {
    const { g, api } = setup();
    const before = g.capOf(api);
    const cost = g.costOf(api);
    expect(g.failCopy(api)).toBe(true);
    expect(g.capOf(api)).toBeCloseTo((before * 2) / 3, 6);
    expect(g.costOf(api)).toBe(cost);
  });

  it('cannot fail more copies than exist, and restore is bounded', () => {
    const { g, api } = setup();
    expect(g.failCopy(api)).toBe(true);
    expect(g.failCopy(api)).toBe(true);
    expect(g.failCopy(api)).toBe(true);
    expect(g.failCopy(api)).toBe(false);
    expect(api.f).toBe(3);
    expect(g.capOf(api)).toBe(0);
    expect(g.restoreCopy(api)).toBe(true);
    expect(api.f).toBe(2);
    expect(g.restoreCopy(api)).toBe(true);
    expect(g.restoreCopy(api)).toBe(true);
    expect(g.restoreCopy(api)).toBe(false);
    expect(api.f).toBe(0);
  });

  it('scaling down clamps failed copies to the new copy count', () => {
    const { g, api } = setup();
    g.failCopy(api);
    g.failCopy(api);
    expect(g.trySetScale(api, 1, 0)).toBe(true);
    expect(api.f).toBe(1);
    expect(g.capOf(api)).toBe(0);
  });
});
