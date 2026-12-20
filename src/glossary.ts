export interface GlossaryTerm {
  term: string;
  /** Alternate spellings that should also be highlighted in guide text */
  aliases?: string[];
  def: string;
  /** Scenario that demonstrates the idea, when one exists */
  scenarioId?: string;
}

export const GLOSSARY: GlossaryTerm[] = [
  { term: 'Replica', aliases: ['Read replica', 'Read replicas'], def: 'A copy of a database that serves reads. Writes still go to the primary, and changes arrive after a short lag.', scenarioId: 'db-melting' },
  { term: 'Shard', aliases: ['Sharding'], def: 'One partition of a dataset placed on its own primary. Splits write load, but cross-shard queries and rebalancing become harder.', scenarioId: 'stock-book' },
  { term: 'Consistent hashing', def: 'Places keys on a ring so adding or removing a node moves only the keys next to it, not almost all of them.', scenarioId: 'kv-store' },
  { term: 'Cache-aside', aliases: ['Lazy loading'], def: 'The app reads the cache first, loads the database on a miss, then fills the cache with a TTL.', scenarioId: 'query-cache' },
  { term: 'Write-through', def: 'Writes update the cache and the database together. Reads stay fresh, but every write pays both latencies.' },
  { term: 'Write-behind', aliases: ['Write-back'], def: 'Writes land in the cache and flush to the database later. Fast, but data can be lost if the cache crashes first.' },
  { term: 'Back pressure', aliases: ['Backpressure'], def: 'A consumer signals a producer to slow down, usually with HTTP 503 and backoff, instead of letting a queue grow without bound.', scenarioId: 'slow-tasks' },
  { term: 'Token bucket', def: 'A limiter where tokens refill at a steady rate. It allows a controlled burst, then holds the average rate.', scenarioId: 'rate-limiter' },
  { term: 'Circuit breaker', def: 'Stops calling a failing dependency for a while and returns a fallback. Prevents retries from piling load on a sick service.', scenarioId: 'stay-up' },
  { term: 'Message broker', aliases: ['Message queue'], def: 'A service such as Kafka, RabbitMQ, or SQS that receives events from producers and delivers them to consumers asynchronously. It buffers events; it is not a cache and does not answer reads.', scenarioId: 'slow-tasks' },
  { term: 'Shard router', def: 'The component that maps each key to a shard, usually with consistent hashing. Examples: Vitess, MongoDB mongos, Citus.', scenarioId: 'stock-book' },
  { term: 'Replication lag', def: 'The delay between a write on the primary and its arrival at a read replica. Reads from a lagging replica can miss recent writes.', scenarioId: 'db-melting' },
  { term: 'Bulkhead', def: 'A separate thread or connection pool per dependency, so one slow call cannot exhaust the whole process.' },
  { term: 'Idempotency', aliases: ['Idempotency key'], def: 'Repeating a request has the same effect as doing it once. Required when retries can deliver the same message twice.', scenarioId: 'payments' },
  { term: 'Outbox', aliases: ['Transactional outbox'], def: 'Writes the business row and the event in one database transaction, then publishes the event from that table.', scenarioId: 'payments' },
  { term: 'Quorum', def: 'With N replicas, a read of R and a write of W nodes overlap when R + W > N, so reads see the latest acknowledged write.' },
  { term: 'Eventual consistency', def: 'Replicas converge if writes stop. Reads may briefly return older values in the meantime.' },
  { term: 'Strong consistency', def: 'Every read returns the latest acknowledged write. Costs latency, because replicas must agree before answering.' },
  { term: 'Partition tolerance', aliases: ['Network partition'], def: 'The system keeps running when the network splits. CAP says you must then pick consistency or availability.' },
  { term: 'Hot key', aliases: ['Hot shard'], def: 'One key receives a disproportionate share of traffic. Hashing spreads keys evenly but cannot split a single key.', scenarioId: 'stock-book' },
  { term: 'Vertical scaling', aliases: ['Scale up'], def: 'A bigger machine. Quick to apply, capped by the largest instance, and still a single point of failure.' },
  { term: 'Horizontal scaling', aliases: ['Scale out'], def: 'More identical copies behind a balancer. More resilient, but each copy adds cost and shared state gets harder.', scenarioId: 'too-many-users' },
  { term: 'Fan-out', def: 'One write that must be delivered to many readers, such as a post reaching followers. Fan-out on write trades write cost for fast reads.' },
];

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Lookup of every highlightable form (term and aliases) to its glossary entry. */
function termIndex(): Array<{ form: string; entry: GlossaryTerm }> {
  const forms: Array<{ form: string; entry: GlossaryTerm }> = [];
  for (const entry of GLOSSARY) {
    for (const form of [entry.term, ...(entry.aliases ?? [])]) forms.push({ form, entry });
  }
  return forms.sort((a, b) => b.form.length - a.form.length);
}

const INDEX = termIndex();
const TERM_RE = new RegExp(`\\b(${INDEX.map(f => escapeRe(f.form)).join('|')})\\b`, 'gi');

/**
 * Wraps glossary terms in <abbr> with the definition as its tooltip.
 * Input must be trusted static HTML-safe text (guide content only).
 */
export function highlightTerms(text: string): string {
  return text.replace(TERM_RE, match => {
    const hit = INDEX.find(f => f.form.toLowerCase() === match.toLowerCase());
    if (!hit) return match;
    return `<abbr class="gloss" title="${hit.entry.def.replace(/"/g, '&quot;')}">${match}</abbr>`;
  });
}

export function filterGlossary(query: string): GlossaryTerm[] {
  const q = query.trim().toLowerCase();
  if (!q) return GLOSSARY;
  return GLOSSARY.filter(
    t => t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q) || (t.aliases ?? []).some(a => a.toLowerCase().includes(q))
  );
}
