import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SHURIKEN } from '../data/hardware-inventory.data';
import { DroneRepairService } from './drone-repair.service';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

describe('DroneRepairService', () => {
  let service: DroneRepairService;
  let workshop: any;
  let player: any;
  const maxHp = DEFAULT_SHURIKEN.hull!.maxHp + (DEFAULT_SHURIKEN.engine?.maxHpBonus ?? 0);

  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined
    });
    TestBed.configureTestingModule({ providers: [DroneRepairService] });
    service = TestBed.inject(DroneRepairService);
    workshop = TestBed.inject(WorkshopStore);
    player = TestBed.inject(PlayerStore);
    player.wipeRunResources();
  });

  const hullOf = (id = 'shuriken-01') => workshop.availableShurikens().find((drone: any) => drone.id === id).hp;

  /** WHY: core_mechanics.md 6.8.3. A full repair charges ceil(deficit * 0.5) Scrap and restores the hull. */
  it('should charge half a Scrap per missing HP and restore full hull', () => {
    player.addResources({ scrap: 100 });
    workshop.setHullHp('shuriken-01', maxHp - 36);

    expect(service.repair('shuriken-01')).toBe(true);

    expect(hullOf()).toBe(maxHp);
    expect(player.resources().scrap).toBe(100 - 18);
  });

  /** WHY: a short balance must fail with no partial charge and no partial heal. */
  it('should refuse and charge nothing when Scrap is short', () => {
    player.addResources({ scrap: 5 });
    workshop.setHullHp('shuriken-01', maxHp - 36);

    expect(service.repair('shuriken-01')).toBe(false);

    expect(hullOf()).toBe(maxHp - 36);
    expect(player.resources().scrap).toBe(5);
  });

  /** WHY: partial repair by HP is allowed; it must price only the HP restored. */
  it('should repair a partial amount at the partial price', () => {
    player.addResources({ scrap: 100 });
    workshop.setHullHp('shuriken-01', maxHp - 40);

    expect(service.repair('shuriken-01', 10)).toBe(true);

    expect(hullOf()).toBe(maxHp - 30);
    expect(player.resources().scrap).toBe(95);
  });

  /** WHY: repairing an undamaged or unknown drone must not spend Scrap. */
  it('should not charge for an undamaged or unknown drone', () => {
    player.addResources({ scrap: 50 });
    expect(service.repair('shuriken-01')).toBe(false);
    expect(service.repair('shuriken-09')).toBe(false);
    expect(player.resources().scrap).toBe(50);
  });

  /** WHY: repair-all with a short balance should fix the cheapest drones first rather than none. */
  it('should repair cheapest deficits first when Scrap cannot cover the squad', () => {
    workshop.unlockDroneBay(2);
    workshop.fabricateDrone(2);
    workshop.setHullHp('shuriken-01', maxHp - 60);
    workshop.setHullHp('shuriken-02', maxHp - 10);
    player.addResources({ scrap: 10 });

    expect(service.getSquadRepairScrap()).toBe(35);
    expect(service.repairAll()).toBe(1);

    expect(hullOf('shuriken-02')).toBe(maxHp);
    expect(hullOf('shuriken-01')).toBe(maxHp - 60);
    expect(player.resources().scrap).toBe(5);
  });
});
