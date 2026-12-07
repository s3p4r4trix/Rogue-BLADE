import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  HARDWARE_INVENTORY,
  STARTER_UNLOCKED_COMPONENT_IDS
} from '../data/hardware-inventory.data';
import { WorkshopStore } from './workshop.store';

describe('WorkshopStore', () => {
  let store: any;

  vi.stubGlobal('localStorage', {
    getItem: vi.fn().mockReturnValue(null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn()
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WorkshopStore]
    });
    store = TestBed.inject(WorkshopStore);
  });

  /**
   * WHY: Every processor has a hardware-defined 'routineCapacity'. Exceeding it would allow
   * a drone to run more Gambit logic than its processor supports.
   */
  it('should enforce routineCapacity limits when adding new routines', () => {
    const activeShuriken = store.activeShuriken();
    const capacity = activeShuriken.processor.routineCapacity;

    for (let i = 0; i < 5; i++) {
      store.addRoutine();
    }

    expect(store.routines().length).toBeLessThanOrEqual(capacity);
    expect(store.routines().length).toBe(2);
  });

  /**
   * WHY: Non-starter hardware must stay locked until earned through Genesis Chamber research;
   * migrateHardware() must never leak Tier II/III parts into a fresh save.
   */
  it('should lock non-starter hardware to STARTER_UNLOCKED_COMPONENT_IDS on fresh init', () => {
    const unlocked: string[] = store.unlockedComponentIds();
    expect(unlocked).toEqual(STARTER_UNLOCKED_COMPONENT_IDS);
    expect(unlocked).not.toContain('hull-durasteel');
    expect(unlocked).not.toContain('blade-energy');
    expect(unlocked).not.toContain('sens-terahertz');
  });

  /**
   * WHY: If a processor is unexpectedly null, the store falls back safely to capacity 2
   * without throwing runtime exceptions.
   */
  it('should handle routine allocation safely when processor is null', () => {
    const shurikenId = store.activeShurikenId();
    store.equipComponent(shurikenId, 'processor', null);

    const count = store.routines().length;
    for (let i = 0; i < count; i++) {
      store.removeRoutine(0);
    }

    for (let i = 0; i < 5; i++) {
      store.addRoutine();
    }

    expect(store.routines().length).toBe(2);
  });

  /**
   * WHY: Downgrading a processor preserves existing routines while blocking new additions
   * until slot count drops below capacity.
   */
  it('should retain existing routines when downgrading processor capacity', () => {
    const shurikenId = store.activeShurikenId();
    const highCapProc = HARDWARE_INVENTORY.processors[2]; // Omni-Node (Cap 5)
    const lowCapProc = HARDWARE_INVENTORY.processors[0]; // Abacus (Cap 2)

    store.equipComponent(shurikenId, 'processor', highCapProc);
    for (let i = 0; i < 5; i++) store.addRoutine();
    expect(store.routines().length).toBe(5);

    store.equipComponent(shurikenId, 'processor', lowCapProc);
    expect(store.routines().length).toBe(5);
    store.addRoutine();
    expect(store.routines().length).toBe(5);
  });

  /**
   * WHY: System validity prevents deploying drones with half-configured Gambit slots.
   */
  it('should invalidate system if any routine is incomplete', () => {
    const shurikenId = store.activeShurikenId();
    store.equipComponent(shurikenId, 'processor', HARDWARE_INVENTORY.processors[2]);

    expect(store.isSystemValid()).toBe(true);

    store.addRoutine();
    expect(store.routines().length).toBe(3);
    expect(store.isSystemValid()).toBe(false);

    const newIdx = store.routines().length - 1;
    store.setTrigger(newIdx, AVAILABLE_TRIGGERS[0]);
    store.setAction(newIdx, AVAILABLE_ACTIONS[0]);
    expect(store.isSystemValid()).toBe(true);
  });

  /**
   * WHY: Real combat settlement must accumulate career kills, damage taken, and flight time
   * on the active Shuriken persistently.
   */
  it('should accumulate persistent combat statistics via recordCombatStats', () => {
    const shurikenId = store.activeShurikenId();
    store.recordCombatStats(shurikenId, { enemiesKilled: 1, lostHealth: 25, timeOnline: 42 });

    const updated = store.activeShuriken();
    expect(updated.stats.enemiesKilled).toBe(1);
    expect(updated.stats.lostHealth).toBe(25);
    expect(updated.stats.timeOnline).toBe(42);
  });
});
