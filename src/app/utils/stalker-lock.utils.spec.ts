import { describe, expect, it } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity } from '../models/combat-model';
import { resolveStalkerLock } from './stalker-lock.utils';

const LOCK_BREAK = COMBAT_CONFIG.ARCHETYPE_AI.STALKER.lockBreakSeconds;

function createDrone(id: string, hp: number, overrides: Partial<CombatEntity> = {}): CombatEntity {
  return {
    id,
    name: id,
    type: 'PLAYER',
    position: { x: 0, y: 0 },
    z: 0,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    stats: { hp, maxHp: 100 } as CombatEntity['stats'],
    state: 'PURSUING',
    stateTimer: 0,
    retaliationTimer: 0,
    radius: 12,
    color: '#fff',
    hitFlash: 0,
    gambits: [],
    ...overrides
  };
}

function createStalker(overrides: Partial<CombatEntity> = {}): CombatEntity {
  return createDrone('stalker', 100, { type: 'ENEMY', archetype: 'STALKER', ...overrides });
}

describe('resolveStalkerLock', () => {
  /**
   * WHY: the owner chose the lowest-HP drone over the nearest, so attrition draws the lock.
   */
  it('locks the lowest-HP detected drone at contact, not the nearest', () => {
    const near = createDrone('near', 90);
    const weak = createDrone('weak', 20);
    const result = resolveStalkerLock(createStalker(), [near, weak], [near, weak], 0.1);
    expect(result.lockTargetId).toBe('weak');
    expect(result.target).toBe(weak);
  });

  /**
   * WHY: a tie must stay deterministic (nearest first, as the sensor sorts), or replays drift.
   */
  it('breaks an HP tie toward the nearest drone', () => {
    const near = createDrone('near', 50);
    const far = createDrone('far', 50);
    expect(resolveStalkerLock(createStalker(), [near, far], [near, far], 0.1).lockTargetId).toBe('near');
  });

  /**
   * WHY: the lock must hold even when a weaker drone appears or the locked one leaves the radar
   * fan, otherwise the "ignores all others" rule is not real.
   */
  it('keeps the lock while the drone lives, even when it is undetected and others are weaker', () => {
    const locked = createDrone('locked', 80);
    const weaker = createDrone('weaker', 5);
    const stalker = createStalker({ stalkerLockTargetId: 'locked', stalkerLockTimer: 1 });
    const result = resolveStalkerLock(stalker, [locked, weaker], [weaker], 0.1);
    expect(result.lockTargetId).toBe('locked');
    expect(result.lockTimer).toBeCloseTo(1.1, 5);
  });

  /**
   * WHY: a dead or withdrawn drone releases the lock (core_mechanics 6.10.1b).
   */
  it('releases the lock when the locked drone died or withdrew and relocks', () => {
    const other = createDrone('other', 60);
    const dead = createDrone('locked', 0);
    const withdrawn = createDrone('locked', 40, { state: 'WITHDRAWN' });
    for (const gone of [dead, withdrawn]) {
      const stalker = createStalker({ stalkerLockTargetId: 'locked', stalkerLockTimer: 1 });
      expect(resolveStalkerLock(stalker, [gone, other], [other], 0.1).lockTargetId).toBe('other');
    }
  });

  /**
   * WHY: the break timer is the escape valve; it must fire at the threshold, accumulated from
   * fractional ticks, and then relock (possibly the same drone with a fresh timer).
   */
  it('breaks the lock at the threshold and starts a fresh timer', () => {
    const locked = createDrone('locked', 80);
    const weak = createDrone('weak', 10);
    let stalker = createStalker();
    let result = resolveStalkerLock(stalker, [locked, weak], [locked, weak], 0.1);
    expect(result.lockTargetId).toBe('weak');
    stalker = { ...stalker, stalkerLockTargetId: 'weak', stalkerLockTimer: 0 };
    const step = 1 / 3;
    let ticks = 0;
    while (stalker.stalkerLockTargetId === 'weak' && ticks < 1000) {
      // A third drone becomes the lowest only once the break fires.
      const decoy = createDrone('decoy', ticks * step + step >= LOCK_BREAK ? 5 : 500);
      result = resolveStalkerLock(stalker, [locked, weak, decoy], [decoy, weak, locked], step);
      stalker = { ...stalker, stalkerLockTargetId: result.lockTargetId, stalkerLockTimer: result.lockTimer };
      ticks += 1;
    }
    expect(stalker.stalkerLockTargetId).toBe('decoy');
    expect(stalker.stalkerLockTimer).toBe(0);
    expect(ticks * step).toBeGreaterThanOrEqual(LOCK_BREAK);
    expect(ticks * step).toBeLessThan(LOCK_BREAK + 1);
  });

  /**
   * WHY: with nothing detected and no valid lock the Stalker must have no target (it patrols), and
   * enemies on its own side must never be locked.
   */
  it('returns no target when nothing lockable is detected', () => {
    const ally = createDrone('ally', 10, { type: 'ENEMY' });
    const result = resolveStalkerLock(createStalker(), [ally], [ally], 0.1);
    expect(result.target).toBeNull();
    expect(result.lockTargetId).toBeUndefined();
    expect(resolveStalkerLock(createStalker(), [], [], 0.1).target).toBeNull();
  });

  /**
   * WHY: edge case, negative or NaN-ish timers or steps must not corrupt the timer.
   */
  it('clamps negative timers and steps', () => {
    const locked = createDrone('locked', 80);
    const stalker = createStalker({ stalkerLockTargetId: 'locked', stalkerLockTimer: -5 });
    expect(resolveStalkerLock(stalker, [locked], [locked], -1).lockTimer).toBe(0);
  });
});
