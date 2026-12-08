import { Injectable } from '@angular/core';
import { CombatEntity, AABB, Vector2D } from '../models/combat-model';
import { resolveEntitySpeedCap } from '../utils/navigation.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { COMBAT_CONFIG } from '../constants/combat-config';

/**
 * Service responsible for resolving movement states, stuck detection, escape sweeps,
 * and applying physical kinematics equations (inertia/weight, acceleration, positioning, and rotation).
 */
@Injectable({ providedIn: 'root' })
export class MovementPhysicsService {

  /**
   * Evaluates stuck conditions and schedules an escape path override if the drone
   * is blocked by an obstacle or corner for too long.
   * 
   * @param entity The combat entity to update.
   * @param deltaTime The elapsed simulation time in seconds.
   * @param obstacles The list of Axis-Aligned Bounding Boxes (AABB) in the arena.
   * @returns A copy of the CombatEntity with updated stuck timer, escape timer, and escape direction.
   */
  public processStuckAndEscape(
    entity: CombatEntity,
    deltaTime: number,
    obstacles: AABB[]
  ): CombatEntity {
    let stuckTimer = entity.stuckTimer || 0;
    let escapeTimer = entity.escapeTimer;
    let escapeDirection = entity.escapeDirection;

    // Stuck and escape logic only applies to player-controlled drones in active states
    if (
      entity.type === 'PLAYER' &&
      entity.stats.hp > 0 &&
      entity.state !== 'REBOOTING' &&
      entity.state !== 'STUNNED' &&
      entity.state !== 'WITHDRAWN'
    ) {
      const maxSpeed = entity.stats.maxSpeed;
      const actualSpeed = VectorMath.length(entity.velocity);

      if (escapeTimer !== undefined && escapeTimer > 0) {
        // Drone is currently executing an escape vector. Decrement duration.
        escapeTimer = Math.max(0, escapeTimer - deltaTime);

        // Terminate escape mode if velocity recovers or duration expires
        const recoverySpeed = maxSpeed * COMBAT_CONFIG.PHYSICS.ESCAPE_RECOVERY_SPEED_RATIO;
        if (actualSpeed >= recoverySpeed || escapeTimer <= 0) {
          escapeTimer = undefined;
          escapeDirection = undefined;
          stuckTimer = 0;
        } else {
          // Keep stuck timer clear while actively executing escape override
          stuckTimer = 0;
        }
      } else {
        // Normal state: evaluate if movement velocity is below thresholds
        const speedThreshold = maxSpeed * COMBAT_CONFIG.PHYSICS.STUCK_SPEED_THRESHOLD_RATIO;
        if (actualSpeed < speedThreshold) {
          stuckTimer += deltaTime;
          if (stuckTimer >= COMBAT_CONFIG.PHYSICS.STUCK_DURATION_LIMIT) {
            // Trigger 360-degree sweep in 8 directions to find optimal escape path
            const directions = [0, 45, 90, 135, 180, 225, 270, 315];
            let bestDir = { x: 1, y: 0 };
            let maxClearDist = -1;

            for (const angleDeg of directions) {
              const angleRad = (angleDeg * Math.PI) / 180;
              const dir = { x: Math.cos(angleRad), y: Math.sin(angleRad) };

              // Check distance to arena boundaries first
              let distToBoundary: number = COMBAT_CONFIG.PHYSICS.ESCAPE_SWEEP_DISTANCE;
              if (dir.x > 1e-10) {
                distToBoundary = Math.min(distToBoundary, (COMBAT_CONFIG.ARENA_SIZE - entity.position.x) / dir.x);
              } else if (dir.x < -1e-10) {
                distToBoundary = Math.min(distToBoundary, -entity.position.x / dir.x);
              }
              if (dir.y > 1e-10) {
                distToBoundary = Math.min(distToBoundary, (COMBAT_CONFIG.ARENA_SIZE - entity.position.y) / dir.y);
              } else if (dir.y < -1e-10) {
                distToBoundary = Math.min(distToBoundary, -entity.position.y / dir.y);
              }

              // Raycast against all obstacles to compute actual clear distance
              let clearDist = distToBoundary;
              for (const obstacle of obstacles) {
                const hit = VectorMath.intersectRayAABB(entity.position, dir, clearDist, obstacle);
                if (hit !== null) {
                  clearDist = hit.distance;
                }
              }

              if (clearDist > maxClearDist) {
                maxClearDist = clearDist;
                bestDir = dir;
              }
            }

            escapeDirection = bestDir;
            escapeTimer = COMBAT_CONFIG.PHYSICS.ESCAPE_TIMEOUT;
            stuckTimer = 0;
          }
        } else {
          stuckTimer = 0;
        }
      }
    } else {
      // Clear all stuck-tracking state for deactivated, rebooting, or stunned entities
      stuckTimer = 0;
      escapeTimer = undefined;
      escapeDirection = undefined;
    }

    return {
      ...entity,
      stuckTimer,
      escapeTimer,
      escapeDirection
    };
  }

  /**
   * Applies kinematic physics equations, updating acceleration, velocity limiters,
   * boundaries constraints, and orientation.
   * 
   * @param entity The combat entity to update.
   * @param desiredVelocity The unconstrained velocity intended by AI/Gambit scripts.
   * @param finalVelocity The physical final velocity determined by wall steering.
   * @param deltaTime The elapsed simulation time in seconds.
   * @returns A copy of the CombatEntity with updated position, velocity, and rotation.
   */
  public applyKinematics(
    entity: CombatEntity,
    desiredVelocity: Vector2D,
    finalVelocity: Vector2D,
    deltaTime: number
  ): CombatEntity {
    if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') {
      return {
        ...entity,
        velocity: { x: 0, y: 0 }
      };
    }

    // Incorporate structural weight penalty: mass reduces effective acceleration force
    const weightFactor = Math.max(
      0,
      1 - entity.stats.weight / COMBAT_CONFIG.PHYSICS.WEIGHT_SCALE_DIVISOR
    );
    const baseAcceleration = entity.stats.acceleration * weightFactor;

    // Linear interpolation of current velocity towards target steered velocity
    const velocityDifference = VectorMath.sub(finalVelocity, entity.velocity);
    const differenceLength = VectorMath.length(velocityDifference);

    let acceleratedVelocity = { ...entity.velocity };

    if (differenceLength > 0 && entity.state !== 'REBOOTING') {
      const accelerationDirection = VectorMath.normalize(velocityDifference);

      // FPV thrust-vectoring turn-snap (core_mechanics.md Sec 4.1): player drones boost braking
      // and lateral turn acceleration up to 2.2x scaled by weightFactor while heavy builds drift.
      let turnSnapMultiplier = 1.0;
      if (entity.type === 'PLAYER') {
        const currentSpeed = VectorMath.length(entity.velocity);
        if (currentSpeed > 0.01) {
          const velocityUnit = VectorMath.div(entity.velocity, currentSpeed);
          const alignment = VectorMath.dot(velocityUnit, accelerationDirection);
          const turnSnapBlend = VectorMath.clamp(1 - Math.max(0, alignment), 0, 1);
          turnSnapMultiplier =
            1 +
            (COMBAT_CONFIG.PHYSICS.TURN_SNAP_ACCEL_MULT - 1) * turnSnapBlend * weightFactor;
        }
      }

      const effectiveAcceleration = baseAcceleration * turnSnapMultiplier;
      const accelerationStep = effectiveAcceleration * deltaTime;

      // Increment velocity vector by step size clamped to remaining difference
      const addedVelocity = VectorMath.mul(accelerationDirection, Math.min(differenceLength, accelerationStep));
      acceleratedVelocity = VectorMath.add(entity.velocity, addedVelocity);
    } else if (entity.state === 'REBOOTING') {
      acceleratedVelocity = { x: 0, y: 0 };
    }

    // Enforce terminal velocity cap honoring emergency FLEEING (1.20x) and active Gambit speedMult
    const speedCap = resolveEntitySpeedCap(entity);
    const finalClampedVelocity = VectorMath.limit(acceleratedVelocity, speedCap);

    let newX = entity.position.x + finalClampedVelocity.x * deltaTime;
    let newY = entity.position.y + finalClampedVelocity.y * deltaTime;

    // Clamp coordinates to prevent clipping past arena border walls, respecting radius boundaries
    newX = Math.max(entity.radius, Math.min(COMBAT_CONFIG.ARENA_SIZE - entity.radius, newX));
    newY = Math.max(entity.radius, Math.min(COMBAT_CONFIG.ARENA_SIZE - entity.radius, newY));

    // Align rotation with velocity trajectory; preserve target-tracking rotation for SHOOTING enemies
    // so kiting/strafing hostiles keep their 120-degree FOV cone locked on the target.
    const nextRotation =
      entity.type === 'ENEMY' && entity.state === 'SHOOTING'
        ? entity.rotation
        : finalClampedVelocity.x !== 0 || finalClampedVelocity.y !== 0
          ? Math.atan2(finalClampedVelocity.y, finalClampedVelocity.x)
          : desiredVelocity.x !== 0 || desiredVelocity.y !== 0
            ? Math.atan2(desiredVelocity.y, desiredVelocity.x)
            : entity.rotation;

    return {
      ...entity,
      position: { x: newX, y: newY },
      velocity: finalClampedVelocity,
      rotation: nextRotation
    };
  }
}
