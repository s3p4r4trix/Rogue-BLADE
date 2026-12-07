import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, Vector2D } from '../models/combat-model';
import { MissionContract, MissionDifficulty } from '../models/mission-model';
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
  public buildWavePlan(mission: MissionContract, successfulRuns: number): string[][] {
    const primary = mission.enemyTypeId || 'GUARDIAN_UNIT';

    switch (mission.difficulty) {
      case 'Tier I (Low)':
        return successfulRuns >= 1 ? [[primary, 'SCYTHE_DRONE']] : [[primary]];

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
    successfulRuns: number,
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
        successfulRuns,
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
