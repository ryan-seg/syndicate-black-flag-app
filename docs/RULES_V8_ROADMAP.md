# Alibi Rules v8 — Implementation Roadmap

Phased migration plan from current `main` (Rules v7) to [RULES_V8_SPEC.md](./RULES_V8_SPEC.md).

---

## Phase 0 — CI Guardrails (This PR)

- [x] Add GitHub Actions PR CI (`.github/workflows/ci.yml`):
  - `frontend`: Cloudflare-accurate build without `server/node_modules` (`npm ci`, `npm run lint`, `npm run build`).
  - `server-and-tests`: Server `tsc --noEmit`, `npm --prefix server run build`, and `npm test`.
- [x] Commit `docs/RULES_V8_SPEC.md` and `docs/RULES_V8_ROADMAP.md`.

---

## Phase 1 — Legacy Cleanup & Theme Parity

Remove Rules v7 leftovers before adding new v8 mechanics so changes stay small and testable.

1. **Delete legacy UI / copy:**
   - Remove `src/components/WhatWeKnowCard.tsx` and its references in `src/components/TodayTab.tsx`.
   - Remove stale *Secret Dares* / *Tide* copy and *Experience Stages* (`src/config/unlocks.ts`, `src/config/gameSetup.ts`, `src/components/LobbyView.tsx`).
   - Remove leftover morning timestamp picker from lobby/setup clock UI.
2. **Collapse preset & theme divergence:**
   - Update `server/src/setupRules.ts` and `src/config/gameSetup.ts` to expose only `classic`, `tactical`, and `cutthroat` (drop `"standard"` → Tactical fallback).
   - Remove *Black Flag*'s divergent *Helm* / broken *Mutinous Whispers* twist (`src/config/themes.ts`, `src/config/events.ts`, `server/src/engine.ts`) so all three themes are 100% cosmetic.
3. **Restrict Bot Sandbox to Host / Game Setup:**
   - Audit `src/components/BotSandboxLauncher.tsx` and `src/components/BotSandboxBar.tsx` to ensure the sandbox is never surfaced inside an active live match.
4. **Drop free clean-mission perks & Danger reductions:**
   - Remove free random Night Shields on clean missions and clean-mission Danger deductions in `server/src/game/missions.ts` and `server/src/engine.ts`.

---

## Phase 2 — Engine Refactor (`server/src/engine.ts`)

Break the monolithic ~1,470-line `server/src/engine.ts` phase-transition logic into modular per-phase handlers under `server/src/game/`:

- Day / Mission transition handler (overnight news, Shortlist publish, Mission Lead swap).
- Evening / Vote transition handler (mission resolution, Blurry Intel generation, banishment vote).
- Night transition handler (ballot flip reveal, tool resolution, Shortlist & Bullet resolution, Danger reload).
- Keep `src/services/demo/` (`demoGame.ts`, `bots.ts`, `memoryDb.ts`) aligned with the refactored contract and verify existing tests stay green before changing rules math.

---

## Phase 3 — Scaling, Shortlist, Bullets & Danger Reload

1. **Update scaling tables:**
   - Sync `server/src/scaling.ts` and `src/config/scaling.ts` to the Rules v8 4–30p table (traitors, planned days, default squads, starting bullets, max/night, fail Δ / cap, passive night Δ).
   - Keep `tests/scaling-parity.test.ts` passing.
2. **Implement Shortlist & Bullet economy:**
   - Night 1: no Bullets; Traitors nominate public Shortlist (3 living, or 2 when ≤5 remain; may include 1 Traitor as cover).
   - Nights 2+: spend 1 Bullet on a Shortlisted player (blocked by Shield, still spent) + refresh Shortlist, OR hold fire and refresh Shortlist.
   - Danger = 100%: +1 Shield-Piercing Bullet and reset Danger to 40% (or unblocked Final Vote / tiebreak edge if no Nights remain).
3. **Day 1 Majority Rule & Days 2+ Plurality:**
   - Day 1 requires strict `>50%` majority of living players; otherwise no banishment, 0% Danger added, and all ballots revealed.
   - Days 2+: plurality banishes; tie banishes nobody and adds `+5%` Danger.
4. **Re-run 4–30p bot simulations:**
   - Tune against target benchmarks (bot sims ~50–60% Traitor wins across all sizes).

---

## Phase 4 — Social Dilemmas, Blurry Intel & Earned 4-Tool Kit

1. **Expand Dilemma Pool to 12–14:**
   - Keep the 8 Tactical Dilemmas in `server/src/dilemmaMissions.ts` and add 4–6 Social Dilemmas (Day 0 Q+As, rotating Two Truths, group consensus prompts) on the same team-vs-greed chassis.
   - Retire skill puzzles (Wordle, ciphers, Connections) from defaults.
2. **Guaranteed Private Blurry Intel guardrails:**
   - Every passing squad receives 1 private Blurry Intel clue (shared with Traitors on the squad).
   - Prevent back-to-back overlapping 3-name pools that trivially intersect to one suspect.
3. **Replace fixed starting specialists with the 4-Tool Kit:**
   - Night Shield (Classic+), Extra Ballot (Classic+), The Audit (Tactical+), The Ledger (Tactical+).
   - Enforce max 1 investigative tool held at a time; all tools 1-use and earned via greedy choices, Watchtower calls, or Cutthroat Black Market Auction.

---

## Phase 5 — Hybrid Endgame, Phase-Entry Pop-ups & Stealth Polish

1. **Hybrid Endgame (Final Day):**
   - ≤5 survivors (or 1 Traitor left): 2-Step Fire Pit (standard Final Evening banishment with 1-hour tie runoff → Trust the Room / Final Suspect if ≥3 remain).
   - 6+ survivors (or 2+ Traitors left): The Final Dossier (sealed vote naming `N` living Traitors; simultaneous arrest).
2. **One-time phase-entry pop-ups & Just-in-Time UX:**
   - Persist seen flags per `${gameId}:d${day}:${phase}`.
   - Add 2-sentence first-time explainer cards (Shortlist, Reload, Endgame) and embed exact pass requirements + 1-line consequences inside every mission choice button (`src/components/DilemmaMissionRunner.tsx`, `src/components/PhaseTutorialCard.tsx`).
3. **Day 0 polish:**
   - 1–2 zero-recall prompts with 1-tap "Swap question", always showing Question + Answer when resurfaced.
   - Auto-rotate Two Truths & a Lie ~1 in 3–4 games (or host tick); end morning "Guess Who?" QotD after Day 2.
4. **Universal 4-tab bar, Cover ID & Backstage Detective Pass:**
   - Verify identical `Today`, `Roster`, `Records`, `Ledger` tabs for both sides and role-blind Cover ID behavior.
   - Verify eliminated players get 0 vote weight, Eliminated Chat, Ghost Detective streak, and locked-phase mission breakdowns.

---

## Verification Checklist (Every PR)

- `npm run lint`
- `npm run build` (without `server/node_modules`)
- `npm --prefix server exec -- tsc --noEmit`
- `npm --prefix server run build`
- `npm test`
- `npm run test:rules:emulator` (whenever `database.rules.json` or RTDB paths change)
