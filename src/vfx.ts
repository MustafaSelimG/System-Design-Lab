import { BOARD_H, BOARD_W, Game } from './sim.ts';
import type { SimEdge, SimNode } from './types.ts';

export const PACKET_LIMIT = 220;
export const PACKET_TRAIL_SEGMENTS = 5;
export const PACKET_TRAIL_GAP = 0.035;

export interface EdgeParticle {
  e: SimEdge;
  t: number;
  v: number;
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  l: number;
  c: string;
  dk?: number;
}

export interface RingEffect {
  x: number;
  y: number;
  r: number;
  l: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export const portOut = (n: SimNode): { x: number; y: number } => ({ x: n.x + 66, y: n.y });
export const portIn = (n: SimNode): { x: number; y: number } => ({ x: n.x - 66, y: n.y });

export function curvePoint(a: SimNode, b: SimNode, t: number): Point3D {
  const A = a.x <= b.x ? portOut(a) : portIn(a);
  const B = a.x <= b.x ? portIn(b) : portOut(b);
  const span = Math.max(60, Math.abs(B.x - A.x) / 2);
  const dir = a.x <= b.x ? 1 : -1;
  const u = 1 - t;
  return {
    x:
      u * u * u * A.x +
      3 * u * u * t * (A.x + dir * span) +
      3 * u * t * t * (B.x - dir * span) +
      t * t * t * B.x,
    y: u * u * u * A.y + 3 * u * u * t * A.y + 3 * u * t * t * B.y + t * t * t * B.y,
    z: 0.12 + 0.42 * Math.sin(Math.PI * t),
  };
}

export function curvePointRaw(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  t: number,
  dir: 1 | -1 = bx >= ax ? 1 : -1
): Point3D {
  const span = Math.max(60, Math.abs(bx - ax) / 2);
  const u = 1 - t;
  return {
    x:
      u * u * u * ax +
      3 * u * u * t * (ax + dir * span) +
      3 * u * t * t * (bx - dir * span) +
      t * t * t * bx,
    y: u * u * u * ay + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * by,
    z: 0.16 + 0.42 * Math.sin(Math.PI * t),
  };
}

export class VfxSystem {
  packets: EdgeParticle[] = [];
  sparks: SparkParticle[] = [];
  rings: RingEffect[] = [];

  addRing(x: number, y: number): void {
    this.rings.push({ x, y, r: 20, l: 1 });
  }

  confetti(): void {
    const palette = ['#34d399', '#7dd3fc', '#fbbf24', '#a78bfa', '#fb7185'];
    for (let i = 0; i < 140; i++) {
      this.sparks.push({
        x: BOARD_W / 2,
        y: BOARD_H / 2,
        vx: (Math.random() - 0.5) * 700,
        vy: -200 - Math.random() * 500,
        l: 1,
        c: palette[i % palette.length],
      });
    }
  }

  step(game: Game, dt: number): void {
    for (const e of game.E) {
      if (e.f > 0 && this.packets.length < PACKET_LIMIT && Math.random() < Math.min(0.085, e.f / 50000)) {
        this.packets.push({ e, t: 0, v: 0.75 + Math.random() * 0.35 });
      }
    }
    for (const p of this.packets) {
      p.t += p.v * dt;
    }
    this.packets = this.packets.filter(p => p.t < 1);

    for (const n of game.N) {
      if (n.r < 0.98 && this.sparks.length < 320 && Math.random() < (1 - n.r) * 0.5) {
        this.sparks.push({
          x: n.x + (Math.random() - 0.5) * 50,
          y: n.y + 30,
          vx: (Math.random() - 0.5) * 40,
          vy: -30 - Math.random() * 40,
          l: 1,
          c: '#fb7185',
          dk: 1.4,
        });
      }
    }

    for (const s of this.sparks) {
      s.vy += 260 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.l -= dt * (s.dk ?? 0.6);
    }
    this.sparks = this.sparks.filter(s => s.l > 0);

    for (const r of this.rings) {
      r.r += 170 * dt;
      r.l -= dt * 1.7;
    }
    this.rings = this.rings.filter(r => r.l > 0);
  }
}
