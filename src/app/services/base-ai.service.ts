import { createCombatIdToken } from '../utils/combat-id.utils';
import { CombatRandomService } from './combat-random.service';
import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AIBehaviorResult,
  BehaviorContext,
  CombatEntity,
  EnemyArchetype,
  Projectile,
  Vector2D
} from '../models/combat-model';
import {
  calculatePredictiveAimDirection,
  clampToArena,
  findCornerWaypoint,
  findCoverLaneCorner,
  getEntityHandedness,
  getEntityPhaseIndex,
  resolveCorneredBreakout
} from '../utils/navigation.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';

@Injectable({ providedIn: 'root' })
export class BaseAIService {
  private readonly sensorService = inject(SensorService);
  private readonly combatStore = inject(CombatStore);
  private readonly combatRandom = inject(CombatRandomService);

  /**
   * Calculates default state-machine behavior without mutating the input entity or CombatStore projectiles.
   * Executed when RoutineService does not override movement for the current frame.
   */
  public calculateDefaultBehavior(
    entity: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    let baseResult = this.evaluateStateMachine(entity, context);

    // Patrol watchdog trackers describe one uninterrupted patrol leg. Drop them when the unit leaves PATROLLING,
    // otherwise a stale best distance from before a chase makes the next leg look stalled after 3s (Sec 8.4).
    if (
      baseResult.entity.state !== 'PATROLLING' &&
      (baseResult.entity.patrolBestDistance !== undefined || baseResult.entity.patrolStallTimer !== undefined)
    ) {
      baseResult = {
        ...baseResult,
        entity: { ...baseResult.entity, patrolBestDistance: undefined, patrolStallTimer: undefined }
      };
    }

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
        const patrol = this.handlePatrolling(entity, context);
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
        return this.handleShooting(entity, target, context);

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
        return this.handleOrbiting(entity, target, context);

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

  /**
   * Drives deterministic center-biased 5-point star patrol sweeps so idle units
   * scan central lanes instead of hugging corners or using unseeded RNG.
   */
  private handlePatrolling(entity: CombatEntity, context: BehaviorContext): AIBehaviorResult {
    const cfg = COMBAT_CONFIG.BASE_AI_MOVEMENT;
    const obstacles = context.obstacles ?? [];
    const handedness = getEntityHandedness(entity.id);
    const slots = cfg.PATROL_WAYPOINT_SLOTS;
    const center: Vector2D = {
      x: COMBAT_CONFIG.ARENA_SIZE / 2,
      y: COMBAT_CONFIG.ARENA_SIZE / 2
    };

    const getSlotWaypoint = (slotIndex: number): Vector2D => {
      const normalizedSlot = ((slotIndex % slots) + slots) % slots;
      const angle = (normalizedSlot * Math.PI * 2) / slots - Math.PI / 2;
      return clampToArena(
        {
          x: center.x + Math.cos(angle) * cfg.PATROL_SWEEP_RADIUS,
          y: center.y + Math.sin(angle) * cfg.PATROL_SWEEP_RADIUS
        },
        entity.radius + 10
      );
    };

    const isClearPoint = (point: Vector2D): boolean => {
      const pad = entity.radius + 10;
      return obstacles.every(
        (obs) =>
          point.x < obs.x - pad ||
          point.x > obs.x + obs.width + pad ||
          point.y < obs.y - pad ||
          point.y > obs.y + obs.height + pad
      );
    };

    let waypoint = entity.waypoint;

    // Progress watchdog: a drone can keep moving yet never close on its waypoint (for example two squadmates
    // whose waypoints lie across each other under cover, where ally separation and obstacle danger cancel out).
    // The speed-based stuck escape never fires then, so patrol would repeat forever. Track the best distance
    // and treat a stalled waypoint like an arrival so the unit advances to its next slot.
    let patrolBestDistance = entity.patrolBestDistance ?? Infinity;
    let patrolStallTimer = entity.patrolStallTimer ?? 0;
    if (waypoint) {
      const distanceToWaypoint = VectorMath.dist(entity.position, waypoint);
      if (distanceToWaypoint < patrolBestDistance - cfg.PATROL_PROGRESS_MIN_GAIN) {
        patrolBestDistance = distanceToWaypoint;
        patrolStallTimer = 0;
      } else {
        // Guard: a non-finite deltaTime would poison the timer with NaN and disable the watchdog for good.
        patrolStallTimer += Number.isFinite(context.deltaTime) ? context.deltaTime : 0;
      }
    }
    const patrolStalled = patrolStallTimer >= cfg.PATROL_STALL_TIMEOUT;

    if (!waypoint || patrolStalled || VectorMath.dist(entity.position, waypoint) < cfg.PATROL_ARRIVAL_RADIUS) {
      patrolBestDistance = Infinity;
      patrolStallTimer = 0;
      let baseSlot = getEntityPhaseIndex(entity.id, slots);
      if (waypoint) {
        let bestSlotDist = Infinity;
        for (let s = 0; s < slots; s++) {
          const d = VectorMath.dist(waypoint, getSlotWaypoint(s));
          if (d < bestSlotDist) {
            bestSlotDist = d;
            baseSlot = s;
          }
        }
        baseSlot = baseSlot + handedness * cfg.PATROL_STEP_SLOTS;
      }

      let chosen: Vector2D = center;
      for (let attempt = 0; attempt < slots; attempt++) {
        const candidate = getSlotWaypoint(baseSlot + attempt * handedness * cfg.PATROL_STEP_SLOTS);
        if (isClearPoint(candidate)) {
          chosen = candidate;
          break;
        }
      }
      waypoint = chosen;
    }

    const patrolEntity: CombatEntity = { ...entity, waypoint, patrolBestDistance, patrolStallTimer };
    if (entity.stats.maxSpeed <= 0) {
      return { entity: patrolEntity, desiredVelocity: { x: 0, y: 0 } };
    }

    const dir = VectorMath.normalize(VectorMath.sub(waypoint, entity.position));
    return {
      entity: patrolEntity,
      desiredVelocity: VectorMath.mul(dir, entity.stats.maxSpeed)
    };
  }

  /**
   * Steers toward the active target using curved flanking approaches at long range
   * that straighten into direct strike lines inside melee approach distance.
   */
  private handlePursuing(
    entity: CombatEntity,
    target: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    const obstacles = context.obstacles ?? [];
    const dist = VectorMath.dist(entity.position, target.position);
    const currentSpeed = VectorMath.length(entity.velocity);
    const minStrikeSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;

    const hasLOS = this.sensorService.checkLineOfSight(entity, target.position, obstacles);

    if (!hasLOS) {
      const blocker = this.sensorService.getBlockingObstacle(entity, target.position, obstacles);
      if (blocker) {
        const bestCorner = findCornerWaypoint(entity, target.position, blocker, (origin, point) =>
          this.sensorService.checkLineOfSight(origin, point, obstacles)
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
    const meleeRange = entity.radius + target.radius + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER;

    if (
      dist <= meleeRange &&
      currentSpeed >= minStrikeSpeed &&
      hasLOS &&
      (entity.strikeCooldown || 0) <= 0
    ) {
      nextState = 'STRIKING';
      nextStateTimer = 0;
    } else if (
      entity.type === 'PLAYER' &&
      dist <= meleeRange &&
      currentSpeed < minStrikeSpeed
    ) {
      // Force outward/tangential retreat immediately when close without strike momentum
      // so the drone never steers straight into the target on a low-speed ORBITING handoff.
      const cfg = COMBAT_CONFIG.BASE_AI_MOVEMENT;
      const handedness = getEntityHandedness(entity.id);
      const outwardDir =
        dist > 1e-6
          ? VectorMath.normalize(VectorMath.sub(entity.position, target.position))
          : { x: handedness, y: 0 };
      const tangentDir = { x: -outwardDir.y * handedness, y: outwardDir.x * handedness };
      const retreatDir = VectorMath.normalize(
        VectorMath.add(
          VectorMath.mul(outwardDir, cfg.ORBIT_OUTWARD_START),
          VectorMath.mul(tangentDir, cfg.ORBIT_TANGENT_WEIGHT)
        )
      );

      return {
        entity: { ...entity, state: 'ORBITING', stateTimer: 0 },
        desiredVelocity: VectorMath.mul(retreatDir, entity.stats.maxSpeed)
      };
    }

    const directDir =
      dist > 1e-6
        ? VectorMath.normalize(VectorMath.sub(target.position, entity.position))
        : currentSpeed > 1e-3
          ? VectorMath.div(entity.velocity, currentSpeed)
          : { x: getEntityHandedness(entity.id), y: 0 };
    let desiredDir = directDir;

    if (entity.type === 'PLAYER' && hasLOS && dist > 1) {
      const cfg = COMBAT_CONFIG.BASE_AI_MOVEMENT;
      const curveFactor =
        VectorMath.clamp(
          (dist - cfg.PURSUIT_STRAIGHTEN_DISTANCE) /
            Math.max(1, cfg.PURSUIT_CURVE_FULL_DISTANCE - cfg.PURSUIT_STRAIGHTEN_DISTANCE),
          0,
          1
        ) * cfg.PURSUIT_CURVE_MAX_BLEND;

      if (curveFactor > 0) {
        const perp = { x: -directDir.y, y: directDir.x };
        let side: number = getEntityHandedness(entity.id);
        if (currentSpeed > 1e-3) {
          const velUnit = VectorMath.div(entity.velocity, currentSpeed);
          const tangDot = VectorMath.dot(velUnit, perp);
          if (Math.abs(tangDot) > cfg.PURSUIT_TANGENT_LOCK_THRESHOLD) {
            side = tangDot >= 0 ? 1 : -1;
          }
        }
        desiredDir = VectorMath.normalize(
          VectorMath.add(directDir, VectorMath.mul(perp, side * curveFactor))
        );
      }
    }

    return {
      entity: { ...entity, state: nextState, stateTimer: nextStateTimer },
      desiredVelocity: VectorMath.mul(desiredDir, entity.stats.maxSpeed)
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

  /**
   * Executes a tight high-G whip-turn orbit arc (~0.45s standard / ~0.65s Hit & Run) that bends
   * back inward near completion and hands off directly into PURSUING with zero (0,0) halt frames.
   */
  private handleOrbiting(
    entity: CombatEntity,
    target: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    const cfg = COMBAT_CONFIG.BASE_AI_MOVEMENT;
    const nextStateTimer = entity.stateTimer + context.deltaTime;
    const toTarget = VectorMath.sub(target.position, entity.position);
    const dist = VectorMath.length(toTarget);

    const retreatDistance = entity.postHitExtendedRetreat
      ? COMBAT_CONFIG.RANGES.EXTENDED_RETREAT_DISTANCE
      : COMBAT_CONFIG.RANGES.RETREAT_DISTANCE;
    const retreatDuration = entity.postHitExtendedRetreat
      ? COMBAT_CONFIG.AI_TIMINGS.EXTENDED_RETREAT_DURATION
      : COMBAT_CONFIG.AI_TIMINGS.RETREAT_DURATION;

    if (dist >= retreatDistance || nextStateTimer >= retreatDuration) {
      const transitionedEntity: CombatEntity = {
        ...entity,
        state: 'PURSUING',
        stateTimer: 0,
        postHitExtendedRetreat: false
      };
      return this.handlePursuing(transitionedEntity, target, context);
    }

    const outwardDir =
      dist > 1e-6
        ? VectorMath.normalize(VectorMath.neg(toTarget))
        : { x: Math.cos(entity.rotation), y: Math.sin(entity.rotation) };
    const perp = { x: -outwardDir.y, y: outwardDir.x };

    const currentSpeed = VectorMath.length(entity.velocity);
    let side: number = getEntityHandedness(entity.id);
    if (currentSpeed > 1e-3) {
      const velUnit = VectorMath.div(entity.velocity, currentSpeed);
      const tangDot = VectorMath.dot(velUnit, perp);
      if (Math.abs(tangDot) > cfg.PURSUIT_TANGENT_LOCK_THRESHOLD) {
        side = tangDot >= 0 ? 1 : -1;
      }
    }

    const progress = VectorMath.clamp(nextStateTimer / Math.max(0.01, retreatDuration), 0, 1);
    const outwardWeight = VectorMath.lerp(cfg.ORBIT_OUTWARD_START, cfg.ORBIT_OUTWARD_END, progress);
    const orbitDir = VectorMath.normalize(
      VectorMath.add(
        VectorMath.mul(outwardDir, outwardWeight),
        VectorMath.mul(perp, side * cfg.ORBIT_TANGENT_WEIGHT)
      )
    );

    return {
      entity: { ...entity, stateTimer: nextStateTimer },
      desiredVelocity: VectorMath.mul(orbitDir, entity.stats.maxSpeed)
    };
  }

  /**
   * Coordinates Zenith archetype movement, turret-tracked target facing, EMP pulse range
   * gating, and tier-scaled predictive lead-aim projectile firing.
   */
  private handleShooting(
    entity: CombatEntity,
    target: CombatEntity,
    context: BehaviorContext
  ): AIBehaviorResult {
    const toTarget = VectorMath.sub(target.position, entity.position);
    const dist = VectorMath.length(toTarget);
    const nextRotation = Math.atan2(toTarget.y, toTarget.x);
    const archetype: EnemyArchetype = entity.archetype ?? 'GUARDIAN_UNIT';

    const cooldown =
      archetype === 'EMP_WARDEN'
        ? entity.stats.pulseCooldownSeconds ?? 4.0
        : archetype === 'STALKER'
          ? COMBAT_CONFIG.ARCHETYPE_AI.STALKER.clawCooldownSeconds
          : entity.stats.fireCooldownSeconds ?? COMBAT_CONFIG.AI_TIMINGS.FIRE_RATE;

    // Cornered Breakout (Sec 8.15.4): archetype headings ignore walls, so correct a heading
    // that points into a corner before steering pins the hostile against it.
    const breakout = resolveCorneredBreakout(
      entity,
      this.calculateArchetypeMovement(entity, target, context, archetype),
      target.position,
      context.obstacles ?? [],
      context.timeElapsed ?? 0
    );
    const desiredVelocity = breakout.desiredVelocity;

    let pulseTriggered = entity.pulseTriggered;
    let retaliationTimer = entity.retaliationTimer;
    let spawnedProjectiles: Projectile[] | undefined;
    let clawTargetId: string | undefined;

    if (retaliationTimer >= cooldown) {
      if (archetype === 'EMP_WARDEN') {
        const aoeRadius =
          entity.stats.aoeRadius ?? COMBAT_CONFIG.ARCHETYPE_AI.EMP_WARDEN.defaultAoeRadius;
        const hasTargetInPulseRange =
          dist <= aoeRadius ||
          (context.entities ?? []).some(
            (candidate) =>
              candidate.type === 'PLAYER' &&
              candidate.stats.hp > 0 &&
              candidate.state !== 'WITHDRAWN' &&
              VectorMath.dist(entity.position, candidate.position) <= aoeRadius
          );

        if (hasTargetInPulseRange) {
          pulseTriggered = true;
          retaliationTimer = 0;
          this.combatStore.addLog(
            `[COMBAT] [HOSTILE] ${entity.name} initiated EMP_PULSE sequence.`
          );
        }
      } else if (archetype === 'STALKER') {
        // Melee hunter: no projectile. A claw is marked when in reach and resolved in Phase 2c.
        const clawCfg = COMBAT_CONFIG.ARCHETYPE_AI.STALKER;
        if (dist <= clawCfg.clawRange) {
          clawTargetId = target.id;
          retaliationTimer = 0;
        }
      } else {
        const leadAimRatio =
          entity.stats.leadAimRatio ?? COMBAT_CONFIG.TIER_SCALING['Tier I (Low)'].leadAimRatio;
        const direction = calculatePredictiveAimDirection(
          entity.position,
          target.position,
          target.velocity,
          COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED,
          leadAimRatio,
          COMBAT_CONFIG.PHYSICS.LEAD_AIM_MAX_SECONDS
        );
        const velocity = VectorMath.mul(direction, COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED);

        const newProjectile: Projectile = {
          id: `proj-${createCombatIdToken()}`,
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

    const arcLash =
      archetype === 'EMP_WARDEN' ? this.resolveArcLashReadiness(entity, context) : null;

    return {
      entity: {
        ...entity,
        rotation: nextRotation,
        pulseTriggered,
        retaliationTimer,
        clawTargetId,
        corneredBreakoutUntil: breakout.corneredBreakoutUntil,
        corneredBreakoutSign: breakout.corneredBreakoutSign,
        ...(arcLash ?? {})
      },
      desiredVelocity,
      spawnedProjectiles
    };
  }

  /**
   * Arc Lash cadence follows the tier fire rate shared by every Zenith ranged unit (core_mechanics
   * 6.3), so a Tier I Warden stays beatable for a starter kit while Tier IV lashes four times as often.
   */
  public getArcLashCooldownSeconds(entity: CombatEntity): number {
    return entity.stats.fireCooldownSeconds ?? COMBAT_CONFIG.AI_TIMINGS.FIRE_RATE;
  }

  /**
   * Picks the EMP Warden's Arc Lash target once the lash cooldown has elapsed (core_mechanics 8.14.1).
   * The lash only marks the target here; damage resolves in the engine's Phase 2 after AoE pulses,
   * so a pulse and a lash on the same tick hit a freshly stunned drone. When no drone is in range
   * with clear LOS the timer keeps counting, so the lash fires the moment one steps in.
   */
  private resolveArcLashReadiness(
    entity: CombatEntity,
    context: BehaviorContext
  ): Pick<CombatEntity, 'arcLashTimer' | 'arcLashTargetId'> | null {
    const cfg = COMBAT_CONFIG.ARCHETYPE_AI.EMP_WARDEN;
    if ((entity.arcLashTimer ?? 0) < this.getArcLashCooldownSeconds(entity)) {
      return null;
    }

    let nearestTarget: CombatEntity | null = null;
    let nearestDistance = Infinity;
    for (const candidate of context.entities ?? []) {
      if (
        candidate.type !== 'PLAYER' ||
        candidate.stats.hp <= 0 ||
        candidate.state === 'WITHDRAWN'
      ) {
        continue;
      }
      const candidateDistance = VectorMath.dist(entity.position, candidate.position);
      if (candidateDistance > cfg.arcLashRange || candidateDistance >= nearestDistance) {
        continue;
      }
      if (!this.sensorService.checkLineOfSight(entity, candidate.position, context.obstacles ?? [])) {
        continue;
      }
      nearestTarget = candidate;
      nearestDistance = candidateDistance;
    }

    if (!nearestTarget) {
      return null;
    }
    return { arcLashTimer: 0, arcLashTargetId: nearestTarget.id };
  }

  /**
   * Computes tactical movement velocity for each Zenith archetype role while shooting.
   */
  private calculateArchetypeMovement(
    entity: CombatEntity,
    target: CombatEntity,
    context: BehaviorContext,
    archetype: EnemyArchetype
  ): Vector2D {
    if (entity.stats.maxSpeed <= 0) {
      return { x: 0, y: 0 };
    }

    const toTarget = VectorMath.sub(target.position, entity.position);
    const dist = VectorMath.length(toTarget);
    const toTargetDir =
      dist > 1e-6
        ? VectorMath.div(toTarget, dist)
        : { x: Math.cos(entity.rotation), y: Math.sin(entity.rotation) };
    const tangentDir = { x: -toTargetDir.y, y: toTargetDir.x };
    const handedness = getEntityHandedness(entity.id);
    const timeElapsed = context.timeElapsed ?? 0;

    switch (archetype) {
      case 'SCYTHE_DRONE': {
        const cfg = COMBAT_CONFIG.ARCHETYPE_AI.SCYTHE_DRONE;
        const flipSign = Math.floor(timeElapsed / cfg.strafeFlipPeriod) % 2 === 0 ? 1 : -1;
        const strafeSign = handedness * flipSign;

        if (dist < cfg.preferredRangeMin) {
          const dir = VectorMath.normalize(
            VectorMath.add(
              VectorMath.mul(VectorMath.neg(toTargetDir), cfg.kiteRadialWeight),
              VectorMath.mul(tangentDir, strafeSign * cfg.kiteTangentWeight)
            )
          );
          return VectorMath.mul(dir, entity.stats.maxSpeed * cfg.kiteSpeedMult);
        }

        if (dist > cfg.preferredRangeMax) {
          const dir = VectorMath.normalize(
            VectorMath.add(
              VectorMath.mul(toTargetDir, cfg.advanceRadialWeight),
              VectorMath.mul(tangentDir, strafeSign * cfg.advanceTangentWeight)
            )
          );
          return VectorMath.mul(dir, entity.stats.maxSpeed * cfg.advanceSpeedMult);
        }

        return VectorMath.mul(
          tangentDir,
          strafeSign * entity.stats.maxSpeed * cfg.strafeSpeedMult
        );
      }

      case 'GUARDIAN_UNIT': {
        const cfg = COMBAT_CONFIG.ARCHETYPE_AI.GUARDIAN_UNIT;
        const obstacles = context.obstacles ?? [];
        const flipSign = Math.floor(timeElapsed / cfg.strafeFlipPeriod) % 2 === 0 ? 1 : -1;
        const strafeSign = handedness * flipSign;

        let radialAdjust = 0;
        if (dist < cfg.preferredRangeMin) radialAdjust = -cfg.radialAdjustWeight;
        else if (dist > cfg.preferredRangeMax) radialAdjust = cfg.radialAdjustWeight;

        let moveVec = VectorMath.add(
          VectorMath.mul(tangentDir, strafeSign),
          VectorMath.mul(toTargetDir, radialAdjust)
        );

        const coverCorner = findCoverLaneCorner(entity, target, obstacles, (origin, point) =>
          this.sensorService.checkLineOfSight(origin, point, obstacles)
        );
        if (coverCorner && VectorMath.dist(entity.position, coverCorner) > cfg.coverAnchorMinDist) {
          const toCorner = VectorMath.normalize(VectorMath.sub(coverCorner, entity.position));
          moveVec = VectorMath.add(moveVec, VectorMath.mul(toCorner, cfg.coverAnchorWeight));
        }

        const dir = VectorMath.normalize(moveVec);
        return VectorMath.mul(dir, entity.stats.maxSpeed * cfg.strafeSpeedMult);
      }

      case 'PHALANX_TANK': {
        const cfg = COMBAT_CONFIG.ARCHETYPE_AI.PHALANX_TANK;
        const allies = (context.entities ?? []).filter(
          (candidate) =>
            candidate.id !== entity.id &&
            candidate.type === 'ENEMY' &&
            candidate.stats.hp > 0 &&
            candidate.archetype !== 'PHALANX_TANK'
        );

        if (allies.length > 0) {
          const sum = allies.reduce(
            (acc, ally) => ({ x: acc.x + ally.position.x, y: acc.y + ally.position.y }),
            { x: 0, y: 0 }
          );
          const allyCentroid = { x: sum.x / allies.length, y: sum.y / allies.length };
          const centroidToTarget = VectorMath.sub(target.position, allyCentroid);
          const centroidDist = VectorMath.length(centroidToTarget);
          const screenDir =
            centroidDist > 1e-6 ? VectorMath.div(centroidToTarget, centroidDist) : toTargetDir;
          const offset = Math.min(cfg.screenOffsetDistance, centroidDist * cfg.screenMaxFraction);
          const screenPoint = clampToArena(
            VectorMath.add(allyCentroid, VectorMath.mul(screenDir, offset)),
            entity.radius + 10
          );

          if (VectorMath.dist(entity.position, screenPoint) > cfg.screenStationTolerance) {
            const toStation = VectorMath.normalize(VectorMath.sub(screenPoint, entity.position));
            return VectorMath.mul(toStation, entity.stats.maxSpeed * cfg.screenSpeedMult);
          }
          return VectorMath.mul(
            tangentDir,
            handedness * entity.stats.maxSpeed * cfg.holdSwaySpeedMult
          );
        }

        if (dist > cfg.preferredRangeMax) {
          return VectorMath.mul(toTargetDir, entity.stats.maxSpeed * cfg.advanceSpeedMult);
        }
        if (dist < cfg.preferredRangeMin) {
          return VectorMath.mul(VectorMath.neg(toTargetDir), entity.stats.maxSpeed * cfg.advanceSpeedMult);
        }
        return VectorMath.mul(
          tangentDir,
          handedness * entity.stats.maxSpeed * cfg.soloStrafeSpeedMult
        );
      }

      case 'STALKER': {
        // Charges its locked target head-on; the lock (not a range band) is what makes it dangerous.
        return VectorMath.mul(toTargetDir, entity.stats.maxSpeed);
      }

      case 'CARRIER': {
        const cfg = COMBAT_CONFIG.ARCHETYPE_AI.CARRIER;
        if (dist < cfg.holdRangeMin) {
          return VectorMath.mul(VectorMath.neg(toTargetDir), entity.stats.maxSpeed * cfg.retreatSpeedMult);
        }
        if (dist > cfg.holdRangeMax) {
          return VectorMath.mul(toTargetDir, entity.stats.maxSpeed * cfg.advanceSpeedMult);
        }
        return VectorMath.mul(tangentDir, handedness * entity.stats.maxSpeed * cfg.holdSwaySpeedMult);
      }

      case 'EMP_WARDEN': {
        const cfg = COMBAT_CONFIG.ARCHETYPE_AI.EMP_WARDEN;
        const pulseCooldown = entity.stats.pulseCooldownSeconds ?? 4.0;
        const timeUntilPulse = Math.max(0, pulseCooldown - (entity.retaliationTimer || 0));
        const isCharging = timeUntilPulse <= cfg.pulseChargeWindow;
        const bandMin = isCharging ? cfg.pulseRangeMin : cfg.cooldownRangeMin;
        const bandMax = isCharging ? cfg.pulseRangeMax : cfg.cooldownRangeMax;

        if (dist > bandMax) {
          const dir = VectorMath.normalize(
            VectorMath.add(
              VectorMath.mul(toTargetDir, cfg.approachRadialWeight),
              VectorMath.mul(tangentDir, handedness * cfg.approachTangentWeight)
            )
          );
          return VectorMath.mul(dir, entity.stats.maxSpeed * cfg.weaveSpeedMult);
        }

        if (dist < bandMin) {
          const dir = VectorMath.normalize(
            VectorMath.add(
              VectorMath.mul(VectorMath.neg(toTargetDir), cfg.backoffRadialWeight),
              VectorMath.mul(tangentDir, handedness * cfg.backoffTangentWeight)
            )
          );
          return VectorMath.mul(dir, entity.stats.maxSpeed * cfg.weaveSpeedMult);
        }

        const radialWave = Math.sin(timeElapsed * cfg.weaveFrequency + handedness) * cfg.weaveRadialAmp;
        const weaveDir = VectorMath.normalize(
          VectorMath.add(
            VectorMath.mul(tangentDir, handedness),
            VectorMath.mul(toTargetDir, radialWave)
          )
        );
        return VectorMath.mul(weaveDir, entity.stats.maxSpeed * cfg.weaveSpeedMult);
      }
    }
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
      (Math.sin(timeElapsed * 17 + result.entity.position.x * 0.05) + (this.combatRandom.next() - 0.5)) * 0.6;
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
