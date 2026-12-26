// Role dealing and player-count setup limit enforcement for LOBBY -> DAY_0 and DAY_0 -> Day 1.
import type * as admin from 'firebase-admin';
import { computeServerScaling } from '../scaling.ts';
import { enforceSetupLimits } from '../setupRules.ts';
import { CURRENT_RULES_VERSION, pickWeightedHiddenUids, resolveTheme, shuffle } from './core.ts';

function dayThreeDraw(): { chestDay?: number; hotSpotDay?: number; varietyDay?: number } {
  const roll = Math.random();
  return roll < 0.25 ? { chestDay: 3 } : roll < 0.5 ? { hotSpotDay: 3 } : roll < 0.75 ? { varietyDay: 3 } : {};
}

export async function dealRolesServer(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const intakeSubs = game.submissions?.day_0?.intake || {};

  const allUids = shuffle(Object.keys(pub.players || {}));
  const scaling = computeServerScaling(allUids.length, {
    singleSquadWatchtower: config.singleSquadWatchtower,
  });
  const hiddenUids = pickWeightedHiddenUids(allUids, scaling.hiddenCount, intakeSubs);
  const hiddenSet = new Set(hiddenUids);
  const orderedUids = [...hiddenUids, ...shuffle(allUids.filter((u) => !hiddenSet.has(u)))];

  const hiddenBase = theme === 'mafia' ? 'undercover' : theme === 'pirates' ? 'mole' : 'traitor';
  const loyalBase = theme === 'mafia' ? 'soldier' : theme === 'pirates' ? 'corsair' : 'faithful';
  const neutralRole =
    theme === 'mafia' ? 'freelancer' : theme === 'pirates' ? 'stowaway' : 'double_agent';

  const dealtSecrets: Record<string, any> = {};
  const includeNeutral = Boolean(config.neutralEnabled && orderedUids.length >= 10);

  orderedUids.forEach((uid, idx) => {
    if (idx < scaling.hiddenCount) {
      dealtSecrets[uid] = {
        faction: 'HIDDEN',
        roleId: hiddenBase,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    } else if (includeNeutral && idx === scaling.hiddenCount) {
      dealtSecrets[uid] = {
        faction: 'NEUTRAL',
        roleId: neutralRole,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    } else {
      dealtSecrets[uid] = {
        faction: 'LOYAL',
        roleId: loyalBase,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    }
  });

  // Extras that don't work at this group size are switched off now the size is final
  const limitUpdates: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(enforceSetupLimits(config, orderedUids.length))) {
    limitUpdates[`config/${k}`] = v;
  }

  await gameRef.update({
    ...limitUpdates,
    // Most 4-7 player games end soon after Day 3, so that's when they get a group mission: a third play
    // The Chest, a third Hot Spot, and the rest a team mission
    'config/scaling': orderedUids.length <= 7 ? { ...scaling, ...dayThreeDraw() } : scaling,
    // A game takes the current rules when roles are dealt (it hasn't started yet)
    'config/rulesVersion': CURRENT_RULES_VERSION,
    secrets: dealtSecrets,
    'serverMeta/bullets': scaling.startingBullets,
    'serverMeta/piercingBullets': 0,
    'covert/bullets': scaling.startingBullets,
    'covert/piercingBullets': 0,
    'public/shortlistUids': null,
    'public/piercingBulletReady': false,
    'public/finalDayTraitorEdge': false,
    // Rules v10: nobody is dealt a Specialist power; Tools are earned in missions
    'config/specialistsEnabled': false,
    // Rules v11: no Gold or auction, even for a lobby opened before they were dropped
    'config/signatureMechanicEnabled': false,
    'config/prizePot': false,
    'public/manifestRoleIds': [],
    'public/flipUnlocked': orderedUids.length === 6,
  });
}
