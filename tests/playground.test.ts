import { describe, expect, it } from 'vitest';
import { TY } from '../src/constants.ts';
import { findSnapTarget, portSideAt } from '../src/connection.ts';
import { Game } from '../src/sim.ts';
import { portIn, portOut } from '../src/vfx.ts';

describe('System Design Playground app criteria', () => {
  it('provides plain-language component knowledge and fix suggestions', () => {
    const db = TY.db;
    expect(db.category).toBe('data');
    expect(db.what.length).toBeGreaterThan(10);
    expect(db.why.length).toBeGreaterThan(10);
    expect(db.analogy.length).toBeGreaterThan(10);
    expect(db.examples.length).toBeGreaterThan(0);
    expect(db.fixes?.[0].title.toLowerCase()).toContain('cache');

    const game = new Game();
    expect(game.suggestFix(game.N[1])?.action).toBe('cache');
  });

  it('warns about known bad connection directions', () => {
    const game = new Game();
    const client = game.N[0];
    const db = game.N[1];
    const redis = game.mk('redis', 270);

    expect(game.connectionAdvice(client, db)?.suggestion).toContain('API');
    expect(game.connectionAdvice(client, redis)?.suggestion).toContain('API');
    expect(game.connectionAdvice(db, redis)).toBeUndefined();
  });

  it('detects both node ports for fast direct cable dragging', () => {
    const game = new Game();
    const node = game.N[1];
    const input = portIn(node);
    const output = portOut(node);

    expect(portSideAt(node, input.x, input.y)).toBe('in');
    expect(portSideAt(node, output.x, output.y)).toBe('out');
    expect(portSideAt(node, node.x, node.y)).toBeNull();
    // A wider port target makes the cable start easier on touch screens.
    expect(portSideAt(node, output.x + 40, output.y)).toBe('out');
  });

  it('snaps to either target port without requiring a wiring direction', () => {
    const game = new Game();
    const from = game.N[1];
    const target = game.mk('api', 270);
    const input = portIn(target);
    const output = portOut(target);

    expect(findSnapTarget(game.N, game.E, from, input.x, input.y)?.side).toBe('in');
    expect(findSnapTarget(game.N, game.E, from, output.x, output.y)?.side).toBe('out');

    game.connect(target, from);
    expect(findSnapTarget(game.N, game.E, from, input.x, input.y)).toBeNull();
  });

  it('reports app-style flow errors and suggestions', () => {
    const game = new Game();
    const client = game.N[0];
    const db = game.N[1];
    const api = game.mk('api', 270);

    expect(game.checkFlow().some(issue => issue.level === 'error')).toBe(true);

    game.connect(client, api);
    game.connect(api, db);
    const issues = game.checkFlow();
    expect(issues.some(issue => issue.level === 'error')).toBe(false);
    expect(issues.some(issue => issue.title.includes('One API'))).toBe(true);
  });

  it('toggles god mode to show a failure without ending the run', () => {
    let gameOverCalls = 0;
    const game = new Game({ onGameOver: () => gameOverCalls++ });

    expect(game.toggleGodMode()).toBe(true);
    expect(game.godMode).toBe(true);
    expect(game.lives).toBe(3);
    expect(game.succ).toBe(0);
    expect(gameOverCalls).toBe(0);

    game.startTraffic();
    for (let step = 0; step < 60; step++) game.tick(0.1);
    expect(gameOverCalls).toBe(0);
    expect(game.lives).toBe(3);
    expect(game.succ).toBe(0);

    const api = game.tryMk('api', 270);
    expect(api).not.toBeNull();
    expect(game.trySetScale(api!, 100, 1)).toBe(true);
    expect(game.cst).toBeGreaterThan(game.S.B);

    expect(game.toggleGodMode()).toBe(false);
    expect(game.godMode).toBe(false);
    expect(game.lives).toBe(3);
    expect(gameOverCalls).toBe(0);
    expect(game.N.some(node => node.t === 'api')).toBe(true);
    expect(game.trySetScale(api!, 2, 1)).toBe(false);
  });

  it('can cancel god mode before the next simulation tick', () => {
    let gameOverCalls = 0;
    const game = new Game({ onGameOver: () => gameOverCalls++ });

    expect(game.toggleGodMode()).toBe(true);
    expect(game.toggleGodMode()).toBe(false);

    expect(game.godMode).toBe(false);
    expect(game.run).toBe(false);
    expect(game.lives).toBe(3);
    expect(game.succ).toBe(1);
    expect(gameOverCalls).toBe(0);
  });
});
