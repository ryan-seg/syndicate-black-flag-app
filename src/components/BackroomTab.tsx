import { plainReceipt } from '../services/plainWords';
import React, { useEffect, useState } from 'react';
import { Lock, NotebookPen, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { MISSIONS } from '../config/missions';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import {
  loadSuspectNotes,
  saveSuspectNotes,
  subscribeSuspectNotes,
  type SuspectNoteEntry,
} from '../services/suspectNotes';
import { GameBundle } from '../types/game';
import { InfoTip } from './InfoTip';
import { PredictionCard } from './PredictionCard';
import { awaitingSideReveal, isV10 } from '../config/unlocks';
import { ledgerEmptyHint } from '../services/activeSettingsSummary';

interface BackroomTabProps {
  bundle: GameBundle;
  coverIdActive: boolean;
}

export const BackroomTab: React.FC<BackroomTabProps> = ({ bundle, coverIdActive }) => {
  const {
    config,
    public: pub,
    secret,
    covertMessages,
    counterIntelUsed,
    eliminatedMessages,
    myUid,
  } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const me = pub.players[myUid];

  const [msgText, setMsgText] = useState('');
  const [finalWords, setFinalWords] = useState('');
  const [counterMode, setCounterMode] = useState<'spoof' | 'delay_spike'>('delay_spike');
  const [ghostPick, setGhostPick] = useState<string>(me?.ghostPredictionUid || '');
  const [ghostSaved, setGhostSaved] = useState(false);
  const [shadowScore, setShadowScore] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(`alibi_shadow_score_${pub.gameId}_${myUid}`) || 0);
    } catch {
      return 0;
    }
  });
  const [shadowPlayedDay, setShadowPlayedDay] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(`alibi_shadow_day_${pub.gameId}_${myUid}`) || 0);
    } catch {
      return 0;
    }
  });
  const [spoofTargetUid, setSpoofTargetUid] = useState<string>('');

  const isEliminated = me?.status === 'ELIMINATED';
  const needsDyingDeclaration =
    isEliminated && config.dyingDeclarationsEnabled && !me?.dyingDeclaration;
  const awaitingReveal = awaitingSideReveal(config, pub, myUid);
  const isTrueHidden = secret?.faction === 'HIDDEN' && !coverIdActive && !isEliminated;
  const activePlayers = Object.values(pub.players).filter(
    (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  );

  const decoyRole =
    config.theme === 'mafia'
      ? ROLES.soldier
      : config.theme === 'pirates'
      ? ROLES.corsair
      : ROLES.faithful;
  const displayedRole =
    coverIdActive && secret?.faction === 'HIDDEN'
      ? decoyRole
      : secret
      ? ROLES[secret.roleId]
      : decoyRole;

  const handleSend = async (channel: 'covert' | 'eliminated') => {
    if (!msgText.trim()) return;
    await gameService.sendChat(
      pub.gameId,
      channel,
      myUid,
      me?.displayName ?? 'Player',
      msgText
    );
    setMsgText('');
  };

  if (isEliminated) {
    return (
      <div className="space-y-4 pb-24">
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <div className="text-xs font-mono uppercase text-danger">{copy.eliminatedZone}</div>
          <h2 className="font-display text-lg font-bold">Eliminated Lounge</h2>
          <p className="text-xs text-ink-muted">
            Lock your Ghost Detective pick, leave your final words, or chat with other eliminated players.
          </p>
        </div>

        {needsDyingDeclaration ? (
          <div className="rounded-xl border border-accent bg-surface p-4 space-y-3">
            <div className="text-xs font-mono uppercase text-accent-2 font-bold">
              {copy.finalWordsName} Required (140 chars)
            </div>
            <p className="text-xs text-ink-muted">
              Lock your final words before entering {copy.eliminatedZone} chat.
              {awaitingReveal && ' Everyone sees them, so don’t say which side you were on.'}
            </p>
            <textarea
              rows={2}
              maxLength={140}
              value={finalWords}
              onChange={(e) => setFinalWords(e.target.value)}
              placeholder="Leave your parting clue or bluff..."
              className="w-full rounded-lg border border-border bg-bg p-2.5 text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => {
                if (finalWords.trim()) {
                  gameService.submitDyingDeclaration(pub.gameId, myUid, finalWords);
                }
              }}
              className="w-full rounded-lg bg-accent text-white font-semibold py-2 text-xs"
            >
              Lock {copy.finalWordsName}
            </button>
          </div>
        ) : awaitingReveal ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
            This opens in the morning. Until then, keep your side to yourself.
          </div>
        ) : (
          <>
            {isV10(config) && pub.phase !== 'FINALE' && pub.phase !== 'DEBRIEF' && <PredictionCard bundle={bundle} />}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
              <div className="text-xs font-mono uppercase text-accent-2 font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Ghost Detective Prediction
              </div>
              <p className="text-[11px] text-ink-muted">
                Lock in who you think is one of {copy.hiddenFaction} for the Ghost Detective
                award on the Debrief screen.
              </p>
              <div className="flex gap-2">
                <select
                  value={ghostPick}
                  onChange={(e) => {
                    setGhostPick(e.target.value);
                    setGhostSaved(false);
                  }}
                  className="flex-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs"
                >
                  <option value="">Pick a suspect...</option>
                  {activePlayers.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!ghostPick}
                  onClick={async () => {
                    await gameService.submitGhostPrediction(pub.gameId, ghostPick);
                    setGhostSaved(true);
                  }}
                  className="rounded-lg bg-accent-2 text-bg px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
                >
                  {ghostSaved || me?.ghostPredictionUid ? 'Locked' : 'Lock'}
                </button>
              </div>
            </div>

            {pub.currentSquads.length > 0 && (() => {
              const shadowMission =
                MISSIONS.find((m) => m.id === pub.currentSquads[0].missionId) ?? MISSIONS[0];
              const playedToday = shadowPlayedDay === pub.day;
              return (
                <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-accent-2 uppercase font-bold">
                      Shadow Leaderboard (Day {pub.day})
                    </span>
                    <span className="text-ink-muted">Score: {shadowScore} pts</span>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Play today&apos;s mission ({shadowMission.title}) for fun — isolated from live{' '}
                    {copy.dangerMeterName} and active squad tallies.
                  </p>
                  {playedToday ? (
                    <div className="text-xs text-success font-medium">
                      Shadow attempt logged for Day {pub.day}!
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const nextScore = shadowScore + 100;
                        setShadowScore(nextScore);
                        setShadowPlayedDay(pub.day);
                        try {
                          localStorage.setItem(
                            `alibi_shadow_score_${pub.gameId}_${myUid}`,
                            String(nextScore)
                          );
                          localStorage.setItem(
                            `alibi_shadow_day_${pub.gameId}_${myUid}`,
                            String(pub.day)
                          );
                        } catch {
                          // ignore
                        }
                      }}
                      className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-semibold text-ink hover:bg-surface-alt"
                    >
                      Play Today&apos;s Shadow Challenge (+100 pts)
                    </button>
                  )}
                </div>
              );
            })()}

            <div className="rounded-xl border border-border bg-surface p-3 space-y-3">
              {me?.dyingDeclaration && (
                <div className="rounded-lg border border-border bg-bg p-2.5 text-xs italic text-ink-muted">
                  Your {copy.finalWordsName}: “{me.dyingDeclaration}”
                </div>
              )}
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {eliminatedMessages.length === 0 ? (
                  <p className="text-xs text-ink-muted italic">No messages yet.</p>
                ) : (
                  eliminatedMessages.map((m) => (
                    <div key={m.id} className="rounded-lg bg-bg p-2 text-xs">
                      <span className="font-bold text-accent-2">{m.senderName}: </span>
                      <span>{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Chat with eliminated players..."
                  className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleSend('eliminated')}
                  className="rounded-lg bg-accent px-3 py-2 text-white"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24">
      {/* Role Card (switches to Loyal Decoy when Cover ID is active) */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-mono uppercase text-accent-2">
            Your Dossier
            <InfoTip
              title="Your Role"
              text={`Shows your secret team and role. If you are on the Hidden team, tap the ${copy.coverIdLabel} in the top-left header to silently switch your screen to a Loyal view.`}
            />
          </span>
          <span className="ink-stamp text-accent-2">
            {displayedRole.faction === 'LOYAL'
              ? copy.loyalBadgeStamp
              : displayedRole.faction === 'HIDDEN'
              ? copy.hiddenBadgeStamp
              : 'NEUTRAL'}
          </span>
        </div>
        <h2 className="font-display text-xl font-bold flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-accent-2" />
          {displayedRole.name}
        </h2>
        <p className="text-xs text-ink-muted">{displayedRole.abilityText}</p>
      </div>

      {/* The secret task lives here, not on Today, so a glance at Today shows nothing different */}

      {isTrueHidden && (
        <>
          <div className="rounded-xl border border-danger/50 bg-surface p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-danger font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                {copy.covertTab}
              </span>
              <span className="text-[10px] font-mono text-ink-muted">Hidden Team Only</span>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {covertMessages.length === 0 ? (
                <p className="text-xs text-ink-muted italic">
                  Coordinate sabotage and night strikes here.
                </p>
              ) : (
                covertMessages.map((m) => (
                  <div key={m.id} className="rounded-lg bg-bg p-2 text-xs">
                    <span className="font-bold text-danger">{m.senderName}: </span>
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder={`Message ${copy.covertTab}...`}
                className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => handleSend('covert')}
                className="rounded-lg bg-danger px-3 py-2 text-white"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Current missions never use this trick, so games dealt since rules v10 don't offer it */}
          {!isV10(config) && (
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-danger uppercase font-bold">
                {config.theme === 'mafia'
                  ? 'Planted Evidence'
                  : config.theme === 'pirates'
                  ? 'False Flag'
                  : 'The Blackmail'}{' '}
                (Shared 1x)
                <InfoTip
                  title={
                    config.theme === 'mafia'
                      ? 'Planted Evidence'
                      : config.theme === 'pirates'
                      ? 'False Flag'
                      : 'The Blackmail'
                  }
                  text={
                    config.specialistsEnabled
                      ? 'A one-time trick shared by the Hidden team: either make a Loyal player scan as Hidden for 1 night, or delay a sabotage Danger Meter spike by 1 day.'
                      : 'A one-time trick shared by the Hidden team: delay a sabotage Danger Meter spike by 1 day.'
                  }
                />
              </span>
              <span className="text-ink-muted">{counterIntelUsed ? 'USED' : 'READY'}</span>
            </div>
            {!counterIntelUsed && (
              <>
                <select
                  value={config.specialistsEnabled ? counterMode : 'delay_spike'}
                  onChange={(e) => setCounterMode(e.target.value as 'spoof' | 'delay_spike')}
                  className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs"
                >
                  <option value="delay_spike">Delay today’s sabotage meter spike by 1 day</option>
                  {config.specialistsEnabled && (
                    <option value="spoof">Spoof 1 Loyal player as Hidden for 1 night</option>
                  )}
                </select>
                {config.specialistsEnabled && counterMode === 'spoof' && (
                  <select
                    value={spoofTargetUid}
                    onChange={(e) => setSpoofTargetUid(e.target.value)}
                    className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Pick player to spoof...</option>
                    {activePlayers
                      .filter((p) => p.uid !== myUid)
                      .map((p) => (
                        <option key={p.uid} value={p.uid}>
                          {p.displayName}
                        </option>
                      ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={counterMode === 'spoof' && !spoofTargetUid}
                  onClick={() =>
                    gameService.submitCounterIntel(pub.gameId, counterMode, spoofTargetUid || null)
                  }
                  className="w-full rounded-lg bg-danger text-white font-semibold py-2 text-xs disabled:opacity-40"
                >
                  Deploy Counter-Intel
                </button>
              </>
            )}
          </div>
          )}
        </>
      )}

      <div className="space-y-3">
        {/* My Active Perks Summary (masked to a decoy empty state whenever Cover ID is on) */}
        {secret && (
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
            <div className="text-xs font-mono uppercase text-accent-2">My Secret Rewards (Tools)</div>
            {(() => {
              if (coverIdActive) {
                return (
                  <p className="text-xs text-ink-muted">
                    Nothing yet. Win one-use rewards (Tools) in missions.
                  </p>
                );
              }
              const perks: Array<{ label: string; detail: string }> = [];
              if (secret.activePerks?.alibi) {
                perks.push({
                  label: 'Night Shield',
                  detail: secret.activePerks.alibiExpiresDay
                    ? `Blocks one normal attack on Night ${secret.activePerks.alibiExpiresDay}`
                    : 'Blocks one normal attack. Lasts until used',
                });
              }
              if (secret.activePerks?.extraBallot) {
                perks.push({ label: 'Extra Ballot', detail: config.scaling?.gentleStart && pub.day <= 1 ? 'Saved for Day 2, when your vote counts twice' : 'Your next evening vote counts twice' });
              }
              if (secret.activePerks?.audit) {
                perks.push({ label: 'The Audit', detail: 'Use at night to check if two players are on the same side' });
              }
              if (secret.activePerks?.ledger) {
                perks.push({ label: 'The Ledger', detail: 'Use at night to see one player’s vote or count the Hidden on a team' });
              }
              if (secret.activePerks?.meetingPass) {
                perks.push({
                  label: 'Meeting Pass',
                  detail: 'Start one extra 1-on-1 WhatsApp chat today (even past the daily cap)',
                });
              }
              if (typeof secret.bonusGold === 'number' && secret.bonusGold > 0) {
                perks.push({
                  label: `+${secret.bonusGold} Bonus Gold`,
                  detail: 'For Black Market Auction',
                });
              }
              if (perks.length === 0) {
                return (
                  <p className="text-xs text-ink-muted">
                    Nothing yet. Win one-use rewards (Tools) in missions.
                  </p>
                );
              }
              return (
                <div className="grid grid-cols-1 gap-1.5">
                  {perks.map((pk) => (
                    <div
                      key={pk.label}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-ink">
                        {pk.detail} <strong>({pk.label})</strong>
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {/* Private Suspect Notes & Tags (synced with Roster, stored locally per game) */}
        <SuspectNotesCard
          gameId={pub.gameId}
          players={activePlayers.filter((p) => p.uid !== myUid)}
        />

        <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
          <div className="text-xs font-mono uppercase text-accent-2">
            {config.specialistsEnabled ? 'Detective Ledger & Intel' : 'Your Private Ledger'}
          </div>
          {!coverIdActive && secret && (secret.powerResults?.length ?? 0) > 0 ? (
            <div className="space-y-2">
              {secret.powerResults.map((res, idx) => (
                <div key={idx} className="rounded-lg border border-border bg-bg p-2.5 text-xs">
                  <span className="font-mono text-accent-2">Day {res.day}: </span>
                  <span>{plainReceipt(res.summary)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">{ledgerEmptyHint(config, copy)}</p>
          )}
        </div>
      </div>
    </div>
  );
};

const SuspectNotesCard: React.FC<{
  gameId: string;
  players: Array<{ uid: string; displayName: string }>;
}> = ({ gameId, players }) => {
  const [notes, setNotes] = useState<Record<string, SuspectNoteEntry>>(() =>
    loadSuspectNotes(gameId)
  );
  const [editingUid, setEditingUid] = useState<string | null>(null);

  useEffect(() => {
    setNotes(loadSuspectNotes(gameId));
    return subscribeSuspectNotes(gameId, () => setNotes(loadSuspectNotes(gameId)));
  }, [gameId]);

  const updateEntry = (uid: string, patch: Partial<SuspectNoteEntry>) => {
    const next = {
      ...notes,
      [uid]: {
        tag: notes[uid]?.tag ?? null,
        note: notes[uid]?.note ?? '',
        ...patch,
      },
    };
    setNotes(next);
    saveSuspectNotes(gameId, next);
  };

  if (players.length === 0) return null;

  return (
    <details className="group rounded-xl border border-border bg-surface p-3.5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
        <span className="text-xs font-mono uppercase text-accent-2">
          Suspect Notes &amp; Tags
        </span>
        <span className="text-[10px] font-mono text-ink-muted">
          Synced with Roster • Tap to open
        </span>
      </summary>
      <div className="space-y-1.5 pt-2.5">
        {players.map((p) => {
          const entry = notes[p.uid] ?? { tag: null, note: '' };
          const isEditing = editingUid === p.uid;
          return (
            <div key={p.uid} className="rounded-lg border border-border bg-bg p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-semibold text-ink truncate">{p.displayName}</span>
                  {entry.tag && (
                    <span
                      className={`text-[10px] font-mono ${
                        entry.tag === 'TRUST'
                          ? 'text-success'
                          : entry.tag === 'SUSPECT'
                            ? 'text-danger'
                            : 'text-accent-2'
                      }`}
                    >
                      [{entry.tag === 'TRUST' ? '✓ TRUST' : entry.tag === 'SUSPECT' ? '! SUSPECT' : '~ SHIFTY'}]
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingUid(isEditing ? null : p.uid)}
                  aria-label={`Edit note for ${p.displayName}`}
                  className="p-1 rounded border border-border bg-surface text-ink-muted hover:text-ink shrink-0"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                </button>
              </div>
              {entry.note && !isEditing && (
                <p className="text-[11px] text-ink-muted italic truncate">“{entry.note}”</p>
              )}
              {isEditing && (
                <div className="space-y-1.5 pt-1 border-t border-border/60">
                  <div className="flex gap-1">
                    {(['TRUST', 'SHIFTY', 'SUSPECT'] as const).map((t) => {
                      const active = entry.tag === t;
                      const activeClass =
                        t === 'TRUST'
                          ? 'border-success text-success bg-success/10 font-bold'
                          : t === 'SUSPECT'
                            ? 'border-danger text-danger bg-danger/10 font-bold'
                            : 'border-accent-2 text-accent-2 bg-surface-alt font-bold';
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => updateEntry(p.uid, { tag: active ? null : t })}
                          className={`flex-1 rounded border px-1.5 py-1 text-[10px] font-mono transition ${
                            active ? activeClass : 'border-border bg-surface text-ink-muted hover:text-ink'
                          }`}
                        >
                          {t === 'TRUST' ? '✓ TRUST' : t === 'SUSPECT' ? '! SUSPECT' : '~ SHIFTY'}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={entry.note}
                    onChange={(e) => updateEntry(p.uid, { note: e.target.value })}
                    placeholder={`Private note on ${p.displayName}...`}
                    maxLength={140}
                    className="w-full rounded border border-border bg-surface px-2 py-1 text-[11px] text-ink placeholder:text-ink-muted"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
};
