// Authoritative win-condition evaluation for regular play, Red Alert votes, and finales.
export function evaluateWinConditions(
  pub: Record<string, any>,
  secrets: Record<string, any>,
  isFinale = false,
  // A full Danger Meter only ends the game after an evening vote (the "last chance"): it is not
  // checked at dawn or when missions close.
  _dangerCounts = true
): { winner: string; reason: string } | null {
  if (pub.winner === 'NEUTRAL') {
    return { winner: 'NEUTRAL', reason: pub.winReason || 'Neutral Wildcard met win condition.' };
  }
  const players = Object.values(pub.players || {}) as Array<{ uid: string; status: string }>;
  const alive = players.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');
  const hiddenAlive = alive.filter((p) => secrets[p.uid]?.faction === 'HIDDEN').length;
  const loyalAlive = alive.filter((p) => secrets[p.uid]?.faction === 'LOYAL').length;

  // Catching the last Hidden wins even when the meter is full: a meter that fills at the mission
  // makes that evening's vote the Allies' last chance (it used to be checked first, so a vote
  // that caught the last Hidden still lost the game).
  if (hiddenAlive === 0) {
    const anyHiddenAfk = players.some(
      (p) => p.status === 'AFK_REMOVED' && secrets[p.uid]?.faction === 'HIDDEN'
    );
    return {
      winner: 'LOYAL',
      reason: anyHiddenAfk
        ? 'No Hidden operatives remain in play (at least one was removed for inactivity).'
        : (pub.dangerMeter || 0) >= 100
        ? 'Red Alert triggered — and the vote caught the last Hidden operative!'
        : 'All Hidden operatives were eliminated!',
    };
  }
  if (hiddenAlive >= loyalAlive) {
    return { winner: 'HIDDEN', reason: 'Hidden operatives achieved numerical parity.' };
  }
  if (isFinale && hiddenAlive > 0) {
    return { winner: 'HIDDEN', reason: 'At least one Hidden operative survived the Final Tribunal.' };
  }
  return null;
}
