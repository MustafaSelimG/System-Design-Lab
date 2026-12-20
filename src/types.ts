export type NodeTypeId =
  | 'client' | 'cdn' | 'rl' | 'lb' | 'api' | 'redis' | 'kafka' | 'ch' | 'cb' | 'db' | 'rep';

export type ComponentCategory =
  | 'external'
  | 'edge'
  | 'traffic'
  | 'compute'
  | 'cache'
  | 'messaging'
  | 'sharding'
  | 'resilience'
  | 'data';

export interface FixSuggestion {
  title: string;
  why: string;
  action?: 'add-copy' | 'scale' | 'cache' | 'replica' | 'shard';
}

export interface NodeTypeDef {
  /** Display name shown in the UI */
  n: string;
  /** Emoji fallback (used before/without a vector logo) */
  e: string;
  /** Accent color, e.g. '#047857' */
  c: string;
  /** component family used by connection rules and app-style guidance */
  category: ComponentCategory;
  /** short plain-language explanation */
  what: string;
  /** why this component exists */
  why: string;
  /** concrete analogy for learning */
  analogy: string;
  /** popular implementation examples */
  examples: string[];
  /** measured signals that justify this component */
  goodWhen?: string[];
  /** new problems this component brings with it */
  badWhen?: string[];
  /** ordered fixes to try when this component is overloaded */
  fixes?: FixSuggestion[];
  /** Monthly-ish cost unit counted against the stage budget */
  cost: number;
  /** Max throughput this node can sustain, per unit of k. Omitted = unlimited (e.g. clients). */
  cap?: number;
  /** 1 if the node is scalable (supports k horizontal copies and the "big" vertical boost) */
  sc?: 1;
}

export interface SimNode {
  id: number;
  t: NodeTypeId;
  x: number;
  y: number;
  born: number;
  /** horizontal scale factor (number of instances) */
  k: number;
  /** vertical-scale flag: 0 or 1 */
  big: 0 | 1;
  /** copies taken offline by fault injection; always between 0 and k */
  f: number;
  /** load routed into this node on the current tick */
  L: number;
  /** queue depth, used by kafka-like buffering nodes */
  q: number;
  /** reliability ratio this tick: min(1, capacity / load) */
  r: number;
  /** utilization this tick: load / capacity */
  u: number;
}

export interface SimEdge {
  a: SimNode;
  b: SimNode;
  /** flow carried on this edge during the current tick */
  f: number;
  born?: number;
}

export type HintLevel = 'constraint' | 'tradeoff' | 'direction';

export interface HintStep {
  level: HintLevel;
  text: string;
}

export interface Stage {
  /** stable scenario or stage identifier */
  id?: string;
  /** short category label, e.g. 'Sharding' */
  c: string;
  /** stage title shown in the brief card */
  t: string;
  /** stage description / objective */
  p: string;
  /** target RPS for this stage */
  r: number;
  /** fraction of traffic that is a read (vs. a write) */
  rd: number;
  /** cost budget for this stage */
  B: number;
  /** components available in this scenario; when omitted, the v1 stage unlock table is used */
  unlocks?: NodeTypeId[];
  /** progressive hints that expose constraints and trade-offs without giving the full answer */
  hints?: HintStep[];
  /** internal solution notes used by post-mortem and test validation */
  solution?: string[];
  /** measurable pass criteria shown in the brief */
  criteria?: string[];
  /** fraction of traffic that is malicious bot traffic (rate-limiter stages) */
  b?: number;
  /** fraction of traffic that is static content servable from a CDN */
  s?: number;
  /** traffic spike multiplier, active part of every 14s window (write-spike stage) */
  sp?: number;
  /** hot-shard skew: a DB without a shard router (consistent hashing) in front loses capacity by this factor */
  skew?: number;
  /** circuit-breaker degradation: DB capacity multiplier during the bad part of every 14s window */
  deg?: number;
  /** seconds the success/budget condition must be sustained to win the stage (default 8) */
  sec?: number;
  /** lesson / System Design Primer note shown on winning the stage */
  l: string;
}

export interface ScenarioDefinition {
  id: string;
  title: string;
  summary: string;
  category: string;
  difficulty: 1 | 2 | 3;
  section?: 'foundation' | 'template' | 'primer' | 'experiment' | 'atlas';
  source: {
    repo:
      | 'donnemartin/system-design-primer'
      | 'JoaoGeraldes/system-design-playground'
      | 'abhishekgoyal17/one-stop-system-design-resource'
      | 'abhishekgoyal17/one-stop-low-level-design-resource';
    path: string;
    label: string;
  };
  stage: Stage;
}
