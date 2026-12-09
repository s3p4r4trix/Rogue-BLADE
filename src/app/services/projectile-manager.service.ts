import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, Projectile } from '../models/combat-model';
import { withEntityTelemetryDelta } from '../utils/combat-telemetry.utils';
import { resolveIncomingDamage } from '../utils/damage-math.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';

/**
 * Service responsible for managing projectile kinematics/collisions, immutable Area-of-Effect (AoE) pulses,
 * and animating temporary visual pulse structures.
 */
@Injectable({ providedIn: 'root' })
export class ProjectileManagerService {
  private readonly store = inject(CombatStore);

  /**
   * Updates coordinates of active projectiles, resolving collisions against walls,
   * obstacles, and combat entities via unified shield/armor damage rules.
   */
  public updateProjectiles(entities: CombatEntity[], deltaTime: number): CombatEntity[] {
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

          const damageResult = resolveIncomingDamage(
            target,
            projectile.damage * this.store.overdriveDamageMult(),
            projectile.damageType
          );

          const isSourceHostile =
            entities.find((e) => e.id === projectile.sourceId)?.type === 'ENEMY';
          const tagPrefix = isSourceHostile ? '[HOSTILE] ' : '';

          if (damageResult.blockedByImmunity) {
            this.store.addLog(
              `[COMBAT] ${target.name} Shield Flare negated incoming ${projectile.damageType} projectile.`
            );
          } else if (damageResult.evaded) {
            updatedEntities[i] = withEntityTelemetryDelta(target, { hitsEvaded: 1 });
            this.store.addLog(
              `[COMBAT] ${tagPrefix}Projectile [EVADED] by ${target.name}.`
            );
          } else {
            const shouldReengage =
              target.state === 'PATROLLING' || target.state === 'SEARCHING';

            updatedEntities[i] = withEntityTelemetryDelta(
              {
                ...target,
                stats: {
                  ...target.stats,
                  hp: damageResult.remainingHp,
                  shields: damageResult.remainingShields
                },
                hitFlash: 0.15,
                lastSeenPos: { ...projectile.position },
                stateTimer: shouldReengage ? 0 : target.stateTimer,
                state: shouldReengage ? 'PURSUING' : target.state
              },
              { damageTaken: damageResult.totalDamage }
            );

            const sourceIdx = updatedEntities.findIndex((e) => e.id === projectile.sourceId);
            if (sourceIdx !== -1) {
              const killedTarget = target.stats.hp > 0 && damageResult.remainingHp <= 0 ? 1 : 0;
              updatedEntities[sourceIdx] = withEntityTelemetryDelta(updatedEntities[sourceIdx], {
                damageDealt: damageResult.totalDamage,
                kills: killedTarget
              });
            }

            const shieldAbsorbed = target.stats.shields > 0;
            const shieldBroke = shieldAbsorbed && damageResult.remainingShields === 0;

            this.store.emitCombatEvent({
              type: 'HIT',
              x: target.position.x,
              y: target.position.y,
              z: target.z,
              vx: projectile.velocity.x,
              vy: projectile.velocity.y,
              damageType: projectile.damageType,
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

            this.store.addLog(
              `[COMBAT] ${tagPrefix}Projectile hit ${target.name} for ${damageResult.totalDamage} DMG (${projectile.damageType}).`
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
        return target;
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

      // Abacus Chip analog logic cannot be scrambled (core_mechanics.md Sec 2.E).
      if (target.stats.empHardened) {
        this.store.addLog(`[COMBAT] ${target.name} EMP_HARDENED. Stun resisted.`);
        return {
          ...target,
          hitFlash: 0.3
        };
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
      id: `pulse-${crypto.randomUUID()}`,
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
