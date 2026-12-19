import { TY, ST, LX, LY, UN } from './constants.ts';
import { adviseConnection, type ConnectionAdvice } from './connection-advice.ts';
import { checkFlow, type FlowIssue } from './flow-check.ts';
import { findScenario } from './scenarios.ts';
import type { FixSuggestion, NodeTypeId, SimNode, SimEdge, Stage } from './types.ts';

export const BOARD_W = 960;
export const BOARD_H = 540;
export const KAFKA_QUEUE_MAX = 100000;
export const VALIDATION_SECONDS = 3;

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

const isReadTarget = (x: SimNode): boolean => x.t === 'db' || x.t === 'rep' || x.t === 'ch' || x.t === 'cb';
const isWriteTarget = (x: SimNode): boolean => x.t === 'db' || x.t === 'ch' || x.t === 'cb';

export interface GameCallbacks {
  /** A node or edge was just placed/connected; caller may draw a ripple and/or play a sound. */
  onPlace?: (x: number, y: number) => void;
  /** Lost a life but the game continues. */
  onLose?: (livesLeft: number) => void;
  /** Lost the last life; board will be reset on the next resetAfterGameOver() call. */
  onGameOver?: () => void;
  /** Stage was won. `last` is true on the final (1M RPS) stage. */
  onWinStage?: (stage: Stage, last: boolean) => void;
}

/**
 * Capacity/flow simulation for the architecture-building game.
 * Framework-free by design: a renderer (three.js, canvas2d, or a test) drives it
 * by calling tick(dt) at a fixed step and reading the public fields back out.
 */
const FREE_MODE_STAGE: Stage = {
  id: 'free-mode',
  t: 'Free Mode',
  c: 'Sandbox · All Components',
  r: 10000,
  B: 999999,
  l: 'All components unlocked',
  rd: 0.7,
  sp: 1,
  sec: 9999,
  p: 'All 11 components unlocked with unlimited budget. Build, wire, and stress-test any architecture freely.',
  unlocks: ['api', 'db', 'redis', 'lb', 'rep', 'rl', 'kafka', 'ch', 'cb', 'cdn'],
  hints: [
    { level: 'constraint', text: 'Experiment freely with any topology, traffic level, and failure injection.' },
    { level: 'tradeoff', text: 'Watch how caches, queues, replicas, and circuit breakers shift utilization and p95 latency.' },
    { level: 'direction', text: 'Use Tidy to align layers or Flow Check to inspect your wiring.' },
  ],
};

export class Game {
  N: SimNode[] = [];
  E: SimEdge[] = [];

  si = 0;
  S: Stage = ST[0];
  scenarioId: string | null = null;
  freeMode = false;

  /** traffic ramp target / current / effective-after-spike-multiplier */
  tgt = 0;
  R = 0;
  RR = 0;

  tm = 0;
  private blk = 0;
  private acc = 0;

  lives = 3;
  sus = 0;
  validating = false;
  validation = 0;
  bad = 0;
  won = false;
  run = false;
  godMode = false;

  succ = 1;
  lat = 0;
  cst = 0;

  private uid = 0;
  private cb: GameCallbacks;

  constructor(cb: GameCallbacks = {}) {
    this.cb = cb;
    this.initBoard();
  }

  get stageCount(): number {
    return this.scenarioId ? 1 : ST.length;
  }

  get stageIndex(): number {
    return this.si;
  }

  get scenarioTitle(): string {
    if (this.freeMode) return 'Free Mode · Sandbox';
    return this.scenarioId ? findScenario(this.scenarioId)?.title ?? 'Scenario' : 'Viber 27 · Campaign';
  }

  loadFreeMode(rps = 10000): void {
    this.freeMode = true;
    this.scenarioId = null;
    this.si = 0;
    this.S = { ...FREE_MODE_STAGE, r: Math.max(100, rps) };
    this.resetRuntime();
    this.lives = 3;
    this.initBoard();
  }

  setFreeModeRps(rps: number): void {
    if (!this.freeMode) return;
    const next = clamp(Math.round(rps), 100, 1000000);
    this.S = { ...this.S, r: next };
    if (this.run) this.tgt = next;
  }

  loadScenario(id: string): boolean {
    const scenario = findScenario(id);
    if (!scenario) return false;
    this.freeMode = false;
    this.scenarioId = id;
    this.si = 0;
    this.S = scenario.stage;
    this.resetRuntime();
    this.lives = 3;
    this.initBoard();
    return true;
  }

  loadV1(): void {
    this.freeMode = false;
    this.scenarioId = null;
    this.si = 0;
    this.S = ST[0];
    this.resetRuntime();
    this.lives = 3;
    this.initBoard();
  }

  // ---- board setup -------------------------------------------------------

  /** Places a starting-board or fixture node. Ignores unlock state, still honours budget. */
  mk(t: NodeTypeId, y: number, x?: number): SimNode {
    const node = this.place(t, y, x);
    if (!node) throw new RangeError('Adding this node would exceed the stage budget.');
    return node;
  }

  /** Player-facing placement: the component must be unlocked and within budget. */
  tryMk(t: NodeTypeId, y: number, x?: number): SimNode | null {
    if (!this.godMode && !this.unlocked(t)) return null;
    return this.place(t, y, x);
  }

  private place(t: NodeTypeId, y: number, x?: number): SimNode | null {
    if (!this.canAdd(t)) return null;
    const n: SimNode = {
      id: ++this.uid,
      t,
      x: x !== undefined ? clamp(x, 60, BOARD_W - 60) : LX[LY[t]],
      y: clamp(y, 60, BOARD_H - 60),
      born: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      k: 1,
      big: 0,
      f: 0,
      L: 0,
      q: 0,
      r: 1,
      u: 0,
    };
    this.N.push(n);
    this.cst = this.totalCost();
    this.cb.onPlace?.(n.x, n.y);
    return n;
  }

  connect(a: SimNode, b: SimNode): SimEdge {
    const existing = this.E.find(e => e.a === a && e.b === b);
    if (existing) return existing;
    const e: SimEdge = { a, b, f: 0, born: typeof performance !== 'undefined' ? performance.now() : Date.now() };
    this.E.push(e);
    const bx = b.x - 66, by = b.y;
    this.cb.onPlace?.(bx, by);
    return e;
  }

  /**
   * Direction-agnostic connection: accepts either drag direction (e.g. DB -> API or API -> Client)
   * and automatically orients the wire along the natural architectural flow.
   */
  shouldFlipWiring(a: SimNode, b: SimNode): boolean {
    if (b.t === 'client') return true;
    if (a.t === 'client') return false;
    if (this.connectionAdvice(a, b)?.flip) return true;
    if (a.t === 'rl' && b.t === 'cdn') return true;
    if ((a.t === 'ch' || a.t === 'cb') && (b.t === 'redis' || b.t === 'kafka')) return true;
    if (a.t === 'ch' && b.t === 'cb') return true;
    if (a.t === 'rep' && b.t === 'db') return true;
    return LY[a.t] > LY[b.t];
  }

  smartConnect(
    a: SimNode,
    b: SimNode
  ): { edge: SimEdge; flipped: boolean; duplicate: boolean; advice?: ConnectionAdvice } | null {
    if (a === b) return null;
    const flipped = this.shouldFlipWiring(a, b);
    const src = flipped ? b : a;
    const dst = flipped ? a : b;
    if (dst.t === 'client') return null;

    const existing = this.E.find(e => e.a === src && e.b === dst);
    if (existing) {
      return { edge: existing, flipped, duplicate: true };
    }
    const advice = this.connectionAdvice(src, dst);
    const edge = this.connect(src, dst);
    return { edge, flipped, duplicate: false, advice };
  }

  /** Align all nodes cleanly onto their architectural layer columns with balanced vertical spacing. */
  tidyLayout(): void {
    const byLayer = new Map<number, SimNode[]>();
    for (const node of this.N) {
      const layer = LY[node.t];
      const bucket = byLayer.get(layer) ?? [];
      bucket.push(node);
      byLayer.set(layer, bucket);
    }
    for (const [layer, nodes] of byLayer) {
      nodes.sort((u, v) => u.y - v.y || u.id - v.id);
      const step = nodes.length <= 1 ? 0 : Math.min(130, 380 / (nodes.length - 1));
      const startY = BOARD_H / 2 - ((nodes.length - 1) * step) / 2;
      nodes.forEach((node, idx) => {
        node.x = LX[layer];
        node.y = clamp(Math.round(startY + idx * step), 75, BOARD_H - 75);
      });
    }
  }

  initBoard(): void {
    this.N = [];
    this.E = [];
    this.mk('client', 270);
    this.mk('db', 270);
    this.cst = this.totalCost();
  }

  // ---- capacity / cost model ---------------------------------------------

  /** A DB without the right support in front of it loses capacity under hot-shard skew and circuit-breaker degradation. */
  private dbMod(n: SimNode): number {
    if (n.t !== 'db') return 1;
    let m = 1;
    if (this.S.skew && !this.E.some(e => e.b === n && e.a.t === 'ch')) m /= this.S.skew;
    if (this.S.deg && this.tm % 14 < 5) m *= this.S.deg;
    return m;
  }

  capOf(n: SimNode): number {
    const d = TY[n.t];
    if (!d.cap) return Infinity;
    const up = d.sc ? Math.max(0, n.k - n.f) : n.f > 0 ? 0 : 1;
    return d.cap * up * (n.big ? 4 : 1) * this.dbMod(n);
  }

  /** Fault injection: takes one copy offline. Capacity drops, cost stays. */
  failCopy(n: SimNode): boolean {
    if (!this.N.includes(n) || !TY[n.t].sc || n.f >= n.k) return false;
    n.f += 1;
    return true;
  }

  restoreCopy(n: SimNode): boolean {
    if (!this.N.includes(n) || !TY[n.t].sc || n.f <= 0) return false;
    n.f -= 1;
    return true;
  }

  costOf(n: SimNode): number {
    const d = TY[n.t];
    return d.sc ? d.cost * n.k * (n.big ? 3.5 : 1) : d.cost;
  }

  canAdd(t: NodeTypeId): boolean {
    return this.godMode || this.freeMode || this.totalCost() + TY[t].cost <= this.S.B;
  }

  unlocked(t: NodeTypeId): boolean {
    if (this.freeMode) return true;
    if (this.S.unlocks) return this.S.unlocks.includes(t);
    return t === 'client' || this.si >= UN[t];
  }

  isFreshUnlock(t: NodeTypeId): boolean {
    return !this.scenarioId && t !== 'client' && this.si === UN[t] && this.si > 0;
  }

  connectionAdvice(a: SimNode, b: SimNode): ConnectionAdvice | undefined {
    return adviseConnection(a.t, b.t);
  }

  checkFlow(): FlowIssue[] {
    return checkFlow(this);
  }

  suggestFix(n: SimNode): FixSuggestion | undefined {
    return TY[n.t].fixes?.[0];
  }

  /** Apply a one-click fix suggestion from the inspector/flow checker. */
  applyQuickFix(node: SimNode, action: NonNullable<FixSuggestion['action']>): boolean {
    if (!this.N.includes(node)) return false;
    if (action === 'add-copy') {
      return this.trySetScale(node, node.k + 1, node.big);
    }
    if (action === 'scale') {
      if (!node.big && this.trySetScale(node, node.k, 1)) return true;
      return this.trySetScale(node, node.k + 2, node.big);
    }

    const targetType: NodeTypeId =
      action === 'cache' ? 'redis' : action === 'replica' ? 'rep' : 'ch';
    if (!this.godMode && !this.unlocked(targetType)) return false;

    const existing = this.N.find(candidate => candidate.t === targetType);
    const helper = existing ?? this.tryMk(targetType, clamp(node.y + (existing ? 0 : 95), 90, BOARD_H - 90));
    if (!helper) return false;

    if (targetType === 'redis') {
      const apiSource = this.E.find(e => e.b === node && e.a.t === 'api')?.a ?? this.N.find(n => n.t === 'api');
      if (apiSource) this.connect(apiSource, helper);
      this.connect(helper, node);
    } else if (targetType === 'rep') {
      const dbNode = this.N.find(n => n.t === 'db');
      const apiSource = this.E.find(e => e.b === node && e.a.t === 'api')?.a ?? this.N.find(n => n.t === 'api');
      if (apiSource) this.connect(apiSource, helper);
      if (dbNode && dbNode !== helper) this.connect(helper, dbNode);
    } else {
      const apiSource = this.E.find(e => e.b === node && e.a.t === 'api')?.a;
      if (apiSource) this.connect(apiSource, helper);
      this.connect(helper, node);
    }
    return true;
  }

  /** Whether trySetScale(n, k, big) would succeed, without changing anything. */
  canScale(n: SimNode, k: number, big: 0 | 1): boolean {
    if (!this.N.includes(n) || !TY[n.t].sc) return false;
    const nextK = Math.round(clamp(k, 1, 60));
    const nextCost = TY[n.t].cost * nextK * (big ? 3.5 : 1);
    const projectedCost = this.totalCost() - this.costOf(n) + nextCost;
    return this.godMode || this.freeMode || projectedCost <= this.S.B;
  }

  trySetScale(n: SimNode, k: number, big: 0 | 1): boolean {
    if (!this.N.includes(n) || !TY[n.t].sc) return false;
    const nextK = Math.round(clamp(k, 1, 60));
    const nextCost = TY[n.t].cost * nextK * (big ? 3.5 : 1);
    const projectedCost = this.totalCost() - this.costOf(n) + nextCost;
    if (!this.godMode && !this.freeMode && projectedCost > this.S.B) return false;

    n.k = nextK;
    n.f = Math.min(n.f, nextK);
    n.big = big;
    this.cst = projectedCost;
    return true;
  }

  private totalCost(): number {
    return this.N.reduce((total, node) => total + this.costOf(node), 0);
  }

  // ---- routing -------------------------------------------------------------

  private outs(n: SimNode): SimNode[] {
    return this.E.filter(e => e.a === n).map(e => e.b);
  }

  private go(a: SimNode, b: SimNode, r: number, d: number): void {
    const e = this.E.find(e => e.a === a && e.b === b);
    if (e) e.f += r;
    this.route(b, r, d + 1);
  }

  private spl(a: SimNode, l: SimNode[], r: number, d: number): void {
    if (l.length) l.forEach(b => this.go(a, b, r / l.length, d));
  }

  private route(n: SimNode, r: number, d: number): void {
    if (r < 1e-3 || d > 12) return;
    n.L += r;
    const o = this.outs(n);
    const t = n.t;
    const S = this.S;
    if (t === 'client') {
      this.spl(n, o.length > 1 && !o.some(x => x.t === 'lb') ? [o[0]] : o, r, d);
    } else if (t === 'cdn') {
      const a = Math.min(r, this.RR * (S.s || 0)) * .9;
      this.acc += a;
      this.spl(n, o, r - a, d);
    } else if (t === 'rl') {
      const b = Math.min(r, this.RR * (S.b || 0));
      this.blk += b;
      this.spl(n, o, r - b, d);
    } else if (t === 'lb') {
      this.spl(n, o, r, d);
    } else if (t === 'api') {
      const rd = r * S.rd, wr = r - rd;
      const rs = o.filter(x => x.t === 'redis');
      const kf = o.filter(x => x.t === 'kafka');
      const db = o.filter(isReadTarget);
      this.spl(n, rs.length ? rs : db, rd, d);
      this.spl(n, kf.length ? kf : db.filter(isWriteTarget), wr, d);
    } else if (t === 'redis') {
      const h = r * .8;
      this.acc += h;
      this.spl(n, o.filter(isReadTarget), r - h, d);
    } else if (t === 'kafka') {
      const f = Math.min(r, this.capOf(n));
      this.acc += r - f;
      this.spl(n, o.filter(isWriteTarget), f, d);
    } else if (t === 'ch') {
      this.spl(n, o.filter(x => x.t === 'db'), r, d);
    } else if (t === 'cb') {
      const f = S.deg && this.tm % 14 < 5 ? .25 : 1;
      this.acc += r * (1 - f);
      this.spl(n, o.filter(x => x.t === 'db' || x.t === 'rep' || x.t === 'ch'), r * f, d);
    } else {
      this.acc += r;
    }
  }

  // ---- main loop -----------------------------------------------------------

  /** Advance the simulation by dt seconds. Call at a fixed step (e.g. 0.1s) for deterministic results. */
  tick(dt: number): void {
    this.tm += dt;
    this.R += (this.tgt - this.R) * Math.min(1, dt * 1.3);
    this.RR = this.R * (this.S.sp && this.tm % 14 < 6 ? this.S.sp : 1);

    this.N.forEach(n => (n.L = 0));
    this.E.forEach(e => (e.f = 0));
    this.blk = 0;
    this.acc = 0;

    const entry = this.N.find(n => n.t === 'client');
    if (entry && this.RR > 0) this.route(entry, this.RR, 0);

    let worstReliability = 1, peakUtil = 0, active = 0;
    for (const n of this.N) {
      const c = this.capOf(n);
      if (n.t === 'kafka') {
        n.q = clamp(n.q + (n.L - c) * dt, 0, KAFKA_QUEUE_MAX);
        n.r = n.q >= KAFKA_QUEUE_MAX ? Math.min(1, c / Math.max(n.L, 1)) : 1;
      } else {
        n.r = c === Infinity || n.L <= 0 ? 1 : Math.min(1, c / n.L);
      }
      n.u = c === Infinity ? 0 : n.L / c;
      if (n.L > 0) active++;
      worstReliability = Math.min(worstReliability, n.r);
      peakUtil = Math.max(peakUtil, n.u);
    }

    this.succ = this.godMode
      ? 0
      : Math.min(worstReliability, Math.min(1, this.acc / Math.max(1, this.RR - this.blk)));
    this.lat = 18 + 4 * active + 70 * Math.min(peakUtil, 1) / (1 - Math.min(peakUtil, .96));
    this.cst = this.N.reduce((a, n) => a + this.costOf(n), 0);

    // God mode and Free mode do not lose lives or auto-end the run.
    if (!this.godMode && !this.freeMode && this.run && this.R >= this.S.r * .98) {
      const healthy = this.succ >= .97 && this.cst <= this.S.B;
      if (healthy) {
        if (this.validating) this.validation += dt;
        else this.sus += dt;
      } else if (this.validating) {
        this.validating = false;
        this.validation = 0;
        this.sus = 0;
      } else {
        this.sus = Math.max(0, this.sus - dt);
      }
      if (this.succ < .5) {
        this.bad += dt;
        if (this.bad >= 3) {
          this.bad = 0;
          this.loseLife();
        }
      } else {
        this.bad = Math.max(0, this.bad - dt);
      }
    }
    if (!this.godMode && !this.freeMode && this.run && !this.won) {
      if (!this.validating && this.sus >= (this.S.sec || 8)) {
        this.validating = true;
        this.validation = 0;
        this.sus = this.S.sec || 8;
      } else if (this.validating && this.validation >= VALIDATION_SECONDS) {
        this.winStage();
      }
    }
  }

  // ---- state transitions -----------------------------------------------------

  private loseLife(): void {
    this.lives--;
    if (this.lives <= 0) {
      this.run = false;
      this.tgt = 0;
      this.cb.onGameOver?.();
    } else {
      this.cb.onLose?.(this.lives);
    }
  }

  private winStage(): void {
    this.won = true;
    this.run = false;
    this.validating = false;
    const last = this.scenarioId !== null || this.si === ST.length - 1;
    this.cb.onWinStage?.(this.S, last);
  }

  /** Call after the player dismisses the "stage cleared" screen. */
  advanceStage(): void {
    if (!this.won) return;
    if (this.scenarioId) {
      this.loadScenario(this.scenarioId);
      return;
    }
    const last = this.si === ST.length - 1;
    this.si = last ? 0 : this.si + 1;
    this.S = ST[this.si];
    this.run = false;
    this.R = 0;
    this.RR = 0;
    this.tgt = 0;
    this.tm = 0;
    this.blk = 0;
    this.acc = 0;
    this.won = false;
    this.sus = 0;
    this.validating = false;
    this.validation = 0;
    this.bad = 0;
    this.succ = 1;
    this.lat = 0;
    this.initBoard();
  }

  /** Call after the player dismisses the "system crashed" screen. */
  resetAfterGameOver(): void {
    if (this.scenarioId) this.loadScenario(this.scenarioId);
    else this.loadV1();
  }

  startTraffic(): boolean {
    if (!this.godMode && this.totalCost() > this.S.B) return false;
    this.run = true;
    this.won = false;
    this.sus = 0;
    this.validating = false;
    this.validation = 0;
    this.bad = 0;
    this.tgt = this.S.r;
    return true;
  }

  stopTraffic(): void {
    this.run = false;
    this.tgt = 0;
    this.sus = 0;
    this.validating = false;
    this.validation = 0;
    this.bad = 0;
  }

  /**
   * God mode disables budget enforcement and forces the success ratio to zero so a
   * broken topology can be inspected. It is reversible at any time: lives, traffic
   * state and the board stay untouched, and no game-over screen is raised.
   */
  toggleGodMode(): boolean {
    return this.setGodMode(!this.godMode);
  }

  setGodMode(on: boolean): boolean {
    if (on === this.godMode) return this.godMode;
    this.godMode = on;
    this.won = false;
    this.sus = 0;
    this.validating = false;
    this.validation = 0;
    this.bad = 0;
    this.succ = on ? 0 : 1;
    this.cst = this.totalCost();
    return this.godMode;
  }

  private resetRuntime(): void {
    this.tgt = 0;
    this.R = 0;
    this.RR = 0;
    this.tm = 0;
    this.blk = 0;
    this.acc = 0;
    this.run = false;
    this.won = false;
    this.sus = 0;
    this.validating = false;
    this.validation = 0;
    this.bad = 0;
    this.succ = 1;
    this.lat = 0;
  }

  removeNode(n: SimNode): void {
    this.N = this.N.filter(x => x !== n);
    this.E = this.E.filter(e => e.a !== n && e.b !== n);
    this.cst = this.totalCost();
  }

  removeEdge(e: SimEdge): void {
    this.E = this.E.filter(x => x !== e);
  }
}
