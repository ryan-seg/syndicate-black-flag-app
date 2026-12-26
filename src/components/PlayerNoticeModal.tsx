import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { compromisedPenaltyOn, extraOptionOn } from '../services/options';
import { buildPlayerNotices } from '../services/playerNotices';
import { GameBundle } from '../types/game';

/**
 * Explains anything that happened to this player (injured, healed, voted out...) the next time
 * they open the app, whatever the time. It stays until they tap "Got it", and is hidden while
 * Cover ID is on so nobody looking over their shoulder sees it.
 */
export const PlayerNoticeModal: React.FC<{ bundle: GameBundle; coverIdActive: boolean }> = ({
  bundle,
  coverIdActive,
}) => {
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const me = pub.players[myUid];

  const notices = useMemo(
    () =>
      buildPlayerNotices({
        notices: secret?.notices,
        me,
        copy,
        totalPlayers: Object.keys(pub.players).length,
        heldBack: compromisedPenaltyOn(config),
        hauntingOn: extraOptionOn(config, pub.phase, 'ghostHaunting'),
      }),
    [secret?.notices, me, copy, pub.players, pub.phase, config]
  );
  const current = notices.find((n) => !dismissed.has(n.id));
  if (!current || coverIdActive || pub.phase === 'LOBBY') return null;

  const dismiss = () => {
    setDismissed((d) => new Set(d).add(current.id));
    gameService.dismissNotice(pub.gameId, current.id).catch(() => undefined);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="w-5 h-5 text-accent-2 shrink-0" />
          <h3 className="font-display text-base font-bold">{current.title}</h3>
        </div>
        <p className="text-sm text-ink">{current.why}</p>
        {current.points.length > 0 && (
          <div>
            <div className="text-[11px] font-mono uppercase text-accent-2 mb-1">What this means</div>
            <ul className="list-disc pl-5 space-y-1 text-xs text-ink-muted">
              {current.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="w-full rounded-lg bg-accent text-white py-2 text-sm font-semibold"
        >
          Got it
        </button>
      </div>
    </div>
  );
};
