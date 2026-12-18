import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AABB,
  BehaviorContext,
  CombatEntity,
  Projectile,
  Vector2D
} from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { createEmptyDroneTelemetry } from '../utils/combat-telemetry.utils';
import { CoverHit, applyCoverHits, computeKineticCoverDamage } from '../utils/cover-damage.utils';
import { ObstacleImpact } from '../utils/navigation.utils';
import { resolveStalkerLock } from '../utils/stalker-lock.utils';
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
import { CombatRandomService } from './combat-random.service';
import { SwarmCoordinatorService } from './swarm-coordinator.service';
import { WaveManagerService } from './wave-manager.service';

/** Readable prop name for logs, e.g. `INDUSTRIAL_CRATE` -> `Industrial Crate`. */
function formatCoverName(box: AABB): string {
  if (!box.propKind) return 'Cover';
  return box.propKind
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Core orchestrator for the synchronous auto-battler combat simulation loop.
 * Coordinates perception, energy/shields, Gambits, BaseAI, steering, physics, collisions,
 * Swarm Master/Slave coordination, emergency withdrawal, and multi-wave progression.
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
  private readonly swarmCoordinator = inject(SwarmCoordinatorService);
  private readonly combatRandom = inject(CombatRandomService);
  private readonly waveManager = inject(WaveManagerService);

  private activeMission: MissionContract | null = null;
  private wavePlan: string[][] = [];
  private lastOverdriveStep = 0;

  /**
   * Initializes a multi-wave combat encounter with deployed player drones and Wave 1 hostiles.
   */
  public initializeEncounter(
    playerEntities: CombatEntity[],
    mission: MissionContract,
    obstacles: AABB[],
    customWavePlan?: string[][],
    combatSeed?: number
  ): void {
    // Seeds before any draw so a replay sees the same stream; omitted keeps live play unseeded.
    this.combatRandom.seed(combatSeed ?? null);
    this.store.reset();
    this.lastOverdriveStep = 0;
    this.store.setOverdriveStartSeconds(mission.durationSeconds || 60);
    this.store.setObstacles(obstacles);

    this.activeMission = mission;
    this.wavePlan = customWavePlan ?? this.waveManager.buildWavePlan(mission);

    const firstWaveTemplates = this.wavePlan[0] ?? [mission.enemyTypeId];
    const wave1Enemies = this.waveManager.spawnWaveEntities(
      mission,
      firstWaveTemplates
    );

    this.store.setWaveState({
      currentWave: 1,
      totalWaves: this.wavePlan.length,
      waveTransitionTimer: 0,
      wavesCleared: 0
    });

    const initializedPlayers = playerEntities.map((entity) => ({
      ...entity,
      telemetry: createEmptyDroneTelemetry()
    }));

    this.store.setEntities([...initializedPlayers, ...wave1Enemies]);
    this.store.addLog(
      `[SYSTEM] Combat simulation initialized. Wave 1/${this.wavePlan.length} engaged.`
    );
  }

  /**
   * Advances the combat simulation by one frame (`deltaTime` seconds).
   */
  public updateTick(deltaTime: number): void {
    if (this.store.isPaused() || this.store.isFinished()) return;

    this.store.setDeltaTime(deltaTime);

    const overdriveStep = this.store.overdriveStep();
    if (overdriveStep > this.lastOverdriveStep) {
      this.lastOverdriveStep = overdriveStep;
      const mult = this.store.overdriveDamageMult().toFixed(2);
      this.store.addLog(
        overdriveStep === 1
          ? `[SYSTEM] SUDDEN-DEATH OVERDRIVE ENGAGED (${mult}x DMG, SHIELD REGEN OFFLINE).`
          : `[SYSTEM] OVERDRIVE ESCALATION: ${mult}x DMG.`
      );
    }

    const entities = this.store.entities();
    const obstacles = this.store.obstacles();
    const initialProjectiles = this.store.projectiles();
    const newlySpawnedProjectiles: Projectile[] = [];
    const coverHits: CoverHit[] = [];

    const hadEnemiesBeforeTick = entities.some((e) => e.type === 'ENEMY' && e.stats.hp > 0);
    const hadActivePlayersBeforeTick = this.swarmCoordinator.countActivePlayerDrones(entities) > 0;

    // ─── Phase 1: Perception, Energy/Shields, Gambits/AI & Kinematics ───
    const updatedEntities: CombatEntity[] = entities.map((entity) => {
      if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') {
        return {
          ...entity,
          velocity: { x: 0, y: 0 },
          stats: { ...entity.stats, speed: 0 },
          hitFlash: Math.max(0, (entity.hitFlash || 0) - deltaTime)
        };
      }

      let nearbyEnemies = this.sensorService.getEnemiesInRadar(entity, entities, obstacles);
      let currentTarget = nearbyEnemies.length > 0 ? nearbyEnemies[0] : null;

      // Stalker lock (core_mechanics 6.10.1b): it sees only its locked drone, whatever is nearer.
      let stalkerLock: ReturnType<typeof resolveStalkerLock> | null = null;
      if (entity.archetype === 'STALKER') {
        stalkerLock = resolveStalkerLock(entity, entities, nearbyEnemies, deltaTime);
        currentTarget = stalkerLock.target;
        nearbyEnemies = stalkerLock.target ? [stalkerLock.target] : [];
      }

      const context: BehaviorContext = {
        entities,
        obstacles,
        projectiles: initialProjectiles,
        pulses: this.store.pulses(),
        combatEvents: this.store.combatEvents(),
        eventSeq: this.store.eventSeq(),
        deltaTime,
        timeElapsed: this.store.timeElapsed(),
        overdriveStartSeconds: this.store.overdriveStartSeconds(),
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

      // Step A: Energy regen/drain, shield regen, reboot cycle, cooldowns, and swarm timers
      let processedEntity = this.energyShieldService.processEnergyAndTimers(entity, deltaTime);
      if (stalkerLock) {
        processedEntity = {
          ...processedEntity,
          stalkerLockTargetId: stalkerLock.lockTargetId,
          stalkerLockTimer: stalkerLock.lockTimer
        };
      }
      processedEntity = this.swarmCoordinator.processSwarmTimers(processedEntity, deltaTime);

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

      // Step D: 16-direction Context Steering (obstacles, arena walls, and squad separation)
      const finalVelocity =
        processedEntity.state === 'REBOOTING'
          ? { x: 0, y: 0 }
          : this.steeringService.calculateFinalVelocity(
              processedEntity,
              desiredVelocity,
              obstacles,
              entities
            );

      // Step E: Kinematic integration, top-speed clamping, AABB obstacle collisions, and arena bounds
      const obstacleImpacts: ObstacleImpact[] = [];
      const finalEntity = this.movementPhysicsService.applyKinematics(
        processedEntity,
        desiredVelocity,
        finalVelocity,
        deltaTime,
        obstacles,
        obstacleImpacts
      );
      // Kinetic slams against Destructible Cover (core_mechanics.md Section 8.16.10)
      for (const impact of obstacleImpacts) {
        const damage = computeKineticCoverDamage(processedEntity, impact.normalSpeed);
        if (damage > 0) coverHits.push({ obstacleId: impact.obstacleId, damage });
      }

      const timerManagedByHandler =
        finalEntity.state === 'ORBITING' ||
        finalEntity.state === 'SEARCHING' ||
        finalEntity.state === 'REBOOTING' ||
        finalEntity.state === 'STUNNED';

      const keepsFocusTarget =
        finalEntity.activeGambit?.actionId === 'act_focus_master_target' &&
        !!finalEntity.targetId &&
        entities.some(
          (candidate) =>
            candidate.id === finalEntity.targetId &&
            candidate.type === 'ENEMY' &&
            candidate.stats.hp > 0
        );

      return {
        ...finalEntity,
        stats: {
          ...finalEntity.stats,
          speed: Math.round(VectorMath.length(finalEntity.velocity))
        },
        targetId: keepsFocusTarget ? finalEntity.targetId : currentTarget?.id,
        stateTimer: timerManagedByHandler
          ? finalEntity.stateTimer
          : finalEntity.stateTimer + deltaTime,
        retaliationTimer: (finalEntity.retaliationTimer || 0) + deltaTime,
        arcLashTimer:
          finalEntity.archetype === 'EMP_WARDEN'
            ? (finalEntity.arcLashTimer || 0) + deltaTime
            : finalEntity.arcLashTimer,
        strikeCooldown: Math.max(0, (finalEntity.strikeCooldown || 0) - deltaTime),
        hitFlash: Math.max(0, (finalEntity.hitFlash || 0) - deltaTime),
        empGroundingTimer: Math.max(0, (finalEntity.empGroundingTimer || 0) - deltaTime)
      };
    });

    if (newlySpawnedProjectiles.length > 0) {
      this.store.setProjectiles([...initialProjectiles, ...newlySpawnedProjectiles]);
      for (const spawned of newlySpawnedProjectiles) {
        this.store.emitCombatEvent({
          type: 'PROJECTILE_FIRED',
          x: spawned.position.x,
          y: spawned.position.y,
          damageType: spawned.damageType
        });
      }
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

    // ─── Phase 2b: EMP Warden Arc Lash resolution (after pulses so fresh stuns take 2x) ───
    for (let i = 0; i < processedEntities.length; i++) {
      if (processedEntities[i].arcLashTargetId) {
        processedEntities = this.projectileManagerService.executeArcLash(
          processedEntities[i].id,
          processedEntities
        );
      }
    }

    // ─── Phase 2c: Stalker claw resolution (core_mechanics 6.10.1b) ───
    for (let i = 0; i < processedEntities.length; i++) {
      if (processedEntities[i].clawTargetId) {
        processedEntities = this.projectileManagerService.executeClaw(
          processedEntities[i].id,
          processedEntities
        );
      }
    }

    this.projectileManagerService.updateVisualPulses(deltaTime);

    // Promote high-speed PURSUING player drones whose kinematic step entered meleeRange before
    // physical contact resolution so uncapped Gambit bursts never tunnel into Glancing Blows.
    const strikeReadyEntities = processedEntities.map((entity) => {
      if (
        entity.type !== 'PLAYER' ||
        entity.state !== 'PURSUING' ||
        entity.stats.hp <= 0 ||
        (entity.strikeCooldown || 0) > 0 ||
        !entity.targetId
      ) {
        return entity;
      }

      const target = processedEntities.find(
        (candidate) =>
          candidate.id === entity.targetId &&
          candidate.type === 'ENEMY' &&
          candidate.stats.hp > 0 &&
          candidate.state !== 'WITHDRAWN'
      );
      if (!target) return entity;

      const meleeRange = entity.radius + target.radius + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER;
      const minStrikeSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
      if (
        VectorMath.length(entity.velocity) >= minStrikeSpeed &&
        VectorMath.dist(entity.position, target.position) <= meleeRange &&
        this.sensorService.checkLineOfSight(entity, target.position, obstacles)
      ) {
        return { ...entity, state: 'STRIKING' as const, stateTimer: 0 };
      }
      return entity;
    });

    // ─── Phase 3: Physical Contact & Glancing Blows ───
    const resolvedCollisions = this.collisionResolverService.resolvePhysicalCollisions(
      strikeReadyEntities,
      entities,
      obstacles
    );

    // ─── Phase 4: High-Velocity Strikes ───
    const resolvedEntities = this.collisionResolverService.resolveStrikes(
      resolvedCollisions,
      entities
    );

    // ─── Phase 5: Projectile Kinematics & Impacts ───
    const finalizedEntities = this.projectileManagerService.updateProjectiles(
      resolvedEntities,
      deltaTime,
      coverHits
    );
    this.resolveCoverHits(coverHits);

    // ─── Phase 6: Withdrawal, Master/Slave Transitions & Wave Progression ───
    const withWithdrawals = this.swarmCoordinator.applySquadWithdrawalTriggers(finalizedEntities);
    const afterExtractions = this.swarmCoordinator.processBoundaryExtractions(withWithdrawals);
    const afterMasterTransitions = this.swarmCoordinator.processMasterTransitions(
      entities,
      afterExtractions
    );

    const priorAliveIds = new Set(
      entities.filter((candidate) => candidate.stats.hp > 0).map((candidate) => candidate.id)
    );
    for (const entity of afterMasterTransitions) {
      if (entity.stats.hp <= 0 && priorAliveIds.has(entity.id)) {
        this.store.emitCombatEvent({
          type: 'UNIT_DESTROYED',
          entityId: entity.id,
          entityType: entity.type,
          x: entity.position.x,
          y: entity.position.y,
          z: entity.z
        });
        if (entity.type === 'ENEMY') {
          this.store.addLog(`[COMBAT] ${entity.name} neutralized.`);
        }
      }
    }

    let nextEntities = afterMasterTransitions.filter(
      (entity) => entity.type !== 'ENEMY' || entity.stats.hp > 0
    );

    // Carrier bays (core_mechanics 6.10.1): adds launch after the tick's kills, so a Carrier killed
    // this tick launches nothing and its living adds stay.
    if (this.activeMission && nextEntities.some((entity) => entity.archetype === 'CARRIER')) {
      const bayResult = this.waveManager.advanceCarrierBays(this.activeMission, nextEntities, deltaTime);
      nextEntities = [...bayResult.entities, ...bayResult.launched];
      for (const add of bayResult.launched) {
        this.store.addLog(`[COMBAT] [HOSTILE] Zenith Carrier launched ${add.name}.`);
      }
    }

    if (
      hadActivePlayersBeforeTick &&
      this.swarmCoordinator.countActivePlayerDrones(nextEntities) === 0
    ) {
      this.store.setEntities(nextEntities);
      this.store.setFinished(false);
      this.store.addLog('CRITICAL: SQUAD_SIGNAL_LOST. MISSION_TERMINATED.');
      return;
    }

    this.advanceWaveState(nextEntities, hadEnemiesBeforeTick, deltaTime);
  }

  /**
   * Applies this tick's slam and projectile damage to Destructible Cover and removes broken boxes
   * (core_mechanics.md Section 8.16.10).
   *
   * WHY: Applying once at the end of Phase 5 keeps the obstacle list stable for every system within
   * the tick. A removed box disappears from collision, steering, LOS, and projectiles from the next
   * tick on, because all of them read `store.obstacles()`.
   */
  private resolveCoverHits(coverHits: readonly CoverHit[]): void {
    if (coverHits.length === 0) return;
    const currentObstacles = this.store.obstacles();
    const { obstacles, destroyed } = applyCoverHits(currentObstacles, coverHits);
    if (obstacles === currentObstacles) return;

    this.store.setObstacles(obstacles);
    for (const box of destroyed) {
      this.store.emitCombatEvent({
        type: 'COVER_DESTROYED',
        obstacleId: box.id,
        propKind: box.propKind,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        zHeight: box.zHeight
      });
      this.store.addLog(`[COVER] ${formatCoverName(box)} destroyed.`);
    }
  }

  private advanceWaveState(
    nextEntities: CombatEntity[],
    hadEnemiesBeforeTick: boolean,
    deltaTime: number
  ): void {
    const currentWave = this.store.currentWave();
    const totalWaves = this.store.totalWaves();
    const waveTransitionTimer = this.store.waveTransitionTimer();
    const wavesCleared = this.store.wavesCleared();

    if (waveTransitionTimer > 0) {
      const nextTimer = Math.max(0, waveTransitionTimer - deltaTime);
      if (nextTimer === 0 && currentWave < totalWaves) {
        const nextWave = currentWave + 1;
        const nextTemplates = this.wavePlan[nextWave - 1] ?? [];
        const spawnedEnemies =
          this.activeMission && nextTemplates.length > 0
            ? this.waveManager.spawnWaveEntities(
                this.activeMission,
                nextTemplates
              )
            : [];

        this.store.setWaveState({ currentWave: nextWave, waveTransitionTimer: 0 });
        this.store.setEntities([...nextEntities, ...spawnedEnemies]);
        this.store.emitCombatEvent({
          type: 'WAVE_STARTED',
          wave: nextWave,
          totalWaves
        });
        this.store.addLog(`[SYSTEM] Wave ${nextWave}/${totalWaves} hostiles inbound.`);
        return;
      }

      this.store.setWaveState({ waveTransitionTimer: nextTimer });
      this.store.setEntities(nextEntities);
      return;
    }

    const noEnemiesRemaining = nextEntities.every((entity) => entity.type !== 'ENEMY');
    if (hadEnemiesBeforeTick && noEnemiesRemaining) {
      const nextWavesCleared = wavesCleared + 1;
      if (currentWave < totalWaves) {
        this.store.setProjectiles([]);
        this.store.setWaveState({
          wavesCleared: nextWavesCleared,
          waveTransitionTimer: COMBAT_CONFIG.SWARM.WAVE_TRANSITION_DURATION
        });
        this.store.setEntities(nextEntities);
        this.store.emitCombatEvent({
          type: 'WAVE_CLEARED',
          clearedWave: currentWave,
          totalWaves
        });
        this.store.addLog(
          `[SYSTEM] Wave ${currentWave}/${totalWaves} cleared. Next wave in ${COMBAT_CONFIG.SWARM.WAVE_TRANSITION_DURATION.toFixed(1)}s.`
        );
        return;
      }

      this.store.setWaveState({ wavesCleared: nextWavesCleared });
      this.store.setEntities(nextEntities);
      this.store.emitCombatEvent({
        type: 'WAVE_CLEARED',
        clearedWave: currentWave,
        totalWaves
      });
      this.store.setFinished(true);
      this.store.addLog('CRITICAL: TARGET_ENTITY_NEUTRALIZED. EXTRACTION_PROTOCOL_INITIATED.');
      return;
    }

    this.store.setEntities(nextEntities);
  }
}
