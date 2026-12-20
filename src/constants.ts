import type { HintStep, NodeTypeDef, NodeTypeId, Stage } from './types.ts';

export const LX = [80, 240, 400, 560, 720, 880];
/**
 * Layer names, left to right. Layer 5 is "Support": it holds four distinct roles that sit on the
 * data path (cache, message broker, shard router, circuit breaker), not a single "cache layer".
 */
export const LN = ['User', 'Edge', 'Gateway', 'Compute', 'Support', 'Data'];

/** One-line role summary per layer, shown on the blueprint sheet and the layer chip tooltip. */
export const LN_DETAIL = [
  'User & client apps',
  'CDN & rate limiting',
  'Load balancing',
  'API service',
  'Cache · message broker · shard router · circuit breaker',
  'Primary database & read replicas',
];

/** which of the 6 layers each node type belongs to */
export const LY: Record<NodeTypeId, number> = {
  client: 0, cdn: 1, rl: 1, lb: 2, api: 3, redis: 4, kafka: 4, ch: 4, cb: 4, db: 5, rep: 5,
};

/**
 * Palette grouping, named by role so a cache is never lumped together with a message broker,
 * a shard router, or a resilience pattern. Order follows the request flow.
 */
export const PALETTE_GROUPS: Array<{ title: string; types: Array<Exclude<NodeTypeId, 'client'>> }> = [
  { title: 'Edge', types: ['cdn'] },
  { title: 'Traffic Control', types: ['rl', 'lb'] },
  { title: 'Compute', types: ['api'] },
  { title: 'Cache', types: ['redis'] },
  { title: 'Messaging', types: ['kafka'] },
  { title: 'Sharding', types: ['ch'] },
  { title: 'Resilience', types: ['cb'] },
  { title: 'Data', types: ['db', 'rep'] },
];

/** stage index (0-based) at which each non-starting node type unlocks in the palette */
export const UN: Record<Exclude<NodeTypeId, 'client'>, number> = {
  api: 0, db: 0, redis: 1, lb: 2, rep: 2, rl: 3, kafka: 4, ch: 5, cb: 6, cdn: 7,
};

export const TY: Record<NodeTypeId, NodeTypeDef> = {
  client: {
    n: 'Users', e: '👥', c: '#6366f1', cost: 0,
    category: 'external',
    what: 'A user or client that generates requests.',
    why: 'It is the traffic entry point and should not talk directly to a database, cache, or message broker.',
    analogy: 'A customer using the system.',
    examples: ['Web browser', 'Mobile app', 'API client'],
    goodWhen: ['Every design starts here: traffic must enter somewhere.'],
    badWhen: ['A client that calls a database or cache directly has no place to check identity or rules.'],
  },
  cdn: {
    n: 'CDN', e: '🌍', c: '#7c3aed', cost: 250,
    category: 'edge',
    what: 'Keeps static files in copies near the user.',
    why: 'Files arrive faster and origin servers see less traffic.',
    analogy: 'Local warehouses that stock popular items near customers.',
    examples: ['Cloudflare', 'Akamai', 'Amazon CloudFront'],
    goodWhen: ['A measurable share of traffic asks for the same static files.', 'Users are far from the origin region.'],
    badWhen: ['Dynamic, per-user responses do not cache well.', 'Purge and cache-key mistakes serve stale or private data.'],
    fixes: [{ title: 'Add a copy', why: 'Increases edge capacity and failure tolerance.', action: 'add-copy' }],
  },
  rl: {
    n: 'Rate Limiter', e: '🚦', c: '#be185d', cost: 150,
    category: 'traffic',
    what: 'Limits how many requests a client can send in a time window.',
    why: 'Filters bad clients, bots, and retry loops before they reach the API.',
    analogy: 'A bouncer letting a fixed number of people in per minute.',
    examples: ['NGINX rate limiting', 'Cloudflare Rate Limiting', 'Envoy'],
    goodWhen: ['Bot or abusive traffic has a measurable share.', 'A client retry loop can take capacity away from real users.'],
    badWhen: ['A limit that is too tight rejects legitimate bursts.', 'Per-instance counters drift unless the limit is shared.'],
    fixes: [{ title: 'Add a copy', why: 'Increases limiter capacity.', action: 'add-copy' }],
  },
  lb: {
    n: 'Load Balancer', e: '⚖️', c: '#0369a1', cost: 120, cap: 6e5,
    category: 'traffic',
    what: 'Spreads requests across several identical servers.',
    why: 'Reduces load on one server and removes unhealthy servers from rotation.',
    analogy: 'A restaurant host seating guests at different tables.',
    examples: ['NGINX', 'HAProxy', 'AWS Elastic Load Balancing'],
    goodWhen: ['There is more than one copy of a service.', 'One instance failing must not stop the system.'],
    badWhen: ['Copies must be stateless, or sessions must be shared.', 'A single balancer becomes the new failure point unless it is redundant.'],
    fixes: [{ title: 'Add a copy', why: 'Increases balancer capacity and failure tolerance.', action: 'add-copy' }],
  },
  api: {
    n: 'API Service', e: '🧩', c: '#047857', cost: 100, cap: 3000, sc: 1,
    category: 'compute',
    what: 'An application layer that handles requests and routes data and background work.',
    why: 'Keeps business rules in one place and separates the client from the database and cache.',
    analogy: 'A restaurant server taking orders and routing them to the kitchen and storage.',
    examples: ['Node.js API', 'Go service', 'Spring Boot'],
    goodWhen: ['Every request needs identity, validation or business rules.', 'The client must not reach data directly.'],
    badWhen: ['Copying a service that keeps session state in memory breaks routing.', 'More copies multiply downstream load unless the data path can absorb it.'],
    fixes: [
      { title: 'Scale out: add a copy', why: 'Horizontal: a second identical copy shares the load. Capacity and cost both grow per copy.', action: 'add-copy' },
      { title: 'Scale up: large instance', why: 'Vertical: one bigger instance gives 4× capacity for 3.5× cost. Fast to apply, but still one machine.', action: 'scale' },
    ],
  },
  redis: {
    n: 'Redis Cache', e: '⚡', c: '#b91c1c', cost: 150, cap: 5e4, sc: 1,
    category: 'cache',
    what: 'Caches frequently read data in memory so repeated reads skip the database.',
    why: 'Keeps repeated reads away from the database, with a stale-data trade-off.',
    analogy: 'Keeping frequently used files on your desk instead of in an archive.',
    examples: ['Redis', 'Memcached', 'Valkey'],
    goodWhen: ['The same reads repeat and the data layer is the measured bottleneck.', 'A little staleness is acceptable or can be bounded by a time to live.'],
    badWhen: ['Low repeat rate means a low hit ratio and little relief.', 'Invalidation bugs serve stale data; a cold start sends a burst to the source.'],
    fixes: [
      { title: 'Add a cache copy', why: 'Increases cache capacity and failure tolerance.', action: 'add-copy' },
      { title: 'Review TTL and invalidation', why: 'Reduces hot-key stampede and stale-data risk.', action: 'cache' },
    ],
  },
  kafka: {
    n: 'Kafka', e: '📨', c: '#a16207', cost: 200, cap: 8000, sc: 1,
    category: 'messaging',
    what: 'A distributed event log (message broker) that buffers events between producers and consumers.',
    why: 'Buffers write spikes and lets consumers drain work at their own pace, off the request path.',
    analogy: 'A take-a-number system for queued work.',
    examples: ['Apache Kafka', 'RabbitMQ', 'Amazon SQS'],
    goodWhen: ['Work is slow and the response does not need it.', 'Traffic arrives in bursts that the data layer cannot absorb.'],
    badWhen: ['A queue only delays a permanent overload; backlog grows without limit.', 'Consumers need idempotency because delivery can repeat.'],
    fixes: [
      { title: 'Add a copy', why: 'Increases queue capacity.', action: 'add-copy' },
      { title: 'Increase consumer capacity', why: 'Reduces queue backlog.', action: 'scale' },
    ],
  },
  db: {
    n: 'Postgres', e: '🛢️', c: '#334155', cost: 300, cap: 4000, sc: 1,
    category: 'data',
    what: 'Stores related data in tables and transactions.',
    why: 'Fits correctness and related data, but one primary can become a write bottleneck.',
    analogy: 'An organized table system with rules and relationships.',
    examples: ['PostgreSQL', 'MySQL', 'Microsoft SQL Server'],
    goodWhen: ['Data has relations and the system needs transactions.', 'The first version owns only one source of truth.'],
    badWhen: ['One primary caps write throughput and joins get expensive at scale.', 'Hot keys put all load on a single shard.'],
    fixes: [
      { title: 'Put a cache in front', why: 'Keeps repeated read load away from the database.', action: 'cache' },
      { title: 'Add a read replica', why: 'Increases read capacity horizontally.', action: 'replica' },
      { title: 'Apply sharding', why: 'Splits write load across multiple shards.', action: 'shard' },
    ],
  },
  rep: {
    n: 'Read Replica', e: '📚', c: '#475569', cost: 250, cap: 4000, sc: 1,
    category: 'data',
    what: 'A copy of primary data for reads.',
    why: 'Adds read capacity but introduces replication lag and read-your-own-writes concerns.',
    analogy: 'Delayed read copies of the primary source.',
    examples: ['PostgreSQL streaming replica', 'MySQL read replica', 'Aurora replica'],
    goodWhen: ['Reads dominate and the primary is at its measured read limit.'],
    badWhen: ['Replication lag breaks read-after-write flows.', 'Write throughput does not improve; the primary still takes every write.'],
    fixes: [{ title: 'Add replicas', why: 'Increases read capacity.', action: 'replica' }],
  },
  ch: {
    n: 'Shard Router', e: '🔁', c: '#0f766e', cost: 180,
    category: 'sharding',
    what: 'Routes each key to the right shard using consistent hashing.',
    why: 'Spreads writes across shards and moves fewer keys when a shard is added.',
    analogy: 'A library catalogue routing books to different shelves.',
    examples: ['Vitess', 'MongoDB mongos', 'Citus'],
    goodWhen: ['Write load must spread over more than one primary.', 'Adding a shard must not remap every key.'],
    badWhen: ['Cross-shard joins and transactions become application work.', 'Hashing a popular key still concentrates load.'],
    fixes: [{ title: 'Add a router copy', why: 'Increases routing capacity and failure tolerance.', action: 'add-copy' }],
  },
  cb: {
    n: 'Circuit Breaker', e: '🔌', c: '#b45309', cost: 120,
    category: 'resilience',
    what: 'A resilience guard in front of a dependency: after repeated failures it opens and stops sending requests, failing fast.',
    why: 'Limits error propagation and cascading failure and can return a fast fallback while the dependency recovers.',
    analogy: 'A fuse that opens a circuit when it detects a fault.',
    examples: ['Resilience4j', 'Hystrix', 'Envoy'],
    goodWhen: ['One slow dependency can tie up every request.', 'A degraded answer is better than a timeout.'],
    badWhen: ['A threshold that is too eager opens on normal slow periods.', 'The fallback still needs a plan for missing data.'],
    fixes: [{ title: 'Add a protection copy', why: 'Increases fallback capacity.', action: 'add-copy' }],
  },
};

const hints = (constraint: string, tradeoff: string, direction: string): HintStep[] => [
  { level: 'constraint', text: constraint },
  { level: 'tradeoff', text: tradeoff },
  { level: 'direction', text: direction },
];

export const ST: Stage[] = [
  {
    c: 'Morning traffic',
    t: '3,500 RPS: one API is not enough',
    p: 'Draw the Client → API → Postgres chain. One API handles 3,000 RPS. Evaluate capacity and the single point of failure together.',
    r: 3500, rd: .8, B: 700,
    criteria: ['Success stays at or above 97%', 'Cost stays under 700', 'One failing runtime copy must not stop the path'],
    hints: hints(
      'Compare the target with what a single runtime copy can answer. Which number is already too small?',
      'A fast capacity increase has a ceiling and keeps one failure point. A flexible increase adds parts to run. Compare both costs.',
      'Open the inspector. Horizontal adds copies; Vertical switches one instance to Large. Try one standard copy first, then compare a second copy with one large instance.'
    ),
    l: 'Scale up (vertical) is quick but capped by the largest machine and keeps one failure point. Scale out (horizontal) adds copies behind a balancer: more resilient, but each copy costs budget.',
  },
  {
    c: 'Read surge',
    t: '9,000 RPS: the database is choking on reads',
    p: '90% of traffic is reads. Separate the API read path from database load.',
    r: 9000, rd: .9, B: 1100,
    criteria: ['Success stays at or above 97%', 'Reads no longer all reach the data layer', 'Cost stays under 1,100'],
    hints: hints(
      'Reads are 90% of traffic. Which layer sees the same repeated requests?',
      'A fast copy near the application answers most reads, but copies can be out of date. A time to live bounds that risk.',
      'Add a fast answer layer on the API read path and keep the data layer as the source of truth for misses.'
    ),
    l: 'Cache-aside checks cache first and falls back to the database on a miss. The trade-off is stale data and invalidation.',
  },
  {
    c: 'Sharding',
    t: '30,000 RPS: writes are crushing the database',
    p: 'Write load exceeds one primary database capacity. Consider separating writes from a single node.',
    r: 30000, rd: .85, B: 2300,
    criteria: ['Success stays at or above 97%', 'Writes no longer land on one primary', 'Cost stays under 2,300'],
    hints: hints(
      'Write traffic is concentrated on one primary. Which limit is exceeded first?',
      'Splitting writes adds routing work and makes cross-part queries application work. Compare that with a bigger single primary.',
      'Keep the primary for correctness, then spread write keys over more than one data node.'
    ),
    l: 'Sharding splits writes. The trade-off is join complexity, hot keys, and rebalancing.',
  },
  {
    c: 'Bot attack',
    t: '24,000 RPS, 40% bots',
    p: 'Bots waste API and database capacity. Where should bad traffic be rejected early?',
    r: 24000, rd: .8, b: .4, B: 1600,
    criteria: ['Success stays at or above 97%', 'Bot traffic is rejected before the application layer', 'Cost stays under 1,600'],
    hints: hints(
      '40% of traffic is bots. Which layer spends capacity on requests that should never reach it?',
      'Early rejection protects capacity, but a limit that is too tight also rejects real bursts. Compare bucket and window policies.',
      'Place a control layer before the application layer and set a limit from the bot ratio.'
    ),
    l: 'Token bucket or sliding window rejects bad traffic early and returns 429.',
  },
  {
    c: 'Write spike',
    t: 'Every 14 seconds, traffic doubles for 6 seconds',
    p: 'A write spike crashes the database. How can you smooth the burst without sending it directly to the database?',
    r: 12000, rd: .4, sp: 2, B: 2100, sec: 24,
    criteria: ['Survive a 2× spike for 24 seconds', 'Backlog stays below the queue limit', 'Cost stays under 2,100'],
    hints: hints(
      'Traffic doubles inside a 14-second window. Which layer sees that burst first?',
      'Buffering adds delay for writers, and a buffer that fills still fails. Consumer capacity decides the outcome.',
      'Separate the write path so the data layer consumes work at a pace it can hold.'
    ),
    l: 'A queue absorbs a spike. A sustained overload still fills the queue; consumer capacity matters.',
  },
  {
    c: 'Hot shard',
    t: '30,000 RPS: some shards are overloaded',
    p: 'Traffic is not distributed evenly across shards. How can you balance key distribution?',
    r: 30000, rd: .85, skew: 1.8, B: 2400,
    criteria: ['Success stays at or above 97%', 'The hot part no longer drags the data layer down', 'Cost stays under 2,400'],
    hints: hints(
      'Some data parts are overloaded while others are idle. Where does the uneven load come from?',
      'A stable key mapping moves fewer keys when a data part is added. A naive modulo remaps almost everything.',
      'Put a key-to-part router in front of the data layer so load spreads evenly.'
    ),
    l: 'Consistent hashing distributes keys across a ring; adding a shard moves fewer keys.',
  },
  {
    c: 'Circuit breaker',
    t: '8,000 RPS: database slows periodically',
    p: 'The database slows periodically. How do you protect the system when a dependency fails?',
    r: 8000, rd: .5, deg: .25, B: 1400, sec: 20,
    criteria: ['Survive the slow window for 20 seconds', 'Fast failures replace long waits', 'Cost stays under 1,400'],
    hints: hints(
      'The data layer slows in a repeating window. What happens to requests that wait on it?',
      'Stopping calls protects the caller, but a threshold that is too eager opens on normal slow periods. A fallback must still answer.',
      'Add a protection layer that fails fast between the application and the slow dependency.'
    ),
    l: 'A circuit breaker stops requests to a failing dependency, returns fallback, and prevents cascading failure.',
  },
  {
    c: 'Final: 1M RPS',
    t: '1,000,000 RPS: full scale',
    p: 'Separate static, bot, read, and write paths. Balance every layer without exceeding the budget.',
    r: 1e6, rd: .9, b: .1, s: .4, B: 40000,
    criteria: ['Success stays at or above 97%', 'Each traffic type uses its own layer', 'Cost stays under 40,000'],
    hints: hints(
      'At 1M RPS the traffic mix contains static files, bots, reads and writes. Which layer is still doing all of it?',
      'Every added layer removes one bottleneck and adds cost plus another part to run. Compare the price of each removal.',
      'Route each traffic type to the layer built for it, then scale only the layer that is still saturated.'
    ),
    l: 'Congratulations. Each layer solved a capacity problem. Real systems balance budget and complexity.',
  },
];
