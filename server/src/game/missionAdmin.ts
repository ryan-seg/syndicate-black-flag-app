// Host tools for today's mission: swap it, or re-pick Two Truths subjects.
import type * as admin from 'firebase-admin';
import { resolveTheme, shuffle } from './core.ts';
import { ANSWER_KEY, MISSION_IDS, buildTwoTruthsClueFor, getServerMissionBucket, isTriviaMission, isTwoTruthsMission, splitMissionAnswers } from './missions.ts';

/** Teams whose Two Truths statements belong to one of their own members (older games lack subjectUid). */
export function teamsWithOwnTwoTruths(squads: any[], players: Record<string, any>): number[] {
  const out: number[] = [];
  (squads || []).forEach((sq, i) => {
    const clue = sq?.twoTruthsClue;
    if (!clue || !isTwoTruthsMission(sq.missionId)) return;
    const members: string[] = Array.isArray(sq.memberUids) ? sq.memberUids : [];
    const own = clue.subjectUid
      ? members.includes(clue.subjectUid)
      : members.some((u) => players?.[u]?.displayName === clue.playerName);
    if (own) out.push(i);
  });
  return out;
}

/**
 * Organiser fix for today's Two Truths: a team that got one of its own members' statements is
 * given someone else's instead, and that team's mission answers are cleared so they answer again.
 */
export async function repickOwnTwoTruthsServer(gameRef: admin.database.Reference): Promise<{ teams: string[] }> {
  const game = (await gameRef.get()).val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') {
    throw new Error('Only possible before missions close');
  }
  const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  const idxs = teamsWithOwnTwoTruths(squads, pub.players || {});
  if (idxs.length === 0) return { teams: [] };
  const intake = game.submissions?.day_0?.intake || {};
  // Keep other teams' subjects off-limits where possible
  const used = new Set<string>();
  squads.forEach((sq, i) => {
    if (idxs.includes(i) || !sq?.twoTruthsClue) return;
    const uid =
      sq.twoTruthsClue.subjectUid ||
      Object.keys(pub.players || {}).find((u) => pub.players[u]?.displayName === sq.twoTruthsClue.playerName);
    if (uid) used.add(uid);
  });
  const updates: Record<string, any> = {};
  const teams: string[] = [];
  for (const i of idxs) {
    const sq = squads[i];
    const members: string[] = sq.memberUids || [];
    const clue = buildTwoTruthsClueFor(intake, pub.players || {}, members, used);
    if (!clue || members.includes(String(clue.subjectUid))) continue; // nobody else has facts
    const { [ANSWER_KEY]: answer, ...publicClue } = clue as any;
    updates[`public/currentSquads/${i}/twoTruthsClue`] = publicClue;
    updates[`serverMeta/missionAnswers/${sq.squadId}`] = String(answer);
    for (const u of members) {
      updates[`submissions/day_${pub.day}/mission/${u}`] = null;
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    }
    teams.push(sq.name);
  }
  if (teams.length > 0) {
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;
    await gameRef.update(updates);
  }
  return { teams };
}

export async function swapTodaysMissionServer(
  gameRef: admin.database.Reference,
  targetBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL',
  allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>
): Promise<{ missionIds: string[] }> {
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');
  const game = snap.val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') {
    throw new Error('Mission can only be swapped during Morning or Midday');
  }
  const theme = resolveTheme(game.config?.theme);
  const missionPool = MISSION_IDS[theme];
  const recent: string[] = Array.isArray(pub.recentMissionIds) ? [...pub.recentMissionIds] : [];
  const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  const bucketPool = missionPool.filter((m) => getServerMissionBucket(m) === targetBucket);
  const pool = bucketPool.length > 0 ? bucketPool : missionPool;

  const intakeSubs = game.submissions?.day_0?.intake || {};
  const configuredPrompts: string[] = [
    ...(Array.isArray(game.config?.day0Prompts) ? game.config.day0Prompts : []),
    ...(Array.isArray(game.config?.customPrompts) ? game.config.customPrompts : []),
  ];

  const buildTriviaClue = () => {
    const entries: Array<{ uid: string; prompt: string; answer: string }> = [];
    Object.entries(intakeSubs).forEach(([uid, prof]: [string, any]) => {
      Object.entries(prof?.answers || {}).forEach(([idx, ans]: [string, any]) => {
        if (String(ans || '').trim()) {
          entries.push({
            uid,
            prompt: configuredPrompts[Number(idx)] || `Day-0 Dossier Question #${Number(idx) + 1}`,
            answer: String(ans).trim(),
          });
        }
      });
    });
    if (entries.length === 0) return null;
    const pick = entries[Math.floor(Math.random() * entries.length)];
    const ownerName = pub.players?.[pick.uid]?.displayName || 'Unknown';
    const decoys = shuffle(
      Object.values(pub.players || {})
        .filter((p: any) => p.uid !== pick.uid)
        .map((p: any) => p.displayName)
    ).slice(0, 2);
    return {
      prompt: pick.prompt,
      answer: pick.answer,
      candidateNames: shuffle([ownerName, ...decoys]),
      [ANSWER_KEY]: ownerName,
    };
  };

  const twoTruthsUsed = new Set<string>();

  const nextSquads = squads.map((sq) => {
    const fresh = pool.filter((m) => !recent.includes(m));
    const candidates = fresh.length > 0 ? fresh : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    recent.push(picked);
    return {
      ...sq,
      missionId: picked,
      handoff: null,
      triviaClue: isTriviaMission(picked) ? buildTriviaClue() : null,
      twoTruthsClue: isTwoTruthsMission(picked)
        ? buildTwoTruthsClueFor(intakeSubs, pub.players || {}, sq.memberUids || [], twoTruthsUsed)
        : null,
    };
  });

  const split = splitMissionAnswers(nextSquads);
  const dayNum = Number(pub.day || 1);
  const updates: Record<string, any> = {
    'public/currentSquads': split.squads,
    [`public/history/days/${dayNum}/squads`]: split.squads,
    'serverMeta/missionAnswers': split.keys,
    'serverMeta/handoff': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
    [`submissions/day_${dayNum}/mission`]: null,
    'public/recentMissionIds': recent.slice(-24),
    'public/lastMissionBucket': targetBucket,
  };
  for (const [uid, sec] of Object.entries<any>(game.secrets || {})) {
    if (sec?.handoff) {
      updates[`secrets/${uid}/handoff`] = null;
    }
  }
  if (pub.phase === 'MIDDAY') {
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
  }
  if (Array.isArray(allowedMissionBuckets) && allowedMissionBuckets.length > 0) {
    updates['config/allowedMissionBuckets'] = allowedMissionBuckets;
  }
  await gameRef.update(updates);
  return { missionIds: nextSquads.map((s) => s.missionId) };
}
