// Alibi API server entry point. Routes live in ./routes, shared setup in ./http/common.ts.
import { Request, Response, NextFunction } from 'express';
import * as admin from 'firebase-admin';
import { ACTIVE_GAMES_PATH } from './tick';
import { initPush } from './push';
import { allowedOrigin, app, ensureRoomCode } from './http/common';
import './routes/lobby';
import './routes/host';
import './routes/endgame';
import './routes/player';
import './routes/seats';
import './routes/admin';
import './phaseTick';

// Final error handler: anything thrown by a route ends here instead of crashing the process.
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  const status = Number(err?.status || err?.statusCode) || 500;
  if (status >= 500) console.error(`Unhandled error on ${req.method} ${req.path}:`, err);
  if (res.headersSent) return;
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err?.message || 'Bad request' });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

const port = Number(process.env.PORT || 8788);
app.listen(port, '0.0.0.0', () => {
  console.log(`Alibi API listening on :${port}`);
  // Web Push needs a contact address or site URL ("subject"); Apple rejects localhost ones.
  const pushSubject =
    process.env.VAPID_SUBJECT?.trim() ||
    (/^https:\/\//.test(allowedOrigin) ? allowedOrigin : 'mailto:alibi-admin@example.com');
  initPush(admin.database(), pushSubject)
    .then(() => console.log('Push alerts ready'))
    .catch((err) => console.error('Push alerts disabled:', err?.message || err));
  // Backfill 3-word room codes for any already-active games
  admin
    .database()
    .ref('games')
    .get()
    .then(async (snap) => {
      if (!snap.exists()) return;
      const jobs: Promise<unknown>[] = [];
      const activeIndex: Record<string, true | null> = {};
      snap.forEach((child) => {
        const g = child.val();
        if (g?.public?.phase && g.public.phase !== 'DEBRIEF') {
          jobs.push(ensureRoomCode(admin.database(), child.key!, g.public.roomCode));
          // One-off backfill of the scheduler's index for games created before it existed
          activeIndex[child.key!] = true;
        }
      });
      if (Object.keys(activeIndex).length > 0) {
        jobs.push(admin.database().ref(ACTIVE_GAMES_PATH).update(activeIndex));
      }
      await Promise.all(jobs);
    })
    .catch(() => undefined);
});
