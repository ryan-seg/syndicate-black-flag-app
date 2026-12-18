// The game plan: a timeline of the whole game for every player, updated as it goes. It only
// uses public settings and public events, and describes both sides' options in general terms,
// so it reads the same whoever you are.
import type { ThemeCopy } from '../config/themes';
import { getActiveFeatures } from '../config/unlocks.ts';
import type { GameBundle } from '../types/game';
import { extraOptionOn, highTideOn, resultsAtDawnOn } from './options.ts';

export type PlanDayStatus = 'done' | 'today' | 'upcoming';

export interface PlanDay {
  day: number;
  label: string;
  status: PlanDayStatus;
  notes: string[];
}

export interface PlanStep {
  name: string;
  when: string;
  what: string;
  status: 'done' | 'now' | 'next' | 'later';
}

export interface GamePlan {
  headline: string;
  today: PlanStep[];
  days: PlanDay[];
  options: Array<{ who: string; items: string[] }>;
}

export function buildGamePlan(bundle: GameBundle, copy: ThemeCopy): GamePlan {
  const { config, public: pub } = bundle;
  const players = Object.values(pub.players || {});
  const total = players.length;
  const inPlay = players.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED').length;
  const targetDays = Number(config.scaling?.targetDays || 5);
  const day = Math.max(0, Number(pub.day || 0));
  const sch = (config.schedule || {}) as unknown as Record<string, unknown>;
  const t = (k: string, fb: string) => (typeof sch[k] === 'string' && sch[k] ? String(sch[k]) : fb);
  const nightMode = config.scaling?.nightMode;
  const day1Mercy = Boolean(config.scaling?.day1Mercy);
  const dawn = resultsAtDawnOn(config, total);
  const highTide = highTideOn(config);
  const tide = extraOptionOn(config, pub.phase, 'comebacks');
  const finaleName = config.firePitFinale ? 'the Fire Pit finale' : 'the final vote';

  // Headline: where we are, publicly
  const hiddenTotal = Number(config.scaling?.hiddenCount || 0);
  const caught = players.filter(
    (p) => p.status !== 'ACTIVE' && p.status !== 'COMPROMISED' && p.revealedFaction === 'HIDDEN'
  ).length;
  const stillHidden =
    !config.blindEliminations && hiddenTotal > 0
      ? ` · ${Math.max(0, hiddenTotal - caught)} of ${hiddenTotal} ${copy.hiddenFaction} still hidden`
      : '';
  const headline =
    pub.phase === 'LOBBY' || pub.phase === 'DAY_0' || day === 0
      ? `About ${targetDays} days, then ${finaleName} · ${total} players`
      : pub.phase === 'FINALE' || pub.phase === 'DEBRIEF'
        ? `${pub.phase === 'FINALE' ? 'The finale' : 'Game over'} · ${inPlay} still in${stillHidden}`
        : `Day ${day} of about ${targetDays} · ${inPlay} still in${stillHidden}`;

  // Today's steps, marked done / now / next
  const fastDay = config.threePhaseDay === true;
  const steps: Array<{ name: string; when: string; what: string }> = fastDay
    ? [
        {
          name: `${copy.morningPhase} & ${copy.middayPhase}`,
          when: `${t('morning', '07:30')}–${t('evening', '13:30')}`,
          what: "Read the overnight news, discuss in WhatsApp, and lock in today's mission.",
        },
        {
          name: copy.eveningPhase,
          when: `${t('evening', '13:30')}–${t('night', '19:30')}`,
          what: 'See the mission results & who picked what, discuss, then vote.',
        },
        {
          name: copy.nightPhase,
          when: `${t('night', '19:30')}–${t('morning', '07:30')}`,
          what: 'Watch the vote reveal and do your quick private night check-in.',
        },
      ]
    : [
        {
          name: copy.morningPhase,
          when: `${t('morning', '07:30')}–${t('midday', '08:00')}`,
          what: dawn
            ? "Read the night's news and yesterday's mission results. Check today's teams."
            : "Read the night's news. Check today's teams and twist.",
        },
        {
          name: copy.middayPhase,
          when: `${t('midday', '08:00')}–${t('evening', '13:30')}`,
          what: 'Do your team’s mission and lock it in. Talk it over with your team in the group chat.',
        },
        {
          name: copy.eveningPhase,
          when: `${t('evening', '13:30')}–${t('night', '19:30')}`,
          what: dawn
            ? 'Discuss, then vote for who should go (or skip). Today’s team results come at dawn.'
            : 'See the mission results, discuss, then vote for who should go (or skip).',
        },
        {
          name: copy.nightPhase,
          when: `${t('night', '19:30')}–${t('morning', '07:30')}`,
          what: 'Everyone checks in and marks a top suspect. Takes a few seconds.',
        },
      ];
  const STEP_OF: Record<string, number> = fastDay
    ? { MORNING: 0, MIDDAY: 0, EVENING: 1, REVEAL: 1, NIGHT: 2 }
    : { MORNING: 0, MIDDAY: 1, EVENING: 2, REVEAL: 2, NIGHT: 3 };
  const curIdx = STEP_OF[pub.phase] ?? -1;
  const today: PlanStep[] = steps.map((s, i) => ({
    name: s.name,
    when: s.when,
    what: s.what,
    status: day < 1 || curIdx < 0 ? 'later' : i < curIdx ? 'done' : i === curIdx ? 'now' : i === curIdx + 1 ? 'next' : 'later',
  }));

  // Day by day
  const days: PlanDay[] = [];
  const nightNote = (d: number): string | null => {
    if (nightMode === 'paced')
      return d % 2 === 1
        ? `${copy.nightPhase} ${d}: an attack only marks a player (only they are told).`
        : `${copy.nightPhase} ${d}: an attack takes any player out. A marked player's Night Shield won't save them.`;
    if (nightMode === 'private_mark')
      return d === 1 ? `${copy.nightPhase}: an attack marks a player; a second attack on them takes them out.` : null;
    if (nightMode === 'COMPROMISE') return d === 1 ? `${copy.nightPhase}: an attack injures; a second attack takes a player out.` : null;
    if (nightMode === 'TWIN_HITS') return d === 1 ? `${copy.nightPhase}: up to two attacks a night while the ${copy.hiddenFaction} are at full strength.` : null;
    if (d === 1 && day1Mercy) return `${copy.nightPhase} 1: an attack only injures.`;
    if (d === 2 && day1Mercy) return `From ${copy.nightPhase} 2: an attack takes a player out.`;
    if (d === 1 && !day1Mercy) return `${copy.nightPhase}: an attack takes a player out.`;
    return null;
  };
  days.push({
    day: 0,
    label: 'Day 0',
    status: day === 0 ? 'today' : 'done',
    notes: ['Answer the Day 0 questions (they turn up in missions). Roles are dealt.'],
  });
  for (let d = 1; d <= targetDays; d++) {
    const notes: string[] = [];
    if (d === 1) notes.push('First vote: the top suspect is out.');
    const unlocked = getActiveFeatures(config, d).newlyUnlockedToday;
    if (unlocked.length) notes.push(`New today: ${unlocked.join(', ')}.`);
    if (d === targetDays && highTide && d >= 2) notes.push('High Tide: missions count double.');
    const nn = nightNote(d);
    if (nn) notes.push(nn);
    if (d === targetDays) notes.push(`After tonight: ${finaleName}.`);
    if (d >= 2 && d < targetDays && tide && notes.length === 0) notes.push('The Tide may turn for whichever side is behind.');
    days.push({
      day: d,
      label: `Day ${d}`,
      status: d < day || pub.phase === 'FINALE' || pub.phase === 'DEBRIEF' ? 'done' : d === day ? 'today' : 'upcoming',
      notes: notes.length ? notes : ['Mission, vote, night check-in.'],
    });
  }
  days.push({
    day: targetDays + 1,
    label: config.firePitFinale ? 'Fire Pit' : 'Final vote',
    status: pub.phase === 'FINALE' ? 'today' : pub.phase === 'DEBRIEF' ? 'done' : 'upcoming',
    notes: [
      config.firePitFinale
        ? 'The last players vote to end the game or banish once more, until everyone agrees or two are left.'
        : 'One last vote. Catch the last of them, or they win.',
      'The game can end sooner: if every one of them is caught, if they match the rest on numbers, or if the danger meter is full and that evening’s vote misses.',
    ],
  });

  // Everyone's options, in general terms
  const features = getActiveFeatures(config, Math.max(1, day));
  const everyone = [
    config.missionSquad && total >= 4 && total <= 7
      ? 'Lock in today’s mission if picked for the squad of 3, or watch as an Observer (Watchtower call, play along, and Daily Draft).'
      : 'Lock in your team’s mission each day.',
    'Vote for a suspect, or skip.',
    'Check in each night and mark a top suspect (private).',
  ];
  if (config.missionStakes && !config.signatureMechanicEnabled) {
    everyone.push('Clean missions draw up to 1 secret Night Shield per night.');
  }
  if ((config.maxBusyUses ?? 2) > 0) everyone.push(`Mark yourself away for a day (up to ${config.maxBusyUses ?? 2} times).`);
  if (config.moleTasks !== false && total >= 5) everyone.push('Call out someone you think is pulling off a secret dare (2 per game).');
  if (features.signatureMechanic) {
    everyone.push(
      config.theme === 'pirates'
        ? `Take turns as Captain in ${copy.signatureMechanicName} to pick squads and break ties.`
        : `Bid ${copy.currencyName ?? 'Gold'} in ${copy.signatureMechanicName}.`
    );
  }
  if (features.gossip) everyone.push('Send an anonymous whisper.');
  const loyal = [`Work out who the ${copy.hiddenFaction} are from mission results, votes and behaviour.`];
  if (getActiveFeatures(config, 99).specialists && Number(config.scaling?.loyalSpecialists || 0) > 0) {
    loyal.push('Some have a special role with a one-off power.');
  }
  const hidden = [
    'Can secretly sabotage their team’s mission, or play it clean to look innocent.',
    'Choose a target each night, or lie low.',
  ];
  if (config.moleTasks !== false && total >= 5) hidden.push('Get a small secret dare most days.');
  if (extraOptionOn(config, pub.phase, 'nightChoice') && total >= 6) {
    hidden.push('Later in the game, may recruit someone instead of attacking.');
  }
  const hasCollectiveVote = Number(config.scaling?.eliminatedCollectiveVoteWeight || 0) > 0;
  const hasHaunt = extraOptionOn(config, pub.phase, 'ghostHaunting') && total >= 6;
  const out = [
    hasCollectiveVote && hasHaunt
      ? 'Players who are out still vote as a group, can play shadow challenges, and can haunt the morning news once.'
      : hasCollectiveVote
        ? 'Players who are out still vote as a group and can play shadow challenges.'
        : hasHaunt
          ? 'Players who are out can lock a Ghost Detective pick, play shadow challenges, and haunt the morning news once.'
          : 'Players who are out can lock a Ghost Detective pick and play shadow challenges.',
  ];

  return {
    headline,
    today,
    days,
    options: [
      { who: 'Everyone', items: everyone },
      { who: copy.loyalFaction, items: loyal },
      { who: copy.hiddenFaction, items: hidden },
      { who: 'Players who are out', items: out },
    ],
  };
}
