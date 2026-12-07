import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AIBehaviorResult,
  BehaviorContext,
  CombatEntity,
  Projectile,
  Vector2D
} from '../models/combat-model';
import { findCornerWaypoint } from '../utils/navigation.utils';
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
    const baseResult = this.evaluateStateMachine(entity, context);

    if (
      (baseResult.entity.chaosTimer || 0) > 0 &&
      baseResult.entity.state !== 'STUNNED' &&
      baseResult.entity.state !== 'REBOOTING' &&
      baseResult.entity.state !== 'FLEEING' &&
      baseResult.entity.state !== 'WITHDRAWN'
    ) {
      return this.applyChaosJitter(baseResult, context.timeElapsed || 0);
    }

    return baseResult;
  }

  private evaluateStateMachine(
    entity: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    const target = context.currentTarget ?? null;

    switch (entity.state) {
      case 'WITHDRAWN':
        return { entity, desiredVelocity: { x: 0, y: 0 } };

      case 'FLEEING':
        return this.handleFleeing(entity, context);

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
        const bestCorner = findCornerWaypoint(entity, target.position, blocker, (origin, point) =>
          this.sensorService.checkLineOfSight(origin, point, context.obstacles)
        );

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
          sourceType: entity.type,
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

  /**
   * Steers a FLEEING drone directly away from the living enemy centroid at 1.20x speed
   * toward the arena boundary; cancels FLEEING if fewer than 2 active drones remain.
   */
  private handleFleeing(entity: CombatEntity, context: BehaviorContext): AIBehaviorResult {
    const activePlayers = (context.entities || []).filter(
      (candidate) =>
        candidate.type === 'PLAYER' && candidate.stats.hp > 0 && candidate.state !== 'WITHDRAWN'
    ).length;

    if (activePlayers < 2) {
      return {
        entity: { ...entity, state: 'PATROLLING', stateTimer: 0 },
        desiredVelocity: { x: 0, y: 0 }
      };
    }

    const livingEnemies = (context.entities || []).filter(
      (candidate) => candidate.type === 'ENEMY' && candidate.stats.hp > 0
    );

    let centroid: Vector2D = { x: COMBAT_CONFIG.ARENA_SIZE / 2, y: COMBAT_CONFIG.ARENA_SIZE / 2 };
    if (livingEnemies.length > 0) {
      const sum = livingEnemies.reduce(
        (acc, enemy) => ({ x: acc.x + enemy.position.x, y: acc.y + enemy.position.y }),
        { x: 0, y: 0 }
      );
      centroid = { x: sum.x / livingEnemies.length, y: sum.y / livingEnemies.length };
    }

    const awayVector = VectorMath.sub(entity.position, centroid);
    let awayDir = VectorMath.length(awayVector) > 0.01 ? VectorMath.normalize(awayVector) : null;

    if (!awayDir) {
      const corners: Vector2D[] = [
        { x: 0, y: 0 },
        { x: COMBAT_CONFIG.ARENA_SIZE, y: 0 },
        { x: 0, y: COMBAT_CONFIG.ARENA_SIZE },
        { x: COMBAT_CONFIG.ARENA_SIZE, y: COMBAT_CONFIG.ARENA_SIZE }
      ];
      corners.sort(
        (a, b) => VectorMath.dist(entity.position, b) - VectorMath.dist(entity.position, a)
      );
      awayDir = VectorMath.normalize(VectorMath.sub(corners[0], entity.position));
    }

    return {
      entity,
      desiredVelocity: VectorMath.mul(
        awayDir,
        entity.stats.maxSpeed * COMBAT_CONFIG.SWARM.FLEE_SPEED_MULT
      )
    };
  }

  private applyChaosJitter(result: AIBehaviorResult, timeElapsed: number): AIBehaviorResult {
    const speed = VectorMath.length(result.desiredVelocity);
    if (speed <= 0.01) return result;

    const jitterAngle =
      (Math.sin(timeElapsed * 17 + result.entity.position.x * 0.05) + (Math.random() - 0.5)) * 0.6;
    const baseAngle = Math.atan2(result.desiredVelocity.y, result.desiredVelocity.x);
    const nextAngle = baseAngle + jitterAngle;

    return {
      ...result,
      desiredVelocity: {
        x: Math.cos(nextAngle) * speed,
        y: Math.sin(nextAngle) * speed
      }
    };
  }
}
