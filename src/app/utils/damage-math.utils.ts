import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, DamageType } from '../models/combat-model';
import { GambitActionId } from '../models/gambit-model';

/**
 * Breakdown of resolved damage across immunity, evasion, shields, and hull armor.
 */
export interface DamageResolutionResult {
  evaded: boolean;
  blockedByImmunity: boolean;
  shieldDamage: number;
  hullDamage: number;
  remainingShields: number;
  remainingHp: number;
  totalDamage: number;
}

/**
 * Fraction of hull damage that armor absorbs (core_mechanics.md Section 5.1, step 5).
 *
 * WHY: Flat subtraction made armor binary. Small hits (5-10 dmg shots, starter blades vs heavy
 * armor) were floored to 1, which made mid-tier hulls immune and cheap blades useless, while big
 * hits ignored armor almost entirely. A ratio scales with the hit, so armor matters by the same
 * share for every attacker. The cap keeps even the heaviest hull mortal.
 */
export function armorDamageReduction(effectiveArmor: number): number {
  const armor = Math.max(0, effectiveArmor);
  const { ARMOR_HALF_VALUE, MAX_ARMOR_REDUCTION } = COMBAT_CONFIG.PHYSICS;
  return Math.min(MAX_ARMOR_REDUCTION, armor / (armor + ARMOR_HALF_VALUE));
}

/**
 * Kinetic momentum multiplier (core_mechanics.md Section 4.2), shared by strikes and cover slams.
 *
 * WHY: One formula for both call sites keeps Hammer strike damage and Hammer cover damage in step.
 */
export function kineticMomentumMultiplier(speed: number, weight: number): number {
  const { MAX_MOMENTUM_MULTIPLIER, MOMENTUM_DIVISOR } = COMBAT_CONFIG.PHYSICS;
  return Math.min(MAX_MOMENTUM_MULTIPLIER, 1.0 + (speed * weight) / MOMENTUM_DIVISOR);
}

/**
 * Single damage resolution pipeline for strikes, glancing blows, and projectiles.
 * Enforces core_mechanics.md Sections 4.3, 5.1, and 5.4. `randomRoll` is required (no `Math.random`
 * default) so a caller cannot silently bypass the seeded combat RNG.
 */
export function resolveIncomingDamage(
  target: CombatEntity,
  grossDamage: number,
  damageType: DamageType,
  randomRoll: number,
  armorPenetration: number = 0
): DamageResolutionResult {
  if ((target.damageImmunityTimer || 0) > 0) {
    return {
      evaded: false,
      blockedByImmunity: true,
      shieldDamage: 0,
      hullDamage: 0,
      remainingShields: target.stats.shields,
      remainingHp: target.stats.hp,
      totalDamage: 0
    };
  }

  // Rebooting drones lose all evasion; otherwise combine engine evasion + active Gambit bonus
  const effectiveEvasion =
    target.state === 'REBOOTING'
      ? 0
      : Math.min(
          COMBAT_CONFIG.PHYSICS.MAX_EVASION_CAP,
          target.stats.evasionRate + (target.evasionBonus || 0)
        );

  if (effectiveEvasion > 0 && randomRoll <= effectiveEvasion) {
    return {
      evaded: true,
      blockedByImmunity: false,
      shieldDamage: 0,
      hullDamage: 0,
      remainingShields: target.stats.shields,
      remainingHp: target.stats.hp,
      totalDamage: 0
    };
  }

  const adjustedGross =
    target.state === 'REBOOTING'
      ? grossDamage * COMBAT_CONFIG.PHYSICS.REBOOT_VULNERABILITY_MULT
      : grossDamage;

  let remainingShields = target.stats.shields;
  let shieldDamage = 0;
  let hullDamage = 0;
  let remainingGross = adjustedGross;

  if (remainingShields > 0 && adjustedGross > 0) {
    const shieldEffectiveness =
      COMBAT_CONFIG.EFFECTIVENESS_MATRIX[damageType]?.['ENERGY_SHIELD'] ?? 1.0;
    const potentialShieldDamage =
      shieldEffectiveness > 0 ? Math.max(1, Math.round(adjustedGross * shieldEffectiveness)) : 0;

    if (potentialShieldDamage > 0) {
      if (potentialShieldDamage <= remainingShields) {
        shieldDamage = potentialShieldDamage;
        remainingShields -= potentialShieldDamage;
        remainingGross = 0;
      } else {
        shieldDamage = remainingShields;
        const overflowRatio = (potentialShieldDamage - remainingShields) / potentialShieldDamage;
        remainingShields = 0;
        remainingGross = adjustedGross * overflowRatio;
      }
    }
  }

  let remainingHp = target.stats.hp;
  if (remainingGross > 0) {
    const hullEffectiveness =
      COMBAT_CONFIG.EFFECTIVENESS_MATRIX[damageType]?.[target.stats.armorType] ?? 1.0;
    const clampedPenetration = Math.min(1, Math.max(0, armorPenetration));
    const effectiveArmor = target.stats.armorValue * (1 - clampedPenetration);
    hullDamage = Math.max(
      1,
      Math.round(remainingGross * hullEffectiveness * (1 - armorDamageReduction(effectiveArmor)))
    );
    remainingHp = Math.max(0, target.stats.hp - hullDamage);
  }

  return {
    evaded: false,
    blockedByImmunity: false,
    shieldDamage,
    hullDamage,
    remainingShields,
    remainingHp,
    totalDamage: shieldDamage + hullDamage
  };
}

/**
 * Exact Gambit credit for one negated hit (core_mechanics.md Section 8.11).
 */
export interface AvoidedDamageCredit {
  actionId: GambitActionId;
  damageAvoided: number;
  hitsAvoided: number;
}

/**
 * Replays a negated hit without the Gambit's defence to find the damage the Gambit avoided.
 *
 * WHY: an estimate (enemy DPS times time out of range) can mislead a player judging which rule won.
 * Replaying the same hit with the same random roll is exact: it credits only hits the base evasion
 * would not have dodged, and returns `null` when the Gambit changed nothing.
 */
export function computeAvoidedDamageCredit(
  target: CombatEntity,
  grossDamage: number,
  damageType: DamageType,
  randomRoll: number,
  armorPenetration: number,
  actual: DamageResolutionResult
): AvoidedDamageCredit | null {
  let actionId: GambitActionId | null = null;
  let withoutDefence: CombatEntity = target;
  if (actual.blockedByImmunity) {
    actionId = 'act_shield_flare';
    withoutDefence = { ...target, damageImmunityTimer: 0 };
  } else if (actual.evaded && (target.evasionBonus || 0) > 0 && target.activeGambit) {
    actionId = target.activeGambit.actionId;
    withoutDefence = { ...target, evasionBonus: 0 };
  }
  if (!actionId) return null;

  const replay = resolveIncomingDamage(
    withoutDefence,
    grossDamage,
    damageType,
    randomRoll,
    armorPenetration
  );
  if (replay.totalDamage <= 0) return null;
  return { actionId, damageAvoided: replay.totalDamage, hitsAvoided: 1 };
}
