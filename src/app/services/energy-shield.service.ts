import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity } from '../models/combat-model';
import { isInsideHazard } from '../utils/arena-hazard.utils';
import { accumulateDroneTelemetry } from '../utils/combat-telemetry.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';

/**
 * Manages pure auto-battler energy regeneration/drain, shield regeneration,
 * Emergency Reboot state transitions, and Gambit/immunity cooldown timers.
 */
@Injectable({ providedIn: 'root' })
export class EnergyShieldService {
  private readonly store = inject(CombatStore);

  /**
   * Advances energy regen/drain, shield regen, Emergency Reboot recovery,
   * and immunity/Gambit cooldown timers without mutating the input entity.
   */
  public processEnergyAndTimers(entity: CombatEntity, deltaTime: number): CombatEntity {
    if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') {
      return entity;
    }

    const nextDamageImmunity = Math.max(0, (entity.damageImmunityTimer || 0) - deltaTime);
    const nextGambitCooldowns: Record<string, number> = {};
    if (entity.gambitCooldowns) {
      for (const [actionId, remainingCooldown] of Object.entries(entity.gambitCooldowns)) {
        const decremented = Math.max(0, remainingCooldown - deltaTime);
        if (decremented > 0) {
          nextGambitCooldowns[actionId] = decremented;
        }
      }
    }

    let nextState = entity.state;
    let nextEnergy = entity.stats.energy;
    let nextShields = entity.stats.shields;
    let stateTimer = entity.stateTimer;
    let rebootSurgeTimer = entity.rebootSurgeTimer || 0;
    let activeGambit = entity.activeGambit ?? null;
    let evasionBonus = entity.evasionBonus || 0;
    let nextTelemetry = entity.telemetry;

    if (entity.type === 'PLAYER') {
      if (nextState === 'REBOOTING') {
        stateTimer += deltaTime;
        activeGambit = null;
        evasionBonus = 0;

        if (stateTimer >= COMBAT_CONFIG.PHYSICS.REBOOT_DURATION) {
          nextState = 'PATROLLING';
          nextEnergy = Math.round(
            entity.stats.maxEnergy * COMBAT_CONFIG.PHYSICS.REBOOT_RESTORE_RATIO
          );
          rebootSurgeTimer = COMBAT_CONFIG.PHYSICS.REBOOT_SURGE_DURATION;
          stateTimer = 0;
          this.store.addLog(
            `[SYSTEM] ${entity.name} REBOOT COMPLETE. Power restored to 30%. Energy surge active.`
          );
        }
      } else {
        const surgeMultiplier =
          rebootSurgeTimer > 0 ? COMBAT_CONFIG.PHYSICS.REBOOT_SURGE_MULTIPLIER : 1.0;
        if (rebootSurgeTimer > 0) {
          rebootSurgeTimer = Math.max(0, rebootSurgeTimer - deltaTime);
        }

        // Jammer Zones starve the reactor while the drone stands inside (core_mechanics.md Section 8.17)
        const jammerMultiplier = isInsideHazard(entity, 'EMP_JAMMER')
          ? COMBAT_CONFIG.HAZARDS.JAMMER_ENERGY_REGEN_MULT
          : 1.0;
        const regenerationValue = entity.stats.energyRegen * surgeMultiplier * jammerMultiplier * deltaTime;
        const isMoving = VectorMath.length(entity.velocity) > 5;
        const drainValue = isMoving ? entity.stats.energyDrain * deltaTime : 0;

        nextEnergy = Math.max(
          0,
          Math.min(entity.stats.maxEnergy, nextEnergy + regenerationValue - drainValue)
        );

        // Shield regeneration consumes reactor energy when active outside paralysis and Overdrive
        const regenRate = entity.stats.shieldRegenRate || 0;
        if (
          nextState !== 'STUNNED' &&
          !this.store.isOverdriveActive() &&
          regenRate > 0 &&
          nextShields < entity.stats.maxShields
        ) {
          const deltaShield = Math.min(entity.stats.maxShields - nextShields, regenRate * deltaTime);
          const energyCostPerRegen = entity.stats.shieldEnergyCostPerRegen || 0;
          const shieldEnergyCost = deltaShield * energyCostPerRegen;

          if (nextEnergy >= shieldEnergyCost) {
            nextShields = Math.min(entity.stats.maxShields, nextShields + deltaShield);
            nextEnergy = Math.max(0, nextEnergy - shieldEnergyCost);
          }
        }

        // Trigger Emergency Reboot when battery hits zero to avoid a zero-energy death spiral
        if (nextEnergy <= 0 || entity.stats.energy <= 0) {
          nextState = 'REBOOTING';
          nextEnergy = 0;
          stateTimer = 0;
          activeGambit = null;
          evasionBonus = 0;
          nextTelemetry = accumulateDroneTelemetry(nextTelemetry, { emergencyReboots: 1 });
          this.store.addLog(
            `[SYSTEM] ${entity.name} ENERGY DEPLETED. Emergency reboot sequence initiated.`
          );
        }
      }
    }

    return {
      ...entity,
      state: nextState,
      stats: {
        ...entity.stats,
        energy: nextEnergy,
        shields: nextShields
      },
      stateTimer,
      rebootSurgeTimer,
      damageImmunityTimer: nextDamageImmunity,
      gambitCooldowns: nextGambitCooldowns,
      activeGambit,
      evasionBonus,
      telemetry: nextTelemetry
    };
  }
}
