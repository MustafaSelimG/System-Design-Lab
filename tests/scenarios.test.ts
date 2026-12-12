import { describe, expect, it } from 'vitest';
import { ST } from '../src/constants.ts';
import { SCENARIO_POOL, findScenario } from '../src/scenarios.ts';
import { Game } from '../src/sim.ts';

describe('Primer scenario pool', () => {
  it('contains a unique, valid scenario for each primer topic', () => {
    expect(SCENARIO_POOL.length).toBeGreaterThanOrEqual(28);
    expect(new Set(SCENARIO_POOL.map(scenario => scenario.id)).size).toBe(SCENARIO_POOL.length);

    for (const scenario of SCENARIO_POOL) {
      expect([
        'donnemartin/system-design-primer',
        'JoaoGeraldes/system-design-playground',
        'abhishekgoyal17/one-stop-system-design-resource',
        'abhishekgoyal17/one-stop-low-level-design-resource',
      ]).toContain(scenario.source.repo);
      expect(scenario.stage.r).toBeGreaterThan(0);
      expect(scenario.stage.B).toBeGreaterThan(300);
      expect(scenario.stage.unlocks?.length).toBeGreaterThan(0);
      expect(scenario.stage.hints).toHaveLength(3);
      expect(scenario.stage.solution?.length).toBeGreaterThan(0);
      expect(scenario.stage.criteria?.length).toBeGreaterThan(0);
      expect(scenario.stage.hints?.map(hint => hint.level)).toEqual([
        'constraint',
        'tradeoff',
        'direction',
      ]);
    }
  });

  it('loads every scenario with an in-budget starting board', () => {
    const game = new Game();

    for (const scenario of SCENARIO_POOL) {
      expect(game.loadScenario(scenario.id)).toBe(true);
      expect(game.scenarioId).toBe(scenario.id);
      expect(game.S).toBe(scenario.stage);
      expect(game.stageCount).toBe(1);
      expect(game.N.map(node => node.t)).toEqual(['client', 'db']);
      expect(game.cst).toBeLessThanOrEqual(game.S.B);
      expect(game.startTraffic()).toBe(true);
      expect(game.run).toBe(true);
    }
  });

  it('keeps direct-answer hints out of the progressive hint text', () => {
    for (const stage of [...ST, ...SCENARIO_POOL.map(scenario => scenario.stage)]) {
      expect(stage.hints).toHaveLength(3);
      const solution = stage.solution ?? [];
      for (const hint of stage.hints ?? []) {
        expect(
          solution.some(answer => hint.text.includes(answer)),
          `${stage.id ?? stage.c}: ${hint.text}`
        ).toBe(false);
      }
    }
  });

  it('covers both source repositories in the pool', () => {
    const repos = new Set(SCENARIO_POOL.map(scenario => scenario.source.repo));
    expect(repos.has('donnemartin/system-design-primer')).toBe(true);
    expect(repos.has('JoaoGeraldes/system-design-playground')).toBe(true);
    expect(SCENARIO_POOL.filter(s => s.source.repo === 'donnemartin/system-design-primer').length).toBeGreaterThanOrEqual(9);
    expect(SCENARIO_POOL.filter(s => s.source.repo === 'JoaoGeraldes/system-design-playground').length).toBeGreaterThanOrEqual(9);
    expect(SCENARIO_POOL.filter(s => s.source.repo === 'abhishekgoyal17/one-stop-system-design-resource').length).toBe(4);
  });

  it('never names the component that solves the level in a hint', () => {
    const answers = [
      'cache', 'redis', 'memcached', 'kafka', 'rabbitmq', 'sqs', 'postgres', 'mysql',
      'read replica', 'replica', 'shard', 'consistent hash', 'load balancer', 'queue',
      'worker', 'cdn', 'rate limit', 'circuit breaker', 'api gateway', 'gateway',
      'object storage', 'search index', 'graph database',
    ];
    for (const stage of [...ST, ...SCENARIO_POOL.map(scenario => scenario.stage)]) {
      for (const hint of stage.hints ?? []) {
        const text = hint.text.toLowerCase();
        for (const answer of answers) {
          expect(text.includes(answer), `${stage.id ?? stage.c}: "${hint.text}" names ${answer}`).toBe(false);
        }
      }
    }
  });

  it('returns to the selected scenario after a stage win', () => {
    const game = new Game();
    game.loadScenario('url-shortener');
    game.won = true;
    game.advanceStage();

    expect(game.scenarioId).toBe('url-shortener');
    expect(game.S).toBe(findScenario('url-shortener')!.stage);
    expect(game.N.map(node => node.t)).toEqual(['client', 'db']);
    expect(game.run).toBe(false);
    expect(game.won).toBe(false);
  });

  it('wins the Atlas boards with a reference topology inside the budget', () => {
    const boards: Record<string, (game: Game) => void> = {
      'rate-limiter': game => {
        const [client, db] = game.N;
        const limiter = game.mk('rl', 270);
        const api = game.mk('api', 270);
        game.connect(client, limiter);
        game.connect(limiter, api);
        game.connect(api, db);
      },
      'ticket-booking': game => {
        const [client, db] = game.N;
        const lb = game.mk('lb', 270);
        const api = game.mk('api', 200);
        const cache = game.mk('redis', 340);
        expect(game.trySetScale(api, 6, 0)).toBe(true);
        expect(game.trySetScale(db, 3, 0)).toBe(true);
        game.connect(client, lb);
        game.connect(lb, api);
        game.connect(api, cache);
        game.connect(api, db);
        game.connect(cache, db);
      },
      'stock-book': game => {
        const [client, db] = game.N;
        const lb = game.mk('lb', 270);
        const api = game.mk('api', 200);
        const router = game.mk('ch', 340);
        expect(game.trySetScale(api, 4, 0)).toBe(true);
        expect(game.trySetScale(db, 3, 0)).toBe(true);
        game.connect(client, lb);
        game.connect(lb, api);
        game.connect(api, router);
        game.connect(router, db);
      },
      'file-sync': game => {
        const [client, db] = game.N;
        const edge = game.mk('cdn', 180);
        const api = game.mk('api', 270);
        const cache = game.mk('redis', 360);
        expect(game.trySetScale(api, 2, 0)).toBe(true);
        game.connect(client, edge);
        game.connect(edge, api);
        game.connect(api, cache);
        game.connect(api, db);
        game.connect(cache, db);
      },
    };

    for (const [id, build] of Object.entries(boards)) {
      const game = new Game();
      expect(game.loadScenario(id)).toBe(true);
      build(game);
      expect(game.cst).toBeLessThanOrEqual(game.S.B);
      expect(game.startTraffic()).toBe(true);
      for (let step = 0; step < 900 && !game.won; step++) game.tick(0.1);
      expect(game.won, id).toBe(true);
      expect(game.cst).toBeLessThanOrEqual(game.S.B);
    }
  });
});
