import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, DroneOutcome, StrikeSettlement } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { buildGambitImpactRows, resolveTopGambitActionId } from '../utils/combat-telemetry.utils';
import { resolveHullHp } from '../utils/drone-hull.utils';
import {
  computeDefeatSalvage,
  computeRepairScrapCost,
  computeZenithDataReward,
  getWinLoot,
  rollWinLoot,
  isTotalSquadWipe
} from '../utils/economy.utils';
import { getDroneVitalStatus } from '../utils/squad-display.utils';
import { PlayerStore } from './player.store';
import { ScrapFilterService } from './scrap-filter.service';
import { WorkshopStore } from './workshop.store';

/**
 * Settles post-combat rewards, permanent Zenith Data income, total-squad-wipe resolution, auto-scrap conversion, multi-wave defeat salvage bonuses,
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

    // Per-tier loot table as the mean, rolled +/-20% per currency on a win (core_mechanics.md Section 6.8.2): contract, squad power, and run history
    // no longer change the payout. A defeat pays only a salvage share of it, never Polymer.
    const winLoot = success ? rollWinLoot(mission.difficulty) : getWinLoot(mission.difficulty);
    const rawLoot = success
      ? { polymer: winLoot.polymer, scrap: winLoot.scrap, credits: winLoot.credits, zenithData: 0 }
      : { polymer: 0, ...computeDefeatSalvage(mission.difficulty, defeatWaveMult), zenithData: 0 };

    const deployedDrones = Array.isArray(playerEntities)
      ? playerEntities
      : playerEntities
        ? [playerEntities]
        : [];
    const squadWiped = isTotalSquadWipe(
      success,
      deployedDrones.map((drone) => drone.stats.hp)
    );
    const squadKills = deployedDrones.reduce(
      (total, drone) => total + Math.max(0, Math.round(drone.telemetry?.kills ?? 0)),
      0
    );
    const zenithDataEarned = computeZenithDataReward(squadKills, wavesCleared);

    const filteredLoot = this.scrapFilterService.applyFilter(rawLoot);
    const convertedPolymerToScrap = Math.max(0, rawLoot.polymer - filteredLoot.polymer);
    // A wipe forfeits run-bound salvage (Section 6.7.3): awarding it only to zero it a line later
    // would also make the report claim Credits the player never keeps.
    const awardedLoot = squadWiped
      ? { ...filteredLoot, credits: 0, scrap: 0 }
      : filteredLoot;

    this.playerStore.addResources({ ...awardedLoot, zenithData: zenithDataEarned });

    if (success) {
      this.playerStore.incrementSuccessfulRuns();
    } else {
      this.playerStore.incrementFailedRuns();
    }

    let hullRemaining = 0;
    let maxHull = 0;
    const droneOutcomes: DroneOutcome[] = [];
    const storedDrones = this.workshopStore.availableShurikens();
    /** Drones that end this strike alive, with their raw hull HP, to persist (Section 6.8.3). */
    const survivorHulls: { id: string; hp: number }[] = [];
    const destroyedDroneIds: string[] = [];
    let repairScrapDue = 0;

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
        gambitImpact: buildGambitImpactRows(telemetry, drone.gambits),
        emergencyReboots
      });

      // Hull persists between strikes, so lost health is this strike's drop from the stored start HP,
      // not the distance from full (which would recount damage that is still unrepaired).
      const storedDrone = storedDrones.find((candidate) => candidate.id === drone.id);
      const startingHull = storedDrone ? resolveHullHp(storedDrone, drone.stats.maxHp) : drone.stats.maxHp;
      const rawHull = Math.max(0, drone.stats.hp);
      if (rawHull <= 0) {
        destroyedDroneIds.push(drone.id);
      } else {
        survivorHulls.push({ id: drone.id, hp: Math.min(rawHull, drone.stats.maxHp) });
        repairScrapDue += computeRepairScrapCost(drone.stats.maxHp - rawHull);
      }

      this.workshopStore.recordCombatStats(drone.id, {
        enemiesKilled: kills,
        lostHealth: Math.max(0, Math.round(startingHull - rawHull)),
        timeOnline: Math.max(0, Math.round(durationSeconds))
      });
    }

    // Wipe last, after telemetry is recorded, so career stats of the scrapped drones still count.
    let creditsLost = 0;
    let scrapLost = 0;
    if (squadWiped) {
      creditsLost = this.playerStore.resources().credits;
      scrapLost = this.playerStore.resources().scrap;
      this.playerStore.wipeRunResources();
      this.playerStore.resetThreat();
      this.workshopStore.wipeSquad();
    } else {
      // Every settled strike that leaves a drone alive (win, loss, or retreat) adds one Threat Bar tick (Section 6.0).
      this.playerStore.tickThreat();
      // Settled hull HP is stored raw; the destroyed ones are scrapped with their parts and Bay 1
      // refills with a free Starter Kit drone (Section 6.8.3).
      for (const survivor of survivorHulls) {
        this.workshopStore.setHullHp(survivor.id, survivor.hp);
      }
      if (destroyedDroneIds.length > 0) {
        this.workshopStore.scrapDrones(destroyedDroneIds);
      }
    }

    return {
      success,
      durationSeconds,
      creditsEarned: awardedLoot.credits,
      polymerEarned: awardedLoot.polymer,
      scrapEarned: awardedLoot.scrap,
      zenithDataEarned,
      convertedPolymerToScrap,
      squadWiped,
      scrappedDroneIds: squadWiped ? [] : destroyedDroneIds,
      repairScrapDue: squadWiped ? 0 : repairScrapDue,
      creditsLost,
      scrapLost,
      hullRemaining,
      maxHull,
      enemyName,
      wavesCleared,
      totalWaves,
      droneOutcomes
    };
  }
}
