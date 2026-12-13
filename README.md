# Alibi — Hybrid Social Deduction PWA

A mobile-first Progressive Web App (PWA) designed as the secret-state engine, mission runner, and voting theatre for a multi-day social deduction game played alongside a WhatsApp group chat.

## Highlights
- **Data-Driven Themes** (`src/config/themes.ts`):
  - **The Castle (`traitors`)**: *Faithful* vs. *Traitors*, *Breakfast*, *The Round Table*, *The Armoury* (Shield & Dagger), *Fire-Pit Finale*.
  - **The Syndicate (`mafia`)**: 1970s NY Mafia noir, *FBI Heat*, *The Envelope* black-market bidding, halftone mugshots.
  - **Black Flag (`pirates`)**: Golden Age Pirates, *Navy Pursuit* spyglass bar, *The Helm* rotating Captain, sepia wanted posters.
- **Automatic Scaling Engine (4–30 Players)** (`src/config/scaling.ts`, `server/src/scaling.ts`): Dynamically configures Hidden count, Loyal specialists, target days, daily squads, sabotage delta, Day-1 Mercy, and Night modes (`COMPROMISE`, `STANDARD`; `TWIN_HITS` is supported but no size uses it after the balance pass). `tests/scaling-parity.test.ts` keeps the two copies identical.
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

### Deploying
The authoritative game engine and phase scheduler run in the Express API in `server/` (see `ARCHITECTURE.md`). Run exactly one instance of it: it is the only thing that should advance game phases.

1. Copy `.env.example` to `.env`, fill in your Firebase project keys, and set `VITE_BACKEND_URL` to the API server's URL.
2. Deploy the RTDB rules (and, optionally, Hosting):
   ```bash
   npm run build
   firebase deploy --only database
   ```
3. Build and start the API server:
   ```bash
   cd server && docker compose up -d --build
   ```

### Game alerts (push notifications)
The API server sends phase alerts and deadline reminders itself, so they arrive with the app closed or the phone locked. It makes its own push keys on first start and stores them in the database (`serverConfig/vapid`), so there is nothing to set up. Optional settings in `server/.env`:
- `VAPID_SUBJECT`: a `mailto:` address or your site URL that push services can contact. Defaults to `ALLOWED_ORIGIN` when that is an `https://` URL.
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: use your own key pair instead of the generated one.

Players turn alerts on with the bell in the header. On iPhone and iPad, alerts only work once Alibi is added to the Home Screen (iOS 16.4 or later).
