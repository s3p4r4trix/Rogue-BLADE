import { COMBAT_CONFIG } from '../constants/combat-config';
import { Shuriken } from '../models/hardware-model';

/**
 * Extracts the 1-based Drone Bay number from a Shuriken ID (`shuriken-03` -> 3),
 * falling back to `fallbackIndex + 1` when an ID does not end with a numeric suffix.
 */
export function getBayNumber(shurikenId: string, fallbackIndex: number): number {
  const match = /shuriken-(\d+)$/.exec(shurikenId);
  if (!match) return fallbackIndex + 1;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackIndex + 1;
}

/**
 * Counts how many SLAVE drones in the fleet are currently linked to `masterId`,
 * so UI badges and capacity checks stay aligned with WorkshopStore invariants.
 */
export function countLinkedSlaves(fleet: Shuriken[], masterId: string): number {
  return fleet.filter(
    (shuriken) => shuriken.coordinationMode === 'SLAVE' && shuriken.masterId === masterId
  ).length;
}

/**
 * Returns active MASTER drones eligible to accept `shurikenId` as a SLAVE,
 * excluding self and full masters while keeping the drone's current master selectable.
 */
export function getEligibleMasters(fleet: Shuriken[], shurikenId: string): Shuriken[] {
  const subject = fleet.find((shuriken) => shuriken.id === shurikenId);
  const currentMasterId = subject?.coordinationMode === 'SLAVE' ? subject.masterId : undefined;

  return fleet.filter((candidate) => {
    if (candidate.id === shurikenId) return false;
    if (candidate.coordinationMode !== 'MASTER' || !candidate.semiAI) return false;
    if (candidate.id === currentMasterId) return true;

    const otherLinkedCount = fleet.filter(
      (drone) =>
        drone.id !== shurikenId &&
        drone.coordinationMode === 'SLAVE' &&
        drone.masterId === candidate.id
    ).length;
    return otherLinkedCount < COMBAT_CONFIG.SWARM.MAX_SLAVES_PER_MASTER;
  });
}
