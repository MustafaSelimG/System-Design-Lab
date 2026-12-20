export type BadgeTier = 'bronze' | 'silver' | 'gold';

export interface BadgeDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  tier: BadgeTier;
}

export interface ProfileState {
  solvedCases: string[];
  cleanSolves: string[];
  badges: string[];
}

export const BADGE_COOKIE = 'viber27_profile';
const PROFILE_SESSION_KEY = 'viber27.profile.v1';

export const BADGES: BadgeDef[] = [
  {
    id: 'first-solve',
    name: 'First Architecture',
    icon: '🚀',
    description: 'Complete your first case or campaign stage.',
    tier: 'bronze',
  },
  {
    id: 'no-blueprint',
    name: 'Pure Architect',
    icon: '🧠',
    description: 'Win a case without revealing the solution blueprint.',
    tier: 'silver',
  },
  {
    id: 'cache-master',
    name: 'Cache & Queue Pro',
    icon: '⚡',
    description: 'Solve Campaign Stage 2 (Read surge) or Stage 5 (Write spike).',
    tier: 'bronze',
  },
  {
    id: 'resilience-shield',
    name: 'Resilience Guardian',
    icon: '🛡️',
    description: 'Solve Campaign Stage 7 (Circuit Breaker) or Payments.',
    tier: 'silver',
  },
  {
    id: 'million-rps',
    name: '1M RPS Legend',
    icon: '👑',
    description: 'Conquer the final 1,000,000 RPS Campaign stage.',
    tier: 'gold',
  },
  {
    id: 'case-explorer-3',
    name: 'Systems Explorer',
    icon: '🧭',
    description: 'Solve 3 different cases or stages.',
    tier: 'bronze',
  },
  {
    id: 'case-master-8',
    name: 'Principal Engineer',
    icon: '🏛️',
    description: 'Solve 8 different cases or stages.',
    tier: 'silver',
  },
  {
    id: 'clean-streak-5',
    name: 'Zero-Spoiler Master',
    icon: '💎',
    description: 'Solve 5 cases without revealing any blueprint.',
    tier: 'gold',
  },
];

export function evaluateEarnedBadges(state: Pick<ProfileState, 'solvedCases' | 'cleanSolves'>): string[] {
  const solved = new Set(state.solvedCases);
  const clean = new Set(state.cleanSolves);
  const earned: string[] = [];

  if (solved.size >= 1) earned.push('first-solve');
  if (clean.size >= 1) earned.push('no-blueprint');
  if (solved.has('campaign-1') || solved.has('campaign-4')) earned.push('cache-master');
  if (solved.has('campaign-6') || solved.has('payments')) earned.push('resilience-shield');
  if (solved.has('campaign-7')) earned.push('million-rps');
  if (solved.size >= 3) earned.push('case-explorer-3');
  if (solved.size >= 8) earned.push('case-master-8');
  if (clean.size >= 5) earned.push('clean-streak-5');

  return earned;
}

export function architectRank(badgeCount: number, solvedCount: number): string {
  if (badgeCount >= 7 || solvedCount >= 15) return 'Distinguished Architect';
  if (badgeCount >= 5 || solvedCount >= 8) return 'Principal Engineer';
  if (badgeCount >= 3 || solvedCount >= 4) return 'Senior Systems Engineer';
  if (solvedCount >= 1) return 'Systems Builder';
  return 'Apprentice Architect';
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const prefix = `${encodeURIComponent(name)}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

function parseProfile(raw: string | null): Partial<ProfileState> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ProfileState>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function loadProfileState(legacySolved: string[] = []): ProfileState {
  const fromCookie = parseProfile(readCookie(BADGE_COOKIE));
  let fromSession: Partial<ProfileState> | null = null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      fromSession = parseProfile(sessionStorage.getItem(PROFILE_SESSION_KEY));
    }
  } catch {
    // Ignore storage errors
  }

  const solvedSet = new Set<string>([
    ...legacySolved,
    ...(Array.isArray(fromCookie?.solvedCases) ? fromCookie.solvedCases : []),
    ...(Array.isArray(fromSession?.solvedCases) ? fromSession.solvedCases : []),
  ]);
  const cleanSet = new Set<string>([
    ...(Array.isArray(fromCookie?.cleanSolves) ? fromCookie.cleanSolves : []),
    ...(Array.isArray(fromSession?.cleanSolves) ? fromSession.cleanSolves : []),
  ]);

  const solvedCases = [...solvedSet];
  const cleanSolves = [...cleanSet];
  const badges = evaluateEarnedBadges({ solvedCases, cleanSolves });

  return { solvedCases, cleanSolves, badges };
}

export function saveProfileState(state: ProfileState): void {
  const payload = JSON.stringify(state);
  writeCookie(BADGE_COOKIE, payload);
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PROFILE_SESSION_KEY, payload);
    }
  } catch {
    // Ignore storage errors
  }
}

export function recordCaseCompletion(
  current: ProfileState,
  caseKey: string,
  usedBlueprint: boolean
): { next: ProfileState; newlyEarned: BadgeDef[] } {
  const solvedCases = current.solvedCases.includes(caseKey)
    ? [...current.solvedCases]
    : [...current.solvedCases, caseKey];
  const cleanSolves =
    !usedBlueprint && !current.cleanSolves.includes(caseKey)
      ? [...current.cleanSolves, caseKey]
      : [...current.cleanSolves];

  const prevBadges = new Set(current.badges);
  const badges = evaluateEarnedBadges({ solvedCases, cleanSolves });
  const next: ProfileState = { solvedCases, cleanSolves, badges };
  saveProfileState(next);

  const newlyEarned = BADGES.filter(b => badges.includes(b.id) && !prevBadges.has(b.id));
  return { next, newlyEarned };
}
