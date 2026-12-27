# Alibi: full game breakdown for analysis

27 December 2026 (sections 6, 7 and 10 re-run; mission tables are from 25 December and leave out the nine photo, voice, drawing and reaction missions added since). Describes the game new players would be dealt from the current code: Rules v11 with the one-vote finale, the name wheel, The Chest, Hot Spot and a lighter Day 1. Games already running keep the rules they were dealt.

**Start here if you're short of time:** section 1 (the game), section 10 (what to fix or watch) and section 11 (questions for the trial).

**How to read the numbers.** Win rates come from bots playing the real game engine. Bots follow clues, votes and results and make mistakes. They can't argue, bluff in chat, judge a story or hold a private meeting. The figures show whether the maths is lopsided. They can't show whether the game is fun.

**Words used.** *Allies* are the loyal majority. *Traitors* are the hidden minority. A *team* is the players sent on a mission.

---

## 1. The game in brief

A social-deduction game for friends in different places, played over several real days. Players talk, argue and lie in their own WhatsApp group. The website holds everything that must be secret or fair: sides, missions, votes and night attacks.

- **Allies win** by voting out every Traitor.
- **Traitors win** by matching the Allies in number, or by having at least one survivor after the finale.
- **4 to 30 players.** The first trials are planned with 5: one Traitor, four Allies, three days and then the finale.
- Nobody has to be online at the same time, except by choice at the finale.

`Lobby → Day 0 → [Mission → Vote → Night] each day → Finale → End screen`

## 2. Setup

**The host makes three decisions:** theme and tone, mode, and daily times. Everything else follows from the number of players. Friends join by link or three-word code.

**Day 0** (24 hours by default): each player adds a name, an optional selfie, a 4-digit PIN and answers to easy "about you" questions, which later missions use. In about one game in four they also give two truths and a lie. Sides are then dealt at random.

| Mode | Players | What it adds |
|---|---|---|
| **Classic** | 4+ | The core game |
| **Tactical** | 7+ | Two investigation rewards, and from 8 players a mission lead who can swap players between teams |
| **Cutthroat** | 8+ | Everything in Tactical, banished players' sides stay hidden on the last two days, and one-day twists |

If the group is too small for the chosen mode, the next one down is used.

**Cutthroat twists:** games of six or more days get a top-two runoff evening and an anonymous vote. Five-day games get one mission day with double Danger and no attack that night.

## 3. One day

| Default time | What happens |
|---|---|
| 07:30 | **Morning news.** Who was hit, and which side yesterday's banished player was on. Today's mission opens. |
| 07:30-17:00 | **Mission.** Players answer in the app. In 4-7 player games, anyone not on a team predicts the result. From Day 2, everyone can privately name one person they trust and one they suspect, and pairs can arrange a private meeting. |
| 17:00-21:00 | **Vote.** Mission results and all trust and suspect picks appear. The wheel names tomorrow's team leader when a team mission is next. Everyone votes, with an optional one-line reason. |
| 21:00 | **Reveal.** Votes unlock for everyone at the same moment. |
| 21:00-07:30 | **Night.** Traitors may attack and must name the next Shortlist. Allies guess what will happen, so both sides have something to do. |

## 4. Rules

### Voting
- **Day 1:** someone goes only if more than half of the living players name them.
- **Day 2 on:** the most-named player goes. A tie means a one-hour revote between the tied players. If it ties again, nobody goes.
- The banished player's side is published **the next morning**. If the last Traitor went, a normal night is still played so nobody can tell early.
- Three missed votes in a row removes a player.

### Talking
- **Mission wheel and explanation card:** the wheel shows which missions could come up and lands on today's, then a short card explains it. The host can turn the wheel off and keep the card. It doesn't change which missions come up.
- **Day 1 is kept light:** a mission, a vote and a quick night check-in. Trust picks and meetings start on Day 2 and are marked optional.
- **Trust and suspect:** picks appear together when the vote opens. The app later points out votes that didn't match them.
- **Team leader:** a player who hasn't led yet, chosen by the wheel, publicly picks tomorrow's first team. If they don't, the wheel fills the places.
- **Private meetings:** one per player per day, if both agree. Limit: 1 pair with 5 or fewer players left, 2 with 6-7, 3 with 8-10, 4 with 11 or more. Everyone sees who met, never what was said.
- All other private game talk is against the house rules. The app can't enforce this.

### Night
- Each night the Traitors name a public **Shortlist**: 2 names with 5 or fewer left, otherwise 3. It may include one of their own.
- Night 1 has no attack. From Night 2 they may spend a **Bullet** on someone already on the Shortlist, or hold fire. From 17 players, later nights allow two Bullets.
- **4-11 players:** a first hit **silences** (no vote the next evening). A second takes the player out. Traitors can silence one of their own as a bluff.
- **12 or more:** an unblocked hit takes the player out at once.
- A **Night Shield** blocks a normal Bullet.

### When missions fail
- **4-7 players:** the next Shortlist has one extra name.
- **8 or more:** the **Danger meter** rises, and rises again each night unless every mission passed. Failing by one choice costs half. A tied evening adds 5. At 100% the Traitors gain a Bullet that beats Shields and takes the target out, and the meter drops to 40%.

### Clues and rewards
- A passed team mission usually gives that team one private clue, such as "at least one of these three is a Traitor". A Traitor on the team sees it too. Players choose whether to share it, and can lie.

| Reward (secret, used once) | What it does | Modes |
|---|---|---|
| Night Shield | Blocks one normal Bullet | All |
| Extra Ballot | The holder's next evening vote counts twice, automatically. One won on Day 1 is saved for Day 2 | All |
| Spyglass | Shows up to three cards from The Chest, without names | All |
| Audit | Are these two players on the same side? | Tactical, Cutthroat |
| Ledger | See a player's last vote, or how many Traitors were on a team | Tactical, Cutthroat |

### The name wheel
The server draws a name and every phone plays the same spin. It is used only for public draws that ignore sides: the team leader, empty team places, a finale revote that ties again, Hot Spot, and the **Mystery Prize**. That prize follows a solved Split Clues: everyone sees who won, but only the winner sees whether it was a Shield or an Extra Ballot.

### Finale
Played the day after the last planned day if nobody has won.
- The app says how many Traitors are left. Everyone names that many suspects, and the most-named go together. From 12 players, a few extra places leave room for a wrong name.
- Allies win only if every Traitor is caught. Extra Ballots don't count.
- A tie for the last place gets a one-hour revote, then the wheel decides.
- Each finalist can write a one-line plea. All appear together an hour before voting closes.
- The host can set the closing time so the group can be on a call. Sides then turn over one at a time, in step on every phone, winner last.

### People who go missing or go out
- Two "busy today" days each. After two missed votes in a row, the host can hand the seat to a stand-in, who takes the same secret side.
- Players who are out can chat together and predict each day's mission and vote for an award.
- The end screen shows every side, a day-by-day story and awards for choices players repeated (at least twice). Not everyone gets one.

## 5. Missions

There are 17. "Traitor's option" is always hidden: results show a harmless choice instead, or leave out who made it.

| Mission | Who plays | What players do | Traitor's option | Main reward |
|---|---|---|---|---|
| **Split Clues** | Everyone, once | Compare private pieces in WhatsApp to work out an answer | Sees the answer and can lie | Mystery Prize |
| **Short Straw** | Team | Carry the load, do a fair share, or pocket a Shield ticket | Adds nothing | Clue, Shield |
| **Watch Duty** | Team | Cover two jobs; at most one may hide | Hides secretly | Clue, Shield |
| **Alibi Lineup** | Team | Agree on a name, or bet against | Spoils the count | Clue, Extra Ballot |
| **Pecking Order** | Team | Agree who best fits a playful description, or bet | Spoils the count | Clue, Extra Ballot |
| **The Courier** | Team | Elect a courier, then back them or take a cut | Sinks the delivery | Clue, Shield |
| **Safehouse Drop** | Team | Share private hints to avoid a trap | Walks into the trap | Clue, Extra Ballot |
| **The Chest** | Everyone, 4+ left | Secretly add a card, then claim what it was | Adds a Curse and lies | Spyglass |
| **Hot Spot** | Everyone, 4+ left | One player answers a question; the rest call it true or a bluff | Misleads the group | Shield or Extra Ballot |
| **The Hot Seat** | Everyone | Guess who wrote an anonymous Day 0 answer | Removes a vote | A reward |
| **The Stash** | Everyone | Take or hold back without being too greedy together | Adds a secret grab | A reward |
| **The Dragnet** | Everyone, 5+ left | Tag suspects to trap a Traitor | Tags Allies | A reward |
| **Silent Veto** | Team, later days | Someone must give up tonight's vote | Fakes giving it up | Clue, Shield |
| **Blackmail File** | Team, later days | Expose two outsiders, or protect one | Protects one | Clue, Extra Ballot |
| **Scapegoat Pact** | Team, later days | At most one may skim | Skims | Clue, Shield |
| **The Hand-Off** | Team, 8+ | Agree which teammate gets a reward | Spoils the count | Clue, a reward |
| **Safe Harbour** | Everyone, 8+ | Spread out to dodge a raid | Chooses the raid | Shorter Shortlist, a reward |

### When they appear

| Day | 4-7 players | 8+ players |
|---|---|---|
| 1 | Split Clues | Alibi Lineup or Pecking Order |
| 2 | Short Straw or Watch Duty | Short Straw, Watch Duty or The Courier |
| 3 | A third of games each: The Chest, Hot Spot, or a team mission (Alibi Lineup, Pecking Order, The Courier, Safehouse Drop) | Whole group (Split Clues if 12 or fewer are left) |
| 4 | Whole group, or a team mission if Day 3 was The Chest or Hot Spot | The Hand-Off, The Courier or Safehouse Drop |
| 5+ | Later team missions and whole-group missions in turn | The same |

### How often they fail

5-player games (1,000 in Classic). "Honest failure" is a team with no Traitor on it. A dash means the whole group always plays. The bottom rows come from 7 or 10 players, because those missions don't appear, or hardly appear, with 5.

| Mission | Times played | Fails overall | When sabotaged | Honest failure |
|---|---|---|---|---|
| Split Clues | 1,000 | 11% | 22% | - |
| Short Straw | 451 | 29% | 56% | 20% |
| Watch Duty | 437 | 29% | 52% | 24% |
| Alibi Lineup | 159 | 47% | **100%** | 17% |
| Pecking Order | 152 | 47% | **100%** | 7% |
| Safehouse Drop | 146 | 58% | **100%** | 28% |
| The Courier | 132 | 40% | **100%** | 0% |
| The Chest | 126 | 28% | 53% | - |
| Hot Spot | 120 | 50% | 63% | - |
| The Stash | 43 | 21% | 40% | - |
| The Hot Seat | 40 | 48% | 94% | - |
| Silent Veto (7 players) | 91 | 32% | 58% | 13% |
| Scapegoat Pact (7) | 77 | 9% | 22% | 0% |
| The Hand-Off (10) | 82 | 34% | 87% | 8% |
| The Dragnet (10) | 52 | 25% | 28% | - |
| Safe Harbour (10) | 39 | 8% | 4% | - |

Rows with fewer than about 100 plays are rough. Blackmail File had no plays in these sizes. The bots' success rates in Split Clues and Hot Spot rest on my guesses about how often people believe a lie.

## 6. Setup and balance by size

Target: Traitors win 40-55% of bot games. All rows are Classic. Planned days rise steadily from 3 at 4-5 players to 8 at 24-30. The finale is the morning after the last planned day.

| Players | Traitors | Planned days | Starting Bullets | Teams | Traitors win | Margin | Reach the finale |
|---|---|---|---|---|---|---|---|
| 4 | 1 | 3 | 1 | 1 of 3 | 53% | ±4 | 31% |
| **5** | **1** | **3** | **2** | **1 of 3** | **49%** | **±3** | **27%** |
| 6 | 1 | 4 | 3 | 2 of 3 | 43% | ±3 | 20% |
| 7 | 2 | 5 | 1 | 2 of 3 | 51% | ±4 | 20% |
| 8 | 2 | 5 | 2 | 2 | 50% | ±7 | 31% |
| 9 | 2 | 5 | 2 | 2 | 46% | ±6 | 53% |
| 10 | 2 | 5 | 3 | 2 | 46% | ±6 | 59% |
| 12 | 3 | 6 | 3 | 3 | 58% | ±10 | 31% |
| 15 | 3 | 6 | 4 | 3 | 53% | ±10 | 66% |
| 18 | 3 | 6 | 5 | 4 | 40% | ±12 | 77% |
| 20 | 4 | 7 | 4 | 4 | 58% | ±13 | 82% |
| 24 | 4 | 8 | 6 | 5 | 47% | ±10 | 74% |
| 30 | 4 | 8 | 6 | 6 | 37% | ±12 | 65% |

Sizes not listed weren't re-run for this document. Their settings are in section 9 of [REQUIREMENTS.md](REQUIREMENTS.md).

| Mode | Players | Traitors win | Margin |
|---|---|---|---|
| Tactical | 7 / 10 | 50% / 55% | ±6 / ±9 |
| Cutthroat | 8 / 10 | 58% / 55% | ±8 / ±9 |
| Cutthroat | 12 / 20 | 70% / 76% | ±7 / ±12 |

Cutthroat at 12 or more isn't balanced. Avoid it at those sizes for now.

## 7. What a 5-player game looks like

From 1,200 bot games:

| Event | Share of games |
|---|---|
| Someone is silenced | 64% |
| A tie leads to a revote | 47% |
| Someone is voted out on Day 1 | 37% |
| A failed mission leads to a longer Shortlist | 28% |
| Reaches the finale | 27% |
| Someone is taken out at night | 26% |

| Last day of play | Day 1 | Day 2 | Day 3 or the finale after it |
|---|---|---|---|
| Share of games | 7% | 20% | 72% |

Most 5-player groups should expect about three days. Bots vote more randomly than people, so real groups may tie less often.

## 8. Look and feel

- A phone website that can be installed to the home screen. No app store.
- **Four tabs, the same for both sides:** Today (what to do now), Roster (players), Records (public history) and a private Ledger.
- **Cover mode** hides secrets, so a glance at someone's phone gives nothing away.
- Phone alerts are worded identically for both sides.
- Ready-made messages and images can be shared to WhatsApp. When the vote opens, one tap sends the day's results and a question for a named player.
- Three dark themes, each with a family-friendly and a gritty tone. They change names, colours and wording, never rules.

| Theme | Allies | Traitors | Voted out | Danger meter |
|---|---|---|---|---|
| The Castle | The Faithful | The Traitors | Banished | Traitor Control |
| The Syndicate | The Family | The Feds | Pinched or Whacked | FBI Heat |
| Black Flag | The Crew | The Crown Spies | Walked the Plank | Navy Pursuit |

## 9. Fairness and hosting

- **Nothing public may hint at a side:** wording, timing, counts and alerts are all covered. Tests check the missions most at risk by trying every possible play.
- The host plays too, so host controls never show sides or votes. They can pause, advance, go back a step, change times, swap a mission or replace a missing player.
- A player can return on a new phone with their name and PIN.
- The **Bot Sandbox** plays the real rules offline.
- The site updates itself. The game server is updated by hand, so the two can fall out of step without warning.

## 10. Assessment

### Working well on paper
- 5-player balance is close to level at 49%, from 1,200 games.
- Day 1 asks for little: one mission, one vote and one tap at night.
- Each evening gives the group public evidence to argue about: the leader's team, who met, trust picks against votes, and one-line reasons.
- Split Clues, The Chest and Hot Spot all push players into WhatsApp. A 4-7 player game now always has one of them, and two thirds are set to have two.
- Silencing usually costs a vote before it costs a player their place.

### Fix or decide, most important first
1. **Day 1 can still send someone home early.** It happens in 37% of 5-player bot games. It was 55% until Extra Ballots stopped counting on Day 1.
2. **Four team missions can't be saved from a Traitor in a team of three:** Alibi Lineup, Pecking Order, Safehouse Drop and The Courier failed every time they were sabotaged. The cost to the Traitor is that suspicion falls on just three people.
3. **The Courier's failures point at the team.** Honest teams of three never failed it, so a failure strongly suggests a Traitor was on the team, though not who.
4. **The later missions are rarely seen with 5 players.** A game now has three missions, and the photo, voice and drawing ones only share a quarter of Day 3s.

### Watch in the trial
5. **Day 2 is now the busy day:** trust picks and meetings arrive together. Check whether people notice them or skip them.
6. **About one 5-player game in four reaches the finale** (27%), up from 13% when the game planned four days.
7. **The longer Shortlist may feel weak.** In earlier tests, removing it barely changed who won.
8. **Two rules rely on honour:** no unapproved private messages, and a banished player keeping quiet until morning.
9. **Safehouse Drop is hard even when nobody cheats:** about 28% of honest teams failed.

### Later
10. Cutthroat at 12 or more strongly favours Traitors (about 70%). Fewer Bullets, less Danger and a wider finale weren't enough in 50 to 90 game tests, so it needs a rule change. Use Classic or Tactical.
11. A warning when the site and server versions don't match would prevent confusing failures.

## 11. Questions for the 5-player trial

1. Did people talk more because of Split Clues, The Chest or Hot Spot? Which was the most fun?
2. If someone went out on Day 1, did it feel fair?
3. Did the leader's choice start an argument, or did they pick at random?
4. Were private meetings used, and did they quieten the group chat?
5. Did waiting until morning for the reveal feel exciting or slow?
6. Did the wheel feel like an event, or something to skip?
7. Which step did people forget?
8. Did the one-hour revote at 21:00 catch people out?
9. Did the banished player stay quiet until morning?
10. Would they play again, and with how many people?

## 12. Related documents

- [REQUIREMENTS.md](REQUIREMENTS.md): every rule and number needed to rebuild the game.
- [REQUIREMENTS_WORDING.md](REQUIREMENTS_WORDING.md): the on-screen wording, mission prompts and questions.
