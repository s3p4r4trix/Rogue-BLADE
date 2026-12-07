import { Injectable, inject } from '@angular/core';
import { BehaviorContext, CombatEntity, Projectile, Vector2D } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';
import { BaseAIService } from './base-ai.service';
import { CollisionResolverService } from './collision-resolver.service';
import { CombatStore } from './combat-store';
import { EnergyShieldService } from './energy-shield.service';
import { MovementPhysicsService } from './movement-physics.service';
import { ProjectileManagerService } from './projectile-manager.service';
import { RoutineService } from './routine.service';
import { SensorService } from './sensor.service';
import { SteeringService } from './steering.service';

/**
 * Core orchestrator for the synchronous auto-battler combat simulation loop.
 * Coordinates perception, energy/shields, Gambits, BaseAI, steering, physics, and collisions immutably.
 */
@Injectable({ providedIn: 'root' })
export class CombatEngineService {
  private readonly store = inject(CombatStore);
  private readonly sensorService = inject(SensorService);
  private readonly routineService = inject(RoutineService);
  private readonly baseAIService = inject(BaseAIService);
  private readonly steeringService = inject(SteeringService);
  private readonly energyShieldService = inject(EnergyShieldService);
  private readonly movementPhysicsService = inject(MovementPhysicsService);
  private readonly collisionResolverService = inject(CollisionResolverService);
  private readonly projectileManagerService = inject(ProjectileManagerService);

  /**
   * Advances the combat simulation by one frame (`deltaTime` seconds).
   */
  public updateTick(deltaTime: number): void {
    if (this.store.isPaused()) return;

    this.store.setDeltaTime(deltaTime);

    const entities = this.store.entities();
    const obstacles = this.store.obstacles();
    const initialProjectiles = this.store.projectiles();
    const newlySpawnedProjectiles: Projectile[] = [];

    // ─── Phase 1: Perception, Energy/Shields, Gambits/AI & Kinematics ───
    const updatedEntities: CombatEntity[] = entities.map((entity) => {
      const nearbyEnemies = this.sensorService.getEnemiesInRadar(entity, entities, obstacles);
      const currentTarget = nearbyEnemies.length > 0 ? nearbyEnemies[0] : null;

      const context: BehaviorContext = {
        entities,
        obstacles,
        projectiles: initialProjectiles,
        pulses: this.store.pulses(),
        deltaTime,
        timeElapsed: this.store.timeElapsed(),
        isFinished: this.store.isFinished(),
        success: this.store.success(),
        logs: this.store.logs(),
        isPaused: this.store.isPaused(),
        simulationSpeed: this.store.simulationSpeed(),
        currentWave: this.store.currentWave(),
        totalWaves: this.store.totalWaves(),
        waveTransitionTimer: this.store.waveTransitionTimer(),
        wavesCleared: this.store.wavesCleared(),
        nearbyEnemies,
        currentTarget
      };

      // Step A: Energy regen/drain, shield regen, reboot cycle, and cooldown timers
      let processedEntity = this.energyShieldService.processEnergyAndTimers(entity, deltaTime);

      // Step B: Stuck tracking and 8-direction space-aware escape sweep
      processedEntity = this.movementPhysicsService.processStuckAndEscape(
        processedEntity,
        deltaTime,
        obstacles
      );

      // Step C: Gambit evaluation followed by immutable BaseAI fallback
      let desiredVelocity: Vector2D = { x: 0, y: 0 };
      if (processedEntity.state !== 'REBOOTING') {
        const gambitResult = this.routineService.executeGambitTick(processedEntity, context);
        processedEntity = gambitResult.entity;

        if (gambitResult.desiredVelocity !== null) {
          desiredVelocity = gambitResult.desiredVelocity;
        } else {
          const baseAIResult = this.baseAIService.calculateDefaultBehavior(
            processedEntity,
            context
          );
          processedEntity = baseAIResult.entity;
          desiredVelocity = baseAIResult.desiredVelocity;
          if (baseAIResult.spawnedProjectiles?.length) {
            newlySpawnedProjectiles.push(...baseAIResult.spawnedProjectiles);
          }
        }

        if (
          processedEntity.escapeTimer !== undefined &&
          processedEntity.escapeDirection !== undefined
        ) {
          desiredVelocity = VectorMath.mul(
            processedEntity.escapeDirection,
            processedEntity.stats.maxSpeed
          );
        }
      }

      // Step D: Obstacle avoidance feelers and wall-sliding projection
      const finalVelocity =
        processedEntity.state === 'REBOOTING'
          ? { x: 0, y: 0 }
          : this.steeringService.calculateFinalVelocity(processedEntity, desiredVelocity, obstacles);

      // Step E: Kinematic integration, top-speed clamping, and arena bounds
      const finalEntity = this.movementPhysicsService.applyKinematics(
        processedEntity,
        desiredVelocity,
        finalVelocity,
        deltaTime
      );

      // Handlers for ORBITING, SEARCHING, REBOOTING, and STUNNED manage stateTimer directly
      const timerManagedByHandler =
        finalEntity.state === 'ORBITING' ||
        finalEntity.state === 'SEARCHING' ||
        finalEntity.state === 'REBOOTING' ||
        finalEntity.state === 'STUNNED';

      return {
        ...finalEntity,
        stats: {
          ...finalEntity.stats,
          speed: Math.round(VectorMath.length(finalEntity.velocity))
        },
        targetId: currentTarget?.id,
        stateTimer: timerManagedByHandler
          ? finalEntity.stateTimer
          : finalEntity.stateTimer + deltaTime,
        retaliationTimer: (finalEntity.retaliationTimer || 0) + deltaTime,
        hitFlash: Math.max(0, (finalEntity.hitFlash || 0) - deltaTime),
        empGroundingTimer: Math.max(0, (finalEntity.empGroundingTimer || 0) - deltaTime)
      };
    });

    if (newlySpawnedProjectiles.length > 0) {
      this.store.setProjectiles([...initialProjectiles, ...newlySpawnedProjectiles]);
    }

    // ─── Phase 2: Immutable AoE Pulse Resolution ───
    let processedEntities = updatedEntities;
    for (let i = 0; i < processedEntities.length; i++) {
      const source = processedEntities[i];
      if (source.pulseTriggered) {
        const radius = source.stats.aoeRadius || 150;
        processedEntities = this.projectileManagerService.executeAoEPulse(
          source,
          radius,
          processedEntities
        );
        processedEntities[i] = { ...processedEntities[i], pulseTriggered: false };
      }
    }

    this.projectileManagerService.updateVisualPulses(deltaTime);

    // ─── Phase 3: Physical Contact & Glancing Blows ───
    const resolvedCollisions = this.collisionResolverService.resolvePhysicalCollisions(
      processedEntities,
      entities
    );

    // ─── Phase 4: High-Velocity Strikes ───
    const resolvedEntities = this.collisionResolverService.resolveStrikes(
      resolvedCollisions,
      entities
    );

    // ─── Phase 5: Projectile Kinematics & Impacts ───
    const finalizedEntities = this.projectileManagerService.updateProjectiles(
      resolvedEntities,
      deltaTime
    );

    this.store.setEntities(finalizedEntities);
  }
}
