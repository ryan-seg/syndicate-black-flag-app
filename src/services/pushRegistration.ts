import { gameService } from './gameService';
import { getNotificationPermission, NotificationPreset } from './notifications';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/**
 * Registers this phone with the game server so alerts arrive even when the app is closed or
 * the phone is locked. Returns true when server alerts are active for this game.
 * (iPhone: only works once Alibi is added to the Home Screen, iOS 16.4 or later.)
 */
export async function syncServerPush(gameId: string, preset: NotificationPreset): Promise<boolean> {
  if (!pushSupported() || !gameService.canUseServerPush(gameId)) return false;
  if (getNotificationPermission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (preset === 'off') {
      if (sub) await gameService.unregisterPush(gameId, sub.endpoint).catch(() => undefined);
      return false;
    }
    const key = urlBase64ToUint8Array(await gameService.getPushPublicKey());
    if (sub) {
      // A subscription made with a different server key can't receive our alerts: replace it
      const current = sub.options?.applicationServerKey;
      const same =
        current &&
        new Uint8Array(current).length === key.length &&
        new Uint8Array(current).every((b, i) => b === key[i]);
      if (!same) {
        await sub.unsubscribe().catch(() => undefined);
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key as BufferSource,
      });
    }
    await gameService.registerPush(gameId, sub.toJSON(), preset);
    return true;
  } catch (err) {
    console.warn('Could not turn on server alerts:', err);
    return false;
  }
}
