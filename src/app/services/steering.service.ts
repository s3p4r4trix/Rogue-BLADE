import { Injectable } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, ArenaHazardZone, CombatEntity, ContextSteeringMap, Vector2D } from '../models/combat-model';
import { getEntityHandedness, resolveEntitySpeedCap } from '../utils/navigation.utils';
import { VectorMath } from '../utils/vector-math.utils';

const CONTEXT_DIRECTIONS: readonly Vector2D[] = Object.freeze(
  Array.from({ length: COMBAT_CONFIG.CONTEXT_STEERING.DIRECTIONS }, (_, index) => {
    const angle = (index * Math.PI * 2) / COMBAT_CONFIG.CONTEXT_STEERING.DIRECTIONS;
    return Object.freeze({ x: Math.cos(angle), y: Math.sin(angle) });
  })
);

/**
 * Deterministic 16-direction Context Steering service (core_mechanics.md Section 8.4).
 * Evaluates Interest vs. Danger maps across obstacles, arena walls, and allied squadmates
 * so drones carve smoothly around cover and fan out into flanking lanes without stacking.
 */
@Injectable({ providedIn: 'root' })
export class SteeringService {
  /**
   * Translates AI desiredVelocity into an obstacle-aware, squad-separated velocity vector.
   */
  public calculateFinalVelocity(
    entity: CombatEntity,
    desiredVelocity: Vector2D,
    obstacles: AABB[],
    allEntities: CombatEntity[] = [],
    hazards: ArenaHazardZone[] = []
  ): Vector2D {
    const desiredSpeed = VectorMath.length(desiredVelocity);
    if (
      desiredSpeed < 0.01 ||
      entity.stats.maxSpeed <= 0 ||
      entity.state === 'REBOOTING' ||
      entity.state === 'STUNNED' ||
      entity.state === 'WITHDRAWN'
    ) {
      return { x: 0, y: 0 };
    }

    const speedCap = resolveEntitySpeedCap(entity);

    const map = this.evaluateContextMap(entity, desiredVelocity, obstacles, allEntities, hazards);
    return VectorMath.mul(map.selectedDirection, Math.min(desiredSpeed, speedCap));
  }

  /**
   * Computes the 16-direction Interest, Danger, and Score arrays plus final unit direction
   * for deterministic steering and transparent unit testing.
   */
  public evaluateContextMap(
    entity: CombatEntity,
    desiredVelocity: Vector2D,
    obstacles: AABB[],
    allEntities: CombatEntity[] = [],
    hazards: ArenaHazardZone[] = []
  ): ContextSteeringMap {
    const cfg = COMBAT_CONFIG.CONTEXT_STEERING;
    const slotCount = CONTEXT_DIRECTIONS.length;
    const handedness = getEntityHandedness(entity.id);

    const desiredSpeed = VectorMath.length(desiredVelocity);
    const desiredUnit =
      desiredSpeed > 0.01
        ? VectorMath.div(desiredVelocity, desiredSpeed)
        : { x: Math.cos(entity.rotation), y: Math.sin(entity.rotation) };

    const currentSpeed = VectorMath.length(entity.velocity);
    const velocityUnit = currentSpeed > 0.01 ? VectorMath.div(entity.velocity, currentSpeed) : null;
    const lookahead = cfg.LOOKAHEAD_BASE + currentSpeed * cfg.LOOKAHEAD_SPEED_FACTOR;

    const interest = new Array<number>(slotCount).fill(0);
    const danger = new Array<number>(slotCount).fill(0);

    for (let k = 0; k < slotCount; k++) {
      const dir = CONTEXT_DIRECTIONS[k];
      let slotInterest = Math.max(0, VectorMath.dot(dir, desiredUnit));
      if (velocityUnit) {
        slotInterest += Math.max(0, VectorMath.dot(dir, velocityUnit)) * cfg.MOMENTUM_CONTINUITY_WEIGHT;
      }
      interest[k] = slotInterest;
    }

    this.applyObstacleDanger(entity, obstacles, lookahead, handedness, danger);
    this.applyGravityWellDanger(entity, hazards, lookahead, danger);

    if (entity.state !== 'FLEEING') {
      this.applyWallDanger(entity, danger);
    }

    this.applyAllySeparation(entity, allEntities, interest, danger);

    let maxDanger = 0;
    for (let k = 0; k < slotCount; k++) {
      danger[k] = Math.min(1, danger[k]);
      if (danger[k] > maxDanger) {
        maxDanger = danger[k];
      }
    }

    if (maxDanger === 0) {
      const scores = interest.map((val) => Math.max(0, val));
      return {
        directions: CONTEXT_DIRECTIONS,
        interest,
        danger,
        scores,
        selectedDirection: desiredUnit
      };
    }

    // Add deterministic handedness tie-break only when the forward slot faces danger
    let forwardSlot = 0;
    let bestForwardDot = -Infinity;
    for (let k = 0; k < slotCount; k++) {
      const dot = VectorMath.dot(CONTEXT_DIRECTIONS[k], desiredUnit);
      if (dot > bestForwardDot) {
        bestForwardDot = dot;
        forwardSlot = k;
      }
    }

    if (danger[forwardSlot] > 0) {
      const tieDir = VectorMath.rotate(desiredUnit, (handedness * Math.PI) / 2);
      for (let k = 0; k < slotCount; k++) {
        interest[k] += Math.max(0, VectorMath.dot(CONTEXT_DIRECTIONS[k], tieDir)) * cfg.SYMMETRY_TIEBREAK_WEIGHT;
      }
    }

    const scores = new Array<number>(slotCount);
    let bestIndex = 0;
    for (let k = 0; k < slotCount; k++) {
      scores[k] = Math.max(0, interest[k] * (1 - danger[k]) - danger[k]);
      if (scores[k] > scores[bestIndex]) {
        bestIndex = k;
      }
    }

    let selectedDirection: Vector2D;
    if (scores[bestIndex] > 0) {
      // 3-slot local blend around the winning peak avoids opposing-route cancellation
      const neighbors = [(bestIndex + slotCount - 1) % slotCount, bestIndex, (bestIndex + 1) % slotCount];
      let sumX = 0;
      let sumY = 0;
      for (const idx of neighbors) {
        if (scores[idx] > 0) {
          sumX += CONTEXT_DIRECTIONS[idx].x * scores[idx];
          sumY += CONTEXT_DIRECTIONS[idx].y * scores[idx];
        }
      }
      const blended = VectorMath.normalize({ x: sumX, y: sumY });
      selectedDirection =
        VectorMath.lengthSq(blended) > 0 ? blended : CONTEXT_DIRECTIONS[bestIndex];
    } else {
      let safeIndex = 0;
      for (let k = 1; k < slotCount; k++) {
        if (
          danger[k] < danger[safeIndex] ||
          (danger[k] === danger[safeIndex] && interest[k] > interest[safeIndex])
        ) {
          safeIndex = k;
        }
      }
      selectedDirection = CONTEXT_DIRECTIONS[safeIndex];
    }

    return {
      directions: CONTEXT_DIRECTIONS,
      interest,
      danger,
      scores,
      selectedDirection
    };
  }

  private applyObstacleDanger(
    entity: CombatEntity,
    obstacles: AABB[],
    lookahead: number,
    handedness: 1 | -1,
    danger: number[]
  ): void {
    const cfg = COMBAT_CONFIG.CONTEXT_STEERING;
    const slotCount = CONTEXT_DIRECTIONS.length;
    const padding = entity.radius + cfg.OBSTACLE_CLEARANCE_MARGIN;

    for (const obstacle of obstacles) {
      const expanded: AABB = {
        ...obstacle,
        x: obstacle.x - padding,
        y: obstacle.y - padding,
        width: obstacle.width + padding * 2,
        height: obstacle.height + padding * 2
      };

      if (VectorMath.isPointInAABB(entity.position, expanded)) {
        const closestX = VectorMath.clamp(entity.position.x, obstacle.x, obstacle.x + obstacle.width);
        const closestY = VectorMath.clamp(entity.position.y, obstacle.y, obstacle.y + obstacle.height);
        const fromSurface = VectorMath.sub(entity.position, { x: closestX, y: closestY });
        let outwardNormal =
          VectorMath.lengthSq(fromSurface) > 1e-6
            ? VectorMath.normalize(fromSurface)
            : VectorMath.normalize(
                VectorMath.sub(entity.position, {
                  x: obstacle.x + obstacle.width / 2,
                  y: obstacle.y + obstacle.height / 2
                })
              );

        if (VectorMath.lengthSq(outwardNormal) <= 1e-6) {
          outwardNormal = { x: handedness, y: 0 };
        }

        for (let k = 0; k < slotCount; k++) {
          const intoObstacle = Math.max(0, -VectorMath.dot(CONTEXT_DIRECTIONS[k], outwardNormal));
          danger[k] = Math.max(danger[k], intoObstacle * cfg.OBSTACLE_DANGER_WEIGHT);
        }
        continue;
      }

      for (let k = 0; k < slotCount; k++) {
        const hit = VectorMath.intersectRayAABB(entity.position, CONTEXT_DIRECTIONS[k], lookahead, expanded);
        if (hit && hit.distance >= 0) {
          const proximity = 1 - hit.distance / lookahead;
          const dangerValue = proximity * proximity * cfg.OBSTACLE_DANGER_WEIGHT;
          danger[k] = Math.max(danger[k], dangerValue);
          const prev = (k + slotCount - 1) % slotCount;
          const next = (k + 1) % slotCount;
          danger[prev] = Math.max(danger[prev], dangerValue * cfg.NEIGHBOR_DANGER_BLEED);
          danger[next] = Math.max(danger[next], dangerValue * cfg.NEIGHBOR_DANGER_BLEED);
        }
      }
    }
  }

  /**
   * Soft Gravity Well danger (core_mechanics.md Section 8.17). The weight stays low enough that a
   * slot pointing straight at the goal still scores above zero, so units bend around a well when a
   * side lane exists yet still dive in when their target sits inside. Units already inside get no
   * well danger, so a well can never trap them.
   */
  private applyGravityWellDanger(
    entity: CombatEntity,
    hazards: ArenaHazardZone[],
    lookahead: number,
    danger: number[]
  ): void {
    const weight = COMBAT_CONFIG.HAZARDS.GRAVITY_WELL_DANGER_WEIGHT;
    for (const zone of hazards) {
      if (zone.kind !== 'GRAVITY_WELL') continue;
      if (VectorMath.dist(entity.position, zone.center) <= zone.radius) continue;

      for (let k = 0; k < CONTEXT_DIRECTIONS.length; k++) {
        const hitDistance = intersectRayCircle(entity.position, CONTEXT_DIRECTIONS[k], zone.center, zone.radius);
        if (hitDistance === null || hitDistance > lookahead) continue;
        const proximity = 1 - hitDistance / lookahead;
        danger[k] = Math.max(danger[k], proximity * proximity * weight);
      }
    }
  }

  private applyWallDanger(entity: CombatEntity, danger: number[]): void {
    const cfg = COMBAT_CONFIG.CONTEXT_STEERING;
    const margin = entity.radius + cfg.WALL_DANGER_MARGIN;
    const arenaSize = COMBAT_CONFIG.ARENA_SIZE;
    const slotCount = CONTEXT_DIRECTIONS.length;

    const walls: { clearance: number; intoNormal: Vector2D }[] = [
      { clearance: Math.max(0, entity.position.x), intoNormal: { x: -1, y: 0 } },
      { clearance: Math.max(0, arenaSize - entity.position.x), intoNormal: { x: 1, y: 0 } },
      { clearance: Math.max(0, entity.position.y), intoNormal: { x: 0, y: -1 } },
      { clearance: Math.max(0, arenaSize - entity.position.y), intoNormal: { x: 0, y: 1 } }
    ];

    for (const wall of walls) {
      if (wall.clearance >= margin) continue;
      const ratio = 1 - wall.clearance / margin;
      for (let k = 0; k < slotCount; k++) {
        const intoWall = Math.max(0, VectorMath.dot(CONTEXT_DIRECTIONS[k], wall.intoNormal));
        if (intoWall > 0) {
          danger[k] = Math.max(danger[k], ratio * intoWall * cfg.WALL_DANGER_WEIGHT);
        }
      }
    }
  }

  private applyAllySeparation(
    entity: CombatEntity,
    allEntities: CombatEntity[],
    interest: number[],
    danger: number[]
  ): void {
    const cfg = COMBAT_CONFIG.CONTEXT_STEERING;
    const slotCount = CONTEXT_DIRECTIONS.length;

    for (const other of allEntities) {
      if (
        other.id === entity.id ||
        other.type !== entity.type ||
        other.stats.hp <= 0 ||
        other.state === 'WITHDRAWN'
      ) {
        continue;
      }

      const sepRadius = entity.radius + other.radius + cfg.ALLY_SEPARATION_PADDING;
      const toAlly = VectorMath.sub(other.position, entity.position);
      const dist = VectorMath.length(toAlly);
      if (dist >= sepRadius) continue;

      const proximity = 1 - dist / sepRadius;
      const allyDir =
        dist > 1e-6 ? VectorMath.div(toAlly, dist) : { x: entity.id < other.id ? 1 : -1, y: 0 };

      for (let k = 0; k < slotCount; k++) {
        const dotAlly = VectorMath.dot(CONTEXT_DIRECTIONS[k], allyDir);
        if (dotAlly > 0) {
          danger[k] = Math.max(danger[k], dotAlly * proximity * cfg.ALLY_SEPARATION_DANGER_WEIGHT);
        } else if (dotAlly < 0) {
          interest[k] += -dotAlly * proximity * cfg.ALLY_SEPARATION_INTEREST_WEIGHT;
        }
      }
    }
  }
}

/**
 * Distance along a unit ray from an outside origin to the first point of a circle, or null when the
 * ray misses or points away. Origins inside the circle are filtered out by the caller.
 */
function intersectRayCircle(origin: Vector2D, direction: Vector2D, center: Vector2D, radius: number): number | null {
  const toCenter = VectorMath.sub(center, origin);
  const along = VectorMath.dot(toCenter, direction);
  if (along < 0) return null;
  const perpendicularSq = VectorMath.lengthSq(toCenter) - along * along;
  const radiusSq = radius * radius;
  if (perpendicularSq > radiusSq) return null;
  return along - Math.sqrt(radiusSq - perpendicularSq);
}
