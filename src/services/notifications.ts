import type { GameBundle, ThemeId } from '../types/game';

const MORNING_PHASE_LABEL: Record<ThemeId, string> = {
  mafia: 'The Morning Paper',
  pirates: "The Captain's Log",
  traitors: 'Breakfast',
};

const PREF_KEY = 'alibi_notifications_enabled';
const PRESET_KEY = 'alibi_notification_preset';

export type NotificationStatus = 'unsupported' | 'default' | 'granted' | 'denied';
export type NotificationPreset = 'all_key' | 'deadlines_only' | 'off';

export function getNotificationPermission(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as NotificationStatus;
}

export function getNotificationPreset(): NotificationPreset {
  try {
    const raw = localStorage.getItem(PRESET_KEY);
    if (raw === 'deadlines_only' || raw === 'off' || raw === 'all_key') return raw;
    if (localStorage.getItem(PREF_KEY) === 'false') return 'off';
  } catch {
    // ignore storage errors
  }
  return 'all_key';
}

export function setNotificationPreset(preset: NotificationPreset): void {
  try {
    localStorage.setItem(PRESET_KEY, preset);
    localStorage.setItem(PREF_KEY, preset === 'off' ? 'false' : 'true');
  } catch {
    // ignore storage errors
  }
}

export function isNotificationsEnabled(): boolean {
  if (getNotificationPermission() !== 'granted') return false;
  return getNotificationPreset() !== 'off';
}

export function setNotificationsEnabledPref(enabled: boolean): void {
  setNotificationPreset(enabled ? 'all_key' : 'off');
}

export async function requestAppNotifications(): Promise<NotificationStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const result = (await Notification.requestPermission()) as NotificationStatus;
  if (result === 'granted') {
    setNotificationPreset('all_key');
    await sendAppNotification(
      'Alibi Alerts Ready',
      'High-signal, role-blind phase alerts are enabled.'
    );
  }
  return result;
}

export async function sendAppNotification(
  title: string,
  body: string,
  tag = 'alibi-phase-update'
): Promise<void> {
  if (!isNotificationsEnabled()) return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: './icons/alibi-notif-192-v5.png',
          badge: './icons/alibi-badge-96-v5.png',
          tag,
        });
        return;
      }
    }
    new Notification(title, { body, icon: './icons/alibi-notif-192-v5.png', tag });
  } catch {
    // Ignore notification display failures (e.g., restricted browser context)
  }
}

export interface StealthNotificationPayload {
  title: string;
  body: string;
  tag: string;
}

/**
 * Lock-Screen Stealth Rules:
 * - Identical Nightfall copy for every active player (Allies, Moles, Wildcards).
 * - Zero push alerts for covert chat, Danger Meter spikes, or early auto-advance.
 * - Ghost cadence trims eliminated players down to Morning Dispatch & Reveal Live.
 */
export function getStealthPhaseNotification(
  bundle: GameBundle,
  preset: NotificationPreset
): StealthNotificationPayload | null {
  if (preset !== 'all_key') return null;
  const { public: pub, config, myUid } = bundle;
  const me = pub.players[myUid];
  if (!me) return null;

  const morningLabel = MORNING_PHASE_LABEL[config.theme] || 'Morning Briefing';
  const isEliminated = me.status === 'ELIMINATED' || me.status === 'AFK_REMOVED';
  const title = pub.title || 'Alibi';
  const fastDay = config.threePhaseDay === true;

  if (pub.phase === 'MORNING') {
    return {
      title,
      body: `Alibi: ${morningLabel} is out.`,
      tag: `alibi-phase-${pub.day}-MORNING`,
    };
  }
  if (pub.phase === 'REVEAL') {
    return {
      title,
      body: 'Alibi: Ballots are sealed — watch the reveal live.',
      tag: `alibi-phase-${pub.day}-REVEAL`,
    };
  }
  if (pub.phase === 'MIDDAY' && fastDay) {
    if (pub.day > 1) {
      return {
        title,
        body: isEliminated
          ? `Alibi: ${morningLabel} is out.`
          : `Alibi: ${morningLabel} is out — lock in today's mission.`,
        tag: `alibi-phase-${pub.day}-MIDDAY`,
      };
    }
    return {
      title,
      body: isEliminated
        ? 'Alibi: Day 1 has begun.'
        : "Alibi: Day 1 has begun — lock in today's mission.",
      tag: `alibi-phase-${pub.day}-MIDDAY`,
    };
  }
  if (pub.phase === 'NIGHT' && fastDay) {
    return {
      title,
      body: isEliminated
        ? 'Alibi: Ballots are sealed — watch the reveal live.'
        : 'Alibi: Ballots are sealed — watch the reveal & complete your 2-min night check-in.',
      tag: `alibi-phase-${pub.day}-NIGHT`,
    };
  }
  if (isEliminated) return null;

  if (pub.phase === 'MIDDAY') {
    return {
      title,
      body: "Alibi: Missions are open. Lock in your squad's mission.",
      tag: `alibi-phase-${pub.day}-MIDDAY`,
    };
  }
  if (pub.phase === 'EVENING') {
    return {
      title,
      body: 'Alibi: Voting is open. Cast your ballot.',
      tag: `alibi-phase-${pub.day}-EVENING`,
    };
  }
  if (pub.phase === 'NIGHT') {
    return {
      title,
      body: 'Alibi: Night check-in is open — 2 mins needed.',
      tag: `alibi-phase-${pub.day}-NIGHT`,
    };
  }
  if (pub.phase === 'FINALE') {
    return {
      title,
      body: 'Alibi: Final Tribunal is open.',
      tag: `alibi-phase-${pub.day}-FINALE`,
    };
  }
  return null;
}

/**
 * Smart Deadline Nudge:
 * - Fires 45–60 mins before lock (or <= 2h for Day 0).
 * - Auto-suppresses if player already submitted or tapped Busy Today.
 * - Ghost cadence nudges eliminated players only for their collective vote.
 */
export function getSmartDeadlineNudge(
  bundle: GameBundle,
  preset: NotificationPreset,
  nowMs = Date.now()
): StealthNotificationPayload | null {
  if (preset === 'off') return null;
  const { public: pub, config, myUid } = bundle;
  if (pub.paused) return null;
  const me = pub.players[myUid];
  if (!me) return null;

  const msLeft = pub.phaseEndsAt - nowMs;
  if (msLeft <= 0) return null;
  const title = pub.title || 'Alibi';
  const isEliminated = me.status === 'ELIMINATED' || me.status === 'AFK_REMOVED';

  if (isEliminated) {
    const hasCollective = (config.scaling?.eliminatedCollectiveVoteWeight ?? 0) > 0;
    if (
      pub.phase === 'EVENING' &&
      hasCollective &&
      !bundle.collectiveBallotTarget &&
      msLeft <= 60 * 60_000
    ) {
      return {
        title,
        body: 'Alibi: 45 mins left for your Eliminated Zone collective vote.',
        tag: `alibi-nudge-${pub.day}-EVENING-ghost`,
      };
    }
    return null;
  }

  if (pub.phase === 'DAY_0') {
    if (me.day0Completed) return null;
    if (msLeft <= 2 * 3600_000) {
      return {
        title,
        body: 'Alibi: Day 0 closes in under 2 hours — finish your dossier.',
        tag: 'alibi-nudge-DAY0',
      };
    }
    return null;
  }

  // Auto-suppress once done or marked Busy Today
  if (me.hasSubmittedPhase || me.busyToday) return null;

  if (
    (pub.phase === 'MIDDAY' || pub.phase === 'EVENING' || pub.phase === 'NIGHT') &&
    msLeft <= 60 * 60_000
  ) {
    return {
      title,
      body: 'Alibi: 45 mins left to lock in your Mission / Ballot.',
      tag: `alibi-nudge-${pub.day}-${pub.phase}`,
    };
  }

  return null;
}

