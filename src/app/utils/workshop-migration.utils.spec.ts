import { describe, it, expect } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  DEFAULT_SHURIKEN,
  HARDWARE_INVENTORY,
  STARTER_UNLOCKED_COMPONENT_IDS
} from '../data/hardware-inventory.data';
import { Shuriken } from '../models/hardware-model';
import { migrateWorkshopSnapshot } from './workshop-migration.utils';

const makeShuriken = (id: string, overrides: Record<string, unknown> = {}): Shuriken =>
  ({ ...DEFAULT_SHURIKEN, id, name: id, ...overrides }) as unknown as Shuriken;

describe('migrateWorkshopSnapshot', () => {
  /**
   * WHY: A fresh install or wiped save passes empty inputs; migration must not throw and must
   * still grant starter components so the player can build a drone.
   */
  it('handles empty input and always unlocks starter components', () => {
    const result = migrateWorkshopSnapshot([], [], {});
    expect(result.shurikens).toEqual([]);
    for (const id of STARTER_UNLOCKED_COMPONENT_IDS) {
      expect(result.unlockedComponentIds).toContain(id);
    }
  });

  /**
   * WHY: Persisted unlock lists can contain duplicates after repeated migrations; duplicates
   * would show twice in the picker.
   */
  it('deduplicates unlocked component ids', () => {
    const id = STARTER_UNLOCKED_COMPONENT_IDS[0];
    const result = migrateWorkshopSnapshot([], [id, id, id], {});
    expect(result.unlockedComponentIds.filter((entry) => entry === id)).toHaveLength(1);
  });

  /**
   * WHY: Parts removed from the inventory between versions must fall back to a valid part, not
   * leave a dangling reference that crashes stat computation.
   */
  it('replaces unknown required parts and drops unknown optional parts', () => {
    const drone = makeShuriken('d1', {
      engine: { id: 'REMOVED_ENGINE' },
      shield: { id: 'REMOVED_SHIELD' },
      semiAI: 'REMOVED_AI'
    });
    const [migrated] = migrateWorkshopSnapshot([drone], [], {}).shurikens;
    expect(HARDWARE_INVENTORY.engines.map((engine) => engine.id)).toContain(migrated.engine?.id);
    expect(migrated.shield).toBeNull();
    expect(migrated.semiAI).toBeNull();
  });

  /**
   * WHY: Older saves lack newly added stat fields; defaults must be merged in so no stat is
   * undefined (NaN math downstream).
   */
  it('merges missing stats from defaults', () => {
    const drone = makeShuriken('d1', { stats: {} });
    const [migrated] = migrateWorkshopSnapshot([drone], [], {}).shurikens;
    expect(migrated.stats).toEqual(DEFAULT_SHURIKEN.stats);
  });

  /**
   * WHY: A SLAVE pointing at a missing master, at itself, or at a non-master must be demoted to
   * SOLO or the swarm coordinator would follow a ghost.
   */
  it('demotes slaves with dangling, self or non-master references to SOLO', () => {
    const drones = [
      makeShuriken('a', { coordinationMode: 'SLAVE', masterId: 'missing' }),
      makeShuriken('b', { coordinationMode: 'SLAVE', masterId: 'b' }),
      makeShuriken('c', { coordinationMode: 'SOLO' }),
      makeShuriken('d', { coordinationMode: 'SLAVE', masterId: 'c' })
    ];
    const result = migrateWorkshopSnapshot(drones, [], {}).shurikens;
    for (const drone of result) {
      expect(drone.coordinationMode).toBe('SOLO');
      expect(drone.masterId).toBeUndefined();
    }
  });

  /**
   * WHY: The 4-slaves-per-master cap is a core rule; a tampered save with 10 slaves must be
   * trimmed, with the overflow demoted to SOLO.
   */
  it('enforces MAX_SLAVES_PER_MASTER', () => {
    const semiAI = HARDWARE_INVENTORY.semiAIs[0];
    const master = makeShuriken('m', { coordinationMode: 'MASTER', semiAI });
    const slaves = Array.from({ length: 10 }, (_, index) =>
      makeShuriken(`s${index}`, { coordinationMode: 'SLAVE', masterId: 'm' })
    );
    const result = migrateWorkshopSnapshot([master, ...slaves], [], {}).shurikens;
    const slaveCount = result.filter((drone) => drone.coordinationMode === 'SLAVE').length;
    expect(slaveCount).toBe(COMBAT_CONFIG.SWARM.MAX_SLAVES_PER_MASTER);
  });

  /**
   * WHY: Malformed routine maps (non-array values, null/primitive entries, unknown trigger ids)
   * from a corrupted localStorage must be sanitized, never thrown on.
   */
  it('sanitizes malformed routine maps and renumbers priorities', () => {
    const drone = makeShuriken('d1');
    const malformed = {
      d1: [null, 7, { trigger: { id: 'NOPE' }, action: { id: 'NOPE' } }],
      ghost: 'not-an-array'
    } as unknown as Record<string, never>;
    const result = migrateWorkshopSnapshot([drone], [], malformed);
    expect(result.routinesMap['d1']).toHaveLength(1);
    expect(result.routinesMap['d1'][0]).toEqual({ priority: 1, trigger: null, action: null });
    expect(result.routinesMap['ghost']).toBeUndefined();
  });

  /**
   * WHY: Drones without any saved routines must get default routines, otherwise the UI renders
   * an empty Gambit editor for a valid drone.
   */
  it('creates default routines for drones missing from the routines map', () => {
    const result = migrateWorkshopSnapshot([makeShuriken('d1')], [], {});
    expect(Array.isArray(result.routinesMap['d1'])).toBe(true);
    expect(result.routinesMap['d1'].length).toBeGreaterThan(0);
  });

  /**
   * WHY: Migration runs on every load; running it twice must not change the result, or saves
   * would drift each session.
   */
  it('is idempotent', () => {
    const drones = [makeShuriken('d1', { engine: { id: 'REMOVED' } })];
    const once = migrateWorkshopSnapshot(drones, ['x'], {});
    const twice = migrateWorkshopSnapshot(once.shurikens, once.unlockedComponentIds, once.routinesMap);
    expect(twice).toEqual(once);
  });

  /**
   * WHY: Saves written before the target-priority setting have no field; migration must default
   * every drone to NEAREST so behavior is unchanged, and must reject corrupted values instead of
   * handing the sensor an archetype that does not exist.
   */
  it('defaults missing or invalid targetPriority to NEAREST and keeps a valid one', () => {
    const legacy = makeShuriken('legacy');
    delete (legacy as { targetPriority?: string }).targetPriority;
    const result = migrateWorkshopSnapshot(
      [legacy, makeShuriken('corrupt', { targetPriority: 'BOGUS' }), makeShuriken('kept', { targetPriority: 'EMP_WARDEN' })],
      [],
      {}
    );
    expect(result.shurikens.map((drone) => drone.targetPriority)).toEqual(['NEAREST', 'NEAREST', 'EMP_WARDEN']);
  });

  /**
   * WHY: core_mechanics.md 6.8.3. Saves from before persistent damage carry no hp (a full hull);
   * a saved hp must survive, but corrupt values and an hp above the hull maximum must not.
   */
  it('keeps valid stored hull HP, leaves absent HP absent, and repairs corrupt values', () => {
    const maxHp = DEFAULT_SHURIKEN.hull!.maxHp + (DEFAULT_SHURIKEN.engine?.maxHpBonus ?? 0);
    const result = migrateWorkshopSnapshot(
      [
        makeShuriken('a', { hp: 33.7 }),
        makeShuriken('b'),
        makeShuriken('c', { hp: 'junk' }),
        makeShuriken('d', { hp: maxHp + 500 })
      ],
      [],
      {}
    );
    const hullById = Object.fromEntries(result.shurikens.map((drone) => [drone.id, drone.hp]));
    expect(hullById['a']).toBe(33.7);
    expect(hullById['b']).toBeUndefined();
    expect(hullById['c']).toBeUndefined();
    expect(hullById['d']).toBe(maxHp);
  });
});
