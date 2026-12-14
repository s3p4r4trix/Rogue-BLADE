/**
 * Schema version for local persistence.
 * Bumping this triggers non-destructive migration from 'mvp-1'/'m2-1'/'m2-2' or resets unversioned saves.
 * 'm3-1' adds `zenithData` to resources and the persisted `unlockedBays` count (two-tier economy).
 * 'm3-2' adds the run-bound Part Stash (`partStash`, core_mechanics.md Section 6.8.4).
 */
export const SAVE_SCHEMA_VERSION = 'm3-2';

export const SAVE_KEYS = {
  schemaVersion: 'rogueBlade_saveVersion',
  shurikens: 'rogueBlade_shurikens',
  unlockedComponents: 'rogueBlade_unlockedComponents',
  routinesMap: 'rogueBlade_routinesMap',
  activeShuriken: 'rogueBlade_activeShuriken',
  resources: 'rogueBlade_resources',
  stats: 'rogueBlade_stats',
  theme: 'rogueBlade_theme',
  roomBackdrops: 'rogueBlade_roomBackdrops',
  autoScrapTier: 'rogueBlade_autoScrapTier',
  audioSettings: 'rogueBlade_audioSettings',
  projects: 'rogueBlade_projects',
  activeResearch: 'rogueBlade_activeResearch',
  unlockedBays: 'rogueBlade_unlockedBays',
  partStash: 'rogueBlade_partStash',
  pendingSalvage: 'rogueBlade_pendingSalvage',
  threatLevel: 'rogueBlade_threatLevel'
} as const;

export const ALL_SAVE_KEYS: string[] = Object.values(SAVE_KEYS);

/**
 * Safely reads a value from localStorage when running in a browser environment.
 */
export function safeGetItem(key: string): string | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Safely writes a value to localStorage when running in a browser environment.
 */
export function safeSetItem(key: string, value: string): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or SSR access errors
  }
}

/**
 * Safely removes a key from localStorage when running in a browser environment.
 */
export function safeRemoveItem(key: string): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore SSR/restricted storage errors
  }
}

/**
 * Clears all Rogue:BLADE persistence keys and records the current schema version.
 */
export function clearAllSavedData(): void {
  for (const key of ALL_SAVE_KEYS) {
    safeRemoveItem(key);
  }
  safeSetItem(SAVE_KEYS.schemaVersion, SAVE_SCHEMA_VERSION);
}
