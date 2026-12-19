import { describe, it, expect } from 'vitest';
import { architectRank, evaluateEarnedBadges, recordCaseCompletion } from '../src/badges.ts';
import { TY } from '../src/constants.ts';
import { Game } from '../src/sim.ts';
import type { NodeTypeId } from '../src/types.ts';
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

describe('free mode sandbox', () => {
  it('unlocks all components, removes budget limits, and runs traffic freely', () => {
    const g = new Game();
    g.loadFreeMode(25000);
    expect(g.freeMode).toBe(true);
    expect(g.S.r).toBe(25000);

    for (const type of Object.keys(TY) as NodeTypeId[]) {
      expect(g.unlocked(type), type).toBe(true);
      expect(g.canAdd(type), type).toBe(true);
    }

    const api = g.tryMk('api', 270)!;
    const cdn = g.tryMk('cdn', 180)!;
    const cb = g.tryMk('cb', 270)!;
    expect(api).toBeTruthy();
    expect(cdn).toBeTruthy();
    expect(cb).toBeTruthy();

    g.setFreeModeRps(50000);
    expect(g.S.r).toBe(50000);
    expect(g.startTraffic()).toBe(true);
    for (let i = 0; i < 50; i++) g.tick(0.1);
    expect(g.won).toBe(false);
    expect(g.lives).toBe(3);
  });
});

describe('badges & architect profile', () => {
  it('awards badges for first solve, no-blueprint solve, milestones, and 1M RPS', () => {
    let state = { solvedCases: [] as string[], cleanSolves: [] as string[], badges: [] as string[] };
    const r1 = recordCaseCompletion(state, 'campaign-0', false);
    state = r1.next;
    expect(r1.newlyEarned.map(b => b.id)).toContain('first-solve');
    expect(r1.newlyEarned.map(b => b.id)).toContain('no-blueprint');

    const r2 = recordCaseCompletion(state, 'campaign-7', true);
    state = r2.next;
    expect(r2.newlyEarned.map(b => b.id)).toContain('million-rps');

    const badges = evaluateEarnedBadges({
      solvedCases: ['campaign-0', 'campaign-1', 'campaign-4', 'campaign-6', 'campaign-7', 'a', 'b', 'c'],
      cleanSolves: ['campaign-0', 'a', 'b', 'c', 'd'],
    });
    expect(badges).toContain('cache-master');
    expect(badges).toContain('resilience-shield');
    expect(badges).toContain('case-explorer-3');
    expect(badges).toContain('case-master-8');
    expect(badges).toContain('clean-streak-5');
    expect(architectRank(badges.length, 8)).toBe('Distinguished Architect');
  });
});
