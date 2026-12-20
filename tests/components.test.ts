import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TY, UN } from '../src/constants.ts';
import { NODE_BRAND } from '../src/logos.ts';
import { Game } from '../src/sim.ts';
import type { NodeTypeId } from '../src/types.ts';

const TYPES = Object.keys(TY) as NodeTypeId[];
const ROOT = join(import.meta.dirname, '..');

function sandboxGame(): Game {
  const g = new Game();
  g.loadFreeMode();
  return g;
}

describe('component catalogue', () => {
  it('defines exactly the eleven hardware types used across the board', () => {
    expect([...TYPES].sort()).toEqual(['api', 'cb', 'cdn', 'ch', 'client', 'db', 'kafka', 'lb', 'redis', 'rep', 'rl']);
  });

  it.each(TYPES)('%s has a display name, emoji, accent, category, and explanation', t => {
    const d = TY[t];
    expect(d.n.length).toBeGreaterThan(0);
    expect(d.e.length).toBeGreaterThan(0);
    expect(d.c).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(d.what.length).toBeGreaterThan(20);
    expect(d.why.length).toBeGreaterThan(20);
    expect(d.analogy.length).toBeGreaterThan(10);
  });

  it.each(TYPES)('%s has a real brand logo file on disk', t => {
    const brand = NODE_BRAND[t];
    expect(brand.label.length).toBeGreaterThan(0);
    expect(brand.accent).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(existsSync(join(ROOT, 'public', 'logos', brand.file)), `${t} -> ${brand.file}`).toBe(true);
  });

  it('gives every non-client type a positive cost and an unlock stage', () => {
    for (const t of TYPES) {
      if (t === 'client') continue;
      expect(TY[t].cost, t).toBeGreaterThan(0);
      expect(UN[t], t).toBeGreaterThanOrEqual(0);
    }
  });

  it('only scalable types accept copies and large instances', () => {
    const g = sandboxGame();
    for (const t of TYPES) {
      const n = g.tryMk(t, 270, 560);
      expect(n, t).not.toBeNull();
      if (!n) continue;
      const before = g.costOf(n);
      const copies = g.trySetScale(n, 2, 0);
      expect(copies, `${t} copies`).toBe(Boolean(TY[t].sc));
      if (TY[t].sc) expect(g.costOf(n)).toBe(before * 2);
      g.removeNode(n);
    }
  });

  it('keeps client and database capacity finite where a cap exists', () => {
    const g = sandboxGame();
    const db = g.N.find(n => n.t === 'db');
    expect(db).toBeTruthy();
    if (db) expect(Number.isFinite(g.capOf(db))).toBe(true);
    const client = g.N.find(n => n.t === 'client');
    expect(client && g.capOf(client)).toBe(Infinity);
  });
});

describe('component lock and budget rules', () => {
  it('locks components until their stage unlocks them in normal play', () => {
    const g = new Game();
    g.si = 0;
    g.S = { ...g.S, B: 100_000 };
    const locked = TYPES.filter(t => t !== 'client' && !g.unlocked(t));
    expect(locked.length).toBeGreaterThan(0);
    for (const t of locked) expect(g.tryMk(t, 270, 560), t).toBeNull();
  });

  it('refuses to add a component that would exceed the stage budget', () => {
    const g = new Game();
    g.si = 0;
    g.S = { ...g.S, B: g.cst + TY.api.cost - 1 };
    expect(g.canAdd('api')).toBe(false);
    expect(g.tryMk('api', 270, 560)).toBeNull();
    expect(g.cst).toBeLessThanOrEqual(g.S.B);
  });

  it('accepts a component exactly at the budget limit', () => {
    const g = new Game();
    g.si = 0;
    g.S = { ...g.S, B: g.cst + TY.api.cost };
    expect(g.tryMk('api', 270, 560)).not.toBeNull();
    expect(g.cst).toBe(g.S.B);
  });

  it('free mode lifts lock and budget limits for the sandbox', () => {
    const g = sandboxGame();
    g.S = { ...g.S, B: 1 };
    expect(g.tryMk('cb', 270, 560)).not.toBeNull();
    expect(g.run).toBe(false);
  });
});
