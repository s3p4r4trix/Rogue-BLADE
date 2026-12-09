import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity } from '../models/combat-model';

/** Damage dealt to one Destructible Cover box during a tick (core_mechanics.md Section 8.16.10). */
export interface CoverHit {
  obstacleId: string;
  damage: number;
}

/** True when the box carries hull points and can break. Boxes without HP are permanent. */
export function isDestructibleCover(obstacle: AABB): boolean {
  return obstacle.hp !== undefined;
}

/**
 * Cover damage of one swept contact (Section 8.16.10, Heavy Kinetic Slams).
 *
 * WHY: Only player drones with a KINETIC blade crack cover, which gives Hammer builds a niche. The
 * inward normal speed is used instead of the full speed so head-on slams count while wall-sliding
 * grazes along a face do not. The same Section 8.6 strike gate and Section 4.2 momentum formula as
 * enemy strikes keep the math familiar; cover is inert, so there is no crit and no energy cost.
 */
export function computeKineticCoverDamage(entity: CombatEntity, normalSpeed: number): number {
  if (entity.type !== 'PLAYER' || entity.stats.damageType !== 'KINETIC') return 0;
  const minimumSlamSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
  if (normalSpeed < minimumSlamSpeed) return 0;
  const momentumMultiplier = Math.min(
    COMBAT_CONFIG.PHYSICS.MAX_MOMENTUM_MULTIPLIER,
    1.0 + (normalSpeed * entity.stats.weight) / 10000
  );
  return entity.stats.baseDamage * momentumMultiplier;
}

/**
 * Applies one tick of cover hits and removes boxes that reach `hp <= 0`.
 *
 * WHY: Every system (collision, steering, LOS, sensors, cover-seeking Gambits, projectiles, overlays)
 * reads the same `obstacles` list, so dropping a broken box from it removes the box from all of them
 * at once with no per-system bookkeeping. Hits on permanent or unknown boxes are ignored. When
 * nothing changes the input array is returned as-is so the store patch can be skipped.
 */
export function applyCoverHits(
  obstacles: AABB[],
  hits: readonly CoverHit[]
): { obstacles: AABB[]; destroyed: AABB[] } {
  const damageById = new Map<string, number>();
  for (const hit of hits) {
    if (hit.damage <= 0) continue;
    damageById.set(hit.obstacleId, (damageById.get(hit.obstacleId) ?? 0) + hit.damage);
  }
  if (damageById.size === 0) return { obstacles, destroyed: [] };

  let changed = false;
  const destroyed: AABB[] = [];
  const nextObstacles: AABB[] = [];
  for (const obstacle of obstacles) {
    const damage = damageById.get(obstacle.id);
    if (damage === undefined || !isDestructibleCover(obstacle)) {
      nextObstacles.push(obstacle);
      continue;
    }
    changed = true;
    const remainingHp = (obstacle.hp ?? 0) - damage;
    if (remainingHp <= 0) {
      destroyed.push({ ...obstacle, hp: 0 });
    } else {
      nextObstacles.push({ ...obstacle, hp: remainingHp });
    }
  }

  return changed ? { obstacles: nextObstacles, destroyed } : { obstacles, destroyed: [] };
}
