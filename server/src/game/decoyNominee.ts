// Picks the nominee shown publicly for a Hidden player who secretly spoiled a nominee vote.
// The name shown must be one the player could really have picked, or the reveal gives them away.

export function pickDecoyNominee(opts: {
  /** The spoiler: never shown as picking themselves. */
  uid: string;
  consensusUid: string;
  /** Today's public nominees; missing only for games dealt before they were passed in. */
  nominees?: string[] | null;
  /** Nominees anyone in the squad picked today. */
  mentionedUids: string[];
  squadUids: string[];
  livingUids: string[];
  /** Squads of 3 show a runner-up: a unanimous reveal on a failed mission would name the spoiler. */
  preferRunnerUp: boolean;
}): string {
  const { uid, consensusUid, mentionedUids, squadUids, livingUids } = opts;
  if (!opts.preferRunnerUp && consensusUid && consensusUid !== uid) return consensusUid;
  const allowed =
    opts.nominees && opts.nominees.length > 0
      ? opts.nominees
      : livingUids.filter((u) => !squadUids.includes(u));
  const others = allowed.filter((u) => u !== uid && u !== consensusUid);
  const pool = others.filter((u) => mentionedUids.includes(u));
  const from = pool.length > 0 ? pool : others;
  if (from.length > 0) return from[Math.floor(Math.random() * from.length)];
  return consensusUid;
}
