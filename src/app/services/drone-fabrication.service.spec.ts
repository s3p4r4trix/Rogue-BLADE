import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerResources } from '../models/player-model';
import { DroneFabricationService } from './drone-fabrication.service';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

describe('DroneFabricationService', () => {
  let service: DroneFabricationService;
  let balance: PlayerResources;
  let emptyBays: number[];
  let mockPlayerStore: { resources: ReturnType<typeof vi.fn>; addResources: ReturnType<typeof vi.fn> };
  let mockWorkshopStore: { emptyBayNumbers: ReturnType<typeof vi.fn>; fabricateDrone: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    balance = { credits: 700, scrap: 350, polymer: 100, zenithData: 0 };
    emptyBays = [2, 3];
    mockPlayerStore = {
      resources: vi.fn(() => balance),
      addResources: vi.fn()
    };
    mockWorkshopStore = {
      emptyBayNumbers: vi.fn(() => emptyBays),
      fabricateDrone: vi.fn(() => true)
    };
    TestBed.configureTestingModule({
      providers: [
        DroneFabricationService,
        { provide: PlayerStore, useValue: mockPlayerStore },
        { provide: WorkshopStore, useValue: mockWorkshopStore }
      ]
    });
    service = TestBed.inject(DroneFabricationService);
  });

  /**
   * WHY: The Genesis panel renders straight from these offers. Each empty bay must show its own
   * curve price and an affordability flag that matches what `fabricate` will accept.
   */
  it('should offer each empty bay at its curve price with a correct affordability flag', () => {
    expect(service.getOffers()).toEqual([
      { bayNumber: 2, cost: { credits: 200, scrap: 100, polymer: 25 }, affordable: true },
      { bayNumber: 3, cost: { credits: 500, scrap: 250, polymer: 55 }, affordable: true }
    ]);
    balance = { ...balance, credits: 499 };
    expect(service.getOffers().map((offer) => offer.affordable)).toEqual([true, false]);
  });

  /**
   * WHY: A successful build must charge exactly the run-bound price, once.
   */
  it('should build the drone and charge the exact Credits and Scrap price', () => {
    expect(service.fabricate(3)).toBe(true);
    expect(mockWorkshopStore.fabricateDrone).toHaveBeenCalledWith(3);
    expect(mockPlayerStore.addResources).toHaveBeenCalledExactlyOnceWith({ credits: -500, scrap: -250, polymer: -55 });
  });

  /**
   * WHY: Store logic must refuse purchases the player cannot make. Being short on either currency,
   * targeting a filled/locked bay, Bay 1, or a non-integer bay must neither build nor charge.
   */
  it.each([
    ['short on Scrap', 2, { credits: 9999, scrap: 99, polymer: 999, zenithData: 0 }],
    ['short on Credits', 2, { credits: 199, scrap: 9999, polymer: 999, zenithData: 0 }],
    ['short on Polymer', 2, { credits: 9999, scrap: 9999, polymer: 24, zenithData: 0 }],
    ['bay is filled or locked', 4, undefined],
    ['Bay 1 is never fabricated', 1, undefined],
    ['fractional bay', 2.5, undefined]
  ])('should refuse without charging when %s', (_label, bay, wallet) => {
    if (wallet) balance = wallet;
    expect(service.fabricate(bay)).toBe(false);
    expect(mockWorkshopStore.fabricateDrone).not.toHaveBeenCalled();
    expect(mockPlayerStore.addResources).not.toHaveBeenCalled();
  });

  /**
   * WHY: If the store rejects the build (a race with another tab or a stale panel), the player
   * must not pay for a drone they did not get.
   */
  it('should not charge when the workshop store rejects the build', () => {
    mockWorkshopStore.fabricateDrone.mockReturnValue(false);
    expect(service.fabricate(2)).toBe(false);
    expect(mockPlayerStore.addResources).not.toHaveBeenCalled();
  });
});
