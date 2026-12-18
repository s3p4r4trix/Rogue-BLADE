import { CombatRandomService } from './combat-random.service';
import { createCombatIdToken } from '../utils/combat-id.utils';
import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, DamageType, Projectile, Vector2D } from '../models/combat-model';
import { withEntityTelemetryDelta } from '../utils/combat-telemetry.utils';
import { CoverHit, isDestructibleCover } from '../utils/cover-damage.utils';
import { computeAvoidedDamageCredit, resolveIncomingDamage } from '../utils/damage-math.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';

/**
 * Service responsible for managing projectile kinematics/collisions, immutable Area-of-Effect (AoE) pulses,
 * and animating temporary visual pulse structures.
 */
@Injectable({ providedIn: 'root' })
export class ProjectileManagerService {
  private readonly store = inject(CombatStore);
  private readonly combatRandom = inject(CombatRandomService);

  /**
   * Updates coordinates of active projectiles, resolving collisions against walls,
   * obstacles, and combat entities via unified shield/armor damage rules.
   *
   * @param coverHits Optional sink for raw projectile damage dealt to Destructible Cover
   *   (core_mechanics.md Section 8.16.10). The engine applies all cover hits once per tick, so the
   *   obstacle list stays stable while this tick's projectiles resolve.
   */
  public updateProjectiles(
    entities: CombatEntity[],
    deltaTime: number,
    coverHits?: CoverHit[]
  ): CombatEntity[] {
    const projectiles = this.store.projectiles();
    const obstacles = this.store.obstacles();
    const updatedProjectiles: Projectile[] = [];
    const updatedEntities = [...entities];

    for (const projectile of projectiles) {
      const nextPosition = VectorMath.add(
        projectile.position,
        VectorMath.mul(projectile.velocity, deltaTime)
      );

      if (
        nextPosition.x < 0 ||
        nextPosition.x > COMBAT_CONFIG.ARENA_SIZE ||
        nextPosition.y < 0 ||
        nextPosition.y > COMBAT_CONFIG.ARENA_SIZE
      ) {
        continue;
      }

      let hitObstacle = false;
      for (const obstacle of obstacles) {
        if (VectorMath.isPointInAABB(nextPosition, obstacle)) {
          hitObstacle = true;
          if (isDestructibleCover(obstacle)) {
            coverHits?.push({ obstacleId: obstacle.id, damage: projectile.damage });
          }
          break;
        }
      }
      if (hitObstacle) {
        continue;
      }

      let hitEntity = false;
      const sourceType =
        projectile.sourceType ?? entities.find((e) => e.id === projectile.sourceId)?.type;
      for (let i = 0; i < updatedEntities.length; i++) {
        const target = updatedEntities[i];

        if (target.id === projectile.sourceId) {
          continue;
        }
        if (target.stats.hp <= 0 || target.state === 'WITHDRAWN') {
          continue;
        }
        if (sourceType && target.type === sourceType) {
          continue;
        }

        const distanceValue = VectorMath.dist(nextPosition, target.position);
        if (distanceValue <= target.radius + projectile.radius) {
          hitEntity = true;

          const isSourceHostile =
            entities.find((e) => e.id === projectile.sourceId)?.type === 'ENEMY';
          const tagPrefix = isSourceHostile ? '[HOSTILE] ' : '';
          const outcome = this.applyDamageHit(updatedEntities, i, {
            sourceId: projectile.sourceId,
            grossDamage: projectile.damage * this.store.overdriveDamageMult(),
            damageType: projectile.damageType,
            impactPosition: projectile.position,
            impactVelocity: projectile.velocity
          });

          if (outcome === 'IMMUNE') {
            this.store.addLog(
              `[COMBAT] ${target.name} Shield Flare negated incoming ${projectile.damageType} projectile.`
            );
          } else if (outcome === 'EVADED') {
            this.store.addLog(
              `[COMBAT] ${tagPrefix}Projectile [EVADED] by ${target.name}.`
            );
          } else {
            this.store.addLog(
              `[COMBAT] ${tagPrefix}Projectile hit ${target.name} for ${outcome} DMG (${projectile.damageType}).`
            );
          }
          break;
        }
      }

      if (!hitEntity) {
        updatedProjectiles.push({ ...projectile, position: nextPosition });
      }
    }

    this.store.setProjectiles(updatedProjectiles);
    return updatedEntities;
  }

  /**
   * Resolves the EMP Warden's marked Arc Lash (core_mechanics 8.14.1) and clears the mark.
   * Runs after AoE pulses so a drone stunned this tick takes the stunned multiplier. The target is
   * re-validated because it may have died or withdrawn between marking and resolution.
   */
  public executeArcLash(sourceId: string, entities: CombatEntity[]): CombatEntity[] {
    const updatedEntities = [...entities];
    const sourceIndex = updatedEntities.findIndex((entity) => entity.id === sourceId);
    if (sourceIndex === -1) {
      return updatedEntities;
    }
    const source = updatedEntities[sourceIndex];
    const targetId = source.arcLashTargetId;
    updatedEntities[sourceIndex] = { ...source, arcLashTargetId: undefined };

    const targetIndex = updatedEntities.findIndex((entity) => entity.id === targetId);
    const target = targetIndex === -1 ? null : updatedEntities[targetIndex];
    if (!target || target.stats.hp <= 0 || target.state === 'WITHDRAWN') {
      return updatedEntities;
    }

    const cfg = COMBAT_CONFIG.ARCHETYPE_AI.EMP_WARDEN;
    const stunnedMult = target.state === 'STUNNED' ? cfg.arcLashStunnedDamageMult : 1;
    const grossDamage =
      (source.stats.arcLashDamage ?? 0) * stunnedMult * this.store.overdriveDamageMult();

    this.store.emitCombatEvent({
      type: 'ARC_LASH',
      fromX: source.position.x,
      fromY: source.position.y,
      fromZ: source.z,
      toX: target.position.x,
      toY: target.position.y,
      toZ: target.z
    });

    const outcome = this.applyDamageHit(updatedEntities, targetIndex, {
      sourceId,
      grossDamage,
      damageType: 'ENERGY',
      impactPosition: source.position,
      impactVelocity: VectorMath.sub(target.position, source.position)
    });

    if (outcome === 'IMMUNE') {
      this.store.addLog(`[COMBAT] ${target.name} Shield Flare negated Arc Lash.`);
    } else if (outcome === 'EVADED') {
      this.store.addLog(`[COMBAT] [HOSTILE] Arc Lash [EVADED] by ${target.name}.`);
    } else {
      const stunnedTag = stunnedMult > 1 ? ' [STUNNED x2]' : '';
      this.store.addLog(
        `[COMBAT] [HOSTILE] ${source.name} Arc Lash hit ${target.name} for ${outcome} DMG${stunnedTag}.`
      );
    }
    return updatedEntities;
  }

  /**
   * Resolves a Stalker's marked claw strike (core_mechanics 6.10.1b) and clears the mark.
   * WHY here: the claw is a hitscan melee hit, so it reuses the one damage pipeline (immunity, evasion,
   * shield, armor, telemetry) instead of adding a second. A landed hit resets the lock timer, so
   * the lock holds while the Stalker keeps hurting its prey and breaks only when it stops landing hits.
   */
  public executeClaw(sourceId: string, entities: CombatEntity[]): CombatEntity[] {
    const updatedEntities = [...entities];
    const sourceIndex = updatedEntities.findIndex((entity) => entity.id === sourceId);
    if (sourceIndex === -1) {
      return updatedEntities;
    }
    const source = updatedEntities[sourceIndex];
    const targetId = source.clawTargetId;
    updatedEntities[sourceIndex] = { ...source, clawTargetId: undefined };

    const targetIndex = updatedEntities.findIndex((entity) => entity.id === targetId);
    const target = targetIndex === -1 ? null : updatedEntities[targetIndex];
    if (!target || target.stats.hp <= 0 || target.state === 'WITHDRAWN') {
      return updatedEntities;
    }

    const outcome = this.applyDamageHit(updatedEntities, targetIndex, {
      sourceId,
      grossDamage: source.stats.baseDamage * this.store.overdriveDamageMult(),
      damageType: source.stats.damageType,
      impactPosition: source.position,
      impactVelocity: VectorMath.sub(target.position, source.position)
    });

    if (typeof outcome === 'number') {
      const refreshedIndex = updatedEntities.findIndex((entity) => entity.id === sourceId);
      updatedEntities[refreshedIndex] = { ...updatedEntities[refreshedIndex], stalkerLockTimer: 0 };
      this.store.addLog(`[COMBAT] [HOSTILE] ${source.name} clawed ${target.name} for ${outcome} DMG.`);
    } else if (outcome === 'IMMUNE') {
      this.store.addLog(`[COMBAT] ${target.name} Shield Flare negated a claw strike.`);
    } else {
      this.store.addLog(`[COMBAT] [HOSTILE] Claw strike [EVADED] by ${target.name}.`);
    }
    return updatedEntities;
  }

  /**
   * Applies one hit through the Unified Incoming Damage pipeline (core_mechanics 5.1) in place on
   * `updatedEntities`, shared by projectiles and Arc Lash so both get identical immunity, evasion,
   * shield, armor, telemetry, reactive-awareness, and HIT/SHIELD_BREAK event behavior.
   * Returns 'IMMUNE', 'EVADED', or the total damage dealt.
   */
  private applyDamageHit(
    updatedEntities: CombatEntity[],
    targetIndex: number,
    hit: {
      sourceId: string;
      grossDamage: number;
      damageType: DamageType;
      impactPosition: Vector2D;
      impactVelocity: Vector2D;
    }
  ): 'IMMUNE' | 'EVADED' | number {
    const target = updatedEntities[targetIndex];
    const hitRoll = this.combatRandom.next();
    const damageResult = resolveIncomingDamage(target, hit.grossDamage, hit.damageType, hitRoll);
    const avoidedCredit = computeAvoidedDamageCredit(
      target,
      hit.grossDamage,
      hit.damageType,
      hitRoll,
      0,
      damageResult
    );

    if (damageResult.blockedByImmunity) {
      if (avoidedCredit) {
        updatedEntities[targetIndex] = withEntityTelemetryDelta(target, { impact: avoidedCredit });
      }
      return 'IMMUNE';
    }
    if (damageResult.evaded) {
      updatedEntities[targetIndex] = withEntityTelemetryDelta(target, {
        hitsEvaded: 1,
        impact: avoidedCredit ?? undefined
      });
      return 'EVADED';
    }

    const shouldReengage = target.state === 'PATROLLING' || target.state === 'SEARCHING';
    updatedEntities[targetIndex] = withEntityTelemetryDelta(
      {
        ...target,
        stats: {
          ...target.stats,
          hp: damageResult.remainingHp,
          shields: damageResult.remainingShields
        },
        hitFlash: 0.15,
        lastSeenPos: { ...hit.impactPosition },
        stateTimer: shouldReengage ? 0 : target.stateTimer,
        state: shouldReengage ? 'PURSUING' : target.state
      },
      { damageTaken: damageResult.totalDamage }
    );

    const sourceIndex = updatedEntities.findIndex((entity) => entity.id === hit.sourceId);
    if (sourceIndex !== -1) {
      const killedTarget = target.stats.hp > 0 && damageResult.remainingHp <= 0 && !target.carrierParentId ? 1 : 0;
      const sourceGambit = updatedEntities[sourceIndex].activeGambit;
      updatedEntities[sourceIndex] = withEntityTelemetryDelta(updatedEntities[sourceIndex], {
        damageDealt: damageResult.totalDamage,
        kills: killedTarget,
        impact: sourceGambit
          ? { actionId: sourceGambit.actionId, damageDealt: damageResult.totalDamage }
          : undefined
      });
    }

    const shieldAbsorbed = target.stats.shields > 0;
    const shieldBroke = shieldAbsorbed && damageResult.remainingShields === 0;
    this.store.emitCombatEvent({
      type: 'HIT',
      x: target.position.x,
      y: target.position.y,
      z: target.z,
      vx: hit.impactVelocity.x,
      vy: hit.impactVelocity.y,
      damageType: hit.damageType,
      totalDamage: damageResult.totalDamage,
      isCrit: false,
      isKineticRam: false,
      shieldAbsorbed,
      shieldBroke,
      targetType: target.type
    });
    if (shieldBroke) {
      this.store.emitCombatEvent({
        type: 'SHIELD_BREAK',
        entityId: target.id,
        x: target.position.x,
        y: target.position.y,
        z: target.z,
        radius: target.radius
      });
    }
    return damageResult.totalDamage;
  }

  /**
   * Executes an Area-of-Effect EMP pulse without mutating input entities in place.
   * Respects Shield Flare immunity, collapses shields, or applies STUNNED paralysis.
   */
  public executeAoEPulse(
    source: CombatEntity,
    radius: number,
    entities: CombatEntity[]
  ): CombatEntity[] {
    const updatedEntities = entities.map((target) => {
      if (target.type !== 'PLAYER' || target.stats.hp <= 0 || target.state === 'WITHDRAWN') {
        return target;
      }

      const distanceValue = VectorMath.dist(source.position, target.position);
      if (distanceValue > radius) {
        return target;
      }

      if ((target.damageImmunityTimer || 0) > 0) {
        this.store.addLog(
          `[COMBAT] ${target.name} Shield Flare blocked EMP pulse.`
        );
        // Credit the shield pool the pulse would have collapsed (Section 8.11); the stun is not damage.
        return target.stats.shields > 0
          ? withEntityTelemetryDelta(target, {
              impact: {
                actionId: 'act_shield_flare',
                damageAvoided: target.stats.shields,
                hitsAvoided: 1
              }
            })
          : target;
      }

      if (target.stats.shields > 0) {
        const collapsedShields = target.stats.shields;
        this.store.emitCombatEvent({
          type: 'SHIELD_BREAK',
          entityId: target.id,
          x: target.position.x,
          y: target.position.y,
          z: target.z,
          radius: target.radius
        });
        this.store.addLog(`[COMBAT] ${target.name} SHIELD_COLLAPSE. Pulse neutralized.`);
        return withEntityTelemetryDelta(
          {
            ...target,
            stats: { ...target.stats, shields: 0 },
            hitFlash: 0.3
          },
          { damageTaken: collapsedShields }
        );
      }

      if (!target.empGroundingTimer) {
        this.store.addLog(`[COMBAT] ${target.name} STUNNED by EMP pulse.`);
        return {
          ...target,
          state: 'STUNNED' as const,
          stateTimer: 0,
          velocity: { x: 0, y: 0 },
          activeGambit: null,
          evasionBonus: 0,
          hitFlash: 0.3
        };
      }

      this.store.addLog(`[COMBAT] ${target.name} EMP_GROUNDED. Stun resisted.`);
      return {
        ...target,
        hitFlash: 0.3
      };
    });

    this.store.addPulse({
      id: `pulse-${createCombatIdToken()}`,
      x: source.position.x,
      y: source.position.y,
      radius: 0,
      maxRadius: radius,
      timer: 0,
      duration: 0.3
    });
    this.store.emitCombatEvent({
      type: 'EMP_PULSE',
      x: source.position.x,
      y: source.position.y,
      maxRadius: radius
    });

    return updatedEntities;
  }

  /**
   * Updates existing visual pulses, expanding their radius and removing expired ones.
   */
  public updateVisualPulses(deltaTime: number): void {
    const pulses = this.store.pulses();
    if (pulses.length === 0) return;

    const updatedPulses = pulses
      .map((pulse) => {
        const nextTimer = pulse.timer + deltaTime;
        const progress = Math.min(1, nextTimer / pulse.duration);
        return {
          ...pulse,
          timer: nextTimer,
          radius: pulse.maxRadius * progress
        };
      })
      .filter((pulse) => pulse.timer < pulse.duration);

    this.store.setPulses(updatedPulses);
  }
}
