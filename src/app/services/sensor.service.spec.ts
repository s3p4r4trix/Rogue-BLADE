import { describe, it, expect } from 'vitest';
import { CombatEntity, EnemyArchetype } from '../models/combat-model';
import { applyTargetPriority } from './sensor.service';

const makeHostile = (id: string, archetype: EnemyArchetype): CombatEntity =>
  ({ id, archetype, type: 'ENEMY' }) as unknown as CombatEntity;

describe('applyTargetPriority', () => {
  const nearestFirst = [
    makeHostile('phalanx-near', 'PHALANX_TANK'),
    makeHostile('scythe', 'SCYTHE_DRONE'),
    makeHostile('warden-far', 'EMP_WARDEN'),
    makeHostile('warden-farther', 'EMP_WARDEN')
  ];

  /**
   * WHY: NEAREST is the default and must never reorder, or every existing drone's behavior and
   * every balance number measured without the setting would shift.
   */
  it('keeps nearest-first order for NEAREST and for an unset priority', () => {
    expect(applyTargetPriority(nearestFirst, 'NEAREST')).toBe(nearestFirst);
    expect(applyTargetPriority(nearestFirst, undefined)).toBe(nearestFirst);
  });

  /**
   * WHY: The engine locks element 0. The preferred archetype must lead, and nearest-first must
   * survive as the tie-break among several preferred hostiles and among the rest.
   */
  it('moves the preferred archetype to the front and keeps nearest-first inside each group', () => {
    const ids = applyTargetPriority(nearestFirst, 'EMP_WARDEN').map((entity) => entity.id);
    expect(ids).toEqual(['warden-far', 'warden-farther', 'phalanx-near', 'scythe']);
  });

  /**
   * WHY: A drone must never go blind because its preferred hostile is out of sensor reach; it falls
   * back to the nearest hostile so the passive auto-battler keeps fighting.
   */
  it('falls back to nearest-first when no preferred archetype is detected', () => {
    expect(applyTargetPriority(nearestFirst, 'GUARDIAN_UNIT')).toBe(nearestFirst);
  });

  /**
   * WHY: With no hostiles in radar the engine reads candidates[0] as "no target"; an empty list
   * must stay empty and must not throw.
   */
  it('returns an empty list unchanged', () => {
    expect(applyTargetPriority([], 'EMP_WARDEN')).toEqual([]);
  });

  /**
   * WHY: The sort must not mutate the sensor's list in place, since other code paths read the same array.
   */
  it('does not mutate the input list', () => {
    const snapshot = nearestFirst.map((entity) => entity.id);
    applyTargetPriority(nearestFirst, 'EMP_WARDEN');
    expect(nearestFirst.map((entity) => entity.id)).toEqual(snapshot);
  });
});
