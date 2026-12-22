// The daily Mission Lead (Tactical and Cutthroat, 8+ players): one player who may swap two
// people between squads, once, while missions are open. Everything here is public.
import type * as admin from 'firebase-admin';
import { addPlayerNotice, getDb, shuffle, withPhaseLock } from './core.ts';
import { buildSquadTargets } from './squadTargets.ts';

/**
 * Squads need time to answer again, so swaps stop an hour before the deadline, or halfway through
 * a phase shorter than two hours (a day started off schedule can be that short).
 */
export function leadSwapCutoffMs(phaseMs: number): number {
  return Math.max(0, Math.min(60 * 60_000, Math.floor(phaseMs / 2)));
}

/** A random living player, preferring people who haven't led yet. */
export function pickMissionLead(livingUids: string[], pastLeads: string[]): string | null {
  const fresh = livingUids.filter((u) => !pastLeads.includes(u));
  return shuffle(fresh.length > 0 ? fresh : livingUids)[0] ?? null;
}

export function pastMissionLeads(pub: any): string[] {
  return Object.values<any>(pub?.history?.days || {})
    .map((d) => d?.missionLeadUid)
    .filter((u): u is string => typeof u === 'string');
}

export type LeadSwapResult = { ok: true } | { ok: false; error: string };

/**
 * Swaps two players between squads. Both squads get fresh nominees or hints, and anything they
 * had already locked in is cleared, because it was an answer for a different team.
 */
export async function missionLeadSwapServer(
  gameId: string,
  leadUid: string,
  uidA: string,
  uidB: string,
  now = Date.now()
): Promise<LeadSwapResult> {
  const result = await withPhaseLock(gameId, async (): Promise<LeadSwapResult> => {
    const gameRef = getDb().ref(`games/${gameId}`) as admin.database.Reference;
    const game = (await gameRef.get()).val();
    const pub = game?.public || {};
    const day = Number(pub.day || 0);
    const lead = pub.missionLead;
    if (pub.phase !== 'MIDDAY' || !lead || lead.day !== day) {
      return { ok: false, error: 'Squads can only be swapped while missions are open' };
    }
    if (lead.uid !== leadUid) return { ok: false, error: 'Only today’s Mission Lead can swap squads' };
    if (lead.swapped) return { ok: false, error: 'You have already made today’s swap' };
    const status = pub.players?.[leadUid]?.status;
    if (status !== 'ACTIVE' && status !== 'COMPROMISED') {
      return { ok: false, error: 'Only a player still in the game can swap squads' };
    }
    if (!pub.paused && Number(pub.phaseEndsAt || 0) - now < Number(lead.cutoffMs ?? 60 * 60_000)) {
      return { ok: false, error: 'Too close to the deadline: squads need time to answer again' };
    }
    const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
    const a = squads.findIndex((s) => (s?.memberUids || []).includes(uidA));
    const b = squads.findIndex((s) => (s?.memberUids || []).includes(uidB));
    if (a < 0 || b < 0 || a === b) return { ok: false, error: 'Pick two players from different squads' };

    const factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
    for (const [uid, sec] of Object.entries<any>(game.secrets || {})) {
      factions[uid] =
        sec?.faction === 'HIDDEN' ? 'HIDDEN' : sec?.faction === 'NEUTRAL' ? 'NEUTRAL' : 'LOYAL';
    }
    const living = Object.values<any>(pub.players || {})
      .filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
      .map((p) => p.uid as string);

    const updates: Record<string, any> = {
      'public/missionLead/swapped': [uidA, uidB],
      [`public/history/days/${day}/missionLeadSwap`]: [uidA, uidB],
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    const next = squads.map((sq, i) => {
      if (i !== a && i !== b) return sq;
      const memberUids = (sq.memberUids as string[]).map((u) => (u === uidA ? uidB : u === uidB ? uidA : u));
      const t = buildSquadTargets(sq.missionId, memberUids, living, factions, day);
      if (t.safehouseLayout) {
        updates[`serverMeta/safehouseLayouts/day_${day}/${sq.squadId}`] = t.safehouseLayout;
      }
      for (const uid of memberUids) {
        updates[`secrets/${uid}/safehouseHint`] = t.safehouseHints[uid] ?? null;
        updates[`submissions/day_${day}/mission/${uid}`] = null;
        updates[`public/players/${uid}/hasSubmittedPhase`] = false;
        addPlayerNotice(updates, uid, 'squad_changed', day, {
          lead: String(pub.players?.[leadUid]?.displayName || 'The Mission Lead'),
          first: String(pub.players?.[uidA]?.displayName || 'Someone'),
          second: String(pub.players?.[uidB]?.displayName || 'someone'),
        });
      }
      return {
        ...sq,
        memberUids,
        leadUid: memberUids.includes(sq.leadUid) ? sq.leadUid : memberUids[0],
        dilemmaNominees: t.dilemmaNominees,
        dilemmaSpotlight: t.dilemmaSpotlight,
      };
    });
    updates['public/currentSquads'] = next;
    updates[`public/history/days/${day}/squads`] = next;
    await gameRef.update(updates);
    return { ok: true };
  });
  return result ?? { ok: false, error: 'The game is moving on. Try again in a moment' };
}
