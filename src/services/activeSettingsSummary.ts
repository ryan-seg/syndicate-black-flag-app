// Dynamic, settings-aware explanations for the Field Manual, Day 0 onboarding,
// Phase Guide, and Ledger. Always reflects ONLY what is active in this game.
import { isOneVoteFinale } from '../../server/src/game/finalVote.ts';
import { NEW_GAME_SCHEDULE_TIMES } from '../../server/src/game/schedule.ts';
import { normalizePreset } from '../../server/src/setupRules.ts';
import { ROLES, type RoleDefinition } from '../config/roles.ts';
import { resolveGameRules, ruleFor, setupFromConfig } from '../config/gameSetup.ts';
import { hasDangerMeter, isV10, isV11, isV8 } from '../config/unlocks.ts';
import type { ThemeCopy } from '../config/themes';
import type { GameConfig, PublicGameState } from '../types/game';
import {
  discussionAidOn,
  extraOptionOn,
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
  if (config.missionStakes && playerCount <= 5) {
    return '1 table squad';
  }
  const n = Math.max(1, Number(config.scaling?.dailySquads || 1));
  return n === 1 ? '1 squad' : `${n} squads`;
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
      if (isV10(config)) continue;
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

  const v8 = isV8(config);
  const v10 = isV10(config);
  const v11 = isV11(config);
  const preset = normalizePreset(config.preset);
  const modeLabel = v8
    ? preset === 'cutthroat'
      ? 'Cutthroat'
      : preset === 'tactical'
        ? 'Tactical'
        : 'Classic'
    : config.experience === 'new'
      ? 'First games'
      : config.experience === 'settling'
        ? 'Settling in'
        : config.experience === 'some'
          ? 'Experienced'
          : config.experience === 'veteran'
            ? 'Veteran'
            : 'Custom Setup';

  const morningFb = NEW_GAME_SCHEDULE_TIMES.morning;
  const eveningFb = v8 ? NEW_GAME_SCHEDULE_TIMES.evening : '13:30';
  const nightFb = v8 ? NEW_GAME_SCHEDULE_TIMES.night : '19:30';

  const rhythm: SettingSummaryItem[] = [];
  if (config.threePhaseDay === true) {
    rhythm.push({
      key: 'threePhaseDay',
      label: 'Daily clock',
      detail: `${copy.middayPhase} (${t('morning', morningFb)}–${t('evening', eveningFb)}, with overnight news) → ${copy.eveningPhase} (${t('evening', eveningFb)}–${t('night', nightFb)}) → ${copy.nightPhase} (${t('night', nightFb)}–${t('morning', morningFb)}).`,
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
          label: 'Early move-on',
          detail:
            'Daytime phases move on 5–15 min after everyone locks in. Night always waits until morning.',
        }
      : {
          key: 'fixedTimetable',
          label: 'Fixed clock',
          detail: 'Every phase runs to its scheduled deadline so anyone can change picks.',
        }
  );

  const nightMode = config.scaling?.nightMode;
  if (v8) {
    const bullets = Number(config.scaling?.startingBullets ?? 0);
    const twoShots = Number(config.scaling?.maxBulletsPerNight ?? 1) >= 2;
    rhythm.push(
      {
        key: 'nightMode',
        label: 'Night attacks',
        detail: `${copy.hiddenFaction} publish a Shortlist of who can be hit next night. They start with ${bullets} Bullet${bullets === 1 ? '' : 's'} (Night 1 sets the list only; from Night 2: ${twoShots ? `1/night, 2 from Night ${config.scaling?.doubleBulletFromNight ?? 4}` : '1/night'}).${config.scaling?.silencing ? ' First hit silences (no vote next evening); second hit eliminates.' : ' A Night Shield blocks one normal hit.'}`,
      },
      hasDangerMeter(config)
        ? {
            key: 'danger',
            label: copy.dangerMeterName,
            detail: `Fails add ${config.scaling?.failDangerDelta}%${v10 ? ' (half if 1 choice short)' : ''}, max ${config.scaling?.dailyMissionDangerCap}%/day. Nights add ${config.scaling?.passiveNightDanger}%${v10 ? ' unless all passed' : ''}. Ties add ${config.scaling?.tieVoteDangerDelta ?? 5}%. At 100%, ${copy.hiddenFaction} gain a Shield-Piercing Bullet and it resets to 40%.`,
          }
        : {
            key: 'longerShortlist',
            label: 'Failed missions',
            detail: `Any failed mission lets ${copy.hiddenFaction} add one extra name to the Shortlist. (No ${copy.dangerMeterName} meter at this size.)`,
          }
    );
  } else if (nightMode === 'paced') {
    rhythm.push({
      key: 'nightMode',
      label: 'Paced nights',
      detail:
        'Odd nights (1, 3…) an attack only marks a player, and only they are told. Even nights (2, 4…) an attack takes any player out, and a marked player’s Night Shield won’t save them.',
    });
  } else if (nightMode === 'private_mark') {
    rhythm.push({
      key: 'nightMode',
      label: 'Private marks',
      detail: 'A night attack marks a player (only they are told); a second attack on a marked player takes them out.',
    });
  } else if (nightMode === 'COMPROMISE') {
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
    const oneSquad =
      playerCount <= 5 ||
      (Number(config.rulesVersion ?? 9) >= 9 &&
        resolveGameRules('classic', playerCount, { singleSquadWatchtower: config.singleSquadWatchtower })
          .singleSquadWatchtower);
    const hasObservers = oneSquad || playerCount !== 6;
    activeRules.push({
      key: 'missionSquad',
      label: 'Mission squad of 3',
      detail: hasObservers
        ? `Each day ${oneSquad ? 'one squad of 3 plays' : 'two squads of 3 play'} the mission while the rest watch (Observers). Sabotage narrows suspects to 3 and clears whoever was watching. Watchers predict clean or sabotaged (Watchtower)${config.signatureMechanicEnabled ? ` for ${copy.currencyName}` : Number(config.rulesVersion ?? 9) >= 9 ? ' for a chance at a double vote (Extra Ballot)' : ''}, can play along${v11 ? '' : ', and everyone votes in the Daily Draft for tomorrow’s squad'}.`
        : 'Each day two squads of 3 play the mission, so any sabotage narrows suspects down to 3.',
    });
  }

  if (config.missionStakes && !v8) {
    activeRules.push({
      key: 'missionStakes',
      label: 'Real mission stakes',
      detail: config.signatureMechanicEnabled
        ? `Your actual mission answers decide pass or fail (giving ${copy.hiddenFaction} plausible deniability).`
        : `Your actual mission answers decide pass or fail (giving ${copy.hiddenFaction} plausible deniability), and clean wins draw up to 1 secret Night Shield per night table-wide.`,
    });
  }

  if (!v11 && discussionAidOn(config, 'suspicionBoard')) {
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

  if (setup.dyingDeclarationsEnabled && meetsMin('dyingDeclarationsEnabled')) {
    activeRules.push({
      key: 'dyingDeclarationsEnabled',
      label: copy.finalWordsName,
      detail: 'Anyone voted out leaves a short parting message for the group.',
    });
  }

  if (v8) {
    activeRules.push(
      {
        key: 'day1Majority',
        label: 'Voting & ties',
        detail:
          'Day 1 needs >50% of living players to banish. Days 2+: most votes goes' +
          (v11
            ? '. Ties get a 1-hour revote between tied players (second tie = nobody goes).'
            : '. Ties send nobody out.'),
      },
      {
        key: 'hybridEndgame',
        label: 'The finale',
        detail: isOneVoteFinale(config)
          ? `One last vote: name as many suspects as ${copy.hiddenFaction} left${(config.scaling?.dossierSpareArrests ?? 0) > 0 ? ' (with room for a wrong name)' : ''}. Most-named go together; ties get a 1-hour revote then ${config.scaling?.nameWheel ? 'the wheel' : 'a random draw'}.`
          : v10
            ? `≤5 left (or 1 ${copy.hiddenRank}): Fire Pit (banish one secretly, then trust the room or banish again). Otherwise Final Dossier (arrest the most-named suspects together).`
            : `≤5 left (or 1 ${copy.hiddenRank}): 2-step Fire Pit. Otherwise Final Dossier (arrest the most-named suspects together).`,
      }
    );
    if (v11) {
      activeRules.push(
        {
          key: 'teamLeader',
          label: 'Team leader',
          detail: `A new leader each evening picks tomorrow’s ${playerCount > 5 ? 'first team' : 'mission team'} publicly (misses fall to ${config.scaling?.nameWheel ? 'the wheel' : 'random'}).`,
        },
        {
          key: 'splitClues',
          label: 'Split Clues',
          detail:
            'Once a game, everyone gets one private clue to solve a themed mystery together in WhatsApp.' +
            (config.scaling?.nameWheel
              ? ` Solve it for a wheel-picked secret reward (Night Shield or Extra Ballot)${config.scaling?.gentleStart ? ' — a Day 1 double vote saves for Day 2' : ''}.`
              : ''),
        },
        ...(config.scaling?.chest
          ? [
              {
                key: 'theChest',
                label: 'The Chest',
                detail:
                  'Each player secretly adds one dealt card (Treasure +1, Dud 0, or Curse −2) and claims what they put in. Fill it enough and one player peeks at up to 3 unattributed cards (Spyglass).',
              },
            ]
          : []),
        ...(config.scaling?.hotSpot
          ? [
              {
                key: 'hotSpot',
                label: 'Hot Spot',
                detail:
                  'The wheel picks one player to answer a prompt (secret card says Truth or Bluff). If ≥50% call it right, one winner gets a secret reward; otherwise the player on the spot does.',
              },
            ]
          : []),
        {
          key: 'varietyMissions',
          label: 'Variety & bonus clue missions',
          detail:
            'Whole-group days mix social dilemmas with quick drawing, word-sync, and timing games — plus photo & voice rounds when 3+ players add Day 0 Bonus Clues.',
        },
        {
          key: 'meetings',
          label: 'Private meetings',
          detail: config.scaling?.earnedMeetings
            ? `${config.scaling?.gentleStart ? 'From Day 2: ' : ''}very limited free 1-on-1 WhatsApp chats (0 at 4–7p, 1 at 8–11p, 2 at 12+p); extra chats require a Meeting Pass earned from a passed mission. Pairs are public.`
            : `${config.scaling?.gentleStart ? 'From Day 2: ' : ''}a few pairs a day may agree to a 1-on-1 WhatsApp chat (one each${config.scaling?.gentleStart ? '; 1 pair at ≤5 left' : ''}). Pairs are public.`,
        },
        {
          key: 'revealTimes',
          label: 'Reveals',
          detail:
            'Votes unlock together when voting closes. The banished player’s side is revealed next morning.',
        },
        {
          key: 'nightGuess',
          label: 'Night guess',
          detail: 'Guess tonight’s hit from the Shortlist for end-of-game award points.',
        },
        {
          key: 'standIn',
          label: 'Stand-ins',
          detail:
            'After 2 missed votes in a row, the host can hand the seat to a stand-in with the same secret side (3rd miss removes them).',
        }
      );
    }
    if (v10) {
      activeRules.push(
        {
          key: 'voteReasons',
          label: 'Vote reasons',
          detail:
            'Optional 1-line reason shown beside your vote at reveal (hidden on anonymous-ballot days).',
        },
        {
          key: 'reads',
          label: 'Trust and suspect',
          detail: `${config.scaling?.gentleStart ? 'From Day 2, pick' : 'Pick'} one player you trust and one you suspect — revealed together when voting opens.`,
        },
        {
          key: 'predictions',
          label: 'Out-player picks',
          detail: 'Eliminated players predict daily results for points and an award (no effect on play).',
        }
      );
    }
  } else if (setup.firePitFinale && meetsMin('firePitFinale')) {
    activeRules.push({
      key: 'firePitFinale',
      label: 'Fire-Pit Finale',
      detail:
        'At the end, survivors vote to End Game or Banish again until everyone agrees or two remain. Tied Banish votes trigger a revote runoff between the tied players.',
    });
  }

  if (setup.prizePot && !v11 && meetsMin('prizePot')) {
    activeRules.push({
      key: 'prizePot',
      label: 'Shared Prize Pot',
      detail: `Clean missions add ${copy.currencyName} to the shared pot; sabotage drains it. The winning side splits it at the end.`,
    });
  }

  if (setup.wildcardsEnabled && meetsMin('wildcardsEnabled')) {
    activeRules.push({
      key: 'wildcardsEnabled',
      label: 'One-day twists',
      detail: !v10
        ? 'One or two days have a twist: anonymous ballots halfway through, and in longer games a day of double mission stakes with no Bullets.'
        : Number(config.scaling?.targetDays ?? 5) >= 6
          ? 'Two surprise days: one helps the Allies (a runoff if nobody has a majority) and one helps the other side (an anonymous ballot).'.replace('the Allies', copy.loyalFaction)
          : 'One surprise day of double mission stakes, with no shots that night.',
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
      detail: 'On the final two days, the sides of players who go out stay secret until the game ends.',
    });
  }

  if (setup.neutralEnabled && meetsMin('neutralEnabled')) {
    activeRules.push({
      key: 'neutralEnabled',
      label: copy.neutralFaction,
      detail: 'One player is on neither side and wins by getting voted out on Days 2–4 or naming all hidden players at the finale.',
    });
  }

  const hasProgressiveTargets =
    setup.specialistsEnabled ||
    setup.wildcardsEnabled ||
    setup.signatureMechanicEnabled ||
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
  const v8 = Number(config.rulesVersion ?? 0) >= 8;
  const v11 = Number(config.rulesVersion ?? 0) >= 11;
  const items: string[] = v11
    ? ['private intel', 'earned tools', 'night guesses']
    : ['night suspect picks'];
  if (config.specialistsEnabled && Number(config.scaling?.loyalSpecialists || 0) > 0) {
    items.push('specialist intel');
  }
  if (config.signatureMechanicEnabled) {
    items.push(`${copy.currencyName} receipts`);
  } else if (config.missionStakes && !v8) {
    items.push('Night Shield draws');
  }
  if (config.missionSquad) {
    items.push('prediction results (Watchtower)');
  }
  return `Your ${joinList(items)} appear here as the game unfolds.`;
}
