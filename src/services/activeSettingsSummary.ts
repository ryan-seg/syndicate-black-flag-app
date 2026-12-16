// Dynamic, settings-aware explanations for the Field Manual, Day 0 onboarding,
// Phase Guide, and Ledger. Always reflects ONLY what is active in this game.
import { ROLES, type RoleDefinition } from '../config/roles.ts';
import { ruleFor, setupFromConfig } from '../config/gameSetup.ts';
import type { ThemeCopy } from '../config/themes';
import type { GameConfig, PublicGameState } from '../types/game';
import {
  compromisedPenaltyOn,
  discussionAidOn,
  extraOptionOn,
  highTideOn,
  resultsAtDawnOn,
} from './options.ts';

export interface SettingSummaryItem {
  key: string;
  label: string;
  detail: string;
}

export interface ActiveGameSettingsSummary {
  modeLabel: string;
  rhythm: SettingSummaryItem[];
  activeRules: SettingSummaryItem[];
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** Concise squad-layout label for the Field Manual bracket summary. */
export function squadFormatLabel(config: GameConfig, playerCount: number): string {
  if (config.missionSquad && playerCount >= 4 && playerCount <= 7) {
    if (playerCount <= 5) return '1×3 + Observers';
    if (playerCount === 6) return '2×3';
    return '2×3 + Observer';
  }
  if (config.smallTeams && playerCount >= 4 && playerCount <= 5) {
    return '2 small teams';
  }
  if (config.missionStakes && playerCount <= 5) {
    return '1 table squad';
  }
  const n = Math.max(1, Number(config.scaling?.dailySquads || 1));
  return n === 1 ? '1 squad' : `${n} squads`;
}

/**
 * Tailored penalty sentence for an Injured (COMPROMISED) player.
 * Never mentions Gold, bids, or powers when those settings are switched off.
 */
export function injuredPenaltyText(config: GameConfig, copy: ThemeCopy): string | null {
  if (!compromisedPenaltyOn(config)) return null;
  const hasGold = Boolean(config.signatureMechanicEnabled);
  const hasPowers = Boolean(config.specialistsEnabled) && Number(config.scaling?.loyalSpecialists || 0) > 0;
  if (hasGold && hasPowers) {
    return `Until it clears they earn no mission ${copy.currencyName}, their bids don’t count and their special power won’t work.`;
  }
  if (hasGold) {
    return `Until it clears they earn no mission ${copy.currencyName} and their bids don’t count.`;
  }
  if (hasPowers) {
    return 'Until it clears their special power won’t work.';
  }
  return null;
}

/**
 * Only the roles that actually exist in this game (never lists disabled Specialists or Neutral).
 * Tailors the Hidden team's shared counter-intel copy when Specialists are switched off.
 */
export function getActiveRolesForGame(config: GameConfig, playerCount: number): RoleDefinition[] {
  const themeRoles = Object.values(ROLES).filter((r) => r.theme === config.theme);
  const specialistsOn =
    Boolean(config.specialistsEnabled) && Number(config.scaling?.loyalSpecialists || 0) > 0;
  const neutralOn = Boolean(config.neutralEnabled) && playerCount >= ruleFor('neutralEnabled').minPlayers;

  const out: RoleDefinition[] = [];
  for (const r of themeRoles) {
    if (r.archetype === 'standard') {
      out.push(r);
      continue;
    }
    if (r.archetype === 'counter_intel') {
      out.push(
        specialistsOn
          ? r
          : {
              ...r,
              abilityText: 'Shared 1x/game: Delay a sabotage Danger Meter spike by 1 day.',
            }
      );
      continue;
    }
    if (r.archetype === 'neutral') {
      if (neutralOn) out.push(r);
      continue;
    }
    if (specialistsOn) {
      out.push(r);
    }
  }
  return out;
}

/**
 * Plain-English description of every active setting in this game and how it works,
 * split into daily rhythm and active rules/extras. Disabled settings are omitted.
 */
export function describeActiveGameSettings(
  config: GameConfig,
  pub: PublicGameState,
  copy: ThemeCopy
): ActiveGameSettingsSummary {
  const playerCount = Object.keys(pub.players || {}).length;
  const setup = setupFromConfig(config);
  const sch = (config.schedule || {}) as unknown as Record<string, unknown>;
  const t = (k: string, fb: string) => (typeof sch[k] === 'string' && sch[k] ? String(sch[k]) : fb);

  const modeLabel = config.simpleMode
    ? 'Simple Mode'
    : config.experience === 'new'
      ? 'First games'
      : config.experience === 'settling'
        ? 'Settling in'
        : config.experience === 'some'
          ? 'Experienced'
          : config.experience === 'veteran'
            ? 'Veteran'
            : 'Custom Setup';

  const rhythm: SettingSummaryItem[] = [];
  if (config.threePhaseDay === true) {
    rhythm.push({
      key: 'threePhaseDay',
      label: '3-Phase Fast Day',
      detail: `${copy.middayPhase} (${t('morning', '07:30')}–${t('evening', '13:30')}, with overnight news) → ${copy.eveningPhase} (${t('evening', '13:30')}–${t('night', '19:30')}) → ${copy.nightPhase} (${t('night', '19:30')}–${t('morning', '07:30')}, with instant Vote Reveal). Skips passive waiting rooms.`,
    });
  } else {
    rhythm.push({
      key: 'standardDay',
      label: '4-Phase Standard Day',
      detail: `${copy.morningPhase} (${t('morning', '07:30')}) → ${copy.middayPhase} (${t('midday', '08:00')}) → ${copy.eveningPhase} (${t('evening', '13:30')}) → Vote Reveal → ${copy.nightPhase} (${t('night', '19:30')}).`,
    });
  }

  rhythm.push(
    config.earlyAutoAdvance
      ? {
          key: 'earlyAutoAdvance',
          label: 'Move on early',
          detail:
            'Daytime phases open 5–15 minutes after everyone locks in. Night always waits until morning so nobody wakes up to a missed phase.',
        }
      : {
          key: 'fixedTimetable',
          label: 'Fixed timetable',
          detail: 'Every phase runs to its scheduled deadline so players have the full window to change picks.',
        }
  );

  const nightMode = config.scaling?.nightMode;
  if (nightMode === 'COMPROMISE') {
    rhythm.push({
      key: 'nightMode',
      label: 'Two-hit nights',
      detail:
        'A night attack injures a player first; a second attack takes them out. A clean mission on their team heals an injury.',
    });
  } else if (nightMode === 'TWIN_HITS') {
    rhythm.push({
      key: 'nightMode',
      label: 'Twin night hits',
      detail: `Up to two night attacks per night while ${copy.hiddenFaction} are at full strength.`,
    });
  } else if (config.scaling?.day1Mercy) {
    rhythm.push({
      key: 'nightMode',
      label: 'Night 1 mercy',
      detail: 'A Night 1 attack only injures; from Night 2 onwards a night attack eliminates outright.',
    });
  } else {
    rhythm.push({
      key: 'nightMode',
      label: 'Lethal nights',
      detail: 'A night attack eliminates outright (unless blocked by a Shield).',
    });
  }

  if (Number(config.rulesVersion || 1) >= 2 && playerCount <= 6) {
    rhythm.push({
      key: 'day1Warning',
      label: 'Day 1 warning vote',
      detail: 'On Day 1, the top vote-getter is put on notice as top suspect rather than eliminated immediately.',
    });
  }

  if (resultsAtDawnOn(config, playerCount)) {
    rhythm.push({
      key: 'resultsAtDawn',
      label: 'Results at dawn',
      detail: `${copy.dangerMeterName} moves when missions close, while which team sabotaged, pay, and healing wait until next morning.`,
    });
  }

  if (config.slowDanger && playerCount >= 4 && playerCount <= 6) {
    rhythm.push({
      key: 'slowDanger',
      label: 'Slower Danger Meter',
      detail: `Sabotage and nights push ${copy.dangerMeterName} up more gently so votes and night attacks decide more games.`,
    });
  }

  const activeRules: SettingSummaryItem[] = [];
  const meetsMin = (k: Parameters<typeof ruleFor>[0]) => playerCount >= ruleFor(k).minPlayers;

  if (config.missionSquad && playerCount >= 4 && playerCount <= 7) {
    const hasObservers = playerCount !== 6;
    activeRules.push({
      key: 'missionSquad',
      label: 'Mission squad of 3',
      detail: hasObservers
        ? `Each day ${playerCount <= 5 ? 'one squad of 3 plays' : 'two squads of 3 play'} the mission while the rest watch as Observers. Sabotage narrows suspects to 3 and clears Observers. Observers call clean or sabotaged in the Watchtower${config.signatureMechanicEnabled ? ` for ${copy.currencyName}` : ''}, can play along, and everyone votes in the Daily Draft for tomorrow’s squad.`
        : 'Each day two squads of 3 play the mission, so any sabotage narrows suspects down to 3.',
    });
  } else if (config.smallTeams && playerCount >= 4 && playerCount <= 5) {
    activeRules.push({
      key: 'smallTeams',
      label: 'Two small teams',
      detail: 'Players split into two small teams of 2–3 each day so a sabotaged mission narrows the suspects.',
    });
  }

  if (config.missionStakes) {
    activeRules.push({
      key: 'missionStakes',
      label: 'Real mission stakes',
      detail: config.signatureMechanicEnabled
        ? `Your actual mission answers decide pass or fail (giving ${copy.hiddenFaction} plausible deniability).`
        : `Your actual mission answers decide pass or fail (giving ${copy.hiddenFaction} plausible deniability), and clean wins draw up to 1 secret Night Shield per night table-wide.`,
    });
  }

  if (setup.evidenceAids && meetsMin('evidenceAids')) {
    activeRules.push({
      key: 'evidenceAids',
      label: 'Evidence mode',
      detail:
        'Adds player track records to voting ballots, narrows suspects in What We Know, and unlocks the day-by-day Case File — including Watchtower calls, Observers, Handoffs, Suspicion counts, and active twists.',
    });
  }

  if (discussionAidOn(config, 'suspicionBoard')) {
    activeRules.push({
      key: 'suspicionBoard',
      label: 'Morning suspicion board',
      detail: `Everyone privately picks a top suspect at night (${copy.hiddenFaction} included). Next morning shows anonymous pick counts, never who picked whom.`,
    });
  }

  if (discussionAidOn(config, 'missionChoices')) {
    activeRules.push({
      key: 'missionChoices',
      label: 'Mission answer reveals',
      detail: 'Once missions close, everyone sees what each player answered (never who sabotaged).',
    });
  }

  if (extraOptionOn(config, pub.phase, 'comebacks') && meetsMin('comebacks')) {
    activeRules.push({
      key: 'comebacks',
      label: 'Catch-up help (The Tide)',
      detail:
        'When one side falls behind, the Tide turns in their favour for a day (announced each morning, up to twice per side).',
    });
  }

  if (highTideOn(config)) {
    activeRules.push({
      key: 'highTide',
      label: 'High Tide',
      detail: 'On the planned last day before the finale, missions count double in both directions.',
    });
  }

  if (setup.dyingDeclarationsEnabled && meetsMin('dyingDeclarationsEnabled')) {
    activeRules.push({
      key: 'dyingDeclarationsEnabled',
      label: copy.finalWordsName,
      detail: 'Anyone voted out leaves a short parting message for the group.',
    });
  }

  if (setup.firePitFinale && meetsMin('firePitFinale')) {
    activeRules.push({
      key: 'firePitFinale',
      label: 'Fire-Pit Finale',
      detail:
        'At the end, survivors vote to End Game or Banish again until everyone agrees or two remain. Tied Banish votes trigger a revote runoff between the tied players.',
    });
  }

  if (setup.prizePot && meetsMin('prizePot')) {
    activeRules.push({
      key: 'prizePot',
      label: 'Shared Prize Pot',
      detail: `Clean missions add ${copy.currencyName} to the shared pot; sabotage drains it. The winning side splits it at the end.`,
    });
  }

  if (extraOptionOn(config, pub.phase, 'ghostHaunting') && meetsMin('ghostHaunting')) {
    activeRules.push({
      key: 'ghostHaunting',
      label: 'Ghost hauntings',
      detail: 'Eliminated players can send one anonymous 60-character message to the next morning news.',
    });
  }

  if (setup.wildcardsEnabled && meetsMin('wildcardsEnabled')) {
    activeRules.push({
      key: 'wildcardsEnabled',
      label: 'Daily wildcards',
      detail: 'A random morning twist such as anonymous ballots, double mission stakes, or a leaked answer.',
    });
  }

  if (
    setup.specialistsEnabled &&
    meetsMin('specialistsEnabled') &&
    Number(config.scaling?.loyalSpecialists || 0) > 0
  ) {
    activeRules.push({
      key: 'specialistsEnabled',
      label: 'Specialist powers',
      detail: `${config.scaling.loyalSpecialists} ${copy.loyalFaction} hold a one-use power (compare two players, inspect a vote/squad, shield a teammate, or void a ballot).`,
    });
  }

  if (setup.signatureMechanicEnabled && meetsMin('signatureMechanicEnabled')) {
    activeRules.push({
      key: 'signatureMechanicEnabled',
      label: copy.signatureMechanicName,
      detail: copy.signatureMechanicDesc,
    });
  }

  if (setup.gossipEnabled && meetsMin('gossipEnabled')) {
    activeRules.push({
      key: 'gossipEnabled',
      label: copy.gossipName,
      detail: 'Anyone can submit a short anonymous tip; a few appear in the next morning news.',
    });
  }

  if (setup.moleTasks && meetsMin('moleTasks')) {
    activeRules.push({
      key: 'moleTasks',
      label: 'Secret tasks & call-outs',
      detail: `${copy.hiddenFaction} get a small daily dare in real life or group chat. Anyone can call out suspicious behaviour (2 per game, 1 per day).`,
    });
  }

  if (extraOptionOn(config, pub.phase, 'handoff') && meetsMin('handoff')) {
    activeRules.push({
      key: 'handoff',
      label: 'The Handoff mission',
      detail:
        'Every other day from Day 2, a Courier passes 2 of 3 cards to a Receiver who plays 1. Two Allies can always play clean, so a dirty card means one of the pair lied.',
    });
  }

  if (extraOptionOn(config, pub.phase, 'nightChoice') && meetsMin('nightChoice')) {
    activeRules.push({
      key: 'nightChoice',
      label: 'Kill or recruit',
      detail: `Once ${copy.hiddenFaction} lose someone (and ${copy.dangerMeterName} is under 60%), they may recruit instead of attacking. The day’s most-voted player sits under a spotlight and cannot be recruited.`,
    });
  }

  if (setup.blindEliminations && meetsMin('blindEliminations')) {
    activeRules.push({
      key: 'blindEliminations',
      label: 'Blind eliminations',
      detail: 'Voted-out players’ sides stay secret until the game ends.',
    });
  }

  if (setup.neutralEnabled && meetsMin('neutralEnabled')) {
    activeRules.push({
      key: 'neutralEnabled',
      label: copy.neutralFaction,
      detail: 'One player is on neither side and wins by getting voted out on Days 2–4 or naming all hidden players at the finale.',
    });
  }

  if (extraOptionOn(config, pub.phase, 'temptation') && meetsMin('temptation')) {
    activeRules.push({
      key: 'temptation',
      label: 'Ally temptation',
      detail: `Anyone on a mission can secretly grab 150 extra ${copy.currencyName}, making their team come back "dirty" just like sabotage.`,
    });
  }

  const hasProgressiveTargets =
    setup.specialistsEnabled ||
    setup.wildcardsEnabled ||
    setup.signatureMechanicEnabled ||
    setup.gossipEnabled ||
    setup.dyingDeclarationsEnabled;
  if (config.progressiveUnlocks && hasProgressiveTargets) {
    activeRules.push({
      key: 'progressiveUnlocks',
      label: 'Ease in (Days 2–3)',
      detail: 'Day 1 starts with the core game and selected extras unlock over Days 2–3 so nobody has to learn everything at once.',
    });
  }

  return { modeLabel, rhythm, activeRules };
}

/**
 * Accurate empty-state sentence for the Private Ledger based ONLY on what is enabled in this game.
 */
export function ledgerEmptyHint(config: GameConfig, copy: ThemeCopy): string {
  const items: string[] = ['night suspect picks'];
  if (config.specialistsEnabled && Number(config.scaling?.loyalSpecialists || 0) > 0) {
    items.push('specialist intel');
  }
  if (config.signatureMechanicEnabled) {
    items.push(`${copy.currencyName} receipts`);
  } else if (config.missionStakes) {
    items.push('Night Shield draws');
  }
  if (config.missionSquad) {
    items.push('Watchtower results');
  }
  return `Your ${joinList(items)} appear here as the game unfolds.`;
}
