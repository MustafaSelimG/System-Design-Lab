import type { Metric, Params } from './types.ts';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rnd: () => number): number {
  const u = Math.max(1e-9, rnd());
  const v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function clampN(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = clampN(Math.ceil(p * sorted.length) - 1, 0, sorted.length - 1);
  return sorted[idx];
}

export function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function gini(values: ArrayLike<number>): number {
  const n = values.length;
  const sorted = Array.from(values).sort((a, b) => a - b);
  let total = 0;
  let weighted = 0;
  for (let i = 0; i < n; i++) {
    total += sorted[i];
    weighted += (i + 1) * sorted[i];
  }
  if (total <= 0) return 0;
  return (2 * weighted) / (n * total) - (n + 1) / n;
}

/** Maps a value/limit ratio to a 0-100 score: at the limit ~30, well under ~100. */
export function fit(ratio: number): number {
  return Math.round(clampN(100 * (1.15 - 0.85 * ratio), 0, 100));
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

export function metric(
  key: string,
  label: string,
  unit: string,
  value: number,
  limit: number,
  dir: 'max' | 'min'
): Metric {
  const pass = dir === 'max' ? value <= limit : value >= limit;
  return { key, label, unit, value: round2(value), limit: round2(limit), dir, pass };
}

export function num(p: Params, key: string): number {
  const v = Number(p[key]);
  return Number.isFinite(v) ? v : 0;
}

export function str(p: Params, key: string): string {
  return String(p[key] ?? '');
}
