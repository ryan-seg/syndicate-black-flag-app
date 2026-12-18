---
description: Keep live server engine and local bot sandbox behavior in sync.
globs:
  - "server/src/engine*"
  - "src/services/localDemoEngine.ts"
---

# Live Engine ↔ Bot Sandbox Parity Rules

## Keep Behavior Synchronized
- `src/services/localDemoEngine.ts` is the offline client-side mirror of `server/src/engine.ts`.
- Whenever you change phase transitions, mission scoring/rewards, vote/runoff logic, night/dawn resolution, win conditions, or feature flags in `server/src/engine.ts`, apply the matching change in `src/services/localDemoEngine.ts` (or document explicitly in the PR if a feature is server-only).

## Shared / Mirrored Tables
- Do not hardcode divergent scaling, simple-mode, or setup constants in either engine:
  - Scaling: `server/src/scaling.ts` ↔ `src/config/scaling.ts` (`tests/scaling-parity.test.ts`).
  - Simple mode: `server/src/simpleMode.ts` ↔ `src/services/simpleMode.ts`.
  - Setup rules: `server/src/setupRules.ts` (imported by `src/config/gameSetup.ts`).
  - Mission catalog: edit `src/config/missions.ts` and run `npm run gen:missions`.

## Verification
- Run both the relevant engine test and `node --experimental-strip-types --test tests/bot-sandbox.test.ts | tail -n 40` after mechanics changes.
