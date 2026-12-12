import * as THREE from 'three';
import type { SimEdge, SimNode } from './types.ts';
import { curvePoint } from './vfx.ts';

export type PortSide = 'in' | 'out';

export interface SnapTarget {
  node: SimNode;
  side: PortSide;
  x: number;
  y: number;
  dist: number;
}

export function portCoords(node: SimNode, side: PortSide): { x: number; y: number } {
  return { x: node.x + (side === 'out' ? 66 : -66), y: node.y };
}

export function portSideAt(node: SimNode, x: number, y: number, reach = 46): PortSide | null {
  const input = portCoords(node, 'in');
  const output = portCoords(node, 'out');
  if (Math.hypot(x - input.x, y - input.y) <= reach) return 'in';
  if (Math.hypot(x - output.x, y - output.y) <= reach) return 'out';
  return null;
}

export function findSnapTarget(
  nodes: SimNode[],
  edges: SimEdge[],
  from: SimNode,
  x: number,
  y: number,
  reach = 132
): SnapTarget | null {
  let best: SnapTarget | null = null;
  let bestDist = reach;

  for (const candidate of nodes) {
    if (candidate === from) continue;
    if (candidate.t === 'client') continue;
    if (edges.some(edge =>
      (edge.a === from && edge.b === candidate) ||
      (edge.a === candidate && edge.b === from)
    )) continue;

    const centerDist = Math.hypot(x - candidate.x, y - candidate.y);
    for (const side of ['in', 'out'] as const) {
      const p = portCoords(candidate, side);
      const portDist = Math.hypot(x - p.x, y - p.y);
      const dist = Math.min(portDist, centerDist + 14);
      if (dist < bestDist) {
        bestDist = dist;
        best = { node: candidate, side, x: p.x, y: p.y, dist };
      }
    }
  }
  return best;
}

export function hitEdgeAt(edges: SimEdge[], x: number, y: number, reach = 22): SimEdge | null {
  let closest: SimEdge | null = null;
  let bestDist = reach;
  for (const edge of edges) {
    for (let i = 1; i <= 15; i++) {
      const p = curvePoint(edge.a, edge.b, i / 16);
      const dist = Math.hypot(x - p.x, y - p.y);
      if (dist < bestDist) {
        bestDist = dist;
        closest = edge;
      }
    }
  }
  return closest;
}

const _projVec = new THREE.Vector3();

export function boardToScreen(
  camera: THREE.Camera,
  boardX: number,
  boardY: number,
  viewportW: number,
  viewportH: number,
  z = 0.22
): { x: number; y: number } {
  _projVec.set((boardX - 480) / 90, (270 - boardY) / 90, z);
  _projVec.project(camera);
  return {
    x: ((_projVec.x + 1) * 0.5) * viewportW,
    y: ((-_projVec.y + 1) * 0.5) * viewportH,
  };
}
