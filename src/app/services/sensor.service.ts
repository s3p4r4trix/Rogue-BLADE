import { Injectable } from '@angular/core';
import { CombatEntity, AABB, TargetPriority, Vector2D } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';
import { COMBAT_CONFIG } from '../constants/combat-config';

/**
 * Moves hostiles of the preferred archetype to the front of a nearest-first candidate list.
 * WHY: the engine locks `candidates[0]`; a stable partition keeps nearest-first as the tie-break and
 * the fallback when no preferred hostile is in the sensor's reach, so the setting never blinds a drone.
 */
export function applyTargetPriority(
  nearestFirst: CombatEntity[],
  priority: TargetPriority | undefined
): CombatEntity[] {
  if (!priority || priority === 'NEAREST') return nearestFirst;
  const preferred = nearestFirst.filter((candidate) => candidate.archetype === priority);
  if (preferred.length === 0) return nearestFirst;
  return [...preferred, ...nearestFirst.filter((candidate) => candidate.archetype !== priority)];
}

@Injectable({ providedIn: 'root' })
export class SensorService {
  /**
   * Checks if there is a clear line of sight between an entity and a target.
   * @param entity The source entity.
   * @param target The target position.
   * @param obstacles List of obstacles to check for collision.
   * @returns True if LOS is clear, false otherwise.
   */
  checkLineOfSight(entity: CombatEntity, target: Vector2D, obstacles: AABB[]): boolean {
    const dist = VectorMath.dist(entity.position, target);
    if (dist < 1) return true;

    const dir = VectorMath.normalize(VectorMath.sub(target, entity.position));

    for (const obstacle of obstacles) {
      // Elevated entities fly above shorter obstacles without LOS occlusion
      if (entity.z >= (obstacle.zHeight ?? 0)) continue;

      const hit = VectorMath.intersectRayAABB(entity.position, dir, dist, obstacle);
      if (hit) return false;
    }
    return true;
  }

  /**
   * Returns the first obstacle that blocks the line of sight between two points.
   */
  getBlockingObstacle(entity: CombatEntity, target: Vector2D, obstacles: AABB[]): AABB | null {
    const dist = VectorMath.dist(entity.position, target);
    if (dist < 1) return null;

    const dir = VectorMath.normalize(VectorMath.sub(target, entity.position));

    for (const obstacle of obstacles) {
      if (entity.z >= (obstacle.zHeight ?? 0)) continue;

      const hit = VectorMath.intersectRayAABB(entity.position, dir, dist, obstacle);
      if (hit) return obstacle;
    }
    return null;
  }

  /**
   * Scans for opposing entities within stealth-adjusted sensor range, FOV, and LOS rules.
   * Terahertz sensors bypass obstacle occlusion when establishing target locks.
   */
  getEnemiesInRadar(
    entity: CombatEntity,
    allEntities: CombatEntity[],
    obstacles: AABB[]
  ): CombatEntity[] {
    if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') {
      return [];
    }

    const baseSensorRange = entity.stats.sensorRange || COMBAT_CONFIG.RANGES.RADAR_RANGE;

    const detected = allEntities
      .map((candidate) => {
        if (candidate.id === entity.id) return null;
        if (candidate.type === entity.type) return null;
        if (candidate.stats.hp <= 0 || candidate.state === 'WITHDRAWN') return null;

        // Apply stealth detection penalty from target engine baffling
        const stealthPenalty =
          (candidate.stats.stealthValue || 0) * COMBAT_CONFIG.PHYSICS.STEALTH_RANGE_PENALTY_PER_POINT;
        const effectiveRange = Math.max(
          COMBAT_CONFIG.PHYSICS.MIN_DETECTION_RANGE,
          baseSensorRange - stealthPenalty
        );

        const dist = VectorMath.dist(entity.position, candidate.position);
        if (dist > effectiveRange) return null;

        // Hostiles have a restricted 120-degree FOV cone
        if (entity.type === 'ENEMY') {
          const inFOV = VectorMath.isTargetInFOV(
            entity.position,
            candidate.position,
            entity.rotation,
            120
          );
          if (!inFOV) return null;
        }

        // Terahertz arrays penetrate walls for sensor detection locks
        if (!entity.stats.canBypassObstacleLOS && !this.checkLineOfSight(entity, candidate.position, obstacles)) {
          return null;
        }

        return { candidate, dist };
      })
      .filter((entry): entry is { candidate: CombatEntity; dist: number } => entry !== null);

    detected.sort((a, b) => a.dist - b.dist);
    const orderedCandidates = detected.map((entry) => entry.candidate);
    return entity.type === 'PLAYER'
      ? applyTargetPriority(orderedCandidates, entity.targetPriority)
      : orderedCandidates;
  }
}
