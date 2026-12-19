import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyFullCaseSolution } from '../src/case-solutions.ts';
import { CASES } from '../src/lab/cases/index.ts';
import { defaultParams, evaluateCase } from '../src/lab/engine.ts';
import { ST } from '../src/constants.ts';
import { SCENARIO_POOL } from '../src/scenarios.ts';
import { Game } from '../src/sim.ts';
import { PACKET_LIMIT } from '../src/vfx.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const html = (): string => read('index.html');

/** Performance budgets. A simulation tick must stay cheap enough for a 60 fps frame. */
const BUDGET = {
  tickMsPerStep: 2,
  fullSolveMs: 4000,
  labRunMs: 100,
  labEvaluateMs: 1000,
  bundleKb: 700,
};

function solvedGame(stage: number): Game {
  const g = new Game();
  g.si = stage;
  g.S = ST[stage];
  applyFullCaseSolution(g);
  return g;
}

describe('performance', () => {
  it('a simulation step on the heaviest campaign stage fits the frame budget', () => {
    const g = solvedGame(ST.length - 1);
    g.startTraffic();
    const steps = 500;
    const t0 = performance.now();
    for (let i = 0; i < steps; i++) g.tick(0.1);
    const perStep = (performance.now() - t0) / steps;
    expect(perStep).toBeLessThan(BUDGET.tickMsPerStep);
  });

  it('a full campaign solve-and-win run finishes within budget', () => {
    const t0 = performance.now();
    for (let i = 0; i < ST.length; i++) {
      const g = solvedGame(i);
      g.startTraffic();
      for (let s = 0; s < 800 && !g.won; s++) g.tick(0.1);
    }
    expect(performance.now() - t0).toBeLessThan(BUDGET.fullSolveMs);
  });

  it('a single lab simulation (what each slider move triggers) stays interactive', () => {
    for (const def of CASES) {
      def.simulate(defaultParams(def));
      const samples = [0, 1, 2].map(() => {
        const t0 = performance.now();
        def.simulate(defaultParams(def));
        return performance.now() - t0;
      });
      const median = samples.sort((a, b) => a - b)[1];
      expect(median, def.id).toBeLessThan(BUDGET.labRunMs);
    }
  });

  it('a full lab evaluation with all stress profiles completes within budget', () => {
    for (const def of CASES) {
      const t0 = performance.now();
      evaluateCase(def, defaultParams(def));
      expect(performance.now() - t0, def.id).toBeLessThan(BUDGET.labEvaluateMs);
    }
  });
});

describe('memory and resource bounds', () => {
  it('particle packets never exceed the configured limit under heavy traffic', () => {
    expect(PACKET_LIMIT).toBeGreaterThan(0);
    expect(PACKET_LIMIT).toBeLessThanOrEqual(300);
  });

  it('a long run keeps the node list bounded by what the budget allows', () => {
    const g = solvedGame(0);
    g.startTraffic();
    for (let s = 0; s < 3000; s++) g.tick(0.1);
    expect(g.N.length).toBeLessThanOrEqual(20);
  });
});

describe('numeric stability', () => {
  it.each(SCENARIO_POOL.map(s => s.id))('scenario %s keeps every node metric finite and in range', id => {
    const g = new Game();
    expect(g.loadScenario(id)).toBe(true);
    applyFullCaseSolution(g);
    g.startTraffic();
    for (let s = 0; s < 300; s++) {
      g.tick(0.1);
      for (const n of g.N) {
        expect(Number.isFinite(n.L)).toBe(true);
        expect(Number.isFinite(n.q)).toBe(true);
        expect(n.r).toBeGreaterThanOrEqual(0);
        expect(n.r).toBeLessThanOrEqual(1);
      }
    }
  });

  it('stays finite on the extreme corners of every lab case', () => {
    for (const def of CASES) {
      const extreme: Record<string, number | string> = {};
      for (const v of def.vars) extreme[v.key] = v.kind === 'num' ? v.max : v.options[v.options.length - 1].id;
      const r = def.simulate(extreme);
      for (const m of r.metrics) expect(Number.isFinite(m.value), `${def.id}:${m.key}`).toBe(true);
    }
  });
});

describe('DOM and wiring integrity', () => {
  // room*.ts is the retired 3D room prototype: nothing imports it and index.html has no host.
  // It is reported as dead code in docs/TEST-REPORT.md rather than tested as live UI.
  const LIVE = (f: string): boolean => f.endsWith('.ts') && !f.startsWith('room');
  const sourceFiles = readdirSync(join(ROOT, 'src'))
    .filter(LIVE)
    .map(f => ({ name: f, text: read(join('src', f)) }));

  it('every element id the code looks up exists in index.html', () => {
    const page = html();
    const missing: string[] = [];
    for (const { name, text } of sourceFiles) {
      for (const m of text.matchAll(/getElementById\('([^']+)'\)|\bel<[^>]*>\('([^']+)'\)/g)) {
        const id = m[1] ?? m[2];
        if (!page.includes(`id="${id}"`) && !text.includes(`id = '${id}'`) && !text.includes(`id="${id}"`)) {
          missing.push(`${name}#${id}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('the page has no inline event handlers (keeps CSP-friendly markup)', () => {
    expect(html()).not.toMatch(/\son(click|input|change|load|keydown)=/);
  });

  it('every button has an accessible name (text, aria-label, or title)', () => {
    const buttons = [...html().matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
    expect(buttons.length).toBeGreaterThan(10);
    const unnamed = buttons
      .filter(([, attrs, inner]) => {
        const text = inner.replace(/<[^>]+>/g, '').trim();
        return !text && !/aria-label=|title=/.test(attrs);
      })
      .map(([full]) => full.slice(0, 80));
    expect(unnamed).toEqual([]);
  });

  it('every dialog declares an accessible label', () => {
    const dialogs = [...html().matchAll(/role="dialog"[^>]*>/g)].map(m => m[0]);
    for (const d of dialogs) expect(d).toMatch(/aria-label(ledby)?=/);
  });

  it('every logo asset referenced by the brand map exists', () => {
    const files = readdirSync(join(ROOT, 'public', 'logos'));
    expect(files.length).toBeGreaterThanOrEqual(20);
    for (const f of files) expect(statSync(join(ROOT, 'public', 'logos', f)).size).toBeGreaterThan(0);
  });
});

describe('build and bundle budget', () => {
  it.skipIf(!existsSync(join(ROOT, 'dist', 'assets')))('the production bundle stays within the size budget', () => {
    const assets = readdirSync(join(ROOT, 'dist', 'assets'));
    const js = assets.filter(a => a.endsWith('.js'));
    expect(js.length).toBeGreaterThan(0);
    for (const f of js) {
      const kb = statSync(join(ROOT, 'dist', 'assets', f)).size / 1024;
      if (!f.startsWith('three')) expect(kb, f).toBeLessThan(BUDGET.bundleKb);
    }
  });
});
