// Dynamic, settings-aware explanations for the Field Manual, Day 0 onboarding,
// Phase Guide, and Ledger. Always reflects ONLY what is active in this game.
import { isOneVoteFinale } from '../../server/src/game/finalVote.ts';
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

  const modeLabel = config.experience === 'new'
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

  const v8 = isV8(config);
  const v10 = isV10(config);
  const v11 = isV11(config);
  const nightMode = config.scaling?.nightMode;
  if (v8) {
    const bullets = Number(config.scaling?.startingBullets ?? 0);
    const twoShots = Number(config.scaling?.maxBulletsPerNight ?? 1) >= 2;
    rhythm.push(
      {
        key: 'nightMode',
        label: 'Night attacks',
        detail: `Each night ${copy.hiddenFaction} publish who can be attacked the next night (Shortlist). They start with ${bullets} attack${bullets === 1 ? '' : 's'} (Bullet${bullets === 1 ? '' : 's'}). Night 1 only sets the list; from Night 2 they can use ${twoShots ? `one a night, or two from Night ${config.scaling?.doubleBulletFromNight ?? 4}` : 'one a night'}. A shield blocks one normal attack (Night Shield).${config.scaling?.silencing ? ` A first hit only silences: that player can't vote the next evening. A second hit takes them out. ${copy.hiddenFaction} can silence one of their own as a bluff, so it proves nothing.` : ''}`,
      },
      hasDangerMeter(config)
        ? {
            key: 'danger',
            label: copy.dangerMeterName,
            detail: `Failed missions add ${config.scaling?.failDangerDelta}%${v10 ? ', or half if the team was one choice short' : ''}, up to ${config.scaling?.dailyMissionDangerCap}% a day. Each night adds ${config.scaling?.passiveNightDanger}%${v10 ? ', unless every mission passed that day' : ''}. A tied vote adds ${config.scaling?.tieVoteDangerDelta ?? 5}%. At 100% ${copy.hiddenFaction} earn an attack that beats shields (Shield-Piercing Bullet), and it drops to 40%.`,
          }
        : {
            key: 'longerShortlist',
            label: 'Failed missions',
            detail: `If any mission fails, ${copy.hiddenFaction} put one extra name on the list of players who can be attacked (Shortlist). Small games have no ${copy.dangerMeterName} meter.`,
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

  if (config.missionStakes) {
    activeRules.push({
      key: 'missionStakes',
      label: 'Real mission stakes',
      detail: config.signatureMechanicEnabled
        ? `Your actual mission answers decide pass or fail (giving ${copy.hiddenFaction} plausible deniability).`
        : `Your actual mission answers decide pass or fail (giving ${copy.hiddenFaction} plausible deniability), and clean wins draw up to 1 secret Night Shield per night table-wide.`,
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
        label: 'Day 1 majority',
        detail: 'On Day 1 someone only goes if more than half of all living players vote for them. After that, the most votes is enough' + (v11 ? '. A tie goes to a one-hour revote between the tied players, and if that ties too, nobody goes.' : ' and a tie sends nobody out.'),
      },
      {
        key: 'hybridEndgame',
        label: 'The finale',
        detail: isOneVoteFinale(config)
          ? `One last vote. Everyone names as many suspects as there are ${copy.hiddenFaction} left, and the most-named go together${(config.scaling?.dossierSpareArrests ?? 0) > 0 ? ' (with room for a wrong name or two)' : ''}. ${copy.loyalFaction} win only if every one is caught. A tie gets a one-hour revote, then ${config.scaling?.nameWheel ? 'the wheel decides' : 'a random draw'}. An hour before it closes, everyone’s one-line plea appears. The host can pick the closing time so you can all watch the reveal live.`
          : v10
          ? `With 5 or fewer left (or one of ${copy.hiddenFaction}), it's the Fire Pit: banish one player, and their side stays secret. Then trust the room or banish once more. If all of ${copy.hiddenFaction} are gone, trusting wins and banishing an innocent player loses. Otherwise it's the Final Dossier: everyone names suspects and the most-named are all arrested at once.`
          : `With 5 or fewer left (or one of ${copy.hiddenFaction}), it's the Fire Pit: up to two banishments. Otherwise it's the Final Dossier: everyone names suspects and the most-named are all arrested at once.`,
      }
    );
    if (v11) {
      activeRules.push(
        {
          key: 'teamLeader',
          label: 'Team leader',
          detail: `Each evening someone new is named leader and picks tomorrow's ${playerCount > 5 ? 'first team' : 'mission team'}. Everyone sees the picks. If they don't choose, ${config.scaling?.nameWheel ? 'the wheel does' : "it's random"}.`,
        },
        {
          key: 'splitClues',
          label: 'Split Clues',
          detail: 'Once a game, the whole group plays together. Everyone gets one private piece of the answer, and you compare them in WhatsApp.' +
            (config.scaling?.nameWheel ? ' Solve it and the wheel picks one player still in to win a secret prize (Mystery Prize): a shield (Night Shield) or a double vote (Extra Ballot). Everyone sees who won, but only they know what it is.' + (config.scaling?.gentleStart ? ' A double vote won on Day 1 is saved for Day 2.' : '') : ''),
        },
        ...(config.scaling?.chest
          ? [
              {
                key: 'theChest',
                label: 'The Chest',
                detail:
                  'In some games, everyone secretly adds one of three private cards to a chest: Treasure +1, Dud 0 or Curse −2. You then tell the group what you added, and you can bluff. If the chest is full enough, one player secretly sees up to three of the other cards, without names (Spyglass). Anyone can be dealt only bad cards.',
              },
            ]
          : []),
        ...(config.scaling?.hotSpot
          ? [
              {
                key: 'hotSpot',
                label: 'Hot Spot',
                detail:
                  'In some games, the wheel puts one player on the spot. They answer a question in WhatsApp, and a secret card tells them whether to be truthful or make it up. Everyone else calls it true or a bluff. If at least half are right, one of them secretly wins a reward. If not, the player on the spot does. The card is dealt by chance and shown to everyone afterwards.',
              },
            ]
          : []),
        {
          key: 'meetings',
          label: 'Private meetings',
          detail: config.scaling?.gentleStart
            ? 'From Day 2, a few pairs a day may talk privately on WhatsApp, one meeting each. With 5 or fewer left, only one pair can. Both must agree in the app. Everyone sees who met, but not what was said.'
            : 'A few pairs a day may talk privately on WhatsApp, one meeting each. Both must agree in the app. Everyone sees who met, but not what was said.',
        },
        {
          key: 'revealTimes',
          label: 'Reveals',
          detail: `Votes unlock for everyone when voting closes, even if everyone is in early. The banished player's side comes out the next morning, so they keep it secret overnight. The game never ends before then.`,
        },
        {
          key: 'nightGuess',
          label: 'Night guess',
          detail: 'At night, guess who gets hit, from the players who can be attacked (Shortlist). Right guesses count toward an award at the end.',
        },
        {
          key: 'standIn',
          label: 'Stand-ins',
          detail: 'After two missed votes in a row, the host can hand the seat to someone new, who takes over the same secret side. A third miss removes the player.',
        }
      );
    }
    if (v10) {
      activeRules.push({
        key: 'voteReasons',
        label: 'Vote reasons',
        detail: 'You can add one line on why with your evening vote. It appears beside your ballot at the reveal. Not on anonymous-ballot days.',
      });
      activeRules.push({
        key: 'reads',
        label: 'Trust and suspect',
        detail: `${config.scaling?.gentleStart ? 'From Day 2, everyone' : 'Each day everyone'} names one player they trust and one they suspect. The picks appear together when the vote opens, and stay up beside how each person voted.`,
      });
      activeRules.push({
        key: 'predictions',
        label: 'Predictions',
        detail: 'Players who are out call each day’s mission results and vote for points and an award. It never affects the game.',
      });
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
    items.push('prediction results (Watchtower)');
  }
  return `Your ${joinList(items)} appear here as the game unfolds.`;
}
