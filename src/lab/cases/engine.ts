import type { CaseDef, Metric, Params, SimResult } from '../types.ts';
import { clampN, fit, gauss, metric, mulberry32, num, percentile, str } from '../rng.ts';

const LAYOUT_CX: Record<string, number> = { oop: 90, soa: 65, 'soa-jobs': 40 };
const BROAD_CX: Record<string, number> = { none: 100, grid: 70, bvh: 55 };
const LAYOUT_FRICTION: Record<string, number> = { oop: 90, soa: 70, 'soa-jobs': 45 };
const BROAD_FRICTION: Record<string, number> = { none: 90, grid: 70, bvh: 60 };
const ALLOC_SAFETY: Record<string, number> = { 'per-spawn': 40, pool: 90, arena: 85 };
const FRAMES = 600;

export function simulateEngine(p: Params): SimResult {
  const n = num(p, 'entities');
  const coll = num(p, 'collisions');
  const spawn = num(p, 'spawnRate');
  const cores = num(p, 'cores');
  const fps = num(p, 'targetFps');
  const layout = str(p, 'layout');
  const alloc = str(p, 'alloc');
  const broad = str(p, 'broadphase');

  const budget = 1000 / fps;

  let simMs = (n * (layout === 'oop' ? 0.9 : 0.3)) / 1000;
  if (layout === 'soa-jobs') simMs /= 1 + (clampN(cores, 1, 8) - 1) * 0.8;

  const candidates =
    broad === 'none'
      ? (n * (n - 1)) / 2
      : broad === 'grid'
        ? n * coll * 3
        : n * Math.log2(Math.max(2, n)) * 0.25;
  const broadMs = candidates * 0.00004;
  const narrowMs = n * coll * 0.5 * 0.0001;
  const spawnPerFrame = spawn / fps;
  const spawnMs = spawnPerFrame * (alloc === 'per-spawn' ? 0.02 : 0.004);
  const baseMs = simMs + broadMs + narrowMs + spawnMs + 1.2;

  const rnd = mulberry32(7);
  const pSpike = alloc === 'per-spawn' ? Math.min(0.6, spawnPerFrame * 0.02) : alloc === 'pool' ? 0.003 : 0.002;
  const frames: number[] = [];
  for (let i = 0; i < FRAMES; i++) {
    let t = baseMs * (1 + 0.05 * gauss(rnd));
    if (rnd() < pSpike) t += alloc === 'per-spawn' ? 3 + 6 * rnd() : 0.5 + 0.7 * rnd();
    frames.push(Math.max(0, t));
  }

  const p50 = percentile(frames, 0.5);
  const p99 = percentile(frames, 0.99);
  const miss = (frames.filter(f => f > budget).length / frames.length) * 100;
  const frag = alloc === 'per-spawn' ? Math.min(60, 2 + spawn / 100) : alloc === 'pool' ? 1.5 : 0.6;

  const metrics: Metric[] = [
    metric('p50', 'Median frame time', 'ms', p50, budget * 0.75, 'max'),
    metric('p99', 'p99 frame time', 'ms', p99, budget, 'max'),
    metric('miss', 'Frames over budget', '%', miss, 1, 'max'),
    metric('frag', 'Heap fragmentation', '%', frag, 15, 'max'),
  ];

  const scores = {
    performance: fit(p99 / budget),
    security: clampN(Math.round((ALLOC_SAFETY[alloc] ?? 40) - frag * 0.3), 0, 100),
    complexity: Math.round(((LAYOUT_CX[layout] ?? 65) + (BROAD_CX[broad] ?? 70)) / 2),
    scalability: fit(baseMs / budget),
    friction: Math.round(((LAYOUT_FRICTION[layout] ?? 70) + (BROAD_FRICTION[broad] ?? 70)) / 2),
  };

  const findings: string[] = [];
  if (p99 > budget) {
    findings.push('Tail latency breaks the frame budget. The median is not the problem; spikes are. Fix allocation churn first, then broadphase cost.');
  }
  if (alloc === 'per-spawn' && spawn > 800) {
    findings.push('Per-spawn allocation fragments the heap at this spawn rate. An object pool (Nystrom, Object Pool) removes most of the spikes.');
  }
  if (layout === 'oop') {
    findings.push('A pointer-chasing layout spends most of the sim on cache misses. Move hot components into structure-of-arrays storage (data-oriented design).');
  }
  if (broad === 'none') {
    findings.push('Without a broadphase, pair tests grow quadratically. Spatial partitioning (uniform grid or BVH) is required well before a few thousand entities.');
  }
  if (layout === 'soa-jobs' && cores < 4) {
    findings.push('Job-parallel SoA gains are capped by core count; below four cores the layout gains little over plain SoA.');
  }
  if (!findings.length) {
    findings.push('The frame budget holds at p99 with fragmentation under control. Run the stress profiles before committing.');
  }

  return {
    metrics,
    scores,
    findings,
    series: [
      {
        key: 'frame',
        label: 'Frame time',
        unit: 'ms',
        values: frames,
        limit: budget,
      },
    ],
  };
}

export const engineCase: CaseDef = {
  id: 'ecs-frame-spikes',
  title: 'Frame-time spikes in an ECS physics loop',
  domain: 'Engine & Performance',
  level: 'Staff',
  brief:
    'The physics step averages 9 ms, but QA reports stutter every few seconds during spawn-heavy encounters. Captures show spikes of 6 to 12 ms that line up with allocation bursts. Choose the data layout, allocation strategy and broadphase that hold the frame budget at p99 under spawn bursts.',
  logs: [
    '[capture 0412] frame 16.7 ms budget, p50 9.1 ms, p99 24.8 ms',
    '[capture 0412] spikes align with spawn bursts (400 spawns/s)',
    '[capture 0412] heap fragmentation estimate 18% after 10 min',
    '[capture 0412] broadphase pair tests 1.2M per frame at 20k entities',
  ],
  constraints: [
    'p99 frame time at or under the frame budget',
    'Median frame time at or under 75% of the budget',
    'Frames over budget at or under 1%',
    'Heap fragmentation at or under 15%',
  ],
  references: [
    'Robert Nystrom, Game Programming Patterns: Object Pool, Spatial Partition, Update Method',
    'Jason Gregory, Game Engine Architecture: memory management and the game loop',
    'Mike Acton, "Data-Oriented Design and C++" (CppCon 2014): cache behaviour of data layout',
    'GDC Vault: Overwatch ECS architecture talks: component storage and frame pacing',
  ],
  failureModes: [
    'Heap fragmentation grows with spawn churn until large allocations start failing or spiking.',
    'Broadphase pair explosion when many entities share a cell, especially in explosion cascades.',
    'Job-system contention: parallel sim with per-frame allocations moves the spike, it does not remove it.',
    'Median looks healthy while p99 fails, so averaged dashboards hide the problem.',
  ],
  nextSteps: [
    'Add frame-pacing and heap fragmentation counters to the in-game capture tool.',
    'Stress-test explosion cascades with the 2-core profile before every content drop.',
    'Profile job-system contention with the engine tracer before enabling parallel sim by default.',
  ],
  axisLabels: {
    performance: 'Frame-time health',
    security: 'Allocation safety',
    complexity: 'Design complexity',
    scalability: 'Scale headroom',
    friction: 'Iteration cost',
  },
  vars: [
    { kind: 'num', key: 'entities', label: 'Simulated entities', unit: 'entities', min: 2000, max: 60000, step: 1000, value: 20000, hint: 'Hot-path entities per frame.' },
    { kind: 'num', key: 'collisions', label: 'Candidate pairs per entity', unit: 'pairs', min: 0.5, max: 4, step: 0.1, value: 1.5, hint: 'Average contacts per entity per frame.' },
    { kind: 'num', key: 'spawnRate', label: 'Spawn rate', unit: 'spawns/s', min: 0, max: 5000, step: 50, value: 400, hint: 'Projectile and debris churn.' },
    { kind: 'num', key: 'cores', label: 'Worker cores', unit: 'cores', min: 1, max: 16, step: 1, value: 8, hint: 'Used only by the job-parallel layout.' },
    { kind: 'num', key: 'targetFps', label: 'Target frame rate', unit: 'fps', min: 30, max: 144, step: 6, value: 60, hint: 'Sets the frame budget.' },
    {
      kind: 'choice',
      key: 'layout',
      label: 'Data layout',
      value: 'oop',
      options: [
        { id: 'oop', label: 'Object graph (OOP)', summary: 'Entities as heap objects with pointers. Simple to author, poor cache locality at scale.' },
        { id: 'soa', label: 'Structure of arrays (ECS)', summary: 'Components stored in contiguous arrays. Cache-friendly hot loops, single thread.' },
        { id: 'soa-jobs', label: 'SoA + job-parallel systems', summary: 'Contiguous data split across workers. Scales with cores, adds scheduling and debugging cost.' },
      ],
    },
    {
      kind: 'choice',
      key: 'alloc',
      label: 'Allocation strategy',
      value: 'per-spawn',
      options: [
        { id: 'per-spawn', label: 'Allocate per spawn', summary: 'Simple but fragments the heap and causes periodic allocator stalls under churn.' },
        { id: 'pool', label: 'Object pool', summary: 'Recycles fixed-size slots. Near-zero allocation churn at the cost of reserved memory.' },
        { id: 'arena', label: 'Per-frame arena', summary: 'Bump allocation reset each frame. Fast and fragmentation-free for transient data.' },
      ],
    },
    {
      kind: 'choice',
      key: 'broadphase',
      label: 'Broadphase',
      value: 'none',
      options: [
        { id: 'none', label: 'All-pairs test', summary: 'Tests every pair. Only viable for a few hundred entities.' },
        { id: 'grid', label: 'Uniform spatial grid', summary: 'Hashes entities into cells. Cheap rebuild each frame; cost tracks density.' },
        { id: 'bvh', label: 'Dynamic BVH', summary: 'Tree of bounding volumes. Logarithmic queries; rebuild and refit add cost.' },
      ],
    },
  ],
  stress: [
    { id: 'spawn-storm', label: 'Spawn storm ×6', note: 'Spawn rate multiplied by six', scale: { spawnRate: 6 } },
    { id: 'entity-surge', label: 'Entity surge ×2', note: 'Entity count doubles', scale: { entities: 2 } },
    { id: 'cascade', label: 'Explosion cascade ×4', note: 'Contacts per entity ×4', scale: { collisions: 4 } },
    { id: 'two-core', label: 'Two-core console', note: 'Worker cores limited to 2', set: { cores: 2 } },
  ],
  simulate: simulateEngine,
};
