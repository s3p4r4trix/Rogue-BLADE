import { Injectable, inject } from '@angular/core';
import { Shuriken } from '../models/hardware-model';
import { ResourceCost } from '../models/player-model';
import { canAffordCost, negateCost } from '../utils/economy.utils';
import { getPartFabricationCost } from '../utils/part-stash.utils';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

/**
 * Per-drone part fabrication (core_mechanics.md Section 6.8.4). A researched blueprint only grants
 * the right to build; every copy costs run-bound Credits and Scrap and lands in the Part Stash.
 * WHY a service: the purchase spans two stores, and the charge must only happen when the copy
 * is added.
 */
@Injectable({ providedIn: 'root' })
export class PartFabricationService {
  private readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);

  /** Price of one copy, or null for starter parts, unknown parts, and parts with no blueprint. */
  public getCost(componentId: string): ResourceCost | null {
    return getPartFabricationCost(componentId);
  }

  /** Whether one copy can be fabricated now: the blueprint is unlocked and the balance covers the price. */
  public canFabricate(componentId: string): boolean {
    const cost = this.getCost(componentId);
    return (
      !!cost &&
      this.workshopStore.unlockedComponentIds().includes(componentId) &&
      canAffordCost(this.playerStore.resources(), cost)
    );
  }

  /** Charges the price and adds one copy to the stash. Returns false with no charge when it cannot. */
  public fabricate(componentId: string): boolean {
    const cost = this.getCost(componentId);
    if (!cost || !this.canFabricate(componentId)) return false;
    this.playerStore.addResources(negateCost(cost));
    this.workshopStore.addPartToStash(componentId);
    return true;
  }

  /**
   * Equips a part, fabricating a copy first when the stash holds none. The price is refunded in
   * full if the equip itself is refused, so a failed swap never costs the player.
   */
  public equipOrFabricate<K extends keyof Shuriken>(shurikenId: string, slot: K, component: Shuriken[K]): boolean {
    const incoming = component as { id: string } | null;
    const inStash = incoming ? (this.workshopStore.partStash()[incoming.id] ?? 0) > 0 : false;
    const needsCopy = !!incoming && !inStash && !!this.getCost(incoming.id);
    const cost = needsCopy && incoming ? this.getCost(incoming.id) : null;
    if (needsCopy && incoming && !this.fabricate(incoming.id)) return false;
    if (this.workshopStore.equipPart(shurikenId, slot, component)) return true;
    if (cost) {
      this.playerStore.addResources(cost);
      this.workshopStore.removePartFromStash(incoming!.id);
    }
    return false;
  }
}
