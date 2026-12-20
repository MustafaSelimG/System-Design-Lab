import { LY, TY } from './constants.ts';
import { BOARD_H, clamp, Game } from './sim.ts';
import type { NodeTypeId, SimNode } from './types.ts';

export interface CaseStepSpec {
  id: string;
  label: string;
  reason: string;
  nodeType: Exclude<NodeTypeId, 'client'>;
  targetK?: number;
  targetBig?: 0 | 1;
  /** Optional nodes to wire from -> this node */
  wireFrom?: NodeTypeId[];
  /** Optional nodes to wire this node -> to */
  wireTo?: NodeTypeId[];
}

export interface CaseBlueprint {
  patternName: string;
  summary: string;
  steps: CaseStepSpec[];
}

export interface CriterionStatus {
  text: string;
  met: boolean;
}

const s = (
  id: string,
  label: string,
  reason: string,
  nodeType: Exclude<NodeTypeId, 'client'>,
  opts: Partial<Omit<CaseStepSpec, 'id' | 'label' | 'reason' | 'nodeType'>> = {}
): CaseStepSpec => ({
  id,
  label,
  reason,
  nodeType,
  ...opts,
});

const CAMPAIGN_BLUEPRINTS: CaseBlueprint[] = [
  // Stage 0: 3,500 RPS: one API is not enough (B=700, unlocks: api, db)
  {
    patternName: 'Horizontal Runtime Scaling',
    summary: 'Add redundant API Service capacity so 3,500 RPS is handled without a single point of failure.',
    steps: [
      s('api', 'Add API Service (2 copies)', 'Two API copies provide 6,000 RPS capacity and remove the single point of failure.', 'api', {
        targetK: 2,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
    ],
  },
  // Stage 1: 9,000 RPS read surge (B=1100, unlocks: api, db, redis)
  {
    patternName: 'Cache-Aside Read Offload',
    summary: 'Put Redis Cache on the read path so 80% of repeated reads bypass Postgres.',
    steps: [
      s('api', 'Add API Service (3 copies)', 'Scales compute to 9,000 RPS to handle incoming request volume.', 'api', {
        targetK: 3,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Absorbs 80% of the 90% read load before it hits Postgres.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
    ],
  },
  // Stage 2: 30,000 RPS sharding (B=2300, unlocks: api, db, redis, lb, rep)
  {
    patternName: 'Sharded Primary + Cache',
    summary: 'Combine API horizontal scaling, Redis caching, and sharded Postgres capacity.',
    steps: [
      s('api', 'Scale API Service (10 copies)', 'Handles 30,000 RPS across stateless compute instances.', 'api', {
        targetK: 10,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Offloads 80% of read queries from the database tier.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Shard Postgres (3 shards)', 'Increases database capacity to 12,000 RPS for writes and cache misses.', 'db', {
        targetK: 3,
      }),
    ],
  },
  // Stage 3: 24,000 RPS, 40% bots (B=1600)
  {
    patternName: 'Edge Rate Limiting',
    summary: 'Drop 40% abusive bot traffic at the edge before it consumes API or Postgres capacity.',
    steps: [
      s('rl', 'Add Rate Limiter', 'Rejects 40% bot traffic early so only 14,400 valid RPS reach compute.', 'rl', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (5 copies)', '5 copies provide 15,000 RPS capacity for legitimate users.', 'api', {
        targetK: 5,
        wireFrom: ['rl'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Serves repeated reads in memory and keeps database load low.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (2 copies)', 'Handles writes and cache misses comfortably within budget.', 'db', {
        targetK: 2,
      }),
    ],
  },
  // Stage 4: Write spike (12,000 RPS, 60% writes, 2x spike, B=2100)
  {
    patternName: 'Async Queue Spike Smoothing',
    summary: 'Buffer bursty write spikes in Kafka so Postgres processes writes at a steady rate.',
    steps: [
      s('api', 'Scale API Service (8 copies)', 'Sustains 24,000 RPS during the 2× traffic spike.', 'api', {
        targetK: 8,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Offloads read requests during traffic bursts.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue', 'Absorbs write spikes off the synchronous request path.', 'kafka', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (3 copies)', 'Drains queued writes and cache misses before backlog fills.', 'db', {
        targetK: 3,
      }),
    ],
  },
  // Stage 5: Hot shard (30,000 RPS, skew 1.8, B=2400)
  {
    patternName: 'Consistent Hash Key Distribution',
    summary: 'Place a Shard Router (consistent hashing) in front of Postgres shards to eliminate hot-shard skew.',
    steps: [
      s('api', 'Scale API Service (10 copies)', 'Handles 30,000 RPS across stateless compute instances.', 'api', {
        targetK: 10,
        wireFrom: ['client'],
      }),
      s('redis', 'Add Redis Cache', 'Offloads 80% of repeated reads from the sharded database.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['ch'],
      }),
      s('ch', 'Add Shard Router', 'Spreads keys evenly across shards and prevents hot-shard collapse.', 'ch', {
        wireFrom: ['api', 'redis'],
        wireTo: ['db'],
      }),
      s('db', 'Shard Postgres (3 shards)', 'Provides balanced write & miss capacity across 3 shards.', 'db', {
        targetK: 3,
      }),
    ],
  },
  // Stage 6: Circuit breaker (8,000 RPS, deg 0.25, B=1400)
  {
    patternName: 'Circuit Breaker Protection',
    summary: 'Insert a Circuit Breaker to fail fast with fallback when Postgres slows periodically.',
    steps: [
      s('api', 'Scale API Service (6 copies)', 'Provides 18,000 RPS capacity without waiting on stalled DB calls.', 'api', {
        targetK: 6,
        wireFrom: ['client'],
      }),
      s('cb', 'Add Circuit Breaker', 'Opens during slow DB windows and returns fast degraded fallbacks.', 'cb', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (2 copies)', 'Recovers immediately once the degradation window ends.', 'db', {
        targetK: 2,
      }),
    ],
  },
  // Stage 7: Final 1M RPS (B=40000)
  {
    patternName: 'Full-Scale Layered Architecture',
    summary: 'Combine CDN, Rate Limiter, vertically+horizontally scaled API, Redis, Kafka, and Postgres.',
    steps: [
      s('cdn', 'Add CDN at Edge', 'Serves 40% static traffic at the edge before it hits origin.', 'cdn', {
        wireFrom: ['client'],
        wireTo: ['rl'],
      }),
      s('rl', 'Add Rate Limiter', 'Drops 10% abusive bot traffic before the application layer.', 'rl', {
        wireFrom: ['cdn'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (50 copies, large)', 'Provides 600,000 RPS compute capacity for dynamic requests.', 'api', {
        targetK: 50,
        targetBig: 1,
        wireFrom: ['rl'],
      }),
      s('redis', 'Scale Redis Cache (10 copies)', 'Handles 500,000 RPS of read traffic in memory.', 'redis', {
        targetK: 10,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Scale Kafka Queue (10 instances)', 'Smooths high-throughput write ingestion asynchronously.', 'kafka', {
        targetK: 10,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (10 copies, large)', 'Sustains 160,000 RPS for durable writes and cache misses.', 'db', {
        targetK: 10,
        targetBig: 1,
      }),
    ],
  },
];

const SCENARIO_BLUEPRINTS: Record<string, CaseBlueprint> = {
  'start-simple': {
    patternName: 'Minimal Single-Path Stack',
    summary: 'Start lean: route Users through one API Service into a single Postgres primary.',
    steps: [
      s('api', 'Add API Service', 'Separates client access from the database and handles 1,500 RPS easily.', 'api', {
        targetK: 1,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
    ],
  },
  'too-many-users': {
    patternName: 'Load-Balanced Stateless API',
    summary: 'Distribute 30,000 RPS across redundant API copies behind a Load Balancer.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes incoming requests and removes single-server bottlenecks.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (10 copies)', 'Ten stateless copies handle 30,000 RPS reliably.', 'api', {
        targetK: 10,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (2 copies, large)', 'Upgrades data tier capacity to match 30,000 RPS demand.', 'db', {
        targetK: 2,
        targetBig: 1,
      }),
    ],
  },
  'stay-up': {
    patternName: 'High-Availability Redundancy',
    summary: 'Eliminate single points of failure with a Load Balancer, API pool, Redis, and Read Replicas.',
    steps: [
      s('lb', 'Add Load Balancer', 'Routes around unhealthy API instances automatically.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (14 copies)', 'Provides 42,000 RPS stateless compute with failover headroom.', 'api', {
        targetK: 14,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Offloads 80% of reads so primary DB stays under threshold.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db', 'rep'],
      }),
      s('rep', 'Add Read Replica (2 replicas)', 'Adds redundant read capacity for cache misses.', 'rep', {
        targetK: 2,
        wireFrom: ['redis'],
      }),
      s('db', 'Scale Postgres (2 copies)', 'Maintains write capacity with safety margin.', 'db', {
        targetK: 2,
      }),
    ],
  },
  'db-melting': {
    patternName: 'Cache-Aside Relief',
    summary: 'Put Redis in front of Postgres to absorb repeated read queries at 50,000 RPS.',
    steps: [
      s('lb', 'Add Load Balancer', 'Balances 50,000 RPS across API instances.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (17 copies)', 'Carries 51,000 RPS compute load.', 'api', {
        targetK: 17,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Serves 80% of reads from RAM before touching Postgres.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (4 copies)', 'Handles remaining 20% cache misses and 10% writes.', 'db', {
        targetK: 4,
      }),
    ],
  },
  'reads-vs-writes': {
    patternName: 'Primary-Replica Read Split',
    summary: 'Keep durable writes on Postgres primary and offload read queries to Cache + Read Replicas.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes 60,000 RPS cleanly across API nodes.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (20 copies)', 'Handles 60,000 RPS application traffic.', 'api', {
        targetK: 20,
        wireFrom: ['lb'],
        wireTo: ['db', 'rep'],
      }),
      s('rep', 'Scale Read Replica (8 replicas)', 'Absorbs half of the 54,000 read RPS independently of primary.', 'rep', {
        targetK: 8,
        wireFrom: ['api'],
      }),
      s('db', 'Scale Postgres (9 copies)', 'Handles primary writes plus remaining read split.', 'db', {
        targetK: 9,
      }),
    ],
  },
  'slow-tasks': {
    patternName: 'Async Queue Decoupling',
    summary: 'Move slow external/write work onto Kafka so API responses stay fast.',
    steps: [
      s('lb', 'Add Load Balancer', 'Spreads incoming traffic across API copies.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (7 copies)', 'Sustains 21,000 RPS on the request path.', 'api', {
        targetK: 7,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue (2 instances)', 'Decouples 16,000 RPS of slow write jobs from the request path.', 'kafka', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Processes drained background jobs and reads steadily.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'slow-work-backlog': {
    patternName: 'Matched Consumer Capacity',
    summary: 'Size Kafka and Postgres consumer capacity above the 21,000 RPS write arrival rate.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes 30,000 RPS across API copies.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (10 copies)', 'Handles 30,000 RPS ingress.', 'api', {
        targetK: 10,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('kafka', 'Scale Kafka Queue (3 instances)', 'Provides 24,000 RPS queue throughput with zero unbounded backlog.', 'kafka', {
        targetK: 3,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (8 copies)', 'Ensures consumers drain the queue faster than jobs arrive.', 'db', {
        targetK: 8,
      }),
    ],
  },
  'api-gateway': {
    patternName: 'Centralized Gateway & Edge Guard',
    summary: 'Combine Load Balancer, Rate Limiter, and Cache in front of the API tier.',
    steps: [
      s('rl', 'Add Rate Limiter', 'Enforces rate & auth policies once at the entry tier.', 'rl', {
        wireFrom: ['client'],
        wireTo: ['lb'],
      }),
      s('lb', 'Add Load Balancer', 'Routes validated requests across stateless API servers.', 'lb', {
        wireFrom: ['rl'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (17 copies)', 'Carries 50,000 RPS application logic.', 'api', {
        targetK: 17,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Caches frequent responses and session lookups.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Stores durable state for misses and writes.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'url-shortener': {
    patternName: 'Read-Optimized Cache + Async Analytics',
    summary: 'Serve 95% short-link redirects from Redis and log click analytics via Kafka.',
    steps: [
      s('api', 'Scale API Service (7 copies)', 'Handles 21,000 RPS redirect & link creation calls.', 'api', {
        targetK: 7,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Resolves hot short codes in memory without hitting Postgres.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue', 'Streams click analytics asynchronously off the redirect path.', 'kafka', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (2 copies)', 'Stores canonical short-code mappings and aggregated analytics.', 'db', {
        targetK: 2,
      }),
    ],
  },
  'query-cache': {
    patternName: 'Query Cache-Aside',
    summary: 'Place Redis in front of Postgres to absorb 80% of the 92% repeated queries.',
    steps: [
      s('api', 'Scale API Service (5 copies)', 'Handles 15,000 RPS across stateless compute nodes.', 'api', {
        targetK: 5,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Answers repeated query results from fast RAM.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (1 copy)', 'Single primary comfortably handles misses and 8% writes.', 'db', {
        targetK: 1,
      }),
    ],
  },
  'twitter-feed': {
    patternName: 'Fan-out Queue + Timeline Cache',
    summary: 'Precompute timelines via Kafka workers and serve feed reads from Redis.',
    steps: [
      s('api', 'Scale API Service (17 copies)', 'Carries 50,000 RPS of feed reads and post writes.', 'api', {
        targetK: 17,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Stores precomputed home timelines for instant reads.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue', 'Fans out new posts to follower timelines asynchronously.', 'kafka', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (4 copies)', 'Persists posts, graph edges, and timeline misses.', 'db', {
        targetK: 4,
      }),
    ],
  },
  'news-feed': {
    patternName: 'Precomputed Timeline + Worker Queue',
    summary: 'Load-balance 60,000 RPS into API, cache timelines in Redis, and fan out via Kafka.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes feed requests across API instances.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (20 copies)', 'Handles 60,000 RPS read/write load.', 'api', {
        targetK: 20,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache (2 copies)', 'Caches prebuilt timelines in memory.', 'redis', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue', 'Processes background timeline fan-out jobs.', 'kafka', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Handles durable posts and cache misses.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'chat-app': {
    patternName: 'Pub/Sub Message Bus + Presence Cache',
    summary: 'Absorb chat message spikes in Kafka and keep presence/recent threads in Redis.',
    steps: [
      s('lb', 'Add Load Balancer', 'Routes WebSocket/API connections evenly.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (17 copies)', 'Handles 2× chat spikes (50,000 peak RPS) efficiently.', 'api', {
        targetK: 17,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Stores online presence and hot channel state.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Scale Kafka Queue (3 instances)', 'Buffers bursty message delivery off the API thread.', 'kafka', {
        targetK: 3,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (2 copies, large)', 'Persists chat message history reliably.', 'db', {
        targetK: 2,
        targetBig: 1,
      }),
    ],
  },
  'video-upload': {
    patternName: 'Async Transcode Pipeline + CDN',
    summary: 'Accept uploads fast, transcode asynchronously via Kafka, and serve from CDN.',
    steps: [
      s('cdn', 'Add CDN at Edge', 'Delivers encoded video segments close to viewers.', 'cdn', {
        wireFrom: ['client'],
        wireTo: ['lb'],
      }),
      s('lb', 'Add Load Balancer', 'Routes upload and playback API calls.', 'lb', {
        wireFrom: ['cdn'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (5 copies)', 'Handles 15,000 RPS metadata and upload initiation.', 'api', {
        targetK: 5,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('kafka', 'Scale Kafka Queue (2 instances)', 'Queues heavy video transcoding jobs asynchronously.', 'kafka', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (4 copies)', 'Stores video metadata and job state.', 'db', {
        targetK: 4,
      }),
    ],
  },
  'global-scale': {
    patternName: 'Edge CDN + Regional Read Replicas',
    summary: 'Serve global users via CDN, Redis, and Read Replicas to eliminate cross-region lag.',
    steps: [
      s('cdn', 'Add CDN at Edge', 'Caches edge assets close to US/EU/APAC users.', 'cdn', {
        wireFrom: ['client'],
        wireTo: ['lb'],
      }),
      s('lb', 'Add Load Balancer', 'Routes regional traffic across compute pools.', 'lb', {
        wireFrom: ['cdn'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (34 copies)', 'Provides 102,000 RPS global compute capacity.', 'api', {
        targetK: 34,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Scale Redis Cache (2 copies)', 'Serves regional hot reads in memory.', 'redis', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['db', 'rep'],
      }),
      s('rep', 'Scale Read Replica (4 replicas)', 'Provides local read replicas for global cache misses.', 'rep', {
        targetK: 4,
        wireFrom: ['redis'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Maintains global primary write truth and miss fallback.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'ride-hailing': {
    patternName: 'Geo-Sharded Consistent Hashing',
    summary: 'Distribute geo-cell keys with consistent hashing so no single database shard is overloaded.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes driver location updates and match queries.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (14 copies)', 'Handles 40,000 RPS of location & dispatch calls.', 'api', {
        targetK: 14,
        wireFrom: ['lb'],
      }),
      s('redis', 'Add Redis Cache', 'Caches active city supply/demand lookups.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['ch'],
      }),
      s('ch', 'Add Shard Router', 'Balances geo-cell keys evenly across shards.', 'ch', {
        wireFrom: ['api', 'redis'],
        wireTo: ['db'],
      }),
      s('db', 'Shard Postgres (4 shards)', 'Absorbs location writes and match queries across shards.', 'db', {
        targetK: 4,
      }),
    ],
  },
  'payments': {
    patternName: 'Idempotent Queue + Circuit Breaker',
    summary: 'Absorb payment retry storms with Kafka and fail fast via Circuit Breaker.',
    steps: [
      s('lb', 'Add Load Balancer', 'Routes checkout traffic reliably.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (10 copies)', 'Sustains 2.5× spike (30,000 RPS) during provider stalls.', 'api', {
        targetK: 10,
        wireFrom: ['lb'],
      }),
      s('redis', 'Add Redis Cache', 'Stores idempotency keys and fast payment lookups.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['cb'],
      }),
      s('kafka', 'Scale Kafka Queue (2 instances)', 'Buffers idempotent payment retries without double-charging.', 'kafka', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['cb'],
      }),
      s('cb', 'Add Circuit Breaker', 'Protects checkout threads when payment provider stalls.', 'cb', {
        wireFrom: ['redis', 'kafka'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Commits ledger rows safely once per idempotency key.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'observability': {
    patternName: 'Decoupled Telemetry Pipeline',
    summary: 'Route high-volume logs and metrics into Kafka so user requests never stall.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes incoming API and telemetry traffic.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (7 copies)', 'Handles 20,000 RPS ingest without blocking.', 'api', {
        targetK: 7,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('kafka', 'Scale Kafka Queue (2 instances)', 'Decouples telemetry writes from request latency.', 'kafka', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Persists sampled metrics and logs cleanly.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'web-crawler': {
    patternName: 'Async Crawl Queue + Dedup Cache',
    summary: 'Queue discovered URLs in Kafka and deduplicate seen URLs in Redis.',
    steps: [
      s('api', 'Scale API Service (9 copies)', 'Handles 25,000 RPS crawl coordination.', 'api', {
        targetK: 9,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Deduplicates visited URLs in fast memory.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Scale Kafka Queue (3 instances)', 'Buffers crawl frontier jobs off the request path.', 'kafka', {
        targetK: 3,
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (6 copies)', 'Stores crawled page index and link graph.', 'db', {
        targetK: 6,
      }),
    ],
  },
  'search-pages': {
    patternName: 'Cached Ranking + Async Indexing',
    summary: 'Serve 95% search queries from Redis and update the index asynchronously via Kafka.',
    steps: [
      s('lb', 'Add Load Balancer', 'Balances 35,000 RPS search traffic.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (12 copies)', 'Handles 36,000 RPS query parsing and ranking.', 'api', {
        targetK: 12,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Caches popular query snippets and ranking results.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (3 copies)', 'Serves uncached index lookups and document updates.', 'db', {
        targetK: 3,
      }),
    ],
  },
  'sales-rank': {
    patternName: 'Batch Event Queue + Ranking Cache',
    summary: 'Stream sales events through Kafka and serve precomputed category rankings from Redis.',
    steps: [
      s('api', 'Scale API Service (10 copies)', 'Carries 30,000 RPS storefront & rank traffic.', 'api', {
        targetK: 10,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Serves precomputed category leaderboards from RAM.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue', 'Aggregates sales events in batches off the request path.', 'kafka', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (3 copies)', 'Stores canonical order records and batch snapshots.', 'db', {
        targetK: 3,
      }),
    ],
  },
  'social-graph': {
    patternName: 'Hot-Path Cache + Graph Replicas',
    summary: 'Cache frequent friendship paths in Redis and offload traversals to Read Replicas.',
    steps: [
      s('api', 'Scale API Service (14 copies)', 'Handles 40,000 RPS graph lookups.', 'api', {
        targetK: 14,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Caches popular shortest-path results in RAM.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db', 'rep'],
      }),
      s('rep', 'Scale Read Replica (2 replicas)', 'Handles read-heavy graph traversal misses.', 'rep', {
        targetK: 2,
        wireFrom: ['redis'],
      }),
      s('db', 'Scale Postgres (2 copies)', 'Stores canonical social edges and updates.', 'db', {
        targetK: 2,
      }),
    ],
  },
  'kv-store': {
    patternName: 'Consistent Hash Ring + Circuit Breaker',
    summary: 'Cache hot keys in Redis, distribute partitions with a Shard Router (consistent hashing), and guard with a Circuit Breaker.',
    steps: [
      s('lb', 'Add Load Balancer', 'Routes 40,000 RPS lookup traffic evenly.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (14 copies)', 'Handles 42,000 RPS single-hop lookups.', 'api', {
        targetK: 14,
        wireFrom: ['lb'],
      }),
      s('redis', 'Add Redis Cache', 'Serves hot keys in sub-millisecond memory.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['cb'],
      }),
      s('cb', 'Add Circuit Breaker', 'Degrades gracefully during node slowdowns.', 'cb', {
        wireFrom: ['api', 'redis'],
        wireTo: ['ch'],
      }),
      s('ch', 'Add Shard Router', 'Places keys on a ring so resizing moves minimal keys.', 'ch', {
        wireFrom: ['cb'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (3 copies)', 'Persists partitioned key-value state.', 'db', {
        targetK: 3,
      }),
    ],
  },
  'scaling-aws': {
    patternName: 'Progressive Multi-Tier Scaling',
    summary: 'Layer CDN, Load Balancer, scaled API, Redis, and Read Replicas for 100,000 RPS.',
    steps: [
      s('cdn', 'Add CDN at Edge', 'Handles edge assets before origin compute.', 'cdn', {
        wireFrom: ['client'],
        wireTo: ['lb'],
      }),
      s('lb', 'Add Load Balancer', 'Distributes 100,000 RPS across API pool.', 'lb', {
        wireFrom: ['cdn'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (34 copies)', 'Provides 102,000 RPS application capacity.', 'api', {
        targetK: 34,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Scale Redis Cache (2 copies)', 'Absorbs 80% of 90,000 read RPS.', 'redis', {
        targetK: 2,
        wireFrom: ['api'],
        wireTo: ['db', 'rep'],
      }),
      s('rep', 'Scale Read Replica (4 replicas)', 'Shares cache misses alongside primary.', 'rep', {
        targetK: 4,
        wireFrom: ['redis'],
      }),
      s('db', 'Scale Postgres (5 copies)', 'Handles writes and half of cache misses.', 'db', {
        targetK: 5,
      }),
    ],
  },
  'mint': {
    patternName: 'Idempotent Financial Ingestion',
    summary: 'Move bank extraction onto Kafka and cache category insights in Redis.',
    steps: [
      s('api', 'Scale API Service (4 copies)', 'Handles 12,000 RPS account & dashboard calls.', 'api', {
        targetK: 4,
        wireFrom: ['client'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Caches category summaries and budget dashboards.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('kafka', 'Add Kafka Queue', 'Processes idempotent transaction extraction asynchronously.', 'kafka', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (3 copies)', 'Commits financial ledger entries safely.', 'db', {
        targetK: 3,
      }),
    ],
  },
  'cost-control': {
    patternName: 'Edge Static Offload + Right-Sizing',
    summary: 'Serve 50% static files at the CDN and size API + Cache within a tight 3,000 budget.',
    steps: [
      s('cdn', 'Add CDN at Edge', 'Offloads 50% static traffic at the edge for minimal cost.', 'cdn', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (8 copies)', 'Right-sized to handle the remaining 22,000 origin RPS.', 'api', {
        targetK: 8,
        wireFrom: ['cdn'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Keeps DB size small by caching repeated dynamic reads.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (2 copies)', 'Sufficient for writes and cache misses under the 3,000 cap.', 'db', {
        targetK: 2,
      }),
    ],
  },
  'rate-limiter': {
    patternName: 'Edge Rate Limiter Guard',
    summary: 'Drop 50% abusive arrivals before compute so a single API & Postgres fit inside 600 budget.',
    steps: [
      s('rl', 'Add Rate Limiter', 'Drops 50% abusive traffic so only 2,500 valid RPS reach API.', 'rl', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Add API Service (1 copy)', 'Single API copy (3,000 RPS) handles the clean traffic within 600 budget.', 'api', {
        targetK: 1,
        wireFrom: ['rl'],
        wireTo: ['db'],
      }),
    ],
  },
  'ticket-booking': {
    patternName: 'Single-Writer Spike Sizing + Read Map Cache',
    summary: 'Handle 2× booking spikes cleanly with Load Balancer, scaled API, Redis seat map, and scaled Postgres.',
    steps: [
      s('lb', 'Add Load Balancer', 'Distributes spike traffic evenly across API instances.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (6 copies)', 'Sustains 16,000 peak RPS during 2× ticket drops.', 'api', {
        targetK: 6,
        wireFrom: ['lb'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Serves the read-heavy seat map while purchases go to primary.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Scale Postgres (3 copies)', 'Handles durable seat holds and purchases during spikes.', 'db', {
        targetK: 3,
      }),
    ],
  },
  'stock-book': {
    patternName: 'Consistent Hash Order Book Partitioning',
    summary: 'Partition hot ticker symbols with a Shard Router (consistent hashing) so no single writer bottlenecks.',
    steps: [
      s('lb', 'Add Load Balancer', 'Routes 10,000 RPS order flow across matching APIs.', 'lb', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (4 copies)', 'Handles 12,000 RPS order validation and routing.', 'api', {
        targetK: 4,
        wireFrom: ['lb'],
      }),
      s('ch', 'Add Shard Router', 'Spreads hot ticker symbols evenly across DB partitions.', 'ch', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
      s('db', 'Shard Postgres (3 shards)', 'Provides 12,000 RPS durable write throughput without skew.', 'db', {
        targetK: 3,
      }),
    ],
  },
  'file-sync': {
    patternName: 'Edge Chunk Delivery + Metadata Store',
    summary: 'Serve 65% repeated file bytes from CDN and keep sync metadata fast with Redis + Postgres.',
    steps: [
      s('cdn', 'Add CDN at Edge', 'Offloads repeated file chunk bytes near the user.', 'cdn', {
        wireFrom: ['client'],
        wireTo: ['api'],
      }),
      s('api', 'Scale API Service (2 copies)', 'Handles remaining metadata & delta sync requests.', 'api', {
        targetK: 2,
        wireFrom: ['cdn'],
        wireTo: ['db'],
      }),
      s('redis', 'Add Redis Cache', 'Accelerates file metadata & version lookups.', 'redis', {
        wireFrom: ['api'],
        wireTo: ['db'],
      }),
    ],
  },
};

export function getCaseBlueprint(game: Game): CaseBlueprint {
  if (game.scenarioId && SCENARIO_BLUEPRINTS[game.scenarioId]) {
    return SCENARIO_BLUEPRINTS[game.scenarioId];
  }
  return CAMPAIGN_BLUEPRINTS[game.si] ?? CAMPAIGN_BLUEPRINTS[0];
}

export function isStepApplied(game: Game, step: CaseStepSpec): boolean {
  const nodes = game.N.filter(n => n.t === step.nodeType);
  if (nodes.length === 0) return false;
  const totalK = nodes.reduce((sum, n) => sum + n.k * (n.big ? 4 : 1), 0);
  const requiredCapUnits = (step.targetK ?? 1) * (step.targetBig ? 4 : 1);
  if (totalK < requiredCapUnits) return false;

  // Also ensure at least one node of this type is wired into the graph
  const hasAnyWire = nodes.some(n => game.E.some(e => e.a === n || e.b === n));
  return hasAnyWire;
}

function findOrCreateNode(
  game: Game,
  type: NodeTypeId,
  preferredY = 270
): SimNode | null {
  const existing = game.N.find(n => n.t === type);
  if (existing) return existing;
  return game.tryMk(type, preferredY);
}

/** Apply a single Case Solution Step onto the live board and wire it cleanly. */
export function applyCaseStep(game: Game, step: CaseStepSpec): boolean {
  const wasRunning = game.run;
  if (wasRunning) game.stopTraffic();

  const existing = game.N.find(n => n.t === step.nodeType);
  const slotY =
    step.nodeType === 'redis'
      ? 170
      : step.nodeType === 'kafka'
        ? 370
        : step.nodeType === 'rep'
          ? 380
          : 270;

  const node = existing ?? game.tryMk(step.nodeType, slotY);
  if (!node) return false;

  if (TY[step.nodeType].sc) {
    const desiredK = Math.max(node.k, step.targetK ?? 1);
    const desiredBig: 0 | 1 = step.targetBig ?? node.big;
    if (!game.trySetScale(node, desiredK, desiredBig)) {
      // Try scaling as high as budget allows
      if (desiredBig === 1 && !node.big) game.trySetScale(node, node.k, 1);
      for (let k = desiredK; k >= 1; k--) {
        if (game.trySetScale(node, k, node.big)) break;
      }
    }
  }

  // Wire from upstream candidates if present on board
  for (const fromType of step.wireFrom ?? []) {
    const src = game.N.find(n => n.t === fromType);
    if (src) game.smartConnect(src, node);
  }
  // Fallback: if no wireFrom matched, connect from nearest upstream node in earlier layer
  if (!game.E.some(e => e.b === node) && step.nodeType !== 'db') {
    const upstream = [...game.N]
      .filter(n => n !== node && LY[n.t] < LY[node.t])
      .sort((a, b) => LY[b.t] - LY[a.t])[0];
    if (upstream) game.smartConnect(upstream, node);
  }

  for (const toType of step.wireTo ?? []) {
    const dst = game.N.find(n => n.t === toType);
    if (dst) game.smartConnect(node, dst);
  }

  // Remove redundant direct client -> db shortcut if an intermediate layer now exists
  const client = game.N.find(n => n.t === 'client');
  const db = game.N.find(n => n.t === 'db');
  if (client && db && game.N.length > 2) {
    const directEdge = game.E.find(e => e.a === client && e.b === db);
    if (directEdge) game.removeEdge(directEdge);
  }

  game.tidyLayout();
  if (wasRunning) game.startTraffic();
  return true;
}

/** Apply the complete verified Case Solution onto the system board. */
export function applyFullCaseSolution(game: Game): boolean {
  const blueprint = getCaseBlueprint(game);
  const wasRunning = game.run;
  game.stopTraffic();
  game.initBoard();

  const created = new Map<NodeTypeId, SimNode>();
  const client = game.N.find(n => n.t === 'client');
  const db = game.N.find(n => n.t === 'db');
  if (client) created.set('client', client);
  if (db) created.set('db', db);

  // First create and scale all nodes in the blueprint
  for (const step of blueprint.steps) {
    const y =
      step.nodeType === 'redis'
        ? 165
        : step.nodeType === 'kafka'
          ? 375
          : step.nodeType === 'rep'
            ? 380
            : 270;
    const node = created.get(step.nodeType) ?? findOrCreateNode(game, step.nodeType, clamp(y, 80, BOARD_H - 80));
    if (!node) return false;
    created.set(step.nodeType, node);
    if (TY[step.nodeType].sc) {
      const k = step.targetK ?? 1;
      const big = step.targetBig ?? 0;
      if (!game.trySetScale(node, k, big)) return false;
    }
  }

  // Then wire every edge specified by the blueprint
  for (const step of blueprint.steps) {
    const node = created.get(step.nodeType);
    if (!node) continue;
    for (const fromType of step.wireFrom ?? []) {
      const src = created.get(fromType);
      if (src) game.connect(src, node);
    }
    for (const toType of step.wireTo ?? []) {
      const dst = created.get(toType);
      if (dst) game.connect(node, dst);
    }
  }

  game.tidyLayout();
  if (wasRunning) game.startTraffic();
  return true;
}

/** Live evaluation of the active case's pass criteria for real-time checklist feedback. */
export function evaluateCriteria(game: Game): CriterionStatus[] {
  const criteria = game.S.criteria ?? [];
  const active = game.run && game.RR >= 1;
  const hasConnectedApi = game.N.some(n => n.t === 'api' && game.E.some(e => e.b === n || e.a === n));

  return criteria.map(text => {
    const lower = text.toLowerCase();
    let met = false;

    if (lower.includes('cost') || lower.includes('budget')) {
      met = game.godMode || game.cst <= game.S.B;
    } else if (lower.includes('97%') || lower.includes('survive')) {
      met = active && !game.godMode && game.succ >= 0.97 && game.R >= game.S.r * 0.95;
    } else if (lower.includes('backlog')) {
      const kafkaNodes = game.N.filter(n => n.t === 'kafka');
      met = active && kafkaNodes.length > 0 && kafkaNodes.every(k => k.q < 90000) && game.succ >= 0.97;
    } else if (lower.includes('bot') || lower.includes('abusive') || lower.includes('rejected before')) {
      met = game.N.some(n => n.t === 'rl' && game.E.some(e => e.b === n));
    } else if (lower.includes('static') || lower.includes('shared files') || lower.includes('bytes')) {
      met = game.N.some(n => n.t === 'cdn' && game.E.some(e => e.b === n));
    } else if (lower.includes('cache') || lower.includes('reads no longer') || lower.includes('most reads') || lower.includes('repeated reads') || lower.includes('primary')) {
      met = game.N.some(n => (n.t === 'redis' || n.t === 'rep') && game.E.some(e => e.b === n));
    } else if (lower.includes('hot') || lower.includes('shard') || lower.includes('symbol') || lower.includes('city')) {
      met = game.N.some(n => (n.t === 'ch' || (n.t === 'db' && n.k > 1)) && game.E.some(e => e.a === n || e.b === n));
    } else if (lower.includes('fast failures') || lower.includes('slow window')) {
      met = game.N.some(n => n.t === 'cb' && game.E.some(e => e.b === n));
    } else if (lower.includes('more than one') || lower.includes('one failing runtime copy')) {
      const apiUnits = game.N.filter(n => n.t === 'api').reduce((acc, n) => acc + n.k, 0);
      met = apiUnits > 1 && hasConnectedApi;
    } else {
      met = active && !game.godMode && game.succ >= 0.97;
    }

    return { text, met };
  });
}
