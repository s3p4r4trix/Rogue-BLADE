import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';
import { HardwareWorkshop } from './hardware-workshop';
import { LiberationStrike } from './liberation-strike';

describe('Wave 4 Squad UI regressions', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HardwareWorkshop, LiberationStrike],
      providers: [
        provideRouter([
          { path: 'hardware', component: HardwareWorkshop },
          { path: 'routine', component: HardwareWorkshop },
          { path: 'genesis', component: HardwareWorkshop },
          { path: 'hub', component: HardwareWorkshop }
        ])
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    TestBed.inject(WorkshopStore).resetWorkshop();
  });

  it('spawns a SLAVE as SOLO when its MASTER is excluded from the deployed fleet', () => {
    const workshop = TestBed.inject(WorkshopStore);
    const statsService = TestBed.inject(ShurikenStatsService);

    workshop.unlockDroneBay(2);
    workshop.unlockComponent('semi-feral');
    workshop.equipComponent('shuriken-01', 'semiAI', HARDWARE_INVENTORY.semiAIs[0]);
    workshop.setCoordination('shuriken-01', 'MASTER');
    workshop.setCoordination('shuriken-02', 'SLAVE', 'shuriken-01');
    workshop.equipComponent('shuriken-01', 'engine', null);

    const fleet = workshop.availableShurikens();
    const deployedFleet = fleet.filter(
      (drone) => statsService.calculateStats(drone, { fleet }).isDeployable
    );
    expect(deployedFleet.map((d) => d.id)).toEqual(['shuriken-02']);

    const entity = statsService.createPlayerCombatEntity(
      deployedFleet[0],
      [],
      { x: 400, y: 720 },
      deployedFleet
    );
    const soloStats = statsService.calculateStats(deployedFleet[0], { hasActiveMaster: false });

    expect(entity.squadRole).toBe('SOLO');
    expect(entity.masterId).toBeUndefined();
    expect(entity.stats.effectiveReactionTime).toBeCloseTo(soloStats.effectiveReactionTime, 6);
  });

  it('switches activeShurikenId to Bay 2 when configuring Hardware for Bay 2 in LiberationStrike', () => {
    const workshop = TestBed.inject(WorkshopStore);
    workshop.unlockDroneBay(2);
    workshop.setActiveShuriken('shuriken-01');

    const fixture = TestBed.createComponent(LiberationStrike);
    fixture.componentInstance.configureHardware('shuriken-02');

    expect(workshop.activeShurikenId()).toBe('shuriken-02');
  });

  it('keeps HardwareWorkshop.isDeployable invariant across bay tabs', () => {
    const workshop = TestBed.inject(WorkshopStore);
    workshop.unlockDroneBay(2);
    workshop.equipComponent('shuriken-02', 'hull', { ...HARDWARE_INVENTORY.hulls[0], weight: 1500 });

    const fixture = TestBed.createComponent(HardwareWorkshop);

    workshop.setActiveShuriken('shuriken-02');
    const bay2Deployable = fixture.componentInstance.isDeployable();

    workshop.setActiveShuriken('shuriken-01');
    const bay1Deployable = fixture.componentInstance.isDeployable();

    expect(bay1Deployable).toBe(true);
    expect(bay2Deployable).toBe(true);
  });

  it('ignores whitespace-only renames and trims valid renames in HardwareWorkshop', () => {
    const workshop = TestBed.inject(WorkshopStore);
    workshop.unlockDroneBay(2);
    workshop.renameShuriken('shuriken-02', 'Twin-Blade');
    workshop.setActiveShuriken('shuriken-02');

    const fixture = TestBed.createComponent(HardwareWorkshop);

    fixture.componentInstance.rename('shuriken-02', '   ');
    expect(workshop.activeShuriken().name).toBe('Twin-Blade');

    fixture.componentInstance.rename('shuriken-02', '  Nova  ');
    expect(workshop.activeShuriken().name).toBe('Nova');
  });
});
