import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Flame, Shield, Sparkles } from 'lucide-react';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { GameBundle } from '../types/game';

interface RoleRevealModalProps {
  bundle: GameBundle;
  coverIdActive: boolean;
  forceOpen: boolean;
  onClose: () => void;
}

function singularRoleHeadline(theme: string, faction: string): { headline: string; sub: string } {
  if (faction === 'HIDDEN') {
    if (theme === 'traitors') {
      return { headline: 'YOU ARE A TRAITOR!', sub: 'Work in the shadows and avoid getting banished.' };
    }
    if (theme === 'pirates') {
      return { headline: 'YOU ARE A MUTINEER!', sub: 'Sabotage the voyage and avoid the plank.' };
    }
    return { headline: 'YOU ARE A MOLE!', sub: 'Stay undercover and outlast the Allies.' };
  }
  if (faction === 'NEUTRAL') {
    return { headline: 'YOU ARE A WILDCARD!', sub: 'Play both sides and complete your own secret goal.' };
  }
  if (theme === 'traitors') {
    return { headline: 'YOU ARE FAITHFUL', sub: 'Find the Traitors and banish them before it is too late.' };
  }
  if (theme === 'pirates') {
    return { headline: 'YOU ARE LOYAL CREW', sub: 'Keep the ship clean and uncover the Mutineers.' };
  }
  return { headline: 'YOU ARE AN ALLY', sub: 'Work together, spot the Moles, and vote them out.' };
}

const GENERIC_ROLE_IDS = new Set([
  'ally',
  'mole',
  'faithful',
  'traitor',
  'crew',
  'mutineer',
  'loyal',
  'hidden',
]);

export const RoleRevealModal: React.FC<RoleRevealModalProps> = ({
  bundle,
  coverIdActive,
  forceOpen,
  onClose,
}) => {
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const seenKey = `alibi_role_revealed_${pub.gameId}_${myUid}`;

  const [autoOpen, setAutoOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const eligibleForAuto =
    pub.phase !== 'LOBBY' &&
    pub.phase !== 'DAY_0' &&
    pub.phase !== 'DEBRIEF' &&
    Boolean(secret) &&
    !coverIdActive;

  useEffect(() => {
    if (!eligibleForAuto) {
      setAutoOpen(false);
      return;
    }
    try {
      const alreadySeen = localStorage.getItem(seenKey) === '1';
      setAutoOpen(!alreadySeen);
    } catch {
      setAutoOpen(false);
    }
  }, [eligibleForAuto, seenKey]);

  // Immediately re-veil if Cover ID is toggled on
  useEffect(() => {
    if (coverIdActive) {
      setRevealed(false);
    }
  }, [coverIdActive]);

  const isOpen = !coverIdActive && Boolean(secret) && (forceOpen || autoOpen);
  if (!isOpen || !secret) return null;

  const { headline, sub } = singularRoleHeadline(config.theme, secret.faction);
  const isHidden = secret.faction === 'HIDDEN';
  const isNeutral = secret.faction === 'NEUTRAL';
  const roleDef = ROLES[secret.roleId];
  const showSpecialist =
    Boolean(config.specialistsEnabled) &&
    Boolean(roleDef) &&
    !GENERIC_ROLE_IDS.has(secret.roleId);

  const handleAcknowledge = () => {
    try {
      localStorage.setItem(seenKey, '1');
    } catch {
      // ignore storage errors
    }
    setRevealed(false);
    setAutoOpen(false);
    onClose();
  };

  const handleHideLater = () => {
    setRevealed(false);
    setAutoOpen(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Your Secret Role"
    >
      <div
        className={`w-full max-w-sm rounded-2xl border-2 bg-surface p-5 shadow-2xl space-y-4 text-center ${
          !revealed
            ? 'border-accent-2/70'
            : isHidden
              ? 'border-danger'
              : isNeutral
                ? 'border-accent-2'
                : 'border-success'
        }`}
      >
        {!revealed ? (
          <>
            <div className="w-12 h-12 rounded-full bg-surface-alt border border-accent-2/50 mx-auto flex items-center justify-center">
              <EyeOff className="w-6 h-6 text-accent-2" />
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-accent-2 font-bold">
                Eyes Only
              </div>
              <h2 className="font-display text-xl font-bold text-ink">
                Your Secret Role
              </h2>
              <p className="text-xs text-ink-muted">
                Make sure nobody else can see your screen before you reveal which side you are on.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="w-full rounded-xl bg-accent text-white font-semibold py-3 text-sm flex items-center justify-center gap-2 shadow"
            >
              <Eye className="w-4 h-4" />
              Tap to Reveal My Role
            </button>
            <button
              type="button"
              onClick={handleHideLater}
              className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-mono text-ink-muted hover:text-ink"
            >
              Not now
            </button>
          </>
        ) : (
          <>
            <div
              className={`rounded-xl border-2 p-4 space-y-1.5 ${
                isHidden
                  ? 'border-danger bg-danger/15'
                  : isNeutral
                    ? 'border-accent-2 bg-accent-2/15'
                    : 'border-success bg-success/15'
              }`}
            >
              {isHidden ? (
                <Flame className="w-10 h-10 text-danger mx-auto" />
              ) : isNeutral ? (
                <Sparkles className="w-10 h-10 text-accent-2 mx-auto" />
              ) : (
                <Shield className="w-10 h-10 text-success mx-auto" />
              )}
              <div
                className={`text-[10px] font-mono uppercase tracking-[0.2em] font-bold ${
                  isHidden ? 'text-danger' : isNeutral ? 'text-accent-2' : 'text-success'
                }`}
              >
                {pub.players[myUid]?.displayName || 'Your Identity'}
              </div>
              <h2 className="font-display text-2xl font-extrabold text-ink tracking-tight">
                {headline}
              </h2>
              <p className="text-xs text-ink-muted">{sub}</p>
            </div>

            {showSpecialist && roleDef && (
              <div className="rounded-xl border border-border bg-bg p-3 text-left text-xs space-y-1">
                <div className="font-mono text-[10px] uppercase text-accent-2 font-bold">
                  Special Role: {roleDef.name}
                </div>
                <p className="text-ink-muted">{roleDef.description}</p>
              </div>
            )}

            <ul className="text-left text-xs space-y-1.5 rounded-xl border border-border bg-bg p-3 text-ink-muted">
              {isHidden ? (
                <>
                  <li>
                    <strong className="text-ink">Blend in:</strong> Act just like the {copy.loyalFaction} in group chat and at the {copy.votePhase}.
                  </li>
                  <li>
                    <strong className="text-ink">Sabotage &amp; Strike:</strong> You can sabotage missions during {copy.middayPhase} and pick a target during {copy.nightPhase}.
                  </li>
                  <li>
                    <strong className="text-ink">Stay safe in public:</strong> Tap the <strong className="text-ink">top-left logo</strong> anytime to switch on Cover ID if someone glances at your phone.
                  </li>
                </>
              ) : isNeutral ? (
                <>
                  <li>
                    <strong className="text-ink">Play your own game:</strong> You win by completing your secret objective, no matter who wins the main game.
                  </li>
                  <li>
                    <strong className="text-ink">Check {copy.backroomTab}:</strong> Your objective and progress live in the {copy.backroomTab} tab.
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <strong className="text-ink">Play clean:</strong> Complete your daily missions and watch which teams get sabotaged.
                  </li>
                  <li>
                    <strong className="text-ink">Compare clues:</strong> Use News &amp; Clues and Records to spot patterns and vote out the {copy.hiddenFaction}.
                  </li>
                </>
              )}
            </ul>

            <button
              type="button"
              onClick={handleAcknowledge}
              className="w-full rounded-xl bg-accent text-white font-semibold py-3 text-sm"
            >
              Got It — Hide My Role
            </button>
          </>
        )}
      </div>
    </div>
  );
};
