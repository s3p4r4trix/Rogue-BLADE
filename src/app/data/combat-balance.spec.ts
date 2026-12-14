import { describe, expect, it } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { CombatEntity } from '../models/combat-model';
import { FormDesign, Shuriken } from '../models/hardware-model';
import { MissionContract, MissionDifficulty } from '../models/mission-model';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { armorDamageReduction, kineticMomentumMultiplier, resolveIncomingDamage } from '../utils/damage-math.utils';
import { DEFAULT_SHURIKEN, HARDWARE_INVENTORY } from './hardware-inventory.data';

const statsService = new ShurikenStatsService();
/** Roll above every evasion and crit chance so each hit is deterministic and non-critical. */
const NO_EVADE_ROLL = 0.99;
/** Fastest sustained strike speed: Piercing Dash runs at 1.50x maxSpeed (core_mechanics.md Section 7.2). */
const FASTEST_STRIKE_SPEED_MULT = COMBAT_CONFIG.GAMBIT_ACTIONS.act_piercing_dash.speedMult;

function mission(difficulty: MissionDifficulty): MissionContract {
  return {
    id: 'balance-guard',
    targetName: 'Balance Guard',
    description: '',
    difficulty,
    durationSeconds: 60,
    expectedResistance: '',
    enemyTypeId: 'GUARDIAN_UNIT'
  };
}

function enemy(templateId: string, difficulty: MissionDifficulty = 'Tier I (Low)'): CombatEntity {
  const entity = statsService.createEnemyCombatEntity(mission(difficulty), { x: 0, y: 0 }, templateId);
  return { ...entity, stats: { ...entity.stats, evasionRate: 0 } };
}

function drone(parts: Partial<Shuriken>): CombatEntity {
  const shuriken = { ...DEFAULT_SHURIKEN, id: 'balance-drone', name: 'Balance Drone', ...parts } as Shuriken;
  const entity = statsService.createPlayerCombatEntity(shuriken, [], { x: 0, y: 0 });
  return { ...entity, stats: { ...entity.stats, evasionRate: 0 } };
}

/** Every buildable blade x chassis x hull x engine combination (optionally one chassis), other slots at the starter kit. */
function everyStrikeBuild(onlyForm?: FormDesign): CombatEntity[] {
  const builds: CombatEntity[] = [];
  for (const blade of HARDWARE_INVENTORY.blades) {
    for (const formDesign of onlyForm ? [onlyForm] : HARDWARE_INVENTORY.formDesigns) {
      for (const hull of HARDWARE_INVENTORY.hulls) {
        for (const engine of HARDWARE_INVENTORY.engines) {
          builds.push(drone({ blade, formDesign, hull, engine }));
        }
      }
    }
  }
  return builds;
}

/** Non-critical strike gross damage at the fastest sustained strike speed (Section 8.7). */
function fastestStrikeGross(attacker: CombatEntity): number {
  const speed = attacker.stats.maxSpeed * FASTEST_STRIKE_SPEED_MULT;
  const momentum =
    attacker.stats.damageType === 'KINETIC' ? kineticMomentumMultiplier(speed, attacker.stats.weight) : 1;
  return attacker.stats.baseDamage * momentum;
}

describe('armorDamageReduction (core_mechanics.md Section 5.1, step 5)', () => {
  /**
   * WHY: The ratio is the whole armor model. Zero armor must block nothing, ARMOR_HALF_VALUE must
   * block exactly half, and the cap must hold for absurd values so no hull ever becomes immune.
   */
  it('blocks nothing at 0, half at ARMOR_HALF_VALUE, and never more than the cap', () => {
    expect(armorDamageReduction(0)).toBe(0);
    expect(armorDamageReduction(COMBAT_CONFIG.PHYSICS.ARMOR_HALF_VALUE)).toBeCloseTo(0.5, 10);
    expect(armorDamageReduction(Number.MAX_SAFE_INTEGER)).toBe(COMBAT_CONFIG.PHYSICS.MAX_ARMOR_REDUCTION);
  });

  /**
   * WHY: Penetration math or a bad save could feed negative armor. Negative armor must not turn into
   * bonus damage or NaN, so it clamps to no reduction.
   */
  it('treats negative armor as no armor', () => {
    expect(armorDamageReduction(-50)).toBe(0);
  });

  /**
   * WHY: Under flat subtraction a 10-damage Tier I shot did 1 damage to Durasteel's 20 armor, so the
   * drone never died. The ratio must let that shot through at more than half strength.
   */
  it('lets a Tier I Guardian shot through Durasteel at more than 1 damage', () => {
    const target = drone({ hull: HARDWARE_INVENTORY.hulls.find((hull) => hull.id === 'hull-durasteel') });
    const shot = enemy('GUARDIAN_UNIT').stats.baseDamage;
    const result = resolveIncomingDamage(target, shot, 'ENERGY', NO_EVADE_ROLL);
    expect(target.stats.armorValue).toBe(20);
    expect(result.hullDamage).toBe(6); // 10 * (1 - 20/45) = 5.6
  });
});

describe('kineticMomentumMultiplier (core_mechanics.md Section 4.2)', () => {
  /**
   * WHY: A stationary Kinetic hit must deal exactly base damage; momentum only ever adds.
   */
  it('is 1x at zero speed', () => {
    expect(kineticMomentumMultiplier(0, 500)).toBe(1);
  });

  /**
   * WHY: The old 5x cap let heavy Hammer builds one-shot most hostiles. Extreme speed or mass must
   * stop at MAX_MOMENTUM_MULTIPLIER.
   */
  it('caps at MAX_MOMENTUM_MULTIPLIER for extreme speed and mass', () => {
    expect(kineticMomentumMultiplier(Number.MAX_SAFE_INTEGER, 999)).toBe(
      COMBAT_CONFIG.PHYSICS.MAX_MOMENTUM_MULTIPLIER
    );
  });

  /**
   * WHY: The playtest outlier was a starter-weight Hammer drone at Drifter top speed getting ~4x.
   * That build must now stay under 2x so Hammer is strong without one-shotting.
   */
  it('keeps a starter-weight Hammer drone under 2x at top speed', () => {
    const hammer = drone({ blade: HARDWARE_INVENTORY.blades.find((blade) => blade.id === 'blade-hammer') });
    expect(kineticMomentumMultiplier(hammer.stats.maxSpeed, hammer.stats.weight)).toBeLessThan(2);
  });
});

describe('Tier weapon damage scaling (core_mechanics.md Section 6.3)', () => {
  /**
   * WHY: Higher tiers used to fire faster but never harder, so armored hulls shrugged off every
   * tier. Projectile and Arc Lash damage must both carry the tier damageMult.
   */
  it('scales projectile and Arc Lash damage by damageMult per tier', () => {
    for (const [difficulty, tier] of Object.entries(COMBAT_CONFIG.TIER_SCALING) as [MissionDifficulty, { damageMult: number }][]) {
      expect(enemy('GUARDIAN_UNIT', difficulty).stats.baseDamage).toBeCloseTo(
        ENEMY_TEMPLATES['GUARDIAN_UNIT'].stats.baseDamage * tier.damageMult,
        10
      );
      expect(enemy('EMP_WARDEN', difficulty).stats.arcLashDamage).toBeCloseTo(
        ENEMY_TEMPLATES['EMP_WARDEN'].stats.arcLashDamage! * tier.damageMult,
        10
      );
    }
  });

  /**
   * WHY: Tier I is the difficulty fresh runs and post-wipe starter kits face; it must stay at the
   * template baseline.
   */
  it('leaves Tier I at template damage', () => {
    expect(COMBAT_CONFIG.TIER_SCALING['Tier I (Low)'].damageMult).toBe(1);
  });
});

describe('Balance guardrails across every strike build', () => {
  const heavyPrimaries = ['GUARDIAN_UNIT', 'PHALANX_TANK'];
  /**
   * Tier I primaries the board can offer. The Phalanx is excluded on purpose: its base HP is 175
   * (core_mechanics.md Section 6.3, Phalanx rebalance) so Tier III is winnable, and the contract
   * board only offers it from Tier III (`contractEnemyTypeId`). A Tier I Phalanx would be one-shot
   * by a Hammer crit, so keep it off Tier I (also locked in the roadmap M3 Threat Bar item).
   */
  const tierOnePrimaries = ['GUARDIAN_UNIT', 'EMP_WARDEN'];

  /**
   * WHY: The playtest complaint. Starter Slashing hits did 1 damage to every heavy hostile, so
   * starter drones contributed nothing. A starter hit must now do real hull damage to them.
   */
  it('lets the starter blade deal at least 5 hull damage per hit to heavy hostiles', () => {
    const starter = drone({});
    for (const templateId of heavyPrimaries) {
      const target = { ...enemy(templateId), stats: { ...enemy(templateId).stats, shields: 0 } };
      const result = resolveIncomingDamage(target, starter.stats.baseDamage, starter.stats.damageType, NO_EVADE_ROLL);
      expect(result.hullDamage, templateId).toBeGreaterThanOrEqual(5);
    }
  });

  /**
   * WHY: The playtest outlier. A Hammer build one-shot full-health hostiles. No non-critical strike
   * from any blade, chassis, hull, and engine combination at the fastest sustained strike speed may
   * kill a full-health Tier I Guardian, Phalanx, or EMP Warden. The Scythe escort is exempt: it is the
   * light unit meant to fold fast.
   */
  it('never one-shots a full-health Tier I primary hostile without a crit', () => {
    for (const attacker of everyStrikeBuild()) {
      const gross = fastestStrikeGross(attacker);
      for (const templateId of tierOnePrimaries) {
        const target = enemy(templateId);
        const result = resolveIncomingDamage(target, gross, attacker.stats.damageType, NO_EVADE_ROLL);
        expect(result.remainingHp, `${attacker.stats.baseDamage} ${attacker.stats.damageType} vs ${templateId}`).toBeGreaterThan(0);
      }
    }
  });

  /**
   * WHY: The other playtest outlier. Durasteel drones never died because armor floored every shot to
   * 1. Every hull on every chassis and engine must take at least a quarter of a Tier I Guardian shot.
   */
  it('makes every hull take at least a quarter of a hostile shot', () => {
    const shot = enemy('GUARDIAN_UNIT').stats.baseDamage;
    for (const target of everyStrikeBuild()) {
      const result = resolveIncomingDamage(target, shot, 'ENERGY', NO_EVADE_ROLL);
      expect(result.hullDamage).toBeGreaterThanOrEqual(Math.round(shot * (1 - COMBAT_CONFIG.PHYSICS.MAX_ARMOR_REDUCTION)));
      expect(result.hullDamage).toBeGreaterThan(1);
    }
  });

  /**
   * WHY: At 1500 HP and 150 armor, Neutronium sat on the 75% armor cap and soaked 6000 effective
   * damage on the default chassis, so it never died at Tier I-III (core_mechanics.md Section 2.B).
   * The retune must keep it the toughest hull while staying under half that.
   */
  it('keeps Neutronium the toughest hull without the old 6000 effective HP', () => {
    const effectiveHp = (hullId: string): number => {
      const target = drone({ hull: HARDWARE_INVENTORY.hulls.find((hull) => hull.id === hullId) });
      return target.stats.maxHp / (1 - armorDamageReduction(target.stats.armorValue));
    };
    const neutronium = effectiveHp('hull-neutronium');
    for (const hull of HARDWARE_INVENTORY.hulls.filter((hull) => hull.id !== 'hull-neutronium')) {
      expect(neutronium).toBeGreaterThan(effectiveHp(hull.id));
    }
    expect(neutronium).toBeLessThan(3000);
  });

  /** WHY: the mid hull must sit strictly between Durasteel and Neutronium so neither is dead weight. */
  it('ranks Tungsten-Weave between Durasteel and Neutronium', () => {
    const effectiveHp = (hullId: string): number => {
      const target = drone({ hull: HARDWARE_INVENTORY.hulls.find((hull) => hull.id === hullId) });
      return target.stats.maxHp / (1 - armorDamageReduction(target.stats.armorValue));
    };
    expect(effectiveHp('hull-tungsten')).toBeGreaterThan(effectiveHp('hull-durasteel'));
    expect(effectiveHp('hull-tungsten')).toBeLessThan(effectiveHp('hull-neutronium'));
  });

  /**
   * WHY: At damageMult 2.0, Sphere + Hammer or Energy Blade regular crits one-shot full-health Tier I
   * primaries on many hull and engine combinations, which is the playtest "one drone
   * one-shots everything" complaint. Sphere is now 1.2x (core_mechanics.md Section 2.D). Every build
   * critting at Kinetic Ram speed, the fastest maneuver open to every chassis, must leave the target
   * alive, with the chassis crit armor penetration applied (Dagger 50%).
   */
  it('never one-shots a full-health Tier I primary with a regular crit on any chassis', () => {
    const ramSpeedMult = COMBAT_CONFIG.GAMBIT_ACTIONS.act_kinetic_ram.speedMult;
    for (const attacker of everyStrikeBuild()) {
      const speed = attacker.stats.maxSpeed * ramSpeedMult;
      const momentum =
        attacker.stats.damageType === 'KINETIC' ? kineticMomentumMultiplier(speed, attacker.stats.weight) : 1;
      const gross = attacker.stats.baseDamage * momentum * attacker.stats.critMultiplier;
      const penetration = attacker.stats.critArmorPenetration ?? 0;
      for (const templateId of tierOnePrimaries) {
        const result = resolveIncomingDamage(enemy(templateId), gross, attacker.stats.damageType, NO_EVADE_ROLL, penetration);
        expect(result.remainingHp, `${attacker.stats.baseDamage} ${attacker.stats.damageType} crit vs ${templateId}`).toBeGreaterThan(0);
      }
    }
  });

  /**
   * WHY: Piercing Dash adds a guaranteed crit and 100% armor ignore at 1.50x speed. On Sphere +
   * Hammer that one-shot full-health Tier I primaries, so it is locked to the Dagger chassis. Every
   * Dagger build dashing at full crit must still leave a full-health Tier I primary alive.
   */
  it('never one-shots a full-health Tier I primary with a Dagger Piercing Dash crit', () => {
    const formDesign = HARDWARE_INVENTORY.formDesigns.find((form) => form.id === 'form-dagger');
    for (const attacker of everyStrikeBuild(formDesign)) {
      const gross = fastestStrikeGross(attacker) * attacker.stats.critMultiplier;
      for (const templateId of tierOnePrimaries) {
        const result = resolveIncomingDamage(enemy(templateId), gross, attacker.stats.damageType, NO_EVADE_ROLL, 1.0);
        expect(result.remainingHp, `${attacker.stats.baseDamage} ${attacker.stats.damageType} dash vs ${templateId}`).toBeGreaterThan(0);
      }
    }
  });
});

