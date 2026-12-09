import { describe, expect, it } from 'vitest';
import { AVAILABLE_ACTIONS, DEFAULT_SHURIKEN, HARDWARE_INVENTORY } from './hardware-inventory.data';
import { AntiGravEngine, HardwareComponent, SemiAI, Shuriken } from '../models/hardware-model';
import { ComputedShurikenStats, ShurikenStatsService } from '../services/shuriken-stats.service';
import { PART_PREVIEW_STATS } from '../utils/part-swap-preview.utils';

/** One comparable number. `higher` means a bigger value helps the drone. */
interface BalanceAxis {
  readonly key: string;
  readonly betterWhen: 'higher' | 'lower';
  readonly value: number;
}

/** What a part brings to a build: numbers to compare plus abilities that cannot be traded for numbers. */
interface PartProfile {
  readonly id: string;
  readonly axes: readonly BalanceAxis[];
  readonly traits: ReadonlySet<string>;
}

/**
 * Starter junk that is meant to be the worst option in its slot, so upgrading feels like progress
 * (core_mechanics.md Sec 2.I exception). Keep this list short: every entry is a part no build wants.
 */
const INTENDED_BASELINE_PART_IDS: ReadonlySet<string> = new Set(['hull-scrap']);

const statsService = new ShurikenStatsService();
const baseline: Shuriken = { ...DEFAULT_SHURIKEN, id: 'balance-probe', name: 'Balance Probe' };

/**
 * Numbers read from computed stats. The Workshop preview set, plus combat-relevant values the
 * preview leaves out (acceleration, crit multiplier, per-hit blade cost, shield regen).
 */
function statAxes(stats: ComputedShurikenStats): BalanceAxis[] {
  return [
    ...PART_PREVIEW_STATS.map((stat) => ({ key: stat.key, betterWhen: stat.betterWhen, value: stat.read(stats) })),
    { key: 'acceleration', betterWhen: 'higher', value: stats.acceleration },
    { key: 'critMultiplier', betterWhen: 'higher', value: stats.critMultiplier },
    { key: 'critArmorPenetration', betterWhen: 'higher', value: stats.critArmorPenetration },
    { key: 'bladeEnergyCost', betterWhen: 'lower', value: stats.bladeEnergyCost },
    { key: 'shieldRegenRate', betterWhen: 'higher', value: stats.shieldRegenRate },
    { key: 'shieldEnergyCostPerRegen', betterWhen: 'lower', value: stats.shieldEnergyCostPerRegen },
  ];
}

/** Abilities a part grants. A part that loses one of these to a rival is not dominated by it. */
function traitsOf(part: HardwareComponent, stats: ComputedShurikenStats, shuriken: Shuriken): Set<string> {
  const traits = new Set<string>([`damage:${stats.damageType}`, `hullTier:${shuriken.hull?.tier ?? 0}`]);
  if (stats.canBypassObstacleLOS) traits.add('los-bypass');
  if (stats.empHardened) traits.add('emp-hardened');
  for (const triggerId of shuriken.sensor?.unlocksTriggerIds ?? []) traits.add(`trigger:${triggerId}`);
  for (const action of AVAILABLE_ACTIONS) {
    if (action.unlockedByComponentId === part.id) traits.add(`action:${action.id}`);
  }
  return traits;
}

/** Equips `part` into `slot` on the starter build and measures the result. */
function profileInSlot(slot: keyof Shuriken, part: HardwareComponent): PartProfile {
  const shuriken = { ...baseline, [slot]: part } as Shuriken;
  const stats = statsService.calculateStats(shuriken);
  return { id: part.id, axes: statAxes(stats), traits: traitsOf(part, stats, shuriken) };
}

/**
 * Semi-AIs only act on a Swarm Leader, and their IFF accuracy never reaches computed stats,
 * so they are compared on their own fields.
 */
function semiAIProfile(semiAI: SemiAI): PartProfile {
  return {
    id: semiAI.id,
    axes: [
      { key: 'reactionTimeMult', betterWhen: 'lower', value: semiAI.reactionTimeMult },
      { key: 'iffAccuracy', betterWhen: 'higher', value: semiAI.iffAccuracy },
      { key: 'weight', betterWhen: 'lower', value: semiAI.weight },
    ],
    traits: new Set(),
  };
}

/**
 * True when `rival` is at least as good as `part` on every axis, strictly better on one, and
 * keeps every ability `part` has. Such a part is a trap: no build has a reason to pick it.
 */
function dominates(rival: PartProfile, part: PartProfile): boolean {
  for (const trait of part.traits) {
    if (!rival.traits.has(trait)) return false;
  }
  let isStrictlyBetterSomewhere = false;
  for (const partAxis of part.axes) {
    const rivalAxis = rival.axes.find((axis) => axis.key === partAxis.key)!;
    const advantage = partAxis.betterWhen === 'higher'
      ? rivalAxis.value - partAxis.value
      : partAxis.value - rivalAxis.value;
    if (advantage < -1e-9) return false;
    if (advantage > 1e-9) isStrictlyBetterSomewhere = true;
  }
  return isStrictlyBetterSomewhere;
}

/** Lists `"dominated by rival"` pairs inside one slot. */
function findDominatedParts(profiles: readonly PartProfile[]): string[] {
  const findings: string[] = [];
  for (const part of profiles) {
    if (INTENDED_BASELINE_PART_IDS.has(part.id)) continue;
    for (const rival of profiles) {
      if (rival.id !== part.id && dominates(rival, part)) findings.push(`${part.id} is dominated by ${rival.id}`);
    }
  }
  return findings;
}

const SLOT_PROFILES: Record<string, PartProfile[]> = {
  engine: HARDWARE_INVENTORY.engines.map((part) => profileInSlot('engine', part)),
  hull: HARDWARE_INVENTORY.hulls.map((part) => profileInSlot('hull', part)),
  energyCell: HARDWARE_INVENTORY.energyCells.map((part) => profileInSlot('energyCell', part)),
  reactor: HARDWARE_INVENTORY.reactors.map((part) => profileInSlot('reactor', part)),
  sensor: HARDWARE_INVENTORY.sensors.map((part) => profileInSlot('sensor', part)),
  blade: HARDWARE_INVENTORY.blades.map((part) => profileInSlot('blade', part)),
  formDesign: HARDWARE_INVENTORY.formDesigns.map((part) => profileInSlot('formDesign', part)),
  processor: HARDWARE_INVENTORY.processors.map((part) => profileInSlot('processor', part)),
  shield: HARDWARE_INVENTORY.shields.map((part) => profileInSlot('shield', part)),
  semiAI: HARDWARE_INVENTORY.semiAIs.map(semiAIProfile),
};

describe('Part balance: no dominated parts (core_mechanics.md Sec 2.I)', () => {
  /**
   * WHY: A part that is worse than a rival in every way is a trap. The Hauler engine once lost
   * to the starter Drifter on speed, evasion, stealth, drain, weight, and reaction with no upside,
   * so nobody had a reason to build around it. Every slot must keep a real trade-off.
   */
  it.each(Object.keys(SLOT_PROFILES))('has no dominated part in the %s slot', (slot) => {
    expect(findDominatedParts(SLOT_PROFILES[slot])).toEqual([]);
  });

  /**
   * WHY: The guard is only worth having if it fails on the case that prompted it. The old
   * Hauler numbers must be reported as dominated by the Drifter, or the comparison is broken.
   */
  it('flags the pre-rebalance Hauler as dominated by the Drifter', () => {
    const drifter = HARDWARE_INVENTORY.engines.find((engine) => engine.id === 'eng-drifter')!;
    const legacyHauler: AntiGravEngine = {
      id: 'eng-hauler-legacy', name: 'Hauler (Legacy)', description: '',
      topSpeed: 260, acceleration: 360, evasionRate: 0, energyDrain: 5, stealthValue: 0, weight: 25,
    };
    const findings = findDominatedParts([profileInSlot('engine', drifter), profileInSlot('engine', legacyHauler)]);
    expect(findings).toEqual(['eng-hauler-legacy is dominated by eng-drifter']);
  });

  /**
   * WHY: Abilities are not numbers, so a part with a unique ability must survive even when a
   * rival beats it on every number. Otherwise the guard would push the Abacus Chip (EMP stun
   * immunity) or a trigger-unlocking sensor into pointless stat buffs.
   */
  it('does not flag a part whose only edge is an ability', () => {
    const abacus = HARDWARE_INVENTORY.processors.find((processor) => processor.id === 'proc-abacus')!;
    const statClone = { ...abacus, id: 'proc-abacus-clone', empHardened: false, weight: 0 };
    expect(findDominatedParts([profileInSlot('processor', abacus), profileInSlot('processor', statClone)])).toEqual([]);
  });

  /**
   * WHY: The baseline exemption must stay honest. If Scrap-Metal ever stops being dominated,
   * it is no longer the junk starter hull and should leave the exemption list instead of
   * silently hiding a future trap part under its ID.
   */
  it('keeps every exempt baseline part actually dominated', () => {
    for (const baselineId of INTENDED_BASELINE_PART_IDS) {
      const slotProfiles = Object.values(SLOT_PROFILES).find((profiles) => profiles.some((profile) => profile.id === baselineId))!;
      const baselinePart = slotProfiles.find((profile) => profile.id === baselineId)!;
      expect(slotProfiles.some((rival) => rival.id !== baselineId && dominates(rival, baselinePart))).toBe(true);
    }
  });

  /**
   * WHY: Two identical parts are redundant, not dominated. The guard must not report a pair
   * that ties on every axis, or adding a reskinned part would break the build.
   */
  it('does not flag exact ties', () => {
    const drifter = HARDWARE_INVENTORY.engines[0];
    expect(findDominatedParts([profileInSlot('engine', drifter), profileInSlot('engine', { ...drifter, id: 'eng-twin' })])).toEqual([]);
  });
});
