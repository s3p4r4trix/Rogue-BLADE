import { effect } from '@angular/core';
import { patchState, signalStore, withHooks, withMethods, withState } from '@ngrx/signals';
import { safeGetItem, safeSetItem } from '../utils/storage.utils';

/**
 * localStorage key for the ambient toggle.
 *
 * WHY: Kept out of `SAVE_KEYS` and the versioned save schema on purpose. It is a device-level
 * listening preference, not run progress, so it must survive save resets and schema migrations
 * the same way a phone's own volume does.
 */
export const AMBIENT_ENABLED_STORAGE_KEY = 'rogueBlade_ambientEnabled';

interface AudioPreferencesState {
  ambientEnabled: boolean;
}

/**
 * Reads the persisted ambient toggle. Anything other than the literal string `'false'`
 * (missing key, corrupted value, storage blocked) falls back to ambient on.
 */
export function loadAmbientEnabled(): boolean {
  return safeGetItem(AMBIENT_ENABLED_STORAGE_KEY) !== 'false';
}

/**
 * AudioPreferencesStore
 * Holds listening preferences that sit beside the master mute and volume in PlayerStore.
 * WHY: Ambient hums are the sound players most often want off while keeping combat and UI feedback.
 */
export const AudioPreferencesStore = signalStore(
  { providedIn: 'root' },
  withState<AudioPreferencesState>(() => ({ ambientEnabled: loadAmbientEnabled() })),
  withMethods((store) => ({
    setAmbientEnabled(ambientEnabled: boolean): void {
      patchState(store, { ambientEnabled });
    }
  })),
  withHooks({
    onInit(store) {
      effect(() => {
        safeSetItem(AMBIENT_ENABLED_STORAGE_KEY, String(store.ambientEnabled()));
      });
    }
  })
);
