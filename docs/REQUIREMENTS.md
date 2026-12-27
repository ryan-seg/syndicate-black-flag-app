# Alibi: requirements to rebuild from scratch

23 December 2026. Describes the game as dealt today (Rules v11 with the one-vote finale), taken from the code. It leaves out retired features and the code that keeps older games running, because a rebuild needs neither.

**Priority:** **M** = must have for a first playable 5-player game. **S** = should have, soon after. **C** = could have, later.

**Words used:** *Allies* are the loyal majority. *Traitors* are the hidden minority. *In play* means not out of the game. *Team* means the players sent on a mission.

---

## 1. Product goals

| ID | Requirement | |
|---|---|---|
| G1 | A social-deduction game for friends in different places, played over several real days. | M |
| G2 | All conversation happens in the group's own WhatsApp chat. The app never tries to replace it. | M |
| G3 | The app holds everything that must be secret, simultaneous or fair: sides, missions, votes, night attacks, results. | M |
| G4 | Works for 4-30 players and must play well with 5. | M (4-7), S (8+) |
| G5 | Needs a few minutes per player at each check-in. Nobody has to be online at the same time, except by choice at the finale. | M |
| G6 | Every day gives the group something concrete to argue about. | M |
| G7 | Traitors win 40-55% of simulated games at every supported size. | M |
| G8 | Plays in a phone browser and can be installed to the home screen. No app store. | M |

## 2. Sides and winning

| ID | Requirement | |
|---|---|---|
| W1 | Sides are dealt at random when setup ends, using the table in section 9. They never change. | M |
| W2 | Traitors know each other. Allies know only themselves. | M |
| W3 | Allies win as soon as no Traitor is in play. | M |
| W4 | Traitors win as soon as they equal or outnumber the Allies in play. | M |
| W5 | If neither has happened after the last planned day, the finale decides (section 7). | M |
| W6 | After an evening banishment, a win is not announced until morning, so nobody can tell early (see V7). | M |

## 3. The daily cycle

`Lobby → Day 0 → [Mission → Vote → Night] repeated → Finale → End screen`

| ID | Requirement | |
|---|---|---|
| D1 | Default times: morning news 07:30, voting opens 17:00, votes reveal 21:00. The host can change them. | M |
| D2 | Deadlines follow the host's time zone, including clock changes. | M |
| D3 | A server scheduler checks every 60 seconds and moves games on without anyone being online. | M |
| D4 | A phase change happens exactly once, even with double clicks or competing requests. | M |
| D5 | Votes, Day 0, night and the finale always run to the clock. The mission phase may end early once everyone has acted, if the host allows it. | M |
| D6 | **Day 0** (24 hours by default, 1-48): name, optional selfie, 4-digit PIN and easy "about you" questions with a swap button. | M |
| D7 | In about one game in four, Day 0 also asks for two truths and a lie. | C |
| D8 | Each phase opens with a short pop-up saying what happened and what to do now. | S |

## 4. Missions

### 4.1 General rules

| ID | Requirement | |
|---|---|---|
| M1 | One mission type a day. Each choice takes under a minute, except Split Clues. | M |
| M2 | Teams: 4-5 players, one team of 3. 6-7 players, two teams of 3. 8 or more, everyone in play is split across the teams in section 9. | M |
| M3 | At 6-7 players the host may choose one team of 3 with everyone else watching. | C |
| M4 | At 4-7 players, those not on a team watch and predict "clean or sabotaged". On half of the days when someone is right, one of the right callers wins an Extra Ballot. | S |
| M5 | A Traitor on a team gets an extra secret sabotage option. | M |
| M6 | Results show each player's name and choice. A sabotage is shown as a harmless choice. | M |
| M7 | **The result must never prove who sabotaged.** Shown choices must add up to the published outcome. Withhold any total or reason that would contradict them. The test: an all-honest team could have published exactly the same result. News calls every failure "failed", never "sabotaged". | M |
| M8 | A player who doesn't answer gets a neutral default, never a greedy one. | M |
| M9 | A passed team mission normally gives the whole team one private clue, Traitors included. Players decide whether to share it. | M |
| M10 | Each mission button states the pass target and the consequence in one line. | S |

### 4.2 Clues

| ID | Requirement | |
|---|---|---|
| C1 | The usual clue names 3 players outside the team (4 when 15 or more are in play): "At least one of these is a Traitor." | M |
| C2 | With one Traitor left and 7 or fewer in play, name everyone but one (at most 5 names), drawn from all players. The usual clue would solve the game. | M |
| C3 | If every Traitor is on the team, use "Between A and B, at least one is loyal", rather than reveal that there is no clue. | M |

### 4.3 Mission catalogue

`n` is team size, or players in play for whole-group missions. "Half" is rounded up.

| Mission | Who | Choices | Passes when | Sabotage | Reward besides the clue |
|---|---|---|---|---|---|
| **Split Clues** (M) | All, 4-12 in play | Each player holds one piece of a hidden answer and compares in WhatsApp | At least 60% of answers are right (minimum 2) | Traitors see the whole answer and can lie | If solved, the wheel gives one player in play a Mystery Prize (T7). No clue |
| **Short Straw** (M) | Team | Carry +2 (no protection tonight), Steady +1, Pocket a Ticket 0 | Total ≥ n (minimum 3) | Adds 0, shown as Steady | A ticket holder wins a Shield |
| **Watch Duty** (M) | Team | Keep Watch, Run Supplies, Barricade Self | Both jobs covered, at most 1 barricade | Counts as a barricade, shown as working | Barricader wins a Shield |
| **Alibi Lineup** (M) | Team | Vote for a nominee, or bet on a dark horse | Half agree | Removes 1 from the leading name | Betters win an Extra Ballot |
| **Pecking Order** (M) | Team | Agree who best fits a description, or place a side bet | Half agree | Removes 1 from the leading name | One side better wins an Audit* |
| **The Courier** (M) | Team | Elect a courier, then back them or take a cut | n − 2 back them (minimum 1) | Any Traitor can sink it. The reason is never given | Courier's cut: Shield. Others' cut: an extra clue |
| **Safehouse Drop** (M) | Team | Choose 1 of 4 places. Privately, one Ally learns the trap, one the stash and the rest a safe place. Traitors learn both trap and stash | Nobody hits the trap, at most 1 at the stash | Enter the trap or crowd the stash | Lone stash finder wins an Extra Ballot |
| **The Stash** (M) | All | Hold Back, Reach, Guard the Door | Reaches ≤ limit (22% of n, minimum 1, set to 2 at 7-9) + guards | Secretly adds 1 | Tools for lucky reachers: 1 to 6 players, 2 to 14, then 3. One guard gets a clue |
| **The Hot Seat** (M) | All | Guess who wrote an anonymous Day 0 answer: with the crowd, or as a snipe | 40% of n agree (minimum 2) | Removes 1 vote (2 from 14 players) | Up to 2 right snipers win a Tool (never the author), or one crowd voter an Extra Ballot |
| **The Dragnet** (M) | All | Tag a suspect | A Traitor is among the most-tagged 2 (up to 11 players), 3 (12-19) or 4. Not dealt with fewer than 5 left. Random names fill any gap, so a hit never shows just one | Tag Allies | One right tagger wins an investigation* |
| **The Chest** (M) | All, 4+ in play | Add 1 of 3 private cards (Treasure +1, Dud 0, Curse −2), then claim publicly what it was | Cards total at least 0.6 × cards added, rounded, minus 1 (minimum 1) | Add a Curse and lie about it | One random player who added a card secretly wins the Spyglass: up to 3 of the other cards, never all, without names. No clue |
| **Hot Spot** (M) | All, 4+ in play | The wheel picks one player, who answers a question in WhatsApp. A secret chance card says Truth or Bluff. Everyone else calls it | Half the calls made are right | Mislead the group, or call it wrong | Pass: one right caller secretly wins a Shield or Extra Ballot. Fail: the player on the spot does, if they marked their answer as sent. No clue |
| **Silent Veto** (S) | Team | Give up tonight's vote, or keep it | 1 gives it up (2 if n > 3) | Fake surrender. If the team passes anyway, their vote is lost too | Shield for each who gave it up |
| **Blackmail File** (S) | Team | Expose two outsiders, or protect one | n − 1 expose | Protect one | Clue: are the two on the same side? Protector wins an Extra Ballot if their pick survives the night |
| **Scapegoat Pact** (S) | Team | Play clean or skim, and call someone out | At most 1 skims | Skim | An uncaught lone skimmer wins a Shield. Catching them wins a clue |
| **The Hand-Off** (S) | Team, 8+ | Give a crate to a teammate, or skim it | Half agree | Removes 1 vote | Recipient wins a Tool, skimmers an Extra Ballot |
| **Safe Harbour** (S) | All, 8+ | Allies pick a shelter, Traitors pick the raid | 55-65% of Allies avoid the raid | The raid itself | Shorter Shortlist and a Tool for one safe Ally |

*In Classic, any investigation reward becomes an Extra Ballot, or a Night Shield if they already hold one.*

**Split Clues detail:** the questions are where, when and (from 9 players) what was taken, with three options each. If at least three players hold the same piece type, one of them may be given a wrong piece by chance, never based on side. If the group fails, the answer stays sealed.

**The Chest detail:** a Traitor always holds a Treasure and a Curse. An Ally's best card is a Treasure 75% of the time, a Dud 20% and a Curse 5%, so every Traitor hand is one an Ally could hold. There is no Traitor-only option. The claims and the target are published; the cards, the total and any near miss stay sealed.

**Hot Spot detail:** the card is dealt 50/50 whatever the player's side, and is shown to everyone with the result, along with who called what. A phone doesn't show the name until its owner watches or skips the spin.

**On-screen wording:** every mission's title, instructions, buttons, prompts and result messages are in [REQUIREMENTS_WORDING.md](REQUIREMENTS_WORDING.md), along with the wording for the rest of the app.

### 4.4 Calendar

| Day | 4-7 players | 8+ players |
|---|---|---|
| 1 | Split Clues | Alibi Lineup or Pecking Order |
| 2 | Short Straw or Watch Duty | Short Straw, Watch Duty or The Courier |
| 3 | Alibi Lineup, Pecking Order, The Courier or Safehouse Drop | Whole group (Split Clues if 12 or fewer are in play) |
| 4 | Whole group | The Hand-Off, The Courier or Safehouse Drop |
| 5 | Silent Veto, Scapegoat Pact or Blackmail File | Whole group |
| 6 | Whole group | Silent Veto, Blackmail File or Scapegoat Pact |
| 7 | As Day 5 | Any late team mission |
| 8 | Whole group | Whole group |

Avoid repeats while unused missions remain. Split Clues is played at most once. 4-7 player games draw at the deal: a third play The Chest on Day 3, a third play Hot Spot on Day 3, and the rest play a team mission. If it's either of the first two, Day 4 becomes a Day 3-style team mission so that as many players get to lead. Both can also come up on later whole-group days. They need at least 4 players left.

## 5. Daytime talk

| ID | Requirement | |
|---|---|---|
| T1 | **Trust and suspect:** from Day 2, everyone privately names one of each. All picks appear together when voting opens, and the app later points out votes that didn't match. | M |
| T2 | **Team leader:** when voting opens before a team-mission day, a random player who hasn't led yet is named. They publicly pick the first team and may include themselves. No pick by morning means a random team. The draw is shown on the wheel (T8). | M |
| T3 | **Private meetings:** one player asks and the other accepts. Each player gets one a day. Everyone sees who met, never what was said. | S |
| T4 | From Day 2. Meeting limit: 1 pair with 4 or 5 in play, 2 with 6-7, 3 with 8-10, 4 with 11 or more. Open from the mission until voting ends. | S |
| T5 | All other private game talk is against the house rules. The app says so but can't enforce it. | M |
| T7 | **Mystery Prize:** when Split Clues is solved, the wheel picks one player still in play, whatever their side or answer. Everyone sees who won; only the winner sees the prize (Night Shield or Extra Ballot, evenly). A Shield won on Day 1 lasts until Night 2. | S |
| T8 | **Name wheel:** public draws (leader, empty team places, a second finale tie, Mystery Prize, Hot Spot) are decided by the server and replayed identically on every phone, with a skip button and a still version for reduced motion. Never use it for secret rewards or anything that depends on a side. | S |
| T9 | **A light Day 1:** only the mission, the vote and the night (plus naming tomorrow's leader). Trust picks and meetings open on Day 2 and are marked optional. | M |
| T10 | When the vote opens, a short results message and one question to a named player, ready to send to WhatsApp. Built only from what everyone can already see. | S |
| T6 | Ready-made messages and images the player can copy into WhatsApp. They must never contain secrets. | S |

## 6. Voting and night

### 6.1 Evening vote

| ID | Requirement | |
|---|---|---|
| V1 | Everyone in play names one other player or chooses "No vote". Votes stay secret until the reveal. | M |
| V2 | **Day 1:** someone goes only if more than half of the players in play name them. | M |
| V3 | **Day 2 on:** the most-named player goes. | M |
| V4 | A tie opens a one-hour revote between the tied players. Still tied, nobody goes. | M |
| V5 | An Extra Ballot, used in secret, makes that player's vote count twice. | S |
| V6 | An optional one-line reason (100 characters) is shown beside the vote after the reveal. | S |
| V7 | The banished player's side is published the next morning. Until then nothing visible may hint at it, and a full night is played even if the last Traitor has gone. | M |
| V8 | Three missed votes in a row removes a player. They are warned before that. | S |

### 6.2 Night

| ID | Requirement | |
|---|---|---|
| N1 | Each night the Traitors name the next public **Shortlist**: 2 names with 5 or fewer in play, otherwise 3. At most one may be a Traitor. Gaps are filled at random. | M |
| N2 | Night 1 has no attack. From Night 2 the Traitors may spend one **Bullet** on someone already on the Shortlist, or hold fire. | M |
| N3 | Two Bullets a night are allowed from Night 4 at 17-18 players, and from Night 3 at 19 or more. | S |
| N4 | If Traitors disagree, the most-voted target is hit. If more vote to hold fire than to shoot, nobody is. | M |
| N5 | A **Night Shield** blocks a normal Bullet. Both are used up. | M |
| N6 | **4-11 players:** a first hit silences (no vote the next evening) and a second takes the player out. Traitors may silence one of their own as a bluff. | M |
| N7 | **12 or more:** any unblocked hit takes the player out. | S |
| N8 | Allies also have something to do at night, so activity doesn't expose Traitors: guess the first Shortlist on Night 1, then who gets hit. Right guesses count toward an award. | M |
| N9 | Traitors have a private chat in the app. | M |

### 6.3 Consequences of failed missions

| ID | Requirement | |
|---|---|---|
| F1 | **4-7 players:** if any mission failed, that night's new Shortlist has one extra name. At least one player is always left off. | M |
| F2 | **8 or more:** a **Danger meter** rises for each failure, up to a daily limit, and again each night (section 9). | S |
| F3 | A failure one choice short of passing costs half, whoever caused it. | S |
| F4 | If every mission passed, there is no night rise that day. | S |
| F5 | A tied evening adds 5. | S |
| F6 | At 100% the Traitors gain a Bullet that ignores Shields and takes the target out at once. The meter drops to 40%. | S |

### 6.4 Tools

Each is single-use and secret. A player can hold at most one investigation Tool.

| Tool | Effect | Modes |
|---|---|---|
| Night Shield | Blocks one normal Bullet | All (M) |
| Extra Ballot | Vote counts twice for one evening. Not in the finale, and one won on Day 1 is saved for Day 2 | All (S) |
| Audit | Are these two players on the same side? | Tactical, Cutthroat (S) |
| Ledger | See a player's last ballot, or how many Traitors were on a team | Tactical, Cutthroat (S) |

## 7. Finale

| ID | Requirement | |
|---|---|---|
| E1 | Opens the morning after the last planned day. The app says how many Traitors are left. | M |
| E2 | Everyone names that many suspects in one vote. The most-named go together. | M |
| E3 | From 12 starting players, extra people go: up to 2 at 12-18 and 1 at 19 or more. Never more extras than Traitors left, and extras never take the total past half the room. | S |
| E4 | Allies win only if every Traitor is caught. | M |
| E5 | A tie for the last place gets a one-hour revote, then a random draw on the wheel (T8). | M |
| E6 | The host may set a live closing time so the group can be on a call. Otherwise it closes at the usual evening time. | S |
| E7 | Optional one-line pleas from those in play all appear together one hour before closing. | S |
| E8 | Sides turn over one at a time, in step on every phone, fewest votes first and the winner last. | S |

## 8. People and hosting

| ID | Requirement | |
|---|---|---|
| H1 | The host creates a game and shares a link or a three-word code. | M |
| H2 | Setup is three decisions: theme and tone, mode, and times. Everything else follows from player count. | M |
| H3 | The host plays too, so host controls must never reveal sides, votes or choices. | M |
| H4 | Host controls: pause, advance, go back one step exactly as it was, change times, swap or reset a mission, remove a player, name co-hosts. | M (pause, advance), S (rest) |
| H5 | A player can return on a new phone with their name and PIN, or a one-time transfer link. | M |
| H6 | "Busy today" twice per game, so nobody waits for that player. | S |
| H7 | After two missed votes in a row, the host can hand a seat to a stand-in, who takes over the same secret side. Not the host's own seat. | S |
| H8 | "Everyone ready?" check for groups playing live. | C |
| H9 | Players who are out can chat together and predict each day's mission result (1 point) and vote (2 points) for an award. They have no effect on the living game. | S |
| H9a | A player who goes out may leave last words for the group. | S |
| H10 | End screen: every side, a day-by-day story, sabotages, and awards for choices a player made at least twice. Luck and one-off moments don't count, so not everyone gets one. | M (sides), S (rest) |
| H11 | "Play again" vote that builds a new lobby with the same settings. | C |
| H12 | Password-protected admin page to find, fix, export and close games. | S |

### Modes

| Mode | Players | Adds | |
|---|---|---|---|
| Classic | 4+ | The core rules | M |
| Tactical | 7+ | Audit and Ledger | S |
| Cutthroat | 8+ | Audit, Ledger, banished sides stay hidden on the last two days, and one-day twists | C |

Twists: games of 6 or more planned days get one top-two runoff evening and one anonymous vote, on random days from Day 2 to the day before last. Five-day games get one double-stakes mission day with no attack that night. In both larger modes, 8 or more players also get a mission lead who can swap players between teams.

If a group is too small for the chosen mode, use the next one down.

## 9. Balance table

These numbers are the result of tuning by simulation. Copy them exactly and change them only with new simulations.

| Players | Traitors | Planned days | Bullets | Teams | Danger per failure | Daily failure limit | Danger per night |
|---|---|---|---|---|---|---|---|
| 4 | 1 | 3 | 1 | 1 | - | - | - |
| **5** | **1** | **3** | **2** | **1** | - | - | - |
| 6 | 1 | 4 | 3 | 2 | - | - | - |
| 7 | 2 | 5 | 1 | 2 | - | - | - |
| 8-9 | 2 | 5 | 2 | 2 | 28 | 48 | 15 |
| 10-11 | 2 | 5 | 3 | 2 | 26 | 46 | 15 |
| 12 | 3 | 6 | 3 | 3 | 20 | 38 | 13 |
| 13 | 3 | 6 | 3 | 3 | 22 | 40 | 14 |
| 14-15 | 3 | 6 | 4 | 3 | 20 | 38 | 13 |
| 16 | 3 | 6 | 3 | 3 | 20 | 38 | 13 |
| 17-18 | 3 | 6 | 5 | 4 | 18 | 36 | 13 |
| 19-23 | 4 | 7 | 4 | 4 | 12 | 34 | 9 |
| 24-26 | 4 | 8 | 6 | 5 | 13 | 34 | 10 |
| 27 | 4 | 8 | 6 | 6 | 13 | 34 | 10 |
| 28-30 | 4 | 8 | 6 | 6 | 12 | 34 | 10 |

The finale is the morning after the last planned day. In bot games about a quarter of 5-player games reach it, and about three quarters of the largest.

## 10. Look and feel

| ID | Requirement | |
|---|---|---|
| U1 | Phone first. Four tabs, named the same for both sides: Today, Roster, Records and a private tab. | M |
| U2 | Today shows one clear next action and the time left. | M |
| U3 | **Cover mode** hides secrets on screen, so a glance at someone's phone gives nothing away. Both sides' screens look alike. | M |
| U4 | Themes change names, colours and fonts only, never rules: The Castle, The Syndicate, Black Flag. Each has a family-friendly and a gritty tone. | M (one), S (rest) |
| U5 | Plain wording: "Injured" or "Marked", never "Compromised"; "No vote", never "Abstain". | M |
| U6 | Rules explained at the moment they matter, plus a full rules page that matches the current game. | M |
| U7 | Records keeps public results, votes, picks, meetings and reasons for every day. | M |
| U8 | Selfies are cropped and styled on the phone before upload. | C |

## 11. Secrecy and security

| ID | Requirement | |
|---|---|---|
| S1 | Sides and private data are readable only by their owner. Server-only data is readable by no client. | M |
| S2 | The server decides every outcome. A client can only submit its own choice, in the right phase, before the deadline. | M |
| S3 | Nothing public may depend on someone's side: text, timing, counts, ordering, errors, notifications or unread dots. | M |
| S4 | Phone alerts are worded identically for both sides. Traitor chat never triggers one. | M |
| S5 | Traitor chat is readable only by Traitors in play. The "out" chat only by those who are out, and not until the morning after a vote, so nobody learns a side early. | M |
| S6 | PINs are salted and hashed. Lock a seat for 15 minutes after 4 wrong tries, and limit each network address to 12 failures in 15 minutes for PINs and game codes. | M |
| S7 | Anonymous-vote days never publish who voted for whom. | C |

## 12. Technology

What the current version uses, and what a rebuild would need. Equivalents are fine where noted.

| Part | Current choice | Needed because |
|---|---|---|
| Web app | React 18, TypeScript, Vite, Tailwind, installable (PWA) | Any modern web framework would do |
| Rules engine | Plain TypeScript, shared by server, app and tests | One set of rules everywhere |
| Server | Node 22, Express, in Docker on one small always-on machine | The scheduler must keep running |
| Data and live updates | Firebase Realtime Database, with per-player access rules | Live updates plus enforced secrecy |
| Sign-in | Firebase anonymous sign-in, plus the PIN | No accounts to create |
| Alerts | Web Push | Works without an app store |
| Hosting | Cloudflare Pages for the site | Any static host would do |
| Checks | GitHub Actions: type checks, builds, tests on every change | |

**Accounts and secrets to set up:** a Firebase project and service-account key, a static host, a server with a web address and HTTPS, and an admin password.

**Main data areas per game:** settings, public state, one private record per player, submissions by day, Traitor chat, "out" chat, invitations, server-only state and end-screen data.

## 13. Quality

| ID | Requirement | |
|---|---|---|
| Q1 | A practice mode against bots that runs the real rules engine offline. | M |
| Q2 | A simulator that plays hundreds of games per size and reports Traitor win rate and mission failure rates. | M |
| Q3 | Tests for every rule, including checks that public results never reveal a side or saboteur. | M |
| Q4 | Tests of the database access rules. | M |
| Q5 | Each game keeps the rules and numbers it was dealt, so an update never changes a game in progress. | M |
| Q6 | The app warns when the site and server versions don't match. **Not in the current version.** | S |

## 14. Suggested build order

1. **Rules engine and simulator**, with no screens. Prove the balance at 4-7 players first.
2. **Bot practice mode** with basic Today, Roster and Records screens.
3. **Online play:** database, access rules, server, scheduler, joining and PINs.
4. **A real 5-player trial**, using Classic and one theme.
5. **Conversation features:** meetings, vote reasons, share messages, phone alerts, synchronised reveal.
6. **8 or more players:** Danger meter, extra missions, Tactical.
7. **Extras:** other themes, awards, play again, Cutthroat.

## 15. What to do differently

Opinions, based on what caused trouble in this version.

- **Put the whole day in one place.** Phase changes grew into large functions that were hard to change safely. Keep one small file per phase from the start.
- **Test for leaks from the first mission.** Several missions once published results that proved who sabotaged.
- **Build for 5 players, then scale up.** Large-group systems were added early and had to be removed for small games.
- **Deploy the site and server together.** Updating the server by hand is an easy step to forget.
- **Leave these out:** gold and auctions, a prize pot, starting special powers, player recruitment, a neutral third side, whispers, hauntings and catch-up help. All were built or planned, then dropped.
- **Think hard before including Cutthroat at 12 or more.** Traitors won about two thirds of simulated games there.

## 16. Decisions to make before rebuilding

1. Should Day 1's vote be a practice vote with 4-5 players? It removes someone in about 38% of simulated 5-player games.
2. Is the longer Shortlist enough of a penalty in small games? It barely changed who won.
3. Which maximum size is really needed? Stopping at 12 would remove a lot of work.
4. Do real groups enjoy it? Simulated games can't measure that, so the 5-player trial should come before any rebuild.

## 17. Balance to fix after the first trial

None of these can come up in a 3-day, 5-player Classic game.

- **Cutthroat with 12 or more players:** Traitors win about two thirds of bot games. Keep it for 8 to 11 until it is retuned.
- **6 players** get 3 days, one fewer than 5 players. Check that this feels long enough.
