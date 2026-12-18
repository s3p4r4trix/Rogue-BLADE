import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity } from '../models/combat-model';

/** Result of one Stalker lock evaluation. */
export interface StalkerLockResult {
  /** The locked drone, or `null` when the Stalker sees nothing to lock. */
  target: CombatEntity | null;
  lockTargetId: string | undefined;
  lockTimer: number;
}

/** A drone the Stalker may keep or take as its lock. */
function isLockable(candidate: CombatEntity | undefined): candidate is CombatEntity {
  return !!candidate && candidate.type === 'PLAYER' && candidate.stats.hp > 0 && candidate.state !== 'WITHDRAWN';
}

/**
 * Evaluates the Stalker lock (core_mechanics 6.10.1b).
 *
 * WHY a pure function: the lock decides who a hostile ignores, so it must be testable without the
 * engine. Rule: keep the current lock while the drone lives, has not withdrawn, and the Stalker has
 * landed a hit within `lockBreakSeconds`; otherwise lock the lowest-HP detected drone (ties go to the
 * nearest, because `detectedDrones` is sorted nearest-first and the scan keeps the first minimum).
 *
 * @param stalker The Stalker entity carrying `stalkerLockTargetId` and `stalkerLockTimer`.
 * @param entities Every entity this tick, used to find the locked drone even outside the radar fan.
 * @param detectedDrones Drones the Stalker's sensor currently detects, nearest first.
 * @param deltaTime Tick length in seconds.
 */
export function resolveStalkerLock(
  stalker: CombatEntity,
  entities: readonly CombatEntity[],
  detectedDrones: readonly CombatEntity[],
  deltaTime: number
): StalkerLockResult {
  const lockBreakSeconds = COMBAT_CONFIG.ARCHETYPE_AI.STALKER.lockBreakSeconds;
  const elapsed = Math.max(0, stalker.stalkerLockTimer ?? 0) + Math.max(0, deltaTime);

  const locked = stalker.stalkerLockTargetId
    ? entities.find((candidate) => candidate.id === stalker.stalkerLockTargetId)
    : undefined;
  if (isLockable(locked) && elapsed < lockBreakSeconds) {
    return { target: locked, lockTargetId: locked.id, lockTimer: elapsed };
  }

  let best: CombatEntity | null = null;
  for (const candidate of detectedDrones) {
    if (!isLockable(candidate)) continue;
    if (!best || candidate.stats.hp < best.stats.hp) best = candidate;
  }
  return best
    ? { target: best, lockTargetId: best.id, lockTimer: 0 }
    : { target: null, lockTargetId: undefined, lockTimer: 0 };
}
