import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../utils/storage.utils';
import { MissionStore } from './mission.store';
import { PlayerStore } from './player.store';

function stubStorage(initial: Record<string, string>) {
  const backing = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => void backing.set(key, value),
    removeItem: (key: string) => void backing.delete(key),
    clear: () => backing.clear()
  });
}

describe('MissionStore contract board (Threat Bar window)', () => {
  beforeEach(() => {
    stubStorage({ [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION });
    TestBed.configureTestingModule({});
  });

  const boardTiers = () => TestBed.inject(MissionStore).availableContracts().map((contract) => contract.difficulty);

  /** WHY: a fresh run offers only Tier I with the fixed Tier I length, whatever the career win count is. */
  it('offers only Tier I at threat 0, with fixed 60 s contracts and one wave', () => {
    const player = TestBed.inject(PlayerStore);
    for (let win = 0; win < 40; win++) player.incrementSuccessfulRuns();
    const store = TestBed.inject(MissionStore);
    store.refreshContracts();
    const contracts = store.availableContracts();
    expect(contracts).toHaveLength(3);
    expect(contracts.every((contract) => contract.difficulty === 'Tier I (Low)')).toBe(true);
    expect(contracts.every((contract) => contract.durationSeconds === 60 && contract.totalWaves === 1)).toBe(true);
    expect(new Set(contracts.map((contract) => contract.targetName)).size).toBe(3);
  });

  /** WHY: the window moves with threat, drops Tier I two tiers up, and never offers a Phalanx below Tier III. */
  it('slides the window as threat climbs and resets to Tier I on a wipe', () => {
    const player = TestBed.inject(PlayerStore);
    const store = TestBed.inject(MissionStore);
    const setThreat = (target: number) => {
      player.resetThreat();
      for (let tick = 0; tick < target; tick++) player.tickThreat();
      store.refreshContracts();
    };

    setThreat(10);
    expect(boardTiers()).toEqual(['Tier I (Low)', 'Tier II (Moderate)', 'Tier II (Moderate)']);
    setThreat(20);
    expect(boardTiers()).toEqual(['Tier II (Moderate)', 'Tier III (High)', 'Tier III (High)']);
    setThreat(30);
    expect(boardTiers()).toEqual(['Tier III (High)', 'Tier IV (Extreme)', 'Tier IV (Extreme)']);

    for (let reroll = 0; reroll < 20; reroll++) {
      setThreat(10);
      expect(store.availableContracts().some((contract) => contract.enemyTypeId === 'PHALANX_TANK')).toBe(false);
    }

    player.resetThreat();
    store.refreshContracts();
    expect(boardTiers()).toEqual(['Tier I (Low)', 'Tier I (Low)', 'Tier I (Low)']);
  });
});
