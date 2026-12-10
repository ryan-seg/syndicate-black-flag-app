import { useCallback, useEffect, useState } from 'react';

export const CURRENT_APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.8.2-dev';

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
    const intervalId = window.setInterval(() => checkNow(false), 5 * 60 * 1000);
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

  const applyUpdate = async () => {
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
  };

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
