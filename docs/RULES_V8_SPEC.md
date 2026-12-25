# Alibi — Design Spec (Rules v8.1, updated for v9, v10 and v11)

**Rules v11 (23 December 2026)** changes these parts of the spec. Games already dealt keep their rules. Where v11 differs from anything below, v11 wins. `GAME_BREAKDOWN.md` describes the whole game.

- **No Danger meter at 4-7 players:** a day with a failed mission adds one name to that night's Shortlist (`scaling.failShortlistExtra`), always leaving someone off it.
- **Team leader:** named when the vote opens, picks the next day's first team in public, random if they don't. Replaces the draft and Mission Lead. Nobody leads twice until everyone has.
- **Private meetings:** one per player per day while the mission or vote is open (4p 1 pair, 5-7p 2, 8-10p 3, 11+ 4). Requests are private; accepted meetings are public.
- **Split Clues:** once a game with 4-12 left. Day 1 for 4-7 players, Day 3 for 8+.
- **The Chest** (`scaling.chest`, `game/chest.ts`): everyone adds one of three private cards and claims what it was. In a third of 4-7 player games it is on Day 3 (`scaling.chestDay`, drawn at the deal; another third get Hot Spot) and Day 4 becomes a team mission; otherwise it joins the later whole-group draw. Only the claims, the target and pass/fail are public. A pass gives one random player who added a card the Spyglass. It never counts as a near miss, because that would reveal the total.
- **Hot Spot** (`scaling.hotSpot`, `game/hotSpot.ts`): the wheel picks one player, a private 50/50 card tells them to answer truthfully or bluff, and the rest call it. At least half the calls must be right. Card and calls are public afterwards; the card ignores sides. Day 3 when `scaling.hotSpotDay` is set, otherwise in the later whole-group draw.
- **Light Day 1** (`scaling.gentleStart`, `dayOneLean` in `game/rulesV11.ts`): trust picks and private meetings open on Day 2, and an Extra Ballot won on Day 1 is kept for Day 2. One meeting a day with 5 or fewer left. The team leader is still named on Day 1.
- **Reveals:** votes unlock at the deadline even if everyone is in. The banished side is published in the morning, and the game never ends before that.
- **Ties (Day 2+):** a one-hour revote between the tied players, once. Still tied: nobody goes.
- **Night guess:** Allies guess the first Shortlist (Night 1) or who gets hit. Award only.
- **Stand-ins:** after two missed votes in a row the host can hand over the seat with a one-time link.
- **Cutthroat:** no Gold, auction or prize pot. Tools are earned directly.
- **Finale (`scaling.oneVoteFinale`, `game/finalVote.ts`):** one vote at every size. Everyone names as many suspects as there are Traitors left; the most-named go together (spare places: none below 12 players, 2 at 12–18, 1 at 19+, never past half the room). A tie for the last places gets a one-hour revote, then a random draw. Extra Ballots don't count. One-line pleas appear together an hour before the close. The host can set the closing time. Sides are revealed in step on every phone, ordered by votes. v11 games dealt before this keep the Fire Pit and Final Dossier.
- **Name wheel** (`scaling.nameWheel`, `game/wheel.ts`): the server makes each public draw and records it in `history/days/{day}/spins`, and every phone replays the same spin. Used for the team leader, team places the leader left empty, a finale revote that ties again, and the **Mystery Prize**: when Split Clues is solved, one player still in, drawn from everyone, wins a Night Shield or an Extra Ballot. The winner is public; the prize is private. A Shield won on Day 1 lasts until Night 2. This replaces the secret reward for one right answer. Secret rewards never use the wheel.
- **Short Straw** (`scaling.retunedMissions`): needs one point per player. A Traitor's skim adds 0 and shows as Steady, or as Pocket a Ticket when Steady would make the shown choices add up to a pass.
- **The Courier** (`scaling.retunedMissions`): any Traitor can sink the delivery, elected or not. It shows as Back the Squad, and a failure never says why.

**Rules v10 (22 December 2026)** changes these parts of the spec. Games already dealt keep their rules. Where v10 differs from anything below, v10 wins, including the size table in section 4.

- **Secret Fire Pit:** the first banished player's side stays secret, and with 3+ left the second vote always happens. Trusting needs more than half of the votes cast; missed ballots don't count. If every Traitor is gone, trusting wins and banishing an Ally loses. If one is left, the room must catch them.
- **Silencing (4–11 players):** a first normal hit costs the target their next evening vote; a second hit, or a Shield-Piercing Bullet, eliminates. Traitors can silence one of their own once as a bluff, so a silenced player is not proven innocent. Everyone votes in the finale. At 12+ a hit still eliminates (`config.scaling.silencing`).
- **Trust and suspect:** each day everyone still in names one player they trust and one they suspect. Picks are private (`secrets/{uid}/reads`) until the vote opens, then all appear together and stay up beside the ballots.
- **Split Clues mission (4–12 players left):** a one-in-three draw on Days 2, 3 and 6, at most once a game. Everyone privately holds one piece of an answer (where and when, plus what from 9 players) and the room compares pieces in WhatsApp. At least 60% of the answers locked in must be right. Where three or more hold the same kind of piece, one piece may be wrong through nobody's fault, so a clash is not proof of a lie. Traitors also see the whole answer. If the room fails, the answer stays sealed. A random player who was right wins a Night Shield. Only games dealt with `config.scaling.splitClues` get it (`server/src/game/splitClues.ts`).
- **Vote reasons:** an evening vote can carry one line (100 characters) on why. Private (`secrets/{uid}/voteReasons`) until the reveal, then shown beside the ballot. Only published if it was written for the vote finally cast, and never on anonymous-ballot days (`server/src/game/voteReasons.ts`).
- **Default timetable for new games:** mission 07:30-17:00, vote 17:00-21:00, night 21:00-07:30.
- **No Specialists:** nobody is dealt a power. Tools are earned in missions.
- **Clean day:** if every mission passes, Danger doesn't rise that night. A failed mission costs half if the team was one choice short, whoever caused it. Dragnet and Safe Harbour failures always cost the full amount.
- **Dragnet reward:** one random player whose tag landed on a Traitor privately wins an Audit or Ledger.
- **Twists (Cutthroat):** 6+ planned days draw a runoff (helps Allies) and an anonymous ballot (helps Traitors) on two random days. Games of 5 days or fewer draw one double-stakes day. Every size that allows Cutthroat now plans 6+ days, so new games always get the pair.
- **Predictions:** players who are out call each day's mission results (1 point) and vote (2 points). Standings are visible only to players who are out, and the best score wins The Oracle.
- **Final Dossier:** arrests the living Traitors plus the size's spare arrests, up to half the room.
- **Size table:** `server/src/scaling.ts` is the source of truth. Tuned with `npm run sim`, whose bots follow clues but don't argue or bluff.

**Rules v9 (22 December 2026)** changes these parts of the spec. Games dealt under v8 keep their rules.

- **6–7 players:** 2 squads of 3 by default (1 Observer at 7). 1 squad + Watchtower is a host option.
- **6 players:** 3 starting Bullets, and passing squads get no Blurry Intel on Day 1.
- **Small-table clues:** with 1 Traitor left among 7 or fewer, clues name everyone but one player (5 at most) from the whole table, so they never reveal which squad the Traitor is in.
- **Watchtower prize:** each day there is a 50% chance that one right caller wins an Extra Ballot (Gold only where there is an auction).
- **11 players:** 2 squads, with 10-player danger numbers.
- **12–18 players:** 7 days. At 12+, the Final Dossier arrests 3 when 2 Traitors are left.
- **Cutthroat:** 1 twist in 5-day games and 2 in longer ones; blind eliminations on the final 2 days only.
- **Night check-in:** Traitors choose to fire or hold, then name the next Shortlist. Everyone sees the Shortlist. Anyone holding an Audit or Ledger uses it here.
- **Cutthroat auction:** sells all 4 Tools. A player can hold 1 investigative Tool at a time. Mission Gold is worth 25 per point.
- **Mission Lead (Tactical and Cutthroat, 8+):** on squad-mission days a random living player who has not led yet can swap 2 players between squads, once. Swaps close 1 hour before the deadline, or halfway through a phase shorter than 2 hours. Both squads get a new setup and answer again.
- **Safe Harbour:** results no longer give counts, because the counts revealed how many Allies were in play.

Consolidated specification from Rounds 1–4, the 14-mission Squad / All-Against-All / Everyone-vs-Traitors pool, the calibrated 4–30p simulation sweep, and the 30-prompt zero-recall Day 0 bank.

---

## 1. Identity, Presets & Day 0

- **Design Target:** Built first for a 6–12 player mixed friend, family, or coworker WhatsApp group (30-second mobile inputs, zero homework, clear stakes), scaling cleanly from 4–30 players with opt-in depth.
- **100% Cosmetic Themes:** *The Castle*, *The Syndicate*, and *Black Flag* share identical rules. Themes change only colours, artwork, faction names, and flavour copy.
- **Host Setup (3 Decisions Only):** Retire Experience Stages, legacy preset names, and individual feature toggles. A host chooses:
  1. **Theme / Tone**
  2. **Preset** (with a dynamic player-count preview)
  3. **3-Phase Clock** (plus the 6–7p Watchtower toggle, off by default)
  All gameplay rules lock permanently when Day 1 begins (including Mission Swap/Reset and option toggles); only clock controls (Pause, Move on early, Busy Today, Co-hosts, PIN reset, and a 5-minute spoiler-safe accidental-advance undo covering **both** manual and scheduled advances) stay live mid-game.
- **Host-Only Bot Sandbox:** Available strictly on the Game Setup / Host screen (never surfaced inside an active live match).

### Preset Matrix

| Feature | Classic (4–30p) | Tactical (7–30p) | Cutthroat (8–30p) |
|---|---|---|---|
| Core Loop, Shortlist, Bullets & 14 Dilemmas | On | On | On |
| Earned Tools (max 1 investigative tool held) | Shield, Extra Ballot | Shield, Extra Ballot, Audit, Ledger | All 4 via Gold & Black Market Auction |
| Observers & Watchtower Stakes | 4–5p, 7p (more with the 6–7p Watchtower opt.) | 7p | — |
| Daily Mission Lead (swaps 2 players across squads) | Off | On (8p+) | On |
| Blind Eliminations (final 2 days) | Off | Off | On |
| 1-Day Readable Twists (e.g., Open Ballot, Double Stakes) | Off | Off | 1 per 5-day match, 2 in longer ones |
| Mid-Game Recruitment / Third-Party Wildcard | Off | Off | Off (Pure Alliances) |

### 30-Second Day 0 (Zero-Recall Prompt Bank)

- **Required inputs:** Name, optional selfie, 4-digit PIN, role preference, and **2 zero-recall prompts** (1 from `right_now` or `habits`, plus 1 from `tastes` or `hypotheticals`) with a 1-tap **"Swap question"** button cycling within the same bucket.
- **Stable Prompt IDs:** Store `answers/{promptId}` (e.g., `rn_04`, `tas_03`) rather than array indices so swapping never mismatches a prompt and its answer. Always display **Question + Answer** when resurfaced.
- **Resurfacing Rules:**
  - Prefer answers with `≥ 2` words (or unique across the lobby) when picking QotD / *Hot Seat* cards.
  - Morning **"Guess Who?"** QotD cards use `right_now` / `habits` and **end after Day 2**.
  - *The Hot Seat* (M12) pulls `tastes` / `hypotheticals` (or `habits`) for more recognizable reads.
- **Two Truths & a Lie:** Rotates in automatically roughly **1 in every 3–4 games** (or via host toggle). When active, it swaps into Day 1's *Pecking Order* slot instead of forcing 3 extra fields every match.

#### Shared 30-Prompt Zero-Recall Deck (UK-Natural, PG / Coworker-Safe)

**`right_now` — Right-Now Snapshots (Q1–7)**
1. `rn_01` — What is the closest object (other than your phone) to your left hand right now?
2. `rn_02` — Describe the last photo in your camera roll in five words.
3. `rn_03` — What's the last thing you bought online?
4. `rn_04` — What's the last thing you ate or drank?
5. `rn_05` — What's the last thing you searched on Google or YouTube?
6. `rn_06` — What's the last song or podcast you listened to?
7. `rn_07` — How many alarms do you set in the morning—and how many do you actually snooze?

**`habits` — Everyday Habits & Go-To Picks (Q8–15)**
8. `hab_01` — What's your exact go-to order at a café or takeaway?
9. `hab_02` — What's your ultimate "can't be bothered to cook" dinner?
10. `hab_03` — What's your go-to snack when you open the cupboard at 9 PM?
11. `hab_04` — What's one everyday chore you always put off until the last possible second?
12. `hab_05` — Describe your ideal Sunday afternoon in five words.
13. `hab_06` — What's a small everyday sound or habit that quietly winds you up?
14. `hab_07` — What's a hobby, sport, or game you enjoy—even if you're not great at it?
15. `hab_08` — What's one skill or hobby you'd genuinely like to get better at this year?

**`tastes` — Instant Tastes & Opinions (Q16–23)**
16. `tas_01` — What's a really popular food or drink you just don't like?
17. `tas_02` — What's a TV show, film, or game you'd happily recommend to anyone?
18. `tas_03` — What's a flavour of crisps, chocolate, or ice cream that belongs in the bin?
19. `tas_04` — What's one household item that's always worth paying extra for the good version?
20. `tas_05` — What's a smell you genuinely love?
21. `tas_06` — What's a band, artist, or album you never get tired of?
22. `tas_07` — What's a small everyday comfort that always improves your day?
23. `tas_08` — What's a seasonal thing (summer, autumn, winter, or spring) you look forward to most?

**`hypotheticals` — Easy "Pick One" Hypotheticals (Q24–30)**
24. `hyp_01` — You get a completely free weekday off tomorrow with zero chores—what are you doing?
25. `hyp_02` — Someone hands you £100 that has to be spent purely on fun today—what do you buy?
26. `hyp_03` — You're in charge of the music for a three-hour road trip—what's the first track you put on?
27. `hyp_04` — If you had to eat the exact same breakfast every morning for a year, what are you picking?
28. `hyp_05` — If you could add one dream room to your house with an unlimited budget, what is it?
29. `hyp_06` — If you could be front-row at any live concert, match, or show (past or present), what are you picking?
30. `hyp_07` — If you could instantly play one musical instrument brilliantly, which one?

---

## 2. Daily Loop, Missions, Shortlist & Tools

### Strict 3-Phase Day

Delete the leftover morning timestamp and deliver overnight news and vote reveals via quick one-time phase-entry pop-ups (seen flags persisted per `${gameId}:d${day}:${phase}`).

- **Day — Mission:** Overnight news + public Shortlist, WhatsApp Dispatch card, Mission Lead swap (if active), and 1-tap Dilemma Mission choice.
- **Evening — Vote:** Mission Pass/Fail, "Who Picked What", private Blurry Intel for passing squads, WhatsApp debate, and blind Banishment Vote.
  - **Day 1 Majority Rule:** Banishment requires a strict `>50%` majority of living players. If nobody hits majority, no one is banished and `0%` Danger is added; every ballot is revealed afterwards to fuel Day 2.
  - **Days 2+:** Plurality banishes. A tie banishes nobody and adds `+5%` Danger.
- **Night:** Auto-opening Ballot Flip Reveal, neutral suspicion check-in (identical for both factions), earned Tool actions / Auction bids, and Traitor Shortlist & Bullet actions.
- **Early Advance:** Daytime phases early-advance 5–15 minutes (random jitter) after all eligible players lock in (excluding Busy Today and surrendered votes); Night always waits until morning.
- **Inactivity Forgiveness:** Allow **3 missed votes** across all table sizes (or auto-consume 1 remaining `Busy Today` charge on the first miss) with warnings before removal.

### Uniform Danger, Earned Perks & Blurry Intel Guardrails

- **Uniform Fail + Ratchet Up Only:** Honest failures and Traitor sabotage add identical Danger; clean missions never lower Danger.
- **Earned Perks Only:** Remove free random Night Shields on clean missions. Perks/Gold come strictly from greedy mission choices, accurate Watchtower calls (4–7p Observers also vote on tomorrow's Squad Draft), or the Cutthroat Black Market Auction.
- **Guaranteed Private Blurry Intel on Pass:**
  - Traitors on the passing squad see the exact same clue.
  - Cap at 1 clue per passing squad; shuffle candidate pools before selecting names.
  - **1-Traitor Alternation Rule (`livingHidden === 1`):** Never emit two 3-name `"At least one of [X, Y, Z] is Hidden"` clues on back-to-back passes (which trivially intersect to `{T}`). Alternate with `"Between [A, B], at least one is Loyal"` or behavioral vote/choice clues.

### The Shortlist, Bullets & Danger Reload

- **Night 1 (All Sizes):** No Bullets fired. Traitors privately nominate a public Shortlist of 3 living players (2 when `≤5` players remain), and may include 1 Traitor as cover.
- **Nights 2+:** Traitors either fire 1 Bullet (or 2 on N4+ at 19–30p) to eliminate a player currently on the Shortlist (blocked if shielded; Bullet is still spent) and nominate a fresh Shortlist, or hold fire and refresh the Shortlist.
- **Danger = 100% (Reload & Reset):** Grants Traitors `+1` **Shield-Piercing Bullet** and resets Danger to `40%`. Surface a 1-line public warning banner when an unspent Shield-Piercing Bullet is active. If Danger hits `100%` on the Final Day (no Nights remaining), Traitors gain an unblocked Final Vote / tiebreak edge.

### Earned 4-Tool Kit (Replaces Fixed Starting Specialists)

All tools are 1-use, and players may hold at most **1 investigative tool** at a time. **Duplicate downgrade rule:** if a player already holding an investigative tool (`Audit`/`Ledger`) wins another, auto-convert it to `Extra Ballot` (or `Night Shield` if they already hold `Extra Ballot`).

- **Night Shield** *(Classic+)* — Blocks a standard Bullet aimed at you tonight (pierced by Danger-reloaded Bullets).
- **Extra Ballot** *(Classic+)* — Secretly adds `+1` vote to your Evening pick.
- **The Audit** *(Tactical+)* — Pick 2 living players overnight to learn `SAME SIDE` or `DIFFERENT SIDES`.
- **The Ledger** *(Tactical+)* — Inspect 1 player's last private ballot or 1 squad's exact Traitor count (`0`, `1`, `2+`).

---

## 3. Complete 14-Mission Pool & Multi-Day Arc

Mixing **Squad**, **All-Against-All**, and **Everyone vs. Traitors** formats breaks up squad cliques, gives 4–6p Observers full-participation days, and varies the WhatsApp dynamic across every match.

| Arrangement | Who Plays | Primary Reward on Pass | Risk / Cost on Fail |
|---|---|---|---|
| **Squad** *(M1–M10)* | 3–5p squads *(+ Watchtower at 4–5p and 7p)* | Private Blurry Intel + targeted Tool draw | Per-squad Fail Δ *(narrows suspicion)* |
| **All-Against-All** *(M11–M12)* | Every living player for themselves | Individual Tools *(or Bonus Gold)* | Full Daily Danger Cap + public exposure of greedy picks |
| **Everyone vs. Traitors** *(M13–M14)* | Whole room united | Macro room-wide edge *(Public Clue, Frozen Night Danger, or Shortlist −1)* | Full Daily Danger Cap + Traitor tactical edge |

### Required Guardrails Across M1–M14

- **M1 *The Alibi Lineup* (Squad Social):** Dark Horse Bet awards `Extra Ballot` (Classic) / `The Ledger` (Tactical) instead of unused `spyglass`. In 3p squads, `split_ballot` displays as a plausible 2nd nominee rather than spoofing unanimity.
- **M2 *The Short Straw* (Tactical Squad):** Embed exact squad quota (`4` at 3p, `5` at 4p, `7` at 5p) directly inside mission choice buttons.
- **M3 *Watch Duty* (Tactical Squad):** At most 1 Barricade; `Ghost Shift` silently increments Barricade count.
- **M4 *The Safehouse Drop* (Tactical Squad):** Give Hidden **only 1 true hint (Stash)** + Cover ID safe hint (not both Trap & Stash) so 1 Traitor cannot force a guaranteed `0%` fail. AFK players do not get guaranteed Safe clearance.
- **M5 *The Courier* (Tactical Squad):** Pass `otherSquadsHiddenFailed`; Side Cut grants `The Ledger` / `Extra Ballot`.
- **M6 *The Silent Veto* (Tactical Squad):** Pass `keptVoteUidsAllSquads`; show exact surrender quota (`1` at 3p, `2` at 4–5p) on buttons.
- **M7 *The Blackmail File* (Tactical Squad):** Defer `Extra Ballot` grant until **dawn after Night resolves**, confirming the spotlighted player survived tonight.
- **M8 *The Scapegoat Pact* (Tactical Squad):** Pass `neverFailedUids`; Call-Out grants `The Audit` (Tactical) / `Extra Ballot` (Classic).
- **M9 *The Pecking Order* (Squad Social / 2T1L swap):** Pass threshold `Math.ceil(squadSize / 2)` (`2` of 3, `2` of 4, `3` of 5). `Take a Side Bet` picks any non-#1 option (or the real Lie in 2T1L) and enters a prize draw for `The Audit` / `Extra Ballot` if the squad still passes.
- **M10 *The Hand-Off* (Squad Social, `4p+` squads / `8p+` lobbies only):** Vote on which teammate receives a real Crate Tool (`Night Shield` or `The Ledger`). Gated to `4p+` squads to prevent the 3p Skimmer auto-win loophole. `Rig the Crate` applies `-1` to the leading recipient while displaying as a normal vote.
- **M11 *The Stash* (All-Against-All):** `1` Tool at 4–6p, `2` Tools at 7–14p, `3` Tools at 15+p. Base Greed Limit `max(1, floor(0.22 * living))` (`2` at 7–9p). **`Double-Dip` adds `+1` per Traitor** (displaying as `Hold Back`) so Traitors cannot solo-bust the room with 0 Reach players.
- **M12 *The Hot Seat* (All-Against-All):** Show 1 anonymous Day 0 `Question + Answer` (`tastes`/`hypotheticals`/`habits`) + 4 nominees. Room Pass at **`≥40%` of living players** (min 2) matching #1. **`Muddy the Waters` capped at `-1` room-wide** (`-2` at 14+p). On Room Pass, every correct Sniper wins `Extra Ballot`/`The Ledger` (else 1 random Crowd voter wins `Extra Ballot`). On Room Fail, **at most 1 random correct Sniper** keeps a consolation `Extra Ballot` (or `Bonus Gold` in Cutthroat).
- **M13 *The Dragnet* (Everyone vs. Traitors):** Top `K` most-tagged players (`1` at 4p, `2` at 5–11p, `3` at 12–19p, `4` at 20–30p) with **random tie-breaking** for the `K`th slot. Hit = Public `[Names]` + Frozen Passive Night Danger (`+0%`); when `≤5` living and `1` Traitor remain, omit the freeze (or restrict names to voters who tagged into Top `K`). Miss = tags stay sealed + Full Daily Cap.
- **M14 *The Safe Harbour* (Everyone vs. Traitors):** Houses: `3` (4–5p), `4` (6–11p), `5` (12+p). Raids: `1` (4–11p), `2` (12+p). Threshold: `≥60%` (4–7p), `≥65%` (8–11p), **`≥55%` (12+p)**. Pass = **Shortlist `−1` (clamped at minimum `2`; if already `2`, swap to Frozen Night Danger `+0%`)** + `1` random Safe Tool. Fail = Full Daily Cap + Traitors privately learn held Tools of Caught players.

### Day-by-Day Sequencing

- **Day 1:** Squad Social (`M1` *Alibi Lineup* or `M9` *Pecking Order* / 2T1L)
- **Day 2:** Tactical Squad (`M2` *Short Straw*, `M3` *Watch Duty*, or `M5` *Courier* at 8p+)
- **Day 3:** **All-Against-All** (`M11` *The Stash* or `M12` *The Hot Seat*)
- **Day 4:** **Everyone vs. Traitors** (`M13` *The Dragnet* or `M14` *The Safe Harbour*)
- **Day 5:** Tactical Squad (`M5`, fixed `M4`, or `M10` *The Hand-Off* at 8p+)
- **Day 6:** Unused **All-Against-All** (`M11` / `M12`)
- **Day 7:** Late Tactical Squad (`M6`, `M7`, or `M8`)
- **Days 8–9 (20–30p):** Unused **Everyone vs. Traitors** (`M13` / `M14`) → Finale

*Short-game compression:* **3d (4p):** D1 Social → D2 Tactical → D3 All-Against-All + Fire Pit · **4d (5–6p):** D1–D4 above + Fire Pit · **5d (7–11p):** D1–D4 + D5 Late Tactical + Endgame · **7d (12–18p):** D1–D7 + Endgame.

---

## 4. Calibrated Scaling (4–30 Players) & Hybrid Endgame

Using **Starting Bullets + Danger Reload** as the fractional dial between integer Traitor counts targets **~40–55% Traitor wins** in real human WhatsApp play (averaging **~47%**), with active Reloads across brackets:

| Players | Traitors | Planned Days | Default Squads | Start Bullets | Max / Night | Fail Δ / Cap | Passive Night Δ | Sim Hum H% | Sim Reload% |
|---|---|---|---|---|---|---|---|---|---|
| 4 | 1 | 3 | 1 (3 + 1 Obs) | 0 | 1 | +40% / 40% | +15% | 40.1% | 27% |
| 5 | 1 | 4 *(3 opt.)* | 1 (3 + 2 Obs) | 1 | 1 | +35% / 35% | +10% | 40.1% | 16% |
| 6 | 1 | 4 | 2 *(opt. 1 Watchtower)* | 3 | 1 | +18% / 35% | +10% | v9: 33%* | — |
| 7 | 2 | 5 *(4 opt.)* | 2 + 1 Obs *(opt. 1 Watchtower)* | 0 | 1 | +18% / 32% | +10% | 59.9% | 51% |
| 8–9 | 2 | 5 | 2 | 1 | 1 | +15% / 30% | +8% | 42.1–56.4% | 34–37% |
| 10 | 2 | 5 | 2 | 2 | 1 | +14% / 28% | +7% | 39.3% | 27% |
| 11 | 2 | 5 | 2 | 3 | 1 | +14% / 28% | +6% | v9: 42% | — |
| 12 | 3 | 7 | 3 | 1 | 1 | +12% / 24% | +6% | v9: 46% | — |
| 13 | 3 | 7 | 3 | 2 | 1 | +11% / 22% | +6% | v9: 49% | — |
| 14–16 | 3 | 7 | 3 | 3 | 1 | +10% / 20% | +6% | v9: 41–58% | — |
| 17–18 | 3 | 7 | 4 | 4 | 1 | +9% / 20% | +5% | v9: 42–51% | — |
| 19–21 | 4 | 8 | 4 | 4 | 2 (from N4) | +7% / 18% | +5% | 54.9% | 59% |
| 22–23 | 4 | 8 | 4 | 5 | 2 (from N4) | +7% / 18% | +5% | 51.1% | 54% |
| 24–26 | 4 | 8 | 5 | 6 | 2 (from N4) | +6% / 18% | +4% | 40.6% | 35% |
| 27–30 | 5 | 9 | 6 | 5–7 | 2 (from N4) | +5% / 18% | +4% | 41.6–47.2% | 46–51% |

*Figures marked v9 come from clue-following bots playing the real engine, so they aren't directly comparable with the older column. \*6p still leans to the Allies; Day 1 Blurry Intel is already withheld, so the next knob is starting Bullets or danger.*

### Hybrid Endgame (Final Day)

- **≤5 Survivors (or 1 Traitor left) → 2-Step Fire Pit:** One standard Final Evening Banishment (with 1-hour tie runoff). If ≥3 players remain afterwards, one final vote lets survivors choose **Trust the Room** or name **1 Final Suspect** (>50% Trust reveals roles immediately; otherwise top suspect is banished and roles reveal).
- **6+ Survivors (and 2+ Traitors left) → The Final Dossier:** One sealed Evening vote where every survivor names `N` suspects (`N` = living Traitors). Top `N` are arrested simultaneously when `N === 2` (3 if the game started with 12+ players); **when `N ≥ 3`, arrest Top `N + 1`** so large finales stay winnable. Catch every Traitor for an Ally win; miss even one and Traitors win.

---

## 5. UI, Stealth & Ghosts

- **Universal 4-Tab Bar (`Today`, `Roster`, `Records`, `Ledger`):** Identical tab bar for both sides. Both Allies and Traitors see **My Active Tools + Suspect Notes + Blurry Intel** in `Ledger` when Cover ID is off; Traitors also see Covert Chat above it.
- **Universal Cover ID:** Framed on Day 0 as a privacy mask for all players. Hides Traitor UI, covert dots, private Ledger results, and **My Active Tools** (safe decoy empty state) while keeping role-blind Blurry Intel visible. Zero `"Hidden while Cover ID is on"` tells on shared tabs (`Records`).
- **Just-in-Time UX:** Never dump rules on Day 0. Show a 2-sentence explainer card the first time a player hits a phase or new event (Shortlist, Reload, Endgame), and embed exact pass requirements plus 1-line consequences inside every mission choice button.
- **Backstage Detective Pass (Eliminated Players):** 0 vote weight, Eliminated Chat, daily Ghost Detective suspect streak toward a Debrief award, and a spectator view of mission choice breakdowns once each phase locks.
