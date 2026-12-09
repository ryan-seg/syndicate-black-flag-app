const PREF_KEY = 'alibi_notifications_enabled';

export type NotificationStatus = 'unsupported' | 'default' | 'granted' | 'denied';

export function getNotificationPermission(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as NotificationStatus;
}

export function isNotificationsEnabled(): boolean {
  if (getNotificationPermission() !== 'granted') return false;
  try {
    return localStorage.getItem(PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setNotificationsEnabledPref(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export async function requestAppNotifications(): Promise<NotificationStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const result = (await Notification.requestPermission()) as NotificationStatus;
  if (result === 'granted') {
    setNotificationsEnabledPref(true);
    await sendAppNotification(
      'Alibi Notifications Active',
      'You will be alerted when new phases, missions, and vote reveals begin.'
    );
  }
  return result;
}

export async function sendAppNotification(title: string, body: string): Promise<void> {
  if (!isNotificationsEnabled()) return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: './icons/alibi-192.png',
          badge: './icons/alibi-192.png',
          tag: 'alibi-phase-update',
        });
        return;
      }
    }
    new Notification(title, { body, icon: './icons/alibi-192.png' });
  } catch {
    // Ignore notification display failures (e.g., restricted browser context)
  }
}
