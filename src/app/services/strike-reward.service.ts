import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, DroneOutcome, StrikeSettlement } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { resolveTopGambitActionId } from '../utils/combat-telemetry.utils';
import { getDroneVitalStatus } from '../utils/squad-display.utils';
import { PlayerStore } from './player.store';
import { ScrapFilterService } from './scrap-filter.service';
import { WorkshopStore } from './workshop.store';

/**
 * Settles post-combat rewards, auto-scrap conversion, multi-wave defeat salvage bonuses,
 * and persistent career metrics across all deployed squad drones.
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
    playerEntities: CombatEntity | CombatEntity[] | undefined,
    enemyName: string,
    waveProgress?: { wavesCleared: number; totalWaves: number }
  ): StrikeSettlement {
    const totalWaves = waveProgress?.totalWaves ?? mission.totalWaves ?? 1;
    const wavesCleared = waveProgress?.wavesCleared ?? (success ? totalWaves : 0);
    const defeatWaveMult =
      1 + wavesCleared * COMBAT_CONFIG.SWARM.WAVE_DEFEAT_SALVAGE_BONUS;

    const rawLoot = success
      ? {
          polymer: this.randomInt(mission.potentialLoot.polymerMin, mission.potentialLoot.polymerMax),
          scrap: this.randomInt(mission.potentialLoot.scrapMin, mission.potentialLoot.scrapMax),
          credits: mission.potentialLoot.creditsBonus
        }
      : {
          polymer: 0,
          scrap: Math.floor(
            Math.max(15, Math.floor(mission.potentialLoot.scrapMin * 0.25)) * defeatWaveMult
          ),
          credits: Math.floor(
            Math.max(10, Math.floor(mission.potentialLoot.creditsBonus * 0.15)) * defeatWaveMult
          )
        };

    const filteredLoot = this.scrapFilterService.applyFilter(rawLoot);
    const convertedPolymerToScrap = Math.max(0, rawLoot.polymer - filteredLoot.polymer);

    this.playerStore.addResources(filteredLoot);

    if (success) {
      this.playerStore.incrementSuccessfulRuns();
    } else {
      this.playerStore.incrementFailedRuns();
    }

    const deployedDrones = Array.isArray(playerEntities)
      ? playerEntities
      : playerEntities
        ? [playerEntities]
        : [];

    let hullRemaining = 0;
    let maxHull = 0;
    const droneOutcomes: DroneOutcome[] = [];

    for (const drone of deployedDrones) {
      const droneHull = Math.max(0, Math.round(drone.stats.hp));
      const droneMaxHull = Math.max(0, Math.round(drone.stats.maxHp));
      const telemetry = drone.telemetry;
      const damageDealt = Math.max(0, Math.round(telemetry?.damageDealt ?? 0));
      const kills = Math.max(0, Math.round(telemetry?.kills ?? 0));
      const damageTaken = Math.max(0, Math.round(telemetry?.damageTaken ?? 0));
      const hitsEvaded = Math.max(0, Math.round(telemetry?.hitsEvaded ?? 0));
      const gambitsTriggered = Math.max(0, Math.round(telemetry?.gambitsTriggered ?? 0));
      const emergencyReboots = Math.max(0, Math.round(telemetry?.emergencyReboots ?? 0));
      const topGambitActionId = resolveTopGambitActionId(telemetry?.gambitCounts, drone.gambits);

      hullRemaining += droneHull;
      maxHull += droneMaxHull;

      droneOutcomes.push({
        id: drone.id,
        name: drone.name,
        squadRole: drone.squadRole ?? 'SOLO',
        hp: droneHull,
        maxHp: droneMaxHull,
        status: getDroneVitalStatus(drone.stats.hp, drone.state),
        damageDealt,
        kills,
        damageTaken,
        hitsEvaded,
        gambitsTriggered,
        topGambitActionId,
        emergencyReboots
      });

      this.workshopStore.recordCombatStats(drone.id, {
        enemiesKilled: kills,
        lostHealth: Math.max(0, droneMaxHull - droneHull),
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
      enemyName,
      wavesCleared,
      totalWaves,
      droneOutcomes
    };
  }

  private randomInt(min: number, max: number): number {
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    return Math.floor(Math.random() * (high - low + 1)) + low;
  }
}
