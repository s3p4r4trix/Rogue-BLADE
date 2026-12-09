import { describe, it, expect } from 'vitest';
import { CombatEntity, DamageType } from '../models/combat-model';
import { resolveIncomingDamage } from './damage-math.utils';

/**
 * Invariant-only suite: asserts properties that must hold under ANY formula revision
 * (finite, non-negative, HP floor, determinism). Formula-specific values live elsewhere so
 * balance changes do not invalidate this file.
 */
const ARMOR_TYPES = ['UNARMORED', 'HEAVY_ARMOR', 'ENERGY_SHIELD'] as const;
const DAMAGE_TYPES: DamageType[] = ['SLASHING', 'KINETIC', 'ENERGY', 'EMP'];
const DAMAGE_VALUES = [0, 1e-9, 0.5, 1, 10, 1000, Number.MAX_SAFE_INTEGER];
const ROLLS = [0, 0.5, 1];

const createTarget = (overrides: Partial<CombatEntity['stats']> = {}, state = 'PATROLLING'): CombatEntity =>
  ({
    id: 't',
    state,
    damageImmunityTimer: 0,
    evasionBonus: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      ...overrides
    }
  }) as unknown as CombatEntity;

describe('resolveIncomingDamage invariants', () => {
  /**
   * WHY: A NaN, negative or infinite damage value would corrupt HP and break win/lose checks,
   * so every damage/armor/roll combination must yield finite non-negative numbers.
   */
  it('always returns finite, non-negative values across the input grid', () => {
    for (const armorType of ARMOR_TYPES) {
      for (const damageType of DAMAGE_TYPES) {
        for (const gross of DAMAGE_VALUES) {
          for (const roll of ROLLS) {
            for (const armorValue of [0, 5, 500]) {
              const result = resolveIncomingDamage(
                createTarget({ armorType, armorValue, shields: 20, evasionRate: 0.3 }),
                gross,
                damageType,
                roll,
                0.5
              );
              for (const value of [
                result.shieldDamage,
                result.hullDamage,
                result.remainingShields,
                result.remainingHp,
                result.totalDamage
              ]) {
                expect(Number.isFinite(value)).toBe(true);
                expect(value).toBeGreaterThanOrEqual(0);
              }
            }
          }
        }
      }
    }
  });

  /**
   * WHY: HP and shields must never exceed their pre-hit values or drop below zero, otherwise
   * damage could heal a drone or leave a "negative HP" ghost alive.
   */
  it('never increases HP/shields and never drops them below 0', () => {
    const result = resolveIncomingDamage(createTarget({ hp: 3, shields: 2 }), 1e6, 'KINETIC', 1);
    expect(result.remainingHp).toBe(0);
    expect(result.remainingShields).toBe(0);
    expect(result.remainingHp).toBeLessThanOrEqual(3);
  });

  /**
   * WHY: Damage that would overshoot must be clamped: total damage dealt cannot exceed what the
   * target actually had, or telemetry and rewards would over-count.
   */
  it('keeps hull damage consistent with the HP delta', () => {
    const target = createTarget({ hp: 50, armorValue: 3 });
    const result = resolveIncomingDamage(target, 20, 'KINETIC', 1);
    expect(result.remainingHp).toBe(Math.max(0, 50 - result.hullDamage));
  });

  /**
   * WHY: Same inputs must give the same output, so seeded replays and balance sims are reproducible.
   */
  it('is deterministic for identical inputs', () => {
    const first = resolveIncomingDamage(createTarget({ shields: 10, armorValue: 2 }), 17, 'ENERGY', 0.9, 0.25);
    const second = resolveIncomingDamage(createTarget({ shields: 10, armorValue: 2 }), 17, 'ENERGY', 0.9, 0.25);
    expect(second).toEqual(first);
  });

  /**
   * WHY: Damage immunity (post-reboot grace) must fully block, even against huge hits.
   */
  it('blocks all damage while immune', () => {
    const target = createTarget({ hp: 10 });
    target.damageImmunityTimer = 0.5;
    const result = resolveIncomingDamage(target, Number.MAX_SAFE_INTEGER, 'KINETIC', 1);
    expect(result.blockedByImmunity).toBe(true);
    expect(result.totalDamage).toBe(0);
    expect(result.remainingHp).toBe(10);
  });

  /**
   * WHY: Evasion is capped so a drone can never become untouchable; a roll of 1.0 (the worst roll)
   * must always connect even with absurd evasion stats.
   */
  it('cannot be fully evaded even with extreme evasion rate', () => {
    const result = resolveIncomingDamage(createTarget({ evasionRate: 5 }), 10, 'KINETIC', 1);
    expect(result.evaded).toBe(false);
  });

  /**
   * WHY: Out-of-range armor penetration (negative or >1) must be clamped, not extrapolated.
   */
  it('clamps armor penetration outside [0,1]', () => {
    const target = () => createTarget({ armorValue: 10, hp: 1000 });
    expect(resolveIncomingDamage(target(), 50, 'KINETIC', 1, 99)).toEqual(
      resolveIncomingDamage(target(), 50, 'KINETIC', 1, 1)
    );
    expect(resolveIncomingDamage(target(), 50, 'KINETIC', 1, -99)).toEqual(
      resolveIncomingDamage(target(), 50, 'KINETIC', 1, 0)
    );
  });

  /**
   * WHY: Rebooting drones lose evasion entirely; a guaranteed-evade roll must still hit them.
   */
  it('ignores evasion while REBOOTING', () => {
    const result = resolveIncomingDamage(createTarget({ evasionRate: 0.75 }, 'REBOOTING'), 10, 'KINETIC', 0);
    expect(result.evaded).toBe(false);
    expect(result.totalDamage).toBeGreaterThan(0);
  });
});
