# Alibi: notes for AI assistants

Social-deduction PWA played alongside a WhatsApp group. Two sides: **Loyal** ("Allies") and **Hidden** ("Traitors"). Read this first; open big files by searching, not whole.

## Commands
- Tests: `npm test` (needs `npm --prefix server install` once). One file: `node --experimental-strip-types --test tests/<name>.test.ts`
- Typecheck: `npx tsc --noEmit` (app) and `cd server && npx tsc --noEmit` (server). The app tsconfig fails on unused imports/locals.
- Build (what Cloudflare runs): `npm run build`
- After editing `src/config/missions.ts`: `npm run gen:missions` (regenerates `server/src/missionCatalog.ts`; never edit that file by hand).

## Where things live
| Need | File |
|---|---|
| Game rules, phase changes, missions, votes, nights | `server/src/engine.ts` (search for the function; entry point `advanceGamePhaseServer`) |
| HTTP endpoints, host controls, seat/PIN handling | `server/src/index.ts` (search `app.post('/api/<name>'`) |
| Player-count table (Traitors, days, night mode, danger) | `server/src/scaling.ts`; client copy in `src/config/scaling.ts` must match |
| Dilemma (team-choice) missions | `server/src/dilemmaMissions.ts`, UI `src/components/DilemmaMissionRunner.tsx` |
| Scheduler tick | `server/src/tick.ts` |
| End screen, awards | `server/src/debrief.ts`, `src/components/DebriefView.tsx` |
| Host setup recommendations | `server/src/setupRules.ts`, `src/config/gameSetup.ts` |
| Client API (Firebase + REST + demo fallback) | `src/services/gameService.ts` |
| Offline demo engine | `src/services/localDemoEngine.ts` (a second copy of the rules; only touch it when a rule change must also work in the demo) |
| Types for game state | `src/types/game.ts` |
| Player-facing rule text | `src/services/gamePlan.ts`, `activeSettingsSummary.ts`, `playerNotices.ts`, `src/components/RulesDrawer.tsx` |
| Theme wording (mafia / traitors / pirates) | `src/config/themes.ts` |
| Database security | `database.rules.json` (deploy separately with firebase-tools) |
| Test helpers | `tests/helpers/fakeRtdb.ts` (in-memory DB); engine tests call `engine.setEngineDatabase(() => db)` |

## Rules that bite
- **Rules versions:** `CURRENT_RULES_VERSION` in `engine.ts` is stamped on each game when roles are dealt, and each game keeps the `config.scaling` it was dealt. Balance changes must check `rulesVersionOf(config)` or read `config.scaling`, so games in progress never change rules.
- **Secrets:** `secrets/{uid}` and `serverMeta` are private. Nothing shown to all players may depend on someone's side, or it gives them away.
- **Retired features** (design review): ghost hauntings, catch-up help/High Tide, secret tasks, whispers, Simple mode, results at dawn, two small teams, Ally temptation, stand-alone handoff. Their helpers return false; don't revive them.
- Player-facing wording: "Injured"/"Marked", never "Compromised"; "No vote", never "Abstain".
- `ARCHITECTURE.md` has the longer design notes; parts of it describe older rules (Morning/Reveal phases, Day-1 warning vote).
