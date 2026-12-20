import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LN, LN_DETAIL, LY, PALETTE_GROUPS, TY } from '../src/constants.ts';
import { GLOSSARY, highlightTerms } from '../src/glossary.ts';
import { KNOWLEDGE_GUIDE } from '../src/knowledge.ts';
import { Game } from '../src/sim.ts';
import type { ComponentCategory, NodeTypeId } from '../src/types.ts';

const ROOT = join(import.meta.dirname, '..');
const TYPES = Object.keys(TY) as NodeTypeId[];
const NON_CLIENT = TYPES.filter(t => t !== 'client') as Array<Exclude<NodeTypeId, 'client'>>;

describe('layers are named by what they actually hold', () => {
  it('has six aligned layer names and role summaries', () => {
    expect(LN).toHaveLength(6);
    expect(LN_DETAIL).toHaveLength(6);
    expect(LY.client).toBe(0);
    expect(LY.db).toBe(5);
  });

  it('does not call the mixed support column a cache', () => {
    const support = LY.redis;
    expect(LN[support]).toBe('Support');
    expect(LN[support].toLowerCase()).not.toContain('cache');
    expect(LN[support].toLowerCase()).not.toContain('middleware');
    // The four roles that share the column are all in the layer detail.
    const detail = LN_DETAIL[support].toLowerCase();
    for (const role of ['cache', 'message broker', 'shard router', 'circuit breaker']) {
      expect(detail, role).toContain(role);
    }
  });

  it('keeps cache, broker, shard router, and breaker as distinct node types with accurate names', () => {
    expect(TY.redis.n).toBe('Redis Cache');
    expect(TY.kafka.n).toBe('Kafka');
    expect(TY.ch.n).toBe('Shard Router');
    expect(TY.cb.n).toBe('Circuit Breaker');
    expect(TY.kafka.what.toLowerCase()).toContain('message broker');
    expect(TY.kafka.why.toLowerCase()).not.toContain('cache');
    expect(TY.ch.what.toLowerCase()).toContain('consistent hashing');
    expect(TY.cb.what.toLowerCase()).toContain('failing fast');
    expect(TY.redis.what.toLowerCase()).toContain('cache');
  });
});

describe('component categories use one precise term per role', () => {
  const expected: Record<NodeTypeId, ComponentCategory> = {
    client: 'external',
    cdn: 'edge',
    rl: 'traffic',
    lb: 'traffic',
    api: 'compute',
    redis: 'cache',
    kafka: 'messaging',
    ch: 'sharding',
    cb: 'resilience',
    db: 'data',
    rep: 'data',
  };

  it.each(TYPES)('%s has the expected category', t => {
    expect(TY[t].category).toBe(expected[t]);
  });

  it('no longer uses vague categories like routing or async for unrelated roles', () => {
    const cats = new Set(TYPES.map(t => TY[t].category));
    for (const stale of ['routing', 'async']) expect(cats.has(stale as ComponentCategory)).toBe(false);
  });
});

describe('palette groups keep cache, messaging, sharding, and resilience apart', () => {
  it('lists every non-client component exactly once', () => {
    const listed = PALETTE_GROUPS.flatMap(g => g.types);
    expect([...listed].sort()).toEqual([...NON_CLIENT].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('puts only Redis in Cache, only Kafka in Messaging, only the breaker in Resilience, only the router in Sharding', () => {
    const byTitle = Object.fromEntries(PALETTE_GROUPS.map(g => [g.title, g.types]));
    expect(byTitle.Cache).toEqual(['redis']);
    expect(byTitle.Messaging).toEqual(['kafka']);
    expect(byTitle.Resilience).toEqual(['cb']);
    expect(byTitle.Sharding).toEqual(['ch']);
    expect(byTitle['Data']).toEqual(['db', 'rep']);
  });

  it('does not use combined or non-standard group titles', () => {
    const titles = PALETTE_GROUPS.map(g => g.title.toLowerCase());
    for (const bad of ['cache & async', 'routing & resilience', 'edge & guard']) {
      expect(titles, bad).not.toContain(bad);
    }
  });
});

describe('connection advice uses the right terms', () => {
  it('names the database or cache for direct client calls, and routes through the API', () => {
    const g = new Game();
    g.setGodMode(true);
    const client = g.N[0];
    const db = g.N[1];
    const redis = g.mk('redis', 270);
    const kafka = g.mk('kafka', 400);
    const a1 = g.connectionAdvice(client, db);
    expect(a1?.problem).toContain('database or cache');
    expect(a1?.suggestion).toContain('API');
    const a2 = g.connectionAdvice(client, redis);
    expect(a2?.problem).toContain('database or cache');
    expect(a2?.suggestion).toContain('API');
    const a3 = g.connectionAdvice(client, kafka);
    expect(a3?.problem).toContain('message broker');
    expect(a3?.suggestion).toContain('API');
  });

  it('does not let traffic-control components call the cache or broker directly', () => {
    const g = new Game();
    g.setGodMode(true);
    const lb = g.mk('lb', 270);
    const db = g.N[1];
    const redis = g.mk('redis', 270);
    const kafka = g.mk('kafka', 400);
    const aDb = g.connectionAdvice(lb, db);
    expect(aDb?.problem).toContain('load balancer');
    expect(aDb?.problem).toContain('database or cache');
    const aCache = g.connectionAdvice(lb, redis);
    expect(aCache?.problem).toContain('database or cache');
    const aBroker = g.connectionAdvice(lb, kafka);
    expect(aBroker?.problem).toContain('message broker');
  });

  it('flips data-store and broker calls back toward the API and calls them what they are', () => {
    const g = new Game();
    g.setGodMode(true);
    const api = g.mk('api', 270);
    const kafka = g.mk('kafka', 400);
    for (const [from, to] of [
      [kafka, api],
      [g.N[1], api],
    ] as const) {
      const advice = g.connectionAdvice(from, to);
      expect(advice?.problem).toContain('does not call an upstream');
      expect(advice?.flip).toBe(true);
    }
  });
});

describe('glossary and primer state the role of brokers and caches', () => {
  it('defines message broker, shard router, and replication lag', () => {
    const broker = GLOSSARY.find(t => t.term === 'Message broker');
    expect(broker).toBeTruthy();
    expect(broker?.def.toLowerCase()).toContain('not a cache');
    expect(GLOSSARY.some(t => t.term === 'Shard router')).toBe(true);
    expect(GLOSSARY.some(t => t.term === 'Replication lag')).toBe(true);
  });

  it('highlights message broker in guide text', () => {
    expect(highlightTerms('A message broker buffers events.')).toContain('>message broker</abbr>');
  });

  it('primer explains that a broker is not a cache', () => {
    const pillar = KNOWLEDGE_GUIDE.primer.pillars.find(p => p.heading === 'Asynchronous Messaging & Back Pressure');
    expect(pillar).toBeTruthy();
    expect(pillar?.bullets.join(' ').toLowerCase()).toContain('not a cache');
    expect(KNOWLEDGE_GUIDE.primer.pillars.some(p => /asynchronism/i.test(p.heading))).toBe(false);
  });
});

describe('manual wire flip is removed (wiring auto-orients)', () => {
  it('has no flip button or flipEdge handler anywhere', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).not.toContain('cableFlipBtn');
    for (const file of ['src/ui.ts', 'src/game.ts', 'src/sim.ts']) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      expect(text, file).not.toMatch(/\bflipEdge\b|\bonFlipEdge\b|\bcableFlipBtn\b/);
    }
  });
});
