import { Injectable, inject } from '@angular/core';
import { CombatStore } from './combat-store';
import { CombatEntity } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';

/**
 * Service responsible for processing manual commands from the tactical override UI
 * and managing energy states (regeneration, drain, and emergency reboots).
 */
@Injectable({ providedIn: 'root' })
export class CommandProcessorService {
  private readonly store = inject(CombatStore);

  /**
   * Updates an entity's internal cooldowns, evaluates user-triggered command overrides,
   * and runs the energy depletion/recovery state machine.
   * 
   * @param entity The combat entity to update.
   * @param deltaTime The elapsed simulation time in seconds.
   * @param activePlayerId The ID of the currently selected/active player drone.
   * @returns A updated copy of the CombatEntity with modified cooldowns, energy, and state.
   */
  public processCommandsAndEnergy(
    entity: CombatEntity,
    deltaTime: number,
    activePlayerId: string | null
  ): CombatEntity {
    // ─── Cooldown Decrements ───
    const currentCooldowns = entity.cooldowns ?? { strike: 0, orbit: 0, reboot: 0, pulse: 0, plasma: 0 };
    const updatedCooldowns = {
      strike: Math.max(0, currentCooldowns.strike - deltaTime),
      orbit: Math.max(0, currentCooldowns.orbit - deltaTime),
      reboot: Math.max(0, currentCooldowns.reboot - deltaTime),
      pulse: Math.max(0, currentCooldowns.pulse - deltaTime),
      plasma: Math.max(0, currentCooldowns.plasma - deltaTime),
    };

    let nextState = entity.state;
    let nextEnergy = entity.stats.energy;
    let pulseTriggered = entity.pulseTriggered;
    let stateTimer = entity.stateTimer;
    let commandOverride = entity.commandOverride;
    let rebootSurgeTimer = entity.rebootSurgeTimer || 0;

    const isActivePlayer = entity.id === activePlayerId;

    // ─── Process Manual UI Commands ───
    if (isActivePlayer && commandOverride) {
      if (commandOverride === 'STRIKE') {
        if (updatedCooldowns.strike === 0 && nextEnergy >= 30) {
          nextEnergy -= 30;
          updatedCooldowns.strike = 4.0;
          nextState = 'STRIKING';
          stateTimer = 0;
          this.store.addLog(`${entity.name} manual command: [FORCE STRIKE] executed.`);
        } else {
          this.store.addLog(`${entity.name} manual command: [FORCE STRIKE] failed (cooldown/energy).`);
        }
        commandOverride = null;
      } else if (commandOverride === 'ORBIT') {
        if (updatedCooldowns.orbit === 0 && nextEnergy >= 15) {
          nextEnergy -= 15;
          updatedCooldowns.orbit = 2.5;
          nextState = 'ORBITING';
          stateTimer = 0;
          this.store.addLog(`${entity.name} manual command: [DEFENSIVE ORBIT] executed.`);
        } else {
          this.store.addLog(`${entity.name} manual command: [DEFENSIVE ORBIT] failed (cooldown/energy).`);
        }
        commandOverride = null;
      } else if (commandOverride === 'REBOOT') {
        if (updatedCooldowns.reboot === 0) {
          updatedCooldowns.reboot = 15.0;
          nextState = 'REBOOTING';
          stateTimer = 0;
          this.store.addLog(`${entity.name} manual command: [CORE REBOOT] initiated.`);
        } else {
          this.store.addLog(`${entity.name} manual command: [CORE REBOOT] failed (cooldown).`);
        }
        commandOverride = null;
      } else if (commandOverride === 'PULSE') {
        if (updatedCooldowns.pulse === 0 && nextEnergy >= 50) {
          nextEnergy -= 50;
          updatedCooldowns.pulse = 8.0;
          pulseTriggered = true;
          this.store.addLog(`${entity.name} manual command: [EMP PULSE] executed.`);
        } else {
          this.store.addLog(`${entity.name} manual command: [EMP PULSE] failed (cooldown/energy).`);
        }
        commandOverride = null;
      } else if (commandOverride === 'PLASMA') {
        if (updatedCooldowns.plasma === 0 && nextEnergy >= 45) {
          nextEnergy -= 45;
          updatedCooldowns.plasma = 6.0;
          nextState = 'STRIKING';
          stateTimer = 0;
          this.store.addLog(`${entity.name} manual command: [PLASMA STRIKE] executed.`);
        } else {
          this.store.addLog(`${entity.name} manual command: [PLASMA STRIKE] failed (cooldown/energy).`);
        }
        commandOverride = null;
      }
    }

    // ─── Energy State Machine (Player Only) ───
    if (entity.type === 'PLAYER') {
      if (nextState === 'REBOOTING') {
        stateTimer += deltaTime;
        if (stateTimer >= 3.0) {
          nextState = 'PATROLLING';
          nextEnergy = Math.round(entity.stats.maxEnergy * 0.3);
          rebootSurgeTimer = 3.0;
          stateTimer = 0;
          this.store.addLog(`[SYSTEM] ${entity.name} REBOOT COMPLETE. Power restored to 30%. Energy surge active.`);
        }
      } else {
        // Apply 1.5x surge multiplier to regeneration if post-reboot is active
        const surgeMultiplier = rebootSurgeTimer > 0 ? 1.5 : 1.0;
        if (rebootSurgeTimer > 0) {
          rebootSurgeTimer = Math.max(0, rebootSurgeTimer - deltaTime);
        }

        const regenerationValue = entity.stats.energyRegen * surgeMultiplier * deltaTime;
        const isMoving = VectorMath.length(entity.velocity) > 5;
        const drainValue = isMoving ? entity.stats.energyDrain * deltaTime : 0;

        nextEnergy = Math.max(0, Math.min(entity.stats.maxEnergy, nextEnergy + regenerationValue - drainValue));

        // If energy hits zero, force emergency shutdown/reboot cycle to avoid dead state
        if (nextEnergy <= 0 || entity.stats.energy <= 0) {
          nextState = 'REBOOTING';
          nextEnergy = 0;
          stateTimer = 0;
          this.store.addLog(`[SYSTEM] ${entity.name} ENERGY DEPLETED. Emergency reboot sequence initiated.`);
        }
      }
    }

    return {
      ...entity,
      state: nextState,
      stats: {
        ...entity.stats,
        energy: nextEnergy,
      },
      commandOverride,
      pulseTriggered,
      stateTimer,
      rebootSurgeTimer,
      cooldowns: updatedCooldowns,
    };
  }
}
