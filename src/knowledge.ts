export interface NutshellSignal {
  signal: string;
  answer: string;
  scenarioId: string;
}

export interface StudyPillar {
  heading: string;
  summary: string;
  bullets: string[];
}

export interface LldProblem {
  name: string;
  teaches: string;
  scenarioId?: string;
}

export interface KnowledgeGuide {
  nutshell: {
    title: string;
    lede: string;
    checklist: Array<{ title: string; text: string }>;
    signals: NutshellSignal[];
    tradeoffs: Array<{ title: string; text: string }>;
  };
  primer: {
    title: string;
    pillars: Array<StudyPillar>;
    latencyNumbers: Array<{ op: string; time: string; note: string }>;
    availabilityNines: Array<{ tier: string; year: string; day: string }>;
  };
  lld: {
    title: string;
    lede: string;
    pillars: StudyPillar[];
    problems: LldProblem[];
  };
}

export const KNOWLEDGE_GUIDE: KnowledgeGuide = {
  nutshell: {
    title: 'System Design in a Nutshell',
    lede:
      'Every component solves one bottleneck and introduces new trade-offs: cost, operational complexity, stale data, or new failure modes.',
    checklist: [
      { title: '1. Name the bottleneck', text: 'Measure traffic (RPS), read/write ratio, and tail latency before adding boxes.' },
      { title: '2. Exhaust simple wins first', text: 'Check query indexes, connection pooling, or vertical capacity before splitting systems.' },
      { title: '3. Watch single points of failure', text: 'Ask of every node: if this box dies right now, does everything stop?' },
      { title: '4. Respect data freshness', text: 'Caches and read replicas boost reads, but pick one source of truth for writes.' },
      { title: '5. Budget & complexity matter', text: 'Design for 10× today’s load cleanly rather than burning budget on unused layers.' },
    ],
    signals: [
      { signal: 'Not much traffic yet', answer: 'One server and one database', scenarioId: 'start-simple' },
      { signal: 'One server cannot keep up', answer: 'Stateless copies behind a load balancer', scenarioId: 'too-many-users' },
      { signal: 'One failure takes everything down', answer: 'Redundant instances & failover', scenarioId: 'stay-up' },
      { signal: 'Database is the read bottleneck', answer: 'Cache-aside and read replicas', scenarioId: 'db-melting' },
      { signal: 'Users wait on slow external work', answer: 'Queue and background worker pool', scenarioId: 'slow-tasks' },
      { signal: 'Static media inflates server bills', answer: 'CDN + object storage offload', scenarioId: 'cost-control' },
      { signal: 'Distant regions suffer high latency', answer: 'Geo-DNS and regional replicas', scenarioId: 'global-scale' },
      { signal: 'Abusive traffic would blow the budget', answer: 'Reject that share before the runtime', scenarioId: 'rate-limiter' },
      { signal: 'A spike can sell the same seat twice', answer: 'One writer per show and an expiring hold', scenarioId: 'ticket-booking' },
      { signal: 'A few keys own the writer', answer: 'Spread keys so resize moves few of them', scenarioId: 'stock-book' },
      { signal: 'Repeated file bytes drown the origin', answer: 'Bytes at the edge, versions on the record', scenarioId: 'file-sync' },
    ],
    tradeoffs: [
      { title: 'Speed vs Freshness', text: 'Caches and async replicas answer fast but can serve slightly stale data.' },
      { title: 'Simple vs Scalable', text: 'Every added queue, router, or shard brings new failure modes to monitor.' },
      { title: 'Cost vs Uptime', text: 'Active-active redundancy roughly doubles infrastructure cost for what it protects.' },
      { title: 'Reject vs Absorb', text: 'Turning abusive traffic away is cheaper than sizing every layer for it, until the cap also rejects real bursts.' },
    ],
  },
  primer: {
    title: 'System Design Primer · Core Reference',
    pillars: [
      {
        heading: 'CAP Theorem & Consistency',
        summary: 'Networks partition eventually, forcing distributed stores to choose between Consistency (CP) and Availability (AP).',
        bullets: [
          'Strong consistency (sync replication): every read sees the latest write; higher write latency.',
          'Eventual consistency (async replication): reads propagate in milliseconds; fits DNS, feeds, and high availability.',
          'Weak consistency: best-effort delivery for real-time audio/video or transient caches.',
        ],
      },
      {
        heading: 'Caching Update Strategies',
        summary: 'Choosing when data enters or leaves RAM determines hit rate, write latency, and staleness risk.',
        bullets: [
          'Cache-aside (lazy loading): app checks cache, reads DB on miss, populates cache with TTL.',
          'Write-through: writes hit cache and DB synchronously — zero stale reads, slower writes.',
          'Write-behind (write-back): fast buffered writes to cache flushed asynchronously — risk of loss on crash.',
        ],
      },
      {
        heading: 'Scaling Storage: Replication, Federation & Sharding',
        summary: 'SQL databases scale reads via replicas and scale writes via functional federation or horizontal sharding.',
        bullets: [
          'Read replicas offload SELECT queries but add replication lag for read-your-own-writes.',
          'Sharding partitions rows across primaries; a shard router with consistent hashing keeps rebalancing from moving almost every key.',
          'NoSQL (KV, wide-column, document, graph) trades cross-table joins for massive partitioned IOPS.',
        ],
      },
      {
        heading: 'Asynchronous Messaging & Back Pressure',
        summary: 'Message brokers and task queues decouple bursts from steady consumers.',
        bullets: [
          'A message broker (Kafka, RabbitMQ, SQS) buffers events between producers and consumers; it is not a cache and does not answer reads.',
          'Offload slow emails, transcoding, crawling, and analytics to queues + worker pools.',
          'Bound queue depth and apply back pressure (HTTP 503 + exponential backoff) if producers outpace consumers.',
        ],
      },
      {
        heading: 'Rate Limiting',
        summary: 'A limiter is one shared decision in front of the runtime. Local counters on each copy drift apart.',
        bullets: [
          'Fixed window is simple and allows a burst at the boundary of two windows.',
          'Sliding window smooths that boundary. Token bucket allows a controlled burst, then a steady refill.',
          'Decide what you count (user, key, IP) and what you do when the budget is spent: reject, queue, or shed.',
        ],
      },
      {
        heading: 'Delivery Guarantees',
        summary: 'Brokers promise at-least-once far more often than exactly-once. The consumer makes the effect once.',
        bullets: [
          'At-most-once drops work on failure. At-least-once retries and can deliver twice.',
          'An idempotency key or inbox table makes the second delivery a no-op.',
          'A transactional outbox writes the business row and the event in one commit, then publishes after.',
        ],
      },
      {
        heading: 'Consistent Hashing',
        summary: 'Modulo placement moves almost every key when you add a node. A ring moves only the keys next to the new node.',
        bullets: [
          'Virtual nodes keep the ring even when real nodes have different capacity.',
          'Hot keys still overload one node. Hashing spreads placement; it does not split one key.',
          'Use it for caches, shards, and order books partitioned by symbol or user.',
        ],
      },
      {
        heading: 'Retries, Bulkheads, and Circuit Breakers',
        summary: 'A retry without a limit multiplies load on the thing that is already failing.',
        bullets: [
          'Retry only errors that can succeed later, with jitter, and stop after a budget.',
          'A circuit breaker stops calling a sick dependency and returns a fallback instead of piling up threads.',
          'A bulkhead gives that dependency its own pool so one slow call cannot exhaust the process.',
        ],
      },
    ],
    latencyNumbers: [
      { op: 'L1 / Main memory reference', time: '0.5 ns – 100 ns', note: 'In-process / Redis RAM speed baseline' },
      { op: 'Same datacenter round trip', time: '0.5 ms', note: '2,000 round trips/sec intra-DC' },
      { op: 'Random 4 KB SSD read', time: '0.15 ms', note: 'Database index leaf lookup' },
      { op: 'Sequential 1 MB HDD seek/read', time: '10 – 30 ms', note: '100× slower than RAM' },
      { op: 'Cross-continent packet (US ↔ EU)', time: '150 ms', note: 'Why Geo-DNS & CDN edge PoPs matter' },
    ],
    availabilityNines: [
      { tier: '99.9% (Three 9s)', year: '8h 45m / yr', day: '1m 26s / day' },
      { tier: '99.99% (Four 9s)', year: '52m 36s / yr', day: '8.6s / day' },
      { tier: 'Parallel vs Sequence', year: '1-(1-A)² vs A₁·A₂', day: 'Redundancy multiplies uptime' },
    ],
  },
  lld: {
    title: 'Inside the Service',
    lede:
      'The board shows services. Low-level design is the classes inside one of those services: who owns the data, which method changes, and what happens when two callers arrive together.',
    pillars: [
      {
        heading: 'What this round scores',
        summary: 'A working model that absorbs one new requirement by adding a class, not by rewriting the largest one.',
        bullets: [
          'Start from nouns and rules, then draw who owns what, then name the methods that change state.',
          'Prefer composition. A new pricing rule or vehicle type should be a new class behind an interface.',
          'Single responsibility, open for extension, and a small interface at each seam are the rules interviewers actually check.',
        ],
      },
      {
        heading: 'State and strategy',
        summary: 'If a thing behaves differently in each status, that status is a state. If the rule is swappable, it is a strategy.',
        bullets: [
          'A ticket moves held → confirmed → expired. Illegal jumps should be impossible, not a comment.',
          'Pricing, slot choice, and notification channels are strategies. The owner calls the interface and does not grow a switch.',
          'A vending machine or payment that is a pile of booleans is the same design with the states left unnamed.',
        ],
      },
      {
        heading: 'Two callers, one seat',
        summary: 'The follow-up is always concurrency: two gates, two bookings, or two tokens at the same moment.',
        bullets: [
          'Lock the smallest thing that must stay consistent, such as one floor or one seat, not the whole service.',
          'A rate limiter shared by threads needs one atomic counter or a striped lock per key. A per-thread counter is wrong.',
          'An LRU get mutates recency, so it is a write. One lock around get and put, or stripes by key if the map is hot.',
        ],
      },
    ],
    problems: [
      { name: 'Parking lot', teaches: 'Floors own slots. Pricing and allocation are strategies. Two gates must not take one slot.' },
      { name: 'LRU cache', teaches: 'A map finds the node; a list keeps recency. Evict from the cold end. Every get writes.' },
      { name: 'Rate limiter', teaches: 'Token bucket and sliding window behind one interface, safe for concurrent callers.', scenarioId: 'rate-limiter' },
      { name: 'Movie booking', teaches: 'A hold expires. The seat write is the source of truth; the map can be stale.', scenarioId: 'ticket-booking' },
      { name: 'Payment gateway', teaches: 'One state machine per payment. Retries repeat the same key and must not charge twice.', scenarioId: 'payments' },
      { name: 'Notification fan-out', teaches: 'Channels are strategies. Delivery is a queue. A retry must not send the message twice.' },
      { name: 'URL shortener', teaches: 'Key generation, collision, and expiry live in code, not only on the whiteboard.', scenarioId: 'url-shortener' },
    ],
  },
};

/** Primer pillar heading -> scenarios that demonstrate it. Keys must match `primer.pillars[].heading`. */
export const PILLAR_SCENARIOS: Record<string, string[]> = {
  'CAP Theorem & Consistency': ['stay-up', 'ticket-booking'],
  'Caching Update Strategies': ['query-cache', 'db-melting'],
  'Scaling Storage: Replication, Federation & Sharding': ['stock-book', 'kv-store', 'reads-vs-writes'],
  'Asynchronous Messaging & Back Pressure': ['slow-tasks', 'slow-work-backlog'],
  'Rate Limiting': ['rate-limiter'],
  'Delivery Guarantees': ['payments'],
  'Consistent Hashing': ['kv-store', 'stock-book'],
  'Retries, Bulkheads, and Circuit Breakers': ['stay-up', 'payments'],
};
