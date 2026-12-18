import { ArmorType, DamageType } from '../models/combat-model';

/**
 * Defines the base structure for enemy archetypes.
 */
export interface EnemyTemplate {
  id: string;
  name: string;
  radius: number;
  color: string;
  stats: {
    maxHp: number;
    maxShields: number;
    armorValue: number;
    armorType: ArmorType;
    evasionRate: number;
    stealthValue: number;
    sensorRange: number;
    energy: number;
    maxEnergy: number;
    energyRegen: number;
    energyDrain: number;
    maxSpeed: number;
    acceleration: number;
    weight: number;
    baseDamage: number;
    damageType: DamageType;
    critChance: number;
    critMultiplier: number;
    aoeRadius?: number;
    pulseCooldownSeconds?: number;
    /** ENERGY damage per Arc Lash (EMP Warden close-range weapon, core_mechanics 8.14.1). */
    arcLashDamage?: number;
  };
}

/**
 * Central repository of Zenith Collective enemy units and their default combat stats.
 * All cooldown values are standardized in seconds to match the simulation deltaTime loop.
 */
export const ENEMY_TEMPLATES: Record<string, EnemyTemplate> = {
  SCYTHE_DRONE: {
    id: 'scythe-drone',
    name: 'Zenith Scythe-Drone',
    radius: 12,
    color: '#fb7185',
    stats: {
      maxHp: 100,
      maxShields: 0,
      armorValue: 2,
      armorType: 'UNARMORED',
      evasionRate: 0.05,
      stealthValue: 0,
      sensorRange: 420,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 5,
      energyDrain: 0,
      maxSpeed: 220,
      acceleration: 150,
      weight: 70,
      baseDamage: 5,
      damageType: 'ENERGY',
      critChance: 0.15,
      critMultiplier: 1.5
    }
  },
  GUARDIAN_UNIT: {
    id: 'guardian-unit',
    name: 'Zenith Guardian Unit',
    radius: 18,
    color: '#ef4444',
    stats: {
      maxHp: 250,
      maxShields: 50,
      armorValue: 8,
      armorType: 'HEAVY_ARMOR',
      evasionRate: 0.05,
      stealthValue: 0,
      sensorRange: 450,
      energy: 200,
      maxEnergy: 200,
      energyRegen: 10,
      energyDrain: 0,
      maxSpeed: 200,
      acceleration: 150,
      weight: 200,
      baseDamage: 10,
      damageType: 'ENERGY',
      critChance: 0.05,
      critMultiplier: 1.5
    }
  },
  PHALANX_TANK: {
    id: 'phalanx-tank',
    name: 'Zenith Phalanx Tank',
    radius: 25,
    color: '#991b1b',
    stats: {
      maxHp: 175,
      maxShields: 0,
      armorValue: 20,
      armorType: 'HEAVY_ARMOR',
      evasionRate: 0.005,
      stealthValue: 0,
      sensorRange: 400,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 12,
      energyDrain: 0,
      maxSpeed: 140,
      acceleration: 80,
      weight: 400,
      baseDamage: 10,
      damageType: 'ENERGY',
      critChance: 0.0,
      critMultiplier: 1.2
    }
  },
  EMP_WARDEN: {
    id: 'emp-warden',
    name: 'Zenith EMP Warden',
    radius: 15,
    color: '#a855f7',
    stats: {
      maxHp: 150,
      maxShields: 300,
      armorValue: 1,
      armorType: 'ENERGY_SHIELD',
      evasionRate: 0.1,
      stealthValue: 0,
      sensorRange: 450,
      energy: 800,
      maxEnergy: 800,
      energyRegen: 20,
      energyDrain: 0,
      maxSpeed: 160,
      acceleration: 60,
      weight: 120,
      baseDamage: 0,
      damageType: 'EMP',
      critChance: 0.05,
      critMultiplier: 1.5,
      aoeRadius: 150,
      pulseCooldownSeconds: 4.0,
      arcLashDamage: 2
    }
  },
  /** Elite-only support unit (core_mechanics 6.10.1). All numbers are placeholders until the sim gate. */
  CARRIER: {
    id: 'carrier',
    name: 'Zenith Carrier',
    radius: 24,
    color: '#f59e0b',
    stats: {
      maxHp: 400,
      maxShields: 0,
      armorValue: 4,
      armorType: 'UNARMORED',
      evasionRate: 0.005,
      stealthValue: 0,
      sensorRange: 450,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 0,
      maxSpeed: 100,
      acceleration: 60,
      weight: 300,
      baseDamage: 12,
      damageType: 'ENERGY',
      critChance: 0,
      critMultiplier: 1
    }
  },
  /** Elite-only hunter (core_mechanics 6.10.1b). All numbers are placeholders until the sim gate. */
  STALKER: {
    id: 'stalker',
    name: 'Zenith Stalker',
    radius: 14,
    color: '#ff2d55',
    stats: {
      maxHp: 280,
      maxShields: 0,
      armorValue: 3,
      armorType: 'UNARMORED',
      evasionRate: 0.08,
      stealthValue: 0,
      sensorRange: 480,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 0,
      maxSpeed: 250,
      acceleration: 220,
      weight: 90,
      /** Claw damage per strike; tier damage rows scale it like every hostile. */
      baseDamage: 16,
      damageType: 'SLASHING',
      critChance: 0,
      critMultiplier: 1
    }
  }
};
