// Hall of Fame: a finished game's group Gold score, posted by the host under a team name
// so other groups can try to beat it. Posting is opt-in: nothing is shared until the host
// posts, and the host can take it down again.

export const TEAM_NAME_MAX = 30;

export interface HallEntry {
  gameId: string;
  teamName: string;
  players: string[];
  /** Boards are split by team size, so only groups of the same size are compared */
  playerCount: number;
  /** The team board ranks by this */
  totalGold: number;
  goldPerPlayer: number;
  /** Each player's own Gold, for the individual board */
  scores: Array<{ name: string; gold: number }>;
  days: number;
  winner: 'LOYAL' | 'HIDDEN' | null;
  theme: string;
  postedAt: number;
}

/** Trim, drop control characters and squash spaces; null if too short or too long. */
export function cleanTeamName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > TEAM_NAME_MAX) return null;
  return name;
}

/** Everyone's Gold at the end, the eliminated included: they earned it too. */
export function buildHallEntry(gameId: string, game: any, teamName: string, now = Date.now()): HallEntry {
  const players = Object.values<any>(game?.public?.players || {});
  const totalGold = players.reduce((sum, p) => sum + Math.max(0, Number(p?.dirtyCash) || 0), 0);
  const playerCount = players.length;
  return {
    gameId,
    teamName,
    players: players.map((p) => String(p?.displayName || 'Player')).sort((a, b) => a.localeCompare(b)),
    scores: players
      .map((p) => ({ name: String(p?.displayName || 'Player'), gold: Math.max(0, Number(p?.dirtyCash) || 0) }))
      .sort((a, b) => b.gold - a.gold),
    playerCount,
    totalGold,
    goldPerPlayer: playerCount ? Math.round(totalGold / playerCount) : 0,
    days: Number(game?.public?.day || 1),
    winner: game?.public?.winner === 'LOYAL' || game?.public?.winner === 'HIDDEN' ? game.public.winner : null,
    theme: String(game?.config?.theme || 'mafia'),
    postedAt: now,
  };
}
