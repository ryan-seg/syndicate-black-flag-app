import React, { useEffect, useRef, useState } from 'react';
import { Bell, Download } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { BackroomTab } from './components/BackroomTab';
import { BotSandboxBar } from './components/BotSandboxBar';
import { BottomNav, NavTab } from './components/BottomNav';
import { Day0IntakeView } from './components/Day0IntakeView';
import { DebriefView } from './components/DebriefView';
import { DisplayMode, HeaderBar } from './components/HeaderBar';
import { GameIntroModal } from './components/GameIntroModal';
import { InstallAppModal } from './components/InstallAppModal';
import { JoinGameView } from './components/JoinGameView';
import { LobbyView } from './components/LobbyView';
import { PhaseTutorialCard } from './components/PhaseTutorialCard';
import { PinPromptModal } from './components/PinPromptModal';
import { RecordsTab } from './components/RecordsTab';
import { RoleRevealModal } from './components/RoleRevealModal';
import { RosterTab } from './components/RosterTab';
import { RulesDrawer } from './components/RulesDrawer';
import { TodayTab } from './components/TodayTab';
import { useGame } from './hooks/useGame';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useVersionCheck } from './hooks/useVersionCheck';
import { gameService } from './services/gameService';
import {
  getNotificationPermission,
  getNotificationPreset,
  getSmartDeadlineNudge,
  getStealthPhaseNotification,
  isNotificationsEnabled,
  NotificationPreset,
  requestAppNotifications,
  sendAppNotification,
  setNotificationPreset,
  setNotificationsEnabledPref,
} from './services/notifications';
import { syncServerPush } from './services/pushRegistration';
import { soundFX } from './services/soundEffects';
import { recordCompletedGame } from './services/statsStore';
import { PlayerNoticeModal } from './components/PlayerNoticeModal';
import { ReadyCheckModal } from './components/ReadyCheckModal';

const ACTIVE_GAME_STORAGE_KEY = 'alibi_active_game_id';

function getSavedGameId(): string | null {
  try {
    const val = localStorage.getItem(ACTIVE_GAME_STORAGE_KEY);
    if (!val || val.startsWith('demo_')) return null;
    return val;
  } catch {
    return null;
  }
}

function saveActiveGameId(gameId: string | null): void {
  try {
    if (gameId && !gameId.startsWith('demo_')) {
      localStorage.setItem(ACTIVE_GAME_STORAGE_KEY, gameId);
    } else {
      localStorage.removeItem(ACTIVE_GAME_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota / private mode errors
  }
}

export const App: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const urlGameId = params.get('game');
  const urlInvite = params.get('invite');
  const urlJoin = params.get('join');
  const urlTransfer = params.get('transfer');
  const urlAdmin = params.get('admin');

  const [adminMode, setAdminMode] = useState<boolean>(
    urlAdmin === '1' || urlAdmin === 'true'
  );
  const [activeGameId, setActiveGameId] = useState<string | null>(() => {
    if (urlGameId && urlTransfer) return null;
    if (urlGameId) return urlGameId;
    return !gameService.isDemoMode() ? getSavedGameId() : null;
  });
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(urlJoin);
  const [transferStatus, setTransferStatus] = useState<'idle' | 'claiming' | 'error'>(
    urlGameId && urlTransfer ? 'claiming' : 'idle'
  );
  const [transferError, setTransferError] = useState<string | null>(null);
  const [closedGameNotice, setClosedGameNotice] = useState<string | null>(null);
  const bundle = useGame(adminMode ? null : activeGameId);
  const {
    updateAvailable,
    latestVersion,
    checking,
    checkMessage,
    checkNow,
    applyUpdate,
  } = useVersionCheck();
  const pwa = usePwaInstall();

  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [coverIdActive, setCoverIdActive] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [introVisible, setIntroVisible] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [notificationsOn, setNotificationsOn] = useState<boolean>(isNotificationsEnabled);
  const [notificationPreset, setNotificationPresetState] = useState<NotificationPreset>(
    getNotificationPreset
  );
  const [covertSeenCount, setCovertSeenCount] = useState<number>(0);
  // Ledger entries seen, so the tab dot lights up for everyone (not only the Hidden team)
  const [ledgerSeenCount, setLedgerSeenCount] = useState<number>(-1);
  const [pinPromptDismissed, setPinPromptDismissed] = useState(false);
  const [notifPromptDismissed, setNotifPromptDismissed] = useState(false);
  // The header keeps an install button, so the big banner can be put away for a week
  const [installBannerHidden, setInstallBannerHidden] = useState(() => {
    try {
      return Number(localStorage.getItem('alibi_install_banner_hidden_until') || 0) > Date.now();
    } catch {
      return false;
    }
  });
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    try {
      const saved = localStorage.getItem('alibi_display_mode');
      if (saved === 'light' || saved === 'high_contrast' || saved === 'theme') return saved;
      if (localStorage.getItem('alibi_plain_mode') === 'true') return 'high_contrast';
      return 'theme';
    } catch {
      return 'theme';
    }
  });
  const lastPhaseRef = useRef<string | null>(null);
  // True once the game server is sending alerts to this phone; the page then stops showing
  // its own copies so nobody gets each alert twice.
  const [serverPushActive, setServerPushActive] = useState(false);
  const sentNudgesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.setAttribute('data-display-mode', displayMode);
    document.documentElement.setAttribute(
      'data-plain-mode',
      displayMode === 'high_contrast' ? 'true' : 'false'
    );
    try {
      localStorage.setItem('alibi_display_mode', displayMode);
      localStorage.setItem('alibi_plain_mode', displayMode === 'high_contrast' ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, [displayMode]);

  const cycleDisplayMode = () => {
    setDisplayMode((m) => (m === 'theme' ? 'light' : m === 'light' ? 'high_contrast' : 'theme'));
  };

  const isDemoMode = gameService.isDemoMode() || !activeGameId;

  // Claim one-time seat transfer link (?game=...&transfer=...)
  useEffect(() => {
    if (!urlGameId || !urlTransfer) return;
    let cancelled = false;
    setTransferStatus('claiming');
    setTransferError(null);
    gameService
      .claimSeatTransfer(urlGameId, urlTransfer)
      .then(() => {
        if (cancelled) return;
        saveActiveGameId(urlGameId);
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}?game=${encodeURIComponent(urlGameId)}`
        );
        setTransferStatus('idle');
        setActiveGameId(urlGameId);
      })
      .catch((err) => {
        if (cancelled) return;
        setTransferStatus('error');
        setTransferError(
          err instanceof Error ? err.message : 'Could not transfer seat to this browser.'
        );
      });
    return () => {
      cancelled = true;
    };
  }, [urlGameId, urlTransfer]);

  // Persist active live game ID so tab changes, phone restarts, and installed PWA auto-reconnect
  useEffect(() => {
    if (activeGameId && !activeGameId.startsWith('demo_')) {
      saveActiveGameId(activeGameId);
    }
  }, [activeGameId]);

  useEffect(() => {
    if (urlGameId && urlInvite) {
      gameService.claimInvite(urlGameId, urlInvite).catch(() => undefined);
    }
  }, [urlGameId, urlInvite]);

  // Record finished games (both live and demo) into persistent game history & player win-rate stats
  useEffect(() => {
    if (!bundle || bundle.public.phase !== 'DEBRIEF' || !bundle.debrief) return;
    const winner = bundle.public.winner;
    const trueRoles = bundle.debrief.trueRoles || {};
    recordCompletedGame({
      gameId: bundle.public.gameId,
      title: bundle.public.title,
      theme: bundle.config.theme,
      endedAt: Date.now(),
      days: bundle.public.day,
      playerCount: Object.keys(bundle.public.players).length,
      winner,
      winReason: bundle.public.winReason,
      participants: Object.values(bundle.public.players).map((p) => {
        const faction = trueRoles[p.uid]?.faction ?? 'LOYAL';
        return {
          displayName: p.displayName,
          faction,
          won: Boolean(winner && faction === winner),
        };
      }),
    });
  }, [bundle]);

  // Register this phone for server-sent alerts (work with the app closed / phone locked)
  const liveGameId = bundle?.public.gameId ?? null;
  useEffect(() => {
    if (!liveGameId) return;
    let cancelled = false;
    syncServerPush(liveGameId, notificationsOn ? notificationPreset : 'off').then((ok) => {
      if (!cancelled) setServerPushActive(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [liveGameId, notificationsOn, notificationPreset]);

  // High-signal, lock-screen stealth phase notifications (zero role leaks)
  useEffect(() => {
    if (!bundle) return;
    if (serverPushActive) {
      lastPhaseRef.current = `${bundle.public.day}_${bundle.public.phase}`;
      return;
    }
    const phaseKey = `${bundle.public.day}_${bundle.public.phase}`;
    if (lastPhaseRef.current && lastPhaseRef.current !== phaseKey) {
      const payload = getStealthPhaseNotification(bundle, notificationPreset);
      if (payload) {
        sendAppNotification(payload.title, payload.body, payload.tag);
      }
    }
    lastPhaseRef.current = phaseKey;
  }, [bundle, notificationPreset, serverPushActive]);

  // Smart deadline nudge (45–60 mins before lock, auto-suppressed once submitted or Busy Today)
  useEffect(() => {
    if (!bundle || serverPushActive) return;
    const checkNudge = () => {
      const nudge = getSmartDeadlineNudge(bundle, notificationPreset);
      if (nudge && !sentNudgesRef.current.has(nudge.tag)) {
        sentNudgesRef.current.add(nudge.tag);
        sendAppNotification(nudge.title, nudge.body, nudge.tag);
      }
    };
    checkNudge();
    const timer = window.setInterval(checkNudge, 60_000);
    return () => window.clearInterval(timer);
  }, [bundle, notificationPreset, serverPushActive]);

  const ledgerCount = Array.isArray(bundle?.secret?.powerResults)
    ? bundle!.secret!.powerResults!.length
    : Object.keys(bundle?.secret?.powerResults || {}).length;
  const ledgerKey = bundle ? `alibi_ledger_seen_${bundle.public.gameId}_${bundle.myUid}` : '';
  useEffect(() => {
    if (!ledgerKey) return;
    try {
      const saved = localStorage.getItem(ledgerKey);
      setLedgerSeenCount(saved === null ? ledgerCount : Number(saved));
    } catch {
      setLedgerSeenCount(ledgerCount);
    }
    // Only when the game or player changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerKey]);
  useEffect(() => {
    if (!ledgerKey || activeTab !== 'backroom' || coverIdActive) return;
    setLedgerSeenCount(ledgerCount);
    try {
      localStorage.setItem(ledgerKey, String(ledgerCount));
    } catch {
      /* private mode */
    }
  }, [ledgerKey, ledgerCount, activeTab, coverIdActive]);

  // Mark covert messages as read only when Backroom is open without Cover ID
  useEffect(() => {
    if (
      bundle &&
      activeTab === 'backroom' &&
      !coverIdActive &&
      bundle.secret?.faction === 'HIDDEN'
    ) {
      setCovertSeenCount(bundle.covertMessages.length);
    }
  }, [bundle, activeTab, coverIdActive]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    soundFX.enabled = next;
    setSoundEnabled(next);
  };

  const handleChangeNotificationPreset = (nextPreset: NotificationPreset) => {
    setNotificationPreset(nextPreset);
    setNotificationPresetState(nextPreset);
    setNotificationsOn(nextPreset !== 'off' && getNotificationPermission() === 'granted');
  };

  const handleToggleNotifications = async () => {
    const perm = getNotificationPermission();
    if (perm === 'granted') {
      const next = !notificationsOn;
      setNotificationsEnabledPref(next);
      setNotificationPresetState(next ? 'all_key' : 'off');
      setNotificationsOn(next);
      return;
    }
    if (perm === 'default') {
      const res = await requestAppNotifications();
      setNotificationPresetState('all_key');
      setNotificationsOn(res === 'granted');
      return;
    }
    // Unsupported (e.g. iOS Safari before install) or denied -> open install/notifications guide
    pwa.openModal();
  };

  const handleLeaveGame = () => {
    setCoverIdActive(false);
    setActiveTab('today');
    saveActiveGameId(null);
    setActiveGameId(null);
    setPendingJoinCode(null);
    setTransferStatus('idle');
    setTransferError(null);
    window.history.replaceState({}, '', window.location.pathname);
    gameService.resetToLobby();
  };

  // A finished game closes a few days after it ends: go back to the start screen
  const closedAt = bundle && !isDemoMode ? bundle.public.closedAt : null;
  useEffect(() => {
    if (!closedAt || !bundle) return;
    setClosedGameNotice(`"${bundle.public.title}" has finished and is now closed.`);
    handleLeaveGame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closedAt]);

  if (adminMode) {
    return (
      <AdminPanel
        onExit={() => {
          setAdminMode(false);
          const nextUrl = activeGameId
            ? `${window.location.pathname}?game=${encodeURIComponent(activeGameId)}`
            : window.location.pathname;
          window.history.replaceState({}, '', nextUrl);
        }}
      />
    );
  }

  if (transferStatus === 'claiming' || transferStatus === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg text-ink px-4">
        <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-5 text-center space-y-3">
          {transferStatus === 'claiming' ? (
            <>
              <div className="font-display text-lg font-bold">Transferring Your Seat…</div>
              <p className="text-xs text-ink-muted">
                Connecting your player profile and secret role to this browser.
              </p>
            </>
          ) : (
            <>
              <div className="font-display text-lg font-bold text-danger">Transfer Failed</div>
              <p className="text-xs text-ink-muted">{transferError}</p>
              <button
                type="button"
                onClick={handleLeaveGame}
                className="rounded-lg bg-accent text-white px-4 py-2 text-xs font-semibold"
              >
                Return to Home
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Show the Name-entry Join / Reclaim Screen when arriving via ?game=...&join=...
  // OR when opening a live ?game=... link in a fresh browser/installed app without a seated UID
  const isUnseatedInLiveGame = Boolean(
    !isDemoMode && bundle && !bundle.public.players[bundle.myUid]
  );
  if ((urlGameId && pendingJoinCode) || isUnseatedInLiveGame) {
    const targetGameId = urlGameId || bundle?.public.gameId || '';
    const isSameGame = Boolean(bundle && bundle.public.gameId === targetGameId);
    const alreadyInGame = Boolean(isSameGame && bundle && bundle.public.players[bundle.myUid]);
    if (!alreadyInGame) {
      const lobbyPlayers = isSameGame && bundle ? Object.values(bundle.public.players) : [];
      const forceReclaim =
        params.get('rejoin') === '1' ||
        isUnseatedInLiveGame ||
        Boolean(isSameGame && bundle && bundle.public.phase !== 'LOBBY');
      return (
        <div className="min-h-screen bg-bg text-ink theme-canvas">
          <JoinGameView
            gameId={targetGameId}
            joinCode={pendingJoinCode || (isSameGame ? bundle?.public.joinCode || 'open' : 'open')}
            gameTitle={isSameGame ? bundle?.public.title : undefined}
            hostName={
              isSameGame && bundle?.public.hostUid
                ? bundle.public.players[bundle.public.hostUid]?.displayName
                : undefined
            }
            joinedNames={lobbyPlayers.map((p) => p.displayName)}
            joinClosesAt={isSameGame ? bundle?.public.joinClosesAt : undefined}
            isClosed={Boolean(isSameGame && bundle && bundle.public.phase !== 'LOBBY')}
            isDemoLink={targetGameId.startsWith('demo_') && !isSameGame}
            defaultMode={forceReclaim ? 'reclaim' : 'join'}
            isInstalled={pwa.isInstalled}
            onOpenInstall={pwa.openModal}
            notificationsOn={notificationsOn}
            onEnableNotifications={handleToggleNotifications}
            onJoined={(gid) => {
              setPendingJoinCode(null);
              saveActiveGameId(gid);
              setActiveGameId(gid);
              window.history.replaceState({}, '', `${window.location.pathname}?game=${encodeURIComponent(gid)}`);
            }}
          />
          <InstallAppModal
            open={pwa.modalOpen}
            onClose={pwa.dismissModal}
            onDontAskAgain={pwa.dontAskAgain}
            isInstalled={pwa.isInstalled}
            isIos={pwa.isIos}
            canNativeInstall={pwa.canNativeInstall}
            onNativeInstall={pwa.triggerNativeInstall}
            onNotificationsChanged={() => setNotificationsOn(isNotificationsEnabled())}
          />
        </div>
      );
    }
  }

  if (!bundle) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-bg text-ink font-mono text-sm px-4 text-center">
        <div>Loading dossier...</div>
        {activeGameId && (
          <button
            type="button"
            onClick={handleLeaveGame}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink-muted hover:text-ink"
          >
            Not loading? Return to Home
          </button>
        )}
      </div>
    );
  }

  const { public: pub } = bundle;
  const showBottomNav =
    pub.phase !== 'LOBBY' && pub.phase !== 'DAY_0' && pub.phase !== 'DEBRIEF';

  return (
    <div className="min-h-screen bg-bg text-ink theme-canvas">
      {updateAvailable && (
        <div className="bg-accent-2 text-bg px-3 py-2 text-xs font-mono font-bold flex items-center justify-between gap-2 max-w-lg mx-auto">
          <span>
            New version{latestVersion ? ` (v${latestVersion})` : ''}: it installs itself when you next open the app, or tap now
          </span>
          <button
            type="button"
            onClick={applyUpdate}
            className="rounded bg-bg text-ink px-2.5 py-1 text-[11px] uppercase"
          >
            Update
          </button>
        </div>
      )}

      <HeaderBar
        bundle={bundle}
        coverIdActive={coverIdActive}
        onToggleCoverId={() => setCoverIdActive((v) => !v)}
        onOpenRules={() => setRulesOpen(true)}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        displayMode={displayMode}
        onCycleDisplayMode={cycleDisplayMode}
        isInstalled={pwa.isInstalled}
        onOpenInstall={pwa.openModal}
        notificationsOn={notificationsOn}
        notificationPreset={notificationPreset}
        onChangeNotificationPreset={handleChangeNotificationPreset}
        onToggleNotifications={handleToggleNotifications}
        isDemoMode={isDemoMode}
        onSwitchPerspective={(uid) => {
          setCoverIdActive(false);
          gameService.switchDemoPerspective(uid);
        }}
        onLeaveGame={handleLeaveGame}
      />

      <main className="max-w-lg mx-auto px-3 pt-2.5">
        {closedGameNotice && (
          <div className="mb-2.5 rounded-xl border border-border bg-surface px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">{closedGameNotice}</span>
            <button
              type="button"
              onClick={() => setClosedGameNotice(null)}
              className="text-ink-muted hover:text-ink font-mono"
            >
              OK
            </button>
          </div>
        )}
        {!isDemoMode && pub.players[bundle.myUid]?.newDeviceAlert ? (
          <div className="mb-2.5 rounded-xl border border-accent-2/60 bg-surface px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted truncate">
              <strong className="text-ink">New device sign-in</strong> detected on your seat.
            </span>
            <button
              type="button"
              onClick={() => gameService.dismissDeviceAlert(pub.gameId).catch(() => undefined)}
              className="shrink-0 rounded border border-border bg-bg px-2 py-0.5 text-[11px] font-mono text-ink-muted hover:text-ink"
            >
              Dismiss
            </button>
          </div>
        ) : !pwa.isInstalled && !installBannerHidden ? (
          <div className="mb-2.5 rounded-xl border border-border bg-surface px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-xs text-ink-muted truncate">
              <strong className="text-ink">Install Alibi</strong> for faster check-ins &amp; alerts
            </span>
            <div className="shrink-0 flex items-center gap-1.5">
              <button
                type="button"
                onClick={pwa.openModal}
                className="inline-flex items-center gap-1 rounded-lg bg-accent-2 text-bg font-semibold text-xs px-2.5 py-1"
              >
                <Download className="w-3 h-3" />
                Install
              </button>
              <button
                type="button"
                aria-label="Hide for a week"
                title="Hide for a week"
                onClick={() => {
                  try {
                    localStorage.setItem(
                      'alibi_install_banner_hidden_until',
                      String(Date.now() + 7 * 24 * 3600_000)
                    );
                  } catch {
                    // ignore
                  }
                  setInstallBannerHidden(true);
                }}
                className="text-ink-muted hover:text-ink text-base leading-none px-1"
              >
                ×
              </button>
            </div>
          </div>
        ) : !notificationsOn &&
          !notifPromptDismissed &&
          getNotificationPermission() === 'default' ? (
          <div className="mb-2.5 rounded-xl border border-accent-2/50 bg-surface px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-xs text-ink-muted truncate">
              <strong className="text-ink">Game Alerts</strong> — get pinged when phases open
            </span>
            <div className="shrink-0 flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleNotifications}
                className="inline-flex items-center gap-1 rounded-lg bg-accent text-white font-semibold text-xs px-2.5 py-1"
              >
                <Bell className="w-3 h-3" />
                Enable
              </button>
              <button
                type="button"
                onClick={() => setNotifPromptDismissed(true)}
                className="text-[11px] font-mono text-ink-muted hover:text-ink px-1"
              >
                Later
              </button>
            </div>
          </div>
        ) : null}

        {pub.phase === 'LOBBY' && (
          <LobbyView
            bundle={bundle}
            isDemoMode={isDemoMode}
            onGameCreated={(gid) => {
              saveActiveGameId(gid);
              setActiveGameId(gid);
              window.history.replaceState({}, '', `${window.location.pathname}?game=${encodeURIComponent(gid)}`);
            }}
            onLeaveLobby={handleLeaveGame}
          />
        )}
        {isDemoMode && pub.phase !== 'LOBBY' && (
          <BotSandboxBar
            bundle={bundle}
            onSwitchPerspective={(uid) => {
              setCoverIdActive(false);
              gameService.switchDemoPerspective(uid);
            }}
            onExitSandbox={handleLeaveGame}
          />
        )}
        {pub.phase !== 'LOBBY' && (
          <>
            <GameIntroModal
              bundle={bundle}
              forceOpen={introOpen}
              onClose={() => setIntroOpen(false)}
              onVisibilityChange={setIntroVisible}
            />
            <PhaseTutorialCard
              bundle={bundle}
              forceOpen={guideOpen}
              suppressAuto={introVisible}
              onClose={() => setGuideOpen(false)}
            />
          </>
        )}
        {pub.phase === 'DAY_0' && <Day0IntakeView bundle={bundle} />}
        {pub.phase === 'DEBRIEF' && (
          <DebriefView
            bundle={bundle}
            isDemoMode={isDemoMode}
            onOpenGame={(gid) => {
              saveActiveGameId(gid);
              setActiveGameId(gid);
              window.history.replaceState({}, '', `${window.location.pathname}?game=${encodeURIComponent(gid)}`);
            }}
          />
        )}

        {showBottomNav && (
          <>
            <ReadyCheckModal bundle={bundle} />
            <RoleRevealModal
              bundle={bundle}
              coverIdActive={coverIdActive}
              forceOpen={roleModalOpen}
              onClose={() => setRoleModalOpen(false)}
            />
            <PlayerNoticeModal bundle={bundle} coverIdActive={coverIdActive} />
            {activeTab === 'today' && (
              <TodayTab
                bundle={bundle}
                coverIdActive={coverIdActive}
                onOpenGuide={() => setGuideOpen(true)}
                onOpenRole={() => setRoleModalOpen(true)}
              />
            )}
            {activeTab === 'roster' && <RosterTab bundle={bundle} />}
            {activeTab === 'records' && <RecordsTab bundle={bundle} coverIdActive={coverIdActive} />}
            {activeTab === 'backroom' && (
              <BackroomTab bundle={bundle} coverIdActive={coverIdActive} />
            )}
          </>
        )}
      </main>

      {showBottomNav && (
        <BottomNav
          activeTab={activeTab}
          onSelect={setActiveTab}
          bundle={bundle}
          coverIdActive={coverIdActive}
          hasUnread={
            !coverIdActive &&
            ((bundle.secret?.faction === 'HIDDEN' &&
              bundle.covertMessages.length > covertSeenCount) ||
              (ledgerSeenCount >= 0 && ledgerCount > ledgerSeenCount))
          }
        />
      )}

      <RulesDrawer
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        bundle={bundle}
        isDemoMode={isDemoMode}
        displayMode={displayMode}
        onChangeDisplayMode={setDisplayMode}
        updateAvailable={updateAvailable}
        latestVersion={latestVersion}
        checkingUpdate={checking}
        checkMessage={checkMessage}
        onCheckUpdate={() => checkNow(true)}
        onApplyUpdate={applyUpdate}
        onReplayIntro={() => {
          setRulesOpen(false);
          setIntroOpen(true);
        }}
        onLaunchPracticeSandbox={() => {
          setRulesOpen(false);
          setActiveGameId(null);
          gameService.startBotSandbox({
            theme: bundle.config.theme,
            playerCount: 5,
            forcedHumanFaction: 'RANDOM',
            skipDay0: true,
            organiserName: bundle.public.players[bundle.myUid]?.displayName || 'You',
          });
        }}
      />

      <InstallAppModal
        open={pwa.modalOpen}
        onClose={pwa.dismissModal}
        onDontAskAgain={pwa.dontAskAgain}
        isInstalled={pwa.isInstalled}
        isIos={pwa.isIos}
        canNativeInstall={pwa.canNativeInstall}
        onNativeInstall={pwa.triggerNativeInstall}
        onNotificationsChanged={() => setNotificationsOn(isNotificationsEnabled())}
      />

      <PinPromptModal
        open={Boolean(
          !isDemoMode &&
            !pwa.modalOpen &&
            !pinPromptDismissed &&
            pub.phase !== 'DEBRIEF' &&
            pub.players[bundle.myUid] &&
            !pub.players[bundle.myUid].hasPin
        )}
        gameId={pub.gameId}
        playerName={pub.players[bundle.myUid]?.displayName || 'Player'}
        onSaved={() => setPinPromptDismissed(true)}
        onDismiss={() => setPinPromptDismissed(true)}
      />
    </div>
  );
};

export default App;
