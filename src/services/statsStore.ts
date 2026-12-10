import type { FactionId, ThemeId } from '../types/game';

export interface CompletedGameRecord {
  gameId: string;
  title: string;
  theme: ThemeId;
  endedAt: number;
  days: number;
  playerCount: number;
  winner: FactionId | null;
  winReason: string | null;
  participants: Array<{
    displayName: string;
    faction: FactionId;
    won: boolean;
  }>;
}

export interface PlayerWinStats {
  displayName: string;
  gamesPlayed: number;
  wins: number;
  loyalWins: number;
  hiddenWins: number;
  winRate: number; // 0..100 integer
  handicap: 'NONE' | 'HIGH_WIN_HANDICAP' | 'UNDERDOG_BOOST';
}

interface StatsSnapshot {
  games: CompletedGameRecord[];
}

const STATS_KEY = 'alibi_group_stats_v1';

function readStore(): StatsSnapshot {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StatsSnapshot;
      if (Array.isArray(parsed.games)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return { games: [] };
}

function writeStore(snap: StatsSnapshot): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(snap));
  } catch {
    // ignore quota errors
  }
}

export function recordCompletedGame(record: CompletedGameRecord): void {
  const snap = readStore();
  if (snap.games.some((g) => g.gameId === record.gameId)) return;
  snap.games = [record, ...snap.games].slice(0, 50);
  writeStore(snap);
}

export function getCompletedGames(): CompletedGameRecord[] {
  return readStore().games;
}

export function getPlayerWinStats(): PlayerWinStats[] {
  const games = readStore().games;
  const map = new Map<
    string,
    { displayName: string; gamesPlayed: number; wins: number; loyalWins: number; hiddenWins: number }
  >();

  for (const g of games) {
    for (const p of g.participants) {
      const key = p.displayName.trim().toLowerCase();
      if (!key) continue;
      const cur = map.get(key) ?? {
        displayName: p.displayName.trim(),
        gamesPlayed: 0,
        wins: 0,
        loyalWins: 0,
        hiddenWins: 0,
      };
      cur.gamesPlayed += 1;
      if (p.won) {
        cur.wins += 1;
        if (p.faction === 'LOYAL') cur.loyalWins += 1;
        if (p.faction === 'HIDDEN') cur.hiddenWins += 1;
      }
      map.set(key, cur);
    }
  }

  return Array.from(map.values())
    .map((entry) => {
      const winRate = entry.gamesPlayed > 0 ? Math.round((entry.wins / entry.gamesPlayed) * 100) : 0;
      let handicap: PlayerWinStats['handicap'] = 'NONE';
      if (entry.gamesPlayed >= 2 && winRate >= 60) handicap = 'HIGH_WIN_HANDICAP';
      else if (entry.gamesPlayed >= 2 && winRate <= 35) handicap = 'UNDERDOG_BOOST';
      return { ...entry, winRate, handicap };
    })
    .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
}

export function getStartingCashForPlayer(displayName: string, handicapsEnabled: boolean): number {
  if (!handicapsEnabled) return 100;
  const key = displayName.trim().toLowerCase();
  const stat = getPlayerWinStats().find((s) => s.displayName.trim().toLowerCase() === key);
  if (!stat) return 100;
  if (stat.handicap === 'HIGH_WIN_HANDICAP') return 50;
  if (stat.handicap === 'UNDERDOG_BOOST') return 150;
  return 100;
}

const RECENT_PROMPTS_KEY = 'alibi_recent_day0_prompts_v1';

export function getRecentDay0Prompts(theme: ThemeId): string[] {
  try {
    const raw = localStorage.getItem(RECENT_PROMPTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<ThemeId, string[]>>;
      return Array.isArray(parsed[theme]) ? parsed[theme]! : [];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function recordDay0Prompts(theme: ThemeId, prompts: string[]): void {
  try {
    const raw = localStorage.getItem(RECENT_PROMPTS_KEY);
    const parsed: Partial<Record<ThemeId, string[]>> = raw ? JSON.parse(raw) : {};
    const existing = Array.isArray(parsed[theme]) ? parsed[theme]! : [];
    const merged = [...existing, ...prompts].slice(-12);
    parsed[theme] = merged;
    localStorage.setItem(RECENT_PROMPTS_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}
