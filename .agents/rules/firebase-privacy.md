---
description: Enforce Firebase RTDB privacy boundaries and role-blind push alerts.
globs:
  - "server/src/**"
  - "database.rules.json"
---

# Firebase Privacy & Role-Blind Push Rules

## Strict RTDB Separation
- `games/{gid}/public/` is readable by all game participants. **Never** write private roles, faction alignment, covert marks/targets, power results, private clues, or raw vote/mission/night payloads here.
- `games/{gid}/secrets/{uid}/` is strictly owner-readable (`auth.uid == $uid`). Store faction, role, private clues, power results, perks, and personal notices here only.
- `games/{gid}/submissions/day_{day}/{type}/{uid}` holds player inputs (intake, mission, draft, vote, night, auction, gossip). Keep submissions isolated from `public/`; expose only boolean participation status via `public/checkIns` (`/api/syncSubmissionFlag`).
- `games/{gid}/covert/` is restricted to hidden-faction players; `games/{gid}/serverMeta/` is server-only.

## Role-Blind Push Notifications (`server/src/push.ts`)
- All push alerts (`phaseMessage`, `deadlineNudge`) must be **role-blind and stealth**.
- Never mention faction/role names, covert chat activity, Danger Meter spikes, night targets/marks, or early auto-advance triggers in notification titles or bodies.
- Send uniform phase copy so lock-screen previews cannot betray a player's role.

## Verification
- Any new RTDB path or write must match `database.rules.json` least-privilege rules.
- Run `node --experimental-strip-types --test tests/security-rules.test.ts | tail -n 40` (and `tests/push.test.ts` for push changes) before opening a PR.
