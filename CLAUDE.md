# Alibi: notes for AI assistants

Social-deduction PWA played alongside a WhatsApp group. Two sides: **Loyal** ("Allies") and **Hidden** ("Traitors"). Read this first; open big files by searching, not whole.

## Commands
- Tests: `npm test` (needs `npm --prefix server install` once). One file: `node --experimental-strip-types --test tests/<name>.test.ts`
- Typecheck: `npx tsc --noEmit` (app) and `cd server && npx tsc --noEmit` (server). The app tsconfig fails on unused imports/locals.
- Engine files under `server/src/game/` import each other with `.ts` extensions (tests run them as ES modules); keep that, and import types with `type`.
- Build (what Cloudflare runs): `npm run build`
- After editing `src/config/missions.ts`: `npm run gen:missions` (regenerates `server/src/missionCatalog.ts`; never edit that file by hand).

## Where things live
| Need | File |
|---|---|
| Phase changes, dealing roles, mission results, votes, win checks | `server/src/engine.ts` (`advanceGamePhaseServer`; `runPhaseTransition` is one large function, search inside it) |
| Night attacks, marks, shields | `server/src/game/night.ts` |
| Mission answers, pay, pass/fail | `server/src/game/missions.ts` |
| Deadlines and time zones | `server/src/game/schedule.ts` |
| Rules version, notices, DB access, locks | `server/src/game/core.ts` |
| Back button, debrief, mission swaps | `server/src/game/rewind.ts`, `endGame.ts`, `missionAdmin.ts` |
| HTTP endpoints | `server/src/routes/<topic>.ts` (`lobby`, `host`, `endgame`, `player`, `seats`, `admin`); shared setup `server/src/http/common.ts`; search `'/api/<name>'` |
| Scheduler loop | `server/src/phaseTick.ts` (decisions in `server/src/tick.ts`) |
| Player-count table (Traitors, days, night mode, danger) | `server/src/scaling.ts`; client copy in `src/config/scaling.ts` must match |
| Rules v10 helpers (near miss, twists, runoff), prediction game | `server/src/game/rulesV10.ts`, `predictions.ts`; daily trust/suspect picks `reads.ts`; silencing in `shortlist.ts`; one-line vote reasons `voteReasons.ts` |
| Rules v11: morning reveals, night guess, longer Shortlist `rulesV11.ts`; team leader `teamLeader.ts`; private meetings `meetings.ts`; stand-ins `standIn.ts` + `routes/seats.ts` | `server/src/game/`, UI `src/components/TeamLeaderCard.tsx`, `MeetingCard.tsx`, `StandInForm.tsx` |
| Balance simulator (`npm run sim -- <sizes> <games> <preset>`) | `scripts/simulate-balance.ts` |
| One-vote finale, pleas, live time (`scaling.oneVoteFinale`) | `server/src/game/finalVote.ts`, UI `src/components/FinaleCards.tsx`; reveal order and timing `src/services/finaleReveal.ts` |
| Name wheel for public draws, Mystery Prize (`scaling.nameWheel`; never for secret rewards) | `server/src/game/wheel.ts`, `src/services/wheel.ts`, UI `src/components/NameWheel.tsx`, `WheelCard.tsx` |
| Mission wheel (`config.missionWheel`, display only) and the explanation card before each mission | options `v11MissionOptions` in `socialMissions.ts`; text `src/services/missionGuide.ts`, UI `src/components/MissionIntro.tsx` |
| Split Clues mission (pieces shared in WhatsApp) | `server/src/game/splitClues.ts`, UI `src/components/SplitClues.tsx` |
| The Chest mission and Spyglass (`scaling.chest`) | `server/src/game/chest.ts`, UI `src/components/ChestCards.tsx` |
| Hot Spot mission (`scaling.hotSpot`) | `server/src/game/hotSpot.ts`, UI `src/components/HotSpotCards.tsx` |
| Lighter Day 1 (`scaling.gentleStart`) | `dayOneLean` in `server/src/game/rulesV11.ts` |
| Evening results message and question for WhatsApp | `src/services/talkStarters.ts` |
| Dilemma (team-choice) missions | `server/src/dilemmaMissions.ts`, UI `src/components/DilemmaMissionRunner.tsx` |
| End screen, awards | `server/src/debrief.ts`, `src/components/DebriefView.tsx` |
| Host setup recommendations | `server/src/setupRules.ts`, `src/config/gameSetup.ts` |
| Client API (Firebase + REST + demo fallback) | `src/services/gameService.ts` |
| Offline demo | `src/services/demo/demoGame.ts`: runs the real server engine in the browser on an in-memory DB (`demo/memoryDb.ts`), bots in `demo/bots.ts`. Rule changes need no demo edits; new endpoints that write data need a matching demo method |
| Types for game state | `src/types/game.ts` |
| Player-facing rule text | `src/services/gamePlan.ts`, `activeSettingsSummary.ts`, `playerNotices.ts`, `src/components/RulesDrawer.tsx` |
| Theme wording (mafia / traitors / pirates) | `src/config/themes.ts` |
| Database security | `database.rules.json` (deploy separately with firebase-tools) |
| Test helpers | `tests/helpers/fakeRtdb.ts` (in-memory DB); engine tests call `engine.setEngineDatabase(() => db)`. Demo tests import `tests/helpers/browserStubs.ts`, then await `localDemoEngine.whenIdle()` after advancing |

## Rules that bite
- **Rules versions:** `CURRENT_RULES_VERSION` in `server/src/game/core.ts` is stamped on each game when roles are dealt, and each game keeps the `config.scaling` it was dealt. Balance changes must check `rulesVersionOf(config)` or read `config.scaling`, so games in progress never change rules.
- **Secrets:** `secrets/{uid}` and `serverMeta` are private. Nothing shown to all players may depend on someone's side, or it gives them away.
- **Secret Fire Pit (v10):** `public/firePitSecretUid` marks a banished player whose side must stay unknown until the debrief. Never end early, reveal or word anything differently by their side.
- **Morning reveals (v11):** between the vote and the morning, nothing public may depend on the banished player's side, and the game must not end early. Sides are published by `dawnSideReveals`.
- **Mission results:** the public summary plus the shown choices must never prove who sabotaged.
- **Retired features** (design review): ghost hauntings, catch-up help/High Tide, secret tasks, whispers, Simple mode, results at dawn, two small teams, Gold, the auction and the prize pot (v11). Their helpers return false; don't revive them. Ally temptation and the handoff mission were deleted.
- Special words (Night Shield, Blurry Intel, Tools, Shortlist…) are written as what they do, with the name in brackets: use `WORDS` in `src/services/plainWords.ts`.
- Player-facing wording: "Injured"/"Marked", never "Compromised"; "No vote", never "Abstain".
- `ARCHITECTURE.md` has the longer design notes.
