import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  Download,
  EyeOff,
  Link2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { MISSIONS } from '../config/missions';
import { AdminGameSummary, gameService } from '../services/gameService';

interface AdminPanelProps {
  onExit: () => void;
}

const MISSION_TITLES: Record<string, string> = Object.fromEntries(
  MISSIONS.map((m) => [m.id, m.title])
);

function formatElapsed(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return `${hours}h ${remMins}m`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return `${days}d ${remHours}h`;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onExit }) => {
  const [password, setPassword] = useState<string>(() => {
    try {
      return sessionStorage.getItem('alibi_admin_pw') || '';
    } catch {
      return '';
    }
  });
  const [unlocked, setUnlocked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [games, setGames] = useState<AdminGameSummary[]>([]);
  const [generatedAt, setGeneratedAt] = useState<number | null>(null);
  const [expandedGameId, setExpandedGameId] = useState<string | null>(null);
  const [manageGameId, setManageGameId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionBusyUid, setActionBusyUid] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadGames = async (pw: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await gameService.fetchAdminGames(pw);
      setGames(res.games);
      setGeneratedAt(res.generatedAt);
      setUnlocked(true);
      try {
        sessionStorage.setItem('alibi_admin_pw', pw);
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      setUnlocked(false);
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Enter your admin password.');
      return;
    }
    await loadGames(password.trim());
  };

  const handleLock = () => {
    try {
      sessionStorage.removeItem('alibi_admin_pw');
    } catch {
      // ignore
    }
    setPassword('');
    setUnlocked(false);
    setGames([]);
  };

  const handleExportDownload = async (game: AdminGameSummary) => {
    setExportingId(game.gameId);
    setError(null);
    try {
      const payload = await gameService.exportAdminGame(password.trim(), game.gameId);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `alibi-gemini-export-${game.gameId}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportingId(null);
    }
  };

  const handleExportCopy = async (game: AdminGameSummary) => {
    setExportingId(game.gameId);
    setError(null);
    try {
      const payload = await gameService.exportAdminGame(password.trim(), game.gameId);
      await navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
      setCopiedId(game.gameId);
      setTimeout(() => setCopiedId(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Copy failed.');
    } finally {
      setExportingId(null);
    }
  };

  const handleRemovePlayer = async (
    game: AdminGameSummary,
    targetUid: string,
    displayName: string
  ) => {
    const isLobby = game.phase === 'LOBBY';
    const ok = window.confirm(
      isLobby
        ? `Remove "${displayName}" from "${game.title}" lobby? (Duplicate seat will be deleted and scaling updated.)`
        : `Mark "${displayName}" as AFK_REMOVED in active game "${game.title}"?`
    );
    if (!ok) return;
    setActionBusyUid(targetUid);
    setError(null);
    setActionNotice(null);
    try {
      const res = await gameService.adminRemovePlayer(password.trim(), game.gameId, targetUid);
      setActionNotice(
        res.mode === 'deleted'
          ? `Removed "${displayName}" from "${game.title}".`
          : `Marked "${displayName}" as AFK_REMOVED in "${game.title}".`
      );
      await loadGames(password.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove player.');
    } finally {
      setActionBusyUid(null);
    }
  };

  const handleSetHost = async (
    game: AdminGameSummary,
    hostUid: string,
    displayName: string
  ) => {
    setActionBusyUid(hostUid);
    setError(null);
    setActionNotice(null);
    try {
      await gameService.adminSetHost(password.trim(), game.gameId, hostUid);
      setActionNotice(`Set "${displayName}" as the Host / Organiser for "${game.title}".`);
      await loadGames(password.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update host.');
    } finally {
      setActionBusyUid(null);
    }
  };

  const handlePlayerTransferLink = async (
    game: AdminGameSummary,
    targetUid: string,
    displayName: string
  ) => {
    setActionBusyUid(targetUid);
    setError(null);
    setActionNotice(null);
    try {
      const res = await gameService.adminCreateTransferForPlayer(
        password.trim(),
        game.gameId,
        targetUid
      );
      await navigator.clipboard?.writeText(res.url).catch(() => undefined);
      setActionNotice(
        `Copied 1-time transfer link for "${displayName}" (valid 24h): ${res.url}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create transfer link.');
    } finally {
      setActionBusyUid(null);
    }
  };

  const handleUnlockPin = async (
    game: AdminGameSummary,
    targetUid: string,
    displayName: string,
    resetPin = false
  ) => {
    if (resetPin) {
      const ok = window.confirm(
        `Reset ${displayName}'s 4-digit PIN? For the next 30 minutes they can rejoin by name and choose a new PIN — send them the game code now.`
      );
      if (!ok) return;
    }
    setActionBusyUid(targetUid);
    setError(null);
    setActionNotice(null);
    try {
      await gameService.adminUnlockPin(password.trim(), game.gameId, targetUid, resetPin);
      setActionNotice(
        resetPin
          ? `Reset PIN to unset for "${displayName}" in "${game.title}".`
          : `Unlocked PIN lockout for "${displayName}" in "${game.title}".`
      );
      await loadGames(password.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update PIN.');
    } finally {
      setActionBusyUid(null);
    }
  };

  const handleCloseGame = async (game: AdminGameSummary, deleteGame = false) => {
    const ok = window.confirm(
      deleteGame
        ? `Permanently DELETE "${game.title}" (${game.gameId}) and all its logs? This cannot be undone.`
        : `Close "${game.title}"? It will move to Completed (DEBRIEF) and stay exportable for Gemini.`
    );
    if (!ok) return;
    setExportingId(game.gameId);
    setError(null);
    setActionNotice(null);
    try {
      const res = await gameService.adminCloseGame(password.trim(), game.gameId, deleteGame);
      setActionNotice(
        res.mode === 'deleted'
          ? `Deleted "${game.title}" (${game.gameId}).`
          : `Closed "${game.title}" — moved to Completed (still exportable for Gemini).`
      );
      await loadGames(password.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close game.');
    } finally {
      setExportingId(null);
    }
  };

  const activeGames = games.filter((g) => g.phase !== 'DEBRIEF');
  const finishedGames = games.filter((g) => g.phase === 'DEBRIEF');
  const totalPlayers = games.reduce((sum, g) => sum + g.playerCount, 0);

  return (
    <div className="min-h-screen bg-bg text-ink theme-canvas px-4 py-6">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-accent-2" />
            <div>
              <h1 className="font-display text-lg font-bold leading-tight">Alibi Admin Console</h1>
              <p className="text-[11px] font-mono text-ink-muted">
                Read-only • Spoiler-free for host
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unlocked && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => loadGames(password.trim())}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-mono hover:bg-surface-alt disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleLock}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-mono text-ink-muted hover:text-ink"
                >
                  Lock
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-mono text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to App
            </button>
          </div>
        </div>

        {!unlocked ? (
          <form
            onSubmit={handleUnlock}
            className="rounded-xl border border-border bg-surface p-5 space-y-4 max-w-md mx-auto mt-8"
          >
            <div className="flex items-center gap-2 text-accent-2">
              <Lock className="w-4 h-4" />
              <span className="font-mono text-xs uppercase tracking-wider font-bold">
                Admin Authentication
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              Enter the <code className="font-mono text-ink">ADMIN_PASSWORD</code> configured on
              your Oracle server. Traitor / hidden identities stay completely hidden from you here.
            </p>
            <input
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Admin password"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm text-ink"
            />
            {error && <div className="text-xs text-danger font-medium">{error}</div>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-accent text-white py-2.5 px-4 text-sm font-semibold disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Unlock Admin Dashboard'}
            </button>
          </form>
        ) : (
          <>
            <div className="rounded-xl border border-accent-2/50 bg-surface px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
              <EyeOff className="w-4 h-4 text-accent-2 shrink-0 mt-0.5" />
              <div className="text-ink-muted">
                <strong className="text-ink">Blind Host Protection Active:</strong> Hidden roles,
                traitors, and sabotages are never displayed on this page. When you export a game
                for Gemini, secret telemetry is sealed in Base64 so you won&apos;t accidentally see
                spoilers while Gemini can still analyze full balance and gameplay.
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-danger/50 bg-danger/10 p-3 text-xs text-danger">
                {error}
              </div>
            )}

            {actionNotice && (
              <div className="rounded-lg border border-success/50 bg-surface p-3 text-xs text-success break-all">
                {actionNotice}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-border bg-surface p-3 text-center">
                <div className="font-display text-xl font-bold text-accent-2">
                  {activeGames.length}
                </div>
                <div className="text-[11px] font-mono uppercase text-ink-muted">Active Games</div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3 text-center">
                <div className="font-display text-xl font-bold">{finishedGames.length}</div>
                <div className="text-[11px] font-mono uppercase text-ink-muted">Completed</div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3 text-center">
                <div className="font-display text-xl font-bold">{totalPlayers}</div>
                <div className="text-[11px] font-mono uppercase text-ink-muted">Total Seats</div>
              </div>
            </div>

            {games.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-ink-muted">
                No games found in Firebase yet.
              </div>
            ) : (
              <div className="space-y-3">
                {games.map((game) => {
                  const isExpanded = expandedGameId === game.gameId;
                  const isManaging = manageGameId === game.gameId;
                  const isFinished = game.phase === 'DEBRIEF';
                  return (
                    <div
                      key={game.gameId}
                      className="rounded-xl border border-border bg-surface p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="font-display text-base font-bold">{game.title}</h2>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase font-bold ${
                                isFinished
                                  ? 'bg-surface-alt text-ink-muted'
                                  : 'bg-accent/20 text-accent'
                              }`}
                            >
                              {game.phase}
                            </span>
                            {game.paused && (
                              <span className="rounded px-1.5 py-0.5 text-[10px] font-mono uppercase bg-accent-2/20 text-accent-2">
                                PAUSED
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-ink-muted mt-0.5">
                            {game.theme.toUpperCase()} • {game.preset} • Day {game.day} • Danger{' '}
                            {game.dangerMeter}%
                          </div>
                        </div>

                        <div className="text-right text-xs font-mono text-ink-muted">
                          <div className="inline-flex items-center gap-1 text-accent-2 font-semibold">
                            <Clock className="w-3.5 h-3.5" />
                            {formatElapsed(game.elapsedMs)}
                          </div>
                          <div className="text-[10px]">
                            Started {new Date(game.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        {game.roomCode && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-accent-2/50 bg-bg px-2.5 py-1.5 text-xs">
                            <span className="font-mono">
                              <span className="text-ink-muted">3-Word Code: </span>
                              <strong className="text-accent-2">{game.roomCode}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(game.roomCode!).catch(() => undefined);
                                setActionNotice(`Copied 3-word code: ${game.roomCode}`);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted hover:text-ink"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-ink-muted">
                          <Users className="w-3.5 h-3.5" />
                          Participants ({game.activeCount}/{game.playerCount} active)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {game.players.map((p) => {
                            const isHost =
                              game.hostUid === p.uid ||
                              Boolean(game.organiserUids?.includes(p.uid));
                            return (
                              <span
                                key={p.uid}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
                                  p.status === 'ELIMINATED' || p.status === 'AFK_REMOVED'
                                    ? 'border-border bg-bg text-ink-muted line-through opacity-75'
                                    : p.status === 'COMPROMISED'
                                    ? 'border-accent-2/60 bg-surface-alt text-accent-2'
                                    : 'border-border bg-bg text-ink'
                                }`}
                              >
                                {p.displayName}
                                {isHost && (
                                  <span className="text-[9px] font-mono uppercase text-accent-2 font-bold">
                                    HOST
                                  </span>
                                )}
                                {p.busyToday ? ' (Busy)' : ''}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border">
                        <button
                          type="button"
                          onClick={() =>
                            setManageGameId(isManaging ? null : game.gameId)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-accent-2/60 bg-surface-alt px-2.5 py-1.5 text-xs font-semibold text-accent-2 hover:opacity-90"
                        >
                          <Users className="w-3.5 h-3.5" />
                          {isManaging ? 'Hide Player Controls' : 'Manage Players'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedGameId(isExpanded ? null : game.gameId)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          Game & Mission Log ({game.missionLog.length}d)
                        </button>

                        <button
                          type="button"
                          disabled={exportingId === game.gameId}
                          onClick={() => handleExportDownload(game)}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent text-white px-2.5 py-1.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {exportingId === game.gameId ? 'Exporting...' : 'Export for Gemini (.json)'}
                        </button>

                        <button
                          type="button"
                          disabled={exportingId === game.gameId}
                          onClick={() => handleExportCopy(game)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt disabled:opacity-50"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === game.gameId ? 'Copied!' : 'Copy JSON'}
                        </button>

                        {!isFinished && (
                          <button
                            type="button"
                            disabled={exportingId === game.gameId}
                            onClick={() => handleCloseGame(game, false)}
                            className="inline-flex items-center gap-1 rounded-lg border border-danger/60 bg-danger/10 px-2.5 py-1.5 text-xs font-semibold text-danger hover:opacity-90 disabled:opacity-50"
                          >
                            Close Game
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={exportingId === game.gameId}
                          onClick={() => handleCloseGame(game, true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-danger hover:border-danger/60 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>

                      {isManaging && (
                        <div className="rounded-lg border border-border bg-bg p-3 space-y-2 text-xs">
                          <div className="text-[11px] font-mono uppercase text-accent-2">
                            Player Controls (Spoiler-Free)
                          </div>
                          <div className="space-y-1.5">
                            {game.players.map((p) => {
                              const isHost =
                                game.hostUid === p.uid ||
                                Boolean(game.organiserUids?.includes(p.uid));
                              const busy = actionBusyUid === p.uid;
                              return (
                                <div
                                  key={p.uid}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-surface px-2.5 py-2"
                                >
                                  <div>
                                    <span className="font-semibold text-ink">
                                      {p.displayName}
                                    </span>{' '}
                                    {isHost && (
                                      <span className="text-[10px] font-mono uppercase text-accent-2 font-bold">
                                        [HOST]
                                      </span>
                                    )}
                                    <div className="text-[10px] font-mono text-ink-muted">
                                      {p.status} • uid: {p.uid.slice(0, 8)}…
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {!isHost && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleSetHost(game, p.uid, p.displayName)}
                                        className="inline-flex items-center gap-1 rounded border border-border bg-bg px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface-alt disabled:opacity-50"
                                      >
                                        <Crown className="w-3 h-3 text-accent-2" />
                                        Make Host
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handlePlayerTransferLink(game, p.uid, p.displayName)
                                      }
                                      className="inline-flex items-center gap-1 rounded border border-border bg-bg px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface-alt disabled:opacity-50"
                                    >
                                      <Link2 className="w-3 h-3" />
                                      Transfer Link
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleUnlockPin(game, p.uid, p.displayName, false)}
                                      className="inline-flex items-center gap-1 rounded border border-border bg-bg px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface-alt disabled:opacity-50"
                                    >
                                      <Unlock className="w-3 h-3" />
                                      Unlock PIN
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleUnlockPin(game, p.uid, p.displayName, true)}
                                      className="inline-flex items-center gap-1 rounded border border-accent-2/60 bg-bg px-2 py-1 text-[11px] font-medium text-accent-2 hover:bg-surface-alt disabled:opacity-50"
                                    >
                                      <RefreshCw className="w-3 h-3" />
                                      Reset PIN
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleRemovePlayer(game, p.uid, p.displayName)
                                      }
                                      className="inline-flex items-center gap-1 rounded border border-danger/60 bg-danger/10 px-2 py-1 text-[11px] font-medium text-danger hover:opacity-90 disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      {game.phase === 'LOBBY' ? 'Remove' : 'Mark AFK'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {isExpanded && (
                        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5 text-xs">
                          <div className="font-mono text-[10px] text-ink-muted">
                            Game ID: {game.gameId}
                          </div>

                          {game.currentSquads.length > 0 && !isFinished && (
                            <div className="space-y-1">
                              <div className="font-mono text-[11px] uppercase text-accent-2">
                                Active Squads (Day {game.day})
                              </div>
                              {game.currentSquads.map((sq) => (
                                <div key={sq.squadId} className="text-ink-muted">
                                  <strong className="text-ink">
                                    {MISSION_TITLES[sq.missionId] || sq.missionId}
                                  </strong>
                                  : {sq.memberNames.join(', ')}
                                </div>
                              ))}
                            </div>
                          )}

                          {game.missionLog.length === 0 ? (
                            <div className="text-ink-muted">
                              No completed days logged yet.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="font-mono text-[11px] uppercase text-accent-2">
                                Completed Day Log
                              </div>
                              {game.missionLog.map((d) => (
                                <div
                                  key={d.day}
                                  className="rounded border border-border bg-surface p-2.5 space-y-1"
                                >
                                  <div className="flex items-center justify-between font-mono text-[11px]">
                                    <span className="font-bold text-ink">Day {d.day}</span>
                                    {d.dangerMeterAfter !== null && (
                                      <span className="text-ink-muted">
                                        Danger: {d.dangerMeterAfter}%
                                      </span>
                                    )}
                                  </div>
                                  {d.activeEventId && (
                                    <div className="text-[11px] text-accent-2">
                                      Event: {d.activeEventId.replace(/_/g, ' ')}
                                    </div>
                                  )}
                                  {d.squads.map((sq) => (
                                    <div key={sq.squadId} className="text-[11px] text-ink-muted">
                                      •{' '}
                                      <strong className="text-ink">
                                        {MISSION_TITLES[sq.missionId] || sq.missionId}
                                      </strong>{' '}
                                      ({sq.memberNames.join(', ')}) →{' '}
                                      <span
                                        className={
                                          sq.outcome === 'SABOTAGED'
                                            ? 'text-danger font-semibold'
                                            : 'text-success font-semibold'
                                        }
                                      >
                                        {sq.outcome}
                                      </span>
                                    </div>
                                  ))}
                                  {d.eliminatedName && (
                                    <div className="text-[11px] text-ink-muted">
                                      Voted out: <strong className="text-ink">{d.eliminatedName}</strong>
                                    </div>
                                  )}
                                  {d.nightHitNames.length > 0 && (
                                    <div className="text-[11px] text-ink-muted">
                                      Night exit: <strong className="text-ink">{d.nightHitNames.join(', ')}</strong>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {generatedAt && (
              <div className="text-center text-[10px] font-mono text-ink-muted">
                Last synced: {new Date(generatedAt).toLocaleTimeString()}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
