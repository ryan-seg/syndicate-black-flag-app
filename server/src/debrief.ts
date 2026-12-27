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

const SIDE_NAMES: Record<string, { hidden: string; loyal: string; one: string }> = {
  mafia: { hidden: 'the Feds', loyal: 'the Family', one: 'Fed' },
  pirates: { hidden: 'the Crown Spies', loyal: 'the Crew', one: 'Crown Spy' },
  traitors: { hidden: 'the Traitors', loyal: 'the Faithful', one: 'Traitor' },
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

/** A choice has to be made at least this often before it earns an award. */
const REPEATS = 2;

/**
 * Awards for things a player chose to do again and again. One-off moments, luck and things done to
 * a player don't count, so a short game may give few awards and some players may not get one.
 */
export function buildAwards(game: Any): Award[] {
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
  const huntVotes = stat(); // Loyal votes cast at Hidden players
  const rightTooEarly = stat(); // voted for a Hidden player who survived that vote
  const trustIssues = stat(); // Loyal votes at fellow Loyal
  const framed = stat(); // Hidden votes that helped send a Loyal player out
  const loneWolf = stat(); // votes for someone nobody else picked
  const withCrowd = stat(); // voted for the player who went home
  const ballotsCast = stat();
  const changedDays = stat(); // days they changed their vote
  const sabotages = stat();
  const sharpPicks = stat();
  const nose = stat(); // named a Hidden player as their daily suspect
  const keptWord = stat(); // voted for the player they said they suspect
  const brokeWord = stat(); // voted for the player they said they trust
  const targetDays: Record<string, Record<string, Set<number>>> = {}; // voter -> target -> days

  for (const t of tallies) {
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
      if (isHidden(v) && !isHidden(b.targetUid) && b.targetUid === t.eliminatedUid) framed[v]++;
      if ((t.totals[b.targetUid] || 0) === b.weight) loneWolf[v]++;
      if (b.targetUid === t.eliminatedUid) withCrowd[v]++;
      const mine = (targetDays[v] ??= {});
      (mine[b.targetUid] ??= new Set()).add(t.day);
    }
  }
  for (const [day, dh] of Object.entries<Any>(days)) {
    for (const [uid, read] of Object.entries<Any>(dh?.reads || {})) {
      if (!(uid in nose)) continue;
      if (!isHidden(uid) && isHidden(read?.suspect)) nose[uid]++;
      const votedFor = (target: unknown) =>
        typeof target === 'string' && Boolean(targetDays[uid]?.[target]?.has(Number(day)));
      if (votedFor(read?.suspect)) keptWord[uid]++;
      if (votedFor(read?.trust)) brokeWord[uid]++;
    }
  }
  /** The player someone voted for on the most days */
  const grudge = (u: string): [string | null, number] =>
    Object.entries(targetDays[u] || {}).reduce<[string | null, number]>(
      (best, [target, on]) => (on.size > best[1] ? [target, on.size] : best),
      [null, 0]
    );
  for (const [dayKey, subs] of Object.entries<Any>(game.submissions || {})) {
    const dh = days[dayKey.replace('day_', '')] || {};
    for (const [uid, sub] of Object.entries<Any>(subs?.vote || {})) {
      if (uid in changedDays && Number(sub?.changesCount || 0) > 1) changedDays[uid]++;
    }
    for (const [uid, sub] of Object.entries<Any>(subs?.night || {})) {
      if (!guessGame && uid in sharpPicks && !isHidden(uid) && isHidden(sub?.suspectPick)) sharpPicks[uid]++;
    }
    const results = listOf<Any>(dh.squadResults);
    for (const sq of listOf<Any>(dh.squads)) {
      const r = results.find((x) => x.squadId === sq.squadId);
      for (const u of listOf<string>(sq.memberUids)) {
        if (u in sabotages && subs?.mission?.[u]?.sabotage && r?.outcome === 'SABOTAGED') sabotages[u]++;
      }
    }
  }
  const nightGuesses = (u: string) => Number(game.serverMeta?.nightGuessScores?.[u] || 0);
  /** A voting habit has to cover at least half of the votes they cast */
  const habit = (n: number, u: string) => n * 2 >= ballotsCast[u];

  type Def = {
    id: string;
    title: string;
    subtitle: string;
    tone: Award['tone'];
    /** How many times they made this choice */
    count: (u: string) => number;
    statText: (u: string) => string;
    eligible?: (u: string) => boolean;
    /** Ranks those who qualify, when not by how often */
    score?: (u: string) => number;
    /** Needed this many times instead of REPEATS */
    atLeast?: number;
  };
  const defs: Def[] = [
    {
      id: 'oracle',
      title: 'The Oracle',
      subtitle: 'Went out, then kept calling it right.',
      tone: 'glory',
      count: (u) => Number(secrets[u]?.predictionScore?.right || 0),
      score: (u) => Number(secrets[u]?.predictionScore?.points || 0),
      statText: (u) =>
        `${Number(secrets[u]?.predictionScore?.right || 0)} of ${plural(
          Number(secrets[u]?.predictionScore?.calls || 0),
          'prediction'
        )} right`,
    },
    {
      id: 'deceiver',
      title: 'Master of Disguise',
      subtitle: 'Kept helping the group vote out its own.',
      tone: 'glory',
      count: (u) => framed[u],
      statText: (u) => `Helped send out ${framed[u]} of ${theme.loyal}`,
    },
    {
      id: 'hunter',
      title: 'Bloodhound',
      subtitle: `Kept voting for the right people.`,
      tone: 'glory',
      eligible: (u) => habit(huntVotes[u], u),
      count: (u) => huntVotes[u],
      statText: (u) => `${plural(huntVotes[u], 'vote')} at ${theme.hidden}`,
    },
    {
      id: 'nose',
      title: 'Nose for Trouble',
      subtitle: `Kept naming a ${theme.one} as their suspect.`,
      tone: 'glory',
      count: (u) => nose[u],
      statText: (u) => `Right on ${plural(nose[u], 'day')}`,
    },
    {
      id: 'sharp',
      title: 'Sharpest Eye',
      subtitle: 'Their private suspect list was spot on.',
      tone: 'glory',
      count: (u) => sharpPicks[u],
      statText: (u) => `${plural(sharpPicks[u], 'correct night pick')}`,
    },
    {
      id: 'night_reader',
      title: 'Light Sleeper',
      subtitle: 'Kept guessing what the night would bring.',
      tone: 'glory',
      eligible: (u) => !isHidden(u),
      count: nightGuesses,
      statText: (u) => plural(nightGuesses(u), 'right night guess', 'right night guesses'),
    },
    {
      id: 'saboteur',
      title: 'Chief Saboteur',
      subtitle: 'Kept wrecking missions with a straight face.',
      tone: 'glory',
      eligible: isHidden,
      count: (u) => sabotages[u],
      statText: (u) => `${plural(sabotages[u], 'mission')} sabotaged`,
    },
    {
      id: 'early',
      title: 'Right Person, Wrong Day',
      subtitle: 'Kept calling it before anyone would listen.',
      tone: 'close',
      count: (u) => rightTooEarly[u],
      statText: (u) => `${plural(rightTooEarly[u], 'vote')} for a ${theme.one} who got away with it`,
    },
    {
      id: 'two_faced',
      title: 'With Friends Like These',
      subtitle: 'Kept voting for the player they said they trusted.',
      tone: 'fun',
      count: (u) => brokeWord[u],
      statText: (u) => `On ${plural(brokeWord[u], 'day')}`,
    },
    {
      id: 'word',
      title: 'True to Their Word',
      subtitle: 'Named a suspect, then voted for them.',
      tone: 'fun',
      count: (u) => keptWord[u],
      statText: (u) => `On ${plural(keptWord[u], 'day')}`,
    },
    {
      id: 'grudge',
      title: 'Unfinished Business',
      subtitle: 'Kept coming back for the same player.',
      tone: 'fun',
      eligible: (u) => habit(grudge(u)[1], u),
      count: (u) => grudge(u)[1],
      statText: (u) => `Voted for ${name(grudge(u)[0] || '')} on ${plural(grudge(u)[1], 'day')}`,
    },
    {
      id: 'heart',
      title: 'Change of Heart',
      subtitle: 'Kept everyone guessing, including themselves.',
      tone: 'fun',
      count: (u) => changedDays[u],
      statText: (u) => `Changed their vote on ${plural(changedDays[u], 'day')}`,
    },
    {
      id: 'lone',
      title: 'Lone Wolf',
      subtitle: 'Marched to the beat of their own ballot.',
      tone: 'fun',
      eligible: (u) => habit(loneWolf[u], u),
      count: (u) => loneWolf[u],
      statText: (u) => `${plural(loneWolf[u], 'solo vote')}`,
    },
    {
      id: 'trust',
      title: 'Trust Issues',
      subtitle: 'Suspicious of everyone. Just in case.',
      tone: 'fun',
      atLeast: 3,
      eligible: (u) => habit(trustIssues[u], u),
      count: (u) => trustIssues[u],
      statText: (u) => `${plural(trustIssues[u], 'vote')} at teammates`,
    },
    {
      id: 'crowd',
      title: 'Crowd Pleaser',
      subtitle: 'Kept landing on the winning side of the vote.',
      tone: 'fun',
      eligible: (u) => habit(withCrowd[u], u),
      count: (u) => withCrowd[u],
      statText: (u) => `With the majority ${plural(withCrowd[u], 'time')}`,
    },
  ];

  const awarded = new Map<string, number>();
  const awards: Award[] = [];
  for (const def of defs) {
    const score = def.score ?? def.count;
    const ranked = uids
      .filter((u) => def.count(u) >= (def.atLeast ?? REPEATS) && (def.eligible ? def.eligible(u) : true))
      .sort((a, b) => score(b) - score(a));
    if (!ranked.length) continue;
    // Among those tied for best, prefer whoever has the fewest awards so far
    const [uid] = ranked
      .filter((u) => score(u) === score(ranked[0]))
      .sort((a, b) => (awarded.get(a) || 0) - (awarded.get(b) || 0));
    // Skip a fun award rather than stacking it on someone who already has two
    if (def.tone === 'fun' && (awarded.get(uid) || 0) >= 2) continue;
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
  return awards;
}
