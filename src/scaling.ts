import type { SimNode } from './types.ts';

/** Vertical (large instance) multiplier on capacity, and its cost multiplier. Mirrors sim.ts. */
export const LARGE_CAPACITY_X = 4;
export const LARGE_COST_X = 3.5;

type ScalingState = Pick<SimNode, 'k' | 'big'>;

export function copiesLabel(copies: number): string {
  return copies === 1 ? '1 copy' : `${copies} copies`;
}

/** Short tag for node labels and cards. Empty when the node runs standard, single copy. */
export function scalingTag(node: ScalingState): string {
  const parts: string[] = [];
  if (node.k > 1) parts.push(copiesLabel(node.k));
  if (node.big) parts.push('large');
  return parts.join(' · ');
}

/** One-line explanation of the current scale, for the inspector and tooltips. */
export function scalingSummary(node: ScalingState): string {
  const size = node.big ? `large instance (${LARGE_CAPACITY_X}× capacity, ${LARGE_COST_X}× cost)` : 'standard instance';
  return `${copiesLabel(node.k)} · ${size}`;
}
