import { Injectable, inject } from '@angular/core';
import { CombatStore } from './combat-store';
import { CombatEntity, Projectile, PulseEffect } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';
import { COMBAT_CONFIG } from '../constants/combat-config';

/**
 * Service responsible for managing projectile kinematics/collisions, executing Area-of-Effect (AoE) pulses,
 * and animating temporary visual effect structures.
 */
@Injectable({ providedIn: 'root' })
export class ProjectileManagerService {
  private readonly store = inject(CombatStore);

  /**
   * Updates coordinates of active projectiles, resolving collisions against walls,
   * obstacles, and combat entities. Applying damage and reactive target locks upon impact.
   * 
   * @param entities The current list of combat entities.
   * @param deltaTime The elapsed simulation time in seconds.
   * @returns The updated list of combat entities.
   */
  public updateProjectiles(entities: CombatEntity[], deltaTime: number): CombatEntity[] {
    const projectiles = this.store.projectiles();
    const obstacles = this.store.obstacles();
    const updatedProjectiles: Projectile[] = [];
    const updatedEntities = [...entities];

    for (const projectile of projectiles) {
      // 1. Move projectile linearly along its current velocity vector
      const nextPosition = VectorMath.add(projectile.position, VectorMath.mul(projectile.velocity, deltaTime));

      // 2. De-spawn projectile if it exits the arena boundaries
      if (
        nextPosition.x < 0 ||
        nextPosition.x > COMBAT_CONFIG.ARENA_SIZE ||
        nextPosition.y < 0 ||
        nextPosition.y > COMBAT_CONFIG.ARENA_SIZE
      ) {
        continue;
      }

      // 3. De-spawn projectile if it impacts an obstacle AABB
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

      // 4. Resolve entity collisions (Circle vs Point collision check)
      let hitEntity = false;
      for (let i = 0; i < updatedEntities.length; i++) {
        const target = updatedEntities[i];

        // Skip to prevent self-collision or friendly fire from the shooting source
        if (target.id === projectile.sourceId) {
          continue;
        }

        const distanceValue = VectorMath.dist(nextPosition, target.position);
        if (distanceValue <= target.radius + projectile.radius) {
          hitEntity = true;

          // Damage calculation (Vulnerability while rebooting + armor reduction)
          let grossDamage = projectile.damage;
          if (target.state === 'REBOOTING') {
            grossDamage *= 1.5;
          }
          const effectivenessFactor =
            COMBAT_CONFIG.EFFECTIVENESS_MATRIX[projectile.damageType]?.[target.stats.armorType] || 1.0;
          const finalDamage = Math.max(1, Math.round(grossDamage * effectivenessFactor - target.stats.armorValue));
          const remainingHp = Math.max(0, target.stats.hp - finalDamage);

          // Update target HP, schedule hit flash, and record impact coordinates for reactive awareness
          updatedEntities[i] = {
            ...target,
            stats: { ...target.stats, hp: remainingHp },
            hitFlash: 0.15, // 150ms impact flash
            lastSeenPos: { ...projectile.position },
            stateTimer: 0
          };

          // Re-engage and transition target behavior state to pursuing
          if (updatedEntities[i].state === 'PATROLLING' || updatedEntities[i].state === 'SEARCHING') {
            updatedEntities[i].state = 'PURSUING';
          }

          const isSourceHostile = entities.find(e => e.id === projectile.sourceId)?.type === 'ENEMY';
          const tagPrefix = isSourceHostile ? '[HOSTILE] ' : '';
          this.store.addLog(
            `[COMBAT] ${tagPrefix}Projectile hit ${target.name} for ${finalDamage} DMG (${projectile.damageType}).`
          );
          break; // Destroy projectile on impact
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
   * Executes an Area-of-Effect pulse from a source entity.
   * Collapses energy shields of targets; stuns unshielded targets.
   * 
   * @param source The entity emitting the pulse.
   * @param radius The range of the pulse.
   * @param entities The current list of combat entities.
   */
  public executeAoEPulse(source: CombatEntity, radius: number, entities: CombatEntity[]): void {
    const targets = entities.filter(entity => entity.type === 'PLAYER');

    for (const target of targets) {
      const distanceValue = VectorMath.dist(source.position, target.position);
      if (distanceValue <= radius) {
        if (target.stats.shields > 0) {
          // Collapse shields instantly
          target.stats.shields = 0;
          this.store.addLog(`[COMBAT] ${target.name} SHIELD_COLLAPSE. Pulse neutralized.`);
        } else if (!target.empGroundingTimer) {
          // Apply STUNNED paralysis if not immune
          target.state = 'STUNNED';
          target.stateTimer = 0;
          target.velocity = { x: 0, y: 0 };
          this.store.addLog(`[COMBAT] ${target.name} STUNNED by EMP pulse.`);
        } else {
          this.store.addLog(`[COMBAT] ${target.name} EMP_GROUNDED. Stun resisted.`);
        }
        target.hitFlash = 0.3; // Stun pulse causes a longer 300ms hit flash
      }
    }

    // Register temporary visual pulse effect to render the expanding cyan wave
    this.store.addPulse({
      id: `pulse-${crypto.randomUUID()}`,
      x: source.position.x,
      y: source.position.y,
      radius: 0,
      maxRadius: radius,
      timer: 0,
      duration: 0.3 // 300ms visual lifespan
    });
  }

  /**
   * Updates existing visual pulses, expanding their radius and removing expired ones.
   * 
   * @param deltaTime The elapsed simulation time in seconds.
   */
  public updateVisualPulses(deltaTime: number): void {
    const pulses = this.store.pulses();
    if (pulses.length === 0) return;

    const updatedPulses = pulses
      .map(pulse => {
        const nextTimer = pulse.timer + deltaTime;
        const progress = Math.min(1, nextTimer / pulse.duration);
        return {
          ...pulse,
          timer: nextTimer,
          radius: pulse.maxRadius * progress
        };
      })
      .filter(pulse => pulse.timer < pulse.duration);

    this.store.setPulses(updatedPulses);
  }
}
