import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';
import { GenesisChamber } from './genesis-chamber';
import { Hub } from './hub';
import { LiberationStrike } from './liberation-strike';

describe('Base next step', () => {
  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Hub],
      providers: [provideRouter([])],
    }).compileComponents();
    TestBed.inject(WorkshopStore).resetWorkshop();
  });

  /**
   * WHY: A drone with no gambits still deploys and fights on the documented Base AI
   * (core_mechanics §3, §7). The conditional banner surfaces a soft Tip linking directly to
   * Gambits without duplicating the Missions room card link to /liberation.
   */
  it('shows a Gambits tip without duplicating Missions when the active drone has no rules', () => {
    const workshop = TestBed.inject(WorkshopStore);
    while (workshop.routines().length > 0) {
      workshop.removeRoutine(0);
    }
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    const step = fixture.nativeElement.querySelector('[data-testid="hub-next-step"]') as HTMLElement;
    const action = fixture.nativeElement.querySelector('[data-testid="hub-next-step-action"]') as HTMLAnchorElement;
    expect(step.textContent).toContain('Tip');
    expect(step.textContent).toContain('default behavior only');
    expect(action.getAttribute('href')).toBe('/routine');
    expect(action.textContent).toContain('a gambit');
  });

  /**
   * WHY: A broken build is the one thing that keeps a drone home. With a single bay and a broken
   * build no drone can deploy, so the Base screen shows an amber Build issue pointing to Workshop
   * and updates the Missions card status to "No drones ready".
   */
  it('points to the Workshop with a Build issue banner when the only drone has a broken build', () => {
    const workshop = TestBed.inject(WorkshopStore);
    workshop.equipComponent(workshop.activeShuriken().id, 'engine', null);
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    const step = fixture.nativeElement.querySelector('[data-testid="hub-next-step"]') as HTMLElement;
    const action = fixture.nativeElement.querySelector('[data-testid="hub-next-step-action"]') as HTMLAnchorElement;
    const missionsTelemetry = fixture.nativeElement.querySelector('[data-testid="hub-telemetry-liberation"]') as HTMLElement;
    expect(step.textContent).toContain('Build issue');
    expect(action.getAttribute('href')).toBe('/hardware');
    expect(missionsTelemetry.textContent).toContain('No drones ready');
  });

  /**
   * WHY: The starter kit ships with a flight-ready build and starter gambits, so the conditional
   * banner hides completely (no duplicate /liberation link) while the Missions card reports readiness.
   */
  it('hides the conditional banner and shows squad readiness on the Missions card for the starter squad', () => {
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="hub-next-step"]')).toBeNull();
    const missionsTelemetry = fixture.nativeElement.querySelector('[data-testid="hub-telemetry-liberation"]') as HTMLElement;
    expect(missionsTelemetry.textContent).toContain('Squad ready');
    expect(missionsTelemetry.textContent).toContain('contracts available');
  });
});

describe('Missions squad readiness', () => {
  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [LiberationStrike],
      providers: [provideRouter([])],
    }).compileComponents();
    TestBed.inject(WorkshopStore).resetWorkshop();
  });

  function renderMissions(): HTMLElement {
    const fixture = TestBed.createComponent(LiberationStrike);
    fixture.detectChanges();
    const contract = fixture.nativeElement.querySelector('[role="radio"]') as HTMLButtonElement;
    contract.click();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /**
   * WHY: CombatArena deploys every drone with a valid build (core_mechanics §3). If Missions
   * called a gambit-less drone "Not ready" and blocked launch, the screen would disagree with
   * what actually deploys. It must say Ready, show the soft default-behavior note, and allow launch.
   */
  it('treats a valid build without gambits as ready with a default-behavior note', () => {
    const workshop = TestBed.inject(WorkshopStore);
    while (workshop.routines().length > 0) {
      workshop.removeRoutine(0);
    }
    const root = renderMissions();
    expect(root.querySelector('[data-testid="preflight-readiness"]')?.textContent).toContain('Ready');
    expect(root.querySelector('[data-testid="preflight-readiness"]')?.textContent).not.toContain('Not ready');
    expect(root.querySelector('[data-testid="preflight-default-behavior"]')?.textContent).toContain('Default behavior only');
    const deploy = root.querySelector('[data-testid="deploy-strike"]') as HTMLButtonElement;
    expect(deploy.disabled).toBe(false);
  });

  /**
   * WHY: A broken build is the only thing that keeps a drone home. With one bay and a missing
   * engine nothing can deploy, so launch must stay disabled and the reason must be shown.
   */
  it('blocks launch when the only drone has a broken build', () => {
    const workshop = TestBed.inject(WorkshopStore);
    workshop.equipComponent(workshop.activeShuriken().id, 'engine', null);
    const root = renderMissions();
    expect(root.querySelector('[data-testid="preflight-readiness"]')?.textContent).toContain('Not ready');
    expect(root.querySelector('[data-testid="preflight-default-behavior"]')).toBeNull();
    const deploy = root.querySelector('[data-testid="deploy-strike"]') as HTMLButtonElement;
    expect(deploy.disabled).toBe(true);
  });
});

describe('Research filter tabs', () => {
  /**
   * WHY: The default "Available" view exists to hide finished and locked work. A completed
   * project must move to "Done" and disappear from the default list.
   */
  it('moves a completed project from Available to Done', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [GenesisChamber],
      providers: [provideRouter([])],
    }).compileComponents();
    const research = TestBed.inject(ResearchService);
    research.resetProjects();
    const firstAvailable = research.projects().find((project) => research.arePrerequisitesMet(project))!;
    research.projects.update((projects) =>
      projects.map((project) => (project.id === firstAvailable.id ? { ...project, isCompleted: true } : project)),
    );

    const fixture = TestBed.createComponent(GenesisChamber);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const rowCount = () => root.querySelectorAll('app-research-project-card').length;
    const availableBefore = research.projects().filter(
      (project) => !project.isCompleted && (project.isStarted || research.arePrerequisitesMet(project)),
    ).length;
    expect(rowCount()).toBe(availableBefore);

    const doneTab = Array.from(root.querySelectorAll('[role="tab"]')).find((tab) =>
      tab.textContent?.includes('Done'),
    ) as HTMLButtonElement;
    expect(doneTab.textContent).toContain('1');
    doneTab.click();
    fixture.detectChanges();
    expect(doneTab.getAttribute('aria-selected')).toBe('true');
    expect(rowCount()).toBe(1);
  });
});

@Component({ selector: 'app-stub-page', standalone: true, template: '' })
class StubPage {}

describe('Room tab bar', () => {
  /**
   * WHY: The strike report hosts live combat. Room tabs there would invite leaving mid-fight
   * and would cover the arena controls on phones, so they must hide on that route only.
   */
  it('shows on room pages and hides during the strike report', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: 'hub', component: StubPage },
          { path: 'strike-report', component: StubPage },
        ]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/hub');
    fixture.detectChanges();
    const tabBar = fixture.nativeElement.querySelector('[data-testid="room-tab-bar"]') as HTMLElement;
    expect(tabBar).not.toBeNull();
    expect(tabBar.querySelectorAll('a').length).toBe(5);

    await router.navigateByUrl('/strike-report');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="room-tab-bar"]')).toBeNull();
  });
});
