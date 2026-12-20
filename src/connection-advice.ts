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
    to: ['data', 'cache'],
    problem: 'A client should not connect directly to a database or cache.',
    suggestion: 'Send requests through the API; the API reads the cache or the database.',
  },
  {
    from: ['client'],
    to: ['messaging'],
    problem: 'A client should not publish directly to a message broker.',
    suggestion: 'Send requests to the API; the API publishes events to the message broker.',
  },
  {
    from: ['data', 'cache', 'messaging'],
    to: ['compute', 'traffic', 'edge'],
    problem: 'A database, cache, or message broker does not call an upstream service or the edge.',
    suggestion: 'Traffic flows left to right: connect the API to the cache, the message broker, or the data store.',
    flip: true,
  },
  {
    from: ['traffic'],
    to: ['data', 'cache'],
    problem: 'A load balancer or rate limiter does not call the database or cache directly; that skips the application layer.',
    suggestion: 'Connect the load balancer or rate limiter to the API, and let the API call the cache or database.',
  },
  {
    from: ['compute'],
    to: ['external'],
    problem: 'A server answers a client; it does not call one. Nothing can open a user session from the inside.',
    suggestion: 'Connect Users to the API (traffic flows from Users to the server).',
    flip: true,
  },
  {
    from: ['traffic'],
    to: ['messaging'],
    problem: 'A load balancer or rate limiter passes requests on; it does not publish work to the message broker.',
    suggestion: 'Connect it to the API, and let the API publish to the message broker.',
  },
  {
    from: ['edge'],
    to: ['messaging'],
    problem: 'A CDN serves cached content; it does not publish events to the message broker.',
    suggestion: 'Send the request to the API; the API publishes events from there.',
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
