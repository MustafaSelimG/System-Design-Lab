/** Shared telemetry types between the game frame and the 3D room host. */

export interface GameTelemetry {
  connected: boolean;
  run: boolean;
  rps: number;
  succ: number;
  nodes: number;
  edges: number;
  stageIndex: number;
  stageTitle: string;
  lives: number;
  won: boolean;
  /** Pointer inside the game screen, normalized to -1..1. */
  pointerX: number;
  pointerY: number;
  /** Host performance.now() timestamp of the last pointer movement inside the game. */
  pointerAt: number;
}

export function defaultTelemetry(): GameTelemetry {
  return {
    connected: false,
    run: false,
    rps: 0,
    succ: 1,
    nodes: 0,
    edges: 0,
    stageIndex: 0,
    stageTitle: '',
    lives: 3,
    won: false,
    pointerX: 0,
    pointerY: 0,
    pointerAt: -10000,
  };
}

export type GameMessage =
  | {
      source: 'viber-game';
      type: 'state';
      payload: {
        run: boolean;
        rps: number;
        succ: number;
        nodes: number;
        edges: number;
        stageIndex: number;
        stageTitle: string;
        lives: number;
        won: boolean;
      };
    }
  | { source: 'viber-game'; type: 'pointer'; nx: number; ny: number }
  | { source: 'viber-game'; type: 'event'; name: string }
  | { source: 'viber-game'; type: 'ready' }
  | { source: 'viber-game'; type: 'toggle-focus' };
