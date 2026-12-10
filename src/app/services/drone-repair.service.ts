import { Injectable, inject } from '@angular/core';
import { computeMaxHullHp, resolveHullHp } from '../utils/drone-hull.utils';
import { computeRepairScrapCost } from '../utils/economy.utils';
import { Shuriken } from '../models/hardware-model';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

/** Hull state of one drone as the Workshop repair UI shows it. */
export interface HullStatus {
  readonly hp: number;
  readonly maxHp: number;
  /** HP missing from the hull (raw, unrounded). */
  readonly deficit: number;
  /** Scrap to restore the whole deficit. */
  readonly fullRepairScrap: number;
}

/**
 * Scrap Repair Deck (core_mechanics.md Section 6.8.3).
 * WHY a service: a repair spans two stores (PlayerStore pays, WorkshopStore heals), and the
 * charge must only happen when the heal is applied, never partially.
 */
@Injectable({ providedIn: 'root' })
export class DroneRepairService {
  private readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);

  /** Hull HP, deficit, and full-repair price of a drone. */
  public getHullStatus(drone: Shuriken): HullStatus {
    const maxHp = computeMaxHullHp(drone.hull, drone.engine);
    const hp = resolveHullHp(drone, maxHp);
    const deficit = Math.max(0, maxHp - hp);
    return { hp, maxHp, deficit, fullRepairScrap: computeRepairScrapCost(deficit) };
  }

  /** Total Scrap to fully repair every drone in the hangar. */
  public getSquadRepairScrap(): number {
    return this.workshopStore
      .availableShurikens()
      .reduce((total, drone) => total + this.getHullStatus(drone).fullRepairScrap, 0);
  }

  /**
   * Restores up to `hpToRestore` HP (all missing HP when omitted) and charges `ceil(hp * 0.5)` Scrap.
   * Returns false with no charge when the drone is unknown, undamaged, or Scrap is short.
   */
  public repair(droneId: string, hpToRestore?: number): boolean {
    const drone = this.workshopStore.availableShurikens().find((candidate) => candidate.id === droneId);
    if (!drone) return false;
    const status = this.getHullStatus(drone);
    const requested = hpToRestore === undefined ? status.deficit : hpToRestore;
    const restored = Math.min(status.deficit, requested);
    if (!Number.isFinite(restored) || restored <= 0) return false;
    const scrapCost = computeRepairScrapCost(restored);
    if (this.playerStore.resources().scrap < scrapCost) return false;
    this.playerStore.addResources({ scrap: -scrapCost });
    this.workshopStore.setHullHp(droneId, restored >= status.deficit ? status.maxHp : status.hp + restored);
    return true;
  }

  /**
   * Repairs every damaged drone, lowest-deficit first so a short balance still fixes as many drones
   * as it can. Returns the number of drones repaired.
   */
  public repairAll(): number {
    const damaged = this.workshopStore
      .availableShurikens()
      .filter((drone) => this.getHullStatus(drone).deficit > 0)
      .sort((left, right) => this.getHullStatus(left).deficit - this.getHullStatus(right).deficit);
    return damaged.reduce((repairedCount, drone) => repairedCount + (this.repair(drone.id) ? 1 : 0), 0);
  }
}
