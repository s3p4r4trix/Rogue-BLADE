import { CombatRandomService } from './combat-random.service';
import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity, Vector2D } from '../models/combat-model';
import { accumulateDroneTelemetry, withEntityTelemetryDelta } from '../utils/combat-telemetry.utils';
import {
  computeAvoidedDamageCredit,
  kineticMomentumMultiplier,
  resolveIncomingDamage
} from '../utils/damage-math.utils';
import { resolveCircleObstacles } from '../utils/navigation.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';

/**
 * Service responsible for resolving overlap separation, glancing blow collisions,
 * and high-velocity smart-shuriken strikes using unified shield/armor math.
 */
@Injectable({ providedIn: 'root' })
export class CollisionResolverService {
  private readonly store = inject(CombatStore);
  private readonly combatRandom = inject(CombatRandomService);

  /**
   * Calculates the post-impact tangential deflection velocity vector.
   * Preserves kinetic momentum as the drone slices past the target.
   */
  public calculateTangentialDeflection(
    attacker: CombatEntity,
    defender: CombatEntity,
    preImpactVelocity: Vector2D
  ): Vector2D {
    const outwardNormal = VectorMath.normalize(VectorMath.sub(attacker.position, defender.position));
    const currentSpeed = VectorMath.length(preImpactVelocity);

    const referenceDirection =
      currentSpeed > 0.1
        ? VectorMath.normalize(preImpactVelocity)
        : { x: Math.cos(attacker.rotation), y: Math.sin(attacker.rotation) };

    const tangent1 = { x: -outwardNormal.y, y: outwardNormal.x };
    const tangent2 = { x: outwardNormal.y, y: -outwardNormal.x };
    const selectedTangent = VectorMath.dot(referenceDirection, tangent1) >= 0 ? tangent1 : tangent2;

    const minDeflectionSpeed = attacker.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
    const deflectedSpeed = Math.max(
      currentSpeed * COMBAT_CONFIG.PHYSICS.POST_STRIKE_FRICTION_MULT,
      minDeflectionSpeed
    );

    return VectorMath.mul(selectedTangent, deflectedSpeed);
  }

  /**
   * Resolves physical circle-vs-circle overlap by separating entities and applying mutual impulse,
   * while resolving low-velocity Glancing Blows for player-owned drones.
   */
  public resolvePhysicalCollisions(
    entities: CombatEntity[],
    originalEntities: CombatEntity[],
    obstacles: AABB[] = []
  ): CombatEntity[] {
    const resolvedCollisions = [...entities];

    for (let i = 0; i < resolvedCollisions.length; i++) {
      const entity1Check = resolvedCollisions[i];
      if (entity1Check.stats.hp <= 0 || entity1Check.state === 'WITHDRAWN') continue;

      for (let j = i + 1; j < resolvedCollisions.length; j++) {
        const entity1 = resolvedCollisions[i];
        const entity2 = resolvedCollisions[j];
        if (entity2.stats.hp <= 0 || entity2.state === 'WITHDRAWN') continue;

        const distanceValue = VectorMath.dist(entity1.position, entity2.position);
        const minimumDistance = entity1.radius + entity2.radius;

        if (distanceValue < minimumDistance) {
          const overlap = minimumDistance - distanceValue;
          const normalVector =
            distanceValue > 0
              ? VectorMath.normalize(VectorMath.sub(entity1.position, entity2.position))
              : { x: 1, y: 0 };
          const pushVector = VectorMath.mul(normalVector, overlap / 2);

          const impulseStrength = 30;
          const sep1 = resolveCircleObstacles(
            VectorMath.add(entity1.position, pushVector),
            VectorMath.add(entity1.velocity, VectorMath.mul(normalVector, impulseStrength)),
            entity1.radius,
            entity1.z,
            obstacles,
            entity1.position
          );
          const sep2 = resolveCircleObstacles(
            VectorMath.sub(entity2.position, pushVector),
            VectorMath.sub(entity2.velocity, VectorMath.mul(normalVector, impulseStrength)),
            entity2.radius,
            entity2.z,
            obstacles,
            entity2.position
          );

          resolvedCollisions[i] = {
            ...entity1,
            position: sep1.position,
            velocity: sep1.velocity
          };
          resolvedCollisions[j] = {
            ...entity2,
            position: sep2.position,
            velocity: sep2.velocity
          };

          if (
            (entity1.type === 'PLAYER' && entity2.type === 'ENEMY') ||
            (entity1.type === 'ENEMY' && entity2.type === 'PLAYER')
          ) {
            const attackerIdx = entity1.type === 'PLAYER' ? i : j;
            const defenderIdx = entity1.type === 'PLAYER' ? j : i;
            const attacker = resolvedCollisions[attackerIdx];
            const defender = resolvedCollisions[defenderIdx];

            if (attacker.type === 'PLAYER' && attacker.state !== 'STRIKING') {
              let nextEnergy = attacker.stats.energy;
              let nextStrikeCooldown = attacker.strikeCooldown || 0;
              let nextAttackerTelemetry = attacker.telemetry;

              if (nextStrikeCooldown <= 0) {
                const bladeImpact = this.applyBladeEnergyCost(attacker, attacker.stats.baseDamage);
                nextEnergy = bladeImpact.nextEnergy;
                nextStrikeCooldown = COMBAT_CONFIG.AI_TIMINGS.STRIKE_COOLDOWN;

                const damageResult = resolveIncomingDamage(
                  defender,
                  bladeImpact.grossDamage * this.store.overdriveDamageMult(),
                  attacker.stats.damageType,
                  this.combatRandom.next()
                );

                if (damageResult.blockedByImmunity) {
                  this.store.addLog(
                    `[COMBAT] ${defender.name} Shield Flare blocked glancing blow from ${attacker.name}.`
                  );
                } else if (damageResult.evaded) {
                  resolvedCollisions[defenderIdx] = withEntityTelemetryDelta(defender, {
                    hitsEvaded: 1
                  });
                  this.store.addLog(
                    `[COMBAT] ${attacker.name} glancing blow [EVADED] by ${defender.name}.`
                  );
                } else {
                  const newRotation =
                    defender.type === 'ENEMY'
                      ? Math.atan2(
                          attacker.position.y - defender.position.y,
                          attacker.position.x - defender.position.x
                        )
                      : defender.rotation;

                  const killedTarget = defender.stats.hp > 0 && damageResult.remainingHp <= 0 && !defender.carrierParentId ? 1 : 0;
                  nextAttackerTelemetry = accumulateDroneTelemetry(nextAttackerTelemetry, {
                    damageDealt: damageResult.totalDamage,
                    kills: killedTarget,
                    impact: attacker.activeGambit
                      ? {
                          actionId: attacker.activeGambit.actionId,
                          damageDealt: damageResult.totalDamage
                        }
                      : undefined
                  });

                  resolvedCollisions[defenderIdx] = withEntityTelemetryDelta(
                    {
                      ...defender,
                      stats: {
                        ...defender.stats,
                        hp: damageResult.remainingHp,
                        shields: damageResult.remainingShields
                      },
                      rotation: newRotation,
                      hitFlash: 0.15
                    },
                    { damageTaken: damageResult.totalDamage }
                  );

                  const shieldAbsorbed = defender.stats.shields > 0;
                  const shieldBroke = shieldAbsorbed && damageResult.remainingShields === 0;
                  const impactVel = originalEntities[attackerIdx].velocity;

                  this.store.emitCombatEvent({
                    type: 'HIT',
                    x: defender.position.x,
                    y: defender.position.y,
                    z: defender.z,
                    vx: impactVel.x,
                    vy: impactVel.y,
                    damageType: attacker.stats.damageType,
                    totalDamage: damageResult.totalDamage,
                    isCrit: false,
                    isKineticRam: false,
                    isMelee: true,
                    shieldAbsorbed,
                    shieldBroke,
                    targetType: defender.type
                  });
                  if (shieldBroke) {
                    this.store.emitCombatEvent({
                      type: 'SHIELD_BREAK',
                      entityId: defender.id,
                      x: defender.position.x,
                      y: defender.position.y,
                      z: defender.z,
                      radius: defender.radius
                    });
                  }

                  this.store.addLog(
                    `[COMBAT] ${attacker.name} glancing blow on ${defender.name} for ${damageResult.totalDamage} DMG.`
                  );
                }
              }

              // Force tangential Orbit retreat to prevent sticky overlap
              const preImpactVelocity = originalEntities[attackerIdx].velocity;
              const deflectedVelocity = this.calculateTangentialDeflection(
                attacker,
                defender,
                preImpactVelocity
              );

              resolvedCollisions[attackerIdx] = {
                ...attacker,
                stats: { ...attacker.stats, energy: nextEnergy },
                state: 'ORBITING',
                stateTimer: 0,
                strikeCooldown: nextStrikeCooldown,
                velocity: deflectedVelocity,
                telemetry: nextAttackerTelemetry
              };
            }
          }
        }
      }
    }

    return resolvedCollisions;
  }

  /**
   * Resolves active strikes for player-controlled drones in the STRIKING state,
   * using pre-impulse velocity for Kinetic momentum and unified shield/armor resolution.
   */
  public resolveStrikes(
    entities: CombatEntity[],
    originalEntities: CombatEntity[]
  ): CombatEntity[] {
    const resolvedEntities = [...entities];

    for (let i = 0; i < resolvedEntities.length; i++) {
      const attacker = resolvedEntities[i];

      if (
        attacker.type === 'PLAYER' &&
        attacker.state === 'STRIKING' &&
        attacker.stats.hp > 0 &&
        (attacker.strikeCooldown || 0) <= 0 &&
        attacker.targetId
      ) {
        const targetIdx = resolvedEntities.findIndex(
          (entity) =>
            entity.id === attacker.targetId &&
            entity.type !== attacker.type &&
            entity.stats.hp > 0 &&
            entity.state !== 'WITHDRAWN'
        );
        if (targetIdx !== -1) {
          const target = resolvedEntities[targetIdx];
          const distanceValue = VectorMath.dist(attacker.position, target.position);

          if (
            distanceValue <=
            attacker.radius + target.radius + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER
          ) {
            const preImpactVelocity = originalEntities[i].velocity;
            const isPiercingDash = attacker.activeGambit?.actionId === 'act_piercing_dash';
            const effectiveCritChance = Math.min(
              1.0,
              attacker.stats.critChance + (isPiercingDash ? 1.0 : 0)
            );
            const isCriticalHit = this.combatRandom.next() <= effectiveCritChance;
            let grossDamage =
              attacker.stats.baseDamage * (isCriticalHit ? attacker.stats.critMultiplier : 1.0);

            if (attacker.stats.damageType === 'KINETIC') {
              const preImpactSpeed = VectorMath.length(preImpactVelocity);
              const momentumMultiplier = kineticMomentumMultiplier(
                preImpactSpeed,
                attacker.stats.weight
              );
              grossDamage *= momentumMultiplier;
            }

            const armorPenetration = isPiercingDash
              ? 1.0
              : isCriticalHit
                ? (attacker.stats.critArmorPenetration ?? 0)
                : 0;
            const bladeImpact = this.applyBladeEnergyCost(attacker, grossDamage);
            const strikeGrossDamage = bladeImpact.grossDamage * this.store.overdriveDamageMult();
            const strikeRoll = this.combatRandom.next();
            const damageResult = resolveIncomingDamage(
              target,
              strikeGrossDamage,
              attacker.stats.damageType,
              strikeRoll,
              armorPenetration
            );
            const avoidedCredit = computeAvoidedDamageCredit(
              target,
              strikeGrossDamage,
              attacker.stats.damageType,
              strikeRoll,
              armorPenetration,
              damageResult
            );
            let nextAttackerTelemetry = attacker.telemetry;

            if (damageResult.blockedByImmunity) {
              resolvedEntities[targetIdx] = withEntityTelemetryDelta(target, {
                impact: avoidedCredit ?? undefined
              });
              this.store.addLog(
                `[COMBAT] ${target.name} Shield Flare negated strike from ${attacker.name}.`
              );
            } else if (damageResult.evaded) {
              resolvedEntities[targetIdx] = withEntityTelemetryDelta(target, {
                hitsEvaded: 1,
                impact: avoidedCredit ?? undefined
              });
              this.store.addLog(`[COMBAT] ${attacker.name} strike [EVADED] by ${target.name}.`);
            } else {
              const isKineticRam = attacker.activeGambit?.actionId === 'act_kinetic_ram';
              const newRotation =
                target.type === 'ENEMY'
                  ? Math.atan2(
                      attacker.position.y - target.position.y,
                      attacker.position.x - target.position.x
                    )
                  : target.rotation;

              // Subtle weight-scaled knockback recoil on struck enemies (core_mechanics.md Sec 8.6)
              let nextTargetVelocity = target.velocity;
              if (target.type === 'ENEMY') {
                const impactDir =
                  VectorMath.length(preImpactVelocity) > 0.1
                    ? VectorMath.normalize(preImpactVelocity)
                    : VectorMath.normalize(VectorMath.sub(target.position, attacker.position));
                const targetWeightFactor = Math.max(
                  COMBAT_CONFIG.PHYSICS.ENEMY_HIT_RECOIL_MIN_WEIGHT_SCALE,
                  1 - target.stats.weight / COMBAT_CONFIG.PHYSICS.WEIGHT_SCALE_DIVISOR
                );
                const recoilMultiplier =
                  isCriticalHit || isKineticRam
                    ? COMBAT_CONFIG.PHYSICS.ENEMY_HIT_RECOIL_RAM_MULT
                    : 1.0;
                const recoilImpulse =
                  COMBAT_CONFIG.PHYSICS.ENEMY_HIT_RECOIL_BASE * targetWeightFactor * recoilMultiplier;
                nextTargetVelocity = VectorMath.add(
                  target.velocity,
                  VectorMath.mul(impactDir, recoilImpulse)
                );
              }

              const killedTarget = target.stats.hp > 0 && damageResult.remainingHp <= 0 && !target.carrierParentId ? 1 : 0;
              nextAttackerTelemetry = accumulateDroneTelemetry(nextAttackerTelemetry, {
                damageDealt: damageResult.totalDamage,
                kills: killedTarget,
                impact: attacker.activeGambit
                  ? { actionId: attacker.activeGambit.actionId, damageDealt: damageResult.totalDamage }
                  : undefined
              });

              resolvedEntities[targetIdx] = withEntityTelemetryDelta(
                {
                  ...target,
                  velocity: nextTargetVelocity,
                  recoilTimer:
                    target.type === 'ENEMY'
                      ? COMBAT_CONFIG.PHYSICS.ENEMY_HIT_RECOIL_DURATION
                      : target.recoilTimer,
                  stats: {
                    ...target.stats,
                    hp: damageResult.remainingHp,
                    shields: damageResult.remainingShields
                  },
                  rotation: newRotation,
                  hitFlash: 0.15
                },
                { damageTaken: damageResult.totalDamage }
              );

              const shieldAbsorbed = target.stats.shields > 0;
              const shieldBroke = shieldAbsorbed && damageResult.remainingShields === 0;

              this.store.emitCombatEvent({
                type: 'HIT',
                x: target.position.x,
                y: target.position.y,
                z: target.z,
                vx: preImpactVelocity.x,
                vy: preImpactVelocity.y,
                damageType: attacker.stats.damageType,
                totalDamage: damageResult.totalDamage,
                isCrit: isCriticalHit,
                isKineticRam,
                isMelee: true,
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

              const critLabel = isCriticalHit ? '[CRITICAL] ' : '';
              this.store.addLog(
                `[COMBAT] ${critLabel}${attacker.name} hit ${target.name} for ${damageResult.totalDamage} DMG (${attacker.stats.damageType}). [Hull: ${damageResult.remainingHp}]`
              );
            }

            const nextVelocity = isPiercingDash
              ? preImpactVelocity
              : this.calculateTangentialDeflection(attacker, target, preImpactVelocity);

            resolvedEntities[i] = {
              ...attacker,
              stats: { ...attacker.stats, energy: bladeImpact.nextEnergy },
              velocity: nextVelocity,
              state: isPiercingDash ? 'PURSUING' : 'ORBITING',
              stateTimer: 0,
              strikeCooldown: COMBAT_CONFIG.AI_TIMINGS.STRIKE_COOLDOWN,
              telemetry: nextAttackerTelemetry
            };
          }
        }
      }
    }

    return resolvedEntities;
  }

  /**
   * Applies per-hit blade energy cost or falls back to unpowered 0.5x damage without
   * depleting energy to zero and triggering a surprise Emergency Reboot.
   */
  private applyBladeEnergyCost(
    attacker: CombatEntity,
    grossDamage: number
  ): { grossDamage: number; nextEnergy: number } {
    const bladeCost = attacker.stats.bladeEnergyCost || 0;
    if (bladeCost <= 0) {
      return { grossDamage, nextEnergy: attacker.stats.energy };
    }
    if (attacker.stats.energy >= bladeCost) {
      return { grossDamage, nextEnergy: attacker.stats.energy - bladeCost };
    }
    return {
      grossDamage: grossDamage * COMBAT_CONFIG.PHYSICS.UNPOWERED_BLADE_DAMAGE_MULT,
      nextEnergy: attacker.stats.energy
    };
  }
}
