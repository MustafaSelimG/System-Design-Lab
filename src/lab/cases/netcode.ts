import type { CaseDef, Metric, Params, SimResult } from '../types.ts';
import { clampN, fit, gauss, metric, mulberry32, num, str } from '../rng.ts';

const MODEL_EXPOSURE: Record<string, number> = { snapshot: 0.05, rollback: 0.5, lockstep: 0.35 };
const MODEL_COMPLEXITY: Record<string, number> = { snapshot: 2, rollback: 5, lockstep: 3 };
const COMP_BYTES: Record<string, number> = { none: 1, delta: 0.4, 'delta-quant': 0.22 };
const COMP_COMPLEXITY: Record<string, number> = { none: 1, delta: 2, 'delta-quant': 3 };
const LATENCY_LIMIT = 120;

export function simulateNetcode(p: Params): SimResult {
  const players = num(p, 'players');
  const rate = num(p, 'tickRate');
  const rtt = num(p, 'rtt');
  const jitter = num(p, 'jitter');
  const loss = num(p, 'loss') / 100;
  const bwBudget = num(p, 'bwBudget');
  const model = str(p, 'model');
  const comp = str(p, 'compression');
  const interest = str(p, 'interest');

  const tickMs = 1000 / rate;
  const serverLimit = tickMs * 0.6;
  const visible = players * (interest === 'aoi' ? 0.22 : 1);
  const compFactor = COMP_BYTES[comp] ?? 1;
  const resend = 1 + loss * 2;

  const bytesPerTick =
    model === 'lockstep'
      ? players * 6
      : model === 'rollback'
        ? 24 + visible * 36 * compFactor * 0.25
        : 64 + visible * 36 * compFactor;
  const bandwidth = ((bytesPerTick * rate) / 1024) * resend;

  const serverMs =
    players * 0.08 +
    (model === 'snapshot'
      ? visible * (0.012 + (comp === 'none' ? 0 : 0.004))
      : model === 'rollback'
        ? players * 0.012
        : players * 0.004);

  let latency: number;
  let desync: number;
  let rollbackFrames = 0;
  if (model === 'snapshot') {
    latency = rtt / 2 + tickMs * 2 + jitter;
    desync = clampN((jitter / (2 * tickMs)) * 2 + loss * 80, 0, 100);
  } else if (model === 'rollback') {
    rollbackFrames = Math.ceil((rtt / 2 + jitter * 1.65) / tickMs);
    latency = tickMs * 0.5 + rtt * 0.2 + 8;
    desync = loss * 60 + (rollbackFrames > 8 ? 1.5 : 0.3);
  } else {
    const delayFrames = Math.max(2, Math.ceil((rtt + jitter * 1.65) / tickMs));
    latency = delayFrames * tickMs + jitter * Math.sqrt(players) * 0.4 + rtt / 2;
    desync = 100 * (1 - Math.pow(1 - loss, Math.max(1, players / 10))) + jitter / 10;
  }
  const resim = rollbackFrames * visible * 0.01;

  const metrics: Metric[] = [
    metric('bandwidth', 'Bandwidth per client', 'KB/s', bandwidth, bwBudget, 'max'),
    metric('serverTick', 'Server tick work', 'ms', serverMs, serverLimit, 'max'),
    metric('latency', 'Perceived p95 latency', 'ms', latency, LATENCY_LIMIT, 'max'),
    metric('desync', 'Desync / correction rate', '%', desync, 2, 'max'),
    metric('resim', 'Client resimulation', 'ms', resim, 4, 'max'),
  ];

  const rnd = mulberry32(2026);
  const tickSeries = Array.from({ length: 240 }, () =>
    Math.max(0, serverMs * (1 + 0.08 * gauss(rnd)) + (rnd() < 0.03 ? serverMs * 0.8 : 0))
  );
  const latSeries = Array.from({ length: 120 }, () => Math.max(0, latency * (1 + 0.1 * gauss(rnd))));

  const exposure = MODEL_EXPOSURE[model] ?? 0.5;
  const scores = {
    performance: Math.round((fit(serverMs / serverLimit) + fit(latency / LATENCY_LIMIT) + fit(desync / 2)) / 3),
    security: Math.round((1 - exposure) * 100),
    complexity: clampN(
      Math.round(100 - (MODEL_COMPLEXITY[model] ?? 3) * 9 - (COMP_COMPLEXITY[comp] ?? 1) * 4),
      0,
      100
    ),
    scalability: Math.round((fit(bandwidth / bwBudget) + fit(serverMs / serverLimit)) / 2),
    friction: fit(latency / LATENCY_LIMIT),
  };

  const findings: string[] = [];
  if (model === 'snapshot' && latency > LATENCY_LIMIT) {
    findings.push(
      `Snapshot interpolation buffers two ticks (${(tickMs * 2).toFixed(0)} ms) on top of RTT. A higher tick rate shrinks the buffer but raises server work.`
    );
  }
  if (model === 'rollback') {
    findings.push(
      `Rollback predicts locally and resimulates up to ${rollbackFrames} frames on correction. Exposure is ${Math.round(exposure * 100)}% because clients own prediction state; the server must still validate hits.`
    );
  }
  if (model === 'lockstep') {
    findings.push(
      `Lockstep waits for the slowest client. With ${players} players and ${(loss * 100).toFixed(1)}% loss, about ${desync.toFixed(1)}% of ticks stall.`
    );
  }
  if (bandwidth > bwBudget) {
    findings.push('Bandwidth exceeds budget. Enable area-of-interest filtering or delta-quantized compression.');
  }
  if (serverMs > serverLimit) {
    findings.push('Server tick work exceeds 60% of the tick interval, leaving no headroom for spikes. Lower the tick rate or cut the visible set.');
  }
  if (model === 'snapshot' && desync > 2) {
    findings.push('Late snapshots cause rubber-banding: jitter exceeds the interpolation buffer for a visible share of ticks.');
  }
  if (!findings.length) {
    findings.push('All budgets hold for this configuration. Run the stress tests before committing to it.');
  }

  return {
    metrics,
    scores,
    findings,
    series: [
      { key: 'serverTick', label: 'Server tick work', unit: 'ms', values: tickSeries, limit: serverLimit },
      { key: 'latency', label: 'Perceived latency', unit: 'ms', values: latSeries, limit: LATENCY_LIMIT },
    ],
  };
}

export const netcodeCase: CaseDef = {
  id: 'extraction-desync',
  title: 'Server tick desync in a 100-player extraction shooter',
  domain: 'Multiplayer & Netcode',
  level: 'Senior',
  brief:
    'Playtests report players dying behind cover they already cleared. Server logs show tick work spiking during firefights, and bandwidth is over budget on mid-tier connections. Choose the netcode model, state compression and interest management that keep hit registration fair within budget.',
  logs: [
    '[14:02:11] tick 30 Hz  work 9.8 ms (p95 13.1 ms)',
    '[14:02:11] clients 100  visible per client 100 (no AOI)',
    '[14:02:12] rubber-band events: 3.1% of remote entities',
    '[14:02:13] hit-reg disputes: 212 per 10 min',
    '[14:02:14] bandwidth p90 61 KB/s on mid-tier links',
  ],
  constraints: [
    'Bandwidth budget: 48 KB/s per client',
    'Perceived p95 latency at or under 120 ms',
    'Server tick work at or under 60% of the tick interval',
    'Desync / correction rate at or under 2%',
  ],
  references: [
    'Glenn Fiedler, "Snapshot Interpolation" and "State Synchronization" (Gaffer On Games)',
    'Glenn Fiedler, "Deterministic Lockstep" (Gaffer On Games)',
    'Game Programming Patterns, Robert Nystrom: Update Method and Spatial Partition',
    'Jason Gregory, Game Engine Architecture: game loop and networking chapters',
    'GDC Vault: Overwatch gameplay architecture and netcode (GDC 2017)',
  ],
  failureModes: [
    'Rubber-banding when jitter exceeds the interpolation buffer, especially after raising the tick rate.',
    'Lockstep stalls compound with player count: one lossy connection stalls the whole lobby.',
    'Rollback desyncs under sustained loss when resimulation depth exceeds the input history window.',
    'Bandwidth regressions when a new replicated component is added without AOI filtering.',
  ],
  nextSteps: [
    'Add server-side hit validation with lag compensation bounds before shipping a rollback model.',
    'Instrument rubber-band and stall counters per region and alert on regression.',
    'Re-run the stress profiles after any change to tick rate or replicated component size.',
  ],
  axisLabels: {
    performance: 'Server and latency health',
    security: 'Anti-cheat posture',
    complexity: 'Design complexity',
    scalability: 'Bandwidth and CPU headroom',
    friction: 'Player input friction',
  },
  vars: [
    { kind: 'num', key: 'players', label: 'Players per match', unit: 'players', min: 20, max: 100, step: 1, value: 100, hint: 'Entities replicated per tick scale with this.' },
    { kind: 'num', key: 'tickRate', label: 'Server tick rate', unit: 'Hz', min: 20, max: 120, step: 10, value: 30, hint: 'Higher rates shrink the interpolation buffer and raise server work.' },
    { kind: 'num', key: 'rtt', label: 'Median RTT', unit: 'ms', min: 20, max: 300, step: 10, value: 120, hint: 'Round trip to the server for the median player.' },
    { kind: 'num', key: 'jitter', label: 'Jitter (std dev)', unit: 'ms', min: 0, max: 120, step: 5, value: 40, hint: 'Packet arrival variance on mid-tier links.' },
    { kind: 'num', key: 'loss', label: 'Packet loss', unit: '%', min: 0, max: 10, step: 0.5, value: 1, hint: 'Drives resends and stall or desync probability.' },
    { kind: 'num', key: 'bwBudget', label: 'Bandwidth budget', unit: 'KB/s', min: 16, max: 128, step: 4, value: 48, hint: 'Per-client downstream budget.' },
    {
      kind: 'choice',
      key: 'model',
      label: 'Netcode model',
      value: 'snapshot',
      options: [
        { id: 'snapshot', label: 'Server-authoritative snapshot interpolation', summary: 'Server owns state; clients interpolate remote entities behind a two-tick buffer. Strongest anti-cheat, highest latency.' },
        { id: 'rollback', label: 'Client prediction + rollback', summary: 'Local input is predicted and resimulated on correction. Best local feel; clients carry prediction state, so validation must be strict.' },
        { id: 'lockstep', label: 'Deterministic lockstep', summary: 'Every client simulates the same inputs. Little bandwidth; latency follows the slowest connection and float determinism must hold.' },
      ],
    },
    {
      kind: 'choice',
      key: 'compression',
      label: 'State compression',
      value: 'none',
      options: [
        { id: 'none', label: 'None (full state)', summary: 'Simplest path. Bandwidth grows linearly with visible entities.' },
        { id: 'delta', label: 'Delta against last ack', summary: 'Sends only changed fields. Needs acknowledged baselines and resync handling.' },
        { id: 'delta-quant', label: 'Delta + quantized fields', summary: 'Smallest payloads. Quantization error must stay under the hit-reg tolerance.' },
      ],
    },
    {
      kind: 'choice',
      key: 'interest',
      label: 'Interest management',
      value: 'full',
      options: [
        { id: 'full', label: 'Replicate everything', summary: 'Every player is sent to every client. Simple, but cost scales with players squared.' },
        { id: 'aoi', label: 'Area of interest', summary: 'Replicate only entities within the visible cells. Spatial partitioning keeps server work and bandwidth bounded.' },
      ],
    },
  ],
  stress: [
    { id: 'trans-pacific', label: 'Trans-Pacific link', note: 'RTT 260 ms, jitter 80 ms', set: { rtt: 260, jitter: 80 } },
    { id: 'packet-storm', label: 'Packet storm', note: '6% loss on the median route', set: { loss: 6 } },
    { id: 'pro-tick', label: 'Competitive 120 Hz tick', note: 'Tick rate raised to 120 Hz', set: { tickRate: 120 } },
  ],
  simulate: simulateNetcode,
};
