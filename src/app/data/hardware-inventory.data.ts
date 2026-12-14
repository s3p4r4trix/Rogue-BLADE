import { COMBAT_CONFIG } from '../constants/combat-config';
import { Action, GambitRoutine, Trigger } from '../models/gambit-model';
import {
  AntiGravEngine,
  Blade,
  EnergyCell,
  FormDesign,
  HullMaterial,
  Processor,
  Reactor,
  SemiAI,
  Sensor,
  ShieldGenerator,
  Shuriken,
  SalvageOffer
} from '../models/hardware-model';
import {
  ALL_SAVE_KEYS,
  SAVE_KEYS,
  SAVE_SCHEMA_VERSION,
  clearAllSavedData,
  safeGetItem,
  safeSetItem
} from '../utils/storage.utils';

/** ─── Hardware Inventory Constants ─────────────────────────────────────────────── */

export const HARDWARE_INVENTORY = {
  engines: [
    { id: 'eng-drifter', name: 'Drifter (Basic)', description: 'Salvaged industrial mag-lev.', topSpeed: 340, acceleration: 620, evasionRate: 0.05, energyDrain: 3, stealthValue: 10, weight: 10 } as AntiGravEngine,
    { id: 'eng-hauler', name: 'Hauler (Tank)', description: 'Armored freight drive. Slow, but its plating adds hull HP and armor.', topSpeed: 280, acceleration: 420, evasionRate: 0.0, energyDrain: 3, stealthValue: 0, weight: 25, maxHpBonus: 60, armorBonus: 6 } as AntiGravEngine,
    { id: 'eng-screamer', name: 'Screamer (Speed)', description: 'High-performance racing engine.', topSpeed: 580, acceleration: 920, evasionRate: 0.15, energyDrain: 10, stealthValue: -20, weight: 8 } as AntiGravEngine,
    { id: 'eng-ghost', name: 'Ghost (Stealth)', description: 'Silenced baffles and low profile.', topSpeed: 420, acceleration: 660, evasionRate: 0.1, energyDrain: 5, stealthValue: 50, weight: 12 } as AntiGravEngine
  ],
  energyCells: [
    { id: 'cell-scrap', name: 'Scrap Dynamo', description: 'Recovered from a junked hover-car.', maxEnergy: 100, maxOutput: 10, weight: 15 } as EnergyCell,
    { id: 'cell-voltiac', name: 'Voltiac Cell', description: 'Standard corporate power supply.', maxEnergy: 300, maxOutput: 30, weight: 10 } as EnergyCell
  ],
  reactors: [
    { id: 'react-atomic', name: 'Atomic Reactor', description: 'Leaky fission reactor. Weak and hot.', energyRegen: 4, stealthValue: -10, weight: 5 } as Reactor,
    { id: 'react-fusion', name: 'Fusion Reactor', description: 'Clean fusion reactor. Runs cool, so it does not give the drone away.', energyRegen: 9, stealthValue: 0, weight: 5 } as Reactor,
    { id: 'react-antimatter', name: 'Antimatter Reactor', description: 'Antimatter reactor. Huge output and a bright heat signature.', energyRegen: 18, stealthValue: -25, weight: 15 } as Reactor
  ],
  sensors: [
    { id: 'sens-proximity', name: 'Proximity Array', description: 'Basic short-range proximity sensors.', range: 300, accuracy: 0.9, unlocksTriggerIds: [], weight: 1 } as Sensor,
    { id: 'sens-em', name: 'EM Scanner', description: 'Detects active energy fields and charge signatures.', range: 450, accuracy: 0.85, unlocksTriggerIds: ['trig_enemy_shielded', 'trig_enemy_charging'], weight: 1 } as Sensor,
    { id: 'sens-thermal', name: 'Thermal/Lidar Matrix', description: 'Advanced infrared and light-based tracking.', range: 500, accuracy: 0.95, unlocksTriggerIds: ['trig_incoming_fire', 'trig_enemy_vulnerable'], weight: 3 } as Sensor,
    { id: 'sens-terahertz', name: 'Terahertz Array', description: 'Penetrates physical obstacles and reveals weaknesses.', range: 350, accuracy: 0.9, unlocksTriggerIds: ['trig_flank_exposed'], weight: 4 } as Sensor,
    { id: 'sens-radar', name: 'Radar Array', description: 'Long-range tactical monitoring.', range: 800, accuracy: 0.8, unlocksTriggerIds: ['trig_ally_critical'], weight: 5 } as Sensor
  ],
  blades: [
    { id: 'blade-edge', name: 'Sharpened Edge', description: 'Simple metal rim.', damageType: 'SLASHING', baseDamage: 20, critChance: 0.05, critMultiplier: 1.5, energyDrain: 0, weight: 5 } as Blade,
    { id: 'blade-hammer', name: 'Hammer Profile', description: 'Heavy, blunt momentum edge.', damageType: 'KINETIC', baseDamage: 40, critChance: 0.02, critMultiplier: 2.0, energyDrain: 0, weight: 15 } as Blade,
    { id: 'blade-vibro', name: 'Vibro-Blade', description: 'High-frequency oscillation.', damageType: 'SLASHING', baseDamage: 50, critChance: 0.12, critMultiplier: 1.5, energyDrain: 5, weight: 5 } as Blade,
    { id: 'blade-energy', name: 'Energy Blade', description: 'Superheated plasma field.', damageType: 'ENERGY', baseDamage: 100, critChance: 0.15, critMultiplier: 1.5, energyDrain: 15, weight: 12 } as Blade
  ],
  formDesigns: [
    { id: 'form-shuriken', name: 'Shuriken', description: 'Aerodynamic cutting geometry.', shape: 'shuriken', speedMult: 1.0, weightMult: 0.7, damageMult: 1.1, armorMult: 0.8, critChanceMult: 1.0, weight: 0 } as FormDesign,
    { id: 'form-disc', name: 'Disc', description: 'Armored all-rounder geometry.', shape: 'disc', speedMult: 1.0, weightMult: 1.1, damageMult: 1.0, armorMult: 1.3, critChanceMult: 1.0, weight: 0 } as FormDesign,
    { id: 'form-dagger', name: 'Dagger', description: 'High-crit piercing needle; ignores 50% armor on critical hits.', shape: 'dagger', speedMult: 1.25, weightMult: 0.7, damageMult: 0.75, armorMult: 0.5, critChanceMult: 2.0, critArmorPenetration: 0.5, traitNote: '50% armor pierce on crit', weight: 0 } as FormDesign,
    { id: 'form-sphere', name: 'Sphere', description: 'Reinforced mass-driver.', shape: 'sphere', speedMult: 0.7, weightMult: 1.5, damageMult: 1.2, armorMult: 1.7, critChanceMult: 0.3, weight: 0 } as FormDesign,
    { id: 'form-ion', name: 'Ion-Edge', description: 'Plasma-infused perimeter.', shape: 'ion-edge', speedMult: 1.1, weightMult: 0.9, damageMult: 0.9, armorMult: 0.9, critChanceMult: 1.2, weight: 0 } as FormDesign
  ],
  hulls: [
    { id: 'hull-scrap', name: 'Scrap-Metal', description: 'Rusted appliance parts.', tier: 1, maxHp: 80, armorValue: 2, weight: 25 } as HullMaterial,
    { id: 'hull-carbon', name: 'Carbon-Composite', description: 'Lightweight salvaged aircraft.', tier: 1, maxHp: 100, armorValue: 5, weight: 15 } as HullMaterial,
    { id: 'hull-durasteel', name: 'Durasteel', description: 'Heavy industrial standard.', tier: 2, maxHp: 300, armorValue: 25, weight: 60 } as HullMaterial,
    { id: 'hull-tungsten', name: 'Tungsten-Weave', description: 'Woven tungsten plating. Bridges Durasteel and Neutronium.', tier: 3, maxHp: 700, armorValue: 50, weight: 200 } as HullMaterial,
    { id: 'hull-neutronium', name: 'Neutronium-Cast', description: 'Dense dead star matter. The toughest hull.', tier: 3, maxHp: 1000, armorValue: 60, weight: 300 } as HullMaterial
  ],
  processors: [
    { id: 'proc-abacus', name: 'Abacus Chip', description: 'Legacy clock-cycle board.', routineCapacity: 2, reactionTime: 0.5, processorSpeed: 5, weight: 1 } as Processor,
    { id: 'proc-cortex', name: 'Cortex CPU', description: 'Standard neural processor.', routineCapacity: 3, reactionTime: 0.2, processorSpeed: 15, weight: 1 } as Processor,
    { id: 'proc-omni', name: 'Omni-Node Core', description: 'Quantum logic core.', routineCapacity: 5, reactionTime: 0.05, processorSpeed: 40, energyDrain: 3, weight: 2 } as Processor
  ],
  semiAIs: [
    { id: 'semi-feral', name: 'Scrap-Code "Feral"', description: 'Aggressive instinct paths. Optimizes strike reaction.', iffAccuracy: 70, behaviorBuff: 'aggressive', reactionTimeMult: 0.85, weight: 1 } as SemiAI,
    { id: 'semi-guardian', name: 'Aegis "Guardian"', description: 'Protective sub-routines. Enhanced threat assessment.', iffAccuracy: 95, behaviorBuff: 'defensive', reactionTimeMult: 0.9, weight: 1 } as SemiAI
  ],
  shields: [
    { id: 'shield-basic', name: 'Scrap-Capacitor', description: 'Crude static field generator.', shieldCapacity: 50, regenRate: 2, energyCostPerRegen: 5, weight: 10 } as ShieldGenerator
  ]
};

/** Starter hardware unlocked at the beginning of a Solo MVP campaign. */
export const STARTER_UNLOCKED_COMPONENT_IDS: string[] = [
  'eng-drifter',
  'cell-scrap',
  'react-atomic',
  'sens-proximity',
  'blade-edge',
  'form-shuriken',
  'hull-scrap',
  'proc-abacus'
];

/** Every hardware part id in the catalog, for filtering unlock lists down to real parts. */
export const HARDWARE_PART_IDS: ReadonlySet<string> = new Set(
  Object.values(HARDWARE_INVENTORY).flatMap((category) => (category as { id: string }[]).map((part) => part.id))
);

/** Starter-kit parts need no blueprint, cost nothing, and are unlimited (core_mechanics.md Section 6.8.4). */
export function isStarterPart(componentId: string): boolean {
  return STARTER_UNLOCKED_COMPONENT_IDS.includes(componentId);
}

/**
 * Part Stash a save migrates to (core_mechanics.md Section 6.8.6): one spare copy of every unlocked
 * non-starter hardware blueprint. Unlock lists also hold non-part ids, which are ignored.
 */
export function buildMigrationStash(unlockedComponentIds: readonly string[]): Record<string, number> {
  const stash: Record<string, number> = {};
  for (const componentId of unlockedComponentIds) {
    if (HARDWARE_PART_IDS.has(componentId) && !isStarterPart(componentId)) stash[componentId] = 1;
  }
  return stash;
}

/** Coerces a persisted stash into positive whole counts of known non-starter parts. */
export function sanitizePartStash(raw: unknown): Record<string, number> {
  const sanitized: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return sanitized;
  for (const [componentId, count] of Object.entries(raw as Record<string, unknown>)) {
    if (!HARDWARE_PART_IDS.has(componentId) || isStarterPart(componentId)) continue;
    if (typeof count === 'number' && Number.isFinite(count) && Math.floor(count) > 0) {
      sanitized[componentId] = Math.floor(count);
    }
  }
  return sanitized;
}

/** 8 Combat Triggers (7 Solo + Milestone 2 Squad Trigger) */
export const AVAILABLE_TRIGGERS: Trigger[] = [
  { id: 'trig_target_acquired', type: 'trigger', value: 'Target acquired', name: 'Target: Acquired', description: 'Enemy detected within sensor lock range.' },
  { id: 'trig_self_hull_critical', type: 'trigger', value: 'Hull <= 30%', name: 'Self: Hull Critical', description: 'Structural integrity at or below 30% HP.' },
  { id: 'trig_incoming_fire', type: 'trigger', value: 'Incoming fire', name: 'Self: Incoming Fire', description: 'Hostile projectiles detected on intercept course.', requiredSensor: 'Thermal/Lidar Matrix' },
  { id: 'trig_enemy_vulnerable', type: 'trigger', value: 'Enemy vulnerable', name: 'Enemy: Vulnerable', description: 'Target is stunned or has zero active shields.', requiredSensor: 'Thermal/Lidar Matrix' },
  { id: 'trig_enemy_charging', type: 'trigger', value: 'Enemy charging', name: 'Enemy: Charging', description: 'Target is within 0.5s of firing a weapon or pulse.', requiredSensor: 'EM Scanner' },
  { id: 'trig_enemy_shielded', type: 'trigger', value: 'Enemy shielded', name: 'Enemy: Shield Active', description: 'Target has active energy shielding.', requiredSensor: 'EM Scanner' },
  { id: 'trig_flank_exposed', type: 'trigger', value: 'Flank exposed', name: 'Tactical: Flank Exposed', description: 'Target flank or rear is exposed to strike.', requiredSensor: 'Terahertz Array' },
  { id: 'trig_ally_critical', type: 'trigger', value: 'Ally HP < 30%', name: 'Ally: Critical', description: 'Another active allied drone is below 30% HP.', requiredSensor: 'Radar Array' }
];

/** 8 Combat Actions (7 Solo + Milestone 2 Squad Action) */
export const AVAILABLE_ACTIONS: Action[] = [
  { id: 'act_hit_and_run', type: 'action', value: 'Hit and run', name: 'Execute: Hit & Run', energyCost: 8, description: 'Pursue at 1.25x speed and extend post-strike whip-turn (155u / 0.65s).' },
  { id: 'act_kinetic_ram', type: 'action', value: 'Kinetic ram', name: 'Execute: Kinetic Ram', energyCost: 30, description: 'Charge directly at 1.35x speed for maximum Kinetic momentum.' },
  { id: 'act_piercing_dash', type: 'action', value: 'Piercing dash', name: 'Execute: Piercing Dash', energyCost: 35, unlockedByComponentId: 'form-dagger', requiredFormId: 'form-dagger', description: 'Dagger chassis only. Dash through target at 1.50x speed with +100% crit chance and 100% armor ignore.' },
  { id: 'act_flank_maneuver', type: 'action', value: 'Flank maneuver', name: 'Execute: Flank Maneuver', energyCost: 15, description: 'Reposition behind the target facing vector at 1.15x speed.' },
  { id: 'act_take_cover', type: 'action', value: 'Take cover', name: 'Execute: Take Cover', energyCost: 10, description: 'Move to the nearest obstacle corner that breaks target LOS.' },
  { id: 'act_evasive_orbit', type: 'action', value: 'Evasive orbit', name: 'Execute: Evasive Orbit', energyCost: 8, description: 'Weave around the target at 1.15x speed and 130u with +25% evasion bonus.' },
  { id: 'act_intercept_target', type: 'action', value: 'Intercept target', name: 'Execute: Intercept', energyCost: 6, description: 'Move toward the target predicted trajectory at 1.15x speed.' },
  { id: 'act_shield_flare', type: 'action', value: 'Shield flare', name: 'Execute: Shield Flare', energyCost: 40, description: 'Overload defenses for 1.5s full damage and EMP immunity.' },
  { id: 'act_focus_master_target', type: 'action', value: 'Focus master target', name: 'Execute: Focus Fire', energyCost: 0, description: 'Engage the Swarm Leader\'s active target at 1.15x speed (IFF roll; Followers only).' }
];

/** ─── Default Shuriken & Routines ─────────────────────────────────────────────── */

export const DEFAULT_SHURIKEN: Omit<Shuriken, 'id' | 'name'> = {
  engine: HARDWARE_INVENTORY.engines[0],
  energyCell: HARDWARE_INVENTORY.energyCells[0],
  sensor: HARDWARE_INVENTORY.sensors[0],
  blade: HARDWARE_INVENTORY.blades[0],
  formDesign: HARDWARE_INVENTORY.formDesigns[0],
  hull: HARDWARE_INVENTORY.hulls[0],
  processor: HARDWARE_INVENTORY.processors[0],
  reactor: HARDWARE_INVENTORY.reactors[0],
  shield: null,
  semiAI: null,
  coordinationMode: 'SOLO',
  stats: { enemiesKilled: 0, timeRepairing: 0, lostHealth: 0, timeOnline: 0 }
};

/**
 * Builds a starter-equipped Shuriken for a given Drone Bay (1–5) with an isolated stats object.
 */
export function createStarterShuriken(bayNumber: number): Shuriken {
  const padded = String(bayNumber).padStart(2, '0');
  return {
    ...DEFAULT_SHURIKEN,
    id: `shuriken-${padded}`,
    name: `Rogue_Unit_${padded}`,
    stats: { ...DEFAULT_SHURIKEN.stats },
    creationDate: Date.now()
  };
}

export function createDefaultShurikens(): Shuriken[] {
  return [createStarterShuriken(1)];
}

export function createDefaultRoutines(): GambitRoutine[] {
  return [
    {
      priority: 1,
      trigger: AVAILABLE_TRIGGERS[0], // trig_target_acquired
      action: AVAILABLE_ACTIONS[0] // act_hit_and_run
    },
    {
      priority: 2,
      trigger: AVAILABLE_TRIGGERS[1], // trig_self_hull_critical
      action: AVAILABLE_ACTIONS[4] // act_evasive_orbit
    }
  ];
}

/**
 * Migrates 'mvp-1', 'm2-1', 'm2-2', and 'm3-1' saves in-place to the current schema without wiping progression,
 * consolidating legacy theme settings onto the canonical Substrata theme while
 * resetting unversioned legacy prototype saves cleanly.
 */
export function ensureSaveSchemaVersion(): void {
  const version = safeGetItem(SAVE_KEYS.schemaVersion);
  if (version === SAVE_SCHEMA_VERSION) {
    return;
  }

  if (version === 'mvp-1' || version === 'm2-1' || version === 'm2-2' || version === 'm3-1') {
    if (version === 'mvp-1') {
      const savedShurikens = safeGetItem(SAVE_KEYS.shurikens);
      if (savedShurikens) {
        try {
          const parsed = JSON.parse(savedShurikens);
          if (Array.isArray(parsed)) {
            const normalized = parsed
              .filter((drone): drone is Record<string, unknown> => !!drone && typeof drone === 'object')
              .map((drone) => ({
                ...drone,
                semiAI: drone['semiAI'] ?? null,
                coordinationMode: drone['coordinationMode'] ?? 'SOLO'
              }));
            safeSetItem(SAVE_KEYS.shurikens, JSON.stringify(normalized));
          }
        } catch {
          // Keep existing shurikens raw if unparseable; loadShurikens handles fallback.
        }
      }
    }

    migrateUnlockedBaysFromShurikens();
    migratePartStash();
    safeSetItem(SAVE_KEYS.theme, 'substrata');
    if (safeGetItem(SAVE_KEYS.roomBackdrops) === null) {
      safeSetItem(SAVE_KEYS.roomBackdrops, 'true');
    }
    safeSetItem(SAVE_KEYS.schemaVersion, SAVE_SCHEMA_VERSION);
    return;
  }

  const hasLegacySave = ALL_SAVE_KEYS.some(
    (key) => key !== SAVE_KEYS.schemaVersion && safeGetItem(key) !== null
  );

  if (hasLegacySave) {
    clearAllSavedData();
  } else {
    safeSetItem(SAVE_KEYS.schemaVersion, SAVE_SCHEMA_VERSION);
  }
}

/**
 * Parses the bay number (1–5) out of a canonical `shuriken-NN` id, or null for foreign ids.
 */
export function parseBayNumber(shurikenId: string): number | null {
  const match = /^shuriken-(\d{2})$/.exec(shurikenId);
  if (!match) return null;
  const bay = Number(match[1]);
  return bay >= 1 && bay <= COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS ? bay : null;
}

/**
 * Pre-m3-2 saves had no Part Stash. Drones keep every part they have equipped (each drone owns its
 * instance), and the stash gets one spare copy of every unlocked non-starter blueprint
 * (core_mechanics.md Section 6.8.6). Written only when the key is absent so it can never grant
 * the spares twice.
 */
function migratePartStash(): void {
  if (safeGetItem(SAVE_KEYS.partStash) !== null) return;
  let unlockedIds: string[] = [...STARTER_UNLOCKED_COMPONENT_IDS];
  const savedUnlocked = safeGetItem(SAVE_KEYS.unlockedComponents);
  if (savedUnlocked) {
    try {
      const parsed = JSON.parse(savedUnlocked);
      if (Array.isArray(parsed)) unlockedIds = parsed.filter((id): id is string => typeof id === 'string');
    } catch {
      // Unparseable unlock list: loadUnlockedComponents falls back to the starter kit, so no spares.
    }
  }
  safeSetItem(SAVE_KEYS.partStash, JSON.stringify(buildMigrationStash(unlockedIds)));
}

/** Loads unclaimed wipe salvage offers; empty when absent or malformed. */
export function loadPendingSalvage(): SalvageOffer[] {
  ensureSaveSchemaVersion();
  const saved = safeGetItem(SAVE_KEYS.pendingSalvage);
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    const seenDroneIds = new Set<string>();
    return parsed.slice(0, COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS).flatMap((entry): SalvageOffer[] => {
      if (!entry || typeof entry.droneId !== 'string' || !Array.isArray(entry.parts) || seenDroneIds.has(entry.droneId)) return [];
      seenDroneIds.add(entry.droneId);
      const parts = entry.parts.filter(
        (part: { id?: unknown; name?: unknown }) =>
          typeof part?.id === 'string' && typeof part?.name === 'string' && HARDWARE_PART_IDS.has(part.id) && !isStarterPart(part.id)
      );
      return parts.length > 0 ? [{ droneId: entry.droneId, droneName: String(entry.droneName ?? entry.droneId), parts }] : [];
    });
  } catch {
    return [];
  }
}

/** Loads the run-bound Part Stash (component id to unequipped copies); empty when absent or corrupt. */
export function loadPartStash(): Record<string, number> {
  ensureSaveSchemaVersion();
  const saved = safeGetItem(SAVE_KEYS.partStash);
  if (!saved) return {};
  try {
    return sanitizePartStash(JSON.parse(saved));
  } catch {
    return {};
  }
}

/**
 * Pre-m3 saves had no bay counter: every unlocked bay held exactly one drone, so the highest
 * drone bay in the saved hangar is the unlocked bay count. Writes the counter once so a later
 * wipe (which empties Bays 2–5) cannot forget bays the player already bought.
 */
function migrateUnlockedBaysFromShurikens(): void {
  if (safeGetItem(SAVE_KEYS.unlockedBays) !== null) return;
  const savedShurikens = safeGetItem(SAVE_KEYS.shurikens);
  if (!savedShurikens) return;
  try {
    const parsed = JSON.parse(savedShurikens);
    if (!Array.isArray(parsed)) return;
    const highestBay = parsed.reduce((highest: number, drone: unknown) => {
      const id = drone && typeof drone === 'object' ? (drone as { id?: unknown }).id : undefined;
      const bay = typeof id === 'string' ? parseBayNumber(id) : null;
      return bay !== null ? Math.max(highest, bay) : highest;
    }, 1);
    safeSetItem(SAVE_KEYS.unlockedBays, String(highestBay));
  } catch {
    // Unparseable hangar: loadUnlockedBayCount falls back to the hangar it can read.
  }
}

/**
 * Loads the permanent unlocked Drone Bay count (1–5).
 * WHY it never drops below the highest fabricated bay: a drone cannot sit in a locked bay,
 * so a missing or corrupt counter is repaired from the hangar instead of deleting drones.
 */
export function loadUnlockedBayCount(shurikens: Shuriken[]): number {
  ensureSaveSchemaVersion();
  const highestFabricated = shurikens.reduce(
    (highest, drone) => Math.max(highest, parseBayNumber(drone.id) ?? 1),
    1
  );
  const saved = Number.parseInt(safeGetItem(SAVE_KEYS.unlockedBays) ?? '', 10);
  const savedCount = Number.isFinite(saved)
    ? Math.min(COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS, Math.max(1, saved))
    : 1;
  return Math.max(savedCount, highestFabricated);
}

/**
 * Loads shurikens from local storage or returns the starter drone.
 */
export function loadShurikens(): Shuriken[] {
  ensureSaveSchemaVersion();
  const saved = safeGetItem(SAVE_KEYS.shurikens);
  if (saved && saved !== 'undefined' && saved !== 'null') {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (item): item is Shuriken =>
            !!item && typeof item === 'object' && typeof (item as Shuriken).id === 'string'
        );
        if (valid.length > 0) {
          return valid;
        }
      }
    } catch {
      console.warn('[HardwareInventory] Failed to parse shurikens, resetting to defaults.');
    }
  }
  return createDefaultShurikens();
}

/**
 * Loads unlocked component IDs from local storage or returns starter kit IDs.
 */
export function loadUnlockedComponents(): string[] {
  ensureSaveSchemaVersion();
  const saved = safeGetItem(SAVE_KEYS.unlockedComponents);
  if (saved && saved !== 'undefined' && saved !== 'null') {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fall back to starter kit
    }
  }
  return [...STARTER_UNLOCKED_COMPONENT_IDS];
}

/**
 * Loads saved routines map from local storage or returns default starter routines.
 */
export function loadSavedRoutinesMap(shurikensInput?: Shuriken[]): Record<string, GambitRoutine[]> {
  ensureSaveSchemaVersion();
  const saved = safeGetItem(SAVE_KEYS.routinesMap);
  if (saved && saved !== 'undefined' && saved !== 'null') {
    try {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const sanitized: Record<string, GambitRoutine[]> = {};
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (Array.isArray(value)) {
            sanitized[key] = value as GambitRoutine[];
          }
        }
        return sanitized;
      }
    } catch {
      console.warn('[HardwareInventory] Failed to parse routinesMap.');
    }
  }

  const shurikens = shurikensInput ?? loadShurikens();
  const map: Record<string, GambitRoutine[]> = {};
  shurikens.forEach((shuriken) => {
    map[shuriken.id] = createDefaultRoutines();
  });

  return map;
}
