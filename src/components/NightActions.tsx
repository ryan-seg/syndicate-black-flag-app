import React from 'react';
import { Crosshair, Search } from 'lucide-react';
import { isV11Rules, missionFailedOn, nextShortlistSize } from '../../server/src/game/rulesV11.ts';
import type { GameBundle, ToolAction } from '../types/game';
import { PlayerAvatar } from './PlayerAvatar';

const isLiving = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';
const chip = (on: boolean) =>
  `rounded-lg border p-2 text-xs text-left active:scale-[0.98] transition ${
    on ? 'border-accent-2 bg-surface-alt font-bold text-ink' : 'border-border bg-bg text-ink-muted'
  }`;

/** Rules v8+: names on the public Shortlist who are still in the game. */
export function livingShortlist(bundle: GameBundle): string[] {
  const { public: pub, config } = bundle;
  if (Number(config.rulesVersion || 1) < 8 || !Array.isArray(pub.shortlistUids)) return [];
  return pub.shortlistUids.filter((u) => isLiving(pub.players[u]?.status));
}

/** Everyone sees the same card: who can be attacked tonight. */
export const ShortlistCard: React.FC<{ bundle: GameBundle; hiddenName: string }> = ({ bundle, hiddenName }) => {
  const { public: pub, config } = bundle;
  const uids = livingShortlist(bundle);
  if (uids.length === 0) return null;
  const failedYesterday =
    Boolean(config.scaling?.failShortlistExtra) && isV11Rules(config) && missionFailedOn(pub, pub.day - 1);
  return (
    <div className="rounded-xl border border-border bg-surface p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-mono uppercase font-bold text-accent-2">
        <Crosshair className="w-3.5 h-3.5" />
        Can be attacked tonight (Shortlist)
      </div>
      <div className="flex flex-wrap gap-1.5">
        {uids.map((u) => (
          <span
            key={u}
            className="inline-flex items-center gap-1.5 rounded-full border border-danger/50 bg-danger/10 pl-1 pr-2.5 py-1 text-xs font-semibold text-ink"
          >
            <PlayerAvatar player={pub.players[u]} theme={config.theme} size="xs" />
            <span>{pub.players[u]?.displayName}</span>
          </span>
        ))}
      </div>
      <p className="text-[11px] text-ink-muted">
        Only these players can be {config.scaling?.silencing ? 'hit' : 'shot'} tonight. {hiddenName} chose them, and one of the names may be one of their own.{failedYesterday ? ' A mission failed yesterday, so they got an extra name.' : ''}
        {pub.piercingBulletReady ? ' They have a stronger attack ready that a shield can’t stop (Shield-Piercing Bullet).' : ''}
      </p>
    </div>
  );
};

export interface HiddenPlan {
  /** Who to shoot, in order. Empty = hold fire. */
  shots: string[];
  /** Names for tomorrow's Shortlist. */
  shortlist: string[];
}

/** How many shots the Hidden team can fire tonight, from Bullets, the night and today's twist. */
export function shotsTonight(bundle: GameBundle): number {
  const { public: pub, config, covertAmmo } = bundle;
  const truce = ['truce_night', 'calm_seas', 'truce_at_the_turret'].includes(String(pub.activeEventId));
  if (pub.day <= 1 || truce) return 0;
  const perNight =
    Number(config.scaling?.maxBulletsPerNight || 1) >= 2 &&
    pub.day >= Number(config.scaling?.doubleBulletFromNight || 4)
      ? Number(config.scaling?.maxBulletsPerNight)
      : 1;
  // Ammo unknown (still loading): allow the choice, the server checks it
  const ammo = covertAmmo ? covertAmmo.bullets + covertAmmo.piercing : perNight;
  return Math.min(perNight, ammo);
}

/** The Hidden team's night (never rendered under Cover ID): fire or hold, then the next Shortlist. */
export const HiddenNightPlan: React.FC<{
  bundle: GameBundle;
  value: HiddenPlan;
  onChange: (v: HiddenPlan) => void;
}> = ({ bundle, value, onChange }) => {
  const { config, public: pub, covertAmmo, covertTeam, myUid } = bundle;
  const living = Object.values(pub.players).filter((p) => isLiving(p.status));
  const team = new Set([myUid, ...covertTeam]);
  const maxShots = shotsTonight(bundle);
  // Where a first hit only silences, a normal Bullet can go on one of your own as a bluff
  const silencing = Boolean(config.scaling?.silencing);
  const canBluff = silencing && (covertAmmo?.bullets ?? 0) > 0;
  const targets = livingShortlist(bundle).filter((u) => !team.has(u) || (canBluff && !pub.players[u].hitDay));
  const size = isV11Rules(config) ? nextShortlistSize(config, pub, living.length) : living.length <= 5 ? 2 : 3;
  const extra = size > (living.length <= 5 ? 2 : 3);
  const mates = covertTeam.filter((u) => u !== myUid && isLiving(pub.players[u]?.status));
  const coverPicked = value.shortlist.some((u) => team.has(u));

  const toggleShot = (uid: string) => {
    const on = value.shots.includes(uid);
    onChange({
      ...value,
      shots: on ? value.shots.filter((u) => u !== uid) : [...value.shots, uid].slice(-maxShots),
    });
  };
  const toggleName = (uid: string) => {
    const on = value.shortlist.includes(uid);
    if (!on && value.shortlist.length >= size) return;
    onChange({
      ...value,
      shortlist: on ? value.shortlist.filter((u) => u !== uid) : [...value.shortlist, uid],
    });
  };

  return (
    <div className="space-y-4">
      {mates.length > 0 && (
        <p className="text-xs text-ink-muted">
          Your team: <span className="text-ink font-semibold">{mates.map((u) => pub.players[u].displayName).join(', ')}</span>.
          Agree your plan in the covert chat; the most-picked names win.
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-mono uppercase font-semibold text-ink">
          <span>1. Attack tonight?</span>
          {covertAmmo && (
            <span className="text-ink-muted">
              Attacks left (Bullets): {covertAmmo.bullets}
              {covertAmmo.piercing > 0 ? ` + ${covertAmmo.piercing} shield-piercing` : ''}
            </span>
          )}
        </div>
        {maxShots === 0 || targets.length === 0 ? (
          <p className="text-xs text-ink-muted">
            {pub.day <= 1
              ? 'No attacks on Night 1. Choose who can be attacked tomorrow below.'
              : maxShots === 0
                ? 'You can’t attack tonight. Choose who can be attacked tomorrow below.'
                : 'Nobody you can attack is on tonight’s list (Shortlist).'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {targets.map((u) => (
                <button key={u} type="button" onClick={() => toggleShot(u)} className={chip(value.shots.includes(u))}>
                  {!silencing
                    ? 'Shoot '
                    : pub.players[u].hitDay || (!team.has(u) && (covertAmmo?.piercing ?? 0) > 0)
                      ? 'Take out '
                      : 'Silence '}
                  {u === myUid ? 'yourself' : pub.players[u].displayName}
                  {team.has(u) ? ' (bluff)' : ''}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...value, shots: [] })}
              className={`w-full border-dashed ${chip(value.shots.length === 0)}`}
            >
              Don’t attack (keep the Bullet)
            </button>
            {silencing && (
              <p className="text-[11px] text-ink-muted">
                A first hit costs them tomorrow&apos;s vote. A second hit, or one that beats shields (Shield-Piercing Bullet), takes them out.
                {canBluff ? ' Silencing your own side makes you look like a victim.' : ''}
              </p>
            )}
            {maxShots > 1 && <p className="text-[11px] text-ink-muted">You can pick up to {maxShots} tonight.</p>}
          </>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-mono uppercase font-semibold text-ink">
          2. Who can be attacked tomorrow (Shortlist) ({value.shortlist.length}/{size})
        </div>
        <p className="text-[11px] text-ink-muted">
          Everyone sees these names, and only they can be attacked tomorrow night. You can include one of your own team as
          cover. Empty places are filled at random.{extra ? ' A mission failed today, so you get an extra name.' : ''}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {living.map((p) => {
            const on = value.shortlist.includes(p.uid);
            const mine = team.has(p.uid);
            const blocked = !on && (value.shortlist.length >= size || (mine && coverPicked) || (value.shots.includes(p.uid) && !(silencing && !p.hitDay)));
            return (
              <button
                key={p.uid}
                type="button"
                disabled={blocked}
                onClick={() => toggleName(p.uid)}
                className={`${chip(on)} disabled:opacity-40`}
              >
                {p.uid === myUid ? 'You' : p.displayName}
                {mine ? ' (cover)' : ''}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** A complete choice, ready to send; null while something is still missing. */
export function readyToolAction(t: ToolAction | null): ToolAction | null {
  if (!t?.targetUid) return null;
  if (t.tool === 'audit') return t.secondTargetUid && t.secondTargetUid !== t.targetUid ? t : null;
  return { tool: 'ledger', targetUid: t.targetUid, ledgerMode: t.ledgerMode ?? 'squad' };
}

/** Use an Audit or Ledger you hold (either side can hold one; never rendered under Cover ID). */
export const ToolPicker: React.FC<{
  bundle: GameBundle;
  value: ToolAction | null;
  onChange: (v: ToolAction | null) => void;
  /** Theme name for the Hidden team, plural. */
  hiddenName: string;
}> = ({ bundle, value, onChange, hiddenName }) => {
  const { public: pub, secret, myUid } = bundle;
  const tool = secret?.activePerks?.audit ? 'audit' : secret?.activePerks?.ledger ? 'ledger' : null;
  if (!tool) return null;
  const others = Object.values(pub.players).filter((p) => p.uid !== myUid && isLiving(p.status));
  const everyone = tool === 'audit' ? Object.values(pub.players).filter((p) => isLiving(p.status)) : others;
  const select = 'w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs';
  const label = (uid: string, name: string) => (uid === myUid ? `${name} (you)` : name);
  return (
    <div className="rounded-lg border border-accent-2/50 bg-bg p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-mono uppercase text-accent-2 font-bold">
        <Search className="w-3.5 h-3.5" />
        {tool === 'audit' ? 'Are two players on the same side? (The Audit)' : 'See a vote or count a team (The Ledger)'}
      </div>
      <p className="text-xs text-ink-muted">
        {tool === 'audit'
          ? 'Pick two players to learn whether they are on the same side. One use.'
          : `See how one player voted this evening, or how many ${hiddenName} were in their squad today. One use.`}
      </p>
      {tool === 'ledger' && (
        <select
          aria-label="What to look up"
          value={value?.ledgerMode ?? 'squad'}
          onChange={(e) =>
            onChange({ tool, targetUid: value?.targetUid ?? '', ledgerMode: e.target.value as 'squad' | 'ballot' })
          }
          className={select}
        >
          <option value="squad">Count {hiddenName} in their squad today</option>
          <option value="ballot">See their vote this evening</option>
        </select>
      )}
      <select
        aria-label="Player to check"
        value={value?.targetUid ?? ''}
        onChange={(e) =>
          onChange(
            e.target.value
              ? {
                  tool,
                  targetUid: e.target.value,
                  ...(tool === 'ledger' ? { ledgerMode: value?.ledgerMode ?? 'squad' } : {}),
                }
              : null
          )
        }
        className={select}
      >
        <option value="">Save it for another night</option>
        {everyone.map((p) => (
          <option key={p.uid} value={p.uid}>
            {label(p.uid, p.displayName)}
          </option>
        ))}
      </select>
      {tool === 'audit' && value?.targetUid && (
        <select
          aria-label="Player to compare with"
          value={value.secondTargetUid ?? ''}
          onChange={(e) => onChange({ ...value, secondTargetUid: e.target.value || undefined })}
          className={select}
        >
          <option value="">Compare with...</option>
          {everyone
            .filter((p) => p.uid !== value.targetUid)
            .map((p) => (
              <option key={p.uid} value={p.uid}>
                {label(p.uid, p.displayName)}
              </option>
            ))}
        </select>
      )}
    </div>
  );
};
