import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { GambitSlot } from '../components/gambit-slot';
import { TopBar } from '../components/top-bar';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { ResearchService } from '../services/research.service';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';
import { GenesisChamber } from './genesis-chamber';
import { HardwareWorkshop } from './hardware-workshop';
import { LiberationStrike } from './liberation-strike';
import { RoutineCompiler } from './routine-compiler';
import { Settings } from './settings';

describe('UI Menu Audit regressions & keyboard contracts', () => {
  beforeEach(() => {
    globalThis.localStorage?.clear();
    TestBed.resetTestingModule();
  });

  it('Workshop footer flags invalid active bay even when another bay is deployable', async () => {
    await TestBed.configureTestingModule({
      imports: [HardwareWorkshop],
      providers: [provideRouter([])],
    }).compileComponents();

    const store = TestBed.inject(WorkshopStore);
    store.resetWorkshop();
    store.unlockDroneBay(2);
    store.fabricateDrone(2);
    const bay2 = store.availableShurikens()[1];
    store.setActiveShuriken(bay2.id);
    // Make Bay 2 invalid (missing mandatory hull)
    store.equipComponent(bay2.id, 'hull', null);

    const fixture = TestBed.createComponent(HardwareWorkshop);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).not.toContain('Build looks good');
    expect(text).toContain('This drone cannot deploy yet');
  });

  it('RoutineCompiler distinguishes empty slots from missing-sensor errors', async () => {
    await TestBed.configureTestingModule({
      imports: [RoutineCompiler],
      providers: [provideRouter([])],
    }).compileComponents();

    const store = TestBed.inject(WorkshopStore);
    store.resetWorkshop();
    // Clear slot 0 to make it incomplete
    store.clearSlot(0);

    const fixture = TestBed.createComponent(RoutineCompiler);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).not.toContain("Some rules need a sensor this drone doesn't have");
    expect(text).toContain('Incomplete rules are ignored until both If and Then are chosen.');
  });

  it('GambitSlot retains slotted trigger name in select options after sensor is unequipped', async () => {
    await TestBed.configureTestingModule({
      imports: [GambitSlot],
      providers: [provideRouter([])],
    }).compileComponents();

    const store = TestBed.inject(WorkshopStore);
    store.resetWorkshop();
    const drone = store.activeShuriken();
    const emScanner = HARDWARE_INVENTORY.sensors.find((s) => s.name === 'EM Scanner')!;
    const chargingTrigger = store.availableTriggers().find((t) => t.requiredSensor === 'EM Scanner')!;
    store.equipComponent(drone.id, 'sensor', emScanner);
    store.setTrigger(0, chargingTrigger);
    // Swap back to starter Basic Radar
    const basicRadar = HARDWARE_INVENTORY.sensors[0];
    store.equipComponent(drone.id, 'sensor', basicRadar);

    const fixture = TestBed.createComponent(GambitSlot);
    fixture.componentRef.setInput('routine', store.routines()[0]);
    fixture.componentRef.setInput('index', 0);
    fixture.detectChanges();

    const optionLabels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('select option'),
    ).map((el) => el.textContent?.trim() ?? '');
    expect(optionLabels.some((label) => label.includes(chargingTrigger.name))).toBe(true);
  });

  it('caps active gambits and flags over-capacity slots when downgrading processor', async () => {
    await TestBed.configureTestingModule({
      imports: [RoutineCompiler, GambitSlot],
      providers: [provideRouter([])],
    }).compileComponents();

    const store = TestBed.inject(WorkshopStore);
    const statsService = TestBed.inject(ShurikenStatsService);
    store.resetWorkshop();
    const drone = store.activeShuriken();
    const cortex = HARDWARE_INVENTORY.processors.find((p) => p.routineCapacity === 3)!;
    const abacus = HARDWARE_INVENTORY.processors.find((p) => p.routineCapacity === 2)!;

    store.equipComponent(drone.id, 'processor', cortex);
    store.addRoutine();
    store.addRoutine();
    const trigger = store.availableTriggers()[1];
    const action = store.availableActions()[0];
    store.setTrigger(1, trigger);
    store.setAction(1, action);
    store.setTrigger(2, store.availableTriggers()[0]);
    store.setAction(2, action);
    expect(store.routines().length).toBe(3);

    // Downgrading retains all 3 routines in store, but stats/UI cap at 2 and flag slot 3.
    store.equipComponent(drone.id, 'processor', abacus);
    expect(store.routines().length).toBe(3);
    expect(statsService.filterValidRoutines(store.activeShuriken(), store.routines()).length).toBe(2);

    const rcFixture = TestBed.createComponent(RoutineCompiler);
    rcFixture.detectChanges();
    const rcText = (rcFixture.nativeElement as HTMLElement).textContent ?? '';
    expect(rcText).not.toContain('3 of 2 slots used');
    expect(rcText).toContain('2 of 2 slots used');
    expect(rcText).toContain('1 inactive over limit');

    const slotFixture = TestBed.createComponent(GambitSlot);
    slotFixture.componentRef.setInput('routine', store.routines()[2]);
    slotFixture.componentRef.setInput('index', 2);
    slotFixture.detectChanges();
    expect((slotFixture.nativeElement as HTMLElement).querySelector('[data-testid="gambit-capacity-warning"]')).not.toBeNull();
  });

  it('GambitSlot warns when Focus Fire is slotted on a Solo drone and hides warning on Follower', async () => {
    await TestBed.configureTestingModule({
      imports: [GambitSlot],
      providers: [provideRouter([])],
    }).compileComponents();

    const store = TestBed.inject(WorkshopStore);
    store.resetWorkshop();
    store.unlockDroneBay(2);
    store.fabricateDrone(2);
    const [bay1, bay2] = store.availableShurikens();
    const feral = HARDWARE_INVENTORY.semiAIs[0];
    store.equipComponent(bay1.id, 'semiAI', feral);
    store.setCoordination(bay1.id, 'MASTER');

    store.setActiveShuriken(bay2.id);
    const focusFire = store.availableActions().find((a) => a.id === 'act_focus_master_target')!;
    store.setAction(0, focusFire);

    const fixture = TestBed.createComponent(GambitSlot);
    fixture.componentRef.setInput('routine', store.routines()[0]);
    fixture.componentRef.setInput('index', 0);
    fixture.detectChanges();

    const warningEl = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="gambit-role-warning"]');
    expect(warningEl?.textContent).toContain('Follower');

    store.setCoordination(bay2.id, 'SLAVE', bay1.id);
    fixture.componentRef.setInput('routine', store.routines()[0]);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="gambit-role-warning"]')).toBeNull();
  });

  it('GenesisChamber shows completion message when all projects are finished', async () => {
    await TestBed.configureTestingModule({
      imports: [GenesisChamber],
      providers: [provideRouter([])],
    }).compileComponents();

    const research = TestBed.inject(ResearchService);
    research.resetProjects();
    // Mark all projects completed via debug/state snapshot
    const allIds = research.projects().map((p) => p.id);
    for (const id of allIds) {
      const proj = research.projects().find((p) => p.id === id);
      if (proj && !proj.isCompleted) {
        (proj as { isCompleted: boolean }).isCompleted = true;
      }
    }

    const fixture = TestBed.createComponent(GenesisChamber);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('All research projects are complete.');
  });

  it('supports WAI-ARIA arrow navigation on radiogroups and Genesis tablist', async () => {
    await TestBed.configureTestingModule({
      imports: [HardwareWorkshop, LiberationStrike, Settings, GenesisChamber],
      providers: [provideRouter([])],
    }).compileComponents();

    // 1. HardwareWorkshop chassis radiogroup
    const store = TestBed.inject(WorkshopStore);
    store.resetWorkshop();
    const disc = HARDWARE_INVENTORY.formDesigns.find((f) => f.id === 'form-disc')!;
    store.unlockComponent(disc.id);
    store.addPartToStash(disc.id);

    const hwFixture: ComponentFixture<HardwareWorkshop> = TestBed.createComponent(HardwareWorkshop);
    hwFixture.detectChanges();
    const hwRadios = (hwFixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[data-testid="chassis-selector-strip"] [role="radio"]');
    hwRadios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    hwFixture.detectChanges();
    expect(hwRadios[1].getAttribute('aria-checked')).toBe('true');

    // 2. LiberationStrike contracts radiogroup
    const lsFixture = TestBed.createComponent(LiberationStrike);
    lsFixture.detectChanges();
    const lsRadios = (lsFixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]');
    lsRadios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    lsFixture.detectChanges();
    expect(lsRadios[1].getAttribute('aria-checked')).toBe('true');

    // 3. Settings auto-scrap radiogroup
    const stFixture = TestBed.createComponent(Settings);
    stFixture.detectChanges();
    const stRadios = (stFixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radiogroup"] [role="radio"]');
    stRadios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    stFixture.detectChanges();
    expect(stRadios[1].getAttribute('aria-checked')).toBe('true');

    // 4. GenesisChamber filter tablist
    const gcFixture = TestBed.createComponent(GenesisChamber);
    gcFixture.detectChanges();
    const gcTabs = (gcFixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[data-testid="research-filter-tabs"] [role="tab"]');
    gcTabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    gcFixture.detectChanges();
    expect(gcTabs[1].getAttribute('aria-selected')).toBe('true');
  });

  it('TopBar sets aria-current="page" on Settings link when /settings is active', async () => {
    await TestBed.configureTestingModule({
      imports: [TopBar, Settings],
      providers: [provideRouter([{ path: 'settings', component: Settings }, { path: 'hub', component: Settings }])],
    }).compileComponents();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/settings');

    const fixture = TestBed.createComponent(TopBar);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const settingsLink = (fixture.nativeElement as HTMLElement).querySelector('a[href="/settings"]');
    expect(settingsLink?.getAttribute('aria-current')).toBe('page');
  });

  it('GenesisChamber canister fills keep bg-gradient-to-t and reflect real progress height', async () => {
    await TestBed.configureTestingModule({
      imports: [GenesisChamber],
      providers: [provideRouter([])],
    }).compileComponents();

    const workshopStore = TestBed.inject(WorkshopStore);
    workshopStore.resetWorkshop();
    const research = TestBed.inject(ResearchService);
    research.resetProjects();

    const fixture = TestBed.createComponent(GenesisChamber);
    fixture.detectChanges();

    const fills = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="canister-fill"]'),
    );
    expect(fills.length).toBe(4);
    // Bay 1 is unlocked by default (1/5 = 20%); bg-gradient-to-t must not be stripped by NgClass.
    expect(fills[0].classList.contains('bg-gradient-to-t')).toBe(true);
    expect(fills[0].style.height).toBe('20%');
  });

  it('GenesisChamber renders Workshop slot tags on Part blueprints only', async () => {
    await TestBed.configureTestingModule({
      imports: [GenesisChamber],
      providers: [provideRouter([])],
    }).compileComponents();

    const research = TestBed.inject(ResearchService);
    research.resetProjects();

    const fixture = TestBed.createComponent(GenesisChamber);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const haulerTag = root.querySelector('[data-testid="research-card-res-hauler"] [data-testid="blueprint-slot-tag"]');
    const hammerTag = root.querySelector('[data-testid="research-card-res-hammer"] [data-testid="blueprint-slot-tag"]');
    const scannerTag = root.querySelector('[data-testid="research-card-res-em-scanner"] [data-testid="blueprint-slot-tag"]');
    const discTag = root.querySelector('[data-testid="research-card-res-form-disc"] [data-testid="blueprint-slot-tag"]');
    const fusionTag = root.querySelector('[data-testid="research-card-res-fusion"] [data-testid="blueprint-slot-tag"]');
    const carbonTag = root.querySelector('[data-testid="research-card-res-carbon"] [data-testid="blueprint-slot-tag"]');
    const bay2Tag = root.querySelector('[data-testid="research-card-res-bay-2"] [data-testid="blueprint-slot-tag"]');

    expect(haulerTag?.textContent?.trim()).toBe('Engine');
    expect(hammerTag?.textContent?.trim()).toBe('Blade');
    expect(scannerTag?.textContent?.trim()).toBe('Sensor');
    expect(discTag?.textContent?.trim()).toBe('Chassis');
    expect(fusionTag?.textContent?.trim()).toBe('Reactor');
    expect(carbonTag?.textContent?.trim()).toBe('Hull');
    expect(bay2Tag).toBeNull();
  });
});
