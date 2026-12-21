// Theme and settings types
export type Theme = 'dark' | 'light' | 'system';

export type SettingsState = {
  theme: Theme;
};

// Analytics types
export type PageVisit = {
  id: string;
  url: string;
  domain: string;
  title: string;
  startTime: number; // epoch ms
  endTime: number; // epoch ms
  duration: number; // ms (precomputed)
};

export type DomainCategory = 'Social Media' | 'Work' | 'News' | 'Entertainment' | 'Shopping' | 'Development' | 'Other';

export type DomainSummary = {
  domain: string;
  category: DomainCategory;
  totalDuration: number;
  visitCount: number;
};

export type TimeRange = 'today' | '7days' | '30days' | 'all';

export type AnalyticsSettings = {
  blocklist: string[];
  trackingEnabled: boolean;
  pinnedDomains: string[];
  customCategories: Record<string, DomainCategory>;
  idleTimeoutMs: number; // ms of inactivity before pausing timer (0 = disabled)
};

// Focus mode types
export type FocusBudget = {
  domain: string;
  dailyLimitMs: number; // daily budget in milliseconds
};

export type BudgetStatus = 'ok' | 'warning' | 'exceeded';
