import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { BehaviorContext, CombatEntity, GambitTickResult } from '../models/combat-model';
import { GambitActionId, GambitTriggerId } from '../models/gambit-model';
import { accumulateDroneTelemetry } from '../utils/combat-telemetry.utils';
import { clampToArena, findBestCoverPoint, findCornerWaypoint } from '../utils/navigation.utils';
import { resolveSensorRange } from '../utils/arena-hazard.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';
import { SwarmCoordinatorService } from './swarm-coordinator.service';

/**
 * Attack-pursuit Gambit actions that yield to BaseAI post-strike ORBITING so drones complete
 * their whip-turn fly-by arc instead of cancelling mid-orbit or frame-stacking melee hits.
 */
const ORBIT_YIELDING_ACTIONS: ReadonlySet<GambitActionId> = new Set<GambitActionId>([
  'act_hit_and_run',
  'act_kinetic_ram',
  'act_flank_maneuver',
  'act_intercept_target',
  'act_focus_master_target'
]);

/**
 * Evaluates priority-ordered Gambit IF-THEN routines and computes steering/status overrides.
 * Enforces effectiveReactionTime evaluation cadence, upfront energy spend, commit durations, and cooldowns.
 */
@Injectable({ providedIn: 'root' })
export class RoutineService {
  private readonly sensorService = inject(SensorService);
  private readonly store = inject(CombatStore);
  private readonly swarmCoordinator = inject(SwarmCoordinatorService);

  /**
   * Executes one Gambit evaluation/commit step without mutating the input entity.
   * Returns `desiredVelocity: null` when BaseAIService should govern steering.
   */
  public executeGambitTick(entity: CombatEntity, context: BehaviorContext): GambitTickResult {
    if (
      entity.type !== 'PLAYER' ||
      entity.stats.hp <= 0 ||
      entity.state === 'REBOOTING' ||
      entity.state === 'STUNNED' ||
      entity.state === 'FLEEING' ||
      entity.state === 'WITHDRAWN' ||
      (entity.chaosTimer || 0) > 0 ||
      entity.gambits.length === 0
    ) {
      return {
        entity: { ...entity, activeGambit: null, evasionBonus: 0 },
        desiredVelocity: null
      };
    }

    // Continue executing an already committed Gambit until its duration expires
    if (entity.activeGambit && entity.activeGambit.remainingDuration > 0) {
      const remainingDuration = entity.activeGambit.remainingDuration - context.deltaTime;
      if (remainingDuration <= 0) {
        return {
          entity: {
            ...entity,
            activeGambit: null,
            evasionBonus: 0,
            gambitEvalTimer: 0
          },
          desiredVelocity: null
        };
      }

      const continuingEntity: CombatEntity = {
        ...entity,
        activeGambit: { ...entity.activeGambit, remainingDuration }
      };
      return this.executeActionBehavior(
        entity.activeGambit.actionId,
        continuingEntity,
        context,
        false
      );
    }

    // Throttle fresh Gambit evaluation by effectiveReactionTime (Processor + Weight + Accel)
    const nextEvalTimer = (entity.gambitEvalTimer ?? 0) + context.deltaTime;
    const reactionThreshold = entity.stats.effectiveReactionTime ?? 0.2;

    if (nextEvalTimer < reactionThreshold) {
      return {
        entity: { ...entity, gambitEvalTimer: nextEvalTimer, evasionBonus: 0 },
        desiredVelocity: null
      };
    }

    const sortedGambits = [...entity.gambits].sort((a, b) => a.priority - b.priority);

    for (const gambit of sortedGambits) {
      if (!gambit.trigger || !gambit.action) continue;

      const actionId = gambit.action.id as GambitActionId;
      const actionConfig = COMBAT_CONFIG.GAMBIT_ACTIONS[actionId];
      if (!actionConfig) continue;

      // Defer offensive pursuit Gambits while completing a post-strike whip-turn orbit so
      // energy and cooldown are never burned on an action that immediately yields to BaseAI.
      if (entity.state === 'ORBITING' && ORBIT_YIELDING_ACTIONS.has(actionId)) {
        continue;
      }

      if (actionId === 'act_focus_master_target') {
        const master =
          entity.squadRole === 'SLAVE' && entity.masterId
            ? context.entities.find((candidate) => candidate.id === entity.masterId)
            : undefined;
        const hasLivingMasterTarget =
          !!master?.targetId &&
          context.entities.some(
            (candidate) =>
              candidate.id === master.targetId && candidate.type === 'ENEMY' && candidate.stats.hp > 0
          );
        if (
          !master ||
          master.stats.hp <= 0 ||
          master.state === 'WITHDRAWN' ||
          !hasLivingMasterTarget
        ) {
          continue;
        }
      }

      const remainingCooldown = entity.gambitCooldowns?.[actionId] || 0;
      if (remainingCooldown > 0) continue;

      if (entity.stats.energy < actionConfig.energyCost) continue;

      if (!this.evaluateTrigger(gambit.trigger.id, entity, context)) continue;

      const activatedEntity: CombatEntity = {
        ...entity,
        stats: {
          ...entity.stats,
          energy: Math.max(0, entity.stats.energy - actionConfig.energyCost)
        },
        activeGambit: {
          actionId,
          remainingDuration: actionConfig.duration
        },
        gambitCooldowns: {
          ...(entity.gambitCooldowns || {}),
          [actionId]: actionConfig.cooldown
        },
        gambitEvalTimer: 0,
        telemetry: accumulateDroneTelemetry(entity.telemetry, { triggeredActionId: actionId })
      };

      this.store.emitCombatEvent({
        type: 'GAMBIT_TRIGGERED',
        entityId: entity.id,
        x: entity.position.x,
        y: entity.position.y,
        z: entity.z,
        actionId,
        label: gambit.action.name.replace(/^Execute:\s*/i, '')
      });
      this.store.addLog(`[GAMBIT] ${entity.name} triggered ${gambit.action.name}.`);
      return this.executeActionBehavior(actionId, activatedEntity, context, true);
    }

    return {
      entity: { ...entity, gambitEvalTimer: 0, evasionBonus: 0 },
      desiredVelocity: null
    };
  }

  /**
   * Evaluates a specific trigger condition against the live combat snapshot.
   */
  public evaluateTrigger(
    triggerId: GambitTriggerId | string,
    entity: CombatEntity,
    context: BehaviorContext
  ): boolean {
    const { currentTarget, projectiles, entities } = context;

    switch (triggerId) {
      case 'trig_target_acquired':
        return currentTarget != null;

      case 'trig_self_hull_critical':
        return entity.stats.maxHp > 0 && entity.stats.hp / entity.stats.maxHp <= 0.3;

      case 'trig_incoming_fire': {
        if (!projectiles || projectiles.length === 0) return false;
        const sensorRange = resolveSensorRange(entity);

        return projectiles.some((projectile) => {
          const source = entities.find((candidate) => candidate.id === projectile.sourceId);
          if (source && source.type === entity.type) return false;

          const dist = VectorMath.dist(entity.position, projectile.position);
          if (dist > sensorRange || dist === 0) return false;

          const toEntity = VectorMath.normalize(VectorMath.sub(entity.position, projectile.position));
          const projectileDirection = VectorMath.normalize(projectile.velocity);
          return VectorMath.dot(projectileDirection, toEntity) > 0.8;
        });
      }

      case 'trig_enemy_vulnerable':
        if (!currentTarget) return false;
        return currentTarget.state === 'STUNNED' || currentTarget.stats.shields <= 0;

      case 'trig_enemy_charging': {
        if (!currentTarget) return false;
        const fireInterval =
          currentTarget.stats.pulseCooldownSeconds ??
          currentTarget.stats.fireCooldownSeconds ??
          COMBAT_CONFIG.AI_TIMINGS.FIRE_RATE;
        return (currentTarget.retaliationTimer || 0) >= Math.max(0, fireInterval - 0.5);
      }

      case 'trig_enemy_shielded':
        return (currentTarget?.stats.shields || 0) > 0;

      case 'trig_flank_exposed': {
        if (!currentTarget) return false;
        const toDrone = VectorMath.normalize(VectorMath.sub(entity.position, currentTarget.position));
        const targetForward = {
          x: Math.cos(currentTarget.rotation),
          y: Math.sin(currentTarget.rotation)
        };
        return VectorMath.dot(toDrone, targetForward) < 0;
      }

      case 'trig_ally_critical':
        return entities.some(
          (candidate) =>
            candidate.type === 'PLAYER' &&
            candidate.id !== entity.id &&
            candidate.state !== 'WITHDRAWN' &&
            candidate.stats.hp > 0 &&
            candidate.stats.maxHp > 0 &&
            candidate.stats.hp / candidate.stats.maxHp < 0.3
        );

      default:
        return false;
    }
  }

  /**
   * Executes one of the 8 Gambit actions, modifying entity flags or steering vectors.
   */
  private executeActionBehavior(
    actionId: GambitActionId,
    entity: CombatEntity,
    context: BehaviorContext,
    isActivation: boolean
  ): GambitTickResult {
    const config = COMBAT_CONFIG.GAMBIT_ACTIONS[actionId];
    const target = context.currentTarget;

    if (actionId === 'act_shield_flare') {
      const damageImmunityTimer = isActivation
        ? Math.max(entity.damageImmunityTimer || 0, config.duration)
        : entity.damageImmunityTimer || 0;
      return {
        entity: { ...entity, damageImmunityTimer },
        desiredVelocity: null
      };
    }

    // Yield offensive pursuit Gambits once a hit transitions the drone into post-strike ORBITING
    // so the whip-turn arc completes cleanly without frame-stacking melee strikes.
    if (entity.state === 'ORBITING' && ORBIT_YIELDING_ACTIONS.has(actionId)) {
      return { entity: { ...entity, activeGambit: null }, desiredVelocity: null };
    }

    if (actionId === 'act_focus_master_target') {
      return this.executeFocusMasterTarget(entity, context, config.speedMult, isActivation);
    }

    if (!target) {
      return {
        entity: { ...entity, evasionBonus: 0 },
        desiredVelocity: null
      };
    }

    switch (actionId) {
      case 'act_hit_and_run': {
        return this.executeAggressivePursuit(
          { ...entity, postHitExtendedRetreat: true },
          target,
          context,
          config.speedMult,
          false
        );
      }

      case 'act_kinetic_ram':
      case 'act_piercing_dash': {
        return this.executeAggressivePursuit(entity, target, context, config.speedMult, true);
      }

      case 'act_flank_maneuver': {
        const flankDistance = config.flankDistance ?? COMBAT_CONFIG.RANGES.FLANK_OFFSET_DISTANCE;
        const targetForward = {
          x: Math.cos(target.rotation),
          y: Math.sin(target.rotation)
        };
        const rawFlankPoint = VectorMath.sub(target.position, VectorMath.mul(targetForward, flankDistance));
        const clampedFlankPoint = clampToArena(rawFlankPoint, entity.radius + 10);
        const distToFlank = VectorMath.dist(entity.position, clampedFlankPoint);
        const destination = distToFlank <= 20 ? target.position : clampedFlankPoint;
        const direction = VectorMath.normalize(VectorMath.sub(destination, entity.position));
        const minStrikeSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
        const canStrikeFlank =
          distToFlank <= 20 &&
          (entity.strikeCooldown || 0) <= 0 &&
          VectorMath.length(entity.velocity) >= minStrikeSpeed;

        return {
          entity: {
            ...entity,
            state: canStrikeFlank ? 'STRIKING' : 'PURSUING'
          },
          desiredVelocity: VectorMath.mul(direction, entity.stats.maxSpeed * config.speedMult)
        };
      }

      case 'act_take_cover': {
        const coverPoint = findBestCoverPoint(entity, target, context.obstacles, (origin, point) =>
          this.sensorService.checkLineOfSight(origin, point, context.obstacles)
        );
        const distToCover = VectorMath.dist(entity.position, coverPoint);
        const desiredVelocity =
          distToCover <= COMBAT_CONFIG.RANGES.COVER_ARRIVAL_RADIUS
            ? { x: 0, y: 0 }
            : VectorMath.mul(
                VectorMath.normalize(VectorMath.sub(coverPoint, entity.position)),
                entity.stats.maxSpeed * config.speedMult
              );
        return {
          entity: { ...entity, state: 'ORBITING', stateTimer: 0 },
          desiredVelocity
        };
      }

      case 'act_evasive_orbit': {
        const toTarget = VectorMath.sub(target.position, entity.position);
        const distance = VectorMath.length(toTarget);
        const radialDir =
          distance > 0 ? VectorMath.normalize(toTarget) : { x: 1, y: 0 };
        const tangentDir = { x: -radialDir.y, y: radialDir.x };
        const orbitRadius = config.orbitRadius ?? COMBAT_CONFIG.RANGES.DEFAULT_ORBIT_RADIUS;
        const radialCorrection =
          (distance - orbitRadius) / orbitRadius + Math.sin(context.timeElapsed * 8) * 0.45;
        const orbitDirection = VectorMath.normalize(
          VectorMath.add(tangentDir, VectorMath.mul(radialDir, radialCorrection))
        );

        return {
          entity: {
            ...entity,
            evasionBonus: config.evasionBonus ?? 0.25
          },
          desiredVelocity: VectorMath.mul(orbitDirection, entity.stats.maxSpeed * config.speedMult)
        };
      }

      case 'act_intercept_target': {
        const distance = VectorMath.dist(entity.position, target.position);
        const leadTime = VectorMath.clamp(distance / Math.max(1, entity.stats.maxSpeed), 0.1, 1.0);
        const predictedPoint = clampToArena(
          VectorMath.add(target.position, VectorMath.mul(target.velocity, leadTime)),
          entity.radius + 5
        );
        const direction = VectorMath.normalize(VectorMath.sub(predictedPoint, entity.position));
        const hasLOS = this.sensorService.checkLineOfSight(entity, target.position, context.obstacles);
        const meleeRange = entity.radius + target.radius + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER;
        const shouldStrike =
          distance <= meleeRange &&
          hasLOS &&
          (entity.strikeCooldown || 0) <= 0 &&
          VectorMath.length(entity.velocity) >=
            entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;

        return {
          entity: {
            ...entity,
            state: shouldStrike ? 'STRIKING' : 'PURSUING'
          },
          desiredVelocity: VectorMath.mul(direction, entity.stats.maxSpeed * config.speedMult)
        };
      }

      default:
        return { entity, desiredVelocity: null };
    }
  }

  private executeFocusMasterTarget(
    entity: CombatEntity,
    context: BehaviorContext,
    speedMultiplier: number,
    isActivation: boolean
  ): GambitTickResult {
    if (isActivation) {
      const master =
        entity.squadRole === 'SLAVE' && entity.masterId
          ? context.entities.find((candidate) => candidate.id === entity.masterId)
          : undefined;
      if (!master || master.stats.hp <= 0 || master.state === 'WITHDRAWN') {
        return { entity: { ...entity, activeGambit: null }, desiredVelocity: null };
      }

      const resolution = this.swarmCoordinator.resolveFocusFireTarget(entity, master, context);
      if (!resolution.valid) {
        return { entity: { ...entity, activeGambit: null }, desiredVelocity: null };
      }

      if (resolution.glitched) {
        return {
          entity: {
            ...entity,
            iffGlitchTimer: COMBAT_CONFIG.SWARM.IFF_GLITCH_DURATION,
            targetId: resolution.fallbackTarget?.id
          },
          desiredVelocity: { ...entity.velocity }
        };
      }

      return this.executeAggressivePursuit(
        { ...entity, iffGlitchTimer: 0, targetId: resolution.target.id },
        resolution.target,
        context,
        speedMultiplier,
        false
      );
    }

    if ((entity.iffGlitchTimer || 0) > 0) {
      return {
        entity,
        desiredVelocity: { ...entity.velocity }
      };
    }

    const focusTarget =
      (entity.targetId
        ? context.entities.find(
            (candidate) =>
              candidate.id === entity.targetId &&
              candidate.type === 'ENEMY' &&
              candidate.stats.hp > 0
          )
        : undefined) ??
      context.currentTarget ??
      context.entities.find((candidate) => candidate.type === 'ENEMY' && candidate.stats.hp > 0);

    if (!focusTarget) {
      return { entity: { ...entity, activeGambit: null }, desiredVelocity: null };
    }

    return this.executeAggressivePursuit(
      { ...entity, targetId: focusTarget.id },
      focusTarget,
      context,
      speedMultiplier,
      false
    );
  }

  private executeAggressivePursuit(
    entity: CombatEntity,
    target: CombatEntity,
    context: BehaviorContext,
    speedMultiplier: number,
    forceStrikeOnRange: boolean
  ): GambitTickResult {
    const dist = VectorMath.dist(entity.position, target.position);
    const currentSpeed = VectorMath.length(entity.velocity);
    const minStrikeSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
    const hasLOS = this.sensorService.checkLineOfSight(entity, target.position, context.obstacles);

    let destination = target.position;
    if (!hasLOS) {
      const blocker = this.sensorService.getBlockingObstacle(entity, target.position, context.obstacles);
      if (blocker) {
        const cornerPoint = findCornerWaypoint(entity, target.position, blocker, (origin, point) =>
          this.sensorService.checkLineOfSight(origin, point, context.obstacles)
        );
        if (cornerPoint) destination = cornerPoint;
      }
    }

    const direction = VectorMath.normalize(VectorMath.sub(destination, entity.position));
    const meleeRange = entity.radius + target.radius + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER;
    const canStrike =
      dist <= meleeRange &&
      hasLOS &&
      (entity.strikeCooldown || 0) <= 0 &&
      (forceStrikeOnRange || currentSpeed >= minStrikeSpeed);

    return {
      entity: {
        ...entity,
        state: canStrike ? 'STRIKING' : 'PURSUING'
      },
      desiredVelocity: VectorMath.mul(direction, entity.stats.maxSpeed * speedMultiplier)
    };
  }
}
