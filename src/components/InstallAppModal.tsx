import React, { useState } from 'react';
import { Bell, CheckCircle2, Download, Share, X } from 'lucide-react';
import {
  getNotificationPermission,
  NotificationStatus,
  requestAppNotifications,
} from '../services/notifications';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  isInstalled: boolean;
  isIos: boolean;
  canNativeInstall: boolean;
  onNativeInstall: () => Promise<'accepted' | 'dismissed' | 'manual'>;
  onNotificationsChanged: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  onClose,
  isInstalled,
  isIos,
  canNativeInstall,
  onNativeInstall,
  onNotificationsChanged,
}) => {
  const [notifStatus, setNotifStatus] = useState<NotificationStatus>(getNotificationPermission);
  const [installHint, setInstallHint] = useState<string | null>(null);

  if (!open) return null;

  const handleInstallClick = async () => {
    const res = await onNativeInstall();
    if (res === 'manual') {
      setInstallHint(
        isIos
          ? 'Tap the Share button in Safari, then choose "Add to Home Screen".'
          : 'Open your browser menu (⋮) and tap "Install app" or "Add to Home screen".'
      );
    }
  };

  const handleEnableNotifications = async () => {
    const status = await requestAppNotifications();
    setNotifStatus(status);
    onNotificationsChanged();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <img
              src="./icons/alibi-192.png"
              alt="Alibi"
              className="w-12 h-12 rounded-xl border border-border object-cover shrink-0"
            />
            <div>
              <h2 className="font-display text-xl font-bold leading-tight">Install Alibi</h2>
              <p className="text-xs text-ink-muted">Full-screen app + instant alerts</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install prompt"
            className="p-1.5 rounded-lg border border-border bg-bg text-ink-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isInstalled ? (
          <div className="space-y-2.5">
            {canNativeInstall ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="w-full rounded-xl bg-accent text-white font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                Install Alibi App
              </button>
            ) : isIos ? (
              <div className="rounded-xl border border-border bg-bg p-3 text-xs space-y-1.5 text-ink-muted">
                <div className="font-semibold text-ink flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-accent-2" />
                  How to install on iPhone / iPad:
                </div>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    Tap the <strong className="text-ink">Share</strong> button at the bottom of Safari.
                  </li>
                  <li>
                    Scroll down and tap <strong className="text-ink">Add to Home Screen</strong>.
                  </li>
                  <li>Open Alibi from your Home Screen for notifications.</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="w-full rounded-xl bg-accent text-white font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Install Alibi App
                </button>
                {installHint && (
                  <p className="text-xs text-accent-2 bg-bg border border-border rounded-lg p-2.5">
                    {installHint}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-success font-medium bg-bg border border-success/40 rounded-lg p-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Alibi is installed on your device.</span>
          </div>
        )}

        <div className="border-t border-border pt-3 space-y-2">
          <div className="text-xs font-mono uppercase text-accent-2 font-bold flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5" />
            Phase Notifications
          </div>
          {notifStatus === 'granted' ? (
            <p className="text-xs text-success flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> Notifications enabled.
            </p>
          ) : notifStatus === 'unsupported' ? (
            <p className="text-xs text-ink-muted">
              {isIos
                ? 'Install Alibi to your Home Screen first, then open it to enable iOS notifications.'
                : 'Your browser does not support notifications here.'}
            </p>
          ) : notifStatus === 'denied' ? (
            <p className="text-xs text-danger">
              Notifications are blocked in your browser settings. Enable them in site permissions to receive phase alerts.
            </p>
          ) : (
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="w-full rounded-xl border border-accent-2 text-accent-2 bg-bg font-semibold py-2 px-3 text-xs flex items-center justify-center gap-1.5"
            >
              <Bell className="w-3.5 h-3.5" />
              Enable Notifications
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full text-center text-xs text-ink-muted hover:text-ink pt-1"
        >
          Continue in browser
        </button>
      </div>
    </div>
  );
};
