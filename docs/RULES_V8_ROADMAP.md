# Alibi Rules v8 — Implementation Roadmap

Phased migration plan from current `main` (Rules v7) to [RULES_V8_SPEC.md](./RULES_V8_SPEC.md) (v8.1).

---

## Phase 0 — CI Guardrails & Spec (PR #98)

- [x] Add GitHub Actions PR CI (`.github/workflows/ci.yml`):
  - `frontend`: Cloudflare-accurate build without `server/node_modules` (`npm ci`, `npm run lint`, `npm run build`).
  - `server-and-tests`: Server `tsc --noEmit`, `npm --prefix server run build`, and `npm test`.
- [x] Commit `docs/RULES_V8_SPEC.md` (v8.1: calibrated 4–30p table, 14-mission pool + math fixes, 30-prompt Day 0 deck) and `docs/RULES_V8_ROADMAP.md`.

---

## Phase 1 — Live Bug Fixes, Stealth Fixes & Legacy Cleanup

Remove Rules v7 leftovers and fix verified live bugs before refactoring engine math.

1. **Live engine bug fixes:**
   - Shuffle candidate pools in `buildFallbackBlurryIntel` (`server/src/dilemmaMissions.ts`) so it stops deterministically naming `hiddenPool[0]` and the first Loyals.
   - Pass `otherSquadsHiddenFailed`, `keptVoteUidsAllSquads`, and `neverFailedUids` into `resolveDilemmaMission` (`server/src/engine.ts`).
   - Stop double-granting free random clean-mission Night Shields alongside dilemma rewards (`server/src/engine.ts`).
   - Remove the dead `spyglass` perk grant from *Alibi Lineup* (use `extra_ballot` instead) and defer `blackmail_file` Extra Ballot payout until after Night resolves (confirming spotlighted target survived).
   - Enforce the 5-minute Undo window on **scheduled** phase advances as well as manual advances (`server/src/game/rewind.ts`).
   - Remove `mutinous_whispers` (`0 * 2 = 0`) and Black Flag's divergent Captain rotation / tiebreak bias (`server/src/engine.ts`, `server/src/game/missions.ts`, `src/config/events.ts`).
2. **Cover ID & Stealth parity:**
   - In `src/components/BackroomTab.tsx`, hide `My Active Perks` when `coverIdActive` is on, and keep `My Active Perks` + `SuspectNotesCard` + `Private Ledger` visible to Traitors when Cover ID is off.
   - In `src/components/RecordsTab.tsx`, remove the `"Hidden while Cover ID is on."` tell.
3. **Delete legacy UI / copy:**
   - Remove unused `src/components/WhatWeKnowCard.tsx`.
   - Clean up stale *Secret Tasks & Call-Outs*, *High Tide*, dawn results, and raw scaling debug strings in `src/components/RulesDrawer.tsx` and `src/services/gamePlan.ts`.
   - Remove leftover morning timestamp picker from `src/components/LobbyView.tsx`.
4. **Update `src/services/demo/bots.ts`:**
   - Fix `short_straw` quota from `5/6/8` to `4/5/7`.
   - Add bot choice handlers for `silent_veto`, `blackmail_file`, and `scapegoat_pact`.

---

## Phase 2 — Engine Refactor (`server/src/engine.ts`)

Break the monolithic phase-transition function into modular per-phase handlers under `server/src/game/`:

- Day / Mission transition handler (overnight news, Shortlist publish, Mission Lead swap).
- Evening / Vote transition handler (mission resolution, Blurry Intel generation, banishment vote).
- Night transition handler (ballot flip reveal, tool resolution, Shortlist & Bullet resolution, Danger reload).
- Lock mid-game organiser mutations (`/api/organiserSetEvidenceAids`, `/api/organiserSetOption`) once Day 1 starts.

---

## Phase 3 — Calibrated Scaling, Shortlist, Bullets & Danger Reload

1. **Sync scaling tables (`server/src/scaling.ts` ↔ `src/config/scaling.ts`):**
   - Implement the calibrated v8.1 4–30p table (Starting Bullets as the fractional dial, max/night `2` from N4 at 19–30p, fail Δ / cap, passive night Δ).
   - Keep `tests/scaling-parity.test.ts` passing.
2. **Shortlist, Bullet Economy & Reload:**
   - Night 1: no Bullets; Traitors nominate public Shortlist (3 living, or 2 when `≤5` remain; may include 1 Traitor as cover).
   - Nights 2+: spend Bullet(s) on Shortlisted player(s) (blocked by Shield, still spent) + refresh Shortlist, OR hold fire and refresh Shortlist.
   - Danger = 100%: `+1` Shield-Piercing Bullet and reset Danger to `40%` (or Final Day tiebreak/vote edge when no Nights remain).
3. **Day 1 Majority Rule, Days 2+ Plurality & AFK Forgiveness:**
   - Day 1 strict `>50%` majority of living players; otherwise no banishment, `0%` Danger added, all ballots revealed.
   - Days 2+ plurality; tie adds `+5%` Danger.
   - 3 missed votes across all sizes (or auto-burn 1 unused `Busy Today`).
4. **Update `database.rules.json` + `tests/rules/`:**
   - `night/$uid`: `shortlistUids` (allow self for cover), `fireBullet`, `toolAction`.
   - `auction/$uid`: `perk` values for 4-Tool Kit.
   - `vote/$uid`: `targetUids` (Final Dossier), `trustTheRoom` (Fire Pit Step 2).

---

## Phase 4 — 14-Mission Pool, 4-Tool Kit & 30-Prompt Day 0

1. **Upgrade M1–M8 and add M9–M14 (`server/src/dilemmaMissions.ts` + `DilemmaMissionRunner.tsx`):**
   - All math guardrails from `RULES_V8_SPEC.md` §3 (`M4` 1-hint Hidden, `M9` `ceil(N/2)` + Side Bet draw, `M10` `4p+` squads only, `M11` `Double-Dip +1` + `1` Tool at 4–6p, `M12` capped `-1/-2` Muddy + `≥40%` pass + 1 consolation Sniper, `M13` tiebreak + 6p guardrail, `M14` Shortlist min 2 + `≥55%` at 12+p).
   - Multi-day sequencing across Squad Social → Tactical Squad → All-Against-All → Everyone vs. Traitors.
2. **Blurry Intel 1-Traitor alternation:**
   - Alternate `"At least one is Hidden"` with `"At least one is Loyal"` / behavioral clues when `livingHidden === 1`.
3. **Earned 4-Tool Kit + duplicate downgrade:**
   - Night Shield, Extra Ballot, The Audit, The Ledger (max 1 investigative tool held; auto-downgrade duplicates to Extra Ballot → Night Shield).
4. **30-prompt zero-recall Day 0 bank (`src/config/themes.ts` + `Day0IntakeView.tsx`):**
   - 4 shared buckets (`right_now`, `habits`, `tastes`, `hypotheticals`) with stable `promptId`s, 1-tap `Swap question`, auto-rotating Two Truths (~1 in 3–4 games), and Morning QotD capped after Day 2.

---

## Phase 5 — Hybrid Endgame, Phase-Entry Pop-ups & Bot Verification

1. **Hybrid Endgame:** 2-Step Fire Pit (`≤5` survivors or `1` Traitor left) vs. The Final Dossier (`6+` survivors & `2+` Traitors; `N+1` arrests when `N ≥ 3`).
2. **One-time phase-entry pop-ups:** Persist seen flags per `${gameId}:d${day}:${phase}`; 2-sentence first-time explainer cards (Shortlist, Reload, Endgame) and embedded mission choice rules.
3. **Collapse Host Setup to 3 decisions:** Retire Experience Stages & `"standard"` → Tactical fallback (`server/src/setupRules.ts`, `src/config/gameSetup.ts`, `src/components/GameSetupCard.tsx`).
4. **4–30p bot simulations & playtest tuning:** Verify 40–55% Traitor balance benchmarks across all table sizes (monitor `6p` Day 1 Blurry Intel knob).

---

## Verification Checklist (Every PR)

- `npm run lint`
- `npm run build` (without `server/node_modules`)
- `npm --prefix server exec -- tsc --noEmit`
- `npm --prefix server run build`
- `npm test`
- `npm run test:rules:emulator` (whenever `database.rules.json` or RTDB paths change)
