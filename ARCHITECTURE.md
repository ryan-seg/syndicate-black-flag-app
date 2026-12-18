# Alibi — Architecture Overview

Alibi is a hybrid social-deduction Progressive Web App (PWA) designed to run alongside a WhatsApp group chat. Discussion happens in WhatsApp; secret roles, daily missions, blind voting, night actions, and the economy run inside the Alibi app.

---

## 1. High-Level Topology

```
┌─────────────────────────┐       HTTPS / REST       ┌──────────────────────────┐
│  React + Vite + TS PWA  │ ───────────────────────▶ │  Express + TS API Server │
│  (Cloudflare Pages)     │                          │  (Docker on Oracle VM)   │
│  play-alibi.pages.dev   │                          │  play-alibi.duckdns.org  │
└────────────┬────────────┘                          └────────────┬─────────────┘
             │                                                    │
             │ Firebase Auth (Anonymous)                          │ Firebase Admin SDK
             │ + RTDB Real-time Listeners                         │ (Authoritative Writes)
             ▼                                                    ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│                         Firebase Realtime Database                            │
│  games/$gameId/{ config, public, secrets/$uid, covert, eliminatedChat,        │
│                  submissions, invites, organisers, serverMeta, debrief }        │
│  roomCodes/$threeWordCode -> $gameId                                          │
└───────────────────────────────────────────────────────────────────────────────┘
```

- **Frontend (`src/`)**: React 18, TypeScript, Tailwind CSS, Vite. Hosted on Cloudflare Pages (`play-alibi.pages.dev`). Supports both **Live Mode** (Firebase + backend API) and **Local Demo Mode** (the real server engine running in the browser on an in-memory database, `src/services/demo/`).
- **Backend (`server/src/`)**: Express + TypeScript running in Docker (`node:22-alpine`), executing an in-process 60-second phase scheduler (`runPhaseTick`) and all authoritative game mutations via Firebase Admin SDK.
- **Database (`database.rules.json`)**: Firebase Realtime Database with strict per-UID isolation for `secrets/$uid`, `submissions/*/*/$uid`, `covert`, `eliminatedChat`, `organisers/$uid`, and `serverMeta`.

---

## 2. Directory Structure

| Path | Purpose |
|---|---|
| `src/App.tsx` | Top-level game shell, routing (`?game=`, `?join=`, `?rejoin=1`), stealth notification triggers, Cover ID toggle |
| `src/components/` | UI views: `LobbyView`, `JoinGameView`, `Day0IntakeView`, `TodayTab`, `RosterTab`, `RecordsTab`, `BackroomTab`, `OrganiserPanel`, `AdminPanel`, `PhaseTutorialCard`, `SelfieCropModal`, `HeaderBar`, `BottomNav` |
| `src/services/gameService.ts` | Unified client API wrapping Firebase RTDB listeners, backend REST calls, and `localDemoEngine` fallback |
| `src/services/demo/demoGame.ts` | Offline demo and bot sandbox: the server engine (`server/src/engine.ts`) on an in-memory DB (`demo/memoryDb.ts`), with bots (`demo/bots.ts`) |
| `src/services/avatarFilter.ts` | Client-side selfie cropping, thematic stylisation (halftone/sepia), and size-capped JPEG encoding |
| `src/services/notifications.ts` | Role-blind alert wording and in-page fallback alerts (used only when server push is unavailable) |
| `src/services/pushRegistration.ts` | Registers the phone with the API server for Web Push |
| `server/src/push.ts` | Server-sent Web Push: phase alerts after each phase change, one deadline reminder per phase from the scheduler tick; subscriptions in `pushSubscriptions/{gameId}/{uid}` (server-only) |
| `src/config/themes.ts` | Theme copy & Day 0 prompt decks (`mafia` / The Syndicate, `traitors` / The Castle, `pirates` / Black Flag) |
| `src/config/missions.ts` | 20+ missions per theme across `SOCIAL`, `PUZZLE`, and `STRATEGY` buckets |
| `server/src/index.ts` | Server entry point: loads the routes, error handler, start-up backfill |
| `server/src/http/common.ts` | Express app, CORS, auth, rate limits, PIN and room-code helpers |
| `server/src/routes/` | Endpoints by topic: `lobby`, `host` (host/co-host controls), `endgame` (play again, Hall of Fame), `player`, `seats` (seat transfer, PINs, reclaim), `admin` |
| `server/src/phaseTick.ts` | The 60-second scheduler loop |
| `server/src/engine.ts` | Engine entry points: dealing roles, `advanceGamePhaseServer` (one large `runPhaseTransition`), win checks. Re-exports `game/` |
| `server/src/game/` | The rest of the rules: `core` (database access, locks, rules versions, notices), `schedule`, `missions`, `night`, `rewind`, `endGame`, `missionAdmin` |
| `server/src/scaling.ts` | Dynamic scaling for 4–30 players (faction counts, specialist counts, squad sizes, target days) |
| `server/src/missionCatalog.ts` | **Generated** from `src/config/missions.ts` by `npm run gen:missions`: mission pool, categories, payouts and puzzle answers for the server. A test fails if it is stale. |
| `server/src/tick.ts` | Scheduler decisions; the tick reads the `activeGames` index and a few fields per game instead of the whole `games` tree |
| `public/` | PWA manifest (`manifest.webmanifest`), service worker (`sw.js`), and app icons |
| `tests/` | Node `--experimental-strip-types` test suite (`scaling`, `security-rules`, `simulation`, `v2`, `engine` — the server engine against an in-memory RTDB fake in `tests/helpers/fakeRtdb.ts`; `demo-engine` plays whole bot games through the offline demo) |

---

## 3. Game Phase Lifecycle & Host-Timezone Scheduling

```
LOBBY ──▶ DAY_0 ──▶ MIDDAY ──▶ EVENING ──▶ NIGHT ──▶ (next MIDDAY or FINALE) ──▶ DEBRIEF
(Games dealt before the design review also have MORNING and REVEAL phases.)
```

- **Host-Local Scheduling (`computeNextScheduledTimeMs`)**: When creating or updating a game in `LobbyView`, the client captures the host's IANA timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) and UTC offset, along with configured `morning`, `midday`, `evening`, and `night` times.
- The server (`server/src/engine.ts`) computes every phase's `phaseEndsAt` in the host's local timezone (DST-aware via `Intl.DateTimeFormat`), rather than using fixed hour offsets.
- **Rules versions**: each game stores `config/rulesVersion` when roles are dealt (`CURRENT_RULES_VERSION` in `server/src/game/core.ts`) and keeps the `config.scaling` it was dealt. Balance changes check one of these, so deploying never changes the rules of a game people are already playing. The version history is in the comment above `CURRENT_RULES_VERSION`.
- **Organiser Back button**: before every transition the engine pushes a snapshot of the state that transition can change (public state minus avatars, secrets, danger/sabotage bookkeeping, ghost ballots, the day's ballots) onto `serverMeta/rewindStack` (last 6). Back restores the latest snapshot exactly, keeping organiser-side changes (pause, co-hosts) and device fields (avatars, PINs). Roles become final when Day 1 starts (`serverMeta/rolesFinal`) and are never re-dealt. Back refuses if players changed seats since the snapshot.
- **Day 0 Delay Protection**: `DAY_0` is excluded from `earlyAutoAdvance` so it never ends early when all players submit. Organisers can extend Day 0 to the next morning (`delayToTomorrowMorning`) and view which players have not yet submitted.

---

## 4. Security, Privacy & Stealth Design

1. **RTDB Isolation (`database.rules.json`)**:
   - Clients can only read `secrets/${auth.uid}` and `submissions/*/*/${auth.uid}`.
   - `serverMeta` (PIN hashes, attempt counters, delayed sabotage state) and `invites` are completely unreadable/unwritable by clients (`".read": false, ".write": false`).
   - `covert` is readable only by `ACTIVE`/`COMPROMISED` players whose `secrets/$uid/faction === 'HIDDEN'`.
   - Submissions are typed (`intake`, `mission`, `vote`, `night`, `auction`, `gossip`), accepted only for the current day and in the phase that uses them, and validated: ballots and night targets must be living players (not yourself), only Hidden players can flag sabotage, bids can't exceed your cash, text fields are length-capped and unknown fields are rejected. Both chats are append-only. The server re-checks targets anyway.
   - On anonymous-ballot days (Blackout / Fog / Candlelit) the public vote record names no voters; the real ballots stay in `serverMeta/ballots`.
2. **Blind Organiser & Co-Hosts**:
   - Hosts and promoted Co-Hosts (`organisers/$uid` + `public/coHostUids/$uid`) can manage the clock, swap/reset missions, and advance phases without seeing secret roles or votes.
3. **Brute-Force Protection**:
   - **3-Word Game Codes (`/api/lookupGame/:codeOrId`)**: Sliding-window IP rate limit (12 failed lookups per 15 minutes → HTTP `429`).
   - **4-Digit Player PINs (`/api/reclaimSeatByPin`)**: Salted `sha256` verification, trivial-PIN blocklist, per-seat 4-attempt 15-minute lockout, plus per-IP sliding-window rate limit (12 failures / 15 minutes). A seat without a PIN can never be reclaimed by name; it moves only via a seat-transfer link, or during the 30-minute window opened by an admin PIN reset (`serverMeta/pinResetAllowedUntil`).
4. **Lock-Screen Stealth**:
   - Push notifications use identical, role-blind copy for all players; covert chat never triggers OS push notifications and hides its unread dot when **Cover ID** mode is active.

---

## 5. Development & Verification

- **Run unit, simulation & server-engine tests** (the engine tests load `server/src/engine.ts`, so install the server's dependencies once first):
  ```bash
  npm --prefix server install
  npm test
  ```
- **Run the database-rules tests** against the RTDB emulator (needs Java; downloads the emulator on first run):
  ```bash
  npm run test:rules:emulator
  ```
- **After changing `src/config/missions.ts`**, regenerate the server's copy: `npm run gen:missions`.
- **After changing `database.rules.json`**, deploy it: `firebase deploy --only database`.
- **Phase changes are serialised**: every advance/rewind holds an in-process lock plus an RTDB lease at `games/$gameId/serverMeta/phaseLock`, and callers pass the phase they observed (`expectedPhase`/`expectedDay`) so double clicks or racing ticks are no-ops. Run a single API server instance; there is no separate Cloud Functions scheduler any more.
- **Frontend build (Cloudflare Pages)**:
  ```bash
  npm run build
  ```
- **Backend rebuild & deploy (Oracle VM)**:
  ```bash
  cd /opt/syndicate && git pull origin main && cd server && docker compose up -d --build
  ```
