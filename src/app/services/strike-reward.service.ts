import { Injectable, inject } from '@angular/core';
import { CombatEntity, StrikeSettlement } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { PlayerStore } from './player.store';
import { ScrapFilterService } from './scrap-filter.service';
import { WorkshopStore } from './workshop.store';

/**
 * Settles post-combat rewards, auto-scrap conversion, and persistent career metrics.
 * Guarantees defeat still yields partial salvage to prevent economy soft-locks.
 */
@Injectable({ providedIn: 'root' })
export class StrikeRewardService {
  private readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly scrapFilterService = inject(ScrapFilterService);

  /**
   * Computes and awards resources and updates PlayerStore / WorkshopStore telemetry.
   */
  public settleStrike(
    mission: MissionContract,
    success: boolean,
    durationSeconds: number,
    playerEntity: CombatEntity | undefined,
    enemyName: string
  ): StrikeSettlement {
    const rawLoot = success
      ? {
          polymer: this.randomInt(mission.potentialLoot.polymerMin, mission.potentialLoot.polymerMax),
          scrap: this.randomInt(mission.potentialLoot.scrapMin, mission.potentialLoot.scrapMax),
          credits: mission.potentialLoot.creditsBonus
        }
      : {
          polymer: 0,
          scrap: Math.max(15, Math.floor(mission.potentialLoot.scrapMin * 0.25)),
          credits: Math.max(10, Math.floor(mission.potentialLoot.creditsBonus * 0.15))
        };

    const filteredLoot = this.scrapFilterService.applyFilter(rawLoot);
    const convertedPolymerToScrap = Math.max(0, rawLoot.polymer - filteredLoot.polymer);

    this.playerStore.addResources(filteredLoot);

    if (success) {
      this.playerStore.incrementSuccessfulRuns();
    } else {
      this.playerStore.incrementFailedRuns();
    }

    const hullRemaining = Math.max(0, Math.round(playerEntity?.stats.hp ?? 0));
    const maxHull = Math.max(0, Math.round(playerEntity?.stats.maxHp ?? 0));

    if (playerEntity) {
      this.workshopStore.recordCombatStats(playerEntity.id, {
        enemiesKilled: success ? 1 : 0,
        lostHealth: Math.max(0, maxHull - hullRemaining),
        timeOnline: Math.max(0, Math.round(durationSeconds))
      });
    }

    return {
      success,
      durationSeconds,
      creditsEarned: filteredLoot.credits,
      polymerEarned: filteredLoot.polymer,
      scrapEarned: filteredLoot.scrap,
      convertedPolymerToScrap,
      hullRemaining,
      maxHull,
      enemyName
    };
  }

  private randomInt(min: number, max: number): number {
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    return Math.floor(Math.random() * (high - low + 1)) + low;
  }
}
