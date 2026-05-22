import { Injectable, inject } from '@angular/core';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';
import { RoutineService } from './routine.service';
import { BaseAIService } from './base-ai.service';
import { SteeringService } from './steering.service';
import { CommandProcessorService } from './command-processor.service';
import { MovementPhysicsService } from './movement-physics.service';
import { CollisionResolverService } from './collision-resolver.service';
import { ProjectileManagerService } from './projectile-manager.service';
import { Vector2D, BehaviorContext, CombatEntity } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';

/**
 * Service acting as the core orchestrator for the combat simulation loop.
 * It loops every frame and passes data through specialized sub-services
 * to update entities, resolve collisions, and manage projectiles.
 */
@Injectable({ providedIn: 'root' })
export class CombatEngineService {
  private readonly store = inject(CombatStore);
  private readonly sensorService = inject(SensorService);
  private readonly routineService = inject(RoutineService);
  private readonly baseAIService = inject(BaseAIService);
  private readonly steeringService = inject(SteeringService);

  private readonly commandProcessorService = inject(CommandProcessorService);
  private readonly movementPhysicsService = inject(MovementPhysicsService);
  private readonly collisionResolverService = inject(CollisionResolverService);
  private readonly projectileManagerService = inject(ProjectileManagerService);

  /**
   * The core game loop tick.
   * Orchestrates the synchronous pipeline for all entities, projectiles, and collisions.
   * 
   * @param deltaTime Time elapsed since last frame in seconds.
   */
  public updateTick(deltaTime: number): void {
    if (this.store.isPaused()) return;

    // Update store with latest deltaTime and cumulative elapsed time
    this.store.setDeltaTime(deltaTime);

    const entities = this.store.entities();
    const obstacles = this.store.obstacles();

    // ─── Phase 1: Kinematics & AI Overrides ───
    const updatedEntities = entities.map((entity) => {
      // Step A: Perception (SensorService)
      const nearbyEnemies = this.sensorService.getEnemiesInRadar(entity, entities, obstacles);
      const currentTarget = nearbyEnemies.length > 0 ? nearbyEnemies[0] : null;

      const context: BehaviorContext = {
        entities,
        obstacles,
        projectiles: this.store.projectiles(),
        pulses: this.store.pulses(),
        deltaTime,
        timeElapsed: this.store.timeElapsed(),
        isFinished: this.store.isFinished(),
        success: this.store.success(),
        logs: this.store.logs(),
        isPaused: this.store.isPaused(),
        activePlayerId: this.store.activePlayerId(),
        nearbyEnemies,
        currentTarget
      };

      // Step B: Manual UI Command processing, Cooldowns, and Reactor/Emergency Reboot state machine updates
      let processedEntity = this.commandProcessorService.processCommandsAndEnergy(
        entity,
        deltaTime,
        context.activePlayerId
      );

      // Step C: Stuck tracking and space-aware escape sweep overrides
      processedEntity = this.movementPhysicsService.processStuckAndEscape(
        processedEntity,
        deltaTime,
        obstacles
      );

      // Step D: Evaluate player gambit AI overrides
      let desiredVelocity: Vector2D = { x: 0, y: 0 };
      if (processedEntity.state !== 'REBOOTING') {
        const overrideResult = this.routineService.evaluateGambits(processedEntity, context);
        const overrideVelocity = (overrideResult as unknown) as Vector2D | null;

        // Step E: Revert to Hidden Default state machine behavior if no gambit override matches
        desiredVelocity =
          overrideVelocity ?? this.baseAIService.calculateDefaultBehavior(processedEntity, context);

        // Apply Stuck Escape velocity override vector if active
        if (processedEntity.escapeTimer !== undefined && processedEntity.escapeDirection !== undefined) {
          desiredVelocity = VectorMath.mul(processedEntity.escapeDirection, processedEntity.stats.maxSpeed);
        }
      }

      // Step F: Obstacle avoidance, feelers projection, and vector sliding logic
      const finalVelocity = processedEntity.state === 'REBOOTING'
        ? { x: 0, y: 0 }
        : this.steeringService.calculateFinalVelocity(
            processedEntity,
            desiredVelocity,
            obstacles
          );

      // Step G: Apply kinematic equations, inertia, clamping top speed and boundary limits
      const finalEntity = this.movementPhysicsService.applyKinematics(
        processedEntity,
        desiredVelocity,
        finalVelocity,
        deltaTime
      );

      // Return updated entity mapping incremental stats and timers
      return {
        ...finalEntity,
        targetId: currentTarget?.id, // Propagate target ID for physical collision calculations
        // Keep state timers aligned avoiding double-speed increments
        stateTimer:
          finalEntity.state === 'ORBITING' || finalEntity.state === 'SEARCHING' || finalEntity.state === 'REBOOTING'
            ? processedEntity.stateTimer
            : processedEntity.stateTimer + deltaTime,
        retaliationTimer: (processedEntity.retaliationTimer || 0) + deltaTime,
        hitFlash: Math.max(0, (processedEntity.hitFlash || 0) - deltaTime),
        empGroundingTimer: Math.max(0, (processedEntity.empGroundingTimer || 0) - deltaTime)
      };
    });

    // ─── Phase 2: AoE Trigger Resolution ───
    const processedEntities = updatedEntities.map((entity) => {
      if (entity.pulseTriggered) {
        const radius = entity.stats.aoeRadius || 150;
        this.projectileManagerService.executeAoEPulse(entity, radius, updatedEntities);
        return { ...entity, pulseTriggered: false };
      }
      return entity;
    });

    // Update temporal visual pulse expansion animations
    this.projectileManagerService.updateVisualPulses(deltaTime);

    // ─── Phase 3: Physical Contact & Separation Collisions ───
    const resolvedCollisions = this.collisionResolverService.resolvePhysicalCollisions(
      processedEntities,
      entities // Read pre-impact velocities of the current frame
    );

    // ─── Phase 4: High-Velocity Drone Strike Combat ───
    const resolvedEntities = this.collisionResolverService.resolveStrikes(
      resolvedCollisions,
      entities // Read pre-impact velocities of the current frame
    );

    // ─── Phase 5: Projectile Updates & Collision Resolutions ───
    const finalizedEntities = this.projectileManagerService.updateProjectiles(resolvedEntities, deltaTime);

    // Synchronize latest simulation frame results back to the single source of truth store
    this.store.setEntities(finalizedEntities);
  }
}
