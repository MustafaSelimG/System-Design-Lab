import { describe, it, expect, vi } from 'vitest';
import { Game, VALIDATION_SECONDS } from '../src/sim.ts';
import { ST } from '../src/constants.ts';
import type { SimNode } from '../src/types.ts';
import { VfxSystem } from '../src/vfx.ts';

function play(stageIdx: number, setup: (g: Game, client: SimNode, db: SimNode) => void, max = 200) {
  const g = new Game();
  g.si = stageIdx;
  g.S = ST[stageIdx];
  const client = g.N[0];
  const db = g.N[1];
  setup(g, client, db);
  expect(g.startTraffic()).toBe(true);
  let t = 0;
  while (t < max && !g.won && g.lives > 0) {
    g.tick(0.1);
    t += 0.1;
  }
  expect(g.cst).toBeLessThanOrEqual(g.S.B);
  return g;
}

const api = (g: Game, k: number, big = false): SimNode => {
  const n = g.mk('api', 270);
  n.k = k;
  n.big = big ? 1 : 0;
  return n;
};
const redis = (g: Game): SimNode => g.mk('redis', 270);

describe('Stage 0 · 3.500 RPS tek API yetmiyor', () => {
  it('dikey büyütülmüş tek API kazanır', () => {
    const g = play(0, (g, c, d) => {
      const a = api(g, 1, true);
      g.connect(c, a);
      g.connect(a, d);
    });
    expect(g.won).toBe(true);
  });
  it('büyütülmemiş tek API kazanamaz', () => {
    const g = play(0, (g, c, d) => {
      const a = api(g, 1);
      g.connect(c, a);
      g.connect(a, d);
    }, 40);
    expect(g.won).toBe(false);
  });
});

describe('Stage 1 · 9.000 RPS okuma dalgası', () => {
  it('API + Redis + DB kazanır', () => {
    const g = play(1, (g, c, d) => {
      const a = api(g, 3), r = redis(g);
      g.connect(c, a); g.connect(a, r); g.connect(a, d); g.connect(r, d);
    });
    expect(g.won).toBe(true);
  });
  it('Redis olmadan DB ölçeklemek yeterli değil', () => {
    const g = play(1, (g, c, d) => {
      const a = api(g, 3);
      d.k = 2;
      g.connect(c, a); g.connect(a, d);
    }, 40);
    expect(g.won).toBe(false);
  });
});

describe('Stage 2 · 30.000 RPS sharding', () => {
  it('API×10 + Redis + DB×3 kazanır', () => {
    const g = play(2, (g, c, d) => {
      const a = api(g, 10), r = redis(g);
      d.k = 3;
      g.connect(c, a); g.connect(a, r); g.connect(a, d); g.connect(r, d);
    });
    expect(g.won).toBe(true);
  });
});

describe('Stage 3 · 24.000 RPS bot saldırısı', () => {
  it('Rate Limiter ile kazanır', () => {
    const g = play(3, (g, c, d) => {
      const l = g.mk('rl', 270), a = api(g, 5), r = redis(g);
      d.k = 2;
      g.connect(c, l); g.connect(l, a); g.connect(a, r); g.connect(a, d); g.connect(r, d);
    });
    expect(g.won).toBe(true);
  });
  it('Rate Limiter olmadan botlar sistemi düşürür', () => {
    const g = play(3, (g, c, d) => {
      const a = api(g, 5), r = redis(g);
      d.k = 2;
      g.connect(c, a); g.connect(a, r); g.connect(a, d); g.connect(r, d);
    }, 40);
    expect(g.won).toBe(false);
  });
});

describe('Stage 4 · yazma sıçraması', () => {
  it('Kafka ile sıçramayı emer, kazanır', () => {
    const g = play(4, (g, c, d) => {
      const a = api(g, 8), r = redis(g), k = g.mk('kafka', 270);
      d.k = 3;
      g.connect(c, a); g.connect(a, r); g.connect(a, k); g.connect(k, d); g.connect(r, d);
    }, 120);
    expect(g.won).toBe(true);
  });
  it('Kafka olmadan DB büyütmek sıçramada tutmaz', () => {
    const g = play(4, (g, c, d) => {
      const a = api(g, 8), r = redis(g);
      d.k = 3;
      g.connect(c, a); g.connect(a, r); g.connect(a, d); g.connect(r, d);
    }, 60);
    expect(g.won).toBe(false);
  });
});

describe('Stage 5 · hot shard', () => {
  it('Consistent Hash ile kazanır', () => {
    const g = play(5, (g, c, d) => {
      const a = api(g, 10), r = redis(g), h = g.mk('ch', 270);
      d.k = 3;
      g.connect(c, a); g.connect(a, r); g.connect(a, h); g.connect(h, d); g.connect(r, d);
    });
    expect(g.won).toBe(true);
  });
  it('Consistent Hash olmadan hot shard devam eder', () => {
    const g = play(5, (g, c, d) => {
      const a = api(g, 10), r = redis(g);
      d.k = 3;
      g.connect(c, a); g.connect(a, r); g.connect(a, d); g.connect(r, d);
    }, 60);
    expect(g.won).toBe(false);
  });
});

describe('Stage 6 · circuit breaker', () => {
  it('Circuit Breaker ile kazanır', () => {
    const g = play(6, (g, c, d) => {
      const a = api(g, 6), cb = g.mk('cb', 270);
      d.k = 2;
      g.connect(c, a); g.connect(a, cb); g.connect(cb, d);
    }, 40);
    expect(g.won).toBe(true);
  });
  it('Circuit Breaker olmadan periyodik yavaşlama kesintiye yol açar', () => {
    const g = play(6, (g, c, d) => {
      const a = api(g, 6);
      d.k = 2;
      g.connect(c, a); g.connect(a, d);
    }, 40);
    expect(g.won).toBe(false);
  });
});

describe('Stage 7 · final 1M RPS', () => {
  it('Tam mimari (CDN+RL+API+Redis+Kafka+shard) kazanır', () => {
    const g = play(7, (g, c, d) => {
      const x = g.mk('cdn', 270), l = g.mk('rl', 270), a = api(g, 50, true), r = redis(g), k = g.mk('kafka', 270);
      r.k = 10; k.k = 10; d.k = 10; d.big = 1;
      g.connect(c, x); g.connect(x, l); g.connect(l, a); g.connect(a, r); g.connect(a, k); g.connect(k, d); g.connect(r, d);
    }, 60);
    expect(g.won).toBe(true);
    expect(g.cst).toBeLessThanOrEqual(ST[7].B);
  });

  describe('Validation phase', () => {
    it('starts validation after stability and wins only after validation completes', () => {
      const g = new Game();
      const client = g.N[0];
      const db = g.N[1];
      const a = api(g, 1, true);
      g.connect(client, a);
      g.connect(a, db);
      g.startTraffic();

      for (let i = 0; i < 400 && !g.validating; i++) g.tick(0.1);
      expect(g.validating).toBe(true);
      expect(g.won).toBe(false);

      for (let i = 0; i < 100 && !g.won; i++) g.tick(0.1);
      expect(g.validation).toBeGreaterThanOrEqual(VALIDATION_SECONDS);
      expect(g.won).toBe(true);
    });
  });
});

describe('Traffic visual effects', () => {
  it('moves visible packets only along active connections', () => {
    const game = new Game();
    game.connect(game.N[0], game.N[1]);
    game.E[0].f = 10_000;
    const effects = new VfxSystem();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);

    try {
      effects.step(game, 0.1);
      expect(effects.packets).toHaveLength(1);
      expect(effects.packets[0].t).toBeCloseTo(0.075);

      game.E[0].f = 0;
      effects.packets = [];
      effects.step(game, 0.1);
      expect(effects.packets).toHaveLength(0);
    } finally {
      random.mockRestore();
    }
  });
});

describe('Stage budgets and progression', () => {
  it('rejects placements and scale upgrades that would exceed the budget', () => {
    const game = new Game();
    const apiNode = game.mk('api', 270);

    expect(game.trySetScale(apiNode, 1, 1)).toBe(true);
    expect(game.cst).toBe(650);
    expect(game.trySetScale(apiNode, 2, 1)).toBe(false);
    expect(apiNode.k).toBe(1);
    expect(apiNode.big).toBe(1);
    expect(game.tryMk('api', 150)).toBeNull();
    expect(game.canAdd('api')).toBe(false);
    expect(game.cst).toBeLessThanOrEqual(game.S.B);
  });

  it('blocks starting traffic if an invalid over-budget setup is present', () => {
    const game = new Game();
    const apiNode = game.mk('api', 270);
    apiNode.k = 10;

    expect(game.startTraffic()).toBe(false);
    expect(game.run).toBe(false);
  });

  it('advances through every stage with a clean, in-budget board', () => {
    const game = new Game();

    for (let stage = 0; stage < ST.length; stage += 1) {
      const apiNode = game.mk('api', 150);
      game.connect(game.N[0], apiNode);
      game.run = true;
      game.won = true;
      game.tgt = game.S.r;
      game.R = 120;
      game.RR = 120;
      game.tm = 9;
      game.sus = 4;
      game.bad = 1;

      game.advanceStage();

      expect(game.si).toBe((stage + 1) % ST.length);
      expect(game.S).toBe(ST[(stage + 1) % ST.length]);
      expect(game.N.map(node => node.t)).toEqual(['client', 'db']);
      expect(game.E).toHaveLength(0);
      expect(game.cst).toBe(300);
      expect(game.cst).toBeLessThanOrEqual(game.S.B);
      expect(game.run).toBe(false);
      expect(game.won).toBe(false);
      expect(game.tgt).toBe(0);
      expect(game.R).toBe(0);
      expect(game.RR).toBe(0);
      expect(game.sus).toBe(0);
      expect(game.bad).toBe(0);
    }
  });
});
