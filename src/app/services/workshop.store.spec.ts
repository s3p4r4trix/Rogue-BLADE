import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  HARDWARE_INVENTORY,
  STARTER_UNLOCKED_COMPONENT_IDS,
  ensureSaveSchemaVersion
} from '../data/hardware-inventory.data';
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../utils/storage.utils';
import { WorkshopStore } from './workshop.store';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const backing = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => backing.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      backing.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      backing.delete(key);
    }),
    clear: vi.fn(() => {
      backing.clear();
    })
  };
}

describe('WorkshopStore', () => {
  let store: any;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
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

  /**
   * WHY: Unlocking Drone Bays 2–5 must auto-equip the starter kit and remain idempotent
   * so re-running project completion never duplicates bays or shares mutable stats.
   */
  it('should unlock Drone Bays 2–5 idempotently with isolated starter hardware', () => {
    store.unlockDroneBay(2);
    store.unlockDroneBay(2);

    expect(store.unlockedBayCount()).toBe(2);
    const bay2 = store.availableShurikens().find((s: any) => s.id === 'shuriken-02');
    expect(bay2).toBeDefined();
    expect(bay2.name).toBe('Rogue_Unit_02');
    expect(bay2.coordinationMode).toBe('SOLO');
    expect(bay2.semiAI).toBeNull();
    expect(store.routinesMap()['shuriken-02'].length).toBe(2);

    store.recordCombatStats('shuriken-01', { enemiesKilled: 3, lostHealth: 10, timeOnline: 15 });
    expect(store.availableShurikens().find((s: any) => s.id === 'shuriken-02').stats.enemiesKilled).toBe(0);
  });

  /**
   * WHY: Master/Slave invariants require a Semi-AI on MASTER, cap linked SLAVEs at 4,
   * and cleanly revert SLAVEs to SOLO if the MASTER loses its Semi-AI or demotes.
   */
  it('should enforce Master/Slave invariants, 4-slave cap, and clean unlink on demotion', () => {
    for (let bay = 2; bay <= 5; bay++) {
      store.unlockDroneBay(bay);
    }

    // Cannot designate MASTER without an equipped Semi-AI
    store.setCoordination('shuriken-01', 'MASTER');
    expect(store.availableShurikens()[0].coordinationMode).toBe('SOLO');

    // Equip Semi-AI and designate MASTER
    store.equipComponent('shuriken-01', 'semiAI', HARDWARE_INVENTORY.semiAIs[0]);
    store.setCoordination('shuriken-01', 'MASTER');
    expect(store.availableMasters().map((m: any) => m.id)).toEqual(['shuriken-01']);

    // Link bays 2–5 as SLAVEs (4 slaves max)
    store.setCoordination('shuriken-02', 'SLAVE', 'shuriken-01');
    store.setCoordination('shuriken-03', 'SLAVE', 'shuriken-01');
    store.setCoordination('shuriken-04', 'SLAVE', 'shuriken-01');
    store.setCoordination('shuriken-05', 'SLAVE', 'shuriken-01');

    const slaves = store
      .availableShurikens()
      .filter((s: any) => s.coordinationMode === 'SLAVE' && s.masterId === 'shuriken-01');
    expect(slaves.length).toBe(4);

    // Unequipping Semi-AI from MASTER demotes MASTER and unlinks all SLAVEs
    store.equipComponent('shuriken-01', 'semiAI', null);
    for (const drone of store.availableShurikens()) {
      expect(drone.coordinationMode).toBe('SOLO');
      expect(drone.masterId).toBeUndefined();
    }
  });

  /**
   * WHY: Migrating from mvp-1 to m2-1 must preserve unlocked parts and shurikens in-place,
   * whereas unversioned legacy prototype saves reset cleanly.
   */
  it('should migrate mvp-1 saves non-destructively to m2-1 while resetting unversioned saves', () => {
    const mvpStorage = createMemoryStorage({
      [SAVE_KEYS.schemaVersion]: 'mvp-1',
      [SAVE_KEYS.unlockedComponents]: JSON.stringify(['eng-drifter', 'hull-durasteel']),
      [SAVE_KEYS.shurikens]: JSON.stringify([{ id: 'shuriken-01', name: 'Veteran_01' }])
    });
    vi.stubGlobal('localStorage', mvpStorage);

    ensureSaveSchemaVersion();

    expect(mvpStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(JSON.parse(mvpStorage.getItem(SAVE_KEYS.unlockedComponents)!)).toContain('hull-durasteel');
    const migrated = JSON.parse(mvpStorage.getItem(SAVE_KEYS.shurikens)!);
    expect(migrated[0].coordinationMode).toBe('SOLO');
    expect(migrated[0].semiAI).toBeNull();

    const legacyStorage = createMemoryStorage({
      [SAVE_KEYS.unlockedComponents]: JSON.stringify(['eng-screamer'])
    });
    vi.stubGlobal('localStorage', legacyStorage);

    ensureSaveSchemaVersion();

    expect(legacyStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(legacyStorage.getItem(SAVE_KEYS.unlockedComponents)).toBeNull();
  });

  /**
   * WHY: Guardrails must reject NaN/float bay numbers, cap loaded slaves at 4, hydrate stats,
   * wipe partial unversioned saves, survive corrupt routinesMap/shurikens, reconcile stale activeId,
   * hydrate canonical Trigger/Action objects, and validate requiredSensor in isSystemValid.
   */
  it('should harden bay unlocks, migration caps/stats, corrupt saves, activeId, and sensor validity', () => {
    // 1. NaN / float bay unlock guard
    store.unlockDroneBay(NaN);
    store.unlockDroneBay(2.5);
    expect(store.unlockedBayCount()).toBe(1);

    // 2. Partial unversioned legacy save wipe (only resources/stats/activeResearch present)
    const partialLegacy = createMemoryStorage({
      [SAVE_KEYS.resources]: JSON.stringify({ credits: 99999, polymer: 99999, scrap: 99999 }),
      [SAVE_KEYS.activeResearch]: 'res-old'
    });
    vi.stubGlobal('localStorage', partialLegacy);
    ensureSaveSchemaVersion();
    expect(partialLegacy.getItem(SAVE_KEYS.resources)).toBeNull();
    expect(partialLegacy.getItem(SAVE_KEYS.activeResearch)).toBeNull();

    // 3. Corrupt shurikens [null], corrupt routinesMap entry, stale activeShurikenId
    TestBed.resetTestingModule();
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.shurikens]: JSON.stringify([null]),
        [SAVE_KEYS.routinesMap]: JSON.stringify({ 'shuriken-01': 'corrupted' }),
        [SAVE_KEYS.activeShuriken]: 'shuriken-99'
      })
    );
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    const recoveredStore = TestBed.inject(WorkshopStore);
    expect(recoveredStore.activeShurikenId()).toBe('shuriken-01');
    expect(recoveredStore.routines().length).toBe(2);

    // 4. >4 slaves in saved JSON, missing stats on mvp-1, and stale Trigger/Action objects
    TestBed.resetTestingModule();
    const semiAI = HARDWARE_INVENTORY.semiAIs[0];
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.shurikens]: JSON.stringify([
          { id: 'shuriken-01', name: 'M', semiAI, coordinationMode: 'MASTER' },
          { id: 'shuriken-02', name: 'S1', semiAI: null, coordinationMode: 'SLAVE', masterId: 'shuriken-01' },
          { id: 'shuriken-03', name: 'S2', semiAI: null, coordinationMode: 'SLAVE', masterId: 'shuriken-01' },
          { id: 'shuriken-04', name: 'S3', semiAI: null, coordinationMode: 'SLAVE', masterId: 'shuriken-01' },
          { id: 'shuriken-05', name: 'S4', semiAI: null, coordinationMode: 'SLAVE', masterId: 'shuriken-01' },
          { id: 'shuriken-06', name: 'S5', semiAI: null, coordinationMode: 'SLAVE', masterId: 'shuriken-01' }
        ]),
        [SAVE_KEYS.routinesMap]: JSON.stringify({
          'shuriken-01': [
            {
              priority: 1,
              trigger: { id: 'trig_ally_critical', type: 'trigger', value: 'OLD', name: 'OLD' },
              action: { id: 'act_kinetic_ram', type: 'action', value: 'OLD', name: 'OLD', energyCost: 999 }
            }
          ]
        })
      })
    );
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    const squadStore = TestBed.inject(WorkshopStore);

    const slaves = squadStore
      .availableShurikens()
      .filter((s: any) => s.coordinationMode === 'SLAVE' && s.masterId === 'shuriken-01');
    expect(slaves.length).toBe(4);
    expect(() =>
      squadStore.recordCombatStats('shuriken-01', { enemiesKilled: 1, lostHealth: 5, timeOnline: 10 })
    ).not.toThrow();
    expect(squadStore.routines()[0].action?.energyCost).toBe(30);
    // trig_ally_critical requires Radar Array, while shuriken-01 has Proximity Array -> invalid
    expect(squadStore.isSystemValid()).toBe(false);
  });
});
