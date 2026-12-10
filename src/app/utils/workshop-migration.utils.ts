import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  DEFAULT_SHURIKEN,
  HARDWARE_INVENTORY,
  STARTER_UNLOCKED_COMPONENT_IDS,
  createDefaultRoutines
} from '../data/hardware-inventory.data';
import { GambitRoutine } from '../models/gambit-model';
import { TargetPriority, isTargetPriority } from '../models/combat-model';
import { Shuriken, SquadRole } from '../models/hardware-model';
import { computeMaxHullHp, resolveHullHp } from './drone-hull.utils';

export interface WorkshopMigrationResult {
  shurikens: Shuriken[];
  unlockedComponentIds: string[];
  routinesMap: Record<string, GambitRoutine[]>;
}

const refreshRequired = <T extends { id: string }>(
  current: T | string | null | undefined,
  category: T[]
): T => {
  if (!current) return category[0];
  const currentId = typeof current === 'string' ? current : current.id;
  return category.find((candidate) => candidate.id === currentId) ?? category[0];
};

const refreshOptional = <T extends { id: string }>(
  current: T | string | null | undefined,
  category: T[]
): T | null => {
  if (!current) return null;
  const currentId = typeof current === 'string' ? current : current.id;
  return category.find((candidate) => candidate.id === currentId) ?? null;
};

/**
 * Hydrates persisted Shurikens, unlocked components, and Gambit routines against canonical
 * inventory definitions while enforcing Semi-AI and 4-slave-per-master invariants.
 */
export function migrateWorkshopSnapshot(
  shurikens: Shuriken[],
  unlockedComponentIds: string[],
  routinesMap: Record<string, GambitRoutine[]>
): WorkshopMigrationResult {
  const updatedUnlocked = Array.from(
    new Set([...unlockedComponentIds, ...STARTER_UNLOCKED_COMPONENT_IDS])
  );

  const rawHydratedShurikens = shurikens.map((shuriken) => ({
    ...shuriken,
    targetPriority: isTargetPriority(shuriken.targetPriority) ? shuriken.targetPriority : ('NEAREST' as TargetPriority),
    engine: refreshRequired(shuriken.engine, HARDWARE_INVENTORY.engines),
    hull: refreshRequired(shuriken.hull, HARDWARE_INVENTORY.hulls),
    energyCell: refreshRequired(shuriken.energyCell, HARDWARE_INVENTORY.energyCells),
    sensor: refreshRequired(shuriken.sensor, HARDWARE_INVENTORY.sensors),
    blade: refreshRequired(shuriken.blade, HARDWARE_INVENTORY.blades),
    formDesign: refreshRequired(shuriken.formDesign, HARDWARE_INVENTORY.formDesigns),
    processor: refreshRequired(shuriken.processor, HARDWARE_INVENTORY.processors),
    reactor: refreshRequired(shuriken.reactor, HARDWARE_INVENTORY.reactors),
    shield: refreshOptional(shuriken.shield, HARDWARE_INVENTORY.shields),
    semiAI: refreshOptional(shuriken.semiAI, HARDWARE_INVENTORY.semiAIs),
    stats: { ...DEFAULT_SHURIKEN.stats, ...(shuriken.stats || {}) }
  }));

  // Stored hull HP (core_mechanics.md Section 6.8.3): absent or corrupt means a full hull, and a
  // hull swapped for a canonical definition may have a smaller maximum than the saved HP.
  const hydratedShurikens = rawHydratedShurikens.map((drone) => {
    const { hp: storedHp, ...withoutHp } = drone;
    if (typeof storedHp !== 'number' || !Number.isFinite(storedHp)) return withoutHp;
    return { ...withoutHp, hp: resolveHullHp({ hp: storedHp }, computeMaxHullHp(drone.hull, drone.engine)) };
  });

  const validMasterIds = new Set(
    hydratedShurikens
      .filter((drone) => drone.coordinationMode === 'MASTER' && drone.semiAI !== null)
      .map((drone) => drone.id)
  );
  const slaveCountByMaster = new Map<string, number>();

  const normalizedShurikens = hydratedShurikens.map((drone) => {
    if (drone.coordinationMode === 'MASTER' && drone.semiAI !== null) {
      return { ...drone, masterId: undefined };
    }
    if (
      drone.coordinationMode === 'SLAVE' &&
      drone.masterId &&
      drone.masterId !== drone.id &&
      validMasterIds.has(drone.masterId)
    ) {
      const currentSlaves = slaveCountByMaster.get(drone.masterId) ?? 0;
      if (currentSlaves < COMBAT_CONFIG.SWARM.MAX_SLAVES_PER_MASTER) {
        slaveCountByMaster.set(drone.masterId, currentSlaves + 1);
        return drone;
      }
    }
    return { ...drone, coordinationMode: 'SOLO' as SquadRole, masterId: undefined };
  });

  const triggersById = new Map(AVAILABLE_TRIGGERS.map((trigger) => [trigger.id, trigger]));
  const actionsById = new Map(AVAILABLE_ACTIONS.map((action) => [action.id, action]));
  const sanitizedRoutinesMap: Record<string, GambitRoutine[]> = {};

  for (const [id, list] of Object.entries(routinesMap || {})) {
    if (!Array.isArray(list)) continue;
    sanitizedRoutinesMap[id] = list
      .filter((routine): routine is GambitRoutine => !!routine && typeof routine === 'object')
      .map((routine, index) => ({
        priority: index + 1,
        trigger: routine.trigger ? triggersById.get(routine.trigger.id) ?? null : null,
        action: routine.action ? actionsById.get(routine.action.id) ?? null : null
      }));
  }

  for (const drone of normalizedShurikens) {
    if (!sanitizedRoutinesMap[drone.id]) {
      sanitizedRoutinesMap[drone.id] = createDefaultRoutines();
    }
  }

  return {
    shurikens: normalizedShurikens,
    unlockedComponentIds: updatedUnlocked,
    routinesMap: sanitizedRoutinesMap
  };
}
