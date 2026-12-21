# Alibi — Design Spec (Rules v8)

Consolidated specification from Rounds 1–4.

---

## 1. Identity, Presets & Day 0

- **Design Target:** Built first for a 6–12 player mixed friend, family, or coworker WhatsApp group (30-second mobile inputs, zero homework, clear stakes), scaling cleanly from 4–30 players with opt-in depth.
- **100% Cosmetic Themes:** *The Castle*, *The Syndicate*, and *Black Flag* share identical rules. Themes change only colours, artwork, faction names, and flavour copy.
- **Host Setup (3 Decisions Only):** Retire Experience Stages, legacy preset names, and individual feature toggles. A host chooses:
  1. **Theme / Tone**
  2. **Preset** (with a dynamic player-count preview)
  3. **3-Phase Clock** (plus the 6–7p Watchtower toggle)
  All gameplay rules lock permanently when Day 1 begins; only clock controls (Pause, Move on early, Busy Today, and a 5-minute spoiler-safe accidental-advance undo) stay live mid-game.
- **Host-Only Bot Sandbox:** Available strictly on the Game Setup / Host screen (never surfaced inside an active live match).

### Preset Matrix

| Feature | Classic (4–30p) | Tactical (7–30p) | Cutthroat (8–30p) |
|---|---|---|---|
| Core Loop, Shortlist, Bullets & 12–14 Dilemmas | On | On | On |
| Earned Tools (max 1 investigative tool held) | Shield, Extra Ballot | Shield, Extra Ballot, Audit, Ledger | All 4 via Gold & Black Market Auction |
| Observers & Watchtower Stakes | 4–6p (+ 7p opt.) | 7p Watchtower opt. | — |
| Daily Mission Lead (swaps 2 players across squads) | Off | On (8p+) | On |
| Blind Eliminations (final 2 days) | Off | Off | On |
| 1-Day Readable Twists (e.g., Open Ballot, Double Stakes) | Off | Off | 1–2 per match |
| Mid-Game Recruitment / Third-Party Wildcard | Off | Off | Off (Pure Alliances) |

### 30-Second Day 0

- Name, optional selfie, 4-digit PIN, role preference, and 1–2 zero-recall prompts (current habits, right-now snapshots, instant tastes) with a 1-tap **"Swap question"** button.
- Always display **Question + Answer** when resurfaced.
- **Two Truths & a Lie** rotates in automatically roughly 1 in every 3–4 games (or via host tick).
- Morning **"Guess Who?"** QotD cards end after Day 2.

---

## 2. Daily Loop, Missions, Shortlist & Tools

### Strict 3-Phase Day

Delete the leftover morning timestamp and deliver overnight news and vote reveals via quick one-time phase-entry pop-ups (seen flags persisted per `${gameId}:d${day}:${phase}`).

- **Day — Mission:** Overnight news + public Shortlist, WhatsApp Dispatch card, Mission Lead swap (if active), and 1-tap Dilemma Mission choice.
- **Evening — Vote:** Mission Pass/Fail, "Who Picked What", private Blurry Intel for passing squads, WhatsApp debate, and blind Banishment Vote.
  - **Day 1 Majority Rule:** Banishment requires a strict >50% majority of living players. If nobody hits majority, no one is banished and 0% Danger is added; every ballot is revealed afterwards to fuel Day 2.
  - **Days 2+:** Plurality banishes. A tie banishes nobody and adds +5% Danger.
- **Night:** Auto-opening Ballot Flip Reveal, neutral suspicion check-in (identical for both factions), earned Tool actions / Auction bids, and Traitor Shortlist & Bullet actions.
- **Early Advance:** Daytime phases early-advance 5–15 minutes (random jitter) after all eligible players lock in (excluding Busy Today and surrendered votes); Night always waits until morning.

### Missions, Clues & Uniform Danger

- **12–14 Dilemma + Social Dilemma Pool:** Keep the 8 Tactical Dilemmas and add 4–6 lighter Social Dilemmas (using Day 0 Q+As, rotating Two Truths, and group consensus prompts) built on the exact same team-vs-greed chassis. Retire skill puzzles (Wordle, ciphers, Connections) from defaults.
- **Uniform Fail + Ratchet Up Only:** Honest failures and Traitor sabotage add identical Danger; clean missions never lower Danger.
- **Earned Perks Only:** Remove free random Night Shields on clean missions. Perks/Gold come strictly from greedy mission choices, accurate Watchtower calls (4–7p Observers also vote on tomorrow's Squad Draft), or the Cutthroat Black Market Auction.
- **Guaranteed Private Blurry Intel on Pass (Monitor in Playtests):** Every passing squad gets private Blurry Intel. Guardrails:
  - Traitors on the squad see the same clue.
  - Cap at 1 clue per passing squad.
  - Prevent back-to-back overlapping 3-name pools that trivially intersect to one suspect.

### The Shortlist, Bullets & Danger Reload

- **Night 1 (All Sizes):** No Bullets fired. Traitors privately nominate a public Shortlist of 3 living players (2 when ≤5 players remain), and may include 1 Traitor as cover.
- **Nights 2+:** Traitors either fire 1 Bullet to eliminate a player currently on the Shortlist (blocked if shielded; Bullet is still spent) and nominate a fresh Shortlist, or hold fire and refresh the Shortlist.
- **Danger = 100% (Reload & Reset):** Grants Traitors +1 Shield-Piercing Bullet and resets Danger to 40%. If Danger hits 100% on the Final Day (no Nights remaining), Traitors gain an unblocked Final Vote / tiebreak edge so final-day missions still matter.

### Earned 4-Tool Kit (Replaces Fixed Starting Specialists)

All tools are 1-use, and players may hold at most 1 investigative tool at a time:

- **Night Shield** *(Classic+)* — Blocks a standard Bullet aimed at you tonight (pierced by Danger-reloaded Bullets).
- **Extra Ballot** *(Classic+)* — Secretly adds +1 vote to your Evening pick.
- **The Audit** *(Tactical+)* — Pick 2 living players overnight to learn `SAME SIDE` or `DIFFERENT SIDES`.
- **The Ledger** *(Tactical+)* — Inspect 1 player's last private ballot or 1 squad's exact Traitor count (`0`, `1`, `2+`).

---

## 3. Scaling (4–30 Players) & Hybrid Endgame

| Players | Traitors | Planned Days | Default Squads | Starting Bullets | Max / Night | Fail Δ / Cap | Passive Night Δ |
|---|---|---|---|---|---|---|---|
| 4 | 1 | 3 | 1 (3 + 1 Obs) | 0 (+1 via Danger) | 1 | +40% / 40% | +10% |
| 5 | 1 | 3 | 1 (3 + 2 Obs) | 1 | 1 | +40% / 40% | +10% |
| 6 | 1 | 4 | 1 (Watchtower; opt. 2) | 1 | 1 | +30% / 30% | +5% |
| 7 | 2 | 4 | 2 (opt. 1 Watchtower) | 1 | 1 | +16% / 30% | +5% |
| 8–9 | 2 | 5 | 2 | 2 | 1 | +12% / 24% | +5% |
| 10–12 | 2–3 | 5 | 2–3 | 3 | 1 | +12% / 24% | +4% |
| 13–16 | 3 | 6 | 3 | 4 | 1 | +9% / 18% | +4% |
| 17–23 | 3–4 | 7 | 4 | 5–6 | 2 (from N3) | +6% / 15% | +3% |
| 24–30 | 4–5 | 8 | 5–6 | 7–8 | 2 (from N3) | +4% / 12% | +2% |

- **Target balance benchmarks:** 40–45% Traitor wins in real human play (~50–60% in bot sims across all sizes).

### Hybrid Endgame (Final Day)

- **≤5 Survivors (or 1 Traitor left) → 2-Step Fire Pit:** One standard Final Evening Banishment (with 1-hour tie runoff). If ≥3 players remain afterwards, one final vote lets survivors choose **Trust the Room** or name **1 Final Suspect** (>50% Trust reveals roles immediately; otherwise top suspect is banished and roles reveal).
- **6+ Survivors (or 2+ Traitors left) → The Final Dossier:** One sealed Evening vote where every survivor names exactly `N` suspects (`N` = living Traitors). The top `N` named players are arrested simultaneously—catch every Traitor for an Ally win; miss even one and Traitors win.

---

## 4. UI, Stealth & Ghosts

- **Universal 4-Tab Bar (`Today`, `Roster`, `Records`, `Ledger`):** Identical tab bar for both sides. Allies use `Ledger` for Private Suspect Notes + My Active Tools; Traitors also see Covert Chat when Cover ID is off.
- **Universal Cover ID:** Framed on Day 0 as a privacy mask for all players. Hides Traitor UI, covert dots, and private tools while keeping role-blind Blurry Intel visible and displaying safe decoy states where needed. Zero role-dependent status badges on shared screens.
- **Just-in-Time UX:** Never dump rules on Day 0. Show a 2-sentence explainer card the first time a player hits a phase or new event (Shortlist, Reload, Endgame), and embed exact pass requirements plus 1-line consequences inside every mission choice button.
- **Backstage Detective Pass (Eliminated Players):** 0 vote weight, Eliminated Chat, daily Ghost Detective suspect streak toward a Debrief award, and a spectator view of mission choice breakdowns once each phase locks.
