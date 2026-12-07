import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AIBehaviorResult,
  BehaviorContext,
  CombatEntity,
  Projectile,
  Vector2D
} from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';

@Injectable({ providedIn: 'root' })
export class BaseAIService {
  private readonly sensorService = inject(SensorService);
  private readonly combatStore = inject(CombatStore);

  /**
   * Calculates default state-machine behavior without mutating the input entity or CombatStore projectiles.
   * Executed when RoutineService does not override movement for the current frame.
   */
  public calculateDefaultBehavior(
    entity: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    const target = context.currentTarget ?? null;

    switch (entity.state) {
      case 'STUNNED':
        return this.handleStunned(entity, context.deltaTime);

      case 'PATROLLING': {
        const patrol = this.handlePatrolling(entity);
        if (target) {
          return {
            ...patrol,
            entity: {
              ...patrol.entity,
              state: entity.type === 'ENEMY' ? 'SHOOTING' : 'PURSUING',
              stateTimer: entity.type === 'ENEMY' ? 0 : patrol.entity.stateTimer
            }
          };
        }
        return patrol;
      }

      case 'SHOOTING':
        if (!target) {
          return {
            entity: { ...entity, state: 'SEARCHING', stateTimer: 0 },
            desiredVelocity: { x: 0, y: 0 }
          };
        }
        return this.handleShooting(entity, target);

      case 'ENGAGING':
        if (!target) {
          return {
            entity: { ...entity, state: 'SEARCHING', stateTimer: 0 },
            desiredVelocity: { x: 0, y: 0 }
          };
        }
        return this.handlePursuing(entity, target, context);

      case 'PURSUING':
        if (!target) {
          return {
            entity: { ...entity, state: 'SEARCHING' },
            desiredVelocity: { x: 0, y: 0 }
          };
        }
        return this.handlePursuing(entity, target, context);

      case 'STRIKING':
        if (!target) {
          return {
            entity: { ...entity, state: 'SEARCHING' },
            desiredVelocity: { x: 0, y: 0 }
          };
        }
        return this.handleStriking(entity, target);

      case 'ORBITING':
        if (!target) {
          return {
            entity: { ...entity, state: 'SEARCHING', postHitExtendedRetreat: false },
            desiredVelocity: { x: 0, y: 0 }
          };
        }
        return this.handleOrbiting(entity, target, context.deltaTime);

      case 'SEARCHING': {
        const search = this.handleSearching(entity, context.deltaTime);
        if (target) {
          return {
            ...search,
            entity: {
              ...search.entity,
              state: entity.type === 'ENEMY' ? 'SHOOTING' : 'PURSUING',
              stateTimer: 0
            }
          };
        }
        return search;
      }

      default:
        return { entity, desiredVelocity: { x: 0, y: 0 } };
    }
  }

  private handlePatrolling(entity: CombatEntity): AIBehaviorResult {
    let waypoint = entity.waypoint;
    if (!waypoint || VectorMath.dist(entity.position, waypoint) < 10) {
      waypoint = {
        x: Math.random() * (COMBAT_CONFIG.ARENA_SIZE - 100) + 50,
        y: Math.random() * (COMBAT_CONFIG.ARENA_SIZE - 100) + 50
      };
    }

    const dir = VectorMath.normalize(VectorMath.sub(waypoint, entity.position));
    return {
      entity: { ...entity, waypoint },
      desiredVelocity: VectorMath.mul(dir, entity.stats.maxSpeed)
    };
  }

  private handlePursuing(
    entity: CombatEntity,
    target: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    const dist = VectorMath.dist(entity.position, target.position);
    const currentSpeed = VectorMath.length(entity.velocity);
    const minStrikeSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;

    const hasLOS = this.sensorService.checkLineOfSight(entity, target.position, context.obstacles);

    if (!hasLOS) {
      const blocker = this.sensorService.getBlockingObstacle(
        entity,
        target.position,
        context.obstacles
      );
      if (blocker) {
        const corners = VectorMath.getAABBCorners(blocker);
        const safetyMargin = entity.radius + 15;

        let bestCorner: Vector2D | null = null;
        let minTotalDist = Infinity;

        for (const corner of corners) {
          const centerX = blocker.x + blocker.width / 2;
          const centerY = blocker.y + blocker.height / 2;
          const offsetDir = VectorMath.normalize({ x: corner.x - centerX, y: corner.y - centerY });
          const safePoint = VectorMath.add(corner, VectorMath.mul(offsetDir, safetyMargin));

          if (this.sensorService.checkLineOfSight(entity, safePoint, context.obstacles)) {
            const d1 = VectorMath.dist(entity.position, safePoint);
            const d2 = VectorMath.dist(safePoint, target.position);
            if (d1 + d2 < minTotalDist) {
              minTotalDist = d1 + d2;
              bestCorner = safePoint;
            }
          }
        }

        if (bestCorner) {
          const dir = VectorMath.normalize(VectorMath.sub(bestCorner, entity.position));
          return {
            entity,
            desiredVelocity: VectorMath.mul(dir, entity.stats.maxSpeed)
          };
        }
      }
    }

    let nextState = entity.state;
    let nextStateTimer = entity.stateTimer;

    if (dist <= COMBAT_CONFIG.RANGES.MELEE_RANGE_BASE && currentSpeed >= minStrikeSpeed && hasLOS) {
      nextState = 'STRIKING';
      nextStateTimer = 0;
    } else if (
      entity.type === 'PLAYER' &&
      dist <= COMBAT_CONFIG.RANGES.MELEE_RANGE_BASE &&
      currentSpeed < minStrikeSpeed
    ) {
      // Force retreat if stuck in melee range without strike momentum
      nextState = 'ORBITING';
      nextStateTimer = 0;
    }

    const dir = VectorMath.normalize(VectorMath.sub(target.position, entity.position));
    return {
      entity: { ...entity, state: nextState, stateTimer: nextStateTimer },
      desiredVelocity: VectorMath.mul(dir, entity.stats.maxSpeed)
    };
  }

  private handleStriking(entity: CombatEntity, target: CombatEntity): AIBehaviorResult {
    const dir = VectorMath.normalize(VectorMath.sub(target.position, entity.position));
    let nextEntity = entity;

    if (
      entity.type === 'PLAYER' &&
      VectorMath.dist(entity.position, target.position) < COMBAT_CONFIG.RANGES.STRIKE_HIT_THRESHOLD
    ) {
      nextEntity = {
        ...entity,
        state: 'ORBITING',
        stateTimer: 0
      };
    }

    return {
      entity: nextEntity,
      desiredVelocity: VectorMath.mul(dir, entity.stats.maxSpeed * 1.5)
    };
  }

  private handleOrbiting(
    entity: CombatEntity,
    target: CombatEntity,
    dt: number
  ): AIBehaviorResult {
    const nextStateTimer = entity.stateTimer + dt;
    const toTarget = VectorMath.sub(target.position, entity.position);
    const dist = VectorMath.length(toTarget);

    const retreatDistance = entity.postHitExtendedRetreat
      ? COMBAT_CONFIG.RANGES.EXTENDED_RETREAT_DISTANCE
      : COMBAT_CONFIG.RANGES.RETREAT_DISTANCE;
    const retreatDuration = entity.postHitExtendedRetreat
      ? COMBAT_CONFIG.AI_TIMINGS.EXTENDED_RETREAT_DURATION
      : COMBAT_CONFIG.AI_TIMINGS.RETREAT_DURATION;

    if (dist >= retreatDistance || nextStateTimer >= retreatDuration) {
      return {
        entity: {
          ...entity,
          state: 'PURSUING',
          stateTimer: 0,
          postHitExtendedRetreat: false
        },
        desiredVelocity: { x: 0, y: 0 }
      };
    }

    const retreatDir = VectorMath.normalize(VectorMath.neg(toTarget));
    return {
      entity: { ...entity, stateTimer: nextStateTimer },
      desiredVelocity: VectorMath.mul(retreatDir, entity.stats.maxSpeed)
    };
  }

  private handleShooting(entity: CombatEntity, target: CombatEntity): AIBehaviorResult {
    const toTarget = VectorMath.sub(target.position, entity.position);
    const nextRotation = Math.atan2(toTarget.y, toTarget.x);

    const cooldown =
      entity.archetype === 'EMP_WARDEN'
        ? entity.stats.pulseCooldownSeconds ?? 4.0
        : entity.stats.fireCooldownSeconds ?? COMBAT_CONFIG.AI_TIMINGS.FIRE_RATE;

    let pulseTriggered = entity.pulseTriggered;
    let retaliationTimer = entity.retaliationTimer;
    let spawnedProjectiles: Projectile[] | undefined;

    if (retaliationTimer >= cooldown) {
      if (entity.archetype === 'EMP_WARDEN') {
        pulseTriggered = true;
        retaliationTimer = 0;
        this.combatStore.addLog(
          `[COMBAT] [HOSTILE] ${entity.name} initiated EMP_PULSE sequence.`
        );
      } else {
        const direction = VectorMath.normalize(toTarget);
        const velocity = VectorMath.mul(direction, COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED);

        const newProjectile: Projectile = {
          id: `proj-${crypto.randomUUID()}`,
          position: { ...entity.position },
          velocity,
          damage: entity.stats.baseDamage,
          damageType: entity.stats.damageType,
          sourceId: entity.id,
          targetId: target.id,
          radius: COMBAT_CONFIG.PHYSICS.PROJECTILE_RADIUS
        };

        spawnedProjectiles = [newProjectile];
        retaliationTimer = 0;

        this.combatStore.addLog(
          `[COMBAT] [HOSTILE] ${entity.name} fired ${entity.stats.damageType} projectile at ${target.name}.`
        );
      }
    }

    return {
      entity: {
        ...entity,
        rotation: nextRotation,
        pulseTriggered,
        retaliationTimer
      },
      desiredVelocity: { x: 0, y: 0 },
      spawnedProjectiles
    };
  }

  private handleStunned(entity: CombatEntity, dt: number): AIBehaviorResult {
    const nextStateTimer = entity.stateTimer + dt;

    if (nextStateTimer >= COMBAT_CONFIG.PHYSICS.STUN_DURATION) {
      this.combatStore.addLog(
        `[SYSTEM] ${entity.name} REBOOT_SEQUENCE_COMPLETE. AI restored. EMP_GROUNDING_ACTIVE.`
      );
      return {
        entity: {
          ...entity,
          state: 'PATROLLING',
          stateTimer: 0,
          empGroundingTimer: COMBAT_CONFIG.PHYSICS.EMP_GROUNDING_DURATION
        },
        desiredVelocity: { x: 0, y: 0 }
      };
    }

    return {
      entity: { ...entity, stateTimer: nextStateTimer },
      desiredVelocity: { x: 0, y: 0 }
    };
  }

  private handleSearching(entity: CombatEntity, dt: number): AIBehaviorResult {
    const nextStateTimer = entity.stateTimer + dt;

    if (!entity.lastSeenPos) {
      return {
        entity: { ...entity, state: 'PATROLLING' },
        desiredVelocity: { x: 0, y: 0 }
      };
    }

    const distToLastSeen = VectorMath.dist(entity.position, entity.lastSeenPos);

    if (distToLastSeen > 5) {
      if (nextStateTimer < COMBAT_CONFIG.AI_TIMINGS.SEARCH_TOTAL_TIME) {
        const dir = VectorMath.normalize(VectorMath.sub(entity.lastSeenPos, entity.position));
        return {
          entity: { ...entity, stateTimer: nextStateTimer },
          desiredVelocity: VectorMath.mul(dir, entity.stats.maxSpeed)
        };
      }

      return {
        entity: {
          ...entity,
          state: 'PATROLLING',
          stateTimer: 0,
          lastSeenPos: undefined
        },
        desiredVelocity: { x: 0, y: 0 }
      };
    }

    if (nextStateTimer < COMBAT_CONFIG.AI_TIMINGS.SEARCH_TOTAL_TIME) {
      const nextRotation =
        entity.rotation + ((Math.PI * 2) / COMBAT_CONFIG.AI_TIMINGS.SEARCH_SCAN_TIME) * dt;
      return {
        entity: { ...entity, stateTimer: nextStateTimer, rotation: nextRotation },
        desiredVelocity: { x: 0, y: 0 }
      };
    }

    return {
      entity: {
        ...entity,
        state: 'PATROLLING',
        stateTimer: 0,
        lastSeenPos: undefined
      },
      desiredVelocity: { x: 0, y: 0 }
    };
  }
}
