import React, { useEffect, useState } from 'react';
import { Binoculars, UserCheck } from 'lucide-react';
import { MISSIONS } from '../config/missions';
import { normalizePreset, resolveGameRules } from '../config/gameSetup';
import { isV11 } from '../config/unlocks';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

const inPlay = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';

/** Does tomorrow's mission have Observers (4–5 or 7 players, or 6 with Watchtower), so the draft matters? */
export function draftMatters(bundle: GameBundle): boolean {
  const { public: pub, config } = bundle;
  // Rules v11: a leader picks the team in public instead
  if (config.missionSquad !== true || isV11(config)) return false;
  const n = Object.values(pub.players).filter((p) => inPlay(p.status)).length;
  const lastDay = Number(config.scaling?.targetDays || 5);
  return (n === 4 || n === 5 || n === 7 || (n === 6 && config.scaling?.dailySquads === 1)) && Number(pub.day || 0) >= 1 && Number(pub.day) < lastDay;
}

/** Observers: watch today's squad, make the Watchtower call, and play along with the prompt. */
export const ObserverCard: React.FC<{ bundle: GameBundle; coverIdActive: boolean }> = ({ bundle, coverIdActive }) => {
  const { public: pub, config, myUid } = bundle;
  const ballotPrize =
    Number(config.rulesVersion || 1) >= 9 &&
    resolveGameRules(normalizePreset(config.preset), Object.keys(pub.players).length, { rulesVersion: config.rulesVersion })
      .missionRewardMode === 'direct_perks';
  const name = (u: string) => pub.players[u]?.displayName ?? 'Someone';
  const squads = pub.currentSquads || [];
  const mission = MISSIONS.find((m) => m.id === squads[0]?.missionId);
  const [call, setCall] = useState<'CLEAN' | 'DIRTY' | null>(null);
  const [aside, setAside] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    gameService.readMyMidday(pub.gameId, pub.day, myUid).then((m) => {
      setCall(m.call);
      setAside(m.aside);
      if (m.call) setSaved(m.call);
    });
  }, [pub.gameId, pub.day, myUid]);

  const lockIn = async () => {
    if (!call) return;
    setBusy(true);
    setError(null);
    try {
      await gameService.submitWatch(pub.gameId, pub.day, myUid, call, aside);
      setSaved(call);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Binoculars className="w-5 h-5 text-accent-2" />
        <h3 className="font-display text-lg font-bold">You're watching today (Observer)</h3>
      </div>
      <p className="text-sm text-ink-muted">
        On the mission:{' '}
        {squads.map((sq) => `${sq.memberUids.map(name).join(', ')}`).join(' · ') || 'nobody'}. You can't sabotage
        today, so if anything goes wrong, it wasn't you.
      </p>

      <div className="space-y-1.5">
        <div className="text-sm font-semibold">How will it go? Make your prediction (Watchtower)</div>
        <div className="grid grid-cols-2 gap-2">
          {(['CLEAN', 'DIRTY'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCall(c)}
              className={`rounded-lg border py-2 text-sm font-semibold ${
                call === c ? 'border-accent-2 bg-surface-alt text-ink' : 'border-border bg-bg text-ink-muted'
              }`}
            >
              {c === 'CLEAN' ? 'Clean' : 'Sabotaged'}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-ink-muted">
          {ballotPrize
            ? 'A right call has a chance to win a double vote next time (Extra Ballot).'
            : 'Right calls earn 50 Gold.'}{' '}
          Everyone's call is shown with the results, so choose carefully.
        </p>
      </div>

      {mission && !coverIdActive && (
        <label className="block text-sm">
          <span className="font-semibold">Play along (optional): {mission.title}</span>
          <span className="block text-xs text-ink-muted mb-1">{mission.brief}</span>
          <input
            value={aside}
            maxLength={100}
            onChange={(e) => setAside(e.target.value)}
            placeholder="Your answer, just for fun"
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
          />
        </label>
      )}

      <button
        type="button"
        disabled={!call || busy}
        onClick={lockIn}
        className="w-full rounded-lg bg-accent text-bg font-semibold py-2.5 text-sm disabled:opacity-50"
      >
        {saved ? 'Update my call' : 'Lock in my call'}
      </button>
      {saved && (
        <p className="text-xs text-success">
          Your call is in: {saved === 'CLEAN' ? 'clean' : 'sabotaged'}. You can change it until the mission closes.
        </p>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
};

/** Everyone: pick one player to be tested on tomorrow's mission. */
export const DraftCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, myUid } = bundle;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    gameService.readMyMidday(pub.gameId, pub.day, myUid).then((m) => setDraft(m.draft));
  }, [pub.gameId, pub.day, myUid]);

  const others = Object.values(pub.players).filter((p) => p.uid !== myUid && inPlay(p.status));
  const choose = async (uid: string) => {
    const next = uid || null;
    setDraft(next);
    setError(null);
    try {
      await gameService.submitDraft(pub.gameId, pub.day, myUid, next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that');
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
      <div className="flex items-center gap-2">
        <UserCheck className="w-5 h-5 text-accent-2" />
        <h3 className="font-display font-bold">Who should be tested tomorrow?</h3>
      </div>
      <p className="text-xs text-ink-muted">
        Pick one player you want on tomorrow's mission. The most-picked players get a place; the rest is
        down to chance. Your pick stays private.
      </p>
      <select
        value={draft ?? ''}
        onChange={(e) => choose(e.target.value)}
        className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
      >
        <option value="">No pick</option>
        {others.map((p) => (
          <option key={p.uid} value={p.uid}>
            {p.displayName}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
};
