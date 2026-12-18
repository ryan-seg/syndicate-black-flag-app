import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  BookOpen,
  Contrast,
  Download,
  LogOut,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { THEMES } from '../config/themes';
import { GameBundle } from '../types/game';

export type DisplayMode = 'theme' | 'light' | 'high_contrast';

interface HeaderBarProps {
  bundle: GameBundle;
  coverIdActive: boolean;
  onToggleCoverId: () => void;
  onOpenRules: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  displayMode?: DisplayMode;
  onCycleDisplayMode?: () => void;
  isInstalled: boolean;
  onOpenInstall: () => void;
  notificationsOn: boolean;
  notificationPreset?: 'all_key' | 'deadlines_only' | 'off';
  onChangeNotificationPreset?: (preset: 'all_key' | 'deadlines_only' | 'off') => void;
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
  displayMode = 'theme',
  onCycleDisplayMode,
  isInstalled,
  onOpenInstall,
  notificationsOn,
  notificationPreset = 'all_key',
  onChangeNotificationPreset,
  onToggleNotifications,
  isDemoMode,
  onSwitchPerspective,
  onLeaveGame,
}) => {
  const [notifMenuOpen, setNotifMenuOpen] = React.useState(false);
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  // The header never shows your side: it's on screen all the time and easy to glance at.
  // Your role stays on the Ledger tab. The logo works as the Cover ID switch for everyone,
  // so tapping it (or the tiny dot it leaves) doesn't single anyone out.
  const inGame = pub.phase !== 'LOBBY' && Boolean(secret);
  const [confirmExit, setConfirmExit] = useState(false);

  const displayTitle =
    !pub.title || pub.title === 'Alibi' || pub.title === copy.brandTitle
      ? `Alibi: ${copy.brandTitle}`
      : pub.title;

  return (
    <header
      style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top, 0px))' }}
      className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur px-3 pb-2.5"
    >
      <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={inGame ? onToggleCoverId : undefined}
          title={displayTitle}
          className={`flex items-center gap-2 text-left rounded-lg px-1.5 py-1 min-w-0 ${
            inGame ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <span className="relative w-9 h-9 rounded-lg overflow-visible flex items-center justify-center shrink-0">
            <span className="w-9 h-9 rounded-lg flex items-center justify-center border border-border bg-[#0B3D0E] text-white relative">
              {/* Simplified single-colour 28x28 inline SVG of the master mark */}
              <svg
                width="28"
                height="28"
                viewBox="0 0 512 512"
                aria-label="Alibi"
                className="shrink-0"
              >
                <g fill="currentColor">
                  <circle cx="150" cy="212" r="34" />
                  <path d="M98 312c0-29 23-52 52-52s52 23 52 52v14H98v-14z" />
                  <circle cx="362" cy="212" r="34" />
                  <path d="M310 312c0-29 23-52 52-52s52 23 52 52v14H310v-14z" />
                  <circle cx="256" cy="172" r="44" />
                  <path d="M182 326c0-42 33-74 74-74s74 32 74 74v10H182v-10z" />
                </g>
                {/* Dagger-lapel stroke: subtly dims when Cover ID is active (no loud flash) */}
                <path
                  d="M256 262l-13 24 8 28h10l8-28-13-24z"
                  fill="#0B3D0E"
                  style={{ opacity: coverIdActive ? 0.4 : 1 }}
                />
                <path
                  d="M104 374c44-28 96-42 152-42s108 14 152 42"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
              </svg>
              {/* Subtle 2px corner micro-indicator when Cover ID is active */}
              {coverIdActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 w-[2px] h-[2px] rounded-full bg-white/80"
                />
              )}
            </span>
          </span>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-tight flex items-center gap-1.5 truncate">
              <span className="truncate">{displayTitle}</span>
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

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && onChangeNotificationPreset) {
                  setNotifMenuOpen((v) => !v);
                } else {
                  onToggleNotifications();
                }
              }}
              aria-label={notificationsOn ? 'Notification settings' : 'Enable notifications'}
              title={
                notificationsOn
                  ? `Alerts: ${notificationPreset === 'deadlines_only' ? 'Deadlines Only' : 'All Key Phases'}`
                  : 'Enable Notifications'
              }
              className={`p-2 rounded-lg border border-border bg-surface ${
                notificationsOn ? 'text-accent-2' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {notificationsOn ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>
            {notifMenuOpen && onChangeNotificationPreset && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-border bg-surface p-2 shadow-xl z-50 space-y-1 text-xs">
                <div className="px-2 py-1 text-[10px] font-mono uppercase text-ink-muted">
                  Alert Presets (Role-Blind)
                </div>
                {(
                  [
                    { id: 'all_key', label: 'All Key Phases', hint: 'Day (Mission), Evening (Vote), Night + nudges' },
                    { id: 'deadlines_only', label: 'Deadlines Only', hint: 'Only <1h before lock' },
                    { id: 'off', label: 'Off (WhatsApp Only)', hint: 'Zero push alerts' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeNotificationPreset(opt.id);
                      setNotifMenuOpen(false);
                    }}
                    className={`w-full text-left rounded-lg px-2.5 py-1.5 transition ${
                      notificationPreset === opt.id
                        ? 'bg-surface-alt text-accent-2 font-semibold'
                        : 'text-ink hover:bg-bg'
                    }`}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[10px] text-ink-muted font-normal">{opt.hint}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {onCycleDisplayMode && (
            <button
              type="button"
              onClick={onCycleDisplayMode}
              aria-label={
                displayMode === 'light'
                  ? 'Display: Black on White (tap for High Contrast)'
                  : displayMode === 'high_contrast'
                    ? 'Display: High Contrast (tap for Game Theme)'
                    : 'Display: Game Theme (tap for Black on White)'
              }
              title={
                displayMode === 'light'
                  ? 'Black on White (tap to switch)'
                  : displayMode === 'high_contrast'
                    ? 'High Contrast (tap to switch)'
                    : 'Switch to Black on White'
              }
              className={`p-2 rounded-lg border border-border bg-surface ${
                displayMode !== 'theme' ? 'text-accent-2 border-accent-2' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {displayMode === 'light' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Contrast className="w-4 h-4" />
              )}
            </button>
          )}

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

          {(pub.phase !== 'LOBBY' || !isDemoMode) && (
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              aria-label={pub.phase === 'LOBBY' ? 'Exit Live Lobby to Home' : 'Exit to Lobby'}
              title={pub.phase === 'LOBBY' ? 'Back to Home / Staging Lobby' : 'Exit / Reset Game'}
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
            <h3 className="font-display text-base font-bold">
              {pub.phase === 'LOBBY' ? 'Leave Live Lobby Screen?' : 'Leave / Reset Game?'}
            </h3>
            <p className="text-xs text-ink-muted">
              {pub.phase === 'LOBBY'
                ? 'This returns you to the home Staging Lobby (to start a new game, rejoin another, or play solo vs bots). Your live lobby stays open — keep your join link or 3-word code to return anytime.'
                : 'This will exit the current game and take you back to the Lobby setup screen.'}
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
                {pub.phase === 'LOBBY' ? 'Home Lobby' : 'Back to Lobby'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
