import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { CombatTelemetryPanel } from '../components/combat-telemetry-panel';
import { DroneDiagnosticsPanel } from '../components/drone-diagnostics-panel';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { ResearchProjectCard } from '../components/research-project-card';
import { SquadBayControls } from '../components/squad-bay-controls';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CombatStore } from '../services/combat-store';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';
import { GenesisChamber } from './genesis-chamber';
import { HardwareWorkshop } from './hardware-workshop';
import { LiberationStrike } from './liberation-strike';
import { Settings } from './settings';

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

  /**
   * WHY: CSS transition-all duration-200 restarts on every 60fps energy update, causing the
   * rendered energy bar width to lag near 100% while EN text shows 42/100.
   */
  it('renders exact energy bar width without transition-all lag in CombatTelemetryPanel', () => {
    const workshop = TestBed.inject(WorkshopStore);
    const statsService = TestBed.inject(ShurikenStatsService);
    const combatStore = TestBed.inject(CombatStore);

    const drone = statsService.createPlayerCombatEntity(
      workshop.availableShurikens()[0],
      [],
      { x: 400, y: 700 }
    );
    combatStore.setEntities([
      {
        ...drone,
        stats: { ...drone.stats, energy: 42, maxEnergy: 100 }
      }
    ]);

    const fixture = TestBed.createComponent(CombatTelemetryPanel);
    fixture.detectChanges();

    const droneRow = fixture.nativeElement.querySelector('[data-testid="drone-row"]') as HTMLElement;
    expect(droneRow.textContent).toContain('EN 42/100');

    const energyFill = droneRow.querySelector('.bg-cyan-400') as HTMLElement;
    expect(energyFill.style.width).toBe('42%');
    expect(energyFill.classList.contains('transition-all')).toBe(false);
    expect(energyFill.classList.contains('duration-200')).toBe(false);
  });
});

describe('Milestone 2.6 Substrata UI regressions', () => {
  it('renders 5 canonical chassis selector cards in HardwareWorkshop and equips unlocked forms', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [HardwareWorkshop],
      providers: [provideRouter([])]
    })
      .overrideComponent(HardwareWorkshop, {
        remove: { imports: [DroneDiagnosticsPanel, DroneTurntableComponent, SquadBayControls] },
        add: { schemas: [NO_ERRORS_SCHEMA] }
      })
      .compileComponents();

    const workshop = TestBed.inject(WorkshopStore);
    workshop.resetWorkshop();
    workshop.unlockComponent('form-sphere');

    const fixture = TestBed.createComponent(HardwareWorkshop);
    fixture.detectChanges();

    const strip = fixture.nativeElement.querySelector('[data-testid="chassis-selector-strip"]') as HTMLElement;
    expect(strip).not.toBeNull();
    expect(strip.querySelectorAll('button[role="radio"]').length).toBe(5);

    const daggerBtn = strip.querySelector('[data-testid="chassis-card-dagger"]') as HTMLButtonElement;
    const sphereBtn = strip.querySelector('[data-testid="chassis-card-sphere"]') as HTMLButtonElement;
    expect(daggerBtn.disabled).toBe(true);
    expect(sphereBtn.disabled).toBe(false);

    sphereBtn.click();
    fixture.detectChanges();
    expect(workshop.activeShuriken().formDesign?.shape).toBe('sphere');
  });

  it('toggles Room Backdrops ON/OFF in Settings and updates PlayerStore and body classes', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [provideRouter([])]
    }).compileComponents();

    const playerStore = TestBed.inject(PlayerStore);
    playerStore.setRoomBackdropsEnabled(true);

    const fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector('[data-testid="room-backdrops-toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(toggle.textContent).toContain('On');
    expect(document.body.classList.contains('theme-substrata')).toBe(true);

    toggle.click();
    fixture.detectChanges();
    expect(playerStore.roomBackdropsEnabled()).toBe(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.textContent).toContain('Off');
    expect(document.body.classList.contains('substrata-backdrops-off')).toBe(true);
  });

  it('renders Monolith Decoder stage and 4 Containment Canisters in GenesisChamber', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [GenesisChamber],
      providers: [provideRouter([])]
    })
      .overrideComponent(GenesisChamber, {
        remove: { imports: [ResearchProjectCard] },
        add: { schemas: [NO_ERRORS_SCHEMA] }
      })
      .compileComponents();

    const fixture = TestBed.createComponent(GenesisChamber);
    fixture.detectChanges();

    const monolith = fixture.nativeElement.querySelector('[data-testid="monolith-decoder-stage"]') as HTMLElement;
    const canisters = fixture.nativeElement.querySelector('[data-testid="containment-canister-strip"]') as HTMLElement;
    expect(monolith).not.toBeNull();
    expect(monolith.textContent).toContain('MONOLITH STANDBY');
    expect(canisters).not.toBeNull();
    expect(canisters.querySelectorAll('.grid > div').length).toBe(4);
  });
});
