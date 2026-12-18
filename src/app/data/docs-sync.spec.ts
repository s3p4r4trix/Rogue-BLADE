import { describe, expect, it } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { HARDWARE_INVENTORY } from './hardware-inventory.data';
import coreMechanicsMarkdown from '../../../docs/core_mechanics.md';

/**
 * Reads the machine-checked table in docs/core_mechanics.md ("Tuning Constants"). Numbers quoted in
 * docs went stale repeatedly during balance passes; this makes drift fail `npm run check`.
 */
function documentedConstants(): Map<string, number> {
  const section = coreMechanicsMarkdown.split('### Tuning Constants (machine-checked)')[1]?.split('\n### ')[0] ?? '';
  const constants = new Map<string, number>();
  for (const match of section.matchAll(/^\|\s*`([A-Z0-9_]+)`\s*\|\s*([0-9.]+)\s*\|/gm)) {
    constants.set(match[1], Number(match[2]));
  }
  return constants;
}

const hull = (id: string) => HARDWARE_INVENTORY.hulls.find((candidate) => candidate.id === id);
const form = (id: string) => HARDWARE_INVENTORY.formDesigns.find((candidate) => candidate.id === id);
const tier = (name: keyof typeof COMBAT_CONFIG.TIER_SCALING) => COMBAT_CONFIG.TIER_SCALING[name].damageMult;

/** Documented key -> value currently in code. */
function codeConstants(): Record<string, number | undefined> {
  return {
    ARMOR_HALF_VALUE: COMBAT_CONFIG.PHYSICS.ARMOR_HALF_VALUE,
    MAX_ARMOR_REDUCTION: COMBAT_CONFIG.PHYSICS.MAX_ARMOR_REDUCTION,
    MAX_MOMENTUM_MULTIPLIER: COMBAT_CONFIG.PHYSICS.MAX_MOMENTUM_MULTIPLIER,
    MOMENTUM_DIVISOR: COMBAT_CONFIG.PHYSICS.MOMENTUM_DIVISOR,
    SPHERE_DAMAGE_MULT: form('form-sphere')?.damageMult,
    TUNGSTEN_MAX_HP: hull('hull-tungsten')?.maxHp,
    TUNGSTEN_ARMOR: hull('hull-tungsten')?.armorValue,
    NEUTRONIUM_MAX_HP: hull('hull-neutronium')?.maxHp,
    NEUTRONIUM_ARMOR: hull('hull-neutronium')?.armorValue,
    TIER_I_DAMAGE_MULT: tier('Tier I (Low)'),
    TIER_II_DAMAGE_MULT: tier('Tier II (Moderate)'),
    TIER_III_DAMAGE_MULT: tier('Tier III (High)'),
    TIER_IV_DAMAGE_MULT: tier('Tier IV (Extreme)'),
    ZENITH_DATA_PER_KILL: ECONOMY_CONFIG.ZENITH_DATA_PER_KILL,
    ZENITH_DATA_PER_WAVE: ECONOMY_CONFIG.ZENITH_DATA_PER_WAVE,
    REPAIR_SCRAP_PER_HP: ECONOMY_CONFIG.REPAIR_SCRAP_PER_HP,
    LOOT_VARIANCE: ECONOMY_CONFIG.LOOT_VARIANCE,
    WIPE_SALVAGE_MAX_PARTS: ECONOMY_CONFIG.WIPE_SALVAGE_MAX_PARTS,
    DRONE_REBUILD_POLYMER_BAY_2: ECONOMY_CONFIG.DRONE_FABRICATION_COSTS[2].polymer,
    DRONE_REBUILD_POLYMER_BAY_3: ECONOMY_CONFIG.DRONE_FABRICATION_COSTS[3].polymer,
    DRONE_REBUILD_POLYMER_BAY_4: ECONOMY_CONFIG.DRONE_FABRICATION_COSTS[4].polymer,
    DRONE_REBUILD_POLYMER_BAY_5: ECONOMY_CONFIG.DRONE_FABRICATION_COSTS[5].polymer,
    FABRICATION_CREDITS_PER_ZD: ECONOMY_CONFIG.FABRICATION_CREDITS_PER_ZD,
    FABRICATION_SCRAP_PER_ZD: ECONOMY_CONFIG.FABRICATION_SCRAP_PER_ZD,
    TIER_I_WIN_CREDITS: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier I (Low)'].credits,
    TIER_I_WIN_SCRAP: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier I (Low)'].scrap,
    TIER_I_WIN_POLYMER: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier I (Low)'].polymer,
    TIER_II_WIN_CREDITS: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier II (Moderate)'].credits,
    TIER_II_WIN_SCRAP: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier II (Moderate)'].scrap,
    TIER_II_WIN_POLYMER: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier II (Moderate)'].polymer,
    TIER_III_WIN_CREDITS: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier III (High)'].credits,
    TIER_III_WIN_SCRAP: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier III (High)'].scrap,
    TIER_III_WIN_POLYMER: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier III (High)'].polymer,
    TIER_IV_WIN_CREDITS: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier IV (Extreme)'].credits,
    TIER_IV_WIN_SCRAP: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier IV (Extreme)'].scrap,
    TIER_IV_WIN_POLYMER: ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier IV (Extreme)'].polymer,
    CARRIER_MAX_HP: ENEMY_TEMPLATES['CARRIER'].stats.maxHp,
    CARRIER_BASE_DAMAGE: ENEMY_TEMPLATES['CARRIER'].stats.baseDamage,
    CARRIER_ARMOR: ENEMY_TEMPLATES['CARRIER'].stats.armorValue,
    CARRIER_MAX_SPEED: ENEMY_TEMPLATES['CARRIER'].stats.maxSpeed,
    STALKER_MAX_HP: ENEMY_TEMPLATES['STALKER'].stats.maxHp,
    STALKER_BASE_DAMAGE: ENEMY_TEMPLATES['STALKER'].stats.baseDamage,
    STALKER_MAX_SPEED: ENEMY_TEMPLATES['STALKER'].stats.maxSpeed,
    STALKER_CLAW_RANGE: COMBAT_CONFIG.ARCHETYPE_AI.STALKER.clawRange,
    STALKER_CLAW_COOLDOWN_SECONDS: COMBAT_CONFIG.ARCHETYPE_AI.STALKER.clawCooldownSeconds,
    STALKER_LOCK_BREAK_SECONDS: COMBAT_CONFIG.ARCHETYPE_AI.STALKER.lockBreakSeconds,
    CARRIER_MAX_ADDS_ALIVE: COMBAT_CONFIG.ARCHETYPE_AI.CARRIER.maxAddsAlive,
    CARRIER_MAX_ADDS_PER_FIGHT: COMBAT_CONFIG.ARCHETYPE_AI.CARRIER.maxAddsPerFight,
    CARRIER_FIRST_LAUNCH_DELAY_SECONDS: COMBAT_CONFIG.ARCHETYPE_AI.CARRIER.firstLaunchDelaySeconds,
    CARRIER_LAUNCH_COOLDOWN_SECONDS: COMBAT_CONFIG.ARCHETYPE_AI.CARRIER.launchCooldownSeconds
  };
}

describe('core_mechanics.md tuning constants match the code', () => {
  /**
   * WHY: Documented numbers drifted from code at least five times in one balance day. Every code
   * constant must have a documented twin and vice versa, with equal values.
   */
  it('documents exactly the constants the code defines, with equal values', () => {
    const documented = documentedConstants();
    const actual = codeConstants();
    expect([...documented.keys()].sort()).toEqual(Object.keys(actual).sort());
    for (const [key, value] of Object.entries(actual)) {
      expect(documented.get(key), key).toBe(value);
    }
  });
});
