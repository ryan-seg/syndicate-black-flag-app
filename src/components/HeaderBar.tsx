import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  BookOpen,
  Download,
  Flame,
  LogOut,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { THEMES } from '../config/themes';
import { GameBundle } from '../types/game';

interface HeaderBarProps {
  bundle: GameBundle;
  coverIdActive: boolean;
  onToggleCoverId: () => void;
  onOpenRules: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isInstalled: boolean;
  onOpenInstall: () => void;
  notificationsOn: boolean;
  onToggleNotifications: () => void;
  isDemoMode: boolean;
  onSwitchPerspective: (uid: string) => void;
  onLeaveGame: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  bundle,
  coverIdActive,
  onToggleCoverId,
  onOpenRules,
  soundEnabled,
  onToggleSound,
  isInstalled,
  onOpenInstall,
  notificationsOn,
  onToggleNotifications,
  isDemoMode,
  onSwitchPerspective,
  onLeaveGame,
}) => {
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const isHidden = secret?.faction === 'HIDDEN';
  const showRoleBadge = pub.phase !== 'LOBBY' && pub.phase !== 'DAY_0' && Boolean(secret);
  const effectiveHidden = isHidden && !coverIdActive;
  const effectiveNeutral = secret?.faction === 'NEUTRAL';
  const displayedRank = effectiveHidden
    ? copy.hiddenRank
    : effectiveNeutral
    ? copy.neutralFaction
    : copy.loyalRank;
  const [confirmExit, setConfirmExit] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur px-3 py-2.5">
      <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={isHidden ? onToggleCoverId : undefined}
          title={copy.brandTitle}
          className={`flex items-center gap-2 text-left rounded-lg px-1.5 py-1 transition min-w-0 ${
            isHidden ? 'hover:bg-surface active:scale-95 cursor-pointer' : 'cursor-default'
          }`}
        >
          <span className="relative w-9 h-9 rounded-lg overflow-visible flex items-center justify-center shrink-0">
            <span className="w-9 h-9 rounded-lg overflow-hidden flex items-center justify-center border border-border">
              <img src="./icons/alibi-192.png" alt="Alibi" className="w-9 h-9 object-cover" />
            </span>
            {showRoleBadge && (
              <span
                aria-hidden="true"
                className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border border-bg flex items-center justify-center shadow ${
                  effectiveHidden
                    ? 'bg-danger text-white'
                    : effectiveNeutral
                    ? 'bg-accent-2 text-bg'
                    : 'bg-success text-white'
                }`}
              >
                {effectiveHidden ? (
                  <Flame className="w-2.5 h-2.5" />
                ) : effectiveNeutral ? (
                  <Sparkles className="w-2.5 h-2.5" />
                ) : (
                  <Shield className="w-2.5 h-2.5" />
                )}
              </span>
            )}
          </span>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-tight flex items-center gap-1.5 truncate">
              <span className="truncate">{pub.title || copy.brandTitle}</span>
            </div>
            <div className="text-[11px] font-mono text-ink-muted truncate flex items-center gap-1">
              {pub.phase === 'LOBBY' ? (
                <span>Lobby Setup</span>
              ) : pub.phase === 'DEBRIEF' ? (
                <span>Final Debrief</span>
              ) : (
                <>
                  <span className="truncate">
                    Day {pub.day} • {pub.players[myUid]?.displayName ?? 'Player'}
                  </span>
                  {showRoleBadge && (
                    <span
                      className={`font-semibold shrink-0 ${
                        effectiveHidden
                          ? 'text-danger'
                          : effectiveNeutral
                          ? 'text-accent-2'
                          : 'text-success'
                      }`}
                    >
                      • {displayedRank}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {!isInstalled && (
            <button
              type="button"
              onClick={onOpenInstall}
              aria-label="Install Alibi App"
              title="Install Alibi App"
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-accent-2/70 bg-surface text-accent-2 text-[11px] font-semibold hover:bg-surface-alt"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Install</span>
            </button>
          )}

          {isDemoMode && Object.keys(pub.players).length > 0 && (
            <select
              aria-label="Demo Perspective Switcher"
              value={myUid}
              onChange={(e) => onSwitchPerspective(e.target.value)}
              className="bg-surface border border-border rounded-md px-1.5 py-1 text-[11px] font-mono text-ink max-w-[84px]"
            >
              {Object.values(pub.players).map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.displayName}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onToggleNotifications}
            aria-label={notificationsOn ? 'Disable notifications' : 'Enable notifications'}
            title={notificationsOn ? 'Notifications On' : 'Enable Notifications'}
            className={`p-2 rounded-lg border border-border bg-surface ${
              notificationsOn ? 'text-accent-2' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {notificationsOn ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className="p-2 rounded-lg border border-border bg-surface text-ink-muted hover:text-ink"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Open Rules and Role Reference"
            className="p-2 rounded-lg border border-border bg-surface text-ink-muted hover:text-ink"
          >
            <BookOpen className="w-4 h-4" />
          </button>

          {pub.phase !== 'LOBBY' && (
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              aria-label="Exit to Lobby"
              title="Exit / Reset Game"
              className="p-2 rounded-lg border border-border bg-surface text-ink-muted hover:text-danger"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {confirmExit && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-xl border border-border bg-surface p-4 space-y-3">
            <h3 className="font-display text-base font-bold">Leave / Reset Game?</h3>
            <p className="text-xs text-ink-muted">
              This will exit the current game and take you back to the Lobby setup screen.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="rounded-lg border border-border bg-bg py-2 text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  onLeaveGame();
                }}
                className="rounded-lg bg-danger text-white py-2"
              >
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
