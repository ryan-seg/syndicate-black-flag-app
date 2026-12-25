import React, { useEffect, useRef, useState } from 'react';
import { NEW_GAME_SCHEDULE_TIMES } from '../../server/src/game/schedule.ts';
import {
  Bot,
  Clock,
  Copy,
  KeyRound,
  Link2,
  MessageSquare,
  Play,
  RotateCcw,
  Settings2,
  Share2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { computeScalingProfile } from '../config/scaling';
import {
  setupStateForPreset,
  resolveExperience,
  setupFromConfig,
  type Experience,
  type SetupState,
} from '../config/gameSetup';
import { validateHardenedPin } from '../config/pinSecurity';
import { pickFreshDay0Prompts, THEMES } from '../config/themes';
import { useCountdown } from '../hooks/useCountdown';
import { gameService } from '../services/gameService';
import { getSavedProfileName } from '../services/profileStore';
import { getRecentDay0Prompts, recordDay0Prompts } from '../services/statsStore';
import { GameBundle, ThemeId, ToneId } from '../types/game';
import { InfoTip } from './InfoTip';
import { HallOfFameBoard } from './HallOfFame';
import { BotSandboxLauncher } from './BotSandboxLauncher';
import { GameSetupCard } from './GameSetupCard';
import { ModalSheet } from './ModalSheet';
import { EARLY_FINISH_HELP } from '../services/options';

const NO_PIN_RECLAIM_MESSAGE =
  'This seat has no PIN, so it can’t be reclaimed by name. Open a seat-transfer link from your original device, or ask the game admin to reset your PIN.';

interface LobbyViewProps {
  bundle: GameBundle;
  isDemoMode: boolean;
  onGameCreated?: (gameId: string) => void;
  onLeaveLobby?: () => void;
}

const DEADLINE_OPTIONS = [
  { label: '2 hrs', hours: 2 },
  { label: '6 hrs', hours: 6 },
  { label: '12 hrs', hours: 12 },
  { label: '24 hrs', hours: 24 },
  { label: '48 hrs', hours: 48 },
];

export const LobbyView: React.FC<LobbyViewProps> = ({
  bundle,
  isDemoMode,
  onGameCreated,
  onLeaveLobby,
}) => {
  const { config, public: pub, isOrganiser, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const joinedPlayers = Object.values(pub.players);
  const joinedCount = joinedPlayers.length;

  const [theme, setTheme] = useState<ThemeId>(config.theme);
  const [tone, setTone] = useState<ToneId>(config.tone);
  const [title, setTitle] = useState<string>(pub.title || 'Alibi');
  const seatName = pub.players[myUid]?.displayName;
  const [organiserName, setOrganiserName] = useState<string>(() => {
    const saved = getSavedProfileName(myUid);
    if (seatName && seatName !== 'Host') return seatName;
    if (saved) return saved;
    return seatName || joinedPlayers[0]?.displayName || 'Host';
  });
  const [profileNameBusy, setProfileNameBusy] = useState(false);
  const [profileNameSaved, setProfileNameSaved] = useState(false);
  const [profileNameError, setProfileNameError] = useState<string | null>(null);
  const [joinHours, setJoinHours] = useState<number>(24);
  const [customDeadline, setCustomDeadline] = useState<string>('');

  const isNewSetup = isDemoMode || !(config as unknown as Record<string, unknown>).experience;
  const [experience, setExperience] = useState<Experience>(
    isNewSetup
      ? 'new'
      : resolveExperience((config as unknown as Record<string, unknown>).experience)
  );
  const [setup, setSetup] = useState<SetupState>(() =>
    isNewSetup
      ? setupStateForPreset('classic', Math.max(4, joinedCount))
      : setupFromConfig(config)
  );
  const [gamePreset, setGamePreset] = useState<'classic' | 'tactical' | 'cutthroat'>(
    config.preset === 'tactical' || config.preset === 'cutthroat' ? config.preset : 'classic'
  );
  const [singleSquadWatchtower, setSingleSquadWatchtower] = useState<boolean | undefined>(
    typeof config.singleSquadWatchtower === 'boolean' ? config.singleSquadWatchtower : undefined
  );

  // Sync saved UID profile name from server on mount when seat is still unnamed/default
  useEffect(() => {
    let cancelled = false;
    gameService.getProfileName().then((remoteName) => {
      if (cancelled || !remoteName) return;
      setOrganiserName((prev) => (!prev || prev === 'Host' ? remoteName : prev));
    });
    return () => {
      cancelled = true;
    };
  }, [myUid]);

  // When someone joins or leaves, or the Watchtower choice changes, re-fit the options to the new
  // size while keeping the preset the host picked.
  const prevSizeRef = useRef({ joinedCount, singleSquadWatchtower });
  useEffect(() => {
    const prev = prevSizeRef.current;
    if (prev.joinedCount !== joinedCount || prev.singleSquadWatchtower !== singleSquadWatchtower) {
      prevSizeRef.current = { joinedCount, singleSquadWatchtower };
      setSetup(setupStateForPreset(gamePreset, Math.max(4, joinedCount), { singleSquadWatchtower }));
    }
  }, [joinedCount, singleSquadWatchtower, gamePreset]);

  const handleSaveProfileName = async () => {
    const trimmed = organiserName.trim();
    if (!trimmed) {
      setProfileNameError('Enter a name first.');
      return;
    }
    setProfileNameBusy(true);
    setProfileNameError(null);
    setProfileNameSaved(false);
    try {
      const saved = await gameService.updateProfileName(trimmed, pub.gameId);
      setOrganiserName(saved);
      setProfileNameSaved(true);
      setTimeout(() => setProfileNameSaved(false), 2000);
    } catch (err) {
      setProfileNameError(err instanceof Error ? err.message : 'Could not save name.');
    } finally {
      setProfileNameBusy(false);
    }
  };
  const {
    progressiveUnlocks,
    missionSquad,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    dyingDeclarationsEnabled,
    blindEliminations,
    firePitFinale,
  } = setup;
  const [missionWheel, setMissionWheel] = useState<boolean>(config.missionWheel !== false);
  const [earlyAutoAdvance, setEarlyAutoAdvance] = useState<boolean>(config.earlyAutoAdvance !== false);
  // Every game runs the 3-phase day (Mission → Vote → Night)
  const [winRateHandicapsEnabled, setWinRateHandicapsEnabled] = useState<boolean>(
    config.winRateHandicapsEnabled ?? false
  );
  const detectedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [day0Hours, setDay0Hours] = useState<number>(config.schedule?.day0Hours ?? 24);
  const [morningTime, setMorningTime] = useState<string>(config.schedule?.morning ?? NEW_GAME_SCHEDULE_TIMES.morning);
  const [middayTime, setMiddayTime] = useState<string>(config.schedule?.midday ?? NEW_GAME_SCHEDULE_TIMES.midday);
  const [eveningTime, setEveningTime] = useState<string>(config.schedule?.evening ?? NEW_GAME_SCHEDULE_TIMES.evening);
  const [nightTime, setNightTime] = useState<string>(config.schedule?.night ?? NEW_GAME_SCHEDULE_TIMES.night);
  const [hostTimezone, setHostTimezone] = useState<string>(config.schedule?.timezone || detectedTimezone);
  const hostUtcOffset = -new Date().getTimezoneOffset();
  const [readyCheckMinutes, setReadyCheckMinutes] = useState<number>(config.readyCheckMinutes ?? 30);
  const [readyCheckScope, setReadyCheckScope] = useState<'actors' | 'living' | 'all'>(
    config.readyCheckScope ?? 'living'
  );
  const [setupSheet, setSetupSheet] = useState<
    | 'theme'
    | 'preset'
    | 'clock'
    | 'more'
    | 'players'
    | 'sandbox'
    | 'rejoin'
    | 'pitch'
    | 'hof'
    | 'pin'
    | null
  >(null);
  const [customPromptsText, setCustomPromptsText] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPitch, setCopiedPitch] = useState(false);
  const [showPitchPreview, setShowPitchPreview] = useState(false);
  const [simPlayerName, setSimPlayerName] = useState('');
  const [simError, setSimError] = useState<string | null>(null);
  const [creatingLive, setCreatingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinSaved, setPinSaved] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [leavingLobby, setLeavingLobby] = useState(false);
  const [rejoinGameInput, setRejoinGameInput] = useState('');
  const [rejoinName, setRejoinName] = useState('');
  const [rejoinPin, setRejoinPin] = useState('');
  const [rejoinError, setRejoinError] = useState<string | null>(null);
  const [rejoining, setRejoining] = useState(false);
  const [foundGame, setFoundGame] = useState<{
    gameId: string;
    roomCode: string;
    title: string;
    phase: string;
    joinCode: string;
    players: Array<{ uid: string; displayName: string; hasPin: boolean; pinResetOpen?: boolean }>;
  } | null>(null);

  const canCreateLive = !gameService.isDemoMode() && isDemoMode;
  const isOfflineDemoOnly = gameService.isDemoMode();

  const liveScaling = computeScalingProfile(Math.max(4, joinedCount));
  const joinClosesAt = pub.joinClosesAt ?? Date.now() + joinHours * 3600_000;
  const countdown = useCountdown(joinClosesAt, pub.paused);
  const joinUrl = gameService.getGroupJoinUrl(pub.gameId, pub.joinCode || 'open');

  const resolveSelectedDeadline = (): number => {
    if (customDeadline) {
      const parsed = new Date(customDeadline).getTime();
      if (!Number.isNaN(parsed) && parsed > Date.now() + 60_000) return parsed;
    }
    return Date.now() + joinHours * 3600_000;
  };

  const parseCustomPrompts = () =>
    customPromptsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

  const handleSaveSettings = async () => {
    const customPrompts = parseCustomPrompts();
    const deadlineMs = resolveSelectedDeadline();
    setLiveError(null);
    setSettingsSaved(false);
    setCreatingLive(true);
    try {
      const freshPrompts =
        theme !== config.theme
          ? pickFreshDay0Prompts(theme, getRecentDay0Prompts(theme), 4)
          : undefined;
      if (freshPrompts) recordDay0Prompts(theme, freshPrompts);

      await gameService.updateLobbySettings(pub.gameId, {
        theme,
        preset: gamePreset,
        singleSquadWatchtower,
        tone,
        title,
        organiserName: organiserName.trim() || 'Host',
        joinClosesAt: deadlineMs,
        customPrompts,
        day0Prompts: freshPrompts,
        progressiveUnlocks,
        specialistsEnabled,
        wildcardsEnabled,
        signatureMechanicEnabled,
        firePitFinale,
        dyingDeclarationsEnabled,
        blindEliminations,
        winRateHandicapsEnabled,
        experience,
        neutralEnabled: setup.neutralEnabled,
        extras: {
          prizePot: setup.prizePot,
          nightChoice: setup.nightChoice,
          earlyAutoAdvance,
          missionSquad,
          missionWheel,
        },
        day0Hours,
        readyCheckMinutes,
        readyCheckScope,
        schedule: {
          morning: morningTime,
          midday: middayTime,
          evening: eveningTime,
          night: nightTime,
          day0Hours,
          timezone: hostTimezone,
          utcOffsetMinutes: hostUtcOffset,
        },
      });
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2200);
    } catch (err) {
      setLiveError(
        err instanceof Error ? `Could not save settings: ${err.message}` : 'Could not save settings.'
      );
    } finally {
      setCreatingLive(false);
    }
  };

  const handleCreateLiveGame = async () => {
    const customPrompts = parseCustomPrompts();
    const deadlineMs = resolveSelectedDeadline();
    setLiveError(null);
    setSettingsSaved(false);
    setCreatingLive(true);
    try {
      const freshPrompts = pickFreshDay0Prompts(theme, getRecentDay0Prompts(theme), 4);
      recordDay0Prompts(theme, freshPrompts);
      const res = await gameService.createLiveGame({
        theme,
        preset: gamePreset,
        singleSquadWatchtower,
        tone,
        title,
        organiserName: organiserName.trim() || 'Host',
        joinClosesAt: deadlineMs,
        customPrompts,
        day0Prompts: freshPrompts,
        progressiveUnlocks,
        specialistsEnabled,
        wildcardsEnabled,
        signatureMechanicEnabled,
        firePitFinale,
        dyingDeclarationsEnabled,
        blindEliminations,
        winRateHandicapsEnabled,
        experience,
        neutralEnabled: setup.neutralEnabled,
        extras: {
          prizePot: setup.prizePot,
          nightChoice: setup.nightChoice,
          earlyAutoAdvance,
          missionSquad,
          missionWheel,
        },
        day0Hours,
        readyCheckMinutes,
        readyCheckScope,
        schedule: {
          morning: morningTime,
          midday: middayTime,
          evening: eveningTime,
          night: nightTime,
          day0Hours,
          timezone: hostTimezone,
          utcOffsetMinutes: hostUtcOffset,
        },
      });
      onGameCreated?.(res.gameId);
    } catch (err) {
      setLiveError(
        err instanceof Error
          ? `Could not create live game: ${err.message}`
          : 'Could not reach backend server. Check Oracle / Firebase config.'
      );
    } finally {
      setCreatingLive(false);
    }
  };

  const handleUpdateDeadlineNow = async (hours: number) => {
    setJoinHours(hours);
    setCustomDeadline('');
    await gameService.setJoinDeadline(pub.gameId, Date.now() + hours * 3600_000);
  };

  const shareText = `Join our Alibi game (${title || 'Alibi'})! Enter your name before ${new Date(
    joinClosesAt
  ).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}:\n${joinUrl}`;

  const handleCopyJoinLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleShareWhatsApp = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join ${title || 'Alibi'}`,
          text: shareText,
          url: joinUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const whatsAppPitchText = [
    `🕵️ *Fancy playing Alibi?*`,
    ``,
    `It's a social deduction game (like *The Traitors* / *Mafia*) played over a few days alongside our WhatsApp group. No app store download, just a quick mobile web app.`,
    ``,
    `• Everyone gets a secret side: most are *${copy.loyalFaction}*, while a hidden few are *${copy.hiddenFaction}*, who try to blend in, spoil missions and strike at night.`,
    `• *All the chatting, theories and accusations happen in our WhatsApp group*, whenever you're free.`,
    ``,
    `*How a day works (a few minutes in the app):*`,
    `1. *Morning (${morningTime}):* Overnight news arrives and today's mission opens. Most are quick choices, plus one Split Clues puzzle where everyone holds a piece and compares notes in the chat.`,
    `2. *Vote (${eveningTime}–${nightTime}):* See the mission results, argue it out in WhatsApp, then cast a secret vote. Results unlock for everyone at ${nightTime}. The banished player's side comes out the next morning.`,
    `3. *Night (${nightTime}–${morningTime}):* Everyone does a quick private check-in while *${copy.hiddenFaction}* choose who to strike.`,
    ``,
    `Muting the group is fine: turn on notifications in the app and it will remind you before deadlines.`,
    ``,
    `Reply if you're in!${!canCreateLive && !isOfflineDemoOnly ? `\n\nJoin link: ${joinUrl}` : ''}`,
  ].join('\n');

  const handleCopyPitch = async () => {
    try {
      await navigator.clipboard.writeText(whatsAppPitchText);
      setCopiedPitch(true);
      setTimeout(() => setCopiedPitch(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleSimulateJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simPlayerName.trim()) return;
    setSimError(null);
    const res = await gameService.joinOpenGame(pub.gameId, pub.joinCode || 'open', simPlayerName);
    if (!res.ok) {
      setSimError(res.error || 'Could not add player');
    } else {
      setSimPlayerName('');
    }
  };



  const canStart = joinedCount >= 4;

  return (
    <div className="space-y-2.5 pb-4">
      {/* Compact Header Row */}
      <div className="rounded-xl border border-border bg-surface px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="./icons/alibi-192-v4.png"
            alt="Alibi"
            className="w-9 h-9 rounded-lg border border-border object-cover shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold leading-none flex items-center gap-1">
              <span>Alibi</span>
              <InfoTip title={copy.brandTitle} text={copy.omertaReminder} />
            </h1>
            <div className="text-[11px] font-mono text-accent-2 truncate mt-0.5">
              {copy.brandTitle} • {isDemoMode ? 'Staging' : 'Live Lobby'}
            </div>
          </div>
        </div>
        <span className="ink-stamp text-accent-2 shrink-0 text-[10px]">{liveScaling.bracketLabel}</span>
      </div>

      {/* Shareable WhatsApp Join Link (compact above-the-fold card) */}
      <div className="rounded-xl border border-accent-2/60 bg-surface p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-accent-2" />
            <span>Group Join Link</span>
            <InfoTip
              title="Open Group Join Link"
              text="Drop this single link into your WhatsApp group. Anyone who opens it before the deadline enters their name to join—once signups close, player count, roles, and squads scale automatically."
            />
          </h2>
          <div className="flex items-center gap-2">
            {!canCreateLive && (
              <span className="flex items-center gap-1 text-[11px] font-mono text-accent-2 font-bold">
                <Clock className="w-3 h-3" />
                {countdown}
              </span>
            )}
            <button
              type="button"
              onClick={() => setSetupSheet('pitch')}
              className="rounded-md border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-ink-muted hover:text-ink hover:border-accent-2/60 transition flex items-center gap-1"
            >
              <MessageSquare className="w-3 h-3" />
              {isOrganiser ? 'Pitch & Window' : 'Pitch'}
            </button>
          </div>
        </div>

        {canCreateLive ? (
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={creatingLive}
              onClick={handleCreateLiveGame}
              className="w-full rounded-lg bg-accent text-white font-semibold py-2 px-3 text-xs disabled:opacity-50"
            >
              {creatingLive ? 'Creating Live Lobby...' : 'Create Live Game & Get Link'}
            </button>
            {liveError && <div className="text-[11px] text-danger font-medium">{liveError}</div>}
          </div>
        ) : (
          <div className="space-y-2">
            {isOfflineDemoOnly && (
              <div className="rounded-md border border-accent-2/50 bg-bg px-2 py-1 text-[10px] text-accent-2 truncate">
                Local Demo Mode — link works on this device only.
              </div>
            )}
            <div className="text-[10px] font-mono text-ink-muted truncate rounded-md border border-border bg-bg px-2.5 py-1.5">
              {joinUrl}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-accent text-white py-2 px-3"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
              <button
                type="button"
                onClick={handleCopyJoinLink}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg py-2 px-3 text-ink"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedLink ? 'Copied!' : 'Copy Link'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Compact Utility Button Grid — all secondary tools open in ModalSheets */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSetupSheet('players')}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-left hover:border-accent-2/60 transition flex items-center gap-2"
        >
          <Users className="w-4 h-4 text-accent-2 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-1 text-xs font-bold text-ink">
              <span className="truncate">Players</span>
              <span className="font-mono text-[10px] text-accent-2">{joinedCount}/30</span>
            </span>
            <span className="block text-[10px] text-ink-muted truncate">
              {joinedCount < 4 ? `Need ${4 - joinedCount} more` : `Auto: ${liveScaling.hiddenCount}H · ${liveScaling.dailySquads} Sq`}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSetupSheet('sandbox')}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-left hover:border-accent-2/60 transition flex items-center gap-2"
        >
          <Bot className="w-4 h-4 text-accent-2 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold text-ink truncate">Bot Sandbox</span>
            <span className="block text-[10px] text-ink-muted truncate">Try solo vs bots</span>
          </span>
        </button>

        {canCreateLive && (
          <button
            type="button"
            onClick={() => setSetupSheet('rejoin')}
            className="rounded-xl border border-accent-2/50 bg-surface px-3 py-2 text-left hover:border-accent-2 transition flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4 text-accent-2 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-ink truncate">Rejoin Game</span>
              <span className="block text-[10px] text-ink-muted truncate">3-word code or PIN</span>
            </span>
          </button>
        )}

        {!isDemoMode && pub.players[myUid] && (
          <button
            type="button"
            onClick={() => setSetupSheet('pin')}
            className="rounded-xl border border-border bg-surface px-3 py-2 text-left hover:border-accent-2/60 transition flex items-center gap-2"
          >
            <KeyRound className="w-4 h-4 text-accent-2 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-ink truncate">Seat &amp; PIN</span>
              <span className="block text-[10px] text-ink-muted truncate">
                {pub.players[myUid].displayName}{!isOrganiser ? ' · Leave' : ''}
              </span>
            </span>
          </button>
        )}

        {!isDemoMode && (
          <button
            type="button"
            onClick={() => setSetupSheet('hof')}
            className={`rounded-xl border border-border bg-surface px-3 py-2 text-left hover:border-accent-2/60 transition flex items-center gap-2 ${
              !canCreateLive && !pub.players[myUid] ? 'col-span-2' : ''
            }`}
          >
            <Trophy className="w-4 h-4 text-accent-2 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-ink truncate">Hall of Fame</span>
              <span className="block text-[10px] text-ink-muted truncate">Scores to beat</span>
            </span>
          </button>
        )}
      </div>

      {!isOrganiser && pub.players[myUid] && (
        <div className="rounded-xl border border-border bg-surface p-3 space-y-1.5">
          <div className="text-[10px] font-mono uppercase text-ink-muted">Your Profile Name</div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={24}
              value={organiserName}
              onChange={(e) => setOrganiserName(e.target.value)}
              className="flex-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
            />
            <button
              type="button"
              disabled={profileNameBusy || !organiserName.trim()}
              onClick={handleSaveProfileName}
              className="rounded-lg bg-accent-2 text-bg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {profileNameBusy ? 'Saving...' : 'Save'}
            </button>
          </div>
          {profileNameSaved && (
            <div className="text-[11px] text-success">Profile name saved.</div>
          )}
          {profileNameError && (
            <div className="text-[11px] text-danger">{profileNameError}</div>
          )}
        </div>
      )}

      {isOrganiser && (() => {
        const themeLabel =
          theme === 'traitors' ? 'The Castle' : theme === 'mafia' ? 'The Syndicate' : 'Black Flag';
        const presetLabel =
          gamePreset === 'cutthroat' ? 'Cutthroat' : gamePreset === 'tactical' ? 'Tactical' : 'Classic';
        const clockSummary = `${morningTime} · ${eveningTime} · ${nightTime}`;
        const parseMins = (hm: string, fb: string) => {
          const s = /^\d{1,2}:\d{2}$/.test(hm) ? hm : fb;
          const [h, m] = s.split(':').map(Number);
          return (h % 24) * 60 + (m % 60);
        };
        const toHm = (totalMins: number) => {
          const norm = ((totalMins % 1440) + 1440) % 1440;
          return `${String(Math.floor(norm / 60)).padStart(2, '0')}:${String(norm % 60).padStart(2, '0')}`;
        };
        const diffMins = (startHm: string, endHm: string, fbStart: string, fbEnd: string) => {
          const a = parseMins(startHm, fbStart);
          const b = parseMins(endHm, fbEnd);
          return b > a ? b - a : 1440 - a + b;
        };
        const fmtDur = (mins: number) => {
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          if (h === 0) return `${m}m`;
          return m === 0 ? `${h}h` : `${h}h ${m}m`;
        };
        const COMMON_TZS = [
          detectedTimezone,
          'Europe/London',
          'Europe/Dublin',
          'Europe/Paris',
          'Europe/Berlin',
          'America/New_York',
          'America/Chicago',
          'America/Denver',
          'America/Los_Angeles',
          'America/Toronto',
          'Australia/Sydney',
          'Pacific/Auckland',
          'Asia/Singapore',
          'Asia/Tokyo',
          'UTC',
        ].filter((tz, i, arr) => Boolean(tz) && arr.indexOf(tz) === i);
        const missionStart = morningTime;
        const missionDur = diffMins(missionStart, eveningTime, '07:30', '17:00');
        const eveningDur = diffMins(eveningTime, nightTime, '17:00', '21:00');
        const nightDur = diffMins(nightTime, morningTime, '21:00', '07:30');
        const durationChoices = (current: number, presets: number[]) =>
          [...new Set([current, ...presets])].sort((a, b) => a - b);

        return (
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-accent-2" />
                Host Setup
              </h2>
              <span className="text-[10px] font-mono uppercase text-ink-muted">
                Tap a card to edit
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSetupSheet('theme')}
                className="rounded-xl border border-border bg-bg p-2.5 text-left hover:border-accent-2/60 transition"
              >
                <div className="text-[10px] font-mono uppercase text-ink-muted">1. Theme &amp; Title</div>
                <div className="text-xs font-bold text-ink truncate mt-0.5">{themeLabel}</div>
                <div className="text-[10px] text-ink-muted truncate">
                  {tone === 'pg' ? 'PG / Light' : 'Gritty'} · {title || 'Alibi'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSetupSheet('preset')}
                className="rounded-xl border border-border bg-bg p-2.5 text-left hover:border-accent-2/60 transition"
              >
                <div className="text-[10px] font-mono uppercase text-ink-muted">2. Preset</div>
                <div className="text-xs font-bold text-accent-2 truncate mt-0.5">{presetLabel}</div>
                <div className="text-[10px] text-ink-muted truncate">
                  {joinedCount}p · {liveScaling.targetDays} days · {liveScaling.startingBullets} night {liveScaling.startingBullets === 1 ? 'attack' : 'attacks'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSetupSheet('clock')}
                className="rounded-xl border border-border bg-bg p-2.5 text-left hover:border-accent-2/60 transition"
              >
                <div className="text-[10px] font-mono uppercase text-ink-muted">3. Daily Clock</div>
                <div className="text-xs font-bold text-ink font-mono truncate mt-0.5">{clockSummary}</div>
                <div className="text-[10px] text-ink-muted truncate">Day 0: {day0Hours}h · {hostTimezone}</div>
              </button>

              <button
                type="button"
                onClick={() => setSetupSheet('more')}
                className="rounded-xl border border-border bg-bg p-2.5 text-left hover:border-accent-2/60 transition"
              >
                <div className="text-[10px] font-mono uppercase text-ink-muted">More Settings</div>
                <div className="text-xs font-bold text-ink truncate mt-0.5">
                  {earlyAutoAdvance ? 'Early finish ON' : 'Fixed clock'}
                </div>
                <div className="text-[10px] text-ink-muted truncate">
                  Ready {readyCheckMinutes}m · {winRateHandicapsEnabled ? 'Handicaps ON' : 'No handicaps'}
                </div>
              </button>
            </div>

            {liveError && <div className="text-xs text-danger font-medium">{liveError}</div>}
            {settingsSaved && (
              <div className="text-xs text-success font-medium">
                Settings updated! You can keep adjusting them anytime before signups close.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={creatingLive}
                onClick={handleSaveSettings}
                className="rounded-lg border border-border bg-surface-alt py-2 px-3 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {creatingLive ? 'Saving...' : 'Save Settings'}
              </button>
              <button
                type="button"
                disabled={!canStart || creatingLive}
                onClick={async () => {
                  await handleSaveSettings();
                  await gameService.advancePhase(pub.gameId, { phase: pub.phase, day: pub.day });
                }}
                className="rounded-lg bg-accent text-white py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-45"
              >
                <Play className="w-3.5 h-3.5" />
                {canStart
                  ? canCreateLive
                    ? 'Start Demo'
                    : 'Close & Start'
                  : `Need ${4 - joinedCount} More`}
              </button>
            </div>

            <ModalSheet
              open={setupSheet === 'theme'}
              onClose={() => setSetupSheet(null)}
              title="Theme, Tone & Title"
              subtitle="All three themes share identical rules — only names and art change."
            >
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-mono uppercase text-ink-muted">Game Title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono uppercase text-ink-muted">Your Name</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={24}
                      value={organiserName}
                      onChange={(e) => setOrganiserName(e.target.value)}
                      className="w-full min-w-0 rounded-lg border border-border bg-bg px-2.5 py-2 text-sm text-ink"
                    />
                    <button
                      type="button"
                      disabled={profileNameBusy || !organiserName.trim()}
                      onClick={handleSaveProfileName}
                      title="Save name to your profile"
                      className="shrink-0 rounded-lg border border-border bg-surface-alt px-2.5 py-2 text-[11px] font-semibold text-ink hover:opacity-90 disabled:opacity-50"
                    >
                      {profileNameBusy ? '…' : 'Save'}
                    </button>
                  </div>
                  {profileNameSaved && (
                    <div className="text-[10px] text-success">Saved to your profile.</div>
                  )}
                  {profileNameError && (
                    <div className="text-[10px] text-danger">{profileNameError}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['traitors', 'mafia', 'pirates'] as ThemeId[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      theme === t ? 'border-accent bg-surface-alt' : 'border-border bg-bg opacity-75'
                    }`}
                  >
                    <div className="font-display font-bold text-xs">
                      {t === 'traitors' ? 'The Castle' : t === 'mafia' ? 'The Syndicate' : 'Black Flag'}
                    </div>
                    <div className="text-[10px] text-ink-muted leading-tight mt-0.5">
                      {t === 'traitors'
                        ? 'Faithful & Traitors'
                        : t === 'mafia'
                        ? '1970s NY Mafia'
                        : 'Golden Age Pirates'}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono uppercase text-ink-muted">Copy Tone</span>
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value as ToneId)}
                  className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-mono"
                >
                  <option value="pg">PG / Light</option>
                  <option value="gritty">Gritty</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setSetupSheet(null)}
                className="w-full rounded-lg bg-accent text-white py-2 text-xs font-semibold"
              >
                Done
              </button>
            </ModalSheet>

            <ModalSheet
              open={setupSheet === 'preset'}
              onClose={() => setSetupSheet(null)}
              title="Game Preset & Squad Format"
              subtitle="Scales automatically when Day 1 begins."
            >
              <GameSetupCard
                theme={theme}
                players={joinedCount}
                experience={experience}
                setup={setup}
                preset={gamePreset}
                singleSquadWatchtower={singleSquadWatchtower}
                onPreset={setGamePreset}
                onSingleSquadWatchtower={setSingleSquadWatchtower}
                onExperience={setExperience}
                onSetup={setSetup}
              />
              <button
                type="button"
                onClick={() => setSetupSheet(null)}
                className="w-full rounded-lg bg-accent text-white py-2 text-xs font-semibold"
              >
                Done
              </button>
            </ModalSheet>

            <ModalSheet
              open={setupSheet === 'clock'}
              onClose={() => setSetupSheet(null)}
              title="Daily Clock & Time Zone"
              subtitle="Set each phase's start time or duration — the next phase shifts automatically."
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono uppercase text-ink-muted">
                  Day 0 Prep Window
                  <InfoTip
                    title="Day 0 Prep Window"
                    text="How long players have to fill in their Day 0 answers before Day 1 automatically begins. Default is 24 hours so you can start Day 0 today and begin Day 1 tomorrow."
                  />
                </span>
                <select
                  value={day0Hours}
                  onChange={(e) => setDay0Hours(Number(e.target.value))}
                  className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-mono"
                >
                  <option value={24}>24 Hours (Tomorrow)</option>
                  <option value={12}>12 Hours</option>
                  <option value={2}>2 Hours (Quick)</option>
                </select>
              </div>

              <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase text-ink-muted">
                    Daily Phase Schedule
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMorningTime(NEW_GAME_SCHEDULE_TIMES.morning);
                      setMiddayTime(NEW_GAME_SCHEDULE_TIMES.midday);
                      setEveningTime(NEW_GAME_SCHEDULE_TIMES.evening);
                      setNightTime(NEW_GAME_SCHEDULE_TIMES.night);
                      setHostTimezone(detectedTimezone);
                    }}
                    className="text-[10px] font-mono text-accent-2 hover:underline"
                  >
                    Reset defaults
                  </button>
                </div>

                <label className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted shrink-0">Time Zone</span>
                  <select
                    value={hostTimezone}
                    onChange={(e) => setHostTimezone(e.target.value)}
                    className="rounded-lg border border-border bg-surface px-2 py-1 text-xs font-mono text-ink max-w-[65%]"
                  >
                    {COMMON_TZS.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz === detectedTimezone ? `${tz} (Your device)` : tz}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1.5 text-xs">
                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded border border-border bg-surface px-2.5 py-1.5">
                    <span className="text-ink font-medium truncate">Day (Mission)</span>
                    <input
                      type="time"
                      value={missionStart}
                      onChange={(e) => {
                        setMorningTime(e.target.value);
                        setMiddayTime(toHm(parseMins(e.target.value, '07:30') + 30));
                      }}
                      className="bg-transparent font-mono text-xs text-ink"
                    />
                    <select
                      aria-label="Day (Mission) duration"
                      value={missionDur}
                      onChange={(e) =>
                        setEveningTime(toHm(parseMins(missionStart, '07:30') + Number(e.target.value)))
                      }
                      className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-ink-muted"
                    >
                      {durationChoices(missionDur, [120, 180, 240, 300, 360, 420, 480, 540, 570, 600]).map((m) => (
                        <option key={m} value={m}>
                          {fmtDur(m)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded border border-border bg-surface px-2.5 py-1.5">
                    <span className="text-ink font-medium truncate">Evening (Vote)</span>
                    <input
                      type="time"
                      value={eveningTime}
                      onChange={(e) => setEveningTime(e.target.value)}
                      className="bg-transparent font-mono text-xs text-ink"
                    />
                    <select
                      aria-label="Evening (Vote) duration"
                      value={eveningDur}
                      onChange={(e) =>
                        setNightTime(toHm(parseMins(eveningTime, '17:00') + Number(e.target.value)))
                      }
                      className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-ink-muted"
                    >
                      {durationChoices(eveningDur, [120, 180, 240, 300, 360, 420, 480]).map((m) => (
                        <option key={m} value={m}>
                          {fmtDur(m)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded border border-border bg-surface px-2.5 py-1.5">
                    <span className="text-ink font-medium truncate">Night</span>
                    <input
                      type="time"
                      value={nightTime}
                      onChange={(e) => setNightTime(e.target.value)}
                      className="bg-transparent font-mono text-xs text-ink"
                    />
                    <span className="font-mono text-[11px] text-ink-muted px-1.5">
                      {fmtDur(nightDur)}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSetupSheet(null)}
                className="w-full rounded-lg bg-accent text-white py-2 text-xs font-semibold"
              >
                Done
              </button>
            </ModalSheet>

            <ModalSheet
              open={setupSheet === 'more'}
              onClose={() => setSetupSheet(null)}
              title="More Settings & Prompts"
              subtitle="Optional host tuning before the game begins."
            >
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-border bg-bg p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-muted">Ready Check timer</span>
                    <select
                      value={readyCheckMinutes}
                      onChange={(e) => setReadyCheckMinutes(Number(e.target.value))}
                      className="rounded border border-border bg-surface px-2 py-1 font-mono text-xs text-ink"
                    >
                      {[5, 10, 15, 30, 60].map((m) => (
                        <option key={m} value={m}>
                          {m} min
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-muted">Who must be Ready</span>
                    <select
                      value={readyCheckScope}
                      onChange={(e) => setReadyCheckScope(e.target.value as 'actors' | 'living' | 'all')}
                      className="rounded border border-border bg-surface px-2 py-1 text-xs text-ink"
                    >
                      <option value="living">All remaining living players</option>
                      <option value="actors">Living players with actions left</option>
                      <option value="all">All players (incl. eliminated)</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Move on early when everyone&apos;s in
                    <InfoTip title="Move on early" text={EARLY_FINISH_HELP} />
                  </span>
                  <input
                    type="checkbox"
                    checked={earlyAutoAdvance}
                    onChange={(e) => setEarlyAutoAdvance(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Mission wheel
                    <InfoTip
                      title="Mission wheel"
                      text="A wheel shows which mission comes up each day. Turn it off to go straight to the short explanation. Either way, the same missions come up."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={missionWheel}
                    onChange={(e) => setMissionWheel(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Player Win-Rate Handicaps
                    <InfoTip
                      title="Player Win-Rate Handicaps"
                      text="Uses logged player win rates across games to balance starting resources: players with a 60%+ win rate (over 2+ games) start with $50 Gold/Cash, while players at 35% or lower start with $150."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={winRateHandicapsEnabled}
                    onChange={(e) => setWinRateHandicapsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <div>
                  <label className="font-mono uppercase text-ink-muted block mb-1">
                    Host Bonus Question (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={customPromptsText}
                    onChange={(e) => setCustomPromptsText(e.target.value)}
                    placeholder="Optional group-specific question (1 per line, max 120 chars)..."
                    className="w-full rounded-lg border border-border bg-bg p-2 text-xs text-ink"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSetupSheet(null)}
                className="w-full rounded-lg bg-accent text-white py-2 text-xs font-semibold"
              >
                Done
              </button>
            </ModalSheet>
          </div>
        );
      })()}

      {/* Players & Auto-Scaling Modal */}
      <ModalSheet
        open={setupSheet === 'players'}
        onClose={() => setSetupSheet(null)}
        title={`Players Joined (${joinedCount} / 30)`}
        subtitle={joinedCount < 4 ? `Need ${4 - joinedCount} more to start` : `Auto-scaling: ${liveScaling.bracketLabel}`}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
            {(() => {
              const resolvedHostUid = pub.hostUid || (isOrganiser ? myUid : undefined);
              const sortedPlayers = [...joinedPlayers].sort((a, b) => {
                if (resolvedHostUid) {
                  if (a.uid === resolvedHostUid) return -1;
                  if (b.uid === resolvedHostUid) return 1;
                }
                return a.displayName.localeCompare(b.displayName);
              });
              return sortedPlayers.map((p, idx) => {
                const isHostSeat = resolvedHostUid
                  ? p.uid === resolvedHostUid
                  : isDemoMode && idx === 0;
                return (
                  <span
                    key={p.uid}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 py-1 text-xs"
                  >
                    <span>{p.displayName}</span>
                    {isHostSeat ? (
                      <span className="text-[10px] font-mono text-accent-2 uppercase">Host</span>
                    ) : (
                      isOrganiser &&
                      p.uid !== myUid && (
                        <button
                          type="button"
                          onClick={() => gameService.removeLobbyPlayer(pub.gameId, p.uid)}
                          aria-label={`Remove ${p.displayName}`}
                          title={`Remove ${p.displayName}`}
                          className="rounded-full p-0.5 text-ink-muted hover:text-danger hover:bg-surface-alt transition"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )
                    )}
                  </span>
                );
              });
            })()}
          </div>

          {isDemoMode && (
            <div className="space-y-2 pt-2 border-t border-border">
              <form onSubmit={handleSimulateJoin} className="flex gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={simPlayerName}
                  onChange={(e) => setSimPlayerName(e.target.value)}
                  placeholder="Add a player by name..."
                  className="flex-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-border bg-surface-alt px-3 py-1.5 text-xs font-semibold flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add
                </button>
              </form>
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => gameService.addDemoBots(8)}
                  className="rounded-lg border border-border bg-bg px-2.5 py-1 text-accent-2 hover:bg-surface-alt"
                >
                  + Fill 8 Test Players
                </button>
                {joinedCount > 1 && (
                  <button
                    type="button"
                    onClick={() => gameService.clearDemoBots()}
                    className="rounded-lg border border-border bg-bg px-2.5 py-1 text-ink-muted hover:text-danger"
                  >
                    Clear to Host Only
                  </button>
                )}
              </div>
              {simError && <div className="text-xs text-danger">{simError}</div>}
            </div>
          )}

          <div className="rounded-lg border border-border bg-bg p-3 text-xs font-mono grid grid-cols-2 gap-1.5 text-ink-muted">
            <div>
              Hidden: <span className="text-ink">{liveScaling.hiddenCount}</span>
              <InfoTip
                title="Hidden Team"
                text="Secret traitors working together to sabotage missions, and take out the Loyal team before they are found."
              />
            </div>
            <div>
              Squads/Day: <span className="text-ink">{liveScaling.dailySquads}</span>
            </div>
            <div className="col-span-2">
              Failed mission:{' '}
              <span className="text-ink">
                {liveScaling.dangerMeter === false ? '+1 name who can be attacked' : `+${liveScaling.sabotageDelta}%`}
              </span>
              <InfoTip
                title="Sabotage"
                text="During daily missions, Hidden players can secretly sabotage their squad. With 4–7 players a failure adds a name to the list of players who can be attacked (Shortlist); in bigger games it raises the Danger meter."
              />
            </div>
            <div className="col-span-2 text-[11px] text-accent-2 mt-1">
              {progressiveUnlocks
                ? 'Progressive mode: Day 1 starts with core roles, missions, and voting; enabled extras unlock on Days 2–3.'
                : 'All enabled features active from Day 1.'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSetupSheet(null)}
            className="w-full rounded-lg bg-accent text-white py-2 text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </ModalSheet>

      {/* Bot Sandbox Modal */}
      <ModalSheet
        open={setupSheet === 'sandbox'}
        onClose={() => setSetupSheet(null)}
        title="Try Solo vs Bots"
        subtitle="Test phases, roles & settings locally without affecting live games"
      >
        <BotSandboxLauncher
          bare
          defaultTheme={theme}
          defaultName={organiserName}
          inLiveLobby={!isDemoMode}
          onBeforeLaunch={!isDemoMode ? onLeaveLobby : undefined}
        />
      </ModalSheet>

      {/* Rejoin Game Modal */}
      {canCreateLive && (
        <ModalSheet
          open={setupSheet === 'rejoin'}
          onClose={() => setSetupSheet(null)}
          title="Rejoin Existing Game"
          subtitle="Enter your 3-word game code (e.g. amber-castle-fox) or paste a link"
        >
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={rejoinGameInput}
                onChange={(e) => {
                  setRejoinGameInput(e.target.value);
                  setFoundGame(null);
                  setRejoinError(null);
                }}
                placeholder="3-word code (e.g. amber-castle-fox) or link..."
                className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-xs text-ink"
              />
              <button
                type="button"
                disabled={rejoining || !rejoinGameInput.trim()}
                onClick={async () => {
                  setRejoinError(null);
                  const raw = rejoinGameInput.trim();
                  let targetCodeOrId = raw;
                  let transferToken = '';
                  try {
                    if (raw.includes('?')) {
                      const parsed = new URL(raw.startsWith('http') ? raw : `https://x.com/${raw}`);
                      targetCodeOrId = parsed.searchParams.get('game') || raw;
                      transferToken = parsed.searchParams.get('transfer') || '';
                    }
                  } catch {
                    const match = raw.match(/game=([^&\s]+)/);
                    if (match) targetCodeOrId = decodeURIComponent(match[1]);
                    const tMatch = raw.match(/transfer=([^&\s]+)/);
                    if (tMatch) transferToken = decodeURIComponent(tMatch[1]);
                  }
                  if (transferToken && targetCodeOrId) {
                    setRejoining(true);
                    try {
                      await gameService.claimSeatTransfer(targetCodeOrId, transferToken);
                      setRejoining(false);
                      onGameCreated?.(targetCodeOrId);
                    } catch (err) {
                      setRejoining(false);
                      setRejoinError(
                        err instanceof Error ? err.message : 'Could not claim transfer link.'
                      );
                    }
                    return;
                  }
                  setRejoining(true);
                  try {
                    const info = await gameService.lookupGameByCode(targetCodeOrId);
                    setFoundGame(info);
                    setRejoinName('');
                    setRejoinPin('');
                  } catch (err) {
                    setRejoinError(
                      err instanceof Error ? err.message : 'Could not find that game.'
                    );
                  } finally {
                    setRejoining(false);
                  }
                }}
                className="shrink-0 rounded-lg bg-surface-alt border border-accent-2/60 px-3 py-2 text-xs font-semibold text-accent-2 disabled:opacity-50"
              >
                {rejoining ? '...' : rejoinGameInput.includes('transfer=') ? 'Claim' : 'Find Game'}
              </button>
            </div>

            {foundGame && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setRejoinError(null);
                  const selected = foundGame.players.find(
                    (p) => p.displayName.toLowerCase() === rejoinName.trim().toLowerCase()
                  );
                  if (!selected) {
                    setRejoinError('Tap your name from the list above.');
                    return;
                  }
                  if (!selected.hasPin && !selected.pinResetOpen) {
                    setRejoinError(NO_PIN_RECLAIM_MESSAGE);
                    return;
                  }
                  if (!selected.hasPin) {
                    const check = validateHardenedPin(rejoinPin);
                    if (!check.valid) {
                      setRejoinError(check.reason || 'Choose a stronger 4-digit PIN.');
                      return;
                    }
                  }
                  setRejoining(true);
                  const res = await gameService.reclaimSeatByPin(
                    foundGame.gameId,
                    selected.displayName,
                    rejoinPin
                  );
                  setRejoining(false);
                  if (!res.ok) {
                    setRejoinError(res.error || 'Could not reconnect your seat.');
                    return;
                  }
                  onGameCreated?.(foundGame.gameId);
                }}
                className="space-y-2.5 rounded-lg border border-border bg-bg p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <strong className="text-ink">{foundGame.title}</strong>
                  <span className="font-mono text-[10px] text-accent-2">{foundGame.roomCode}</span>
                </div>
                <div className="text-[11px] text-ink-muted">Tap your name:</div>
                <div className="flex flex-wrap gap-1.5">
                  {foundGame.players.map((p) => {
                    const isSel = rejoinName.toLowerCase() === p.displayName.toLowerCase();
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => {
                          setRejoinName(p.displayName);
                          setRejoinPin('');
                          setRejoinError(null);
                        }}
                        className={`rounded-full border px-2.5 py-1 text-xs transition ${
                          isSel
                            ? 'border-accent-2 bg-surface-alt text-accent-2 font-semibold'
                            : 'border-border bg-surface text-ink hover:border-accent-2/60'
                        }`}
                      >
                        {p.displayName}
                      </button>
                    );
                  })}
                </div>

                {rejoinName && (() => {
                  const selected = foundGame.players.find(
                    (p) => p.displayName.toLowerCase() === rejoinName.toLowerCase()
                  );
                  const needsNewPin = selected && !selected.hasPin;
                  if (needsNewPin && !selected.pinResetOpen) {
                    return (
                      <div className="pt-1 border-t border-border text-[11px] text-ink-muted">
                        {NO_PIN_RECLAIM_MESSAGE}
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-1.5 pt-1 border-t border-border">
                      <label className="text-[11px] font-mono text-ink-muted block">
                        {needsNewPin
                          ? `No PIN set for ${selected.displayName} — set a 4-digit PIN to join:`
                          : `Enter ${selected?.displayName}'s 4-digit PIN:`}
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={rejoinPin}
                        onChange={(e) => setRejoinPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-mono tracking-widest text-ink"
                      />
                      <button
                        type="submit"
                        disabled={rejoining || rejoinPin.length !== 4}
                        className="w-full rounded-lg bg-accent-2 text-bg font-semibold py-2 text-xs disabled:opacity-50"
                      >
                        {rejoining
                          ? 'Connecting...'
                          : needsNewPin
                          ? 'Set PIN & Join Game'
                          : 'Reconnect My Seat Here'}
                      </button>
                    </div>
                  );
                })()}
              </form>
            )}

            {rejoinError && <div className="text-xs text-danger font-medium">{rejoinError}</div>}
          </div>
        </ModalSheet>
      )}

      {/* WhatsApp Pitch & Signup Window Modal */}
      <ModalSheet
        open={setupSheet === 'pitch'}
        onClose={() => setSetupSheet(null)}
        title={isOrganiser ? 'WhatsApp Pitch & Signup Window' : 'WhatsApp Explainer'}
        subtitle="Share a quick intro before people join"
      >
        <div className="space-y-3 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-muted">
                Gauging interest first? Copy a ready-to-send WhatsApp explainer.
              </span>
              <button
                type="button"
                onClick={() => setShowPitchPreview((v) => !v)}
                className="shrink-0 text-[11px] font-mono text-accent-2 underline"
              >
                {showPitchPreview ? 'Hide' : 'Preview'}
              </button>
            </div>
            {showPitchPreview && (
              <pre className="whitespace-pre-wrap font-sans text-[11px] text-ink-muted bg-bg rounded p-2.5 border border-border max-h-48 overflow-y-auto">
                {whatsAppPitchText}
              </pre>
            )}
            <button
              type="button"
              onClick={handleCopyPitch}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-alt py-2 px-3 text-xs font-semibold text-ink hover:opacity-90"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedPitch
                ? 'Copied Game Explanation for WhatsApp!'
                : 'Copy Game Explanation for WhatsApp'}
            </button>
          </div>

          {isOrganiser && (
            <div className="space-y-1.5 pt-2.5 border-t border-border">
              <div className="text-[11px] font-mono uppercase text-ink-muted">
                Signup Window (closes automatically)
              </div>
              <div className="grid grid-cols-5 gap-1">
                {DEADLINE_OPTIONS.map((opt) => (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => handleUpdateDeadlineNow(opt.hours)}
                    className={`rounded border py-1.5 text-[11px] font-mono ${
                      joinHours === opt.hours && !customDeadline
                        ? 'border-accent-2 bg-surface-alt text-accent-2 font-bold'
                        : 'border-border bg-bg text-ink-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="datetime-local"
                value={customDeadline}
                onChange={(e) => {
                  setCustomDeadline(e.target.value);
                  const ts = new Date(e.target.value).getTime();
                  if (!Number.isNaN(ts) && ts > Date.now() + 60_000) {
                    gameService.setJoinDeadline(pub.gameId, ts);
                  }
                }}
                aria-label="Custom signup close date and time"
                className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-mono text-ink"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setSetupSheet(null)}
            className="w-full rounded-lg bg-accent text-white py-2 text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </ModalSheet>

      {/* Seat & PIN Modal */}
      {!isDemoMode && pub.players[myUid] && (
        <ModalSheet
          open={setupSheet === 'pin'}
          onClose={() => setSetupSheet(null)}
          title="Your Seat & 4-Digit PIN"
          subtitle={`Seated as ${pub.players[myUid].displayName}`}
        >
          <div className="space-y-3 text-xs">
            <p className="text-[11px] text-ink-muted">
              Set a 4-digit PIN so you can switch browsers (e.g. WhatsApp → Safari/Chrome or the installed app) without joining again.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setPinSaved(false);
                  setPinError(null);
                }}
                placeholder="4-digit PIN"
                className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-xs font-mono tracking-widest text-ink"
              />
              <button
                type="button"
                disabled={pinInput.length !== 4}
                onClick={async () => {
                  setPinError(null);
                  setPinSaved(false);
                  try {
                    await gameService.setPlayerPin(pub.gameId, pinInput);
                    setPinSaved(true);
                    setPinInput('');
                  } catch (err) {
                    setPinError(
                      err instanceof Error ? err.message : 'Could not save PIN.'
                    );
                  }
                }}
                className="rounded-lg bg-accent-2 text-bg px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-45"
              >
                Save PIN
              </button>
            </div>
            {pinSaved && (
              <div className="text-[11px] text-success font-medium">
                PIN saved! You can now tap &ldquo;Rejoin Game&rdquo; in any browser to move your seat over.
              </div>
            )}
            {pinError && <div className="text-[11px] text-danger">{pinError}</div>}

            {!isOrganiser && (
              <button
                type="button"
                disabled={leavingLobby}
                onClick={async () => {
                  const ok = window.confirm(
                    'Leave this lobby and remove your seat before the game starts?'
                  );
                  if (!ok) return;
                  setLeavingLobby(true);
                  try {
                    await gameService.leaveLobby(pub.gameId);
                    onLeaveLobby?.();
                  } catch (err) {
                    setPinError(
                      err instanceof Error ? err.message : 'Could not leave lobby.'
                    );
                  } finally {
                    setLeavingLobby(false);
                  }
                }}
                className="w-full rounded-lg border border-danger/60 bg-danger/10 py-2 text-xs font-semibold text-danger hover:opacity-90 disabled:opacity-50"
              >
                {leavingLobby ? 'Leaving...' : 'Leave Lobby'}
              </button>
            )}
          </div>
        </ModalSheet>
      )}

      {/* Hall of Fame Modal */}
      {!isDemoMode && (
        <ModalSheet
          open={setupSheet === 'hof'}
          onClose={() => setSetupSheet(null)}
          title="Hall of Fame"
          subtitle="Scores to beat from previous games"
        >
          <HallOfFameBoard initialSize={Math.max(4, joinedCount)} currency={copy.currencyName} />
        </ModalSheet>
      )}
    </div>
  );
};
