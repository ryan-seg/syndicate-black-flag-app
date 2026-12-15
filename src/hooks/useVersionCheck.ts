import { useCallback, useEffect, useState } from 'react';

export const CURRENT_APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.8.2-dev';

// Auto-update: new versions are applied by themselves, but only when that can't interrupt
// anyone: right after the app opens, when it's brought back after being away, or after a
// couple of minutes with no tapping or typing. Otherwise the banner waits for a tap.
const AWAY_MS = 20_000;
const IDLE_MS = 2 * 60_000;
const OPEN_WINDOW_MS = 15_000;
const RELOAD_GUARD_KEY = 'alibi_auto_update_at';
const RELOAD_GUARD_MS = 5 * 60_000;

function recentlyAutoReloaded(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    return Date.now() - at < RELOAD_GUARD_MS;
  } catch {
    return false;
  }
}

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function useVersionCheck() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);

  const checkNow = useCallback(async (manual = false) => {
    if (manual) {
      setChecking(true);
      setCheckMessage(null);
    }
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => undefined);
        if (reg?.waiting) {
          setUpdateAvailable(true);
          if (manual) setCheckMessage('Update ready — tap Update Now.');
          return;
        }
      }
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        if (manual) setCheckMessage('Could not check for updates.');
        return;
      }
      const data = (await res.json()) as { version?: string };
      if (data.version && data.version !== CURRENT_APP_VERSION) {
        setLatestVersion(data.version);
        setUpdateAvailable(true);
        if (manual) setCheckMessage(`Version ${data.version} available!`);
      } else if (manual) {
        setCheckMessage(`You’re on the latest version (v${CURRENT_APP_VERSION}).`);
      }
    } catch {
      if (manual) setCheckMessage('Offline — unable to check right now.');
    } finally {
      if (manual) setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkNow(false);
    const intervalId = window.setInterval(() => checkNow(false), 2 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkNow(false);
    };
    document.addEventListener('visibilitychange', onVisible);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) setUpdateAvailable(true);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setUpdateAvailable(true);
            }
          });
        });
      });
    }

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkNow]);

  const applyUpdate = useCallback(async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        await reg?.update();
      }
    } finally {
      window.location.reload();
    }
  }, []);

  // Apply updates by themselves at safe moments
  useEffect(() => {
    if (!updateAvailable) return;
    const autoApply = () => {
      if (recentlyAutoReloaded() || isTyping()) return false;
      try {
        sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
      } catch {
        /* private mode: the guard just doesn't persist */
      }
      void applyUpdate();
      return true;
    };
    // Just opened: nothing to lose yet
    if (performance.now() < OPEN_WINDOW_MS && autoApply()) return;

    let lastActive = Date.now();
    let hiddenAt: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
    const onActivity = () => {
      lastActive = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else {
        const away = hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS;
        hiddenAt = null;
        if (away) autoApply();
      }
    };
    const idleTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastActive >= IDLE_MS) autoApply();
    }, 15_000);
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(idleTimer);
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [updateAvailable, applyUpdate]);

  return {
    currentVersion: CURRENT_APP_VERSION,
    latestVersion,
    updateAvailable,
    checking,
    checkMessage,
    checkNow,
    applyUpdate,
  };
}
