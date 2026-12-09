import React, { useEffect, useState } from 'react';
import { BackroomTab } from './components/BackroomTab';
import { BottomNav, NavTab } from './components/BottomNav';
import { Day0IntakeView } from './components/Day0IntakeView';
import { DebriefView } from './components/DebriefView';
import { HeaderBar } from './components/HeaderBar';
import { JoinGameView } from './components/JoinGameView';
import { LobbyView } from './components/LobbyView';
import { RecordsTab } from './components/RecordsTab';
import { RosterTab } from './components/RosterTab';
import { RulesDrawer } from './components/RulesDrawer';
import { TodayTab } from './components/TodayTab';
import { useGame } from './hooks/useGame';
import { useVersionCheck } from './hooks/useVersionCheck';
import { gameService } from './services/gameService';
import { soundFX } from './services/soundEffects';

export const App: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const urlGameId = params.get('game');
  const urlInvite = params.get('invite');
  const urlJoin = params.get('join');

  const [activeGameId, setActiveGameId] = useState<string | null>(urlGameId);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(urlJoin);
  const bundle = useGame(activeGameId);
  const { updateAvailable, latestVersion, applyUpdate } = useVersionCheck();

  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [coverIdActive, setCoverIdActive] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const isDemoMode = gameService.isDemoMode() || !activeGameId;

  useEffect(() => {
    if (urlGameId && urlInvite) {
      gameService.claimInvite(urlGameId, urlInvite).catch(() => undefined);
    }
  }, [urlGameId, urlInvite]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    soundFX.enabled = next;
    setSoundEnabled(next);
  };

  const handleLeaveGame = () => {
    setCoverIdActive(false);
    setActiveTab('today');
    setActiveGameId(null);
    setPendingJoinCode(null);
    gameService.resetToLobby();
  };

  // Show the Name-entry Join Screen when arriving via ?game=...&join=...
  if (urlGameId && pendingJoinCode) {
    const alreadyInGame = Boolean(bundle && bundle.public.players[bundle.myUid]);
    if (!alreadyInGame) {
      return (
        <div className="min-h-screen bg-bg text-ink theme-canvas">
          <JoinGameView
            gameId={urlGameId}
            joinCode={pendingJoinCode}
            gameTitle={bundle?.public.title}
            joinClosesAt={bundle?.public.joinClosesAt}
            isClosed={Boolean(bundle && bundle.public.phase !== 'LOBBY')}
            onJoined={(gid) => {
              setPendingJoinCode(null);
              setActiveGameId(gid);
              window.history.replaceState({}, '', `${window.location.pathname}?game=${encodeURIComponent(gid)}`);
            }}
          />
        </div>
      );
    }
  }

  if (!bundle) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg text-ink font-mono text-sm">
        Loading dossier...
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
            Update ready{latestVersion ? ` (v${latestVersion})` : ''} — tap to refresh
          </span>
          <button
            type="button"
            onClick={applyUpdate}
            className="rounded bg-bg text-ink px-2.5 py-1 text-[11px] uppercase"
          >
            Refresh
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
        isDemoMode={isDemoMode}
        onSwitchPerspective={(uid) => {
          setCoverIdActive(false);
          gameService.switchDemoPerspective(uid);
        }}
        onLeaveGame={handleLeaveGame}
      />

      <main className="max-w-lg mx-auto px-3 pt-4">
        {pub.phase === 'LOBBY' && (
          <LobbyView
            bundle={bundle}
            isDemoMode={isDemoMode}
            onGameCreated={(gid) => {
              setActiveGameId(gid);
              window.history.replaceState({}, '', `${window.location.pathname}?game=${encodeURIComponent(gid)}`);
            }}
          />
        )}
        {pub.phase === 'DAY_0' && <Day0IntakeView bundle={bundle} />}
        {pub.phase === 'DEBRIEF' && <DebriefView bundle={bundle} isDemoMode={isDemoMode} />}

        {showBottomNav && (
          <>
            {activeTab === 'today' && (
              <TodayTab bundle={bundle} coverIdActive={coverIdActive} />
            )}
            {activeTab === 'roster' && <RosterTab bundle={bundle} />}
            {activeTab === 'records' && <RecordsTab bundle={bundle} />}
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
        />
      )}

      <RulesDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} bundle={bundle} />
    </div>
  );
};

export default App;
