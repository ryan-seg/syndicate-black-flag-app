// The offline demo runs the real server engine in the browser. These games play from Day 1
// to the end with bots in every other seat, checking the demo wiring end to end.
import { it } from 'node:test';
import assert from 'node:assert/strict';

await import('./helpers/browserStubs.ts');
const { localDemoEngine: demo } = await import('../src/services/demo/demoGame.ts');

for (const [n, side] of [[5, 'HIDDEN'], [8, 'LOYAL'], [14, 'HIDDEN']] as const) {
  it(`plays a ${n}-player bot sandbox to the end with the person on the ${side} side`, async () => {
    demo.startBotSandbox({ theme: 'traitors', playerCount: n, forcedHumanFaction: side, skipDay0: true });
    await demo.whenIdle();
    let b = demo.getBundle();
    assert.equal(b.secret?.faction, side);
    assert.equal(b.public.phase, 'MIDDAY');
    assert.equal(b.public.day, 1);
    assert.equal(Object.keys(b.public.players).length, n);
    for (let i = 0; i < 80 && b.public.phase !== 'DEBRIEF'; i++) {
      demo.advancePhase();
      await demo.whenIdle();
      b = demo.getBundle();
    }
    assert.equal(b.public.phase, 'DEBRIEF');
    assert.ok(b.public.winner === 'LOYAL' || b.public.winner === 'HIDDEN');
    assert.ok(b.debrief, 'the end screen has its data');
  });
}

it('keeps the person’s own submissions in the bundle', async () => {
  demo.startBotSandbox({ theme: 'mafia', playerCount: 6, forcedHumanFaction: 'LOYAL', skipDay0: true });
  await demo.whenIdle();
  demo.submitMission('A', false);
  const b = demo.getBundle();
  assert.equal(b.mySubmissions.missionSubmitted, true);
  assert.equal(b.public.players[b.myUid].hasSubmittedPhase, true);
});
