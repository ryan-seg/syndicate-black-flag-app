// Role dealing and player-count setup limit enforcement for LOBBY -> DAY_0 and DAY_0 -> Day 1.
import type * as admin from 'firebase-admin';
import { computeServerScaling } from '../scaling.ts';
import { enforceSetupLimits } from '../setupRules.ts';
import { CURRENT_RULES_VERSION, pickWeightedHiddenUids, resolveTheme, shuffle } from './core.ts';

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

  // Order: [Comparator, Inspector, Suppressor]
  const specialistPool =
    theme === 'mafia'
      ? ['accountant', 'wiretap', 'consigliere']
      : theme === 'pirates'
      ? ['quartermaster', 'lookout', 'navigator']
      : ['seer', 'eavesdropper', 'silencer'];

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const activeSpecs: string[] = [];
  if (specEnabled && scaling.loyalSpecialists > 0) {
    if (scaling.loyalSpecialists === 4) {
      // 17–23p: 1 of each + 1 extra Inspector
      activeSpecs.push(...shuffle([...specialistPool, specialistPool[1]]));
    } else if (scaling.loyalSpecialists >= 5) {
      // 24–30p: 1 of each + 1 extra Inspector + 1 extra Comparator
      activeSpecs.push(...shuffle([...specialistPool, specialistPool[1], specialistPool[0]]));
    } else {
      activeSpecs.push(...shuffle(specialistPool).slice(0, scaling.loyalSpecialists));
    }
    activeSpecs.length = scaling.loyalSpecialists;
  }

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
      const specIdx = idx - scaling.hiddenCount - (includeNeutral ? 1 : 0);
      dealtSecrets[uid] = {
        faction: 'LOYAL',
        roleId: activeSpecs[specIdx] ?? loyalBase,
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
    'config/scaling': scaling,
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
    'public/manifestRoleIds': specEnabled ? specialistPool : [],
    'public/flipUnlocked': orderedUids.length === 6,
  });
}
