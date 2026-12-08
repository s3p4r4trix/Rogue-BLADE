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
 * Resolves the effective terminal speed cap for an entity (core_mechanics.md Section 4.1).
 * Shared by SteeringService and MovementPhysicsService so emergency FLEEING (1.20x) and active
 * Gambit speed multipliers (e.g. 1.25x Hit & Run, 1.35x Kinetic Ram) are never clamped to 1.0x.
 */
export function resolveEntitySpeedCap(entity: CombatEntity): number {
  if (entity.state === 'FLEEING') {
    return entity.stats.maxSpeed * COMBAT_CONFIG.SWARM.FLEE_SPEED_MULT;
  }

  const activeActionId = entity.activeGambit?.actionId;
  if (activeActionId && (entity.activeGambit?.remainingDuration ?? 0) > 0) {
    const gambitSpeedMult = COMBAT_CONFIG.GAMBIT_ACTIONS[activeActionId]?.speedMult ?? 1.0;
    return entity.stats.maxSpeed * Math.max(1.0, gambitSpeedMult);
  }

  return entity.stats.maxSpeed;
}

/**
 * Resolves 2-pass Circle-vs-AABB obstacle collisions and arena boundary clamping with perpendicular
 * bounce damping (core_mechanics.md Section 8.4) so high-speed movement and enemy hit-recoil never
 * clip into or tunnel through solid monoliths.
 */
export function resolveCircleObstacles(
  position: Vector2D,
  velocity: Vector2D,
  radius: number,
  z: number,
  obstacles: AABB[]
): { position: Vector2D; velocity: Vector2D } {
  let posX = position.x;
  let posY = position.y;
  let velX = velocity.x;
  let velY = velocity.y;

  const passes = COMBAT_CONFIG.PHYSICS.OBSTACLE_COLLISION_PASSES;
  const damping = COMBAT_CONFIG.PHYSICS.OBSTACLE_BOUNCE_DAMPING;

  for (let pass = 0; pass < passes; pass++) {
    for (const obstacle of obstacles) {
      if (z >= (obstacle.zHeight ?? 0)) continue;

      const closestX = VectorMath.clamp(posX, obstacle.x, obstacle.x + obstacle.width);
      const closestY = VectorMath.clamp(posY, obstacle.y, obstacle.y + obstacle.height);
      const dx = posX - closestX;
      const dy = posY - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq > 0 && distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        posX = closestX + nx * radius;
        posY = closestY + ny * radius;

        const normalSpeed = velX * nx + velY * ny;
        if (normalSpeed < 0) {
          velX -= (1 + damping) * normalSpeed * nx;
          velY -= (1 + damping) * normalSpeed * ny;
        }
      } else if (distSq === 0) {
        const penLeft = posX - obstacle.x;
        const penRight = obstacle.x + obstacle.width - posX;
        const penTop = posY - obstacle.y;
        const penBottom = obstacle.y + obstacle.height - posY;
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);

        if (minPen === penLeft) {
          posX = obstacle.x - radius;
          if (velX > 0) velX *= -damping;
        } else if (minPen === penRight) {
          posX = obstacle.x + obstacle.width + radius;
          if (velX < 0) velX *= -damping;
        } else if (minPen === penTop) {
          posY = obstacle.y - radius;
          if (velY > 0) velY *= -damping;
        } else {
          posY = obstacle.y + obstacle.height + radius;
          if (velY < 0) velY *= -damping;
        }
      }
    }

    posX = VectorMath.clamp(posX, radius, COMBAT_CONFIG.ARENA_SIZE - radius);
    posY = VectorMath.clamp(posY, radius, COMBAT_CONFIG.ARENA_SIZE - radius);
  }

  return {
    position: { x: posX, y: posY },
    velocity: { x: velX, y: velY }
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

/**
 * Derives a deterministic +/-1 handedness sign from an entity ID so curve direction
 * and obstacle tie-breaking stay reproducible without unseeded RNG.
 */
export function getEntityHandedness(entityId: string): 1 | -1 {
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2 === 0 ? 1 : -1;
}

/**
 * Derives a deterministic starting slot index in [0, slots - 1] from an entity ID
 * so squad drones fan out across distinct patrol phases on tick 0.
 */
export function getEntityPhaseIndex(entityId: string, slots: number): number {
  if (slots <= 1) return 0;
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % slots;
}

/**
 * Finds the nearest AABB obstacle corner (padded by entity radius) that preserves
 * clear line-of-sight to the target so Guardian units can strafe along cover lanes.
 */
export function findCoverLaneCorner(
  entity: CombatEntity,
  target: CombatEntity,
  obstacles: AABB[],
  hasLineOfSight: (origin: CombatEntity, point: Vector2D) => boolean
): Vector2D | null {
  if (obstacles.length === 0) return null;

  const margin = entity.radius + 15;
  const visibleCorners: Vector2D[] = [];

  for (const obstacle of obstacles) {
    const center = { x: obstacle.x + obstacle.width / 2, y: obstacle.y + obstacle.height / 2 };
    for (const corner of VectorMath.getAABBCorners(obstacle)) {
      const offsetDir = VectorMath.normalize(VectorMath.sub(corner, center));
      const safePoint = clampToArena(VectorMath.add(corner, VectorMath.mul(offsetDir, margin)), margin);
      if (hasLineOfSight(target, safePoint)) {
        visibleCorners.push(safePoint);
      }
    }
  }

  if (visibleCorners.length === 0) return null;

  visibleCorners.sort(
    (a, b) => VectorMath.dist(entity.position, a) - VectorMath.dist(entity.position, b)
  );
  return visibleCorners[0];
}

/**
 * Solves the quadratic ballistic intercept equation for a constant-velocity target and scales
 * the lead time by tier `leadAimRatio` (core_mechanics.md Section 8.10).
 */
export function calculatePredictiveAimDirection(
  shooterPos: Vector2D,
  targetPos: Vector2D,
  targetVel: Vector2D,
  projectileSpeed: number,
  leadAimRatio: number,
  maxLeadSeconds: number = COMBAT_CONFIG.PHYSICS.LEAD_AIM_MAX_SECONDS
): Vector2D {
  const toTarget = VectorMath.sub(targetPos, shooterPos);
  const directDist = VectorMath.length(toTarget);
  if (directDist <= 1e-6) {
    return { x: 1, y: 0 };
  }

  const directDir = VectorMath.div(toTarget, directDist);
  const clampedRatio = VectorMath.clamp(leadAimRatio, 0, 1);
  if (clampedRatio <= 0 || projectileSpeed <= 0 || VectorMath.lengthSq(targetVel) <= 1e-6) {
    return directDir;
  }

  const a = VectorMath.lengthSq(targetVel) - projectileSpeed * projectileSpeed;
  const b = 2 * VectorMath.dot(toTarget, targetVel);
  const c = VectorMath.lengthSq(toTarget);

  let exactTime = 0;
  if (Math.abs(a) < 1e-6) {
    exactTime = b < -1e-6 ? -c / b : 0;
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const sqrtDisc = Math.sqrt(discriminant);
      const t1 = (-b - sqrtDisc) / (2 * a);
      const t2 = (-b + sqrtDisc) / (2 * a);
      const positives = [t1, t2].filter((t) => t > 0);
      exactTime = positives.length > 0 ? Math.min(...positives) : 0;
    }
  }

  const leadTime = VectorMath.clamp(exactTime, 0, maxLeadSeconds) * clampedRatio;
  if (leadTime <= 0) {
    return directDir;
  }

  const aimPoint = VectorMath.add(targetPos, VectorMath.mul(targetVel, leadTime));
  return VectorMath.normalize(VectorMath.sub(aimPoint, shooterPos));
}
