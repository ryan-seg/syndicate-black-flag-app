import type { SpinKind, WheelSpin } from '../../server/src/game/wheel.ts';
import type { ChestHand } from '../../server/src/game/chest.ts';
import type { HotSpotCard, HotSpotSeat } from '../../server/src/game/hotSpot.ts';
import type { SplitClueSecret } from '../../server/src/game/splitClues.ts';
import type {
  EvidenceLockerCard,
  EvidencePhotoIntake,
  FakeArtistCard,
  FakeArtistPublic,
  SketchEntry,
  VoiceClipIntake,
  WiretapCard,
} from '../../server/src/game/mediaMissions.ts';
import type {
  BlindSketchPublic,
  MacroCropCard,
  MediaRevealAudio,
  MediaRevealPhoto,
  ReversedTapeCard,
  WavelengthPublic,
} from '../../server/src/game/varietyMissions.ts';
export type ThemeId = 'mafia' | 'pirates' | 'traitors';
export type PresetId =
  | 'classic'
  | 'tactical'
  | 'cutthroat'
  | 'casual'
  | 'standard'
  | 'hardcore';
export type ToneId = 'pg' | 'gritty';
export type FactionId = 'LOYAL' | 'HIDDEN' | 'NEUTRAL';
export type PlayerStatus = 'ACTIVE' | 'COMPROMISED' | 'ELIMINATED' | 'AFK_REMOVED';
export type NightMode =
  | 'paced'
  | 'private_mark'
  | 'standard'
  | 'escalating'
  | 'COMPROMISE'
  | 'STANDARD'
  | 'TWIN_HITS';

export type GamePhase =
  | 'LOBBY'
  | 'DAY_0'
  | 'MORNING'
  | 'MIDDAY'
  | 'EVENING'
  | 'REVEAL'
  | 'NIGHT'
  | 'FINALE'
  | 'DEBRIEF';

export type RoleArchetype =
  | 'comparator'
  | 'inspector'
  | 'protector'
  | 'suppressor'
  | 'counter_intel'
  | 'neutral'
  | 'standard';

export type RoleId =
  | 'accountant'
  | 'wiretap'
  | 'enforcer'
  | 'consigliere'
  | 'planted_evidence'
  | 'freelancer'
  | 'soldier'
  | 'undercover'
  | 'quartermaster'
  | 'lookout'
  | 'bosun'
  | 'navigator'
  | 'false_flag'
  | 'stowaway'
  | 'corsair'
  | 'mole'
  | 'seer'
  | 'eavesdropper'
  | 'guardian'
  | 'silencer'
  | 'blackmail'
  | 'double_agent'
  | 'faithful'
  | 'traitor';

export interface ScalingProfile {
  bracketLabel: string;
  minPlayers: number;
  maxPlayers: number;
  hiddenCount: number;
  loyalSpecialists: number;
  targetDays: number;
  dailySquads: number;
  /** Base squad count before dynamic 3-player floor */
  baseSquads?: number;
  nightMode: NightMode;
  /** Uniform Danger added by any failed mission */
  failDangerDelta?: number;
  /** Legacy alias kept in sync with failDangerDelta */
  sabotageDelta: number;
  /** Maximum cumulative mission-sourced Danger added in a single day */
  dailyMissionDangerCap?: number;
  sabotageCapPerDay: number;
  /** Always 0 in v3+ (ghost votes removed) */
  eliminatedCollectiveVoteWeight: number;
  passiveNightDanger: number;
  /** Danger added on a tied Evening vote (+5%, exempt from dailyMissionDangerCap) */
  tieVoteDangerDelta?: number;
  /** Danger reset value when Red Alert banishes a Hidden player while >= 1 Hidden remains */
  /** Rules v10: how many more people than living Traitors the Final Dossier may arrest */
  dossierSpareArrests?: number;
  /** Rules v10, 4-11 players: a first normal hit silences; a second takes the player out */
  silencing?: boolean;
  /** This game can be given the Split Clues mission */
  splitClues?: boolean;
  /** Short Straw needs one point per player, and The Courier can be sunk by any Traitor (stamped at the deal) */
  retunedMissions?: boolean;
  /** The finale is one vote for all sizes (stamped at the deal; game/finalVote.ts) */
  oneVoteFinale?: boolean;
  nameWheel?: boolean;
  /** This game can be given The Chest, and the day it is certain to be played (if drawn) */
  chest?: boolean;
  chestDay?: number;
  /** This game can be given Hot Spot, and the day it is certain to be played (if drawn) */
  hotSpot?: boolean;
  hotSpotDay?: number;
  /** Optional Day 3 open whole-group variety/media/sketch slot in 4–7p games */
  varietyDay?: number;
  /** No trust picks, private meetings or doubled votes on Day 1; one meeting a day with 5 or fewer left */
  gentleStart?: boolean;
  earnedMeetings?: boolean;
  redAlertResetTo?: number;
  day1Mercy: boolean;
  /** Legacy alias kept in sync with failDangerDelta */
  missedGoalDanger: number;
  /** Rules v8 starting Bullet count for Traitors */
  startingBullets?: number;
  /** Rules v11: false at 4-7 players, where failed missions lengthen the Shortlist instead */
  dangerMeter?: boolean;
  failShortlistExtra?: number;
  /** Rules v8 max Bullets fired per night */
  maxBulletsPerNight?: number;
  /** Rules v8 night number from which 2 Bullets/night unlock */
  doubleBulletFromNight?: number;
  safetyNetNote: string;
}

export type RolePreference = 'yes' | 'either' | 'no';

export interface GameConfig {
  theme: ThemeId;
  preset: PresetId;
  tone: ToneId;
  progressiveUnlocks: boolean;
  specialistsEnabled: boolean;
  wildcardsEnabled: boolean;
  signatureMechanicEnabled: boolean;
  firePitFinale: boolean;
  winRateHandicapsEnabled: boolean;
  /** Rules version the game was dealt with (missing = 1). See server/src/engine.ts. */
  rulesVersion?: number;
  blindEliminations: boolean;
  gossipEnabled: boolean;
  dyingDeclarationsEnabled: boolean;
  neutralEnabled: boolean;
  tieBreakerMode: 'runoff' | 'hung_or_captain';
  earlyAutoAdvance: boolean;
  /** Show each day's mission being picked by the wheel. On unless the host turns it off. */
  missionWheel?: boolean;
  /** Compromised players earn no mission Gold, can't bid and can't use powers (default on from rules v4). */
  compromisedPenalty?: boolean;
  /** 4–6 players: the gentler Danger Meter table (set by the host switch) */
  slowDanger?: boolean;
  /** Mission results (which team, pay, healing) are revealed at the next dawn. Default: 5 players, rules v5+ */
  resultsAtDawn?: boolean;
  /** Catch-up help is the Tide (set with the catch-up switch; default from rules v6) */
  tide?: boolean;
  /** High Tide on the planned last day (default from rules v6) */
  highTide?: boolean;
  /** Morning suspicion board from the private night picks (on unless switched off) */
  suspicionBoard?: boolean;
  /** Simple mode: extras switched off and clue helpers on; the extras' earlier values are kept to put back */
  simpleMode?: boolean;
  /** Ally temptation: anyone may grab extra Gold on a mission, leaving the team "dirty" (off unless switched on) */
  temptation?: boolean;
  /** The handoff mission ("The Drop") joins the mission rotation (off unless switched on) */
  handoff?: boolean;
  simpleModeSaved?: Record<string, unknown> | null;
  /** Show who picked what in each mission once missions close (on unless switched off) */
  missionChoices?: boolean;
  /** Host options, on unless switched off: secret tasks for the Hidden, shared prize pot */
  moleTasks?: boolean;
  prizePot?: boolean;
  ghostHaunting?: boolean;
  comebacks?: boolean;
  nightChoice?: boolean;
  /** Host option: show written evidence (ballot notes, day-by-day case file). Off by default. */
  evidenceAids?: boolean;
  /** 3-phase fast day: skip passive Morning and 30m Reveal waiting rooms (Mission -> Vote -> Night). */
  threePhaseDay?: boolean;
  /** 4–5 players: two small teams each day */
  smallTeams?: boolean;
  /** 4–7 players: squads of 3, anyone left over watches as an Observer */
  missionSquad?: boolean;
  /** 6–7 players: 1 Squad of 3 + Watchtower instead of 2 squads of 3 (danger numbers in scaling.ts) */
  singleSquadWatchtower?: boolean;
  /** Real mission stakes: choices decide pass/fail, unified 4-5p squad, and Shield draw when Gold is off. */
  missionStakes?: boolean;
  /** Host's answer to "who's playing?" in the lobby setup card. */
  experience?: 'new' | 'settling' | 'some' | 'veteran';
  maxBusyUses?: number;
  /** Configurable countdown (minutes) for the live "Everyone Ready?" check (default 30) */
  readyCheckMinutes?: number;
  /** Who must press Ready: 'living' (default), 'actors' (living with remaining actions), or 'all' */
  readyCheckScope?: 'actors' | 'living' | 'all';
  allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>;
  customPrompts: string[];
  day0Prompts?: string[];
  /** Rules v8: auto-rotates Two Truths & a Lie in roughly 1 in 4 games unless host overrides */
  twoTruthsEnabled?: boolean;
  schedule: {
    morning: string;
    midday: string;
    evening: string;
    night: string;
    day0Hours?: number;
    timezone?: string;
    utcOffsetMinutes?: number;
  };
  scaling: ScalingProfile;
}

export interface Day0Profile {
  answers: Record<string, string>;
  rolePreference: RolePreference;
  twoTruths?: {
    truths: [string, string];
    lie: string;
  };
  evidencePhoto?: EvidencePhotoIntake | null;
  voiceClip?: VoiceClipIntake | null;
  completedAt: number;
}

export interface Day0TriviaClue {
  prompt: string;
  answer: string;
  candidateNames: string[];
}

export interface TwoTruthsClue {
  playerName: string;
  /** Whose statements these are (set for games after the update) */
  subjectUid?: string;
  statements: string[];
}

export interface PublicPlayer {
  uid: string;
  displayName: string;
  avatarUrl: string;
  status: PlayerStatus;
  eliminatedDay: number | null;
  /** How they went out: voted out, or attacked at night */
  eliminatedBy?: 'vote' | 'night' | null;
  revealedFaction: FactionId | null;
  hasSubmittedPhase: boolean;
  busyToday: boolean;
  /** Rules v10: hit last night, so no vote this evening (everyone votes in the finale) */
  silenced?: boolean;
  /** Rules v10: the night this player was first hit; a second hit takes them out */
  hitDay?: number | null;
  dirtyCash: number;
  afkMisses: number;
  /** Rules v11: a stand-in took over this seat from the player named here */
  standInFor?: string | null;
  day0Completed: boolean;
  dyingDeclaration?: string;
  hasPin?: boolean;
  busyUsesCount?: number;
  ghostPredictionUid?: string | null;
  newDeviceAlert?: number;
  /** Day this player topped the Day-1 warning vote (small games, rules v2) */
  warnedDay?: number;
}

export interface SquadAssignment {
  squadId: string;
  name: string;
  memberUids: string[];
  leadUid: string | null;
  missionId: string;
  triviaClue?: Day0TriviaClue | null;
  twoTruthsClue?: TwoTruthsClue | null;
  /** The handoff mission: who passes the cards and who plays one */
  handoff?: { courierUid: string; receiverUid: string } | null;
  /** The Alibi Lineup: 4 outsider nominee UIDs */
  dilemmaNominees?: string[] | null;
  /** The Blackmail File: 2 spotlighted outsider UIDs */
  dilemmaSpotlight?: [string, string] | null;
  /** The Hot Seat (M12): public anonymous Day 0 Q+A card with 4 nominees (author stays in serverMeta) */
  hotSeatCard?: {
    promptId: string;
    question: string;
    answer: string;
    nominees: string[];
  } | null;
  /** The Evidence Locker: public anonymous Day 0 object photo with 4 nominees */
  evidenceLockerCard?: EvidenceLockerCard | null;
  /** The Wiretap: public pitch-shifted 2-second clip with 4 nominees */
  wiretapCard?: WiretapCard | null;
  /** The Macro Crop: tight zoomed Day 0 object photo with 4 nominees */
  macroCropCard?: MacroCropCard | null;
  /** The Reversed Tape: Day 0 voice/SFX clip played backwards with 4 nominees */
  reversedTapeCard?: ReversedTapeCard | null;
  /** The Blind Sketch: public fading-ink prompt */
  blindSketch?: BlindSketchPublic | null;
  /** Wavelength: public 1-word trigger */
  wavelength?: WavelengthPublic | null;
  /** The Fake Artist: public category only (word stays in secrets/serverMeta) */
  fakeArtist?: FakeArtistPublic | null;
  /** Hot Spot: who is on the spot, and the question */
  hotSpot?: HotSpotSeat | null;
}

export interface SquadResult {
  squadId: string;
  name: string;
  missionId: string;
  outcome: 'CLEAN' | 'SABOTAGED';
  /** Ally temptation was on: a SABOTAGED ("dirty") team may only have had someone grab extra Gold */
  tempted?: boolean;
  /** Mission squad of 3: the Observers' Watchtower calls (on the first team's result) */
  watch?: Array<{ name: string; call: 'CLEAN' | 'DIRTY'; right: boolean }>;
  /** Mission squad of 3: what the Observers answered when playing along */
  observerAnswers?: Array<{ name: string; answer: string }>;
  /** The handoff mission: the pair and the card played (never the cards they held) */
  handoff?: {
    courierUid: string;
    receiverUid: string;
    card: 'clean' | 'dirty';
    autoPass?: boolean;
    autoPlay?: boolean;
  } | null;
  dangerDelta: number;
  potDelta?: number;
  summary: string;
  /** Real mission stakes: team missed the mission goal (without separate sabotage) */
  missedGoal?: boolean;
  /** Real mission stakes: one teammate secretly won a Night Shield for tonight */
  shieldAwarded?: boolean;
  /** Player quiz / Two Truths & a Lie: the right answer, shown once missions close */
  answerReveal?: MissionAnswerReveal;
  /** Who picked what in the mission (never who sabotaged) */
  choices?: Array<{ name: string; answer: string }>;
  /** Dilemma mission Evening "who picked what" reveal (strictly uses spoofed Hidden displays) */
  dilemmaReveals?: Array<{ uid: string; name: string; display: string }> | null;
  /** The Fake Artist / Blind Sketch: Evening sketch gallery in lobby order */
  sketches?: SketchEntry[] | null;
  /** The Macro Crop: full uncropped photo reveal at Evening */
  revealPhoto?: MediaRevealPhoto | null;
  /** The Reversed Tape: forward original clip reveal at Evening */
  revealAudio?: MediaRevealAudio | null;
}

export type MissionAnswerReveal =
  | { kind: 'quiz'; prompt: string; answer: string; writer: string; correct: number; total: number }
  | { kind: 'two_truths'; playerName: string; lie: string; correct: number; total: number }
  | { kind: 'estimate'; answer: number; unit: string; closest: number | null; correct: number; total: number }
  | { kind: 'sync'; pick: string; matched: number; total: number }
  | { kind: 'code'; answer: string; correct: number; total: number };

export interface VoteRevealEntry {
  voterUid: string;
  voterName: string;
  targetUid: string | null; // null = skipped (no vote)
  targetName: string;
  weight: number;
  nullified?: boolean;
  /** The voter's own one-line reason */
  reason?: string;
}

export interface DayHistory {
  /** Mission squad of 3: who watched that day's mission */
  observers?: string[] | null;
  /** Mission Lead that day (rules v9), and the two players they swapped */
  missionLeadUid?: string | null;
  missionLeadSwap?: [string, string] | null;
  day: number;
  eventId: string | null;
  /** Rules v10: who each player said they trust and suspect, shown when the vote opened */
  reads?: Record<string, { trust: string; suspect: string }>;
  /** Rules v11: who chose the first team, and whether they chose before the deadline */
  leaderUid?: string | null;
  leaderPicked?: boolean;
  /** Public draws that day, shown as a spinning wheel */
  spins?: Partial<Record<SpinKind, WheelSpin>> | null;
  /** Rules v11: pairs who met privately that day */
  meetings?: string[][];
  /** Rules v10: every mission passed, so Danger didn't rise that night */
  cleanDay?: boolean;
  captainUid: string | null;
  squads: SquadAssignment[];
  squadResults: Record<string, SquadResult>;
  voteRevealOrder: VoteRevealEntry[];
  eliminatedUid: string | null;
  eliminatedReason: string | null;
  /** Top of the Day-1 warning vote: stays in play (small games, rules v2) */
  warnedUid?: string | null;
  nightSummary: string | null;
  gossipPrinted: string[];
  dispatchHeadline: string;
  /** Secret tasks that day: how many moles finished one, how many were called out */
  moleTaskReport?: { done: number; foiled: number };
  /** Anonymous messages from players who are out, shown that morning */
  haunts?: string[];
  /** Catch-up help announced that morning */
  comeback?: {
    secondWind: boolean;
    lastStand: boolean;
    secondWindFactor?: number;
    reason?: 'caught' | 'cold' | 'meter' | 'numbers';
    /** The Tide (rules v6): level 2 is a strong tide; sabotageFactor applies to the Hidden tide */
    tide?: boolean;
    level?: 1 | 2;
    sabotageFactor?: number;
    /** Allies' tide: tonight the Hidden can't strike or recruit */
    calmNight?: boolean;
    /** Hidden tide: today's mission results are held until dawn */
    fog?: boolean;
  };
  /** High Tide: the planned last day, missions count double */
  highTide?: boolean;
  /** "Results at dawn": missions have closed but the team results are held until the morning */
  resultsPending?: { dangerChange: number; teams: number } | null;
  /** "Results at dawn": this day's team results were revealed the next morning */
  resultsAtDawn?: boolean;
  /** Anonymous count of this night's private suspect picks, shown the next morning */
  suspicionBoard?: Array<{ uid: string; name: string; count: number }> | null;
}

export interface PublicGameState {
  gameId: string;
  title: string;
  phase: GamePhase;
  day: number;
  phaseEndsAt: number;
  joinCode?: string;
  joinClosesAt?: number | null;
  paused: boolean;
  dangerMeter: number;
  /** Red Alert: triggered whenever dangerMeter >= 100 (pre-v8 rules); disables No Vote and requires banishing a Hidden */
  redAlert?: boolean;
  /** Red Alert 1-hour runoff candidates when a Red Alert vote ties (pre-v8 rules) */
  redAlertRunoffUids?: string[] | null;
  /** Rules v8 public Shortlist of players eligible to be targeted by Traitor Bullets */
  shortlistUids?: string[] | null;
  /** Rules v8 role-blind warning flag: true when Traitors hold >= 1 Shield-Piercing Bullet from Danger Reload */
  piercingBulletReady?: boolean;
  /** Rules v9, Tactical/Cutthroat 8+: today's Mission Lead, and who they swapped */
  missionLead?: { uid: string; day: number; cutoffMs?: number; swapped?: [string, string] | null } | null;
  /** Rules v11: who picks tomorrow's first team (null uid = a mission for everyone) */
  teamLeader?: { uid?: string | null; forDay: number; size: number; pick?: string[] | null } | null;
  /** Rules v11: today's private meetings */
  meetings?: { day: number; pairs: string[][] } | null;
  /** Rules v8: true when Danger hit 100% on the Final Day (no Nights left), granting Traitors the tiebreak edge */
  finalDayTraitorEdge?: boolean;
  /** Rules v8 Hybrid Endgame mode selected on FINALE entry */
  endgameMode?: 'fire_pit' | 'final_dossier' | null;
  /** Rules v8 2-Step Fire Pit step (1 = standard banishment, 2 = Trust the Room vs. 1 Final Suspect) */
  firePitStep?: 1 | 2 | null;
  /** Rules v10 Fire Pit: who the first vote banished; their side stays secret until the game ends */
  firePitSecretUid?: string | null;
  /** Rules v10 runoff twist: the players on tonight's second ballot */
  eveningRunoffUids?: string[] | null;
  /** Rules v8 Final Dossier: exact number of suspects (N = living Traitors) each survivor names */
  dossierTargetCount?: number | null;
  /** How many of the most-named suspects the Final Dossier arrests (rules v9+) */
  dossierArrestCount?: number | null;
  /** One-vote finale: a one-hour revote for the last places */
  finaleRunoff?: { tiedUids: string[]; certainUids?: string[]; slots: number } | null;
  /** One-line pleas, all shown together an hour before the finale closes */
  finalPleas?: Record<string, string> | null;
  finalPleasOutAt?: number | null;
  /** When the host wants the finale to close, for a live call */
  finaleAt?: number | null;
  /** Rules v8 Final Dossier result summary */
  dossierResult?: {
    arrestedUids: string[];
    arrestCount: number;
    requiredHiddenCount: number;
    tallies: Record<string, number>;
    /** From the one-vote finale: the end screen reveals sides in step on every phone */
    oneVote?: boolean;
  } | null;
  activeEventId: string | null;
  manifestRoleIds: RoleId[];
  captainUid: string | null;
  lastCaptainUid: string | null;
  winner: FactionId | null;
  winReason: string | null;
  neutralWinnerUid?: string | null;
  neutralWinnerReason?: string | null;
  /** Fire-Pit Finale revote runoff: UIDs of tied players when a banishment vote ties */
  firePitRunoffUids?: string[] | null;
  /** Live timed "Everyone ready?" check: when all required players confirm before expiresAt, the game continues */
  readyCheck?: {
    id: string;
    startedByUid: string;
    startedByName: string;
    startedAt: number;
    expiresAt: number;
    durationMinutes: number;
    action: 'resume' | 'resolve_finale';
    scope: 'actors' | 'living' | 'all';
    requiredUids: string[];
    readyUids: Record<string, number>;
  } | null;
  /** True when a short (<1h) off-schedule phase started paused waiting for living actors to press Ready */
  autoPausedForReady?: boolean;
  flipUnlocked?: boolean;
  /** NIGHT: true once every living player has checked in (individual check-ins stay private) */
  nightAllIn?: boolean;
  /** Shared prize pot: clean missions add to it, sabotage takes from it */
  prizePot?: number;
  prizePotResult?: { total: number; winner: string; winnerUids: string[]; share: number } | null;
  /** Set when the host posts this game's score to the Hall of Fame */
  hallOfFame?: { teamName: string; goldPerPlayer: number; totalGold: number } | null;
  /** When the game ended (ms) */
  endedAt?: number | null;
  /** Set a few days after the end: phones stop reopening the finished game */
  closedAt?: number | null;
  /** "Play again?" vote, opened when the game ends */
  rematch?: {
    status: 'OPEN' | 'STARTING' | 'STARTED' | 'CLOSED';
    closesAt: number;
    nextHostUid: string | null;
    votes?: Record<string, boolean>;
    newGameId?: string | null;
    newRoomCode?: string | null;
    newJoinCode?: string | null;
  } | null;
  /** Kill-or-recruit: whether the Hidden may recruit tonight, and who can't be recruited */
  recruitOpen?: boolean | null;
  recruitSpotlightUid?: string | null;
  recruitsLeft?: number | null;
  /** Set on a game created from a "play again" vote */
  rematchOf?: string;
  /** `${day}_${phase}` once that phase got its one-off extra half hour */
  graceFor?: string | null;
  recentMissionIds: string[];
  lastMissionBucket?: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' | null;
  currentSquads: SquadAssignment[];
  /** Mission squad of 3: players watching today's mission instead of playing it */
  currentObservers?: string[] | null;
  hostUid?: string;
  coHostUids?: Record<string, boolean>;
  roomCode?: string;
  players: Record<string, PublicPlayer>;
  history: {
    days: Record<string, DayHistory>;
  };
}

export interface PowerResult {
  day: number;
  summary: string;
}

export interface PlayerNotice {
  type?: string;
  day?: number;
  params?: Record<string, string | number | boolean>;
  at?: number;
  seen?: boolean;
}

export interface PlayerSecret {
  faction: FactionId;
  roleId: RoleId;
  powerUsed: boolean;
  powerResults: PowerResult[];
  isRecruited: boolean;
  neutralTarget?: string;
  /** The handoff mission: this player's private cards (C = clean, D = dirty) */
  handoff?: {
    day: number;
    squadId: string;
    role: 'courier' | 'receiver';
    hand: Array<'C' | 'D'> | null;
  } | null;
  activePerks?: {
    alibi?: boolean;
    alibiExpiresDay?: number | null;
    extraBallot?: boolean;
    audit?: boolean;
    ledger?: boolean;
    spyglass?: boolean;
    meetingPass?: boolean;
  };
  /** Private Day-open hint for The Safehouse Drop (never exposed in public/) */
  safehouseHint?: {
    day: number;
    text: string;
    coverText?: string;
  } | null;
  /** My one-line vote reasons (key `day_N`); target is '' for no vote */
  voteReasons?: Record<string, { target: string; text: string }> | null;
  /** One-vote finale: my plea, private until all are shown */
  finalPlea?: string | null;
  /** Split Clues: my piece of the answer. Traitors are also told the whole answer. */
  splitClue?: SplitClueSecret | null;
  /** The Chest: the three cards I was dealt */
  chestHand?: ChestHand | null;
  /** Hot Spot: my Truth or Bluff card, if I'm on the spot */
  hotSpotCard?: HotSpotCard | null;
  /** The Fake Artist: secret word (Loyal/Neutral) or 4 candidate words (Hidden) */
  fakeArtistCard?: FakeArtistCard | null;
  /** Rules v10: my daily trust and suspect picks (key `day_N`) */
  reads?: Record<string, { trust: string; suspect: string }> | null;
  /** Rules v11: who I asked to meet today, and who asked me (uid -> day) */
  meetingAsked?: { day: number; to: string } | null;
  meetingRequests?: Record<string, number> | null;
  /** Rules v10: a player who is out predicts each day's results (key `day_N`) */
  predictions?: Record<
    string,
    { missions?: 'CLEAN' | 'DIRTY'; vote?: string; missionsRight?: boolean; voteRight?: boolean }
  > | null;
  predictionScore?: { points: number; right: number; calls: number } | null;
  /** Private Blurry Intel clues delivered strictly to passing squadmates (never in public/) */
  blurryIntel?: Array<{
    day: number;
    text: string;
  }> | null;
  /** Hidden only: today's secret real-world task */
  moleTask?: {
    day: number;
    id: string;
    text: string;
    targetUid: string | null;
    status: 'OPEN' | 'DONE' | 'FOILED';
    settled?: boolean;
  } | null;
  calloutsUsed?: number;
  /** Things that happened to this player, shown as a pop-up until dismissed */
  notices?: Record<string, PlayerNotice>;
  calloutDay?: number;
  /** Eliminated players: already sent their one haunting */
  hauntUsed?: boolean;
  /** Private Gold from secret tasks; spendable at the silent bid, never shown publicly. */
  bonusGold?: number;
  /** Private Mark: true once hit by a non-lethal strike (2nd strike eliminates; never exposed in public/) */
  marked?: boolean;
}

export interface ChatMessage {
  id: string;
  uid: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface InviteSeat {
  token: string;
  seatName: string;
  claimedByUid: string | null;
  isOrganiser: boolean;
}

export interface DebriefEvent {
  day: number;
  phase: GamePhase;
  timestamp: number;
  text: string;
  category: 'sabotage' | 'power' | 'vote' | 'night' | 'auction' | 'system' | 'close';
  /** A close call or turning point */
  spotlight?: boolean;
}

export interface GameAward {
  id: string;
  title: string;
  subtitle: string;
  winnerName: string;
  stat: string;
  winnerUid?: string | null;
  tone?: 'glory' | 'close' | 'fun';
}

export interface DebriefData {
  timeline: DebriefEvent[];
  awards: GameAward[];
  trueRoles: Record<
    string,
    { faction: FactionId; roleId: RoleId; displayName: string; recruited?: boolean }
  >;
  hiddenReveal?: {
    remaining?: Array<{ uid: string; name: string; recruited: boolean }>;
    caught?: Array<{ uid: string; name: string; day: number | null; how: 'VOTE' | 'OTHER' }>;
  };
}

export interface LocalSuspectNote {
  tag: 'TRUST' | 'SHIFTY' | 'SUSPECT' | null;
  note: string;
}

export interface PredictionStanding {
  uid: string;
  name: string;
  points: number;
  right: number;
  calls: number;
}

export interface GameBundle {
  config: GameConfig;
  public: PublicGameState;
  secret: PlayerSecret | null;
  covertMessages: ChatMessage[];
  /** Hidden only: everyone on your team, and the Bullets you share (null until loaded) */
  covertTeam: string[];
  covertAmmo: { bullets: number; piercing: number } | null;
  counterIntelUsed: boolean;
  eliminatedMessages: ChatMessage[];
  /** Rules v10: prediction game standings, for players who are out */
  predictionStandings?: PredictionStanding[];
  collectiveBallotTarget: string | null;
  invites: InviteSeat[];
  isOrganiser: boolean;
  myUid: string;
  debrief: DebriefData | null;
  mySubmissions: {
    missionSubmitted: boolean;
    voteTargetUid: string | null;
    voteChangesCount: number;
    nightSubmitted: boolean;
    gossipSubmitted: boolean;
    auctionBidAmount: number;
    auctionPerk: AuctionPerk | null;
    /** What this player locked in, so they can see it and change it until the phase ends */
    missionChoice?: string | null;
    missionSabotage?: boolean;
    missionGrab?: boolean;
    night?: NightChoice | null;
    gossipText?: string | null;
  };
}

export type AuctionPerk = 'alibi' | 'extra_ballot' | 'audit' | 'ledger' | 'leaked_tally';

/** Using an Audit (two players) or a Ledger (one player's vote, or their squad) overnight. */
export interface ToolAction {
  tool: 'audit' | 'ledger';
  targetUid: string;
  secondTargetUid?: string;
  ledgerMode?: 'squad' | 'ballot';
}

export interface NightChoice {
  targetUid: string | null;
  secondTargetUid?: string | null;
  inspectorMode?: 'squad' | 'ballot';
  useFlip?: boolean;
  suspectPick?: string | null;
  /** Rules v8+, Hidden only: fire at targetUid (and secondTargetUid), or hold */
  fireBullet?: boolean;
  /** Rules v8+, Hidden only: names for the next public Shortlist */
  shortlistUids?: string[];
  toolAction?: ToolAction;
  auctionAmount?: number;
  auctionPerk?: AuctionPerk | null;
}
