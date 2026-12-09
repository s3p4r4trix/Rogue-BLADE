import { Injectable, inject } from '@angular/core';
import { ResourceCost } from '../models/player-model';
import { canAffordCost, getDroneFabricationCost, negateCost } from '../utils/economy.utils';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

/** One unlocked, empty bay as the fabrication UI shows it. */
export interface FabricationOffer {
  readonly bayNumber: number;
  readonly cost: ResourceCost;
  readonly affordable: boolean;
}

/**
 * In-run drone fabrication for Bays 2–5 (core_mechanics.md Section 6.7.4).
 * WHY a service: the purchase spans two stores (PlayerStore pays, WorkshopStore builds),
 * and the charge must only happen when the build succeeds.
 */
@Injectable({ providedIn: 'root' })
export class DroneFabricationService {
  private readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);

  /** Every empty unlocked bay with its price and whether the player can pay it now. */
  public getOffers(): FabricationOffer[] {
    const resources = this.playerStore.resources();
    return this.workshopStore.emptyBayNumbers().flatMap((bayNumber) => {
      const cost = getDroneFabricationCost(bayNumber);
      return cost ? [{ bayNumber, cost, affordable: canAffordCost(resources, cost) }] : [];
    });
  }

  /**
   * Charges the run-bound price and fills the bay. Returns false with no charge when the bay
   * is locked, already filled, priceless (Bay 1), or unaffordable.
   */
  public fabricate(bayNumber: number): boolean {
    const cost = getDroneFabricationCost(bayNumber);
    if (!cost) return false;
    if (!this.workshopStore.emptyBayNumbers().includes(bayNumber)) return false;
    if (!canAffordCost(this.playerStore.resources(), cost)) return false;
    if (!this.workshopStore.fabricateDrone(bayNumber)) return false;
    this.playerStore.addResources(negateCost(cost));
    return true;
  }
}
