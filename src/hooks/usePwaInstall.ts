import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DONT_ASK_KEY = 'alibi_install_dont_ask_v1';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
  );
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(detectStandalone);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const isIos = detectIos();

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setModalOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    // Show install prompt automatically on open unless installed or "Do not ask again" was chosen
    if (!detectStandalone()) {
      try {
        if (!localStorage.getItem(DONT_ASK_KEY)) {
          setModalOpen(true);
        }
      } catch {
        setModalOpen(true);
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const dismissModal = () => {
    setModalOpen(false);
  };

  const dontAskAgain = () => {
    setModalOpen(false);
    try {
      localStorage.setItem(DONT_ASK_KEY, '1');
    } catch {
      // ignore
    }
  };

  const openModal = () => setModalOpen(true);

  const triggerNativeInstall = async (): Promise<'accepted' | 'dismissed' | 'manual'> => {
    if (!deferredPrompt) return 'manual';
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      setIsInstalled(true);
      setModalOpen(false);
    }
    return choice.outcome;
  };

  return {
    isInstalled,
    isIos,
    canNativeInstall: Boolean(deferredPrompt),
    modalOpen,
    openModal,
    dismissModal,
    dontAskAgain,
    triggerNativeInstall,
  };
}
