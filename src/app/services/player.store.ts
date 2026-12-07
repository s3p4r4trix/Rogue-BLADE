import { PLATFORM_ID, computed, effect, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState
} from '@ngrx/signals';
import { ensureSaveSchemaVersion } from '../data/hardware-inventory.data';
import { PlayerProfile, PlayerResources, PlayerStats } from '../models/player-model';
import { SAVE_KEYS, safeGetItem, safeSetItem } from '../utils/storage.utils';

function loadResources(): PlayerResources {
  ensureSaveSchemaVersion();
  const savedResources = safeGetItem(SAVE_KEYS.resources);
  if (savedResources) {
    try {
      return JSON.parse(savedResources);
    } catch {
      console.error('Failed to parse saved resources');
    }
  }
  return { credits: 0, polymer: 0, scrap: 0 };
}

function loadStats(): PlayerStats {
  ensureSaveSchemaVersion();
  const savedStats = safeGetItem(SAVE_KEYS.stats);
  if (savedStats) {
    try {
      return JSON.parse(savedStats);
    } catch {
      console.error('Failed to parse saved stats');
    }
  }
  return { totalPlayTime: 0, successfulRuns: 0, failedRuns: 0 };
}

export interface PlayerState {
  resources: PlayerResources;
  profile: PlayerProfile;
  stats: PlayerStats;
  theme: 'zenith' | 'ripperdoc' | 'neuromancer';
  autoScrapTier: number;
}

function createInitialPlayerState(): PlayerState {
  const savedTheme = safeGetItem(SAVE_KEYS.theme);
  const validTheme =
    savedTheme === 'zenith' || savedTheme === 'ripperdoc' || savedTheme === 'neuromancer'
      ? savedTheme
      : 'neuromancer';

  return {
    resources: loadResources(),
    profile: { username: 'Guest_774', email: 'guest.774@zenith-net.local' },
    stats: loadStats(),
    theme: validTheme,
    autoScrapTier: parseInt(safeGetItem(SAVE_KEYS.autoScrapTier) || '0', 10) || 0
  };
}

/**
 * PlayerStore
 * Centralized SignalStore for operative profile, currency balances, theme, and career stats.
 */
export const PlayerStore = signalStore(
  { providedIn: 'root' },
  withState<PlayerState>(createInitialPlayerState),

  withComputed(({ stats }) => ({
    /** Formatted playtime string in HH:MM:SS format. */
    formattedPlayTime: computed(() => {
      const seconds = stats().totalPlayTime;
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      const remainingSeconds = seconds % 60;
      return `${hours}h ${minutes}m ${remainingSeconds}s`;
    })
  })),

  withMethods((store) => ({
    addCredits(amount: number): void {
      patchState(store, (state) => ({
        resources: { ...state.resources, credits: Math.max(0, state.resources.credits + amount) }
      }));
    },

    spendCredits(amount: number): boolean {
      if (store.resources().credits >= amount) {
        patchState(store, (state) => ({
          resources: { ...state.resources, credits: state.resources.credits - amount }
        }));
        return true;
      }
      return false;
    },

    addPolymer(amount: number): void {
      patchState(store, (state) => ({
        resources: { ...state.resources, polymer: Math.max(0, state.resources.polymer + amount) }
      }));
    },

    spendPolymer(amount: number): boolean {
      if (store.resources().polymer >= amount) {
        patchState(store, (state) => ({
          resources: { ...state.resources, polymer: state.resources.polymer - amount }
        }));
        return true;
      }
      return false;
    },

    addScrap(amount: number): void {
      patchState(store, (state) => ({
        resources: { ...state.resources, scrap: Math.max(0, state.resources.scrap + amount) }
      }));
    },

    spendScrap(amount: number): boolean {
      if (store.resources().scrap >= amount) {
        patchState(store, (state) => ({
          resources: { ...state.resources, scrap: state.resources.scrap - amount }
        }));
        return true;
      }
      return false;
    },

    addResources(rewards: { polymer: number; scrap: number; credits: number }): void {
      patchState(store, (state) => ({
        resources: {
          polymer: Math.max(0, state.resources.polymer + rewards.polymer),
          scrap: Math.max(0, state.resources.scrap + rewards.scrap),
          credits: Math.max(0, state.resources.credits + rewards.credits)
        }
      }));
    },

    setTheme(theme: 'zenith' | 'ripperdoc' | 'neuromancer'): void {
      patchState(store, { theme });
    },

    setAutoScrapTier(tier: number): void {
      patchState(store, { autoScrapTier: tier });
    },

    incrementSuccessfulRuns(): void {
      patchState(store, (state) => ({
        stats: { ...state.stats, successfulRuns: state.stats.successfulRuns + 1 }
      }));
    },

    incrementFailedRuns(): void {
      patchState(store, (state) => ({
        stats: { ...state.stats, failedRuns: state.stats.failedRuns + 1 }
      }));
    },

    /** Resets resources, career stats, and auto-scrap protocol for a fresh MVP run. */
    resetProgress(): void {
      patchState(store, {
        resources: { credits: 0, polymer: 0, scrap: 0 },
        stats: { totalPlayTime: 0, successfulRuns: 0, failedRuns: 0 },
        autoScrapTier: 0
      });
    }
  })),

  withHooks({
    onInit(store, platformId = inject(PLATFORM_ID)) {
      effect(() => {
        safeSetItem(SAVE_KEYS.resources, JSON.stringify(store.resources()));
      });

      effect(() => {
        safeSetItem(SAVE_KEYS.stats, JSON.stringify(store.stats()));
      });

      effect(() => {
        const currentTheme = store.theme();
        safeSetItem(SAVE_KEYS.theme, currentTheme);
        if (isPlatformBrowser(platformId)) {
          document.body.classList.remove('theme-zenith', 'theme-ripperdoc', 'theme-neuromancer');
          document.body.classList.add(`theme-${currentTheme}`);
        }
      });

      effect(() => {
        safeSetItem(SAVE_KEYS.autoScrapTier, store.autoScrapTier().toString());
      });

      if (isPlatformBrowser(platformId)) {
        setInterval(() => {
          patchState(store, (state) => ({
            stats: { ...state.stats, totalPlayTime: state.stats.totalPlayTime + 1 }
          }));
        }, 1000);
      }
    }
  })
);
