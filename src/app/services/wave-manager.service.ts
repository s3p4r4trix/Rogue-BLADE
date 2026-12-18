import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { CombatEntity, Vector2D } from '../models/combat-model';
import { MissionContract, MissionDifficulty } from '../models/mission-model';
import { clampToArena } from '../utils/navigation.utils';
import { ShurikenStatsService } from './shuriken-stats.service';

/**
 * Generates tiered multi-wave Zenith enemy compositions and far-edge arena spawn slots
 * per core_mechanics.md Section 6.4.
 */
@Injectable({ providedIn: 'root' })
export class WaveManagerService {
  private readonly statsService = inject(ShurikenStatsService);

  /**
   * Returns total wave count for a given MissionDifficulty tier.
   */
  public getWaveCountForTier(difficulty: MissionDifficulty): number {
    switch (difficulty) {
      case 'Tier I (Low)':
        return 1;
      case 'Tier II (Moderate)':
        return 2;
      case 'Tier III (High)':
      case 'Tier IV (Extreme)':
        return 3;
      default:
        return 1;
    }
  }

  /**
   * Builds the ordered list of enemy template IDs for each sequential wave.
   */
  public buildWavePlan(mission: MissionContract): string[][] {
    const primary = mission.enemyTypeId || 'GUARDIAN_UNIT';

    switch (mission.difficulty) {
      case 'Tier I (Low)':
        return [[primary]];

      case 'Tier II (Moderate)':
        return [
          [primary, 'SCYTHE_DRONE'],
          [primary, primary === 'GUARDIAN_UNIT' ? 'EMP_WARDEN' : 'GUARDIAN_UNIT']
        ];

      case 'Tier III (High)':
        return [
          [primary, 'SCYTHE_DRONE'],
          [primary, 'GUARDIAN_UNIT', 'SCYTHE_DRONE'],
          [primary, 'PHALANX_TANK', 'EMP_WARDEN']
        ];

      case 'Tier IV (Extreme)':
        return [
          [primary, 'GUARDIAN_UNIT', 'SCYTHE_DRONE'],
          [primary, 'PHALANX_TANK', 'EMP_WARDEN'],
          ['PHALANX_TANK', 'EMP_WARDEN', primary]
        ];

      default:
        return [[primary]];
    }
  }

  /**
   * Spawns scaled enemy CombatEntities for a wave along clear top far-edge arena slots.
   */
  public spawnWaveEntities(
    mission: MissionContract,
    templateIds: string[]
  ): CombatEntity[] {
    const positions = this.getSpawnPositions(templateIds.length);
    const totalPerTemplate: Record<string, number> = {};
    for (const id of templateIds) {
      totalPerTemplate[id] = (totalPerTemplate[id] || 0) + 1;
    }

    const seenPerTemplate: Record<string, number> = {};
    return templateIds.map((templateId, index) => {
      const entity = this.statsService.createEnemyCombatEntity(
        mission,
        positions[index],
        templateId
      );

      if (totalPerTemplate[templateId] > 1) {
        seenPerTemplate[templateId] = (seenPerTemplate[templateId] || 0) + 1;
        return {
          ...entity,
          name: `${entity.name} #${seenPerTemplate[templateId]}`
        };
      }
      return entity;
    });
  }

  /**
   * Advances every living Carrier's bay and launches adds (core_mechanics 6.10.1).
   *
   * WHY here: the wave manager already owns hostile creation, and the caps (alive and per fight)
   * keep an uncapped spawner from stopping a fight from settling or crowding a phone screen.
   * Returns the entities with updated bay timers plus any newly launched adds.
   */
  public advanceCarrierBays(
    mission: MissionContract,
    entities: CombatEntity[],
    deltaTime: number
  ): { entities: CombatEntity[]; launched: CombatEntity[] } {
    const cfg = COMBAT_CONFIG.ARCHETYPE_AI.CARRIER;
    const launched: CombatEntity[] = [];
    const updated = entities.map((entity) => {
      if (entity.archetype !== 'CARRIER' || entity.stats.hp <= 0) return entity;

      const launchedCount = entity.carrierLaunchedCount ?? 0;
      const nextTimer = (entity.carrierLaunchTimer ?? -cfg.firstLaunchDelaySeconds + cfg.launchCooldownSeconds) + deltaTime;
      if (nextTimer < cfg.launchCooldownSeconds) {
        return { ...entity, carrierLaunchTimer: nextTimer };
      }

      const addsAlive = entities.filter(
        (candidate) => candidate.carrierParentId === entity.id && candidate.stats.hp > 0
      ).length;
      if (addsAlive >= cfg.maxAddsAlive || launchedCount >= cfg.maxAddsPerFight) {
        // Hold the timer at the threshold so a freed slot launches on the next tick.
        return { ...entity, carrierLaunchTimer: cfg.launchCooldownSeconds };
      }

      const angle = launchedCount * 2.4;
      // Clamped so a Carrier pressed against a wall never launches an add outside the arena.
      const spawnPosition = clampToArena(
        {
          x: entity.position.x + Math.cos(angle) * cfg.launchOffset,
          y: entity.position.y + Math.sin(angle) * cfg.launchOffset
        },
        ENEMY_TEMPLATES[cfg.addTemplateId].radius
      );
      const add = this.statsService.createEnemyCombatEntity(mission, spawnPosition, cfg.addTemplateId);
      launched.push({
        ...add,
        name: `${add.name} (Carrier add)`,
        carrierParentId: entity.id
      });
      return { ...entity, carrierLaunchTimer: 0, carrierLaunchedCount: launchedCount + 1 };
    });
    return { entities: updated, launched };
  }

  private getSpawnPositions(count: number): Vector2D[] {
    if (count <= 1) return [{ x: COMBAT_CONFIG.ARENA_SIZE / 2, y: 90 }];
    if (count === 2) {
      return [
        { x: 310, y: 90 },
        { x: 490, y: 90 }
      ];
    }

    const slots: Vector2D[] = [];
    const margin = 160;
    const usableWidth = COMBAT_CONFIG.ARENA_SIZE - margin * 2;
    const step = usableWidth / Math.max(1, count - 1);
    for (let i = 0; i < count; i++) {
      slots.push({ x: Math.round(margin + i * step), y: 90 });
    }
    return slots;
  }
}
