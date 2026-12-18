# Syndicate: Black Flag — Agent Guide

## Tech Stack & Layout
- **Frontend (`src/`):** React 18, TypeScript, Vite, Tailwind CSS, Firebase RTDB client.
- **Backend (`server/src/`):** Express, TypeScript, Firebase Admin SDK, `web-push` (VAPID).
- **Tests (`tests/`):** Node built-in test runner (`node --experimental-strip-types --test`) + RTDB rules tests (`tests/rules/`).

## Key File Map
- `server/src/engine.ts` — Authoritative phase machine (`advanceGamePhaseServer`, `rewindGamePhaseServer`), scoring, votes, night/dawn resolution, win checks.
- `server/src/index.ts` — Express HTTP API (lobby, organiser, push, seat/PIN recovery, admin routes) and tick loop wiring.
- `server/src/tick.ts` — Pure tick scheduler logic (`readTickView`, `decideTick`, `graceExtension`, `expectedActors`).
- `server/src/push.ts` — Web Push subscription store and role-blind phase/deadline nudge alerts.
- `server/src/scaling.ts` — Player-count scaling table (`computeServerScaling`, `computeActiveSquads`, `getNightKillLimit`).
- `server/src/setupRules.ts` — Presets, experience recommendations, feature limits (`SETUP_RULES`, `enforceSetupLimits`, `resolveGameRules`).
- `server/src/dilemmaMissions.ts` — Dilemma mission catalog, safehouse layouts/hints, perk grants, `resolveDilemmaMission`.
- `server/src/debrief.ts` — Post-game `buildHiddenReveal`, `buildHighlights`, and `buildAwards`.
- `src/services/localDemoEngine.ts` — Offline client-side bot sandbox mirroring `server/src/engine.ts`.
- `src/components/TodayTab.tsx` — Active-phase screen (status, mission runner, voting, night actions, Cover ID masking).
- `src/components/OrganiserPanel.tsx` — Host/co-host controls (phase advance/rewind, pause, mission swap, settings, ready check).
- `src/components/GameSetupCard.tsx` — Lobby setup UI (presets, experience recommendations, feature toggles).
- `src/types/game.ts` — Shared domain types (`GameConfig`, `PublicGameState`, `PlayerSecret`, `GamePhase`, `DebriefData`).

## Quick Lookup Hints
- **Player submissions (vote / mission / night / intake / gossip / auction):** Written directly to RTDB `games/{gid}/submissions/day_{day}/{type}/{uid}` via `src/services/gameService.ts`, then flagged via `POST /api/syncSubmissionFlag` (`server/src/index.ts` ~L1835). Phase resolution runs in `server/src/engine.ts` (`advanceGamePhaseServer` ~L1238).
- **HTTP routes in `server/src/index.ts`:**
  - Lobby & lifecycle: `/api/createGame`, `/api/joinOpenGame`, `/api/leaveLobby`, `/api/readyCheck`, `/api/rematch*` (~L329–1660).
  - Organiser controls: `POST /api/organiser*` (~L634–1680).
  - Special actions: `/api/moleTaskDone`, `/api/ghostHaunt`, `/api/callOut`, `/api/submitDyingDeclaration`, `/api/useCounterIntel`, `/api/captainAssignSquads`, `/api/submitGhostPrediction` (~L1249–2320).
  - Push & seat/PIN: `/api/push/*` (~L1744–1795), `/api/*SeatTransfer`, `/api/setPlayerPin`, `/api/reclaimSeatByPin` (~L2010–2595).
  - Admin: `/api/admin/*` (~L2597–2841).
- **Frontend ↔ Backend Mirrors (keep in sync):**
  - `src/config/scaling.ts` ↔ `server/src/scaling.ts` (`tests/scaling-parity.test.ts`).
  - `src/services/simpleMode.ts` ↔ `server/src/simpleMode.ts` (`tests/clues-simple-mode.test.ts`).
  - `src/services/localDemoEngine.ts` ↔ `server/src/engine.ts` (`tests/bot-sandbox.test.ts`).
  - `src/config/missions.ts` → `server/src/missionCatalog.ts` (generated; run `npm run gen:missions`).
  - `src/config/gameSetup.ts` imports `server/src/setupRules.ts` directly.

## Exact Commands
```bash
# Typecheck (frontend)
npm run lint

# Frontend build
npm run build | tail -n 40

# Server build
npm --prefix server run build | tail -n 40

# Single test file (run targeted tests first)
node --experimental-strip-types --test tests/<file>.test.ts | tail -n 40

# Full test suite
npm test | tail -n 40

# Firebase RTDB security rules emulator tests
npm run test:rules:emulator | tail -n 40
```

## Workflow Rules
- **Never auto-merge PRs to `main`:** Always work on a branch and open a PR for human review.
- **Test & build order:** Run targeted test files first while iterating; run `npm run lint`, frontend build, and server build before opening a PR.
- **No blind duplication:** Before adding or editing pure game logic, check the mirror/shared files listed above.
- **Token-efficient discovery:** Use `rg` for routes, exports, and types rather than reading entire 1,000+ line files (`engine.ts`, `index.ts`, `localDemoEngine.ts`, `TodayTab.tsx`).
- **Scoped rules:** Follow `.agents/rules/` for Firebase privacy, stealth UI/themes, and bot-sandbox parity when touching matching files.
