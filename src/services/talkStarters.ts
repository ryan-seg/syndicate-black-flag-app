// Ready-made messages that start a conversation in WhatsApp. Everything here is built from what
// the app already shows every player, so nothing can hint at a side.
import { V8_MISSION_META } from '../../server/src/game/socialMissions.ts';
import { DILEMMA_MISSIONS } from '../../server/src/dilemmaMissions.ts';
import type { PublicGameState, SquadResult } from '../types/game';

const inPlay = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';

const missionTitle = (id: string): string | null =>
  [...V8_MISSION_META, ...DILEMMA_MISSIONS].find((m) => m.id === id)?.title ?? null;

export const listNames = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** Who was named most often, or nobody when it's a tie for everyone on one mention each. */
function mostNamed(uids: string[]): { uids: string[]; count: number } {
  const tally: Record<string, number> = {};
  for (const u of uids) tally[u] = (tally[u] || 0) + 1;
  const count = Math.max(0, ...Object.values(tally));
  return { uids: Object.keys(tally).filter((u) => tally[u] === count), count };
}

/** One question for a named person about today's results and picks, or null when there's nothing to ask. */
export function eveningStarter(pub: PublicGameState): string | null {
  const day = pub.history?.days?.[String(pub.day)];
  const name = (u: string) => pub.players?.[u]?.displayName ?? 'Someone';
  const results = Object.values(day?.squadResults || {});
  const members = (r: SquadResult) => day?.squads?.find((s) => s.squadId === r.squadId)?.memberUids ?? [];
  const failed = results.find((r) => r.outcome === 'SABOTAGED' && missionTitle(r.missionId) && members(r).length <= 3 && members(r).length > 0);
  if (failed) return `${listNames(members(failed).map(name))} failed ${missionTitle(failed.missionId)}. Who’s explaining themselves first?`;

  const reads = Object.entries(day?.reads || {});
  const top = mostNamed(reads.map(([, r]) => r.suspect));
  if (top.count > 0) {
    const target = top.uids[0];
    const by = reads.filter(([, r]) => r.suspect === target).map(([u]) => name(u));
    return `${listNames(by)} ${by.length === 1 ? 'suspects' : 'suspect'} ${name(target)}. ${name(target)}, any defence?`;
  }

  const whole = results.find((r) => missionTitle(r.missionId));
  const failedWhole = whole?.outcome === 'SABOTAGED';
  if (whole?.missionId === 'split_clues')
    return failedWhole ? 'We didn’t solve Split Clues. Whose piece didn’t add up?' : 'We solved Split Clues. Did anyone’s piece not fit the answer?';
  if (whole?.missionId === 'the_chest' && failedWhole) return 'The chest came up short. Whose claim don’t you believe?';
  if (whole?.missionId === 'evidence_locker')
    return failedWhole ? 'We missed The Evidence Locker. Who led everyone away from the real owner?' : 'Did anyone guess whose photo that was straight away?';
  if (whole?.missionId === 'the_wiretap')
    return failedWhole ? 'The Wiretap threw us off. Who sounded way too confident in the wrong guess?' : 'Who knew that voice straight through the disguise?';
  if (whole?.missionId === 'fake_artist')
    return failedWhole ? 'The Fake Artist blended right in. Whose sketch looks suspiciously vague?' : 'Check the Sketch Gallery — whose doodle gave them away?';
  if (whole?.missionId === 'macro_crop')
    return failedWhole ? 'That zoomed-in photo fooled us. Who swore it was the wrong object?' : 'Be honest — did you actually know what that zoomed photo was?';
  if (whole?.missionId === 'reversed_tape')
    return failedWhole ? 'The backwards tape scrambled everyone. Who played it way too cool?' : 'Play the original clip — how close was your guess?';
  if (whole?.missionId === 'blind_sketch')
    return failedWhole ? 'Too many went for Best-in-Show! Whose blind drawing is the funniest?' : 'Check the Blind Sketch Gallery — who actually nailed it blind?';
  if (whole?.missionId === 'wavelength')
    return failedWhole ? 'We missed Wavelength. Whose word came completely out of nowhere?' : 'Who else was on the exact same wavelength today?';
  if (whole?.missionId === 'blind_stop')
    return failedWhole ? 'We missed our target times. Who’s blaming their thumbs?' : 'Look at those stop times — who has the calmest nerves here?';
  if (whole?.missionId === 'dead_mans_switch')
    return failedWhole ? 'The vault stayed locked. Who overloaded trying to be a hero?' : 'Vault cracked! Who played it safest and who pushed their luck?';
  return null;
}

/** A few short lines on today's results to paste into the group when the vote opens. */
export function eveningSummary(pub: PublicGameState): string | null {
  const day = pub.history?.days?.[String(pub.day)];
  const results = Object.values(day?.squadResults || {});
  if (pub.phase !== 'EVENING' || results.length === 0) return null;
  const name = (u: string) => pub.players?.[u]?.displayName ?? 'Someone';
  const lines = [`Day ${pub.day} results`];
  for (const r of results.slice(0, 3)) {
    lines.push(`${missionTitle(r.missionId) ?? r.name}${results.length > 1 ? ` (${r.name})` : ''}: ${r.outcome === 'CLEAN' ? 'passed' : 'failed'}`);
    const picks = r.choices || [];
    if (picks.length > 0 && picks.length <= 6) lines.push(picks.map((c) => `${c.name}: ${c.answer}`).join(' · '));
  }
  const reads = Object.values(day?.reads || {});
  if (reads.length > 0) {
    const said = (label: string, m: { uids: string[]; count: number }) => `${label}: ${listNames(m.uids.map(name))} (${m.count})`;
    const suspect = mostNamed(reads.map((r) => r.suspect));
    const trust = mostNamed(reads.map((r) => r.trust));
    const parts = [
      ...(suspect.uids.length <= 2 ? [said('Most suspected', suspect)] : []),
      ...(trust.uids.length <= 2 ? [said('Most trusted', trust)] : []),
    ];
    if (parts.length > 0) lines.push(parts.join(' · '));
  }
  const leader = pub.teamLeader?.uid;
  if (leader && inPlay(pub.players?.[leader]?.status)) lines.push(`Tomorrow’s leader: ${name(leader)}`);
  const ask = eveningStarter(pub);
  if (ask) lines.push(ask);
  lines.push('Vote in the app before it closes.');
  return lines.join('\n');
}
