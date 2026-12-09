# Alibi — Hybrid Social Deduction PWA

A mobile-first Progressive Web App (PWA) designed as the secret-state engine, mission runner, and voting theatre for a multi-day social deduction game played alongside a WhatsApp group chat.

## Highlights
- **Data-Driven Themes** (`src/config/themes.ts`):
  - **The Castle (`traitors`)**: *Faithful* vs. *Traitors*, *Breakfast*, *The Round Table*, *The Armoury* (Shield & Dagger), *Fire-Pit Finale*.
  - **The Syndicate (`mafia`)**: 1970s NY Mafia noir, *FBI Heat*, *The Envelope* black-market bidding, halftone mugshots.
  - **Black Flag (`pirates`)**: Golden Age Pirates, *Navy Pursuit* spyglass bar, *The Helm* rotating Captain, sepia wanted posters.
- **Automatic Scaling Engine (4–30 Players)** (`src/config/scaling.ts`, `functions/src/scaling.ts`): Dynamically configures Hidden count, Loyal specialists, target days, daily squads, sabotage delta, Day-1 Mercy, and Night modes (`COMPROMISE`, `STANDARD`, `TWIN_HITS`).
- **Anti-Cheat & Social Protections**:
  - **Cover ID Disguise Toggle**: Tap the header emblem (Syndicate Crest / Compass Rose) to instantly switch to a realistic Loyal decoy screen.
  - **Stealth Nightfall Parity**: Every surviving player receives the same Night check-in screen.
  - **Strict Firebase RTDB Rules** (`database.rules.json`): Isolates `secrets/$uid`, `covert` chat, and `submissions`.
  - **Blind Organiser Mode**: Operational controls only, zero visibility into roles or ballots.
- **WhatsApp Visual Dispatches** (`src/services/dispatchCanvas.ts`): Client-side HTML5 Canvas PNG generator with Web Share API, PNG download, and formatted WhatsApp text fallback.
- **Local Demo Mode**: Runs out-of-the-box without Firebase credentials, including a Demo Perspective Switcher in the header to test Loyal, Hidden, Specialist, and Organiser views.

## Getting Started

```bash
npm install
npm run dev
```

### Deploying with Firebase
1. Copy `.env.example` to `.env` and fill in your Firebase project keys.
2. Install Cloud Functions dependencies:
   ```bash
   cd functions && npm install && cd ..
   ```
3. Deploy RTDB rules, Cloud Functions v2, and Hosting:
   ```bash
   npm run build
   firebase deploy
   ```
