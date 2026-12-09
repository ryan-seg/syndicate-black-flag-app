import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Play, Settings2, Users } from 'lucide-react';
import { computeScalingProfile } from '../config/scaling';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { GameBundle, PresetId, ThemeId, ToneId } from '../types/game';
import { InfoTip } from './InfoTip';

interface LobbyViewProps {
  bundle: GameBundle;
  isDemoMode: boolean;
}

export const LobbyView: React.FC<LobbyViewProps> = ({ bundle, isDemoMode }) => {
  const { config, public: pub, invites, isOrganiser } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];

  const [theme, setTheme] = useState<ThemeId>(config.theme);
  const [preset, setPreset] = useState<PresetId>(config.preset);
  const [tone, setTone] = useState<ToneId>(config.tone);
  const [playerCount, setPlayerCount] = useState<number>(Object.keys(pub.players).length || 8);
  const [title, setTitle] = useState<string>(pub.title || 'Borough 75');

  const [progressiveUnlocks, setProgressiveUnlocks] = useState<boolean>(
    config.progressiveUnlocks ?? true
  );
  const [specialistsEnabled, setSpecialistsEnabled] = useState<boolean>(
    config.specialistsEnabled ?? config.preset !== 'casual'
  );
  const [wildcardsEnabled, setWildcardsEnabled] = useState<boolean>(
    config.wildcardsEnabled ?? config.preset !== 'casual'
  );
  const [signatureMechanicEnabled, setSignatureMechanicEnabled] = useState<boolean>(
    config.signatureMechanicEnabled ?? config.preset !== 'casual'
  );
  const [gossipEnabled, setGossipEnabled] = useState<boolean>(
    config.gossipEnabled ?? config.preset !== 'casual'
  );
  const [dyingDeclarationsEnabled, setDyingDeclarationsEnabled] = useState<boolean>(
    config.dyingDeclarationsEnabled ?? config.preset !== 'casual'
  );
  const [blindEliminations, setBlindEliminations] = useState<boolean>(
    config.blindEliminations ?? config.preset === 'hardcore'
  );
  const [firePitFinale, setFirePitFinale] = useState<boolean>(
    config.firePitFinale ?? config.theme === 'traitors'
  );

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customPromptsText, setCustomPromptsText] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const previewScaling = computeScalingProfile(playerCount);

  const handleSelectPreset = (next: PresetId) => {
    setPreset(next);
    if (next === 'casual') {
      setProgressiveUnlocks(true);
      setSpecialistsEnabled(false);
      setWildcardsEnabled(false);
      setSignatureMechanicEnabled(false);
      setGossipEnabled(false);
      setDyingDeclarationsEnabled(false);
      setBlindEliminations(false);
      setFirePitFinale(true);
    } else if (next === 'standard') {
      setProgressiveUnlocks(true);
      setSpecialistsEnabled(true);
      setWildcardsEnabled(true);
      setSignatureMechanicEnabled(true);
      setGossipEnabled(true);
      setDyingDeclarationsEnabled(true);
      setBlindEliminations(false);
      setFirePitFinale(true);
    } else {
      setProgressiveUnlocks(false);
      setSpecialistsEnabled(true);
      setWildcardsEnabled(true);
      setSignatureMechanicEnabled(true);
      setGossipEnabled(true);
      setDyingDeclarationsEnabled(true);
      setBlindEliminations(true);
      setFirePitFinale(true);
    }
  };

  const handleApplySetup = () => {
    const customPrompts = customPromptsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    gameService.createDemoGame({
      theme,
      preset,
      tone,
      playerCount,
      title,
      customPrompts,
      progressiveUnlocks,
      specialistsEnabled,
      wildcardsEnabled,
      signatureMechanicEnabled,
      firePitFinale,
      gossipEnabled,
      dyingDeclarationsEnabled,
      blindEliminations,
    });
  };

  const handleCopyInvite = async (token: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const presetLabels: Record<PresetId, { name: string; hint: string }> = {
    casual: { name: 'Basic', hint: 'Core loop only' },
    standard: { name: 'Standard', hint: 'Unlocks Day 2–3' },
    hardcore: { name: 'Full', hint: 'All active Day 1' },
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <img
              src="./icons/alibi-192.png"
              alt="Alibi"
              className="w-12 h-12 rounded-xl border border-border object-cover shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl font-bold leading-none">Alibi</h1>
              <div className="text-xs font-mono text-accent-2 mt-1">
                {copy.brandTitle} • {isDemoMode ? 'Staging Lobby' : 'Live Lobby'}
              </div>
            </div>
          </div>
          <span className="ink-stamp text-accent-2 shrink-0">{previewScaling.bracketLabel}</span>
        </div>
        <p className="text-xs text-ink-muted">{copy.omertaReminder}</p>
      </div>

      {isOrganiser && (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-accent-2" />
            Game Setup
          </h2>

          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase text-ink-muted">Game Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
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

          <div className="grid grid-cols-3 gap-2">
            {(['casual', 'standard', 'hardcore'] as PresetId[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleSelectPreset(p)}
                className={`rounded-lg border py-2 px-2 text-center transition ${
                  preset === p
                    ? 'border-accent-2 bg-surface-alt text-accent-2'
                    : 'border-border bg-bg text-ink-muted'
                }`}
              >
                <div className="text-xs font-mono uppercase font-bold">{presetLabels[p].name}</div>
                <div className="text-[10px] opacity-80">{presetLabels[p].hint}</div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <label className="text-xs font-mono uppercase text-ink-muted block mb-1">
                Players: {playerCount}
              </label>
              <input
                type="range"
                min={4}
                max={30}
                value={playerCount}
                onChange={(e) => setPlayerCount(Number(e.target.value))}
                className="w-full accent-[var(--color-accent)]"
              />
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-ink-muted block mb-1">Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as ToneId)}
                className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-mono"
              >
                <option value="pg">PG / Light</option>
                <option value="gritty">Gritty</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-bg p-3 text-xs font-mono grid grid-cols-2 gap-1.5 text-ink-muted">
            <div>
              Hidden: <span className="text-ink">{previewScaling.hiddenCount}</span>
              <InfoTip
                title="Hidden Team"
                text="Secret traitors working together to sabotage missions, push the Danger Meter to 100%, or eliminate the Loyal team."
              />
            </div>
            <div>
              Specialists:{' '}
              <span className="text-ink">
                {specialistsEnabled ? previewScaling.loyalSpecialists : 0}
              </span>
              <InfoTip
                title="Loyal Specialists"
                text="Loyal players given a 1-use secret ability (compare two players, inspect a ballot/squad, shield a teammate, or void a vote)."
              />
            </div>
            <div>
              Squads/Day: <span className="text-ink">{previewScaling.dailySquads}</span>
            </div>
            <div>
              Sabotage: <span className="text-ink">+{previewScaling.sabotageDelta}%</span>
              <InfoTip
                title="Sabotage"
                text="During daily missions, Hidden players can secretly sabotage their squad to spike the Danger Meter without revealing who did it."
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
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex items-center justify-between w-full text-xs font-mono uppercase text-ink-muted py-1"
          >
            <span>Customise Features & Prompts</span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="space-y-3 border-t border-border pt-3 text-xs">
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    <strong className="text-ink">Progressive Ramp-Up</strong>
                    <InfoTip
                      title="Progressive Ramp-Up"
                      text="Keeps Day 1 simple (just roles, missions, and voting), then introduces Specialist Powers & Wildcards on Day 2, and Signature Mechanics & Gossip on Day 3."
                    />
                    <span className="block text-[11px] text-ink-muted">
                      Start simple on Day 1; unlock extras on Days 2–3
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={progressiveUnlocks}
                    onChange={(e) => setProgressiveUnlocks(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Specialist Roles (Day 2+)
                    <InfoTip
                      title="Specialist Roles"
                      text="Gives selected Loyal players a single-use investigative, protective, or vote-blocking power."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={specialistsEnabled}
                    onChange={(e) => setSpecialistsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Daily Wildcards (Day 2+)
                    <InfoTip
                      title="Daily Wildcards"
                      text="A random 24-hour twist announced each morning—such as anonymous ballots, double mission stakes, or no night elimination."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={wildcardsEnabled}
                    onChange={(e) => setWildcardsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    {theme === 'mafia'
                      ? 'The Envelope (Bidding)'
                      : theme === 'pirates'
                      ? 'The Helm (Rotating Captain)'
                      : 'The Armoury (Shield & Dagger)'}{' '}
                    (Day 3+)
                    <InfoTip
                      title={
                        theme === 'mafia'
                          ? 'The Envelope'
                          : theme === 'pirates'
                          ? 'The Helm'
                          : 'The Armoury'
                      }
                      text={
                        theme === 'pirates'
                          ? 'Each morning a rotating Captain is chosen to rearrange mission squads and break tied votes at The Parley.'
                          : theme === 'traitors'
                          ? 'Clean Missions earn Gold. At night, players blindly bid for a Shield (blocks Murder), Dagger (+1 Round Table vote), or Seer’s Peek.'
                          : 'Clean missions earn Dirty Cash. At night, players blindly bid for one-use perks: night protection, an extra vote, or a leaked squad count.'
                      }
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={signatureMechanicEnabled}
                    onChange={(e) => setSignatureMechanicEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    {theme === 'mafia'
                      ? 'Street Whispers'
                      : theme === 'pirates'
                      ? 'Tavern Rumours'
                      : 'Castle Whispers'}{' '}
                    (Day 3+)
                    <InfoTip
                      title="Anonymous Gossip"
                      text="Players can submit a short 100-character anonymous tip each day. 2–3 random notes are published in the next morning's briefing."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={gossipEnabled}
                    onChange={(e) => setGossipEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Dying Declarations
                    <InfoTip
                      title="Dying Declarations"
                      text="When eliminated, a player writes a 140-character final message before joining the eliminated lounge."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={dyingDeclarationsEnabled}
                    onChange={(e) => setDyingDeclarationsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Fire-Pit Finale (End Game vs. Banish)
                    <InfoTip
                      title="Fire-Pit Finale"
                      text="At the Finale, remaining players vote to End Game or Banish Again until unanimous or down to the final two—just like The Traitors."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={firePitFinale}
                    onChange={(e) => setFirePitFinale(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>
                    Blind Eliminations (hide faction on exit)
                    <InfoTip
                      title="Blind Eliminations"
                      text="When a player is voted out, their true team stays hidden until the end of the game."
                    />
                  </span>
                  <input
                    type="checkbox"
                    checked={blindEliminations}
                    onChange={(e) => setBlindEliminations(e.target.checked)}
                    className="w-4 h-4 accent-[var(--color-accent)]"
                  />
                </label>

                {!specialistsEnabled && blindEliminations && (
                  <div className="rounded-lg border border-accent-2/60 bg-bg p-2 text-[11px] text-accent-2">
                    Balance tip: Turning off Specialists while Blind Eliminations is ON makes it much harder for Loyal players to gather clues.
                  </div>
                )}
              </div>

              <div>
                <label className="font-mono uppercase text-ink-muted block mb-1">
                  Custom Day-0 Prompts (1 per line, max 5)
                </label>
                <textarea
                  rows={3}
                  value={customPromptsText}
                  onChange={(e) => setCustomPromptsText(e.target.value)}
                  placeholder="Who in the group is most likely to double-park a getaway car?"
                  className="w-full rounded-lg border border-border bg-bg p-2 text-xs text-ink"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleApplySetup}
              className="rounded-lg border border-border bg-surface-alt py-2.5 px-3 text-xs font-semibold hover:opacity-90"
            >
              Apply Setup
            </button>
            <button
              type="button"
              onClick={() => gameService.advancePhase(pub.gameId)}
              className="rounded-lg bg-accent text-white py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-95"
            >
              <Play className="w-3.5 h-3.5" />
              Start Day-0 Intake
            </button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <Users className="w-4 h-4 text-accent-2" />
            Invite Seats ({invites.length})
          </h3>
          <span className="text-[11px] font-mono text-ink-muted">Single-use links</span>
        </div>
        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
          {invites.map((inv) => {
            const url = gameService.getInviteUrl(pub.gameId, inv);
            return (
              <div
                key={inv.token}
                className="flex items-center justify-between rounded-lg border border-border bg-bg px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold">{inv.seatName}</span>
                  {inv.isOrganiser && (
                    <span className="ml-2 text-[10px] font-mono text-accent-2 uppercase">Organiser</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyInvite(inv.token, url)}
                  className="flex items-center gap-1 text-ink-muted hover:text-ink font-mono"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedToken === inv.token ? 'Copied!' : 'Invite'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
