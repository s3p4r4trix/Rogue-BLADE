import { CombatRandomService } from './combat-random.service';
import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { BehaviorContext, CombatEntity } from '../models/combat-model';
import { VectorMath } from '../utils/vector-math.utils';
import { CombatStore } from './combat-store';

export type FocusFireResolution =
  | { valid: false }
  | { valid: true; glitched: false; target: CombatEntity }
  | { valid: true; glitched: true; fallbackTarget: CombatEntity | null };

/**
 * Coordinates Master/Slave linking, iffAccuracy Focus-Fire rolls, 5.0s Chaos Mode,
 * and squad-only < 20% HP emergency withdrawal & boundary extraction.
 */
@Injectable({ providedIn: 'root' })
export class SwarmCoordinatorService {
  private readonly store = inject(CombatStore);
  private readonly combatRandom = inject(CombatRandomService);

  /**
   * Counts active player drones (alive and not WITHDRAWN).
   */
  public countActivePlayerDrones(entities: CombatEntity[]): number {
    return entities.filter(
      (entity) => entity.type === 'PLAYER' && entity.stats.hp > 0 && entity.state !== 'WITHDRAWN'
    ).length;
  }

  /**
   * Advances iffGlitchTimer and chaosTimer, reverting Slaves cleanly to SOLO when Chaos Mode expires.
   */
  public processSwarmTimers(entity: CombatEntity, deltaTime: number): CombatEntity {
    if (entity.type !== 'PLAYER' || entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') {
      return entity;
    }

    const iffGlitchTimer = Math.max(0, (entity.iffGlitchTimer || 0) - deltaTime);
    const prevChaos = entity.chaosTimer || 0;
    const chaosTimer = Math.max(0, prevChaos - deltaTime);

    if (prevChaos > 0 && chaosTimer === 0) {
      this.store.addLog(`[SWARM] ${entity.name}: Chaos Mode ended. Reverted to SOLO.`);
      return {
        ...entity,
        squadRole: 'SOLO',
        masterId: undefined,
        chaosTimer: 0,
        iffGlitchTimer,
        stats: {
          ...entity.stats,
          effectiveReactionTime:
            entity.stats.baseEffectiveReactionTime ?? entity.stats.effectiveReactionTime
        }
      };
    }

    return {
      ...entity,
      iffGlitchTimer,
      chaosTimer
    };
  }

  /**
   * Evaluates Master destruction (5.0s Chaos Mode) vs Master WITHDRAWN (clean SOLO revert)
   * across all linked Slaves.
   */
  public processMasterTransitions(
    previousEntities: CombatEntity[],
    currentEntities: CombatEntity[]
  ): CombatEntity[] {
    const destroyedMasterIds = new Set<string>();
    const withdrawnMasterIds = new Set<string>();

    for (const prev of previousEntities) {
      if (prev.type !== 'PLAYER' || prev.squadRole !== 'MASTER') continue;
      if (prev.stats.hp <= 0 || prev.state === 'WITHDRAWN') continue;

      const curr = currentEntities.find((candidate) => candidate.id === prev.id);
      if (!curr) continue;

      if (curr.stats.hp <= 0) {
        destroyedMasterIds.add(prev.id);
      } else if (curr.state === 'WITHDRAWN') {
        withdrawnMasterIds.add(prev.id);
      }
    }

    if (destroyedMasterIds.size === 0 && withdrawnMasterIds.size === 0) {
      return currentEntities;
    }

    return currentEntities.map((entity) => {
      if (
        entity.type !== 'PLAYER' ||
        entity.squadRole !== 'SLAVE' ||
        !entity.masterId ||
        entity.stats.hp <= 0 ||
        entity.state === 'WITHDRAWN'
      ) {
        return entity;
      }

      if (destroyedMasterIds.has(entity.masterId)) {
        this.store.addLog(
          `[SWARM] ${entity.name}: Chaos Mode (${COMBAT_CONFIG.SWARM.CHAOS_MODE_DURATION.toFixed(1)}s).`
        );
        return {
          ...entity,
          chaosTimer: COMBAT_CONFIG.SWARM.CHAOS_MODE_DURATION,
          iffGlitchTimer: 0,
          activeGambit: null,
          evasionBonus: 0,
          stats: {
            ...entity.stats,
            effectiveReactionTime:
              entity.stats.baseEffectiveReactionTime ?? entity.stats.effectiveReactionTime
          }
        };
      }

      if (withdrawnMasterIds.has(entity.masterId)) {
        this.store.addLog(`[SWARM] ${entity.name}: Leader withdrawn. Reverted to SOLO.`);
        return {
          ...entity,
          squadRole: 'SOLO' as const,
          masterId: undefined,
          chaosTimer: 0,
          iffGlitchTimer: 0,
          stats: {
            ...entity.stats,
            effectiveReactionTime:
              entity.stats.baseEffectiveReactionTime ?? entity.stats.effectiveReactionTime
          }
        };
      }

      return entity;
    });
  }

  /**
   * Performs the iffAccuracy reliability roll for act_focus_master_target (core_mechanics.md Sec 2.H).
   */
  public resolveFocusFireTarget(
    slave: CombatEntity,
    master: CombatEntity,
    context: BehaviorContext,
    randomRoll?: number
  ): FocusFireResolution {
    const masterTarget = context.entities.find(
      (candidate) =>
        candidate.id === master.targetId && candidate.type === 'ENEMY' && candidate.stats.hp > 0
    );
    if (!masterTarget) {
      return { valid: false };
    }

    const roll = (randomRoll ?? this.combatRandom.next()) * 100;
    const accuracy = master.iffAccuracy ?? 100;

    if (roll <= accuracy) {
      return { valid: true, glitched: false, target: masterTarget };
    }

    this.store.addLog(
      `[SWARM] ${slave.name}: IFF Glitch (${COMBAT_CONFIG.SWARM.IFF_GLITCH_DURATION.toFixed(1)}s fallback).`
    );
    return {
      valid: true,
      glitched: true,
      fallbackTarget: this.findNearestEnemy(slave, context)
    };
  }

  /**
   * Triggers < 20% HP FLEEING only when >= 2 active player drones remain.
   * Ensures the final active drone cancels FLEEING and fights to 0 HP.
   */
  public applySquadWithdrawalTriggers(entities: CombatEntity[]): CombatEntity[] {
    const activeCount = this.countActivePlayerDrones(entities);

    if (activeCount < 2) {
      return entities.map((entity) =>
        entity.type === 'PLAYER' && entity.state === 'FLEEING' && entity.stats.hp > 0
          ? { ...entity, state: 'PATROLLING' as const, stateTimer: 0 }
          : entity
      );
    }

    return entities.map((entity) => {
      if (
        entity.type !== 'PLAYER' ||
        entity.stats.hp <= 0 ||
        entity.state === 'FLEEING' ||
        entity.state === 'WITHDRAWN' ||
        entity.state === 'REBOOTING' ||
        entity.state === 'STUNNED'
      ) {
        return entity;
      }

      if (
        entity.stats.maxHp > 0 &&
        entity.stats.hp / entity.stats.maxHp < COMBAT_CONFIG.SWARM.WITHDRAWAL_HP_THRESHOLD
      ) {
        this.store.addLog(`[STATE] ${entity.name}: FLEEING`);
        return {
          ...entity,
          state: 'FLEEING' as const,
          stateTimer: 0,
          activeGambit: null,
          evasionBonus: 0
        };
      }

      return entity;
    });
  }

  /**
   * Extracts FLEEING drones within 30u of any arena edge into WITHDRAWN,
   * preserving at least 1 active drone if multiple were fleeing simultaneously.
   */
  public processBoundaryExtractions(entities: CombatEntity[]): CombatEntity[] {
    let remainingActive = this.countActivePlayerDrones(entities);

    return entities.map((entity) => {
      if (entity.type !== 'PLAYER' || entity.state !== 'FLEEING' || entity.stats.hp <= 0) {
        return entity;
      }

      if (remainingActive < 2) {
        return { ...entity, state: 'PATROLLING' as const, stateTimer: 0 };
      }

      const edgeDistance = Math.min(
        entity.position.x,
        COMBAT_CONFIG.ARENA_SIZE - entity.position.x,
        entity.position.y,
        COMBAT_CONFIG.ARENA_SIZE - entity.position.y
      );

      if (edgeDistance <= COMBAT_CONFIG.SWARM.WITHDRAWAL_EDGE_RADIUS) {
        remainingActive--;
        this.store.addLog(`[SWARM] ${entity.name}: Withdrawn.`);
        return {
          ...entity,
          state: 'WITHDRAWN' as const,
          stateTimer: 0,
          velocity: { x: 0, y: 0 },
          stats: { ...entity.stats, speed: 0 },
          activeGambit: null,
          evasionBonus: 0,
          targetId: undefined,
          stuckTimer: 0,
          escapeTimer: undefined,
          escapeDirection: undefined
        };
      }

      return entity;
    });
  }

  private findNearestEnemy(entity: CombatEntity, context: BehaviorContext): CombatEntity | null {
    if (context.currentTarget && context.currentTarget.stats.hp > 0) {
      return context.currentTarget;
    }

    let nearest: CombatEntity | null = null;
    let minDist = Infinity;
    for (const candidate of context.entities) {
      if (candidate.type !== 'ENEMY' || candidate.stats.hp <= 0) continue;
      const d = VectorMath.dist(entity.position, candidate.position);
      if (d < minDist) {
        minDist = d;
        nearest = candidate;
      }
    }
    return nearest;
  }
}
