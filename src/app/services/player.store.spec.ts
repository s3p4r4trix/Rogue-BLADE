import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../utils/storage.utils';
import { PlayerStore } from './player.store';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const backing = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => backing.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void backing.set(key, value)),
    removeItem: vi.fn((key: string) => void backing.delete(key)),
    clear: vi.fn(() => backing.clear())
  };
}

describe('PlayerStore two-tier economy', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: 'm2-2',
        [SAVE_KEYS.resources]: JSON.stringify({ credits: 640, polymer: 90, scrap: 310 })
      })
    );
    TestBed.configureTestingModule({ providers: [PlayerStore] });
  });

  /**
   * WHY: Save Schema Discipline. An m2-2 balance has no zenithData; loading it must keep every
   * existing currency and start Zenith Data at zero instead of producing undefined/NaN math.
   */
  it('should load an m2-2 balance with Zenith Data defaulted to zero', () => {
    const store = TestBed.inject(PlayerStore);
    expect(store.resources()).toEqual({ credits: 640, polymer: 90, scrap: 310, zenithData: 0 });
    expect(localStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
  });

  /**
   * WHY: core_mechanics.md 6.7.3. The wipe must erase only run-bound Credits and Scrap;
   * losing Polymer or Zenith Data would make a failed run worthless.
   */
  it('should zero Credits and Scrap on wipe while keeping Polymer and Zenith Data', () => {
    const store = TestBed.inject(PlayerStore);
    store.addResources({ zenithData: 18 });
    store.wipeRunResources();
    expect(store.resources()).toEqual({ credits: 0, polymer: 90, scrap: 0, zenithData: 18 });
  });

  /**
   * WHY: Partial deltas spend or award a subset of currencies. Omitted currencies must not move,
   * and an overspend must floor at zero instead of going negative.
   */
  it('should apply partial deltas and floor overspends at zero', () => {
    const store = TestBed.inject(PlayerStore);
    store.addResources({ credits: -200, scrap: -100 });
    expect(store.resources()).toEqual({ credits: 440, polymer: 90, scrap: 210, zenithData: 0 });
    store.addResources({ zenithData: -5, polymer: -1000 });
    expect(store.resources()).toEqual({ credits: 440, polymer: 0, scrap: 210, zenithData: 0 });
  });
});
