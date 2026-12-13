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

  /**
   * WHY: Save Schema Discipline. A save from before the Threat Bar has no threat key; it must load at
   * Tier I (threatLevel 0) without wiping anything, and the first tick must persist (core_mechanics.md Section 6.0).
   */
  it('should load an old save at threat 0 and persist each tick', () => {
    const store = TestBed.inject(PlayerStore);
    expect(store.threatLevel()).toBe(0);
    store.tickThreat();
    store.tickThreat();
    TestBed.tick();
    expect(store.threatLevel()).toBe(2);
    expect(localStorage.getItem(SAVE_KEYS.threatLevel)).toBe('2');
    expect(store.resources().credits).toBe(640);
  });

  /** WHY: a squad wipe resets the run, so the board must return to Tier I (Section 6.7.3 step 6b). */
  it('should reset the threat level to zero', () => {
    const store = TestBed.inject(PlayerStore);
    store.tickThreat();
    store.resetThreat();
    expect(store.threatLevel()).toBe(0);
  });

  /** WHY: a damaged persisted counter must not break the board with NaN or a negative tier. */
  it.each(['abc', '-4', '', '12abc', '1e3', '3.9', ' 7 ', '1e+22', '9007199254740993'])('should treat a damaged threat value %j as zero', (raw) => {
    vi.stubGlobal('localStorage', createMemoryStorage({ [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION, [SAVE_KEYS.threatLevel]: raw }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [PlayerStore] });
    expect(TestBed.inject(PlayerStore).threatLevel()).toBe(0);
  });

  /** WHY: a saved counter must survive a reload so a closed tab cannot reset the run. */
  it('should restore a saved threat level', () => {
    vi.stubGlobal('localStorage', createMemoryStorage({ [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION, [SAVE_KEYS.threatLevel]: '14' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [PlayerStore] });
    expect(TestBed.inject(PlayerStore).threatLevel()).toBe(14);
  });
});
