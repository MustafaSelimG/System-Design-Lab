import { TY } from './constants.ts';
import type { ComponentCategory, NodeTypeId } from './types.ts';

export interface ConnectionAdvice {
  problem: string;
  suggestion: string;
  flip?: boolean;
}

interface ConnectionRule {
  from: Array<NodeTypeId | ComponentCategory>;
  to: Array<NodeTypeId | ComponentCategory>;
  problem: string;
  suggestion: string;
  flip?: boolean;
}

const RULES: ConnectionRule[] = [
  {
    from: ['client'],
    to: ['data'],
    problem: 'A client should not connect directly to the data or cache layer.',
    suggestion: 'Route the client through an API or gateway to the data layer.',
  },
  {
    from: ['client'],
    to: ['async'],
    problem: 'A client should not connect directly to background queues.',
    suggestion: 'Go from client to API, then from API to the background queue.',
  },
  {
    from: ['data', 'async'],
    to: ['compute', 'lb', 'rl', 'edge'],
    problem: 'A data or background component should not call an upstream server or gateway.',
    suggestion: 'Connect the API to the data or async layer (traffic flows left to right).',
    flip: true,
  },
  {
    from: ['lb', 'rl'],
    to: ['data'],
    problem: 'A gateway or rate limiter calling the data layer directly skips application decisions.',
    suggestion: 'Connect the gateway to the API, and the API to the data layer.',
  },
  {
    from: ['compute'],
    to: ['external'],
    problem: 'A server answers a client; it does not call one. Nothing can open a user session from the inside.',
    suggestion: 'Connect Users to the API (traffic flows from Users to the server).',
    flip: true,
  },
  {
    from: ['lb', 'rl'],
    to: ['async'],
    problem: 'A gateway passes requests on; it should not publish work to the background path itself.',
    suggestion: 'Connect the gateway to the application layer, and let the application layer publish to the queue.',
  },
  {
    from: ['edge'],
    to: ['async'],
    problem: 'An edge layer answers or filters requests; it does not publish background work.',
    suggestion: 'Send the request to the application layer, and publish from there.',
  },
];

const matches = (kind: NodeTypeId, names: Array<NodeTypeId | ComponentCategory>): boolean =>
  names.includes(kind) || names.includes(TY[kind].category);

export function adviseConnection(from: NodeTypeId, to: NodeTypeId): ConnectionAdvice | undefined {
  const rule = RULES.find(
    candidate => matches(from, candidate.from) && matches(to, candidate.to)
  );
  if (!rule) return undefined;
  return {
    problem: rule.problem,
    suggestion: rule.suggestion,
    flip: rule.flip,
  };
}
