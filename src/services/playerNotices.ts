import type { ThemeCopy } from '../config/themes';
import type { PlayerNotice, PublicPlayer } from '../types/game';

export interface ShownNotice {
  id: string;
  title: string;
  why: string;
  points: string[];
  at: number;
}

const OUT_POINTS = (copy: ThemeCopy, hauntingOn: boolean): string[] => [
  `You can still follow the game on the ${copy.eliminatedZone} tab.`,
  'Players who are out vote together as a group, so you still have a small say.',
  ...(hauntingOn ? ['Once per game you can send one anonymous message that appears in the next morning news.'] : []),
  "Please don't tell players who are still in anything you've learned.",
];

/**
 * Turn the private notices the server stored into plain-English pop-ups. Each one says why it
 * happened and what it means, and never says who did it or which side anyone else is on.
 * Also covers things that happened before notices existed (e.g. injured before the update).
 */
export function buildPlayerNotices(opts: {
  notices: Record<string, PlayerNotice> | undefined;
  me: PublicPlayer | undefined;
  copy: ThemeCopy;
  totalPlayers: number;
  heldBack: boolean;
  hauntingOn: boolean;
}): ShownNotice[] {
  const { copy, me } = opts;
  const all = opts.notices || {};
  const out: ShownNotice[] = [];
  const has = (type: string) => Object.values(all).some((n) => n?.type === type);

  const describe = (id: string, n: PlayerNotice): ShownNotice | null => {
    const p = n.params || {};
    const at = Number(n.at || 0);
    const injuredPoints = (canVote: boolean, heldBack: boolean) => [
      "One more attack and you're out of the game.",
      'A clean mission on your team heals you.',
      canVote
        ? 'You can still vote as normal.'
        : "You can't vote this evening unless a clean mission heals you first.",
      ...(heldBack
        ? ["Until you're healed you earn no mission Gold, your bids don't count and your special power won't work."]
        : []),
      'Everyone can see that you were injured. It says nothing about who attacked you.',
    ];
    switch (n.type) {
      case 'injured':
        if (p.privateMark) {
          return {
            id,
            at,
            title: 'You were marked overnight',
            why: `During the night ${copy.hiddenFaction} attacked you, but you survived.`,
            points: [
              'Only you know. The morning news just says someone was marked.',
              p.paced
                ? "On a kill night (Night 2, 4…) a Night Shield won't save you."
                : 'One more attack and you’re out of the game (a Night Shield can block it).',
              'You can still vote and play as normal.',
            ],
          };
        }
        return {
          id,
          at,
          title: 'You were injured overnight',
          why: `During the night ${copy.hiddenFaction} attacked you, but you survived.`,
          points: injuredPoints(Boolean(p.canVote), Boolean(p.heldBack)),
        };
      case 'healed':
        return {
          id,
          at,
          title: "You're healed",
          why: `${p.team || 'Your team'} finished its mission without sabotage, so you're no longer injured.`,
          points: ["You're back to normal: you earn Gold, can bid and can use any special power you still have."],
        };
      case 'no_pay_injured':
        return {
          id,
          at,
          title: 'No mission Gold today',
          why: `You were still injured when ${p.team || 'your team'}'s mission finished, so it paid you nothing.`,
          points: ["The clean mission has healed you, so you'll be paid as normal from now on."],
        };
      case 'protected':
        return {
          id,
          at,
          title: 'You were attacked, but protected',
          why: 'Someone attacked you overnight, but you had protection, so nothing happened to you.',
          points: [
            'Your protection is now used up.',
            'The morning news says someone survived thanks to protection. It does not say who protected you.',
          ],
        };
      case 'silenced':
        return {
          id,
          at,
          title: "You've been silenced",
          why: 'You were hit overnight. You are still in the game.',
          points: [
            "You miss this evening's vote, unless it's the finale. Everyone votes in the finale.",
            'You can still talk, play missions and check in at night.',
            'A second hit takes you out.',
          ],
        };
      case 'killed':
        return {
          id,
          at,
          title: "You're out of the game",
          why: p.second
            ? 'You were attacked overnight for a second time, so you are now out.'
            : 'You were attacked overnight and are now out.',
          points: OUT_POINTS(copy, opts.hauntingOn),
        };
      case 'voted_out':
        return {
          id,
          at,
          title: 'You were voted out',
          why: p.finale
            ? 'You got the most votes at the final vote, so you are out.'
            : `You got the most votes at the evening vote${p.votes ? ` (${p.votes})` : ''}, so you are out.`,
          points: OUT_POINTS(copy, opts.hauntingOn),
        };
      case 'warned':
        return {
          id,
          at,
          title: "You're on notice",
          why: `You got the most votes on the Day 1 warning vote${p.votes ? ` (${p.votes})` : ''}.`,
          points: [
            'In small games nobody leaves on Day 1, so you stay in.',
            'Everyone can see the table suspected you. It says nothing about which side you are on.',
            'From Day 2, the player with the most votes is out.',
          ],
        };
      case 'afk_warning': {
        const left = Math.max(1, Number(p.allowed || 2) - Number(p.misses || 1));
        return {
          id,
          at,
          title: `You've missed ${p.misses || 1} vote${Number(p.misses) === 1 ? '' : 's'}`,
          why: "You didn't vote this evening.",
          points: [
            `Miss ${left} more in a row and you'll be removed from the game.`,
            "Vote every evening, even if you're not sure. You can pick no one if you prefer.",
          ],
        };
      }
      case 'afk_removed':
        return {
          id,
          at,
          title: "You've been removed for missing votes",
          why: `You missed ${p.misses || 'several'} evening votes in a row, so the game removed you.`,
          points: OUT_POINTS(copy, opts.hauntingOn),
        };
      case 'recruited':
        return {
          id,
          at,
          title: "You've switched sides",
          why: `Overnight ${copy.hiddenFaction} recruited you. You're now one of them, and you win if they win.`,
          points: [
            'Check the Ledger tab and the covert chat to talk to your new team.',
            "Keep it secret: nobody else has been told.",
          ],
        };
      case 'bid_ignored':
        return {
          id,
          at,
          title: "Your bid didn't count",
          why: "You were injured, so your bid in the silent auction was ignored.",
          points: ['No Gold was spent.', 'A clean mission on your team heals you, and then you can bid again.'],
        };
      case 'power_blocked':
        return {
          id,
          at,
          title: "Your power didn't work",
          why: 'You were injured, so your special power had no effect last night.',
          points: ["It isn't used up: you can use it again once a clean mission heals you."],
        };
      case 'mission_shield':
        return {
          id,
          at,
          title: 'You won tonight’s Shield!',
          why: `${p.team || 'Your team'} nailed today's mission, and you won the secret Shield draw.`,
          points: [
            'If anyone attacks you tonight, the Shield blocks it automatically.',
            'Keep it to yourself — or bluff about it in the group chat!',
          ],
        };
      case 'squad_changed':
        return {
          id,
          at,
          title: 'Your squad changed',
          why: `${p.lead || 'The Mission Lead'} swapped ${p.first || 'someone'} and ${p.second || 'someone'} between squads.`,
          points: [
            'Your squad has a fresh mission setup, so anything you locked in was cleared.',
            'Open today’s mission and answer again before it closes.',
          ],
        };
      default:
        return null;
    }
  };

  for (const [id, n] of Object.entries(all)) {
    if (!n || n.seen || !n.type) continue;
    const shown = describe(id, n);
    if (shown) out.push(shown);
  }

  // Things that happened before notices existed: explain them once as well
  const legacy = (id: string, n: PlayerNotice) => {
    if (all[id]?.seen) return;
    const shown = describe(id, { ...n, at: 0 });
    if (shown) out.push(shown);
  };
  if (me?.status === 'COMPROMISED' && !has('injured')) {
    legacy('legacy_injured', {
      type: 'injured',
      params: { canVote: opts.totalPlayers <= 7, heldBack: opts.heldBack },
    });
  }
  if (me?.warnedDay && !has('warned')) legacy('legacy_warned', { type: 'warned' });
  if (me?.status === 'AFK_REMOVED' && !has('afk_removed')) legacy('legacy_afk', { type: 'afk_removed' });

  return out.sort((a, b) => a.at - b.at);
}
