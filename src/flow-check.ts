import { TY } from './constants.ts';
import type { Game } from './sim.ts';
import type { SimEdge, SimNode } from './types.ts';

export type FlowIssueLevel = 'error' | 'warning' | 'suggestion';

export interface FlowIssue {
  level: FlowIssueLevel;
  title: string;
  why: string;
  fix: string;
  nodeId?: number;
  edge?: SimEdge;
}

const DATA_TYPES = new Set(['db', 'rep']);

export function checkFlow(game: Game): FlowIssue[] {
  const issues: FlowIssue[] = [];
  const client = game.N.find(node => node.t === 'client');
  if (!client) {
    return [{
      level: 'error',
      title: 'No user entry point',
      why: 'Traffic starts at a Users node and none is on the board.',
      fix: 'Reset the scene or restore a client entry point.',
    }];
  }

  const clientEdge = game.E.some(edge => edge.a === client);
  if (!clientEdge) {
    issues.push({
      level: 'error',
      title: 'Users are not connected to anything',
      why: 'Requests have nowhere to go, so every request fails.',
      fix: 'Drag from the Users port to an edge, gateway, or API service.',
      nodeId: client.id,
    });
  }

  for (const edge of game.E) {
    const advice = game.connectionAdvice(edge.a, edge.b);
    if (!advice) continue;
    issues.push({
      level: 'error',
      title: `${TY[edge.a.t].n} → ${TY[edge.b.t].n} looks backwards or misplaced`,
      why: advice.problem,
      fix: advice.suggestion,
      nodeId: edge.a.id,
      edge,
    });
  }

  if (game.run) {
    for (const node of game.N) {
      if (node.t === 'client' || node.L <= 0) continue;
      if (node.r < 0.97) {
        const cap = Math.round(game.capOf(node)).toLocaleString('en-US');
        const load = Math.round(node.L).toLocaleString('en-US');
        issues.push({
          level: 'error',
          title: `${TY[node.t].n} is overloaded (${Math.round(node.u * 100)}%)`,
          why: `Receiving ${load} RPS against ${cap} RPS capacity, dropping requests.`,
          fix: TY[node.t].fixes?.[0]?.title ?? 'Scale capacity or offload upstream traffic.',
          nodeId: node.id,
        });
      } else if (node.u >= 0.8) {
        issues.push({
          level: 'warning',
          title: `${TY[node.t].n} is nearly saturated (${Math.round(node.u * 100)}%)`,
          why: 'High utilization drives tail latency up and leaves little room for spikes.',
          fix: TY[node.t].fixes?.[0]?.title ?? 'Add headroom before traffic spikes.',
          nodeId: node.id,
        });
      }
    }
  }

  const reached = reachableFrom(game, client);
  const dataReached = [...reached].some(id => {
    const node = game.N.find(candidate => candidate.id === id);
    return node ? DATA_TYPES.has(node.t) : false;
  });
  if (clientEdge && !dataReached) {
    issues.push({
      level: 'warning',
      title: 'No persistent data path reached',
      why: 'Requests do not reach a database or read replica.',
      fix: 'Connect the API to the database, directly or through a cache, shard router, or circuit breaker.',
    });
  }

  for (const node of game.N) {
    if (node.t === 'client' || reached.has(node.id)) continue;
    issues.push({
      level: 'warning',
      title: `${TY[node.t].n} receives no traffic`,
      why: 'No path from Users reaches this component, so it sits idle.',
      fix: 'Connect it into the request flow or remove it to save budget.',
      nodeId: node.id,
    });
  }

  const apiNodes = game.N.filter(node => node.t === 'api');
  const hasLoadBalancer = game.N.some(node => node.t === 'lb');
  if (apiNodes.length === 1 && apiNodes[0].k === 1 && !hasLoadBalancer) {
    issues.push({
      level: 'suggestion',
      title: 'One API instance is a single point of failure',
      why: 'If that single server goes down, everything stops and capacity hits a hard ceiling.',
      fix: 'Consider scaling horizontally behind a traffic distribution tier.',
      nodeId: apiNodes[0].id,
    });
  }

  return issues;
}

export function flowHealthTone(issues: FlowIssue[]): 'error' | 'warning' | 'suggestion' | 'ok' {
  for (const level of ['error', 'warning', 'suggestion'] as const) {
    if (issues.some(issue => issue.level === level)) return level;
  }
  return 'ok';
}

function reachableFrom(game: Game, start: SimNode): Set<number> {
  const seen = new Set<number>();
  const stack = [start.id];
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const edge of game.E) {
      if (edge.a.id !== id || seen.has(edge.b.id)) continue;
      seen.add(edge.b.id);
      stack.push(edge.b.id);
    }
  }
  return seen;
}
