import React from 'react';
import { ClipboardList, FileText, Newspaper, Users } from 'lucide-react';
import { THEMES } from '../config/themes';
import { GameBundle } from '../types/game';

export type NavTab = 'today' | 'roster' | 'records' | 'backroom';

interface BottomNavProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  bundle: GameBundle;
  coverIdActive: boolean;
  hasUnreadCovert?: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelect,
  bundle,
  coverIdActive,
  hasUnreadCovert = false,
}) => {
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const me = pub.players[myUid];

  let backroomLabel = 'Ledger';
  if (me?.status === 'ELIMINATED') {
    backroomLabel = copy.eliminatedZone;
  } else if (secret?.faction === 'HIDDEN' && !coverIdActive) {
    backroomLabel = copy.covertTab;
  }

  const tabs: { id: NavTab; label: string; icon: React.ReactNode; showDot?: boolean }[] = [
    { id: 'today', label: 'Today', icon: <Newspaper className="w-5 h-5" /> },
    { id: 'roster', label: 'Roster', icon: <Users className="w-5 h-5" /> },
    { id: 'records', label: 'Records', icon: <ClipboardList className="w-5 h-5" /> },
    {
      id: 'backroom',
      label: backroomLabel,
      icon: <FileText className="w-5 h-5" />,
      showDot: Boolean(hasUnreadCovert && !coverIdActive && secret?.faction === 'HIDDEN'),
    },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-bg/95 backdrop-blur pb-safe">
      <div className="max-w-lg mx-auto grid grid-cols-4">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelect(t.id)}
              className={`flex flex-col items-center justify-center py-2.5 px-1 text-[11px] font-medium transition ${
                active ? 'text-accent-2' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span className="relative">
                {t.icon}
                {t.showDot && (
                  <span
                    aria-label="Unread covert message"
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-accent-2"
                  />
                )}
              </span>
              <span className="mt-1 truncate max-w-full">{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
