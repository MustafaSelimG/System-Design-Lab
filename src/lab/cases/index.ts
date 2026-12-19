import type { CaseDef } from '../types.ts';
import { economyCase } from './economy.ts';
import { engineCase } from './engine.ts';
import { netcodeCase } from './netcode.ts';

export const CASES: CaseDef[] = [netcodeCase, economyCase, engineCase];

export function getCase(id: string): CaseDef | undefined {
  return CASES.find(c => c.id === id);
}
