# Alibi: on-screen wording and mission prompts

This goes with [REQUIREMENTS.md](REQUIREMENTS.md). It holds the words players see in a **new game dealt today** (rules version 11 with the one-vote finale), copied from the app on 23 December 2026. Wording that only appears in older games is left out.

**How to read it**
- Words in `{braces}` are filled in by the app. `{Allies}`, `{Traitors}`, `{Traitor}`, `{Danger}`, `{Mission}`, `{Vote}` and `{Night}` come from the chosen theme (section 1). `{name}`, `{team}` and numbers come from the game.
- **Traitor only** marks options that Allies must never see. They are also hidden while Cover ID is on.
- Section 12 lists wording that is out of date or wrong. Don't copy those lines as they are.
- Left out: small error messages, the admin screens and the artwork.

## Contents
1. Theme names, colours and fonts
2. Mission screens
3. Mission results, clues and Tools
4. Joining and Day 0
5. Roles and pop-up guides
6. Daytime cards
7. Vote and reveal
8. Night
9. Finale, end screen and awards
10. News, notices and phone alerts
11. Rules page and host setup
12. Wording to fix when rebuilding

## 1. Theme names, colours and fonts

The rules are identical in every theme.

### Standard tone (`pg`)

| Item | The Castle | The Syndicate | Black Flag |
|---|---|---|---|
| App title | The Castle | The Syndicate | Black Flag |
| Subtitle | Faithful vs. Traitors | 1975 New York Dossier | Golden Age Privateer Log |
| Allies are called | The Faithful | The Family | The Crew |
| One Ally | Faithful | Made Member | Buccaneer |
| Traitors are called | The Traitors | The Feds | The Crown Spies |
| One Traitor | Traitor | Undercover Agent | Royal Navy Mole |
| Danger meter (8+ players) | Traitor Control | FBI Heat | Navy Pursuit |
| Morning | Breakfast | The Morning Paper | The Captain's Log |
| Mission phase | The Mission | The Job | The Voyage |
| Vote phase | The Round Table | The Sit-Down | The Parley |
| Night phase | The Turret | After Hours | Night Watch |
| Voted out | Banished | Pinched | Walked the Plank |
| Area for players who are out | Banished Hall | The Pen | Davy Jones's Locker |
| Last words | Parting Letter | Last Words | Message in a Bottle |
| Stamp: Ally | FAITHFUL | MADE | CREW |
| Stamp: Traitor | TRAITOR | WIRE | CROWN |
| Stamp: out | BANISHED | WHACKED | PLANKED |
| Stamp: safe | SHIELDED | CLEARED | ALL HANDS |
| Shared image heading | ALIBI: THE CASTLE — BREAKFAST LETTER | ALIBI: THE SYNDICATE — SPECIAL EDITION | ALIBI: BLACK FLAG — CAPTAIN'S LOG |
| House rule | House Rule: Talk in the main WhatsApp group. Private chats only for meetings agreed in the app, and no app screenshots. | Omertà Rule: Talk in the main WhatsApp group. Private chats only for meetings agreed in the app, and no app screenshots. | Pirate Code: Parley in the main WhatsApp group. Private chats only for meetings agreed in the app, and no screenshots. |

### Gritty tone (`gritty`)

Only the lines that differ from the standard tone.

| Item | The Castle | The Syndicate | Black Flag |
|---|---|---|---|
| Subtitle | Trust No One at the Table | Five Boroughs Under Siege | No Quarter Given |
| One Ally | Faithful | Syndicate Soldier | Corsair |
| Voted out | Banished | Whacked | Walked the Plank |
| Stamp: Ally | FAITHFUL | FAMILY | CORSAIR |
| Stamp: Traitor | TRAITOR | FED | NAVY |
| Shared image heading | ALIBI: THE CASTLE — OFFICIAL DISPATCH | ALIBI: THE SYNDICATE — LATE EDITION | ALIBI: BLACK FLAG — BROADSHEET |
| House rule | Oath of the Table: Private chats only for meetings agreed in the app, and no app screenshots. | Omertà: Talk it out in the main group. Private chats only for meetings agreed in the app, and no screenshots. | Dead men tell no tales: Private chats only for meetings agreed in the app, and no app screenshots. |

### Colours and fonts

| Use | The Castle | The Syndicate | Black Flag |
|---|---|---|---|
| `--color-bg` | `#0e1513` | `#141311` | `#0b1924` |
| `--color-surface` | `#17221f` | `#221f1a` | `#132838` |
| `--color-surface-alt` | `#21312c` | `#2e2921` | `#1c374c` |
| `--color-ink` | `#f3ece0` | `#f2e8cf` | `#f4ebd9` |
| `--color-ink-muted` | `#a4b5ae` | `#b5a88f` | `#9cb4c5` |
| `--color-accent` | `#942937` | `#b8322f` | `#c89b3c` |
| `--color-accent-2` | `#cfa852` | `#d4a348` | `#4ea8a6` |
| `--color-danger` | `#d44242` | `#d63834` | `#d9534f` |
| `--color-success` | `#57966e` | `#5b8a62` | `#5da678` |
| `--color-border` | `#2f443d` | `#463f33` | `#2c4c64` |
| `--font-display` | `'Outfit', system-ui, sans-serif` | `'Outfit', system-ui, sans-serif` | `'Outfit', system-ui, sans-serif` |
| `--font-body` | `'Plus Jakarta Sans', system-ui, sans-serif` | `'Plus Jakarta Sans', system-ui, sans-serif` | `'Plus Jakarta Sans', system-ui, sans-serif` |
| `--font-mono` | `'JetBrains Mono', ui-monospace, monospace` | `'JetBrains Mono', ui-monospace, monospace` | `'JetBrains Mono', ui-monospace, monospace` |

### Cutthroat twists

One of each kind is drawn per game.

| Theme | Twist | Text | Helps |
|---|---|---|---|
| The Castle | Candlelit Round Table | A storm dims the hall. Tonight’s Round Table votes are revealed anonymously. | Traitors |
| The Castle | High Stakes Table | If nobody has more than half the votes at the Round Table, the top 2 suspects face a runoff. | Allies |
| The Syndicate | Citywide Blackout | Con Edison blew a transformer. Tonight’s Sit-Down vote totals are revealed anonymously. | Traitors |
| The Syndicate | Grand Jury Subpoena | Tensions boil over — if nobody has more than half the votes, the top 2 suspects face a runoff. | Allies |
| Black Flag | Thick Fog | Pea-soup mist blankets the deck. Tonight’s Parley ballot totals are anonymous. | Traitors |
| Black Flag | Broadside | No quarter tonight — if nobody has more than half the votes, the top 2 suspects face a runoff. | Allies |

## 2. Mission screens

### Shared by every mission

| Where | Text |
|---|---|
| Tag beside the title | Answer any time today |
| Goal line | Pass goal: {goal} |
| Team line | Squad ({number}): {names} |
| Six players, Day 1 only | With 6 players, squads start earning Blurry Intel on Day 2. Tools and danger work as normal today. |
| Button | Lock In Mission Choice |
| While sending | Sealing Choice... |
| After locking in | {mission} — Locked In |
| Under it | Your choice is sealed. Submission order never affects the outcome. |
| Edit button | Change |

### Mission wheel and explanation card

Before a player sees the mission, a card walks them through it. A host setting, "Mission wheel", turns off only the first step.

1. **The wheel decides what you play today. Everyone sees the same spin.** Button: Spin the wheel. It shows the missions that fit the day. Skipped when only one does, as on Day 1 with 4 to 7 players.
2. The explanation card, the same for both sides. Button: Got it. Afterwards it stays under "How {mission} works".
3. If the mission needs a name drawn, the name wheel: Who's on the spot? / Today's team. Button: Go to the mission.

The card has five lines: Do, Pass (the pass goal with today's numbers), Win, Watch out, and If it fails: "One extra name goes on the next list of players who can be attacked (Shortlist)." With a danger meter: "The meter that earns them a stronger attack ({Danger}) goes up."

Shown here for Classic in The Castle:

| Mission | Do | Win | Watch out |
|---|---|---|---|
| The Alibi Lineup | Vote for the same player as your team, or gamble on a reward for yourself. | If the team passes, anyone who gambled gets a double vote (Extra Ballot). The team can also earn a private clue (Blurry Intel). | A Traitor on the team can secretly cancel out a vote. |
| The Short Straw | Choose how much to carry: 2 points, 1 point, or none. | Carry nothing and, if the team still passes, you could win a shield that blocks one normal attack (Night Shield). The team can also earn a private clue (Blurry Intel). | A Traitor can add less than they claim. If you carry 2, a shield can’t protect you tonight. |
| Watch Duty | Pick a job: keep watch, run supplies, or barricade yourself in. | If the team passes, whoever barricaded gets a shield that blocks one normal attack (Night Shield). The team can also earn a private clue (Blurry Intel). | A Traitor can look like they did a job when they really hid. |
| The Safehouse Drop | Pick one of four places. One is a trap and one hides a stash. Compare your private hints first. | Be the only one at the stash and you get a double vote (Extra Ballot). The team can also earn a private clue (Blurry Intel). | Hints are private, so someone can lie about theirs. |
| The Courier | Vote for a teammate to make the delivery. Then back the team, or take a cut for yourself. | Take a cut and you may get a private clue (Blurry Intel), or a shield that blocks one normal attack (Night Shield) if you’re the one chosen. | A Traitor can sink the delivery while looking helpful. |
| The Silent Veto | Decide whether to give up your vote tonight for the team. | If enough of you do, each one who gave it up gets a shield that blocks one normal attack (Night Shield). The team can also earn a private clue (Blurry Intel). | A Traitor can pretend to give theirs up. |
| The Blackmail File | Two players are in the spotlight. Expose both, or quietly protect one. | Protect someone who survives the night and you get a double vote (Extra Ballot). The team can also earn a private clue (Blurry Intel). | Protecting someone makes the mission harder to pass. |
| The Scapegoat Pact | Play clean, or skim protection for yourself. Then name who you think is skimming. | Be the only one to skim, without being named, and you get a shield that blocks one normal attack (Night Shield). The team can also earn a private clue (Blurry Intel). | If two of you skim, the mission fails. |
| The Pecking Order | Answer a playful question with the same name as your team, or make a side bet for yourself. | Bet on a different name and, if the team passes, you could win a double vote (Extra Ballot). Team players can earn a private clue (Blurry Intel). | A Traitor on the team can secretly cancel out a vote. |
| The Hand-Off | Vote for a teammate to win a crate, or skim it for yourself. | The crate holds a secret one-use reward (Tool). Skim and, if the team still passes, you get a double vote (Extra Ballot). | A Traitor can secretly take a vote off the leader. |
| The Stash | Hold back, reach for the stash, or guard it. Too many reaching and everyone loses. | If the room holds, someone who reached wins a secret one-use reward (Tool). One guard gets a private clue (Blurry Intel). | A Traitor can secretly add to the greed. |
| The Hot Seat | Someone wrote this answer before the game. Vote with the crowd for who it was, or bet on the real author. | A right bet, or a crowd vote, can win a double vote (Extra Ballot). | A Traitor can secretly cancel out crowd votes. |
| The Dragnet | Everyone tags the player they suspect most. | Catch a Traitor and everyone sees the most-tagged names. Someone who tagged them secretly wins a secret one-use reward (Tool). | If you miss, all the tags stay secret. |
| The Safe Harbour | Pick a safe house. Some of them will be raided, so spread out. | Pass and the next list of players who can be attacked (Shortlist) gets shorter. | The Traitors choose where to raid. |
| Split Clues | Everyone holds one private piece of the answer. Compare pieces in WhatsApp, then lock in what you think it is. | Solve it and the wheel picks one player for a secret prize (Mystery Prize). | A Traitor can lie about their piece. |
| The Chest | Secretly add one of your three cards to the chest. Then tell the group what it was. You can bluff. | Fill it and one player secretly gets a peek at some of the cards (Spyglass). | A bad card proves nothing. Some players are only dealt bad ones. |
| Hot Spot | One player answers a question in WhatsApp. A secret card tells them to be honest or make it up. Everyone else calls it. | Pass and someone who called it right wins a secret one-use reward (Tool). If you fail, the player on the spot does. | The card is dealt by chance, so bluffing doesn’t make someone guilty. |

### Plain words first

Special words are written as what they do, with the name in brackets: "a shield that blocks one normal attack (Night Shield)", "a double vote (Extra Ballot)", "a private clue (Blurry Intel)", "secret one-use rewards (Tools)", "who can be attacked (Shortlist)". The phrases are in `src/services/plainWords.ts`, and the rules page lists them under "What the words mean". Some lines quoted below still use the short names; apply the same rule to them.

### 2.1 The Alibi Lineup
- **Summary:** Pick a nominee together or place a Dark Horse Bet for an Extra Ballot.
- **Goal:** At least {half the team, rounded up} matching Team Votes on one player
- **Step 1:** Pick a nominee (majority Team Votes on the same nominee passes):
- **Step 2:** Choose your stance:

| Button | Text |
|---|---|
| Team Vote | Counts toward squad consensus to pass. |
| Dark Horse Bet | Doesn't count toward consensus, but if squad passes you earn an Extra Ballot tomorrow. |
| **Traitor only:** Split Ballot (decoy) | Cancels out one matching Team Vote. You are shown picking a name like everyone else, and if the team fails nobody sees who bet. |

### 2.2 The Pecking Order
- **Summary:** Answer a playful question together, or take a Side Bet for a Tool draw.
- **Goal:** At least {half the team, rounded up} matching Group Picks
- **Step 1:** Today's question (below), answered with the name of someone not on the team:

| Button | Text |
|---|---|
| Lock Group Pick | Counts toward squad pass · Earns private Blurry Intel. |
| Take a Side Bet | Doesn’t count toward pass · If squad passes, you may win The Audit if your pick was different. (Classic: an Extra Ballot) |
| **Traitor only:** Spoil Ballot (decoy) | Cancels out one matching Group Pick. You are shown picking a name like everyone else. |

The 20 questions. Everyone sees the same one, and none repeats in a game:

1. Who here would survive longest on a desert island?
2. Who here would accidentally join a cult out of pure politeness?
3. Who here is most likely to arrive 20 minutes early to the wrong venue?
4. Who here would talk their way out of a speeding ticket?
5. Who here could actually pull off winning The Traitors?
6. Who here packs three extra outfits for a two-day trip?
7. Who here would win an unexpected pub quiz tie-breaker?
8. Who here is most likely to forget why they walked into a room?
9. Who here would get befriended by a stray dog within five minutes?
10. Who here gives the most trustworthy-sounding completely wrong directions?
11. Who here is most likely to run out of phone battery at the worst moment?
12. Who here would calmly survive a zombie apocalypse by building a spreadsheet?
13. Who here takes the longest to pick something on Netflix?
14. Who here would accidentally reply-all to a company-wide email?
15. Who here is most likely to strike up a 20-minute chat with a stranger on a train?
16. Who here makes the boldest takeaway order without checking the menu?
17. Who here would be first to suggest getting a pet everyone definitely doesn’t need?
18. Who here could keep a straight face after telling a terrible joke?
19. Who here is most likely to buy something ridiculous online past 11 PM?
20. Who here would somehow come back from a quiet weekend away with a dramatic story?

### 2.3 The Short Straw
- **Summary:** Carry (+2, no protection tonight), Steady (+1), or Pocket a Ticket (0, Shield draw).
- **Goal:** At least {target} points: everyone Steady is just enough, and each Carry covers one slip
- **Line above the buttons:** Target total: {target}.

| Button | Tag | Text |
|---|---|---|
| Carry (+2) | No Night Shield tonight | Heavy lift for the squad, but you cannot be protected by a Night Shield tonight. |
| Steady (+1) | Safe +1, no downside | Reliable contribution with no downside. |
| Pocket a Ticket (0) | 0 pts · Night Shield draw | Contributes 0, but enters the Night Shield draw if the squad passes. |
| **Traitor only:** Skim (decoy · 0) | | Secretly adds nothing. Shows as Steady (+1), or as Pocket a Ticket if the team fails and Steady would give you away. |

### 2.4 Watch Duty
- **Summary:** Cover Keep Watch & Run Supplies with at most 1 Barricade Self.
- **Goal:** At least one Keep Watch, at least one Run Supplies, and no more than one Barricade

| Button | Text |
|---|---|
| Keep Watch | At least 1 Keep Watch is required to pass. |
| Run Supplies | At least 1 Run Supplies is required to pass. |
| Barricade Self | Guaranteed Night Shield if squad passes, but 2+ Barricades fail the mission. |
| **Traitor only:** Ghost Shift (decoy) | Counts secretly as Barricade Self while displaying as Keep Watch or Run Supplies. If that would give you away, you are shown as Barricade Self. |

After choosing Ghost Shift: "Display publicly as:" with the buttons Keep Watch and Run Supplies.

### 2.5 The Safehouse Drop
- **Summary:** Avoid the Trap and claim the Secret Stash alone, using private hints.
- **Goal:** Nobody in the Trap, and no more than one player in the Secret Stash
- **Line above the buttons:** Avoid the Trap (instant fail). Sole player in the Secret Stash on a passing squad earns Extra Ballot tomorrow.
- **Buttons:** Docks, Clocktower, Cellar, Greenhouse

Private hints:

| Hint | Text |
|---|---|
| Trap | Private Intel: {PLACE} is the TRAP — avoid it. |
| Stash | Private Intel: {PLACE} holds the SECRET STASH. |
| Safe place | Private Intel: {PLACE} is SAFE. |
| Traitor with Cover ID on | The trap hint above, so the screen looks like an Ally's. |

### 2.6 The Courier
- **Summary:** Elect a squadmate as Courier while deciding whether to Back the Squad or Take a Cut.
- **Goal:** At least {team size − 2, at least 1} of the others must Back the Squad
- **Step 1:** Elect a Courier (not yourself):
- **Step 2:** Choose your stance:

| Button | Text |
|---|---|
| Back the Squad | Helps the squad pass (and delivers cleanly if elected). |
| Take a Cut | If non-Courier & pass: private clue. If elected Courier: steals Night Shield. |
| **Traitor only:** Sink the Delivery (decoy) | Shows as Back the Squad, but cancels out one backer. If you are elected Courier, the delivery fails. Nobody is told which it was. |

### 2.7 The Hand-Off
- **Summary:** Vote which teammate wins a Crate Tool — or Skim the Crate for an Extra Ballot.
- **Goal:** At least {half the team, rounded up} votes for one teammate, who wins the Crate Tool
- **Picker:** Pick a teammate (cannot pick yourself):

| Button | Text |
|---|---|
| Back a Teammate | Majority pick wins the Crate Tool (Shield or Ledger). |
| Skim the Crate | Withholds your vote · If squad still passes, pocket Extra Ballot. |
| **Traitor only:** Rig the Crate (decoy) | Applies −1 to the leading recipient while displaying as a normal Back vote. |

### 2.8 The Silent Veto
- **Summary:** Enough squadmates must Surrender Tonight’s Vote (earning a Shield) to pass.
- **Goal:** At least {one player for teams of 3 or fewer, otherwise 2 players} must really surrender tonight’s vote
- **Line above the buttons:** Quota: {number} genuine vote surrender(s) required to pass.

| Button | Text |
|---|---|
| Surrender Tonight's Vote | Counts toward pass quota and earns Night Shield if the squad passes. |
| Keep My Vote | Keep your Evening ballot intact. |
| **Traitor only:** Phantom Martyr (decoy) | Shows as Surrendered Vote and adds 0 to quota. If the mission fails, it shows as Kept Vote and you can still vote. If it passes anyway, you lose tonight’s vote too, so nobody can tell. |

After surrendering: "Vote surrendered for tonight. Your choice is sealed."

### 2.9 The Blackmail File
- **Summary:** Expose both spotlighted outsiders or secretly Shield one for an Extra Ballot.
- **Goal:** At least {team size − 1} Expose Both picks
- **Line above the buttons:** Spotlighted outsiders: {name} & {name}.

| Button | Text |
|---|---|
| Expose Both | At least {number} Expose Both picks needed to pass. |
| Shield {name} (one button for each) | Earns Extra Ballot tomorrow if they survive tonight. |

There is no Traitor-only button: a Traitor shields someone.

### 2.10 The Scapegoat Pact
- **Summary:** Play Clean or Skim Protection while calling out who you think is skimming.
- **Goal:** No more than one player may Skim Protection
- **Step 1:** Choose your play:
- **Step 2:** Call out 1 squadmate you suspect might skim:

| Button | Text |
|---|---|
| Play Clean | 0 skimmers passes with squad Blurry Intel; calling out a sole skimmer cancels their Shield. |
| Skim Protection | Sole uncalled skimmer steals Night Shield. 2+ skimmers fail the mission! |

There is no Traitor-only button: a Traitor skims.

### 2.11 The Stash (everyone plays)
- **Summary:** Whole-room greed chicken: hold under the Greed Limit so Reach players win the Stash.
- **Goal:** No more than {limit} Greed in total, plus 1 for each Guard. Then {number} players who Reached win

| Button | Text |
|---|---|
| Hold Back | Safe play · Adds 0 to the room Greed Count. |
| Reach for the Stash | Adds +1 Greed · If room holds, winners draw Stash Tools. |
| Guard the Door | Raises Greed Limit by +1 · 1 random Guard gets private Blurry Intel if room holds. |
| **Traitor only:** Double-Dip (decoy) | Secretly adds +1 to the Greed Count. Shows as Hold Back, or as Reach if the room busts and Hold Back would give you away. |

### 2.12 The Hot Seat (everyone plays)
- **Summary:** Match the room on 1 anonymous Day 0 Q+A — or Snipe the true author for a Tool.
- **Goal:** At least {40% of living players, at least 2} Crowd votes for the same player
- **Card:** "Anonymous Day 0 Answer", then the question and the answer in quotes. The question is one of the 30 in section 4.
- **Step 1:** Pick a nominee:

| Button | Text |
|---|---|
| Vote With the Crowd | Counts toward the pass goal · If nobody snipes it right, 1 random Crowd voter wins Extra Ballot. |
| Snipe the Truth | Bet on the true author for Extra Ballot or Ledger (1 correct Sniper wins even if the room fails). If you wrote the answer, betting on yourself wins nothing. |
| **Traitor only:** Muddy the Waters (decoy) | Cancels out 1 Crowd vote (2 from 14 players) while you look like a Crowd voter. |

### 2.13 The Dragnet (everyone plays)
- **Summary:** Everyone tags a suspect. Trap a Traitor among the most-tagged and someone secretly wins a Tool.
- **Goal:** At least one {Traitor} must be among the {net size} most-tagged players
- **Picker:** Tag one suspect:
- **Note under the names:** A hit shows everyone the {net size} most-tagged names, stops tonight’s {Danger} rise, and one player who tagged them secretly wins a Tool. A miss keeps every tag sealed. (4–7 players: no {Danger} part. Classic: an Extra Ballot)

There is no Traitor-only button: a Traitor tags an innocent player.

### 2.14 The Safe Harbour (everyone plays)
- **Summary:** Spread across Safe Houses to dodge the Traitor Raid and shrink tonight’s Shortlist.
- **Goal:** At least {60, 65 or 55, by size}% of {Allies} must avoid the raided house (12 or more players: 2 raided houses)
- **Allies see:** Pick a Safe House to shelter in ({raids} will be raided):
- **Buttons:** House A, House B, House C, and so on
- **Traitor only, step 1:** Pick your public dummy shelter:
- **Traitor only, step 2:** Vote which Safe House to RAID (secret): with the buttons Raid House A, Raid House B, and so on

### 2.15 Split Clues (everyone plays, once a game)
- **Summary:** Everyone holds one piece of the answer. Compare pieces in WhatsApp, decide who to believe, then lock in your answer.
- **Goal:** At least {number} right answers if all {players} of you answer

| Question | Option | Private piece reads "Your piece: …" |
|---|---|---|
| Where | Cellar | it happened in the cellar |
| Where | Docks | it happened at the docks |
| Where | Tower | it happened in the tower |
| When | Dusk | it happened at dusk |
| When | Midnight | it happened at midnight |
| When | Dawn | it happened at dawn |
| What was taken (9+ players) | Letters | the letters were taken |
| What was taken (9+ players) | Keys | the keys were taken |
| What was taken (9+ players) | Jewels | the jewels were taken |

| Where | Text |
|---|---|
| A piece may be wrong | One piece in the group may be wrong through nobody’s fault, so a clash doesn’t prove a lie. |
| Every piece is right | Every piece dealt today is right. If two people clash, one of them isn’t telling the truth. |
| Message buttons | Tell the group (you can bluff): |
| Message sent to WhatsApp | My piece of today's puzzle: {piece}. What's yours? |
| After copying | Copied. Paste it in your WhatsApp group. |
| Answer picker | Your answer (everyone sees it when the vote opens): |
| **Traitor only** | Only your side sees this. The real answer: {answer}. {number} other players know the “{question}” part, so a lie could be spotted. If the room still solves it, the answer is shown and a lie is exposed. |
| **Traitor only**, nobody else has that part | Nobody else knows the “{question}” part. |

Everyone gets a message button for every option, true or false, so the buttons give nothing away.

### 2.16 The Chest (everyone plays, some games)
- **Summary:** Secretly add one of your three cards to the chest, then tell the group what it was. You can bluff. Fill it and one player secretly wins the Spyglass, a peek at some of the cards.
- **Goal:** The cards must add up to at least {number} if all {players} of you add one
- **Step 1:** Secretly add one of your cards: with three cards, each a Treasure (+1), Dud (0) or Curse (−2)
- **Note:** Hands are dealt by chance. Anyone can be stuck with bad cards, so a bad card doesn’t prove a side.
- **Step 2:** Tell the group it was (you can bluff): Treasure (+1), Dud (0), Curse (−2)
- **Note:** Everyone’s claims appear together when the vote opens.
- **After locking in:** You’re telling the group: {claim}. Button: Say it in WhatsApp now
- **Message sent to WhatsApp:** I put a {claim} in the chest. Who’s claiming the rest?
- **Spyglass, winner only:** Spyglass: you peeked at {n} of the other cards in the chest, in no order: {cards}. Only you know you have it.

Both sides see the same screen.

### 2.17 Hot Spot (everyone plays, some games)
- **Summary:** The wheel puts one player on the spot. They answer a question in WhatsApp, truthfully or not as their secret card says, and everyone else calls it.
- **Goal:** At least {number} right calls if all {players} of the others make one
- **Before watching the wheel:** The wheel has picked who’s on the spot. Tap Watch at the top of this screen to see it spin. Link: Skip the spin and show me
- **Wheel note:** You’re on the spot. Your question and secret card are in today’s mission. / They’re on the spot. Their question is in today’s mission.
- **On the spot:** You’re on the Hot Spot: {question}
  - Truth card: Give a real answer, however odd it sounds.
  - Bluff card: Make up an answer and sell it.
  - Note: Only you see this card, and it was dealt by chance. Don’t tell anyone what it says.
  - Buttons: Answer in WhatsApp, then I’ve answered in WhatsApp (If too few read you right, you win a secret reward. The team only passes if they do.)
- **Everyone else:** {name} is on the Hot Spot: {question}
  - A secret card told them to tell the truth or to bluff. They say they’ve answered, so check WhatsApp. / They haven’t marked their answer as sent yet. You can call it now and change it later.
  - Once they’ve answered and you’ve made a call, the message becomes: I’m calling bluff on {name}. Prove it! / I believe {name}. Who thinks they’re bluffing? (Button: Say so in WhatsApp)
  - Buttons: Ask them in WhatsApp, True story (They had the Truth card), Bluffing (They made it up)

Questions, one per game day:

1. What’s the strangest thing you’ve ever eaten?
2. What’s the worst haircut you’ve ever had?
3. Which famous person have you met or stood next to?
4. What’s the oddest job or chore you’ve ever done?
5. What’s the most lost you’ve ever been?
6. What’s the best thing you’ve ever won?
7. What’s the worst present you’ve ever been given?
8. What’s the strangest place you’ve ever fallen asleep?
9. What’s the silliest thing you were scared of as a child?
10. What hidden talent do you have?
11. What’s the worst meal you’ve ever cooked?
12. What’s the most ridiculous thing you’ve bought online?
13. What’s the longest you’ve ever queued for something, and why?
14. What’s your best encounter with a wild animal?
15. What did you get told off for at school?
16. What’s the worst thing you’ve ever worn to an event?
17. What’s the closest you’ve come to missing a flight or train?
18. What’s the oddest thing you’ve ever found?
19. What’s the most embarrassing thing you’ve said to a stranger?
20. What’s the strangest thing a neighbour has ever done?

### 2.18 Watching a mission

Shown to players who aren't on today's team.

| Where | Text |
|---|---|
| Title | You're watching today |
| Text | On the mission: {names}. You can't sabotage today, so if anything goes wrong, it wasn't you. |
| Question | Watchtower call: how will it go? |
| Note | A right call has a chance to win an Extra Ballot, which doubles your next vote. Everyone's call is shown with the results, so choose carefully. |
| Button | Lock in my call, then Update my call |
| Afterwards | Your call is in: {clean or sabotaged}. You can change it until the mission closes. |

## 3. Mission results, clues and Tools

### Result lines

Each starts with the team name. In games with a danger meter, a failure ends with " (+{n}% Danger)", or " (Near miss: +{n}% Danger)" when it was one choice short.

| Mission | Pass | Fail |
|---|---|---|
| Alibi Lineup | Passed: enough Team Votes matched on {name}. | Failed: needed {n} matching Team Votes. |
| Pecking Order | Passed: enough Group Picks matched on {name}. | Failed: needed {n} matching Group Picks. |
| Short Straw | Passed: the team carried enough (needed {n}). | Failed: the team didn't carry enough (needed {n}). |
| Watch Duty | Passed: Watch Duty covered. | Failed: Watch Duty wasn't covered. |
| Safehouse Drop | Passed: Safehouse drop succeeded. | Failed: Safehouse compromised. |
| Courier | Passed: {name} delivered cleanly. | Failed: the delivery didn't arrive (it needed {n} backing the Courier). |
| Hand-Off | Passed: {name} received the Crate Tool. | Failed: Crate lost (needed {n} votes for one teammate). |
| Silent Veto | Passed: enough of the team surrendered tonight's vote. | Failed: needed {n} genuine vote surrenders (got {n}). |
| Blackmail File | Passed: {n}/{team} exposed both dossiers. | Failed: needed {n} Expose Both (got {n}). |
| Scapegoat Pact, nobody skimmed | Passed: All players played Clean. | Failed: {n} players skimmed protection. |
| Scapegoat Pact, one skimmer | Passed: 1 player skimmed protection (no squad Intel). | |
| Scapegoat Pact, skimmer caught | Passed: {name} skimmed, but was called out — Shield cancelled! | |
| Stash | Room Held! ({n} Reached, Limit {n}). | Stash Busted! {n} Reached, Limit {n}. |
| Hot Seat | Room Passed: enough of you agreed. Author: {name}. | Room Failed: needed {n} matching Crowd votes. Author: {name}. |
| Dragnet | DRAGNET HIT: At least one Traitor is among [{names}]! One player whose tag landed in the net secretly won a Tool. | DRAGNET MISSED — Trail went cold. Tags remain sealed. |
| Safe Harbour | Passed! Enough Allies dodged the raid. Tonight’s Shortlist shrinks by 1! | Safe Harbour breached! Too many Allies were caught in the raid. |
| Split Clues | Solved! The answer was {answer}. Who told you something different? The wheel has spun for a Mystery Prize. | Not solved: too few right answers. The real answer stays sealed. |
| The Chest | The chest was full enough! It needed {n}. One player secretly won the Spyglass and peeked at some of the cards. | The chest wasn’t full enough. It needed {n}. The cards stay sealed. |
| Hot Spot | You read them right! {name} had the {Truth or Bluff} card, and {n} of {calls} called it. One of them secretly won a reward. | {name} had the {Truth or Bluff} card, and only {n} of {calls} called it (needed {n}). {name} secretly won a reward for it. / Nobody made a call. {name} had the {Truth or Bluff} card. |

If The Safe Harbour can't shrink the Shortlist, it says: "Passed! Enough Allies dodged the raid. Tonight’s passive Night Danger is frozen (+0%)!"

### How each choice is shown to the group

Decoys always appear as an ordinary choice.

**After a failure**, the Alibi Lineup, Pecking Order and Hot Seat show only the names picked, not who bet or sniped, and the Hand-Off shows "Sealed" for everyone. Otherwise the shown votes could add up to a pass, which would prove sabotage.

| Mission | Labels |
|---|---|
| Alibi Lineup | {name} (Team Vote), {name} (Dark Horse Bet) |
| Pecking Order | {name} (Group Pick), {name} (Side Bet) |
| Short Straw | Carry (+2), Steady (+1), Pocket a Ticket (0) |
| Courier | {stance} · voted {name}; for the Courier: Courier (Sealed) · voted {name}. After a failure: Sealed · voted {name}, and Courier · voted {name} |
| Hand-Off | Backed {name}, Skim the Crate |
| Silent Veto | Surrendered Vote, Kept Vote |
| Blackmail File | Expose Both, Shield {name} |
| Scapegoat Pact | Play Clean, Skim Protection, each with who they called out |
| Stash | Hold Back, Reach for Stash, Guard the Door |
| Hot Seat | {name} (Crowd), {name} (Snipe) |
| Dragnet | Hit: [{names}] on a hit; nothing on a miss |
| The Chest | Says {claim}, Added no card |
| Hot Spot | On the spot ({Truth or Bluff} card), Called it true, Called a bluff, Made no call |

### Private clues

The card is headed "Private intel".

| Clue | Used by |
|---|---|
| Blurry Intel: At least one of [{names}] is Hidden. | Most missions |
| Blurry Intel: Between {name} and {name}, at least one is Loyal. | Most missions |
| Blurry Intel: Among players who did NOT vote for {name}, at least one is Hidden. | Short Straw |
| Blurry Intel: Another squad today suffered a Hidden-caused failure. | Courier |
| Blurry Intel: No other squad suffered a Hidden-caused failure today. | Courier |
| Blurry Intel: Among players who kept their vote across all squads today, {n} are Hidden. | Silent Veto |
| Blurry Intel: {name} and {name} are on the SAME team. (or DIFFERENT teams) | Blackmail File |
| Blurry Intel: Among living players who have NEVER been on a failed mission, at least one is Hidden. | Scapegoat Pact |
| Blurry Intel: No clear pattern emerged outside your squad today. | When no true clue fits |

### Tools

| Tool | Text in the Ledger | Result |
|---|---|---|
| Extra Ballot | 2x weight on next evening vote | The vote counts twice |
| The Audit | Use it at night: are 2 players on the same side? | The Audit: {name} & {name} are on the SAME SIDE. (or DIFFERENT SIDES) |
| The Ledger, vote | Use it at night: see a vote or count a squad | The Ledger (Ballot): {name} voted for {name}. |
| The Ledger, team | Same as above | The Ledger (Squad): {team} contained {n} Hidden operative(s). |

Night Shield results are in section 10.

## 4. Joining and Day 0

| Where | Text |
|---|---|
| Invite page | Hosted by {host} |
| Room code box | Enter your 3-word game code (e.g. amber-castle-fox) or paste a link to pick your name & PIN. |
| PIN help | Your PIN lets you rejoin your exact seat if you accidentally close the game, switch browsers (e.g. WhatsApp → Chrome/Safari or the installed app), or change devices. |
| Too late | The join deadline for this game has passed or the game has already started. |
| Day 0 title | Day 0 • Quick Setup |
| Card title | Get Ready for Day 1 |
| Card text | Add a photo, pick your preference, and answer {n} quick prompts (~1–2 mins). Daily check-ins after this take under a minute. |
| Photo button | Upload Selfie (Castle Portrait), (Mugshot) or (Wanted Poster), by theme |
| Side preference | Do you want to be a {Traitor}? |
| Preference answers | Yes, Either, Prefer {Ally} |
| Preference help | Privately weights the random role draw when Day 1 begins—picking "Yes" makes you more likely to be chosen as a {Traitor}, while "Prefer {Ally}" lowers the chance. Never guaranteed, so nobody can deduce roles. |
| Question button | Swap question |
| Answer box | Keep it short & punchy... |
| Two Truths title | Two Truths & a Lie |
| Two Truths text | Two true facts about you and one believable lie. Your team-mates may have to spot the lie in a mission. |
| Two Truths boxes | Truth #1..., Truth #2..., The Lie... |
| Button | Submit & Ready Up, then Update My Answers |
| Saved | You’re all set! You can still edit your answers anytime before Day 0 closes. In the group, one-liners beat essays: @mention someone when you want an answer, and mute the chat whenever you’re busy. |

### The 30 Day 0 questions

Each player gets two: one from the first two groups and one from the last two. "Swap question" stays in the same group.

**Right now**

1. What is the closest object (other than your phone) to your left hand right now?
2. Describe the last photo in your camera roll in five words.
3. What's the last thing you bought online?
4. What's the last thing you ate or drank?
5. What's the last thing you searched on Google or YouTube?
6. What's the last song or podcast you listened to?
7. How many alarms do you set in the morning—and how many do you actually snooze?

**Habits**

8. What's your exact go-to order at a café or takeaway?
9. What's your ultimate "can't be bothered to cook" dinner?
10. What's your go-to snack when you open the cupboard at 9 PM?
11. What's one everyday chore you always put off until the last possible second?
12. Describe your ideal Sunday afternoon in five words.
13. What's a small everyday sound or habit that quietly winds you up?
14. What's a hobby, sport, or game you enjoy—even if you're not great at it?
15. What's one skill or hobby you'd genuinely like to get better at this year?

**Tastes**

16. What's a really popular food or drink you just don't like?
17. What's a TV show, film, or game you'd happily recommend to anyone?
18. What's a flavour of crisps, chocolate, or ice cream that belongs in the bin?
19. What's one household item that's always worth paying extra for the good version?
20. What's a smell you genuinely love?
21. What's a band, artist, or album you never get tired of?
22. What's a small everyday comfort that always improves your day?
23. What's a seasonal thing (summer, autumn, winter, or spring) you look forward to most?

**Pick one**

24. You get a completely free weekday off tomorrow with zero chores—what are you doing?
25. Someone hands you £100 that has to be spent purely on fun today—what do you buy?
26. You're in charge of the music for a three-hour road trip—what's the first track you put on?
27. If you had to eat the exact same breakfast every morning for a year, what are you picking?
28. If you could add one dream room to your house with an unlimited budget, what is it?
29. If you could be front-row at any live concert, match, or show (past or present), what are you picking?
30. If you could instantly play one musical instrument brilliantly, which one?

## 5. Roles and pop-up guides

### Role reveal

| Step | Text |
|---|---|
| Before | Eyes Only · Your Secret Role · Make sure nobody else can see your screen before you reveal which side you are on. |
| Buttons | Tap to Reveal My Role, Not now |
| Closing button | Got It — Hide My Role |

| Theme | Ally | Traitor |
|---|---|---|
| The Castle | YOU ARE FAITHFUL: Find the Traitors and banish them before it is too late. | YOU ARE A TRAITOR!: Work in the shadows and avoid getting banished. |
| The Syndicate | YOU ARE FAMILY: Work together, spot the Feds, and vote them out. | YOU ARE A FED!: Stay undercover and outlast the Family. |
| Black Flag | YOU ARE LOYAL CREW: Keep the ship clean and uncover the Crown Spies. | YOU ARE A CROWN SPY!: Sabotage the voyage and avoid the plank. |

**Ally tips**
- Play clean: Complete your daily missions and watch which teams get sabotaged.
- Compare clues: Use News & Clues and Records to spot patterns and vote out the {Traitors}.

**Traitor tips**
- Blend in: Act just like the {Allies} in group chat and at the {Vote}.
- Sabotage & Strike: You can sabotage missions during {Mission} and pick a target during {Night}.
- Stay safe in public: Tap the top-left logo anytime to switch on Cover ID if someone glances at your phone.

### Pop-up guides

One opens the first time a player reaches each phase. Each has "Do this", "Why" and a third line headed "Tools" (4–7 players) or "Tools & Danger" (8 or more). The buttons are "Got it" and "Don't auto-show guides".

| Phase | Title | Do this | Why | Third line |
|---|---|---|---|---|
| Mission | {Mission} • Team Mission | With 4–7 players: Squad members answer today’s challenge ({Traitors} can quietly sabotage). Any Observers watch from the Watchtower, can play along. With 8 or more: Answer today’s challenge. {Allies} try to hit the goal; {Traitors} can quietly throw or sabotage it. | Every mission choice button shows the exact pass requirement and consequence. | With 4–7 players: Clean wins grant private Blurry Intel and Tools. A failure adds a name to tonight’s Shortlist. With 8 or more: {Danger} only moves up. Clean wins grant private Blurry Intel and Tools. |
| Mission, Day 2 | The Shortlist Is Live | Only players on today’s public Shortlist can be targeted by {Traitors} overnight. Watch who they listed — up to 1 {Traitor} may sit on it as cover. | As above | As above |
| Full danger meter | Danger Reload • Shield-Piercing Bullet | {Danger} hit 100% and reset to 40%, unlocking a Shield-Piercing Bullet. Standard Night Shields cannot stop it tonight. | As above | As above |
| Vote, Day 1 | {Vote} • Blind Vote | Day 1 requires a strict >50% majority of living players to banish someone. If nobody hits majority, no one leaves. Every ballot is revealed afterwards. | Eliminate {Traitors} before they outnumber you or reach the Finale. | Check Who Picked What and your private Blurry Intel before locking in your vote. |
| Vote, later days | {Vote} • Blind Vote | Debate in WhatsApp, then cast your secret vote. A tie goes to a one-hour revote, and sides are revealed in the morning. | As above | As above |
| Night | {Night} • Private Check-In | Everyone checks in and privately guesses who the night will hit. | Everyone taps at night so nobody can spot secret night roles. | Night 1 has no Bullets — only the opening Shortlist is nominated. From Night 2: Use any earned Audit or Ledger tool before morning. |
| Finale | Finale • One Last Vote | Name {number} suspects. The most-named go, then sides are revealed one at a time. | Catch every remaining {Traitor} to win — miss even one and {Traitors} take it. | All roles and Debrief awards unlock right after this vote. |

The line at the top of the Today screen:

| When | Text |
|---|---|
| Day 0 | Complete your Day 0 setup below. |
| Mission | Lock in your mission below. |
| Watching | You're watching today: make your Watchtower call below. |
| Vote | Cast your secret vote below. |
| Silenced | You’re silenced: no vote this evening. Make your case in WhatsApp. |
| Night | Lock your quick night check-in below. |
| Finale | Cast your final vote below. |
| Out | You're out — follow along in {area for players who are out}. |

## 6. Daytime cards

### Trust and suspect (from Day 2, under the heading "Optional")

| Where | Text |
|---|---|
| Title | Who do you trust? |
| Text | Everyone picks in private. When the vote opens, all the picks are shown together with your name on yours. You can bluff. |
| Pickers | I trust, I suspect |
| Button | Lock in my picks, then Change my picks |
| Saved | Saved. Change it any time before the vote |
| Shown when the vote opens | What everyone said today: {name} trusts {name}, suspects {name} |
| Voted for someone they trust | Then voted for the player they said they trust. |
| Voted for someone else | Then voted for {name}. |
| Didn't answer | Didn't say: {names}. |

### Team leader (evening and night)

| Where | Text |
|---|---|
| Title | Tomorrow’s leader: {name} |
| Leader | Choose {n} players for tomorrow’s mission. You can include yourself. Everyone sees your picks, so be ready to say why. |
| Leader's button | Pick {n} more, then Announce this team |
| Others, before | They choose {n} players for tomorrow’s mission, and everyone sees who. If they don’t choose, the wheel does. |
| Others, after | They can change this until morning. Ask them why they chose these players. |
| Everyone plays tomorrow | Everyone plays together tomorrow, so there is no team to pick. |

With more than one team, "mission" becomes "first team".

### Name wheel

| Where | Text |
|---|---|
| Titles | Tomorrow’s leader / Today’s team / Mystery Prize / Hot Spot |
| Before watching | {title}: the wheel has spun. Button: Watch |
| Under the title | Everyone sees the same spin |
| While turning | Spinning… Button: Skip the spin |
| Leader, you | You pick tomorrow’s team, and everyone sees who you choose. Button: Pick the team |
| Leader, others | They pick tomorrow’s team, and everyone sees who they choose. |
| Team | The leader’s team had places to fill, so the wheel chose. |
| Mystery Prize, you | You won! Find out what it is under My Active Perks in your private tab. Tell the group the truth, lie, or say nothing. |
| Mystery Prize, others | Only they know what they won. Ask them, but they don’t have to tell the truth. |
| Final reveal, second tie | Still tied. The wheel decides who goes |
| Records | Mystery Prize: {name} won it on the wheel |

### Private meetings (from Day 2, under the heading "Optional")

| Where | Text |
|---|---|
| Title | Private meetings · {n} left today (or All taken) |
| Text | Ask one player to talk privately on WhatsApp. If they say yes, everyone sees that you met. All other game talk stays in the group. |
| Waiting | Waiting for {name} to say yes. You can ask someone else instead. |
| Request | {name} wants to talk privately. Only you can see this until you say yes. |
| Answers | Meet, Not today |
| Agreed | Message {name} privately on WhatsApp until the vote closes. Everyone knows you met, but not what was said. |
| Public line | {name} and {name} are meeting today, later "met today" |

### Question of the day

The app shows the first one that fits, with a button to share it.

**When the vote opens:**

1. {names} failed {mission}. Who’s explaining themselves first? (teams of up to 3)
2. {names} suspect {name}. {name}, any defence?
3. We didn’t solve Split Clues. Whose piece didn’t add up? / We solved Split Clues. Did anyone’s piece not fit the answer?
4. The chest came up short. Whose claim don’t you believe?

**Otherwise:**

1. {names}: your mission failed. What did you each choose?
2. {name} was attacked last night. Why do we think the {Traitors} went for {name}?
3. {name}, you voted for {name}. What made you suspicious?
4. Day 1: First impressions: who do you trust least so far, and why?
5. Otherwise: Who has been quietest in the chat today, and why might that be?

### Results message (when the vote opens)

Button: Send today’s results to WhatsApp. It writes, leaving out anything that doesn't apply:

> Day {n} results
> {mission}: passed (or failed)
> {name}: {choice} · {name}: {choice} (up to 6 players)
> Most suspected: {name} ({n}) · Most trusted: {name} ({n})
> Tomorrow’s leader: {name}
> {today's question}
> Vote in the app before it closes.

### Players who are out

| Where | Text |
|---|---|
| Title | Eliminated Lounge |
| Text | Lock your Ghost Detective pick, leave your final words, or chat with other eliminated players. |
| Last words | Lock your final words before entering {area} chat. Everyone sees them, so don’t say which side you were on. (second sentence only on the night after a vote) Box: Leave your parting clue or bluff... |
| Ghost Detective | Lock in who you think is one of {Traitors} for the Ghost Detective award on the Debrief screen. |
| Predictions title | Day {n} predictions |
| Predictions text | Call each result before it comes in. Missions score 1 point, the vote scores 2. The best score wins The Oracle award. It never affects the game, so keep your calls out of the group chat. |
| Mission choices | All pass, At least one fails |
| Vote choices | Pick who goes..., Nobody, or a name |
| Closed | Predictions open again when the next day starts. |

### Bringing in a stand-in (host)

| Where | Text |
|---|---|
| Title | Bring in a stand-in |
| Text | {name} has missed {n} votes in a row. Someone new can take over the seat and its secret side. One more missed vote removes the player. |
| Box and button | Stand-in's name, Make link |
| After | Send it only to {name}. It works once, for 24 hours. Don't open it yourself: it shows their secret side. |

## 7. Vote and reveal

| Where | Text |
|---|---|
| Help | Vote secretly for the player you suspect is on the Hidden team. The player with the most votes is eliminated. A tie goes to a one-hour revote. Their side is revealed in the morning. |
| Skip | Skip: vote for no one |
| Buttons | Lock vote: {name}, Change vote to {name}, Lock in: no vote |
| After | Your vote is in: {name}. You can change it until the deadline. |
| Reason | Why? (optional, everyone sees it with your vote) |
| Reason boxes | What gave them away? (or, with no vote: Why no vote?) |
| Reason not saved | Your vote is in, but your reason wasn’t saved. Try again. |
| Away | Away today (not voting) |
| Away help | Tap this if you can't vote today (up to {n} uses per game). Your vote is skipped without penalty and shows a neutral "Away Today" badge on the Roster. |
| Silenced | You've been silenced: no vote this evening. You were hit last night. You can still argue your case in WhatsApp, and you can vote next time. |
| Revote | Revote (one hour): the first vote didn't settle it. Vote again between {names}. |
| Banished player | You've been voted out. Keep your side secret. The group finds out in the morning, so say nothing about it in WhatsApp tonight. |
| Banished, last two days of Cutthroat | Nobody learns which side you were on until the game ends, so don’t say in WhatsApp. |

**Results**

| Result | Text |
|---|---|
| Voted out | {name} received the most votes ({n}). |
| Day 1 majority | {name} reached a Day 1 majority ({n}/{players}). |
| Day 1, nobody out | Day 1 ended with no strict majority (needed {n}/{players}) — no one banished. All ballots revealed. |
| No votes | Nobody was voted for. |
| Reveal stamp | The theme's "out" stamp, or NO ELIMINATION |
| Under it | Their side is revealed in the morning. |

## 8. Night

### Everyone

| Where | Text |
|---|---|
| Shortlist title | Tonight's Shortlist |
| Shortlist text | Only these players can be hit tonight. {Traitors} chose them, and one of the names may be one of their own. (12 or more players: "shot" in place of "hit") |
| After a failed mission, 4–7 players | A mission failed yesterday, so they got an extra name. |
| Piercing Bullet ready | A Shield-Piercing Bullet is loaded: a Night Shield won’t stop it. |
| Check-in help | Everyone checks in each night, whichever side they are on, so nobody can tell who is doing what. You can change your check-in until the night ends. |
| Night 1 guess | Who will be on the first Shortlist? |
| Later guesses | Who gets hit tonight? (first option: Nobody) |
| Guess help | Just for fun: right guesses count toward an award when the game ends. Your result appears in your Ledger in the morning, and nobody else sees it. |
| Cover ID reminder | Using Cover ID? Turn it off (tap the logo) before you lock in. |
| Button | Lock Night Check-In |
| Done | Your check-in is in. Your guess: {name} (or nobody gets hit) |

### Traitor only

| Where | Text |
|---|---|
| Team | Your team: {names}. Agree your plan in the covert chat; the most-picked names win. |
| Step 1 | 1. Fire tonight? · Bullets: {n} (plus "+ {n} piercing") |
| Night 1 | No shooting on Night 1. Choose the Shortlist below. |
| Can't fire | You can’t fire tonight. Choose the next Shortlist below. |
| No target | Nobody you can shoot is on the Shortlist tonight. |
| Target buttons, 4–11 players | Silence {name}, Take out {name}, and "(bluff)" after their own side |
| Target buttons, 12+ players | Shoot {name} |
| Don't fire | Hold fire (keep the Bullet) |
| Silencing | A first hit costs them tomorrow's vote. A second hit, or a piercing Bullet, takes them out. Silencing your own side makes you look like a victim. |
| Step 2 | 2. Tomorrow's Shortlist ({n}/{size}) |
| Step 2 text | Everyone sees these names, and only they can be shot tomorrow night. You can include one of your own team as cover. Empty places are filled at random. |
| Extra name | A mission failed today, so you get an extra name. |

### Using a Tool

| Tool | Text |
|---|---|
| Use The Audit | Pick two players to learn whether they are on the same side. One use. |
| Use The Ledger | See how one player voted this evening, or how many {Traitors} were in their squad today. One use. |
| Keep it | Save it for another night |

## 9. Finale, end screen and awards

### Finale

| Where | Text |
|---|---|
| Host's form | Live finale: Pick when the finale vote closes, so you can all be on a call for the reveal. Without a time, it closes at the usual evening time. |
| Form buttons | Set time, Use the usual time |
| Before the finale | If the game reaches the finale, be there live: {time}. Voting closes and the reveal starts then. |
| Pop-up | The Final Vote is open! {n} players left, and {n} are {Traitor}s. One vote decides it: name {n} suspects, and write a final plea if you want one. |
| Card title | {n} {Traitor}s are left (or 1 {Traitor} is left) |
| Card text | Voting closes {time}, then the sides are revealed one at a time. |
| With a live time | The host picked this time so you can all be there live. |
| Plea | Your final plea (optional) · Why should they trust you? |
| Plea button | Save my plea, then Plea saved |
| When pleas appear | Everyone's pleas appear together at about {time}. |
| Nobody wrote one | Nobody wrote a plea. |
| Vote help | One vote decides the game. The {n} most-named players go together. {Allies} win only if every {Traitor} is caught. A tie for the last place goes to a one-hour revote, then the wheel decides. Extra Ballots don’t count here. |
| Warning | Miss even one {Traitor} and they win. |
| Vote button | Select {n} more suspects, then Lock in my final vote |
| Revote | Tied. Vote again (one hour) between {names}. If it ties again, it’s decided at random. |

### Reveal

| Step | Text |
|---|---|
| 1 | The final ballots are sealed… |
| 2 | The reveal starts in {time}… |
| 3 | Finalists Unmasked · Identity {n} of {n} |
| Last two | Hold Your Breath… · Two identities left to reveal… · Silence around the table… who is telling the truth? |
| Beside a name | Sent out by the final vote |
| Winner | {Allies} Win! or {Traitors} Win! |
| Button | See Full Debrief |

### Why the game ended

| Ending | Text |
|---|---|
| All Traitors out early | All Hidden operatives were eliminated! |
| Traitors match Allies in number | Hidden operatives achieved numerical parity. |
| Finale, all caught | The Final Dossier arrested [{names}] — every Hidden operative was caught! |
| Finale, one or more missed | The Final Dossier arrested [{names}] — {n} Hidden operatives slipped through! |

### End screen
- Headings: Case Closed, How it happened, True Identities
- Traitors: Still hiding at the end, Caught along the way. If all were caught: None. Every last one was caught.
- Play again: Say yes and you'll be put straight into the next game's lobby when voting closes. The "no" button is "Not this time".
- For the host: The new game keeps this game's settings. You can change them, and anyone else can still join with the new link, in the lobby before it starts.

### Awards

| Award | Line under it |
|---|---|
| Ghost Detective | Named a {Traitor} from beyond the grave. |
| The Oracle | Went out, then saw it all coming. |
| Master of Disguise | The {Traitor} nobody saw coming. |
| Bloodhound | Kept voting for the right people. |
| Sharpest Eye | Their private suspect list was spot on. |
| Light Sleeper | Kept guessing what the night would bring. |
| Chief Saboteur | Wrecked missions and kept a straight face. |
| Mission MVP | Turned up and got the job done. |
| Right Person, Wrong Day | Called it before anyone would listen. |
| Escape Artist | The votes kept coming. They kept surviving. |
| Photo Finish | Went home by the narrowest of margins. |
| Change of Heart | Kept everyone guessing, including themselves. |
| Lone Wolf | Marched to the beat of their own ballot. |
| Trust Issues | Suspicious of everyone. Just in case. |
| Crowd Pleaser | Always on the winning side of the vote. |
| Suspicion Magnet | Something about that face. |
| Teflon | Not a single vote stuck to them all game. |

For anyone who wins none of these:

| Award | Line under it |
|---|---|
| Steady Hand | Picked a lane and stuck to it. |
| Gone Too Soon | The game was quieter without them. |
| Along for the Win | Made it to the end on the winning side. |
| Good Sport | Played it to the very end. |

## 10. News, notices and phone alerts

### Morning news (everyone)

| Event | Text |
|---|---|
| Silenced, title | {name} was silenced overnight! |
| Silenced, text | Still in the game, but no vote this evening. A second hit takes a player out. |
| Out, title | {name} was eliminated overnight! |
| Out, text | {name} was eliminated in the night. |
| Out, piercing Bullet | {name} was eliminated by a Shield-Piercing Bullet. |
| Shield worked | A Night Shield blocked a Bullet in the dark. |
| No shot, title | A quiet night — nobody was attacked |
| No shot, text | A quiet night — a fresh Shortlist has been posted. |
| After Night 1 | The Shortlist has been posted for Day 2. |
| After a shot | A fresh Shortlist has been posted for tomorrow. |
| Side revealed | Voted out yesterday: {name} was one of {Allies}. (or one of {Traitors}) |

### Evening news (everyone)

| Event | Title |
|---|---|
| All passed | Clean sweep — all missions succeeded! |
| Failed, whatever the cause | {team} failed {mission}. (two or more: {teams} failed their missions) |
| Watchers | Observers ({names}) watched, so they weren’t part of it. |
| Voted out | {name} was {voted-out word}! · Their side is revealed in the morning. |
| Nobody out | No one was {voted-out word} today |

### Private notices

| Notice | Why | What it means |
|---|---|---|
| You've been silenced | You were hit overnight. You are still in the game. | You miss this evening's vote, unless it's the finale. Everyone votes in the finale. / You can still talk, play missions and check in at night. / A second hit takes you out. |
| You were attacked, but protected | Someone attacked you overnight, but you had protection, so nothing happened to you. | Your protection is now used up. / The morning news says someone survived thanks to protection. It does not say who protected you. |
| You're out of the game | You were attacked overnight and are now out. | You can still follow the game on the {area} tab. / Please don't tell players who are still in anything you've learned. |
| You were voted out | You got the most votes at the evening vote ({n}), so you are out. | As above |
| You've missed {n} votes | You didn't vote this evening. | Miss {n} more in a row and you'll be removed from the game. / Vote every evening, even if you're not sure. You can pick no one if you prefer. |
| You've been removed for missing votes | You missed {n} evening votes in a row, so the game removed you. | As for being out |

### Phone alerts

They never mention sides, roles or who was hit.

| When | Text |
|---|---|
| Day 0 opens | The game has started: fill in your Day 0 dossier. |
| Day 1 | Day 1 has begun — lock in today's mission. |
| Later mornings | {Morning} is out — see what happened overnight and lock in today's mission. |
| Morning, players who are out | {Morning} is out. See what happened overnight. |
| Vote opens | Voting is open. Cast your ballot. |
| Revote | Revote (1 hour): the first vote didn’t settle it. Vote again. |
| Night | Ballots are sealed — watch the reveal and complete your 2-min night check-in. |
| Night, players who are out | Ballots are sealed. Watch the reveal. |
| Finale | The final vote is open. |
| Final revote | Final revote (1 hour): the last places tied. Vote again. |
| Game over | Game over. See who was who. |
| Day 0 reminder, 2 hours left | Day 0 closes soon. Finish your dossier. |
| Reminder, up to an hour left | About {n} min left to lock in your move. |

## 11. Rules page and host setup

### Winning
- **{Allies}:** Eliminate all {Traitors} before they match everyone else in number, or catch the last of them at the finale.
- **{Traitors}:** Match everyone else in number, or have at least one of you survive the finale.
- **8 or more players, added for {Traitors}:** A full {Danger} doesn't win the game, but it earns a Bullet that beats Night Shields.
- **8 to 11 players, the end of that line:** and takes a player out at once.

### Rules in this game

| Rule | Text |
|---|---|
| Shortlist & Bullets | Each night {Traitors} name a public Shortlist for the next night, and can only hit someone on it. They start with {n} Bullets. Night 1 only sets the Shortlist; from Night 2 they can fire one a night. A Night Shield blocks a normal Bullet. |
| Added, 4–11 players | A first hit only silences: that player can't vote the next evening. A second hit takes them out. {Traitors} can silence one of their own as a bluff, so it proves nothing. |
| Failed missions, 4–7 players | If any mission fails, {Traitors} put one extra name on that night's Shortlist. Small games have no {Danger} meter. |
| Danger, 8+ players | Failed missions add {n}%, or half if the team was one choice short, up to {n}% a day. Each night adds {n}%, unless every mission passed that day. A tied vote adds {n}%. At 100% {Traitors} earn a Bullet that beats Night Shields, and it drops to 40%. |
| Mission answer reveals | Once missions close, everyone sees what each player answered (never who sabotaged). |
| Last words | Anyone voted out leaves a short parting message for the group. |
| Day 1 majority | On Day 1 someone only goes if more than half of all living players vote for them. After that, the most votes is enough. A tie goes to a one-hour revote between the tied players, and if that ties too, nobody goes. |
| The finale | One last vote. Everyone names as many suspects as there are {Traitors} left, and the most-named go together. {Allies} win only if every one is caught. A tie gets a one-hour revote, then the wheel decides. An hour before it closes, everyone’s one-line plea appears. The host can pick the closing time so you can all watch the reveal live. |
| Team leader | Each evening someone new is named leader and picks tomorrow's mission team. Everyone sees the picks. If they don't choose, the wheel does. |
| Split Clues | Once a game, the whole group plays together. Everyone gets one private piece of the answer, and you compare them in WhatsApp. Solve it and the wheel picks one player still in to win a Mystery Prize: a Night Shield or an Extra Ballot. Everyone sees who won, but only they know what it is. |
| The Chest | In some games, everyone secretly adds one of three private cards to a chest: Treasure +1, Dud 0 or Curse −2. You then tell the group what you added, and you can bluff. If the chest is full enough, one player secretly wins the Spyglass and sees up to three of the other cards, without names. Anyone can be dealt only bad cards. |
| Hot Spot | In some games, the wheel puts one player on the spot. They answer a question in WhatsApp, and a secret card tells them whether to be truthful or make it up. Everyone else calls it true or a bluff. If at least half are right, one of them secretly wins a reward. If not, the player on the spot does. The card is dealt by chance and shown to everyone afterwards. |
| Private meetings | From Day 2, a few pairs a day may talk privately on WhatsApp, one meeting each. With 5 or fewer left, only one pair can. Both must agree in the app. Everyone sees who met, but not what was said. |
| Reveals | Votes unlock for everyone when voting closes, even if everyone is in early. The banished player's side comes out the next morning, so they keep it secret overnight. The game never ends before then. |
| Night guess | At night, guess who gets hit from the Shortlist. Right guesses count toward an award at the end. |
| Stand-ins | After two missed votes in a row, the host can hand the seat to someone new, who takes over the same secret side. A third miss removes the player. |
| Vote reasons | You can add one line on why with your evening vote. It appears beside your ballot at the reveal. Not on anonymous-ballot days. |
| Trust and suspect | From Day 2, everyone names one player they trust and one they suspect. The picks appear together when the vote opens, and stay up beside how each person voted. |
| Predictions | Players who are out call each day’s mission results and vote for points and an award. It never affects the game. |
| Twists, Cutthroat | Two surprise days: one helps {Allies} (a runoff if nobody has a majority) and one helps the other side (an anonymous ballot). |
| Blind eliminations, Cutthroat | On the final two days, the sides of players who go out stay secret until the game ends. |

**Cover ID:** Cover ID is a privacy mask for all players, whichever side they are on. Tap the logo at the top-left whenever someone might glance at your phone to hide sensitive role details while keeping shared Blurry Intel visible.

### Choosing a mode (host)

| Mode | Lines on the card |
|---|---|
| Classic (4+) | Core Loop, public Shortlist, Bullet Economy & 14 Dilemma Missions. / Earned Tools: Night Shield & Extra Ballot (from greedy choices or Watchtower). / Pure deduction: every side is revealed the next morning, and there are no twists. |
| Tactical (7+) | Adds full 4-Tool Kit: Night Shield, Extra Ballot, The Audit & The Ledger. / A different leader picks a mission team in public each day. / Direct earned Tools (max 1 investigative tool held; Pure Alliances). |
| Cutthroat (8+) | All 4 Tools, earned in missions. / Blind Eliminations on the final 2 days + a balanced set of 1-day Twists. / For groups who know the game. No recruiting: sides never change. |

### WhatsApp message for interested players

> 🕵️ *Fancy playing Alibi?*
>
> It's a social deduction game (like *The Traitors* / *Mafia*) played over a few days alongside our WhatsApp group. No app store download, just a quick mobile web app.
>
> • Everyone gets a secret side: most are *{Allies}*, while a hidden few are *{Traitors}*, who try to blend in, spoil missions and strike at night.
>
> • *All the chatting, theories and accusations happen in our WhatsApp group*, whenever you're free.
>
> *How a day works (a few minutes in the app):*
>
> 1. *Morning ({time}):* Overnight news arrives and today's mission opens. Most are quick choices, plus one Split Clues puzzle where everyone holds a piece and compares notes in the chat.
> 2. *Vote ({time}–{time}):* See the mission results, argue it out in WhatsApp, then cast a secret vote. Results unlock for everyone at {time}. The banished player's side comes out the next morning.
> 3. *Night ({time}–{time}):* Everyone does a quick private check-in while *{Traitors}* choose who to strike.
>
> Muting the group is fine: turn on notifications in the app and it will remind you before deadlines.
>
> Reply if you're in!

## 12. Wording to fix when rebuilding

The other problems listed here earlier are now fixed in the app. These remain:

| Where | Problem | What to do |
|---|---|---|
| Clues | Use "Hidden" and "Loyal", while the rest of the app uses the theme's names. | Use the theme's names in every clue. |
| Theme descriptions of The Envelope, The Armoury and The Helm | They describe Gold and auctions, which new games don't have. | Leave them out. |
| The Blackmail File | "Shield {name}" sounds like a Night Shield, but it only pays an Extra Ballot if they survive the night. | Call it "Back {name}" and add "Does not block a Bullet." |
