import { Injectable, inject } from '@angular/core';
import { CombatStore } from './combat-store';
import { CombatEntity, Vector2D } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';
import { COMBAT_CONFIG } from '../constants/combat-config';

/**
 * Service responsible for resolving overlap separation, glancing blow collisions,
 * and high-velocity smart-shuriken strikes.
 */
@Injectable({ providedIn: 'root' })
export class CollisionResolverService {
  private readonly store = inject(CombatStore);

  /**
   * Calculates the post-impact tangential deflection velocity vector.
   * Preserves kinetic momentum as the drone "slices" through the target.
   * 
   * @param attacker The striking drone entity.
   * @param defender The impacted defender entity.
   * @param preImpactVelocity The velocity vector of the attacker immediately prior to collision.
   * @returns The deflected velocity vector.
   */
  public calculateTangentialDeflection(
    attacker: CombatEntity,
    defender: CombatEntity,
    preImpactVelocity: Vector2D
  ): Vector2D {
    // 1. Calculate the vector from the target's center to the attacker's position (outward normal)
    const outwardNormal = VectorMath.normalize(VectorMath.sub(attacker.position, defender.position));

    // 2. Get the speed of the attacker
    const currentSpeed = VectorMath.length(preImpactVelocity);

    // Reference direction is normalized velocity, or facing direction if near-zero
    const referenceDirection = currentSpeed > 0.1
      ? VectorMath.normalize(preImpactVelocity)
      : { x: Math.cos(attacker.rotation), y: Math.sin(attacker.rotation) };

    // 3. Calculate candidate tangents perpendicular to the collision normal
    const tangent1 = { x: -outwardNormal.y, y: outwardNormal.x };
    const tangent2 = { x: outwardNormal.y, y: -outwardNormal.x };

    // Pick tangent vector that aligns forward with reference direction
    const selectedTangent = VectorMath.dot(referenceDirection, tangent1) >= 0 ? tangent1 : tangent2;

    // 4. Scale tangent vector, clamping to a minimum floor of 40% of topSpeed
    const minDeflectionSpeed = attacker.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
    const deflectedSpeed = Math.max(
      currentSpeed * COMBAT_CONFIG.PHYSICS.POST_STRIKE_FRICTION_MULT,
      minDeflectionSpeed
    );

    return VectorMath.mul(selectedTangent, deflectedSpeed);
  }

  /**
   * Resolves physical circle-vs-circle overlap by separating entities and applying mutual impulse,
   * while resolving low-velocity "Glancing Blows" for player-owned drones.
   * 
   * @param entities The current list of combat entities.
   * @param originalEntities The list of combat entities at the start of this frame (to read pre-impact velocities).
   * @returns Updated entity list.
   */
  public resolvePhysicalCollisions(
    entities: CombatEntity[],
    originalEntities: CombatEntity[]
  ): CombatEntity[] {
    const resolvedCollisions = [...entities];

    for (let i = 0; i < resolvedCollisions.length; i++) {
      for (let j = i + 1; j < resolvedCollisions.length; j++) {
        const entity1 = resolvedCollisions[i];
        const entity2 = resolvedCollisions[j];

        const distanceValue = VectorMath.dist(entity1.position, entity2.position);
        const minimumDistance = entity1.radius + entity2.radius;

        if (distanceValue < minimumDistance) {
          const overlap = minimumDistance - distanceValue;
          // Avoid division by zero if entities are perfectly overlapping
          const normalVector = distanceValue > 0 
            ? VectorMath.normalize(VectorMath.sub(entity1.position, entity2.position))
            : { x: 1, y: 0 }; 
          const pushVector = VectorMath.mul(normalVector, overlap / 2);

          // Separation: Push entities apart by half the overlap distance
          resolvedCollisions[i] = { ...entity1, position: VectorMath.add(entity1.position, pushVector) };
          resolvedCollisions[j] = { ...entity2, position: VectorMath.sub(entity2.position, pushVector) };

          // Mutual Impulse: Applies a reactive force pushing entities away from point of contact
          const impulseStrength = 30;
          resolvedCollisions[i].velocity = VectorMath.add(
            resolvedCollisions[i].velocity,
            VectorMath.mul(normalVector, impulseStrength)
          );
          resolvedCollisions[j].velocity = VectorMath.sub(
            resolvedCollisions[j].velocity,
            VectorMath.mul(normalVector, impulseStrength)
          );

          // Glancing Blow: Evaluates contact between player and enemy when not in high-speed strike state
          if (
            (entity1.type === 'PLAYER' && entity2.type === 'ENEMY') ||
            (entity1.type === 'ENEMY' && entity2.type === 'PLAYER')
          ) {
            const attacker = entity1.type === 'PLAYER' ? resolvedCollisions[i] : resolvedCollisions[j];
            const defender = entity1.type === 'PLAYER' ? resolvedCollisions[j] : resolvedCollisions[i];
            const attackerIdx = entity1.type === 'PLAYER' ? i : j;
            const defenderIdx = entity1.type === 'PLAYER' ? j : i;

            if (attacker.type === 'PLAYER' && attacker.state !== 'STRIKING') {
              const effectivenessFactor =
                COMBAT_CONFIG.EFFECTIVENESS_MATRIX[attacker.stats.damageType]?.[
                defender.stats.armorType
                ] || 1.0;
              let baselineDamage = attacker.stats.baseDamage;
              if (defender.state === 'REBOOTING') {
                baselineDamage *= 1.5;
              }
              const finalDamage = Math.max(
                1,
                Math.round(baselineDamage * effectivenessFactor - defender.stats.armorValue)
              );
              const remainingHp = Math.max(0, defender.stats.hp - finalDamage);

              // Instantly rotate target towards point of impact to simulate reactive awareness
              let newRotation = defender.rotation;
              if (defender.type === 'ENEMY') {
                newRotation = Math.atan2(
                  attacker.position.y - defender.position.y,
                  attacker.position.x - defender.position.x
                );
              }

              resolvedCollisions[defenderIdx] = {
                ...defender,
                stats: { ...defender.stats, hp: remainingHp },
                rotation: newRotation,
                hitFlash: 0.15
              };

              // Force attacker into Orbiting state to prevent sticky humping behavior
              const preImpactVelocity = originalEntities[attackerIdx].velocity;
              const deflectedVelocity = this.calculateTangentialDeflection(attacker, defender, preImpactVelocity);

              resolvedCollisions[attackerIdx] = {
                ...attacker,
                state: 'ORBITING',
                stateTimer: 0,
                velocity: deflectedVelocity
              };

              this.store.addLog(
                `[COMBAT] ${attacker.name} glancing blow on ${defender.name} for ${finalDamage} DMG.`
              );
            }
          }
        }
      }
    }
    return resolvedCollisions;
  }

  /**
   * Resolves active strikes for player-controlled drones in the STRIKING state,
   * calculating armor, damage multipliers, critical hits, and tangential bounce vectors.
   * 
   * @param entities The current list of combat entities.
   * @param originalEntities The list of combat entities at the start of this frame (to read pre-impact velocities).
   * @returns Updated entity list.
   */
  public resolveStrikes(
    entities: CombatEntity[],
    originalEntities: CombatEntity[]
  ): CombatEntity[] {
    const resolvedEntities = [...entities];

    for (let i = 0; i < resolvedEntities.length; i++) {
      const attacker = resolvedEntities[i];

      // Strikes are evaluated only for player-owned drones seeking their target
      if (attacker.type === 'PLAYER' && attacker.state === 'STRIKING' && attacker.targetId) {
        const targetIdx = resolvedEntities.findIndex((entity) => entity.id === attacker.targetId);
        if (targetIdx !== -1) {
          const target = resolvedEntities[targetIdx];
          const distanceValue = VectorMath.dist(attacker.position, target.position);

          // Validate contact within radius boundaries plus strike buffer
          if (distanceValue <= attacker.radius + target.radius + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER) {
            
            // Check evasion status
            if (Math.random() <= target.stats.evasionRate) {
              this.store.addLog(`[COMBAT] ${attacker.name} strike [EVADED] by ${target.name}.`);
            } else {
              // Roll for critical hit effectiveness
              const isCriticalHit = Math.random() <= attacker.stats.critChance;
              let grossDamage = attacker.stats.baseDamage * (isCriticalHit ? attacker.stats.critMultiplier : 1.0);
              
              if (target.state === 'REBOOTING') {
                grossDamage *= 1.5; // Shutdown vulnerabilities multiplier
              }

              // Apply weapon-to-armor effectiveness matrix
              const effectivenessFactor =
                COMBAT_CONFIG.EFFECTIVENESS_MATRIX[attacker.stats.damageType]?.[
                target.stats.armorType
                ] || 1.0;

              // Apply kinetic momentum scaling factor
              if (attacker.stats.damageType === 'KINETIC') {
                const currentSpeed = VectorMath.length(attacker.velocity);
                const momentumMultiplier = Math.min(
                  COMBAT_CONFIG.PHYSICS.MAX_MOMENTUM_MULTIPLIER,
                  1.0 + (currentSpeed * attacker.stats.weight) / 10000
                );
                grossDamage *= momentumMultiplier;
              }
              grossDamage *= effectivenessFactor;

              // Apply flat armor mitigation
              const finalDamage = Math.max(1, Math.round(grossDamage - target.stats.armorValue));
              const remainingHp = Math.max(0, target.stats.hp - finalDamage);

              // Snaps rotation of defender to face the attacker
              let newRotation = target.rotation;
              if (target.type === 'ENEMY') {
                newRotation = Math.atan2(
                  attacker.position.y - target.position.y,
                  attacker.position.x - target.position.x
                );
              }

              resolvedEntities[targetIdx] = {
                ...target,
                stats: { ...target.stats, hp: remainingHp },
                rotation: newRotation,
                hitFlash: 0.15 // 150ms impact visual
              };

              const critLabel = isCriticalHit ? '[CRITICAL] ' : '';
              this.store.addLog(
                `[COMBAT] ${critLabel}${attacker.name} hit ${target.name} for ${finalDamage} DMG (${attacker.stats.damageType}). [Hull: ${remainingHp}]`
              );
            }

            // Apply tangential deflection and enter Orbiting to reposition for subsequent passes
            const preImpactVelocity = originalEntities[i].velocity;
            const deflectedVelocity = this.calculateTangentialDeflection(attacker, target, preImpactVelocity);

            resolvedEntities[i] = {
              ...attacker,
              velocity: deflectedVelocity,
              state: 'ORBITING',
              stateTimer: 0
            };
          }
        }
      }
    }
    return resolvedEntities;
  }
}
