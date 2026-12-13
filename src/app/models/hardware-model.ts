import type { TargetPriority } from './combat-model';

/**
 * Standardized Damage Types as per Core Mechanics & Math Logic.
 */
export type DamageType = 'SLASHING' | 'KINETIC' | 'ENERGY' | 'EMP';

/**
 * Standardized Armor Types as per Core Mechanics & Math Logic.
 */
export type ArmorType = 'UNARMORED' | 'HEAVY_ARMOR' | 'ENERGY_SHIELD';

/**
 * Swarm coordination role assigned to a Shuriken in the Workshop.
 */
export type SquadRole = 'SOLO' | 'MASTER' | 'SLAVE';

/**
 * Base interface for all Shuriken hardware parts.
 */
export interface HardwareComponent {
  id: string;
  name: string;
  description: string;
  weight: number;
}

/**
 * Mobility and evasion stats.
 */
export interface AntiGravEngine extends HardwareComponent {
  topSpeed: number;
  acceleration: number;
  evasionRate: number; // 0.0 - 1.0
  energyDrain: number;
  stealthValue: number;
  /** Extra hull HP from armored engine housing (Hauler). Absent means 0. */
  maxHpBonus?: number;
  /** Extra armor from armored engine housing, scaled by the chassis armorMult. Absent means 0. */
  armorBonus?: number;
}

/**
 * Defensive capabilities and weight.
 */
export interface HullMaterial extends HardwareComponent {
  tier: number;
  maxHp: number;
  armorValue: number;
}

/**
 * Energy pool management.
 */
export interface EnergyCell extends HardwareComponent {
  maxEnergy: number;
  maxOutput: number;
}

/**
 * Energy regeneration hardware.
 */
export interface Reactor extends HardwareComponent {
  energyRegen: number;
  /** Heat signature added to drone stealth; negative values make the drone easier to detect. Absent means 0. */
  stealthValue?: number;
}

/**
 * Sensor capabilities.
 */
export interface Sensor extends HardwareComponent {
  range: number;
  accuracy: number; // 0.0 - 1.0
  unlocksTriggerIds: string[];
}

/**
 * Offensive weapon stats.
 */
export interface Blade extends HardwareComponent {
  damageType: DamageType;
  baseDamage: number;
  critChance: number; // 0.0 - 1.0
  critMultiplier: number;
  energyDrain: number;
  unlocksActionIds?: string[];
}

/**
 * Form / Chassis multipliers.
 */
export interface FormDesign extends HardwareComponent {
  shape: 'shuriken' | 'disc' | 'dagger' | 'sphere' | 'ion-edge';
  speedMult: number;
  weightMult: number;
  damageMult: number;
  critChanceMult?: number;
  armorMult?: number;
  /** Fraction of enemy armor ignored on critical hits (0.0 - 1.0). */
  critArmorPenetration?: number;
  /** Short chassis passive note shown in the Workshop comparison header. */
  traitNote?: string;
}

/**
 * Control Processor.
 */
export interface Processor extends HardwareComponent {
  routineCapacity: number;
  reactionTime: number; // in seconds (formerly latency)
  processorSpeed: number; // for math logic scaling
  /** Passive power draw (EU/s) added to the engine drain. Absent means 0. */
  energyDrain?: number;
}

/**
 * Semi-AI behavior.
 */
export interface SemiAI extends HardwareComponent {
  iffAccuracy: number;
  behaviorBuff: 'aggressive' | 'defensive' | 'coordinator' | 'adaptive';
  reactionTimeMult: number; // Multiplier for the processor's reaction time (e.g., 0.8 = 20% faster)
}

/**
 * Energy Shield Generator hardware.
 */
export interface ShieldGenerator extends HardwareComponent {
  shieldCapacity: number;
  regenRate: number; // Shields recovered per second
  energyCostPerRegen: number; // Energy consumed per shield point recovered
}

/**
 * Persistent stats for a specific Shuriken.
 */
export interface ShurikenStats {
  enemiesKilled: number;
  timeRepairing: number;
  lostHealth: number;
  timeOnline: number;
}

/**
 * Option configuration for UI selectors.
 */
export interface CyberOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * Final Shuriken configuration.
 */
export interface Shuriken {
  id: string;
  name: string;
  engine: AntiGravEngine | null;
  hull: HullMaterial | null;
  energyCell: EnergyCell | null;
  sensor: Sensor | null;
  blade: Blade | null;
  formDesign: FormDesign | null;
  processor: Processor | null;
  shield: ShieldGenerator | null; // New slot
  reactor: Reactor | null; // New slot
  semiAI: SemiAI | null; // Optional slot

  /** Hostile archetype this drone locks first, or `NEAREST` (default). Absent in old saves; migration fills it. */
  targetPriority?: TargetPriority;

  // Coordination Mode
  coordinationMode: SquadRole;
  masterId?: string; // If SLAVE, which master are we following?

  stats: ShurikenStats;
  creationDate?: number;

  /**
   * Stored hull HP, absolute and unrounded (core_mechanics.md Section 6.8.3). Absent means a full
   * hull, so saves from before persistent damage load undamaged.
   */
  hp?: number;
}

/**
 * One drone's salvage offer after a squad wipe (core_mechanics.md Section 6.7.3 step 7): the
 * non-starter parts it carried. The player may keep at most one of them.
 */
export interface SalvageOffer {
  readonly droneId: string;
  readonly droneName: string;
  readonly parts: readonly { readonly id: string; readonly name: string }[];
}
