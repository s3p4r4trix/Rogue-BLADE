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
import { AudioSettings, PlayerProfile, PlayerResources, PlayerStats, ResourceCost } from '../models/player-model';
import { EMPTY_RESOURCES, RESOURCE_KEYS, sanitizeResources } from '../utils/economy.utils';
import { SAVE_KEYS, safeGetItem, safeSetItem } from '../utils/storage.utils';

const DEFAULT_AUDIO_SETTINGS: AudioSettings = { muted: false, volume: 0.6 };

function loadAudioSettings(): AudioSettings {
  const saved = safeGetItem(SAVE_KEYS.audioSettings);
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as Partial<AudioSettings>;
      const volume =
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.min(1, Math.max(0, parsed.volume))
          : DEFAULT_AUDIO_SETTINGS.volume;
      return {
        muted: Boolean(parsed.muted),
        volume
      };
    } catch {
      return { ...DEFAULT_AUDIO_SETTINGS };
    }
  }
  return { ...DEFAULT_AUDIO_SETTINGS };
}

function loadResources(): PlayerResources {
  ensureSaveSchemaVersion();
  const savedResources = safeGetItem(SAVE_KEYS.resources);
  if (savedResources) {
    try {
      return sanitizeResources(JSON.parse(savedResources));
    } catch {
      console.error('Failed to parse saved resources');
    }
  }
  return { ...EMPTY_RESOURCES };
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

/**
 * Loads the run-bound Threat Bar counter (core_mechanics.md Section 6.0). An absent or damaged value
 * is `0`, so every save from before the Threat Bar starts on Tier I without a schema bump.
 */
function loadThreatLevel(): number {
  ensureSaveSchemaVersion();
  const raw = safeGetItem(SAVE_KEYS.threatLevel) ?? '';
  // Strict digits only: a lenient parse turned '12abc' into 12 and the persisted '1e+22' into 1.
  const parsed = /^\d+$/.test(raw) ? Number(raw) : 0;
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

export interface PlayerState {
  resources: PlayerResources;
  /** Run-bound Threat Bar counter: settled strikes since the last wipe (Section 6.0). */
  threatLevel: number;
  profile: PlayerProfile;
  stats: PlayerStats;
  theme: 'substrata';
  roomBackdropsEnabled: boolean;
  autoScrapTier: number;
  audioMuted: boolean;
  audioVolume: number;
}

function loadRoomBackdropsEnabled(): boolean {
  ensureSaveSchemaVersion();
  return safeGetItem(SAVE_KEYS.roomBackdrops) !== 'false';
}

function createInitialPlayerState(): PlayerState {
  ensureSaveSchemaVersion();
  const audio = loadAudioSettings();

  return {
    resources: loadResources(),
    threatLevel: loadThreatLevel(),
    profile: { username: 'Guest_774', email: 'guest.774@zenith-net.local' },
    stats: loadStats(),
    theme: 'substrata',
    roomBackdropsEnabled: loadRoomBackdropsEnabled(),
    autoScrapTier: parseInt(safeGetItem(SAVE_KEYS.autoScrapTier) || '0', 10) || 0,
    audioMuted: audio.muted,
    audioVolume: audio.volume
  };
}

/**
 * PlayerStore
 * Centralized SignalStore for operative profile, currency balances, Substrata display settings, and career stats.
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
    /**
     * Applies a signed delta to any subset of currencies, flooring each balance at zero.
     * Pass a negated cost to spend.
     */
    addResources(delta: ResourceCost): void {
      patchState(store, (state) => {
        const next = { ...state.resources };
        for (const key of RESOURCE_KEYS) {
          next[key] = Math.max(0, next[key] + (delta[key] ?? 0));
        }
        return { resources: next };
      });
    },

    /**
     * Total squad wipe (core_mechanics.md Section 6.7.3): zeroes run-bound Credits and Scrap
     * while permanent Polymer and Zenith Data survive.
     */
    wipeRunResources(): void {
      patchState(store, (state) => ({
        resources: { ...state.resources, credits: 0, scrap: 0 }
      }));
    },

    setRoomBackdropsEnabled(roomBackdropsEnabled: boolean): void {
      patchState(store, { roomBackdropsEnabled });
    },

    setAutoScrapTier(tier: number): void {
      patchState(store, { autoScrapTier: tier });
    },

    setAudioMuted(audioMuted: boolean): void {
      patchState(store, { audioMuted });
    },

    setAudioVolume(volume: number): void {
      const clamped = Math.min(1, Math.max(0, Math.round(volume * 100) / 100));
      patchState(store, { audioVolume: clamped });
    },

    /**
     * Adds one Threat Bar tick for a settled strike that did not wipe the squad (Section 6.0).
     * WHY: ticking on wins, losses, and retreats alike stops endless Tier I farming.
     */
    tickThreat(): void {
      patchState(store, (state) => ({ threatLevel: state.threatLevel + 1 }));
    },

    /** Resets the Threat Bar to Tier I on a total squad wipe (Section 6.7.3 step 6b). */
    resetThreat(): void {
      patchState(store, { threatLevel: 0 });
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
        resources: { ...EMPTY_RESOURCES },
        threatLevel: 0,
        stats: { totalPlayTime: 0, successfulRuns: 0, failedRuns: 0 },
        roomBackdropsEnabled: true,
        autoScrapTier: 0,
        audioMuted: DEFAULT_AUDIO_SETTINGS.muted,
        audioVolume: DEFAULT_AUDIO_SETTINGS.volume
      });
    }
  })),

  withHooks({
    onInit(store, platformId = inject(PLATFORM_ID)) {
      effect(() => {
        safeSetItem(SAVE_KEYS.resources, JSON.stringify(store.resources()));
      });

      effect(() => {
        safeSetItem(SAVE_KEYS.threatLevel, String(store.threatLevel()));
      });

      effect(() => {
        safeSetItem(SAVE_KEYS.stats, JSON.stringify(store.stats()));
      });

      effect(() => {
        const currentTheme = store.theme();
        safeSetItem(SAVE_KEYS.theme, currentTheme);
        if (isPlatformBrowser(platformId)) {
          document.body.classList.remove('theme-zenith', 'theme-ripperdoc', 'theme-neuromancer');
          document.body.classList.add('theme-substrata');
        }
      });

      effect(() => {
        const backdropsOn = store.roomBackdropsEnabled();
        safeSetItem(SAVE_KEYS.roomBackdrops, String(backdropsOn));
        if (isPlatformBrowser(platformId)) {
          document.body.classList.toggle('substrata-backdrops-off', !backdropsOn);
          document.body.classList.toggle('substrata-backdrops-on', backdropsOn);
        }
      });

      effect(() => {
        safeSetItem(SAVE_KEYS.autoScrapTier, store.autoScrapTier().toString());
      });

      effect(() => {
        safeSetItem(
          SAVE_KEYS.audioSettings,
          JSON.stringify({
            muted: store.audioMuted(),
            volume: store.audioVolume()
          })
        );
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
