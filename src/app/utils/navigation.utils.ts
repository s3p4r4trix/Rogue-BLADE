import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity, Vector2D } from '../models/combat-model';
import { VectorMath } from './vector-math.utils';

/**
 * Clamps a 2D point inside the square combat arena respecting entity padding.
 */
export function clampToArena(point: Vector2D, padding: number): Vector2D {
  return {
    x: VectorMath.clamp(point.x, padding, COMBAT_CONFIG.ARENA_SIZE - padding),
    y: VectorMath.clamp(point.y, padding, COMBAT_CONFIG.ARENA_SIZE - padding)
  };
}

/**
 * Evaluates all 4 corners of a blocking AABB and returns the shortest-total-path
 * safe waypoint that has clear line-of-sight from the entity.
 */
export function findCornerWaypoint(
  entity: CombatEntity,
  targetPos: Vector2D,
  blocker: AABB,
  hasLineOfSight: (origin: CombatEntity, point: Vector2D) => boolean
): Vector2D | null {
  const corners = VectorMath.getAABBCorners(blocker);
  const safetyMargin = entity.radius + 15;
  const centerX = blocker.x + blocker.width / 2;
  const centerY = blocker.y + blocker.height / 2;

  let bestCorner: Vector2D | null = null;
  let minTotalDist = Infinity;

  for (const corner of corners) {
    const offsetDir = VectorMath.normalize({ x: corner.x - centerX, y: corner.y - centerY });
    const safePoint = VectorMath.add(corner, VectorMath.mul(offsetDir, safetyMargin));
    if (hasLineOfSight(entity, safePoint)) {
      const totalDist =
        VectorMath.dist(entity.position, safePoint) + VectorMath.dist(safePoint, targetPos);
      if (totalDist < minTotalDist) {
        minTotalDist = totalDist;
        bestCorner = safePoint;
      }
    }
  }
  return bestCorner;
}

/**
 * Finds the nearest AABB obstacle corner that breaks the target's line-of-sight
 * so `act_take_cover` can kite behind cover cleanly.
 */
export function findBestCoverPoint(
  entity: CombatEntity,
  target: CombatEntity,
  obstacles: AABB[],
  hasTargetLOS: (origin: CombatEntity, point: Vector2D) => boolean
): Vector2D {
  if (obstacles.length === 0) {
    const away = VectorMath.normalize(VectorMath.sub(entity.position, target.position));
    return clampToArena(
      VectorMath.add(entity.position, VectorMath.mul(away, 200)),
      entity.radius + 10
    );
  }

  const sortedObstacles = [...obstacles].sort((a, b) => {
    const centerA = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const centerB = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    return VectorMath.dist(entity.position, centerA) - VectorMath.dist(entity.position, centerB);
  });

  const nearest = sortedObstacles[0];
  const center = { x: nearest.x + nearest.width / 2, y: nearest.y + nearest.height / 2 };
  const margin = entity.radius + 15;
  const candidates = VectorMath.getAABBCorners(nearest).map((corner) => {
    const offsetDir = VectorMath.normalize(VectorMath.sub(corner, center));
    return clampToArena(VectorMath.add(corner, VectorMath.mul(offsetDir, margin)), margin);
  });

  const occluded = candidates.filter((point) => !hasTargetLOS(target, point));
  const pool = occluded.length > 0 ? occluded : candidates;

  pool.sort((a, b) => VectorMath.dist(entity.position, a) - VectorMath.dist(entity.position, b));
  return pool[0];
}
