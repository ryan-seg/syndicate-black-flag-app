// Secret real-world tasks for the Hidden team ("moles"), call-outs by everyone else, and the
// shared prize pot. Pure helpers: the engine and endpoints apply what they return.

export const TASK_TEMPLATES: Array<{ id: string; text: string }> = [
  { id: 'word_pineapple', text: 'Get {name} to use the word "pineapple" in the group chat.' },
  { id: 'voice_note', text: 'Get someone to send a voice note in the group chat.' },
  { id: 'first_suggest', text: "Be the first to suggest a name for today's vote, and make it {name}." },
  { id: 'agree', text: 'Get {name} to agree with something you say in the group chat.' },
  { id: 'holidays', text: 'Get two players talking about holidays.' },
  { id: 'gif', text: 'Send a GIF in the group chat that someone reacts to.' },
  { id: 'question', text: 'Get {name} to ask you a question.' },
  { id: 'compliment', text: 'Compliment {name} in the group chat without it looking odd.' },
  { id: 'trust_me', text: 'Get someone to say "trust me".' },
  { id: 'food', text: 'Get the group chat talking about food.' },
  { id: 'defend', text: 'Defend {name} the next time someone suspects them.' },
  { id: 'film', text: 'Get the group talking about a film or TV show for at least three messages.' },
  { id: 'emoji', text: 'Get {name} to send the 🍕 emoji.' },
  { id: 'who_trust', text: 'Ask the group who they trust most, and get at least two answers.' },
  { id: 'banana', text: 'Use the word "banana" naturally in three different messages today.' },
  { id: 'photo', text: 'Get {name} to share a photo.' },
  { id: 'i_knew_it', text: 'Get someone to say "I knew it".' },
  { id: 'poll', text: 'Start a poll or quick vote in the group chat about anything.' },
  { id: 'laugh', text: 'Make the group laugh (at least two laughing replies or reactions).' },
  { id: 'nickname', text: 'Give {name} a nickname that someone else then uses.' },
];

/** Call-outs each player gets for the whole game. */
export const CALLOUTS_PER_GAME = 2;
/** Gold paid (privately) for a secret task done without being called out. */
export const TASK_REWARD_GOLD = 40;
/** Day phases in which tasks can be done and call-outs made. */
export const TASK_PHASES = new Set(['MORNING', 'MIDDAY', 'EVENING']);

export const optionOn = (config: any, key: 'moleTasks' | 'prizePot' | 'ghostHaunting'): boolean => config?.[key] !== false;

const alive = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';
const isMole = (s: any) => s?.faction === 'HIDDEN';

/** Gives every living mole a fresh task for the day (a different one from yesterday). */
export function assignMoleTasks(
  players: Record<string, any>,
  secrets: Record<string, any>,
  day: number,
  rand: () => number = Math.random
): Record<string, any> {
  const updates: Record<string, any> = {};
  const others = Object.keys(players).filter((u) => alive(players[u]) && !isMole(secrets[u]));
  const used = new Set<string>();
  for (const [uid, p] of Object.entries(players)) {
    if (!alive(p) || !isMole(secrets[uid])) continue;
    // Already has today's task (e.g. the organiser went Back and forward again): keep it
    if (secrets[uid]?.moleTask?.day === day) {
      used.add(secrets[uid].moleTask.id);
      continue;
    }
    const prev = secrets[uid]?.moleTask?.id;
    let pool = TASK_TEMPLATES.filter((t) => t.id !== prev && !used.has(t.id));
    if (others.length === 0) pool = pool.filter((t) => !t.text.includes('{name}'));
    if (pool.length === 0) continue;
    const t = pool[Math.floor(rand() * pool.length)];
    used.add(t.id);
    const target = others.length ? others[Math.floor(rand() * others.length)] : null;
    updates[`secrets/${uid}/moleTask`] = {
      day,
      id: t.id,
      text: t.text.replace('{name}', target ? players[target]?.displayName || 'someone' : 'someone'),
      targetUid: t.text.includes('{name}') ? target : null,
      status: 'OPEN',
    };
  }
  return updates;
}

/**
 * End of the day (after the vote): a task marked done and not called out earns the mole
 * TASK_REWARD_GOLD, held privately and spendable at the silent bid. The public only learns
 * whether any task was completed or foiled (1/0), never how many: counts would give away a
 * lower bound on how many Hidden are still alive.
 */
export function settleMoleTasks(
  secrets: Record<string, any>,
  day: number
): { updates: Record<string, any>; report: { done: number; foiled: number }; rewarded: string[] } {
  const updates: Record<string, any> = {};
  const report = { done: 0, foiled: 0 };
  const rewarded: string[] = [];
  for (const [uid, s] of Object.entries(secrets || {})) {
    const task = s?.moleTask;
    if (!task || task.day !== day || task.settled) continue;
    if (task.status === 'FOILED') report.foiled = 1;
    else if (task.status === 'DONE') {
      report.done = 1;
      rewarded.push(uid);
      // Paid privately: a public balance jump at night would point straight at the Hidden.
      updates[`secrets/${uid}/bonusGold`] = Number(s?.bonusGold || 0) + TASK_REWARD_GOLD;
    }
    updates[`secrets/${uid}/moleTask/settled`] = true;
  }
  return { updates, report, rewarded };
}

export type CallOutCheck =
  | { ok: true; foils: boolean }
  | { ok: false; error: string };

/** Rules for one call-out. The caller is never told whether it hit. */
export function checkCallOut(
  phase: string,
  day: number,
  callerUid: string,
  targetUid: string,
  players: Record<string, any>,
  secrets: Record<string, any>
): CallOutCheck {
  if (!TASK_PHASES.has(phase)) return { ok: false, error: 'Call-outs are made during the day.' };
  if (!alive(players[callerUid])) return { ok: false, error: "You're out of the game." };
  if (targetUid === callerUid || !alive(players[targetUid]))
    return { ok: false, error: 'Pick another player who is still in the game.' };
  const me = secrets[callerUid] || {};
  if (Number(me.calloutsUsed || 0) >= CALLOUTS_PER_GAME)
    return { ok: false, error: 'You have used all your call-outs.' };
  if (me.calloutDay === day) return { ok: false, error: 'One call-out a day.' };
  const task = secrets[targetUid]?.moleTask;
  const foils =
    isMole(secrets[targetUid]) && task?.day === day && !task.settled && (task.status === 'OPEN' || task.status === 'DONE');
  return { ok: true, foils };
}

/** Prize pot change for one squad's mission. */
export function potDeltaForSquad(outcome: 'CLEAN' | 'SABOTAGED', thresholdMissed = false): number {
  if (outcome === 'SABOTAGED') return -50;
  return thresholdMissed ? 50 : 100;
}

/** Who shares the pot at the end: the winning side's survivors (or the whole side if none). */
export function splitPrizePot(
  total: number,
  winner: string,
  players: Record<string, any>,
  secrets: Record<string, any>
): { total: number; winner: string; winnerUids: string[]; share: number } {
  const side = Object.keys(players).filter((u) =>
    winner === 'HIDDEN' ? isMole(secrets[u]) : winner === 'LOYAL' ? secrets[u]?.faction === 'LOYAL' : false
  );
  const survivors = side.filter((u) => alive(players[u]));
  const winnerUids = survivors.length ? survivors : side;
  const share = winnerUids.length ? Math.floor(Math.max(0, total) / winnerUids.length) : 0;
  return { total: Math.max(0, total), winner, winnerUids, share };
}
