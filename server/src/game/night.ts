// Night: check-ins, attacks, marks, shields and the night summary.
import type * as admin from 'firebase-admin';
import { getNightKillLimit } from '../scaling.ts';
import { blindEliminationsOn, normalizePreset, resolveGameRules } from '../setupRules.ts';
import { newGameOptionOn, recruitCap, recruitOpen, spotlightUid, discussionAidOn, tallySuspicion } from '../extras.ts';
import { addPlayerNotice, compromisedPenalty, getServerActiveFeatures, rulesVersionOf, shuffle } from './core.ts';
import {
  applyDangerReload,
  isV8Rules,
  maxShotsTonightFor,
  resolveBulletShots,
  resolveShortlistRefresh,
  shortlistSizeFor,
} from './shortlist.ts';
import { dawnSideReveals, isV11Rules, nextShortlistSize, scoreNightGuesses } from './rulesV11.ts';
import { isInvestigativeTool, resolveOvernightToolAction } from './tools.ts';
import { themeTerms } from './themeWords.ts';

const SPECIALIST_ROLE_IDS = new Set([
  'accountant', 'wiretap', 'consigliere', 'enforcer',
  'quartermaster', 'lookout', 'navigator', 'bosun',
  'seer', 'eavesdropper', 'silencer', 'guardian',
]);

export function buildNightEntryExtras(game: any, day: number): Record<string, any> {
  const config = game.config || {};
  const updates: Record<string, any> = {};
  // Tonight's kill-or-recruit choice (host option): open once the Hidden have lost someone
  if (newGameOptionOn(config, 'nightChoice')) {
    Object.assign(updates, recruitStateForNight(game, day));
  } else {
    updates['public/recruitOpen'] = null;
    updates['public/recruitSpotlightUid'] = null;
  }
  return updates;
}

/**
 * Which submission each phase expects. A check-in only counts for the phase and day it was
 * made in, so an old ballot can't mark someone as done for tonight.
 */
export const SUBMISSION_TYPE_FOR_PHASE: Record<string, string[]> = {
  DAY_0: ['intake'],
  MIDDAY: ['mission'],
  EVENING: ['vote'],
  FINALE: ['vote'],
  NIGHT: ['night'],
};

/**
 * Night check-ins stay private: a public tick per player would show who acts when, and
 * Hidden players who agree a target tend to lock in together. Only "everyone's in" is public.
 * Ticks set before this existed (a game mid-night when deployed) still count.
 */
export function everyoneCheckedInTonight(
  players: Record<string, any> | null | undefined,
  checkins: Record<string, any> | null | undefined
): boolean {
  const alive = Object.entries(players || {}).filter(
    ([, p]) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED'
  );
  return alive.length > 0 && alive.every(([uid, p]) => Boolean(checkins?.[uid]) || p?.hasSubmittedPhase === true);
}

/** RTDB may hand back a stored list as an object with numeric keys, or drop it when empty. */
export function ledgerList(raw: unknown): Array<{ day: number; summary: string }> {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : [];
  return list.filter((e: any) => e && typeof e.summary === 'string') as Array<{
    day: number;
    summary: string;
  }>;
}

export async function resolveNightServer(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const features = getServerActiveFeatures(config, pub.day || 1);
  const secrets = game.secrets || {};
  const scaling = config.scaling || {};
  const nightSubs = game.submissions?.[`day_${pub.day}`]?.night || {};
  const auctionSubs = game.submissions?.[`day_${pub.day}`]?.auction || {};
  const spoofedUid = game.serverMeta?.spoofedUid || null;
  const updates: Record<string, any> = {
    'serverMeta/spoofedUid': null,
    ...dawnSideReveals(game),
  };
  const v11 = isV11Rules(config);
  const hitTonight: string[] = [];
  let newShortlist: string[] = [];
  // Private ledger entries are collected here and written once at the end, so two results for
  // the same player on the same night (e.g. a bid perk and a specialist power) can't overwrite
  // each other.
  const ledgerAdds: Record<string, Array<{ day: number; summary: string }>> = {};
  const addLedger = (uid: string, summary: string) => {
    (ledgerAdds[uid] ||= []).push({ day: pub.day, summary });
  };

  const aliveHidden = Object.values(pub.players || {}).filter(
    (p: any) =>
      (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && secrets[p.uid]?.faction === 'HIDDEN'
  ) as Array<any>;

  const v8 = isV8Rules(config);
  const dangerFrozenTonight = Boolean(game.serverMeta?.freezeTonightDanger?.[`day_${pub.day}`]);
  if (dangerFrozenTonight) {
    updates[`serverMeta/freezeTonightDanger/day_${pub.day}`] = null;
  }
  let passivePiercingEarned = 0;
  if (aliveHidden.length > 0 && !dangerFrozenTonight && scaling.dangerMeter !== false) {
    if (v8) {
      const rel = applyDangerReload(Number(pub.dangerMeter || 0), Number(scaling.passiveNightDanger ?? 5), false);
      updates['public/dangerMeter'] = rel.danger;
      passivePiercingEarned = rel.piercingEarned;
    } else {
      const nextNightDanger = Math.min(
        100,
        (pub.dangerMeter || 0) + (scaling.passiveNightDanger ?? 5)
      );
      updates['public/dangerMeter'] = nextNightDanger;
      if (nextNightDanger >= 100) {
        updates['public/redAlert'] = true;
      }
    }
  }

  // Blind auction (The Armoury / The Envelope / Smuggler's Cove) with fair random tie-breaking on equal bids
  if (features.signatureMechanic) {
    // Track balances across perks so one player can't spend the same Gold on two wins.
    const cashLeft: Record<string, number> = {};
    const bonusLeft: Record<string, number> = {};
    const isLivingBidder = (uid: string) => {
      const st = pub.players?.[uid]?.status;
      return st === 'ACTIVE' || st === 'COMPROMISED';
    };
    const spendable = (uid: string) =>
      (cashLeft[uid] ?? (pub.players?.[uid]?.dirtyCash || 0)) +
      (bonusLeft[uid] ?? Number(secrets[uid]?.bonusGold || 0));
    for (const [uid, b] of Object.entries<any>(auctionSubs)) {
      if (b?.amount > 0 && compromisedPenalty(config, pub.players?.[uid]?.status)) {
        addLedger(uid, "Your bid didn't count: you're injured. No Gold was spent.");
        addPlayerNotice(updates, uid, 'bid_ignored', Number(pub.day || 1));
      }
    }
    // Rules v9 sells the four Tools; the old random squad count is what The Ledger does better
    const lots: ReadonlyArray<'alibi' | 'extra_ballot' | 'audit' | 'ledger' | 'leaked_tally'> =
      rulesVersionOf(config) >= 9
        ? ['alibi', 'extra_ballot', 'audit', 'ledger']
        : ['alibi', 'extra_ballot', 'leaked_tally'];
    const holdsInvestigative = (uid: string) =>
      Boolean(secrets[uid]?.activePerks?.audit || secrets[uid]?.activePerks?.ledger);
    for (const [uid, b] of Object.entries<any>(auctionSubs)) {
      if (b?.amount > 0 && isInvestigativeTool(b.perk) && holdsInvestigative(uid)) {
        addLedger(uid, "Your bid didn't count: you can only hold one of The Audit and The Ledger. No Gold was spent.");
      }
    }
    for (const perk of lots) {
      const bids = shuffle(
        Object.entries(auctionSubs).filter(
          ([uid, b]: [string, any]) =>
            b.perk === perk &&
            b.amount > 0 &&
            isLivingBidder(uid) &&
            !(isInvestigativeTool(perk) && holdsInvestigative(uid)) &&
            spendable(uid) >= b.amount &&
            !compromisedPenalty(config, pub.players?.[uid]?.status)
        )
      ).sort((a: any, b: any) => b[1].amount - a[1].amount);
      if (bids.length === 0) continue;
      const [winUid, winBid] = bids[0] as [string, any];
      // Public Gold is spent first, so a winner with enough public Gold looks the same whichever
      // side they're on; private task Gold only covers any shortfall.
      const pubCash = cashLeft[winUid] ?? (pub.players[winUid].dirtyCash || 0);
      const fromPublic = Math.min(pubCash, winBid.amount);
      const fromBonus = winBid.amount - fromPublic;
      cashLeft[winUid] = pubCash - fromPublic;
      updates[`public/players/${winUid}/dirtyCash`] = cashLeft[winUid];
      if (fromBonus > 0) {
        bonusLeft[winUid] = (bonusLeft[winUid] ?? Number(secrets[winUid]?.bonusGold || 0)) - fromBonus;
        updates[`secrets/${winUid}/bonusGold`] = bonusLeft[winUid];
      }
      if (perk === 'alibi') {
        updates[`secrets/${winUid}/activePerks/alibi`] = true;
        updates[`secrets/${winUid}/activePerks/alibiExpiresDay`] = null;
      }
      if (perk === 'extra_ballot') updates[`secrets/${winUid}/activePerks/extraBallot`] = true;
      if (perk === 'audit' || perk === 'ledger') {
        updates[`secrets/${winUid}/activePerks/${perk}`] = true;
      }
      if (rulesVersionOf(config) >= 9) {
        const won = { alibi: 'a Night Shield', extra_ballot: 'an Extra Ballot', audit: 'The Audit', ledger: 'The Ledger', leaked_tally: '' }[perk];
        addLedger(winUid, `Auction: you won ${won} for ${winBid.amount}.`);
      }
      if (perk === 'leaked_tally' && pub.currentSquads?.length > 0) {
        const sq = pub.currentSquads[Math.floor(Math.random() * pub.currentSquads.length)];
        const cnt = (sq.memberUids || []).filter((m: string) => secrets[m]?.faction === 'HIDDEN')
          .length;
        const hiddenLbl = config.theme ? themeTerms(config.theme).hiddenFaction : 'the Hidden team';
        addLedger(winUid, `Blind Bid Leak: ${sq.name} contained ${cnt} of ${hiddenLbl}.`);
      }
    }
  }

  // Specialist powers (only when specialists are active today)
  const effectiveFaction = (u: string) =>
    spoofedUid === u ? 'HIDDEN' : secrets[u]?.faction || 'LOYAL';
  const dayHist = pub.history?.days?.[String(pub.day)];
  const isInPlay = (u: unknown): u is string => {
    if (typeof u !== 'string' || !u) return false;
    const st = pub.players?.[u]?.status;
    return st === 'ACTIVE' || st === 'COMPROMISED';
  };
  const privateBallots: any[] =
    game.serverMeta?.ballots?.[`day_${pub.day}`] || dayHist?.voteRevealOrder || [];
  if (features.specialists) {
    Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
      const sec = secrets[uid];
      if (!sec || sec.powerUsed || !isInPlay(uid) || !isInPlay(sub?.targetUid)) return;
      if (compromisedPenalty(config, pub.players?.[uid]?.status)) {
        addLedger(uid, "Your power didn't work: you're injured. It's still yours once a clean mission heals you.");
        addPlayerNotice(updates, uid, 'power_blocked', Number(pub.day || 1));
        return;
      }
      if (
        ['accountant', 'quartermaster', 'seer'].includes(sec.roleId) &&
        isInPlay(sub.secondTargetUid) &&
        sub.secondTargetUid !== sub.targetUid
      ) {
        const same = effectiveFaction(sub.targetUid) === effectiveFaction(sub.secondTargetUid);
        updates[`secrets/${uid}/powerUsed`] = true;
        addLedger(uid, `${pub.players[sub.targetUid]?.displayName} & ${pub.players[sub.secondTargetUid]?.displayName}: ${same ? 'on the SAME side' : 'on DIFFERENT sides'}`);
      } else if (['wiretap', 'lookout', 'eavesdropper'].includes(sec.roleId)) {
        updates[`secrets/${uid}/powerUsed`] = true;
        if (sub.inspectorMode === 'ballot') {
          const ballot = privateBallots.find((v: any) => v.voterUid === sub.targetUid);
          addLedger(uid, `Ballot Inspect: ${pub.players[sub.targetUid]?.displayName} voted for ${ballot?.targetName || 'No vote'}.`);
        } else {
          // Scan the squad the chosen player served in today
          const sq =
            (pub.currentSquads || []).find((s: any) => (s.memberUids || []).includes(sub.targetUid)) ||
            pub.currentSquads?.[0];
          const cnt = sq
            ? (sq.memberUids || []).filter((m: string) => effectiveFaction(m) === 'HIDDEN').length
            : 0;
          const hiddenLbl = config.theme ? themeTerms(config.theme).hiddenFaction : 'the Hidden team';
          addLedger(uid, `Squad Scan: ${sq?.name || 'Squad 1'} contained ${cnt} of ${hiddenLbl}.`);
        }
      } else if (['enforcer', 'bosun', 'guardian'].includes(sec.roleId) && sub.targetUid !== uid) {
        updates[`secrets/${uid}/powerUsed`] = true;
        const alreadyPermanent =
          (Boolean(secrets[sub.targetUid]?.activePerks?.alibi) &&
            !secrets[sub.targetUid]?.activePerks?.alibiExpiresDay) ||
          (updates[`secrets/${sub.targetUid}/activePerks/alibi`] === true &&
            updates[`secrets/${sub.targetUid}/activePerks/alibiExpiresDay`] === null);
        updates[`secrets/${sub.targetUid}/activePerks/alibi`] = true;
        if (!alreadyPermanent) {
          updates[`secrets/${sub.targetUid}/activePerks/alibiExpiresDay`] = Number(pub.day || 1);
        }
        addLedger(uid, `Shielded ${pub.players[sub.targetUid]?.displayName} for the night.`);
      } else if (['consigliere', 'navigator', 'silencer'].includes(sec.roleId)) {
        updates[`secrets/${uid}/powerUsed`] = true;
        updates['serverMeta/suppressedUid'] = sub.targetUid;
        addLedger(uid, `Quietly nullified ${pub.players[sub.targetUid]?.displayName}'s next evening ballot.`);
      }
    });
  }

  if (v8) {
    Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
      if (!sub?.toolAction || !isInPlay(uid)) return;
      const toolRes = resolveOvernightToolAction({
        uid,
        secret: secrets[uid],
        toolAction: sub.toolAction,
        secrets,
        players: pub.players || {},
        currentSquads: pub.currentSquads || [],
        privateBallots,
        spoofedUid,
        theme: config.theme,
      });
      if (toolRes.consumed && toolRes.perkKey) {
        updates[`secrets/${uid}/activePerks/${toolRes.perkKey}`] = false;
        if (toolRes.ledgerLine) addLedger(uid, toolRes.ledgerLine);
      }
    });
  }

  // Night hits / Recruit-Flip
  const isTruce =
    pub.activeEventId === 'truce_night' ||
    pub.activeEventId === 'calm_seas' ||
    pub.activeEventId === 'truce_at_the_turret';
  const summaries: string[] = [];

  if (v8 && aliveHidden.length > 0) {
    const dayNum = Number(pub.day || 1);
    const livingUidsNow = Object.values(pub.players || {})
      .filter((p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
      .map((p: any) => p.uid as string);
    const hiddenUidsNow = aliveHidden.map((h) => h.uid as string);
    const currentShortlist: string[] = Array.isArray(pub.shortlistUids) ? pub.shortlistUids : [];
    const currentBullets = Number(game.serverMeta?.bullets ?? scaling.startingBullets ?? 0);
    const currentPiercing = Number(game.serverMeta?.piercingBullets ?? 0) + passivePiercingEarned;
    const noProtectionToday = new Set<string>(
      Array.isArray(game.serverMeta?.noProtection?.[`day_${dayNum}`])
        ? game.serverMeta.noProtection[`day_${dayNum}`]
        : []
    );

    const shotRes = isTruce
      ? { bulletsLeft: currentBullets, piercingLeft: currentPiercing, outcomes: [] }
      : resolveBulletShots({
          day: dayNum,
          bullets: currentBullets,
          piercingBullets: currentPiercing,
          maxShots: maxShotsTonightFor(dayNum, scaling),
          shortlistUids: currentShortlist,
          livingUids: livingUidsNow,
          hiddenUids: hiddenUidsNow,
          shotVotes: aliveHidden.map((h) => nightSubs[h.uid] || {}),
          isShielded: (uid) =>
            !noProtectionToday.has(uid) &&
            Boolean(secrets[uid]?.activePerks?.alibi || updates[`secrets/${uid}/activePerks/alibi`]),
          silencing: Boolean(scaling.silencing),
          wasHit: (uid) => Boolean(pub.players?.[uid]?.hitDay),
        });

    for (const outcome of shotRes.outcomes) {
      const target = pub.players?.[outcome.targetUid];
      if (!target) continue;
      if (outcome.result !== 'blocked') hitTonight.push(outcome.targetUid);
      if (outcome.result === 'blocked') {
        updates[`secrets/${outcome.targetUid}/activePerks/alibi`] = false;
        updates[`secrets/${outcome.targetUid}/activePerks/alibiExpiresDay`] = null;
        summaries.push('Someone was attacked, but a shield stopped it (Night Shield).');
        addPlayerNotice(updates, outcome.targetUid, 'protected', dayNum);
      } else if (outcome.result === 'silenced') {
        updates[`public/players/${outcome.targetUid}/hitDay`] = dayNum;
        summaries.push(`${target.displayName} was silenced in the night.`);
        addPlayerNotice(updates, outcome.targetUid, 'silenced', dayNum);
      } else {
        updates[`public/players/${outcome.targetUid}/status`] = 'ELIMINATED';
        updates[`public/players/${outcome.targetUid}/eliminatedDay`] = dayNum;
        updates[`public/players/${outcome.targetUid}/eliminatedBy`] = 'night';
        updates[`secrets/${outcome.targetUid}/marked`] = false;
        if (!blindEliminationsOn(config, Number(pub.day || 1))) {
          updates[`public/players/${outcome.targetUid}/revealedFaction`] =
            secrets[outcome.targetUid]?.faction || 'LOYAL';
        }
        summaries.push(
          outcome.ammoKind === 'piercing'
            ? `${target.displayName} was eliminated by an attack no shield can stop (Shield-Piercing Bullet).`
            : `${target.displayName} was eliminated in the night.`
        );
        addPlayerNotice(updates, outcome.targetUid, 'killed', dayNum);
      }
    }

    const livingAfterNight = livingUidsNow.filter(
      (u) => (updates[`public/players/${u}/status`] ?? pub.players?.[u]?.status) !== 'ELIMINATED'
    );
    const shouldShrink = Boolean(game.serverMeta?.shrinkNextShortlist);
    if (shouldShrink) {
      updates['serverMeta/shrinkNextShortlist'] = null;
    }
    const baseSlSize = v11
      ? nextShortlistSize(config, pub, livingAfterNight.length)
      : shortlistSizeFor(livingAfterNight.length);
    const desiredSlSize = shouldShrink ? Math.max(2, baseSlSize - 1) : baseSlSize;
    const nextShortlist = resolveShortlistRefresh({
      livingUids: livingAfterNight,
      hiddenUids: hiddenUidsNow.filter((u) => livingAfterNight.includes(u)),
      submittedLists: aliveHidden.map((h) => nightSubs[h.uid]?.shortlistUids),
      desiredSize: desiredSlSize,
    });

    newShortlist = nextShortlist;
    updates['public/shortlistUids'] = nextShortlist.length > 0 ? nextShortlist : null;
    updates['serverMeta/bullets'] = shotRes.bulletsLeft;
    updates['serverMeta/piercingBullets'] = shotRes.piercingLeft;
    updates['covert/bullets'] = shotRes.bulletsLeft;
    updates['covert/piercingBullets'] = shotRes.piercingLeft;
    updates['public/piercingBulletReady'] = shotRes.piercingLeft > 0;

    if (dayNum <= 1) {
      summaries.push('The list of who can be attacked tonight is out (Shortlist).');
    } else if (shotRes.outcomes.length === 0) {
      summaries.push('A quiet night — a new list of who can be attacked is out (Shortlist).');
    } else {
      summaries.push('A new list of who can be attacked is out (Shortlist).');
    }
  } else if (!isTruce && aliveHidden.length > 0) {
    // The Flip is a team decision: it happens only if a majority of the Hidden who acted
    // tonight chose it, on their most-picked Loyal target. Otherwise the night is a normal hit,
    // so one Hidden player can't override the others or waste the night on a bad target.
    const actingHidden = aliveHidden.filter((h) => nightSubs[h.uid]?.targetUid);
    const flipVotes: Record<string, number> = {};
    actingHidden.forEach((h) => {
      const sub = nightSubs[h.uid];
      if (sub?.useFlip && isInPlay(sub.targetUid) && secrets[sub.targetUid]?.faction === 'LOYAL') {
        flipVotes[sub.targetUid] = (flipVotes[sub.targetUid] || 0) + 1;
      }
    });
    const flipBallots = Object.values(flipVotes).reduce((a, b) => a + b, 0);
    const flipTarget =
      flipBallots * 2 > actingHidden.length
        ? shuffle(Object.entries(flipVotes)).sort((a, b) => b[1] - a[1])[0]?.[0]
        : undefined;

    // Two ways to recruit: the original one-off safety net, or (host option) the nightly
    // kill-or-recruit choice, which never works on the day's most-voted player.
    const legacyFlip = Boolean(pub.flipUnlocked && !game.serverMeta?.flipUsed);
    const nightRecruit = newGameOptionOn(config, 'nightChoice') && Boolean(pub.recruitOpen);
    const spotlit = flipTarget && nightRecruit && !legacyFlip && flipTarget === pub.recruitSpotlightUid;
    if (spotlit) {
      // The recruit falls through: no recruit and no hit tonight. Only the Hidden are told why.
      actingHidden.forEach((h) =>
        addLedger(
          h.uid,
          `Recruit failed: ${pub.players?.[flipTarget!]?.displayName} was under the spotlight after today's vote.`
        )
      );
      summaries.push('A tense, quiet night. Nobody was taken.');
    } else if ((legacyFlip || nightRecruit) && flipTarget) {
      updates[`secrets/${flipTarget}/faction`] = 'HIDDEN';
      updates[`secrets/${flipTarget}/isRecruited`] = true;
      updates['serverMeta/flipUsed'] = true;
      updates['serverMeta/recruitsUsed'] = Number(game.serverMeta?.recruitsUsed || 0) + 1;
      updates['public/recruitOpen'] = null;
      // Kept for the end-of-game highlights
      updates['serverMeta/flipDay'] = pub.day;
      updates['serverMeta/flipUid'] = flipTarget;
      updates['public/flipUnlocked'] = false;
      addLedger(flipTarget, 'You were quietly recruited overnight. You now work with the Hidden — check the covert channel.');
      addPlayerNotice(updates, flipTarget, 'recruited', Number(pub.day || 1));
      summaries.push('Whispers spread in the dark — no casualty reported.');
    } else {
      const limit = getNightKillLimit(scaling.nightMode, Number(pub.day || 1), aliveHidden.length);
      const isMarkStrike = limit.kills === 0 && limit.marks > 0;
      const maxHits = isMarkStrike ? limit.marks : limit.kills;
      // Paced nights: a mark is never lethal; marks pay off on kill nights instead
      const pacedNights = scaling.nightMode === 'paced';
      // Rules v7+: a marked player's Night Shield doesn't hold on any kill night (all brackets 4–30p)
      const marksPierceShields = rulesVersionOf(config) >= 7;
      const resolvedRules = resolveGameRules(
        normalizePreset(config?.preset),
        Object.keys(pub.players || {}).length,
        { singleSquadWatchtower: config?.singleSquadWatchtower, rulesVersion: rulesVersionOf(config) }
      );
      const roleReconEnabled =
        resolvedRules.preset === 'tactical' || resolvedRules.preset === 'cutthroat';
      const recordMarkRecon = (tUid: string, tName: string) => {
        if (!roleReconEnabled) return;
        const hasSpecialist = SPECIALIST_ROLE_IDS.has(String(secrets[tUid]?.roleId || ''));
        const dayNum = Number(pub.day || 1);
        const reconText = hasSpecialist
          ? `Mark Recon (Night ${dayNum}): ${tName} holds a Specialist role (Yes).`
          : `Mark Recon (Night ${dayNum}): ${tName} does not hold a Specialist role (No).`;
        updates[`covert/markRecon/day_${dayNum}`] = {
          day: dayNum,
          targetUid: tUid,
          targetName: tName,
          isSpecialist: hasSpecialist,
        };
        updates[`covert/messages/recon_day_${dayNum}_${tUid}`] = {
          id: `recon_day_${dayNum}_${tUid}`,
          uid: 'system',
          senderName: 'Intel',
          text: reconText,
          timestamp: Date.now(),
        };
        aliveHidden.forEach((h) => addLedger(h.uid, reconText));
      };

      const targetVotes: Record<string, number> = {};
      const addValidVote = (candidateUid: unknown) => {
        const uid = typeof candidateUid === 'string' ? candidateUid : '';
        if (!uid) return;
        const p = pub.players?.[uid];
        if (!p || (p.status !== 'ACTIVE' && p.status !== 'COMPROMISED')) return;
        if (secrets[uid]?.faction === 'HIDDEN') return;
        targetVotes[uid] = (targetVotes[uid] || 0) + 1;
      };
      aliveHidden.forEach((h) => {
        const sub = nightSubs[h.uid];
        addValidVote(sub?.targetUid);
        if (maxHits >= 2) addValidVote(sub?.secondTargetUid);
      });

      const targets = shuffle(Object.entries(targetVotes))
        .sort((a, b) => b[1] - a[1])
        .map(([uid]) => uid);

      const noProtectionToday = new Set<string>(
        Array.isArray(game.serverMeta?.noProtection?.[`day_${pub.day}`])
          ? game.serverMeta.noProtection[`day_${pub.day}`]
          : []
      );
      for (const targetUid of targets.slice(0, maxHits)) {
        const target = pub.players[targetUid];
        if (!target) continue;
        const shielded =
          !noProtectionToday.has(targetUid) &&
          Boolean(
            secrets[targetUid]?.activePerks?.alibi || updates[`secrets/${targetUid}/activePerks/alibi`]
          );
        const alreadyMarked = Boolean(secrets[targetUid]?.marked || target.status === 'COMPROMISED');

        if (isMarkStrike) {
          if (alreadyMarked && pacedNights) {
            // Marking someone already marked changes nothing publicly (still yields Role Recon in Tactical/Cutthroat)
            summaries.push('Someone was Marked in the night.');
            recordMarkRecon(targetUid, target.displayName);
          } else if (alreadyMarked) {
            if (shielded) {
              // Night Shield blocks the lethal second strike and leaves the player Marked
              updates[`secrets/${targetUid}/activePerks/alibi`] = false;
              updates[`secrets/${targetUid}/activePerks/alibiExpiresDay`] = null;
              updates[`secrets/${targetUid}/marked`] = true;
              summaries.push('A Night Shield blocked an ambush in the dark.');
              addPlayerNotice(updates, targetUid, 'protected', Number(pub.day || 1));
            } else {
              updates[`public/players/${targetUid}/status`] = 'ELIMINATED';
              updates[`public/players/${targetUid}/eliminatedDay`] = pub.day;
              updates[`public/players/${targetUid}/eliminatedBy`] = 'night';
              updates[`secrets/${targetUid}/marked`] = false;
              if (!blindEliminationsOn(config, Number(pub.day || 1))) {
                updates[`public/players/${targetUid}/revealedFaction`] =
                  secrets[targetUid]?.faction || 'LOYAL';
              }
              summaries.push(`${target.displayName} was eliminated in the night.`);
              addPlayerNotice(updates, targetUid, 'killed', Number(pub.day || 1), { second: true });
            }
          } else if (shielded) {
            updates[`secrets/${targetUid}/activePerks/alibi`] = false;
            updates[`secrets/${targetUid}/activePerks/alibiExpiresDay`] = null;
            summaries.push('A Night Shield blocked an ambush in the dark.');
            addPlayerNotice(updates, targetUid, 'protected', Number(pub.day || 1));
          } else {
            // Private Mark: stored strictly in secrets/{uid}/marked — NEVER expose victim in public/
            updates[`secrets/${targetUid}/marked`] = true;
            summaries.push('Someone was Marked in the night.');
            addLedger(
              targetUid,
              marksPierceShields
                ? 'You were Marked in the night. On a kill night a Night Shield won’t save you.'
                : 'You were Marked in the night. One more night strike will eliminate you (a Night Shield can block it).'
            );
            addPlayerNotice(updates, targetUid, 'injured', Number(pub.day || 1), {
              privateMark: true,
              ...(pacedNights || marksPierceShields ? { paced: true } : {}),
            });
            recordMarkRecon(targetUid, target.displayName);
          }
        } else if (shielded && !(marksPierceShields && alreadyMarked)) {
          updates[`secrets/${targetUid}/activePerks/alibi`] = false;
          updates[`secrets/${targetUid}/activePerks/alibiExpiresDay`] = null;
          summaries.push('A Night Shield blocked an ambush in the dark.');
          addPlayerNotice(updates, targetUid, 'protected', Number(pub.day || 1));
        } else {
          updates[`public/players/${targetUid}/status`] = 'ELIMINATED';
          updates[`public/players/${targetUid}/eliminatedDay`] = pub.day;
          updates[`public/players/${targetUid}/eliminatedBy`] = 'night';
          updates[`secrets/${targetUid}/marked`] = false;
          if (!blindEliminationsOn(config, Number(pub.day || 1))) {
            updates[`public/players/${targetUid}/revealedFaction`] =
              secrets[targetUid]?.faction || 'LOYAL';
          }
          summaries.push(`${target.displayName} was eliminated in the night.`);
          addPlayerNotice(updates, targetUid, 'killed', Number(pub.day || 1));
        }
      }
    }
  }

  // Expire unused one-night shields (from clean missions or Guardian) at dawn so they don't stack forever.
  // Paid Armoury alibi shields have no alibiExpiresDay and persist until used.
  const currentDayNum = Number(pub.day || 1);
  for (const uid of Object.keys(secrets || {})) {
    const expKey = `secrets/${uid}/activePerks/alibiExpiresDay`;
    const expDay = expKey in updates ? updates[expKey] : secrets[uid]?.activePerks?.alibiExpiresDay;
    if (typeof expDay === 'number' && expDay > 0 && expDay <= currentDayNum) {
      updates[`secrets/${uid}/activePerks/alibi`] = false;
      updates[expKey] = null;
    }
  }

  // Settle deferred survival-gated mission rewards (e.g. Blackmail File Extra Ballot)
  const pendingRewards: any[] = Array.isArray(game.serverMeta?.pendingNightRewards?.[`day_${pub.day}`])
    ? game.serverMeta.pendingNightRewards[`day_${pub.day}`]
    : [];
  if (pendingRewards.length > 0) {
    updates[`serverMeta/pendingNightRewards/day_${pub.day}`] = null;
    for (const r of pendingRewards) {
      if (!r?.uid || !secrets[r.uid]) continue;
      const reqUid = r.requireAliveUid ? String(r.requireAliveUid) : null;
      const reqStatus = reqUid
        ? updates[`public/players/${reqUid}/status`] ?? pub.players?.[reqUid]?.status
        : 'ACTIVE';
      const conditionMet = !reqUid || reqStatus === 'ACTIVE' || reqStatus === 'COMPROMISED';
      if (conditionMet) {
        if (r.perk === 'extra_ballot') updates[`secrets/${r.uid}/activePerks/extraBallot`] = true;
        else if (r.perk === 'night_shield') {
          updates[`secrets/${r.uid}/activePerks/alibi`] = true;
          updates[`secrets/${r.uid}/activePerks/alibiExpiresDay`] = Number(pub.day || 1) + 1;
        }
        if (Number(r.bonusGold || 0) > 0) {
          const cur = Number(updates[`secrets/${r.uid}/bonusGold`] ?? secrets[r.uid]?.bonusGold ?? 0);
          updates[`secrets/${r.uid}/bonusGold`] = cur + Number(r.bonusGold);
        }
        addLedger(r.uid, `Dawn payout unlocked — ${r.note}`);
      } else {
        addLedger(r.uid, `Dawn payout forfeited — the player you shielded did not survive the night.`);
      }
    }
  }

  updates[`public/history/days/${pub.day}/nightSummary`] =
    summaries.length > 0 ? summaries.join(' ') : 'A quiet night — no casualties reported.';

  // The suspicion board: an anonymous count of tonight's private suspect picks, shown at dawn
  if (!v11 && discussionAidOn(config, 'suspicionBoard')) {
    const stillIn = (uid: string) => {
      const next = updates[`public/players/${uid}/status`] ?? pub.players?.[uid]?.status;
      return next === 'ACTIVE' || next === 'COMPROMISED';
    };
    const board = tallySuspicion(nightSubs, pub.players || {}, stillIn);
    updates[`public/history/days/${pub.day}/suspicionBoard`] = board.length > 0 ? board : null;
  }

  // Everyone's private Suspect Ledger: record tonight's pick so players can look back on it.
  if (v11) {
    const guessers = Object.keys(pub.players || {}).filter((u) => isInPlay(u) && secrets[u]?.faction !== 'HIDDEN');
    const names = (uids: string[]) => uids.map((u) => pub.players?.[u]?.displayName || 'Someone').join(', ');
    for (const g of scoreNightGuesses(Number(pub.day || 1), nightSubs, guessers, hitTonight, newShortlist)) {
      addLedger(g.uid, `Night guess: you said ${g.guess ? names([g.guess]) : 'nobody'}. ${g.right ? 'Right!' : 'Not this time.'}`);
      if (g.right) {
        updates[`serverMeta/nightGuessScores/${g.uid}`] = Number(game.serverMeta?.nightGuessScores?.[g.uid] || 0) + 1;
      }
    }
  }
  Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
    if (v11 || !pub.players?.[uid] || !sub?.suspectPick) return;
    const name = pub.players?.[sub.suspectPick]?.displayName;
    if (name) addLedger(uid, `Suspect Ledger: you marked ${name} as your top suspect.`);
  });
  // The Hidden pick a target instead of a suspect. Give them a Ledger line too, so everyone who
  // checks in gets a new entry overnight and the Ledger's new-entry dot looks the same for both sides.
  Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
    if (!pub.players?.[uid] || !sub?.targetUid) return;
    if (secrets[uid]?.faction !== 'HIDDEN') return;
    const name = pub.players?.[sub.targetUid]?.displayName;
    if (name) addLedger(uid, `Night plan: you chose ${name}.`);
  });
  for (const [uid, entries] of Object.entries(ledgerAdds)) {
    updates[`secrets/${uid}/powerResults`] = [...ledgerList(secrets[uid]?.powerResults), ...entries];
  }

  await gameRef.update(updates);
}

/** Whether the Hidden may recruit tonight, and who is under the spotlight (public to all). */
export function recruitStateForNight(game: any, day: number): Record<string, any> {
  const pub = game.public || {};
  const secrets = game.secrets || {};
  const all = Object.values<any>(pub.players || {});
  const inPlay = (u: string) => {
    const st = pub.players?.[u]?.status;
    return st === 'ACTIVE' || st === 'COMPROMISED';
  };
  const hiddenAll = all.filter((p) => secrets[p.uid]?.faction === 'HIDDEN');
  const open = recruitOpen({
    danger: Number(pub.dangerMeter || 0),
    day,
    totalPlayers: all.length,
    hiddenTotal: hiddenAll.length,
    // Today's vote result counts: a Hidden player voted out today is already gone tonight
    hiddenAlive: hiddenAll.filter((p) => inPlay(p.uid) && p.uid !== pub.history?.days?.[String(day)]?.eliminatedUid)
      .length,
    recruitsUsed: Number(game.serverMeta?.recruitsUsed || 0),
  });
  const ballots = game.serverMeta?.ballots?.[`day_${day}`] || pub.history?.days?.[String(day)]?.voteRevealOrder;
  return {
    'public/recruitOpen': open || null,
    'public/recruitSpotlightUid': open
      ? spotlightUid(Array.isArray(ballots) ? ballots : Object.values(ballots || {}), (u) =>
          inPlay(u) && u !== pub.history?.days?.[String(day)]?.eliminatedUid
        )
      : null,
    'public/recruitsLeft': open
      ? recruitCap(all.length) - Number(game.serverMeta?.recruitsUsed || 0)
      : null,
  };
}
