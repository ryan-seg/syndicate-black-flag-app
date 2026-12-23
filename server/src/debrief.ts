// End-of-game debrief: who the Hidden were, a chronological highlight reel with close calls,
// and awards. Pure functions over the finished game, so they can be tested without a database.
import { blindEliminationsOn } from './setupRules.ts';

type Any = Record<string, any>;

export interface Highlight {
  day: number;
  phase: string;
  timestamp: number;
  text: string;
  category: 'sabotage' | 'power' | 'vote' | 'night' | 'auction' | 'system' | 'close';
  /** A close call or turning point, shown with a marker */
  spotlight?: boolean;
}

export interface Award {
  id: string;
  title: string;
  subtitle: string;
  winnerName: string;
  winnerUid: string | null;
  stat: string;
  tone: 'glory' | 'close' | 'fun';
}

export interface HiddenReveal {
  /** Hidden players still in the game at the end */
  remaining: Array<{ uid: string; name: string; recruited: boolean }>;
  /** Hidden players who were caught or knocked out, and when */
  caught: Array<{ uid: string; name: string; day: number | null; how: 'VOTE' | 'OTHER' }>;
}

const SIDE_NAMES: Record<string, { hidden: string; loyal: string; one: string; cash: string }> = {
  mafia: { hidden: 'the Feds', loyal: 'the Family', one: 'Fed', cash: 'Dirty Cash' },
  pirates: { hidden: 'the Crown Spies', loyal: 'the Crew', one: 'Spy', cash: 'Doubloons' },
  traitors: { hidden: 'the Traitors', loyal: 'the Faithful', one: 'Traitor', cash: 'Gold' },
};
const ANONYMOUS_BALLOT_EVENTS = new Set(['citywide_blackout', 'thick_fog', 'candlelit_table']);
const inPlay = (s: unknown) => s === 'ACTIVE' || s === 'COMPROMISED';
const listOf = <T = Any>(raw: unknown): T[] =>
  Array.isArray(raw) ? (raw.filter(Boolean) as T[]) : raw && typeof raw === 'object' ? (Object.values(raw) as T[]) : [];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface DayTally {
  day: number;
  anonymous: boolean;
  ballots: Array<{ voterUid: string | null; targetUid: string | null; weight: number }>;
  totals: Record<string, number>;
  ranked: Array<[string, number]>;
  totalVotes: number;
  eliminatedUid: string | null;
}

function tallyFrom(
  day: number,
  anonymous: boolean,
  raw: Any[],
  eliminatedUid: string | null
): DayTally {
  const ballots = raw
    .filter((b: Any) => !b?.nullified)
    .map((b: Any) => ({
      voterUid: typeof b?.voterUid === 'string' ? b.voterUid : null,
      targetUid: typeof b?.targetUid === 'string' ? b.targetUid : null,
      weight: Number(b?.weight || 1),
    }));
  const totals: Record<string, number> = {};
  for (const b of ballots) if (b.targetUid) totals[b.targetUid] = (totals[b.targetUid] || 0) + b.weight;
  return {
    day,
    anonymous,
    ballots,
    totals,
    ranked: Object.entries(totals).sort((a, b) => b[1] - a[1]),
    totalVotes: ballots.reduce((n, b) => n + (b.targetUid ? b.weight : 0), 0),
    eliminatedUid,
  };
}

function ballotSignature(raw: Any[]): string {
  return raw
    .filter((b) => b && b.voterUid && b.targetUid)
    .map((b) => `${b.voterUid}:${b.targetUid}`)
    .sort()
    .join('|');
}

function tallyDays(game: Any): DayTally[] {
  const pub = game.public || {};
  const days = pub.history?.days || {};
  const out: DayTally[] = [];
  for (const day of Object.keys(days)
    .map(Number)
    .filter((d) => d >= 1)
    .sort((a, b) => a - b)) {
    const dh = days[String(day)] || {};
    const anonymous = ANONYMOUS_BALLOT_EVENTS.has(dh.eventId);
    const mainRaw = listOf<Any>(game.serverMeta?.ballots?.[`day_${day}`]).length
      ? listOf<Any>(game.serverMeta?.ballots?.[`day_${day}`])
      : listOf<Any>(dh.voteRevealOrder);

    // On the finale day the evening ballots may be archived in eveningVote if a regular finale
    // overwrote day_N ballots. Avoid double-counting when mainRaw already holds those same ballots
    // (which happens in Fire Pit finales where day_N ballots are untouched).
    const evening = game.submissions?.[`day_${day}`]?.eveningVote;
    if (evening && typeof evening === 'object') {
      const eveningRaw = Object.entries<Any>(evening).map(([voterUid, b]) => ({
        voterUid,
        targetUid: b?.targetUid ?? null,
        weight: 1,
      }));
      const evSig = ballotSignature(eveningRaw);
      const mainSig = ballotSignature(mainRaw);
      if (evSig && evSig !== mainSig) {
        out.push(tallyFrom(day, anonymous, eveningRaw, null));
      }
    }

    out.push(
      tallyFrom(day, anonymous, mainRaw, typeof dh.eliminatedUid === 'string' ? dh.eliminatedUid : null)
    );

    // Include any Fire Pit finale voting rounds recorded for this day
    const finaleRounds = listOf<Any>(game.serverMeta?.finaleBallots?.[`day_${day}`]);
    for (const round of finaleRounds) {
      const roundBallots = listOf<Any>(round?.ballots);
      if (roundBallots.length > 0) {
        out.push(
          tallyFrom(
            day,
            false,
            roundBallots,
            typeof round?.eliminatedUid === 'string' ? round.eliminatedUid : null
          )
        );
      }
    }
  }
  return out;
}

export function buildHiddenReveal(game: Any): HiddenReveal {
  const pub = game.public || {};
  const secrets = game.secrets || {};
  const players = Object.values(pub.players || {}) as Any[];
  const votedOut = new Set(
    (Object.values(pub.history?.days || {}) as Any[])
      .map((dh) => dh?.eliminatedUid)
      .filter(Boolean)
  );
  const hidden = players.filter((p) => secrets[p.uid]?.faction === 'HIDDEN');
  return {
    remaining: hidden
      .filter((p) => inPlay(p.status))
      .map((p) => ({ uid: p.uid, name: p.displayName, recruited: Boolean(secrets[p.uid]?.isRecruited) })),
    caught: hidden
      .filter((p) => !inPlay(p.status))
      .map((p) => ({
        uid: p.uid,
        name: p.displayName,
        day: typeof p.eliminatedDay === 'number' ? p.eliminatedDay : null,
        how: votedOut.has(p.uid) || p.eliminatedBy === 'vote' ? ('VOTE' as const) : ('OTHER' as const),
      }))
      .sort((a, b) => (a.day ?? 99) - (b.day ?? 99)),
  };
}

export function buildHighlights(game: Any, winner: string, winReason: string, now = Date.now()): Highlight[] {
  const pub = game.public || {};
  const secrets = game.secrets || {};
  const theme = SIDE_NAMES[game.config?.theme] || SIDE_NAMES.mafia;
  const name = (uid: string | null | undefined) => (uid && pub.players?.[uid]?.displayName) || 'Someone';
  const isHidden = (uid: string | null | undefined) => Boolean(uid && secrets[uid]?.faction === 'HIDDEN');
  const days = pub.history?.days || {};
  const tallies = new Map(tallyDays(game).map((t) => [t.day, t]));
  const out: Highlight[] = [];
  let order = 0;
  const push = (h: Omit<Highlight, 'timestamp'>) => out.push({ ...h, timestamp: now + order++ });
  const recruitDay = game.serverMeta?.flipDay;
  const recruitUid = game.serverMeta?.flipUid;

  const dayNums = Object.keys(days)
    .map(Number)
    .filter((d) => d >= 1)
    .sort((a, b) => a - b);
  for (const day of dayNums) {
    const dh = days[String(day)] || {};
    const subs = game.submissions?.[`day_${day}`] || {};

    // Missions: who sabotaged what (now it can be told)
    const squads = listOf<Any>(dh.squads);
    for (const r of listOf<Any>(dh.squadResults)) {
      if (r.outcome !== 'SABOTAGED') continue;
      const sq = squads.find((s) => s.squadId === r.squadId);
      const saboteurs = listOf<string>(sq?.memberUids).filter((u) => subs.mission?.[u]?.sabotage);
      push({
        day,
        phase: 'MIDDAY',
        category: 'sabotage',
        text: saboteurs.length
          ? `${saboteurs.map(name).join(' & ')} sabotaged ${r.name || 'a mission'}.`
          : `${r.name || 'A squad'} was sabotaged.`,
      });
    }

    // The vote
    const t = tallies.get(day);
    if (t && t.totalVotes > 0) {
      const [top, second] = t.ranked;
      const margin = top && second ? top[1] - second[1] : top ? top[1] : 0;
      if (t.eliminatedUid) {
        const votes = t.totals[t.eliminatedUid] || 0;
        if (isHidden(t.eliminatedUid)) {
          push({
            day,
            phase: 'REVEAL',
            category: 'vote',
            spotlight: true,
            text: `Caught! ${name(t.eliminatedUid)} was voted out with ${plural(votes, 'vote')}, and was one of ${theme.hidden}.`,
          });
        } else {
          push({
            day,
            phase: 'REVEAL',
            category: 'vote',
            text: `${name(t.eliminatedUid)} was voted out with ${plural(votes, 'vote')}${
              blindEliminationsOn(game.config, day) ? '' : ` (${theme.loyal})`
            }.`,
          });
        }
        if (second && margin <= 1) {
          push({
            day,
            phase: 'REVEAL',
            category: 'close',
            spotlight: true,
            text:
              margin === 0
                ? `Photo finish: ${name(t.eliminatedUid)} and ${name(second[0])} tied on ${plural(top[1], 'vote')}; the tie-break decided it.`
                : `Photo finish: ${plural(top[1], 'vote')} to ${second[1]}. ${name(second[0])} was one vote from going home instead.`,
          });
        }
      } else if (top && second && top[1] === second[1]) {
        push({ day, phase: 'REVEAL', category: 'vote', text: `A tie: nobody went home.` });
      }
      // Hidden players who drew real heat but survived the vote
      for (const [uid, votes] of t.ranked) {
        if (uid === t.eliminatedUid || !isHidden(uid)) continue;
        if (votes >= 2 && votes * 4 >= t.totalVotes) {
          push({
            day,
            phase: 'REVEAL',
            category: 'close',
            spotlight: true,
            text: `Close call: ${name(uid)} (a ${theme.one}) survived with ${plural(votes, 'vote')} against.`,
          });
        }
      }
    }
    if (dh.warnedUid) {
      push({ day, phase: 'REVEAL', category: 'vote', text: `${name(dh.warnedUid)} was put on notice.` });
    }

    // Night
    const night = subs.night || {};
    const picks: Record<string, number> = {};
    let pickers = 0;
    for (const [uid, sub] of Object.entries<Any>(night)) {
      // Rules v11: the night pick is a guess at who gets hit, not a suspect
      if (Number(game.config?.rulesVersion || 1) >= 11 || !sub?.suspectPick || isHidden(uid)) continue;
      pickers++;
      picks[sub.suspectPick] = (picks[sub.suspectPick] || 0) + 1;
    }
    const topPick = Object.entries(picks).sort((a, b) => b[1] - a[1])[0];
    if (topPick && isHidden(topPick[0]) && topPick[1] >= 2 && topPick[1] * 3 >= pickers) {
      push({
        day,
        phase: 'NIGHT',
        category: 'close',
        spotlight: true,
        text: `${plural(topPick[1], 'player')} had ${name(topPick[0])} as their top suspect that night. They were right.`,
      });
    }
    if (recruitDay === day && recruitUid) {
      push({
        day,
        phase: 'NIGHT',
        category: 'power',
        spotlight: true,
        text: `Plot twist: ${name(recruitUid)} was secretly recruited by ${theme.hidden}.`,
      });
    }
    if (dh.nightSummary) push({ day, phase: 'NIGHT', category: 'night', text: dh.nightSummary });
    if (dh.moleTaskReport?.done) {
      push({ day, phase: 'EVENING', category: 'power', text: 'A secret task was pulled off right under everyone’s nose.' });
    }
  }

  // Ending
  const lastDay = dayNums[dayNums.length - 1] || Number(pub.day || 0);
  const danger = Number(pub.dangerMeter || 0);
  if (winner === 'LOYAL' && danger >= 70) {
    push({
      day: lastDay,
      phase: 'DEBRIEF',
      category: 'close',
      spotlight: true,
      text: `Won with the danger meter at ${danger}%: that was nearly the other way.`,
    });
  }
  if (winReason) push({ day: lastDay, phase: 'DEBRIEF', category: 'system', text: winReason });
  return out;
}

/**
 * Awards: some for playing well, some for nearly pulling it off, some just for fun. Nobody gets
 * a mean one, awards are spread so as many people as possible get one, and everyone without one
 * gets a kind fallback.
 */
export function buildAwards(game: Any, winner: string): Award[] {
  const pub = game.public || {};
  const secrets = game.secrets || {};
  const theme = SIDE_NAMES[game.config?.theme] || SIDE_NAMES.mafia;
  const players = Object.values(pub.players || {}) as Any[];
  const uids = players.map((p) => p.uid);
  const name = (uid: string) => pub.players?.[uid]?.displayName || 'Someone';
  const isHidden = (uid: string | null) => Boolean(uid && secrets[uid]?.faction === 'HIDDEN');
  const tallies = tallyDays(game);
  const days = pub.history?.days || {};

  const guessGame = Number(game.config?.rulesVersion || 1) >= 11;
  const stat = () => Object.fromEntries(uids.map((u) => [u, 0])) as Record<string, number>;
  const votesAgainst = stat(); // votes received across the game
  const votesSurvived = stat(); // votes received on days they stayed in
  const huntVotes = stat(); // Loyal votes cast at Hidden players
  const rightTooEarly = stat(); // voted for a Hidden player who survived that vote
  const trustIssues = stat(); // Loyal votes at fellow Loyal
  const loneWolf = stat(); // votes for someone nobody else picked
  const withCrowd = stat(); // voted for the player who went home
  const ballotsCast = stat();
  const changes = stat();
  const sabotages = stat();
  const cleanMissions = stat();
  const sharpPicks = stat();
  const photoFinish = stat(); // voted out by a margin of 0-1 (score = 2 - margin)

  for (const t of tallies) {
    for (const [uid, v] of Object.entries(t.totals)) {
      if (!(uid in votesAgainst)) continue;
      votesAgainst[uid] += v;
      if (uid !== t.eliminatedUid) votesSurvived[uid] += v;
    }
    if (t.eliminatedUid && t.eliminatedUid in photoFinish && t.ranked.length > 1) {
      const margin = t.ranked[0][1] - t.ranked[1][1];
      if (margin <= 1) photoFinish[t.eliminatedUid] = Math.max(photoFinish[t.eliminatedUid], 2 - margin);
    }
    // Who voted for whom is only used where it was public at the time
    if (t.anonymous) continue;
    for (const b of t.ballots) {
      const v = b.voterUid;
      if (!v || !(v in ballotsCast) || !b.targetUid) continue;
      ballotsCast[v]++;
      if (!isHidden(v) && isHidden(b.targetUid)) {
        huntVotes[v]++;
        if (b.targetUid !== t.eliminatedUid) rightTooEarly[v]++;
      }
      if (!isHidden(v) && !isHidden(b.targetUid)) trustIssues[v]++;
      if ((t.totals[b.targetUid] || 0) === b.weight) loneWolf[v]++;
      if (b.targetUid === t.eliminatedUid) withCrowd[v]++;
    }
  }
  for (const [dayKey, subs] of Object.entries<Any>(game.submissions || {})) {
    const day = Number(dayKey.replace('day_', ''));
    const dh = days[String(day)] || {};
    for (const [uid, sub] of Object.entries<Any>(subs?.vote || {})) {
      if (uid in changes) changes[uid] += Math.max(0, Number(sub?.changesCount || 0) - 1);
    }
    for (const [uid, sub] of Object.entries<Any>(subs?.night || {})) {
      if (!guessGame && uid in sharpPicks && !isHidden(uid) && isHidden(sub?.suspectPick)) sharpPicks[uid]++;
    }
    const results = listOf<Any>(dh.squadResults);
    for (const sq of listOf<Any>(dh.squads)) {
      const r = results.find((x) => x.squadId === sq.squadId);
      for (const u of listOf<string>(sq.memberUids)) {
        if (!(u in sabotages)) continue;
        if (subs?.mission?.[u]?.sabotage && r?.outcome === 'SABOTAGED') sabotages[u]++;
        if (r?.outcome === 'CLEAN' && subs?.mission?.[u]) cleanMissions[u]++;
      }
    }
  }
  const alive = (u: string) => inPlay(pub.players?.[u]?.status);
  const daysPlayed = (u: string) =>
    typeof pub.players?.[u]?.eliminatedDay === 'number' ? pub.players[u].eliminatedDay : Number(pub.day || 0);

  type Def = {
    id: string;
    title: string;
    subtitle: string;
    tone: Award['tone'];
    score: (u: string) => number;
    statText: (u: string) => string;
    eligible?: (u: string) => boolean;
  };
  const defs: Def[] = [
    {
      id: 'neutral',
      title: 'Solo Wildcard Trophy',
      subtitle: 'Pulled off their own secret objective.',
      tone: 'glory',
      score: (u) => (pub.neutralWinnerUid === u ? 1 : 0),
      statText: () => 'Objective complete',
    },
    {
      id: 'ghost',
      title: 'Ghost Detective',
      subtitle: `Named a ${theme.one} from beyond the grave.`,
      tone: 'glory',
      score: (u) => (!alive(u) && isHidden(pub.players?.[u]?.ghostPredictionUid ?? null) ? 1 : 0),
      statText: (u) => `Called ${name(pub.players?.[u]?.ghostPredictionUid)}`,
    },
    {
      id: 'oracle',
      title: 'The Oracle',
      subtitle: 'Went out, then saw it all coming.',
      tone: 'glory',
      score: (u) => Number(game.secrets?.[u]?.predictionScore?.points || 0),
      statText: (u) =>
        `${plural(Number(game.secrets?.[u]?.predictionScore?.points || 0), 'point')} from ${plural(
          Number(game.secrets?.[u]?.predictionScore?.calls || 0),
          'prediction'
        )}`,
    },
    {
      id: 'deceiver',
      title: 'Master of Disguise',
      subtitle: `The ${theme.one} nobody saw coming.`,
      tone: 'glory',
      eligible: (u) => isHidden(u) && (alive(u) || (daysPlayed(u) >= 2 && votesAgainst[u] <= 2)),
      score: (u) => daysPlayed(u) * 10 + (alive(u) ? 25 : 0) - votesAgainst[u] + 1,
      statText: (u) => `${alive(u) ? 'Survived to the end' : `Lasted to Day ${daysPlayed(u)}`}, ${plural(votesAgainst[u], 'vote')} against`,
    },
    {
      id: 'hunter',
      title: 'Bloodhound',
      subtitle: `Kept voting for the right people.`,
      tone: 'glory',
      eligible: (u) => !isHidden(u),
      score: (u) => huntVotes[u],
      statText: (u) => `${plural(huntVotes[u], 'vote')} at ${theme.hidden}`,
    },
    {
      id: 'sharp',
      title: 'Sharpest Eye',
      subtitle: 'Their private suspect list was spot on.',
      tone: 'glory',
      score: (u) => sharpPicks[u],
      statText: (u) => `${plural(sharpPicks[u], 'correct night pick')}`,
    },
    {
      id: 'night_reader',
      title: 'Light Sleeper',
      subtitle: 'Kept guessing what the night would bring.',
      tone: 'glory',
      eligible: (u) => !isHidden(u),
      score: (u) => Number(game.serverMeta?.nightGuessScores?.[u] || 0),
      statText: (u) => plural(Number(game.serverMeta?.nightGuessScores?.[u] || 0), 'right night guess', 'right night guesses'),
    },
    {
      id: 'saboteur',
      title: 'Chief Saboteur',
      subtitle: 'Wrecked missions and kept a straight face.',
      tone: 'glory',
      eligible: isHidden,
      score: (u) => sabotages[u],
      statText: (u) => `${plural(sabotages[u], 'mission')} sabotaged`,
    },
    {
      id: 'mvp',
      title: 'Mission MVP',
      subtitle: 'Turned up and got the job done.',
      tone: 'glory',
      eligible: (u) => !isHidden(u),
      score: (u) => cleanMissions[u],
      statText: (u) => `${plural(cleanMissions[u], 'clean mission')}`,
    },
    {
      id: 'early',
      title: 'Right Person, Wrong Day',
      subtitle: 'Called it before anyone would listen.',
      tone: 'close',
      eligible: (u) => !isHidden(u),
      score: (u) => (rightTooEarly[u] >= 2 ? rightTooEarly[u] : 0),
      statText: (u) => `${plural(rightTooEarly[u], 'vote')} for a ${theme.one} who got away with it`,
    },
    {
      id: 'escape',
      title: 'Escape Artist',
      subtitle: 'The votes kept coming. They kept surviving.',
      tone: 'close',
      score: (u) => (votesSurvived[u] >= 2 ? votesSurvived[u] : 0),
      statText: (u) => `Survived ${plural(votesSurvived[u], 'vote')} against`,
    },
    {
      id: 'photo',
      title: 'Photo Finish',
      subtitle: 'Went home by the narrowest of margins.',
      tone: 'close',
      score: (u) => photoFinish[u],
      statText: (u) => (photoFinish[u] === 2 ? 'Lost on a tie-break' : 'Out by a single vote'),
    },
    {
      id: 'heart',
      title: 'Change of Heart',
      subtitle: 'Kept everyone guessing, including themselves.',
      tone: 'fun',
      score: (u) => (changes[u] >= 2 ? changes[u] : 0),
      statText: (u) => `${plural(changes[u], 'change')} of vote`,
    },
    {
      id: 'lone',
      title: 'Lone Wolf',
      subtitle: 'Marched to the beat of their own ballot.',
      tone: 'fun',
      score: (u) => (loneWolf[u] >= 2 ? loneWolf[u] : 0),
      statText: (u) => `${plural(loneWolf[u], 'solo vote')}`,
    },
    {
      id: 'trust',
      title: 'Trust Issues',
      subtitle: 'Suspicious of everyone. Just in case.',
      tone: 'fun',
      eligible: (u) => !isHidden(u),
      score: (u) => (trustIssues[u] >= 2 ? trustIssues[u] : 0),
      statText: (u) => `${plural(trustIssues[u], 'vote')} at teammates`,
    },
    {
      id: 'crowd',
      title: 'Crowd Pleaser',
      subtitle: 'Always on the winning side of the vote.',
      tone: 'fun',
      score: (u) => (withCrowd[u] >= 2 ? withCrowd[u] : 0),
      statText: (u) => `With the majority ${plural(withCrowd[u], 'time')}`,
    },
    {
      id: 'magnet',
      title: 'Suspicion Magnet',
      subtitle: 'Something about that face.',
      tone: 'fun',
      eligible: (u) => !isHidden(u),
      score: (u) => (votesAgainst[u] >= 3 ? votesAgainst[u] : 0),
      statText: (u) => `${plural(votesAgainst[u], 'vote')} received`,
    },
    {
      id: 'teflon',
      title: 'Teflon',
      subtitle: 'Not a single vote stuck to them all game.',
      tone: 'fun',
      score: (u) => (alive(u) && votesAgainst[u] === 0 && tallies.length >= 2 ? 1 : 0),
      statText: () => 'Zero votes received',
    },
    {
      id: 'tycoon',
      title: 'Tycoon',
      subtitle: 'Finished with the deepest pockets.',
      tone: 'fun',
      eligible: () => Boolean(game.config?.signatureMechanicEnabled),
      score: (u) => Number(pub.players?.[u]?.dirtyCash || 0) + 1,
      statText: (u) => `${Number(pub.players?.[u]?.dirtyCash || 0)} ${theme.cash}`,
    },
  ];

  const awarded = new Map<string, number>();
  const awards: Award[] = [];
  for (const def of defs) {
    const ranked = uids
      .filter((u) => (def.eligible ? def.eligible(u) : true))
      .map((u) => [u, def.score(u)] as [string, number])
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);
    if (!ranked.length) continue;
    const best = ranked[0][1];
    // Among those tied for best (or nearly), prefer someone who hasn't got an award yet
    const contenders = ranked.filter(([, s]) => s >= best * 0.8);
    const pick =
      contenders.find(([u]) => !awarded.has(u)) ||
      // Skip a fun award rather than stacking it on someone who already has two
      (def.tone === 'fun' ? contenders.find(([u]) => (awarded.get(u) || 0) < 2) : contenders[0]);
    if (!pick) continue;
    const [uid] = pick;
    awarded.set(uid, (awarded.get(uid) || 0) + 1);
    awards.push({
      id: def.id,
      title: def.title,
      subtitle: def.subtitle,
      winnerName: name(uid),
      winnerUid: uid,
      stat: def.statText(uid),
      tone: def.tone,
    });
  }

  // Everyone leaves with something
  for (const u of uids) {
    if (awarded.has(u)) continue;
    const won = (isHidden(u) ? 'HIDDEN' : 'LOYAL') === winner;
    const fallback =
      ballotsCast[u] >= 2 && changes[u] === 0
        ? { id: `steady_${u}`, title: 'Steady Hand', subtitle: 'Picked a lane and stuck to it.', stat: 'Never changed a vote' }
        : !alive(u)
        ? { id: `gone_${u}`, title: 'Gone Too Soon', subtitle: 'The game was quieter without them.', stat: `Out on Day ${daysPlayed(u)}` }
        : won
        ? { id: `along_${u}`, title: 'Along for the Win', subtitle: 'Made it to the end on the winning side.', stat: 'Survived' }
        : { id: `sport_${u}`, title: 'Good Sport', subtitle: 'Played it to the very end.', stat: 'Survived' };
    awards.push({ ...fallback, winnerName: name(u), winnerUid: u, tone: 'fun' });
  }
  return awards;
}
