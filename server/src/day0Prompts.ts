// Shared 30-prompt zero-recall Day 0 bank (UK-natural, PG / coworker-safe).
// Identical across The Castle, The Syndicate, and Black Flag.
// Stable promptIds ensure 1-tap "Swap question" never mismatches Question + Answer when resurfaced.

export type Day0Bucket = 'right_now' | 'habits' | 'tastes' | 'hypotheticals';

export interface ZeroRecallPrompt {
  id: string;
  bucket: Day0Bucket;
  question: string;
}

export const ZERO_RECALL_PROMPTS: ZeroRecallPrompt[] = [
  // right_now — Right-Now Snapshots (Q1–7)
  { id: 'rn_01', bucket: 'right_now', question: 'What is the closest object (other than your phone) to your left hand right now?' },
  { id: 'rn_02', bucket: 'right_now', question: 'Describe the last photo in your camera roll in five words.' },
  { id: 'rn_03', bucket: 'right_now', question: "What's the last thing you bought online?" },
  { id: 'rn_04', bucket: 'right_now', question: "What's the last thing you ate or drank?" },
  { id: 'rn_05', bucket: 'right_now', question: "What's the last thing you searched on Google or YouTube?" },
  { id: 'rn_06', bucket: 'right_now', question: "What's the last song or podcast you listened to?" },
  { id: 'rn_07', bucket: 'right_now', question: 'How many alarms do you set in the morning—and how many do you actually snooze?' },

  // habits — Everyday Habits & Go-To Picks (Q8–15)
  { id: 'hab_01', bucket: 'habits', question: "What's your exact go-to order at a café or takeaway?" },
  { id: 'hab_02', bucket: 'habits', question: 'What\'s your ultimate "can\'t be bothered to cook" dinner?' },
  { id: 'hab_03', bucket: 'habits', question: "What's your go-to snack when you open the cupboard at 9 PM?" },
  { id: 'hab_04', bucket: 'habits', question: "What's one everyday chore you always put off until the last possible second?" },
  { id: 'hab_05', bucket: 'habits', question: 'Describe your ideal Sunday afternoon in five words.' },
  { id: 'hab_06', bucket: 'habits', question: "What's a small everyday sound or habit that quietly winds you up?" },
  { id: 'hab_07', bucket: 'habits', question: "What's a hobby, sport, or game you enjoy—even if you're not great at it?" },
  { id: 'hab_08', bucket: 'habits', question: "What's one skill or hobby you'd genuinely like to get better at this year?" },

  // tastes — Instant Tastes & Opinions (Q16–23)
  { id: 'tas_01', bucket: 'tastes', question: "What's a really popular food or drink you just don't like?" },
  { id: 'tas_02', bucket: 'tastes', question: "What's a TV show, film, or game you'd happily recommend to anyone?" },
  { id: 'tas_03', bucket: 'tastes', question: "What's a flavour of crisps, chocolate, or ice cream that belongs in the bin?" },
  { id: 'tas_04', bucket: 'tastes', question: "What's one household item that's always worth paying extra for the good version?" },
  { id: 'tas_05', bucket: 'tastes', question: "What's a smell you genuinely love?" },
  { id: 'tas_06', bucket: 'tastes', question: "What's a band, artist, or album you never get tired of?" },
  { id: 'tas_07', bucket: 'tastes', question: "What's a small everyday comfort that always improves your day?" },
  { id: 'tas_08', bucket: 'tastes', question: "What's a seasonal thing (summer, autumn, winter, or spring) you look forward to most?" },

  // hypotheticals — Easy "Pick One" Hypotheticals (Q24–30)
  { id: 'hyp_01', bucket: 'hypotheticals', question: 'You get a completely free weekday off tomorrow with zero chores—what are you doing?' },
  { id: 'hyp_02', bucket: 'hypotheticals', question: 'Someone hands you £100 that has to be spent purely on fun today—what do you buy?' },
  { id: 'hyp_03', bucket: 'hypotheticals', question: "You're in charge of the music for a three-hour road trip—what's the first track you put on?" },
  { id: 'hyp_04', bucket: 'hypotheticals', question: 'If you had to eat the exact same breakfast every morning for a year, what are you picking?' },
  { id: 'hyp_05', bucket: 'hypotheticals', question: 'If you could add one dream room to your house with an unlimited budget, what is it?' },
  { id: 'hyp_06', bucket: 'hypotheticals', question: 'If you could be front-row at any live concert, match, or show (past or present), what are you picking?' },
  { id: 'hyp_07', bucket: 'hypotheticals', question: 'If you could instantly play one musical instrument brilliantly, which one?' },
];

export const PROMPT_BY_ID: Record<string, ZeroRecallPrompt> = Object.fromEntries(
  ZERO_RECALL_PROMPTS.map((p) => [p.id, p])
);

export function getDay0PromptText(promptId: string): string | null {
  return PROMPT_BY_ID[promptId]?.question ?? null;
}

function randomFrom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Default 2-prompt Day 0 draw:
 * - Slot 1: `right_now` or `habits` (ultra-fast icebreaker, ideal for Days 1–2 QotD)
 * - Slot 2: `tastes` or `hypotheticals` (personality read, ideal for The Hot Seat)
 */
export function pickDay0PromptPair(recentIds: string[] = []): [ZeroRecallPrompt, ZeroRecallPrompt] {
  const freshOrAll = (buckets: Day0Bucket[]) => {
    const all = ZERO_RECALL_PROMPTS.filter((p) => buckets.includes(p.bucket));
    const fresh = all.filter((p) => !recentIds.includes(p.id));
    return fresh.length > 0 ? fresh : all;
  };
  return [
    randomFrom(freshOrAll(['right_now', 'habits'])),
    randomFrom(freshOrAll(['tastes', 'hypotheticals'])),
  ];
}

/** 1-tap "Swap question" within the same bucket so players keep balanced prompt variety. */
export function swapDay0Prompt(currentId: string, excludeIds: string[] = []): ZeroRecallPrompt {
  const current = PROMPT_BY_ID[currentId];
  const bucket: Day0Bucket = current?.bucket ?? 'right_now';
  const exclude = new Set([currentId, ...excludeIds]);
  const pool = ZERO_RECALL_PROMPTS.filter((p) => p.bucket === bucket && !exclude.has(p.id));
  if (pool.length > 0) return randomFrom(pool);
  return ZERO_RECALL_PROMPTS.find((p) => p.bucket === bucket) ?? ZERO_RECALL_PROMPTS[0];
}

/** Auto-rotates Two Truths & a Lie in roughly 1 of every 4 games (~25%). */
export function shouldEnableTwoTruths(roll = Math.random()): boolean {
  return roll < 0.25;
}

/**
 * Picks a strong anonymous Day 0 Question + Answer card for The Hot Seat (M12) or Days 1–2 QotD.
 * Prefers multi-word (>=2 words) or unique answers so players aren't stuck guessing "Toast".
 */
export function pickHotSeatCard(
  intakeSubs: Record<string, any> | undefined,
  livingUids: string[],
  preferBuckets: Day0Bucket[] = ['tastes', 'hypotheticals', 'habits']
): { authorUid: string; promptId: string; question: string; answer: string } | null {
  if (!intakeSubs) return null;
  const candidates: Array<{
    authorUid: string;
    promptId: string;
    question: string;
    answer: string;
    score: number;
  }> = [];

  for (const uid of livingUids) {
    const answers = intakeSubs[uid]?.answers;
    if (!answers || typeof answers !== 'object') continue;
    for (const [key, rawVal] of Object.entries<any>(answers)) {
      const val = String(rawVal ?? '').trim();
      if (!val) continue;
      const meta = PROMPT_BY_ID[key];
      if (!meta) continue;
      const words = val.split(/\s+/).filter(Boolean).length;
      const bucketScore = preferBuckets.includes(meta.bucket) ? 2 : 0;
      const lengthScore = words >= 2 ? 2 : val.length >= 6 ? 1 : 0;
      candidates.push({
        authorUid: uid,
        promptId: meta.id,
        question: meta.question,
        answer: val,
        score: bucketScore + lengthScore,
      });
    }
  }

  if (candidates.length === 0) return null;
  const maxScore = Math.max(...candidates.map((c) => c.score));
  const best = candidates.filter((c) => c.score === maxScore);
  const picked = randomFrom(best);
  return {
    authorUid: picked.authorUid,
    promptId: picked.promptId,
    question: picked.question,
    answer: picked.answer,
  };
}
