import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  DEFAULT_SHURIKEN,
  HARDWARE_INVENTORY,
  STARTER_UNLOCKED_COMPONENT_IDS,
  createStarterShuriken,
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
   * WHY: The target-priority setting is persisted per drone and must reject values the sensor cannot
   * rank, so a bad call never corrupts a save or a hostile lock.
   */
  it('sets targetPriority on one drone and ignores illegal values or unknown drones', () => {
    const droneId = store.activeShuriken().id;
    store.setTargetPriority(droneId, 'EMP_WARDEN');
    expect(store.activeShuriken().targetPriority).toBe('EMP_WARDEN');
    store.setTargetPriority(droneId, 'BOGUS');
    expect(store.activeShuriken().targetPriority).toBe('EMP_WARDEN');
    store.setTargetPriority('no-such-drone', 'PHALANX_TANK');
    expect(store.activeShuriken().targetPriority).toBe('EMP_WARDEN');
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
   * WHY: Unlocking is permanent and idempotent, but the bay starts empty (two-tier economy):
   * the drone is a run-bound purchase. Fabrication must equip the starter kit, refuse a second
   * build in the same bay, and never share mutable stats with Bay 1.
   */
  it('should unlock Drone Bays 2–5 idempotently and fabricate isolated starter hardware', () => {
    store.unlockDroneBay(2);
    store.unlockDroneBay(2);

    expect(store.unlockedBayCount()).toBe(2);
    expect(store.availableShurikens().length).toBe(1);
    expect(store.emptyBayNumbers()).toEqual([2]);

    expect(store.fabricateDrone(2)).toBe(true);
    expect(store.fabricateDrone(2)).toBe(false);
    expect(store.emptyBayNumbers()).toEqual([]);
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
      store.fabricateDrone(bay);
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
   * WHY: Migrating from mvp-1 or m2-1 to m2-2 must preserve unlocked parts and shurikens in-place
   * while consolidating legacy themes onto Substrata, whereas unversioned saves reset cleanly.
   */
  it('should migrate mvp-1 and m2-1 saves non-destructively to m2-2 while resetting unversioned saves', () => {
    const mvpStorage = createMemoryStorage({
      [SAVE_KEYS.schemaVersion]: 'mvp-1',
      [SAVE_KEYS.unlockedComponents]: JSON.stringify(['eng-drifter', 'hull-durasteel']),
      [SAVE_KEYS.shurikens]: JSON.stringify([{ id: 'shuriken-01', name: 'Veteran_01' }]),
      [SAVE_KEYS.theme]: 'ripperdoc'
    });
    vi.stubGlobal('localStorage', mvpStorage);

    ensureSaveSchemaVersion();

    expect(mvpStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(mvpStorage.getItem(SAVE_KEYS.theme)).toBe('substrata');
    expect(mvpStorage.getItem(SAVE_KEYS.roomBackdrops)).toBe('true');
    expect(JSON.parse(mvpStorage.getItem(SAVE_KEYS.unlockedComponents)!)).toContain('hull-durasteel');
    const migrated = JSON.parse(mvpStorage.getItem(SAVE_KEYS.shurikens)!);
    expect(migrated[0].coordinationMode).toBe('SOLO');
    expect(migrated[0].semiAI).toBeNull();

    const m21Storage = createMemoryStorage({
      [SAVE_KEYS.schemaVersion]: 'm2-1',
      [SAVE_KEYS.unlockedComponents]: JSON.stringify(['eng-drifter', 'form-sphere']),
      [SAVE_KEYS.theme]: 'zenith'
    });
    vi.stubGlobal('localStorage', m21Storage);

    ensureSaveSchemaVersion();

    expect(m21Storage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(m21Storage.getItem(SAVE_KEYS.theme)).toBe('substrata');
    expect(m21Storage.getItem(SAVE_KEYS.roomBackdrops)).toBe('true');
    expect(JSON.parse(m21Storage.getItem(SAVE_KEYS.unlockedComponents)!)).toContain('form-sphere');

    const legacyStorage = createMemoryStorage({
      [SAVE_KEYS.unlockedComponents]: JSON.stringify(['eng-screamer'])
    });
    vi.stubGlobal('localStorage', legacyStorage);

    ensureSaveSchemaVersion();

    expect(legacyStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(legacyStorage.getItem(SAVE_KEYS.unlockedComponents)).toBeNull();
  });

  /**
   * WHY: core_mechanics.md 6.8.6. An m3-1 save must keep every drone with its equipped parts and
   * get one spare of every unlocked non-starter blueprint in the stash, exactly once, and lose nothing.
   */
  it('should migrate an m3-1 save with one spare per unlocked blueprint and keep every drone as it was', () => {
    const drones = [
      { ...createStarterShuriken(1), hull: HARDWARE_INVENTORY.hulls[2], hp: 120 },
      { ...createStarterShuriken(2), hull: HARDWARE_INVENTORY.hulls[2] }
    ];
    const m31 = createMemoryStorage({
      [SAVE_KEYS.schemaVersion]: 'm3-1',
      [SAVE_KEYS.unlockedComponents]: JSON.stringify([...STARTER_UNLOCKED_COMPONENT_IDS, 'hull-durasteel', 'blade-hammer', 'bay-2', 'not-a-part']),
      [SAVE_KEYS.shurikens]: JSON.stringify(drones),
      [SAVE_KEYS.resources]: JSON.stringify({ credits: 10, polymer: 20, scrap: 30, zenithData: 40 })
    });
    vi.stubGlobal('localStorage', m31);

    ensureSaveSchemaVersion();

    expect(m31.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(JSON.parse(m31.getItem(SAVE_KEYS.partStash)!)).toEqual({ 'hull-durasteel': 1, 'blade-hammer': 1 });
    // Nothing is lost: both drones still carry Durasteel, balances and the hp survive untouched.
    const savedDrones = JSON.parse(m31.getItem(SAVE_KEYS.shurikens)!);
    expect(savedDrones.map((drone: any) => drone.hull.id)).toEqual(['hull-durasteel', 'hull-durasteel']);
    expect(savedDrones[0].hp).toBe(120);
    expect(JSON.parse(m31.getItem(SAVE_KEYS.resources)!)).toEqual({ credits: 10, polymer: 20, scrap: 30, zenithData: 40 });

    // A second run must not grant the spares again after the player used one.
    m31.setItem(SAVE_KEYS.partStash, JSON.stringify({ 'blade-hammer': 1 }));
    m31.setItem(SAVE_KEYS.schemaVersion, 'm3-1');
    ensureSaveSchemaVersion();
    expect(JSON.parse(m31.getItem(SAVE_KEYS.partStash)!)).toEqual({ 'blade-hammer': 1 });
  });

  /** WHY: a fresh install or an m3-2 save must load its stash; corrupt entries must not poison it. */
  it('should load a persisted stash and discard corrupt entries', () => {
    TestBed.resetTestingModule();
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.partStash]: JSON.stringify({ 'hull-carbon': 2, 'hull-scrap': 3, 'ghost-part': 1, 'blade-hammer': -4, 'eng-hauler': 'x' })
      })
    );
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    expect(TestBed.inject(WorkshopStore).partStash()).toEqual({ 'hull-carbon': 2 });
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

  /**
   * WHY: Drone Bays 2–5, Semi-AI assignments, Master/Slave links, and active bay selection
   * must survive a full store reload, enforce 2..5 bounds, bootstrap mvp-1 saves, and normalize
   * invalid Master/Slave links on load or demotion.
   */
  it('should persist Bays 2–5 across reload, bootstrap mvp-1 saves, and normalize invalid Master/Slave links', () => {
    // 1. Out-of-bounds bay numbers rejected
    store.unlockDroneBay(0);
    store.unlockDroneBay(1);
    store.unlockDroneBay(6);
    expect(store.unlockedBayCount()).toBe(1);

    // 2. Unlock Bays 2–5, verify starter hardware + 2 default routines on each, equip Semi-AI + roles
    const sharedStorage = createMemoryStorage({
      [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
      [SAVE_KEYS.unlockedComponents]: JSON.stringify([
        ...STARTER_UNLOCKED_COMPONENT_IDS,
        'semi-feral',
        'semi-guardian'
      ])
    });
    vi.stubGlobal('localStorage', sharedStorage);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    const firstSession = TestBed.inject(WorkshopStore);

    for (const bay of [2, 3, 4, 5]) {
      firstSession.unlockDroneBay(bay);
      firstSession.fabricateDrone(bay);
    }
    expect(firstSession.unlockedBayCount()).toBe(5);
    expect(firstSession.availableShurikens().map((s: any) => s.id)).toEqual([
      'shuriken-01',
      'shuriken-02',
      'shuriken-03',
      'shuriken-04',
      'shuriken-05'
    ]);
    for (const id of ['shuriken-02', 'shuriken-03', 'shuriken-04', 'shuriken-05']) {
      firstSession.setActiveShuriken(id);
      expect(firstSession.routines().length).toBe(2);
      expect(firstSession.activeShuriken()?.engine?.id).toBe('eng-drifter');
    }

    firstSession.setActiveShuriken('shuriken-01');
    const feral = HARDWARE_INVENTORY.semiAIs.find((a) => a.id === 'semi-feral')!;
    firstSession.equipComponent('shuriken-01', 'semiAI', feral);
    firstSession.setCoordination('shuriken-01', 'MASTER');
    firstSession.setCoordination('shuriken-02', 'SLAVE', 'shuriken-01');
    firstSession.setCoordination('shuriken-03', 'SLAVE', 'shuriken-01');
    firstSession.setActiveShuriken('shuriken-03');
    TestBed.flushEffects();

    // Reload WorkshopStore against the exact same localStorage
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    const reloaded = TestBed.inject(WorkshopStore);

    expect(sharedStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
    expect(reloaded.unlockedBayCount()).toBe(5);
    expect(reloaded.activeShurikenId()).toBe('shuriken-03');
    const reloadedMaster = reloaded.availableShurikens().find((s: any) => s.id === 'shuriken-01')!;
    const reloadedSlave2 = reloaded.availableShurikens().find((s: any) => s.id === 'shuriken-02')!;
    expect(reloadedMaster.semiAI?.id).toBe('semi-feral');
    expect(reloadedMaster.coordinationMode).toBe('MASTER');
    expect(reloadedSlave2.coordinationMode).toBe('SLAVE');
    expect(reloadedSlave2.masterId).toBe('shuriken-01');

    // Demoting Master cleanly unlinks Slaves
    reloaded.setCoordination('shuriken-01', 'SOLO');
    expect(reloaded.availableShurikens().find((s: any) => s.id === 'shuriken-02')!.coordinationMode).toBe('SOLO');
    expect(reloaded.availableShurikens().find((s: any) => s.id === 'shuriken-02')!.masterId).toBeUndefined();

    // 3. Full WorkshopStore bootstrap on mvp-1 save + normalization of broken MASTER/SLAVE links
    TestBed.resetTestingModule();
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: 'mvp-1',
        [SAVE_KEYS.unlockedComponents]: JSON.stringify([...STARTER_UNLOCKED_COMPONENT_IDS, 'hull-durasteel']),
        [SAVE_KEYS.shurikens]: JSON.stringify([{ id: 'shuriken-01', name: 'MvpUnit' }])
      })
    );
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    const mvpBoot = TestBed.inject(WorkshopStore);
    expect(mvpBoot.unlockedComponentIds()).toContain('hull-durasteel');
    expect(mvpBoot.availableShurikens()[0].name).toBe('MvpUnit');
    expect(mvpBoot.availableShurikens()[0].coordinationMode).toBe('SOLO');

    TestBed.resetTestingModule();
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.shurikens]: JSON.stringify([
          { id: 'shuriken-01', name: 'BadMaster', semiAI: null, coordinationMode: 'MASTER' },
          { id: 'shuriken-02', name: 'SelfSlave', semiAI: null, coordinationMode: 'SLAVE', masterId: 'shuriken-02' },
          { id: 'shuriken-03', name: 'OrphanSlave', semiAI: null, coordinationMode: 'SLAVE', masterId: 'missing-id' }
        ])
      })
    );
    TestBed.configureTestingModule({ providers: [WorkshopStore] });
    const normalized = TestBed.inject(WorkshopStore);
    expect(normalized.availableShurikens().map((s: any) => s.coordinationMode)).toEqual(['SOLO', 'SOLO', 'SOLO']);
    expect(normalized.availableShurikens()[1].masterId).toBeUndefined();
    expect(normalized.availableShurikens()[2].masterId).toBeUndefined();
  });

  describe('two-tier economy wipe and fabrication', () => {
    /**
     * WHY: core_mechanics.md 6.7.3. A wipe must strip Bay 1 back to the free Starter Kit and scrap
     * Bays 2–5, yet keep permanent progress: bay unlocks, blueprints, routines, Bay 1's name and
     * career stats. A broken Swarm link must not survive either.
     */
    it('should reset Bay 1 to the Starter Kit, empty Bays 2–5, and keep permanent progress', () => {
      for (const bay of [2, 3]) {
        store.unlockDroneBay(bay);
        store.fabricateDrone(bay);
      }
      store.unlockComponent('semi-feral');
      store.renameShuriken('shuriken-01', 'Nova');
      store.recordCombatStats('shuriken-01', { enemiesKilled: 7, lostHealth: 40, timeOnline: 90 });
      store.equipComponent('shuriken-01', 'hull', HARDWARE_INVENTORY.hulls[HARDWARE_INVENTORY.hulls.length - 1]);
      store.equipComponent('shuriken-01', 'semiAI', HARDWARE_INVENTORY.semiAIs[0]);
      store.setCoordination('shuriken-01', 'MASTER');
      store.setCoordination('shuriken-02', 'SLAVE', 'shuriken-01');
      store.setActiveShuriken('shuriken-01');
      store.addRoutine();
      store.setTargetPriority('shuriken-01', 'EMP_WARDEN');
      store.setActiveShuriken('shuriken-03');
      const routinesBefore = store.routinesMap();

      store.wipeSquad();

      const hangar = store.availableShurikens();
      expect(hangar.map((drone: any) => drone.id)).toEqual(['shuriken-01']);
      const bayOne = hangar[0];
      expect(bayOne.name).toBe('Nova');
      expect(bayOne.stats.enemiesKilled).toBe(7);
      expect(bayOne.hull.id).toBe(DEFAULT_SHURIKEN.hull!.id);
      expect(bayOne.semiAI).toBeNull();
      expect(bayOne.coordinationMode).toBe('SOLO');
      // WHY: target priority is a program setting like routines, so a wipe must not silently reset it.
      expect(bayOne.targetPriority).toBe('EMP_WARDEN');
      expect(store.activeShurikenId()).toBe('shuriken-01');
      expect(store.unlockedBayCount()).toBe(3);
      expect(store.emptyBayNumbers()).toEqual([2, 3]);
      expect(store.unlockedComponentIds()).toContain('semi-feral');
      expect(store.routinesMap()).toEqual(routinesBefore);
    });

    /**
     * WHY: A refabricated drone should run the program the player wrote before the wipe;
     * rebuilding Gambits every run would punish learning instead of hardware loss.
     */
    it('should restore saved routines when a wiped bay is refabricated', () => {
      store.unlockDroneBay(2);
      store.fabricateDrone(2);
      store.setActiveShuriken('shuriken-02');
      store.removeRoutine(0);
      expect(store.routines().length).toBe(1);

      store.wipeSquad();
      expect(store.fabricateDrone(2)).toBe(true);
      store.setActiveShuriken('shuriken-02');
      expect(store.routines().length).toBe(1);
    });

    /**
     * WHY: Fabrication must keep the hangar in bay order regardless of build order, so bay tabs,
     * deployment, and squad lists never shuffle drones after a wipe.
     */
    it('should keep the hangar sorted by bay when bays are fabricated out of order', () => {
      for (const bay of [2, 3, 4]) store.unlockDroneBay(bay);
      store.fabricateDrone(4);
      store.fabricateDrone(2);
      expect(store.availableShurikens().map((drone: any) => drone.id)).toEqual([
        'shuriken-01',
        'shuriken-02',
        'shuriken-04'
      ]);
      expect(store.emptyBayNumbers()).toEqual([3]);
    });

    /**
     * WHY: Drones cannot exist in locked bays, and Bay 1 is never bought. Locked, filled,
     * out-of-range, and fractional bays must all be refused without touching the hangar.
     */
    it('should refuse fabrication into locked, filled, Bay 1, and invalid bays', () => {
      store.unlockDroneBay(2);
      for (const bay of [1, 3, 6, 0, -2, 2.5, Number.NaN]) {
        expect(store.fabricateDrone(bay)).toBe(false);
      }
      expect(store.availableShurikens().length).toBe(1);
    });

    /**
     * WHY: Bay unlocks are permanent purchases. The count must survive a reload even when a wipe
     * left every unlocked bay empty, and Settings' full reset must relock them.
     */
    it('should persist the unlocked bay count across reloads of an emptied hangar and reset it', () => {
      const sharedStorage = createMemoryStorage({ [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION });
      vi.stubGlobal('localStorage', sharedStorage);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [WorkshopStore] });
      const firstSession = TestBed.inject(WorkshopStore);
      firstSession.unlockDroneBay(4);
      firstSession.wipeSquad();
      TestBed.flushEffects();

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [WorkshopStore] });
      const reloaded = TestBed.inject(WorkshopStore);
      expect(reloaded.unlockedBayCount()).toBe(4);
      expect(reloaded.emptyBayNumbers()).toEqual([2, 3, 4]);

      reloaded.resetWorkshop();
      expect(reloaded.unlockedBayCount()).toBe(1);
      expect(reloaded.emptyBayNumbers()).toEqual([]);
    });

    /**
     * WHY: Save Schema Discipline. An m2-2 save stored no bay counter because every bay held a
     * drone. Migration must derive it from the hangar so existing players keep every bay and drone.
     */
    it('should migrate an m2-2 save by deriving unlocked bays from the saved hangar', () => {
      const legacyStorage = createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: 'm2-2',
        [SAVE_KEYS.shurikens]: JSON.stringify(
          [1, 2, 3].map((bay) => createStarterShuriken(bay))
        )
      });
      vi.stubGlobal('localStorage', legacyStorage);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [WorkshopStore] });
      const migrated = TestBed.inject(WorkshopStore);

      expect(legacyStorage.getItem(SAVE_KEYS.schemaVersion)).toBe(SAVE_SCHEMA_VERSION);
      expect(legacyStorage.getItem(SAVE_KEYS.unlockedBays)).toBe('3');
      expect(migrated.unlockedBayCount()).toBe(3);
      expect(migrated.availableShurikens().length).toBe(3);
      expect(migrated.emptyBayNumbers()).toEqual([]);
    });

    /**
     * WHY: A corrupt or understated bay counter must never strand a saved drone in a "locked"
     * bay; the counter is repaired upward from the hangar and clamped to 1–5.
     */
    it.each([
      ['garbage', 'banana', 3],
      ['understated', '1', 3],
      ['overstated', '99', 5],
      ['negative', '-4', 3]
    ])('should repair a %s unlocked bay counter on load', (_label, savedCount, expected) => {
      vi.stubGlobal(
        'localStorage',
        createMemoryStorage({
          [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
          [SAVE_KEYS.unlockedBays]: savedCount,
          [SAVE_KEYS.shurikens]: JSON.stringify([createStarterShuriken(1), createStarterShuriken(3)])
        })
      );
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [WorkshopStore] });
      expect(TestBed.inject(WorkshopStore).unlockedBayCount()).toBe(expected);
    });
  });

  describe('persistent hull HP and scrapping (core_mechanics.md 6.8.3)', () => {
    const starterMaxHp = DEFAULT_SHURIKEN.hull!.maxHp + (DEFAULT_SHURIKEN.engine?.maxHpBonus ?? 0);

    /** WHY: setHullHp is the only writer of stored HP, so it must clamp to the real maximum. */
    it('should clamp stored hull HP into zero and the drone maximum', () => {
      store.setHullHp('shuriken-01', 33.7);
      expect(store.availableShurikens()[0].hp).toBe(33.7);
      store.setHullHp('shuriken-01', 9999);
      expect(store.availableShurikens()[0].hp).toBe(starterMaxHp);
      store.setHullHp('shuriken-01', -5);
      expect(store.availableShurikens()[0].hp).toBe(0);
    });

    /**
     * WHY: "Swapping parts never heals". A damaged drone that swaps to a bigger hull keeps its
     * HP (the deficit grows), and a full drone must not be healed by the swap either.
     */
    it('should keep the deficit when a bigger hull is equipped and clamp when a smaller one is', () => {
      const durasteel = HARDWARE_INVENTORY.hulls.find((hull) => hull.id === 'hull-durasteel')!;
      store.setHullHp('shuriken-01', 50);
      store.equipComponent('shuriken-01', 'hull', durasteel);
      expect(store.availableShurikens()[0].hp).toBe(50);

      store.equipComponent('shuriken-01', 'hull', DEFAULT_SHURIKEN.hull);
      store.setHullHp('shuriken-01', starterMaxHp);
      store.equipComponent('shuriken-01', 'hull', durasteel);
      expect(store.availableShurikens()[0].hp).toBe(starterMaxHp);
      store.equipComponent('shuriken-01', 'hull', DEFAULT_SHURIKEN.hull);
      expect(store.availableShurikens()[0].hp).toBe(starterMaxHp);
    });

    /**
     * WHY: A destroyed Bay 1 drone must be replaced at once (zero-softlock rule) with a full-HP
     * starter that keeps the identity and career stats, while other drones are untouched.
     */
    it('should refill Bay 1 with a full-HP Starter Kit when it is scrapped', () => {
      store.unlockDroneBay(2);
      store.fabricateDrone(2);
      store.renameShuriken('shuriken-01', 'Nova');
      store.recordCombatStats('shuriken-01', { enemiesKilled: 4, lostHealth: 10, timeOnline: 30 });
      store.equipComponent('shuriken-01', 'hull', HARDWARE_INVENTORY.hulls[2]);
      store.setHullHp('shuriken-02', 20);

      store.scrapDrones(['shuriken-01']);

      const hangar = store.availableShurikens();
      expect(hangar.map((drone: any) => drone.id)).toEqual(['shuriken-01', 'shuriken-02']);
      expect(hangar[0].name).toBe('Nova');
      expect(hangar[0].stats.enemiesKilled).toBe(4);
      expect(hangar[0].hull.id).toBe(DEFAULT_SHURIKEN.hull!.id);
      expect(hangar[0].hp).toBeUndefined();
      expect(hangar[1].hp).toBe(20);
    });

    /**
     * WHY: A scrapped Bay 2-5 drone leaves its bay empty (refabricate at the Section 6.7.4 price),
     * drops any link to it, and moves the active selection to Bay 1.
     */
    it('should empty a scrapped bay, unlink its followers, and move the active drone to Bay 1', () => {
      store.unlockDroneBay(2);
      store.unlockDroneBay(3);
      store.fabricateDrone(2);
      store.fabricateDrone(3);
      store.equipComponent('shuriken-02', 'semiAI', HARDWARE_INVENTORY.semiAIs[0]);
      store.setCoordination('shuriken-02', 'MASTER');
      store.setCoordination('shuriken-03', 'SLAVE', 'shuriken-02');
      store.setActiveShuriken('shuriken-02');

      store.scrapDrones(['shuriken-02']);

      expect(store.availableShurikens().map((drone: any) => drone.id)).toEqual(['shuriken-01', 'shuriken-03']);
      expect(store.emptyBayNumbers()).toEqual([2]);
      expect(store.availableShurikens()[1].coordinationMode).toBe('SOLO');
      expect(store.availableShurikens()[1].masterId).toBeUndefined();
      expect(store.activeShurikenId()).toBe('shuriken-01');
    });

    /** WHY: interrogate finding. Unequipping the hull (max 0) must not pin a full drone's HP to 0 for the re-equip. */
    it('should not zero hull HP while the hull is temporarily unequipped', () => {
      store.equipComponent('shuriken-01', 'hull', null);
      store.equipComponent('shuriken-01', 'hull', DEFAULT_SHURIKEN.hull);
      const drone = store.availableShurikens()[0];
      expect(drone.hp ?? starterMaxHp).toBe(starterMaxHp);
    });

    /** WHY: Unknown ids must be a no-op so a stale settlement can never wipe a healthy hangar. */
    it('should ignore unknown ids when scrapping', () => {
      const before = store.availableShurikens();
      store.scrapDrones(['shuriken-09']);
      expect(store.availableShurikens()).toBe(before);
    });
  });

  describe('Part Stash (core_mechanics.md 6.8.4)', () => {
    const carbon = HARDWARE_INVENTORY.hulls.find((hull) => hull.id === 'hull-carbon')!;
    const hauler = HARDWARE_INVENTORY.engines.find((engine) => engine.id === 'eng-hauler')!;

    /** WHY: equipping a non-starter part must consume a stash copy, and fail without one. */
    it('should refuse a part with no stash copy and consume one when present', () => {
      expect(store.equipPart('shuriken-01', 'hull', carbon)).toBe(false);
      expect(store.availableShurikens()[0].hull.id).toBe('hull-scrap');

      store.addPartToStash('hull-carbon');
      expect(store.equipPart('shuriken-01', 'hull', carbon)).toBe(true);
      expect(store.availableShurikens()[0].hull.id).toBe('hull-carbon');
      expect(store.partStash()).toEqual({});
    });

    /** WHY: the replaced part must return to the stash (no refunds, but no loss either); starter parts return nothing. */
    it('should return a replaced non-starter part to the stash and drop starter parts', () => {
      store.addPartToStash('hull-carbon');
      store.equipPart('shuriken-01', 'hull', carbon);
      expect(store.partStash()).toEqual({});

      expect(store.equipPart('shuriken-01', 'hull', DEFAULT_SHURIKEN.hull)).toBe(true);
      expect(store.partStash()).toEqual({ 'hull-carbon': 1 });
    });

    /** WHY: required slots never go empty; only shield and semiAI can be unequipped into the stash. */
    it('should reject emptying a required slot and allow emptying shield and semiAI', () => {
      expect(store.equipPart('shuriken-01', 'hull', null)).toBe(false);
      expect(store.availableShurikens()[0].hull).not.toBeNull();

      const semiAI = HARDWARE_INVENTORY.semiAIs[0];
      store.addPartToStash(semiAI.id);
      store.equipPart('shuriken-01', 'semiAI', semiAI);
      expect(store.equipPart('shuriken-01', 'semiAI', null)).toBe(true);
      expect(store.partStash()[semiAI.id]).toBe(1);
    });

    /** WHY: starter parts are unlimited, so swapping to one needs no stash entry and never stores one. */
    it('should never store starter parts', () => {
      store.addPartToStash('hull-scrap');
      expect(store.partStash()).toEqual({});
    });

    /** WHY: copies are per drone. One copy cannot sit on two drones at once. */
    it('should not let one copy equip two drones', () => {
      store.unlockDroneBay(2);
      store.fabricateDrone(2);
      store.addPartToStash('eng-hauler');
      expect(store.equipPart('shuriken-01', 'engine', hauler)).toBe(true);
      expect(store.equipPart('shuriken-02', 'engine', hauler)).toBe(false);
    });

    /** WHY: a total wipe empties the run-bound stash; a partial scrap keeps it (only the drone's parts are lost). */
    it('should empty the stash on a wipe but keep it when a single drone is scrapped', () => {
      store.addPartToStash('hull-carbon', 2);
      store.unlockDroneBay(2);
      store.fabricateDrone(2);
      store.scrapDrones(['shuriken-02']);
      expect(store.partStash()).toEqual({ 'hull-carbon': 2 });
      store.wipeSquad();
      expect(store.partStash()).toEqual({});
    });
  });

  describe('wipe salvage (core_mechanics.md 6.7.3 step 7)', () => {
    const hammer = HARDWARE_INVENTORY.blades.find((blade) => blade.id === 'blade-hammer')!;
    const durasteel = HARDWARE_INVENTORY.hulls.find((hull) => hull.id === 'hull-durasteel')!;
    const hauler = HARDWARE_INVENTORY.engines.find((engine) => engine.id === 'eng-hauler')!;

    /** Builds a 4-drone hangar where every drone carries a distinct non-starter part. */
    const buildWipeReadyHangar = () => {
      for (const bay of [2, 3, 4]) {
        store.unlockDroneBay(bay);
        store.fabricateDrone(bay);
      }
      store.equipComponent('shuriken-01', 'blade', hammer);
      store.equipComponent('shuriken-02', 'hull', durasteel);
      store.equipComponent('shuriken-03', 'engine', hauler);
      store.equipComponent('shuriken-03', 'hull', durasteel);
    };

    /** WHY: a wipe offers each drone's non-starter parts (distinct), nothing for starter-only drones, and empties the stash. */
    it('should offer each drone its non-starter parts and empty the stash', () => {
      buildWipeReadyHangar();
      store.addPartToStash('hull-carbon', 2);

      store.wipeSquad();

      const offers = store.pendingSalvage();
      expect(offers.map((offer: any) => offer.droneId)).toEqual(['shuriken-01', 'shuriken-02', 'shuriken-03']);
      expect(offers[2].parts.map((part: any) => part.id).sort()).toEqual(['eng-hauler', 'hull-durasteel']);
      expect(store.partStash()).toEqual({});
    });

    /** WHY: the owner's rule is one part per drone and at most 3 in total; any violation rejects the whole claim. */
    it('should accept one pick per drone up to 3 and reject anything else without changing state', () => {
      buildWipeReadyHangar();
      store.equipComponent('shuriken-04', 'blade', hammer);
      store.wipeSquad();

      expect(store.claimSalvage([{ droneId: 'shuriken-03', partId: 'hull-durasteel' }, { droneId: 'shuriken-03', partId: 'eng-hauler' }])).toBe(false);
      expect(store.claimSalvage([{ droneId: 'shuriken-01', partId: 'hull-durasteel' }])).toBe(false);
      expect(store.claimSalvage([
        { droneId: 'shuriken-01', partId: 'blade-hammer' },
        { droneId: 'shuriken-02', partId: 'hull-durasteel' },
        { droneId: 'shuriken-03', partId: 'eng-hauler' },
        { droneId: 'shuriken-04', partId: 'blade-hammer' }
      ])).toBe(false);
      expect(store.partStash()).toEqual({});
      expect(store.pendingSalvage().length).toBe(4);

      expect(store.claimSalvage([
        { droneId: 'shuriken-01', partId: 'blade-hammer' },
        { droneId: 'shuriken-03', partId: 'eng-hauler' },
        { droneId: 'shuriken-04', partId: 'blade-hammer' }
      ])).toBe(true);
      expect(store.partStash()).toEqual({ 'blade-hammer': 2, 'eng-hauler': 1 });
      expect(store.pendingSalvage()).toEqual([]);
    });

    /** WHY: skipping keeps nothing, and a squad of starter-only drones offers nothing. */
    it('should clear on skip and offer nothing for starter-only drones', () => {
      store.wipeSquad();
      expect(store.pendingSalvage()).toEqual([]);

      store.equipComponent('shuriken-01', 'blade', hammer);
      store.wipeSquad();
      expect(store.pendingSalvage().length).toBe(1);
      store.skipSalvage();
      expect(store.pendingSalvage()).toEqual([]);
      expect(store.partStash()).toEqual({});
    });

    /** WHY: interrogate finding. A second wipe before claiming must not erase the first wipe's offers. */
    it('should keep unclaimed offers when a later wipe has nothing to offer', () => {
      store.equipComponent('shuriken-01', 'blade', hammer);
      store.wipeSquad();
      expect(store.pendingSalvage().length).toBe(1);

      store.wipeSquad();

      expect(store.pendingSalvage().map((offer: any) => offer.droneId)).toEqual(['shuriken-01']);
    });

    /** WHY: a hand-edited save must not give one drone two offers or more offers than bays. */
    it('should drop duplicate drone offers and cap the loaded list at the bay count', () => {
      const hammerPart = { id: 'blade-hammer', name: 'Hammer Profile' };
      const durasteelPart = { id: 'hull-durasteel', name: 'Durasteel' };
      TestBed.resetTestingModule();
      vi.stubGlobal('localStorage', createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.pendingSalvage]: JSON.stringify([
          { droneId: 'a', droneName: 'A', parts: [hammerPart] },
          { droneId: 'a', droneName: 'A', parts: [durasteelPart] },
          ...Array.from({ length: 20 }, (_, index) => ({ droneId: 'd' + index, droneName: 'D', parts: [hammerPart] }))
        ])
      }));
      TestBed.configureTestingModule({ providers: [WorkshopStore] });
      const offers = TestBed.inject(WorkshopStore).pendingSalvage();
      expect(offers.length).toBeLessThanOrEqual(5);
      expect(offers.filter((offer: any) => offer.droneId === 'a').length).toBe(1);
    });

    /** WHY: closing the app before choosing must not lose the salvage. */
    it('should persist unclaimed offers across a reload', () => {
      store.equipComponent('shuriken-01', 'blade', hammer);
      store.wipeSquad();
      TestBed.flushEffects();
      const storage = (globalThis as any).localStorage;
      const saved = storage.getItem(SAVE_KEYS.pendingSalvage);
      TestBed.resetTestingModule();
      vi.stubGlobal('localStorage', createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.pendingSalvage]: saved
      }));
      TestBed.configureTestingModule({ providers: [WorkshopStore] });
      expect(TestBed.inject(WorkshopStore).pendingSalvage().map((offer: any) => offer.parts[0].id)).toEqual(['blade-hammer']);
    });
  });
});
