export interface ThemeTerms {
  loyalFaction: string;
  loyalRank: string;
  hiddenFaction: string;
  hiddenRank: string;
  dangerMeter: string;
}

const DEFAULT_TERMS: ThemeTerms = {
  loyalFaction: 'Loyal',
  loyalRank: 'Loyal',
  hiddenFaction: 'Hidden',
  hiddenRank: 'Hidden',
  dangerMeter: 'Danger',
};

const THEME_TERMS: Record<string, ThemeTerms> = {
  mafia: {
    loyalFaction: 'The Family',
    loyalRank: 'Made Member',
    hiddenFaction: 'The Feds',
    hiddenRank: 'Undercover Agent',
    dangerMeter: 'FBI Heat',
  },
  pirates: {
    loyalFaction: 'The Crew',
    loyalRank: 'Buccaneer',
    hiddenFaction: 'The Crown Spies',
    hiddenRank: 'Royal Navy Mole',
    dangerMeter: 'Navy Pursuit',
  },
  traitors: {
    loyalFaction: 'The Faithful',
    loyalRank: 'Faithful',
    hiddenFaction: 'The Traitors',
    hiddenRank: 'Traitor',
    dangerMeter: 'Traitor Control',
  },
};

/**
 * Returns consistent faction, rank, and danger-meter labels for the active theme.
 * Falls back to neutral canonical terms when theme is omitted so low-level tests stay stable.
 */
export function themeTerms(theme?: string | null): ThemeTerms {
  if (!theme) return DEFAULT_TERMS;
  return THEME_TERMS[theme] ?? DEFAULT_TERMS;
}

/** Prefixes a singular noun phrase with "a" or "an" unless it's uncountable/bare ("Faithful", "Loyal", "Hidden"). */
export function withRankArticle(rank: string): string {
  if (rank === 'Faithful' || rank === 'Loyal' || rank === 'Hidden') return rank;
  return /^[aeiou]/i.test(rank) ? `an ${rank}` : `a ${rank}`;
}
