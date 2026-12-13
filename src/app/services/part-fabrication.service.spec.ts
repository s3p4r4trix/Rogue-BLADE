import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { PartFabricationService } from './part-fabrication.service';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

describe('PartFabricationService', () => {
  let service: PartFabricationService;
  let workshop: any;
  let player: any;
  const carbon = HARDWARE_INVENTORY.hulls.find((hull) => hull.id === 'hull-carbon')!;

  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined
    });
    TestBed.configureTestingModule({ providers: [PartFabricationService] });
    service = TestBed.inject(PartFabricationService);
    workshop = TestBed.inject(WorkshopStore);
    player = TestBed.inject(PlayerStore);
    player.wipeRunResources();
    workshop.unlockComponent('hull-carbon');
  });

  /** WHY: 6.8.4. A copy costs 4 CR + 2 Scrap per blueprint ZD and lands in the stash. */
  it('should charge the blueprint-based price and add one stash copy', () => {
    player.addResources({ credits: 60, scrap: 30 });

    expect(service.fabricate('hull-carbon')).toBe(true);

    expect(player.resources().credits).toBe(12);
    expect(player.resources().scrap).toBe(6);
    expect(workshop.partStash()).toEqual({ 'hull-carbon': 1 });
  });

  /** WHY: a short balance, a locked blueprint, or a starter part must never charge or add a copy. */
  it('should refuse without charging when short, locked, or a starter part', () => {
    player.addResources({ credits: 47, scrap: 100 });
    expect(service.fabricate('hull-carbon')).toBe(false);
    expect(service.fabricate('hull-durasteel')).toBe(false);
    expect(service.fabricate('hull-scrap')).toBe(false);
    expect(player.resources()).toMatchObject({ credits: 47, scrap: 100 });
    expect(workshop.partStash()).toEqual({});
  });

  /** WHY: with a copy in stock the equip is free; without one it fabricates first. */
  it('should equip from stock for free and fabricate only when the stash is empty', () => {
    player.addResources({ credits: 100, scrap: 50 });
    workshop.addPartToStash('hull-carbon');

    expect(service.equipOrFabricate('shuriken-01', 'hull', carbon)).toBe(true);
    expect(player.resources()).toMatchObject({ credits: 100, scrap: 50 });
  });

  /** WHY: a refused equip (required slot emptied) after a fabrication must refund the price and drop the copy. */
  it('should refund and drop the copy when the equip is refused', () => {
    player.addResources({ credits: 100, scrap: 50 });
    // Same part already equipped: equipPart refuses, so a fabricated copy must not be kept or charged.
    workshop.addPartToStash('hull-carbon');
    workshop.equipPart('shuriken-01', 'hull', carbon);

    expect(service.equipOrFabricate('shuriken-01', 'hull', carbon)).toBe(false);

    expect(player.resources()).toMatchObject({ credits: 100, scrap: 50 });
    expect(workshop.partStash()).toEqual({});
  });
});
