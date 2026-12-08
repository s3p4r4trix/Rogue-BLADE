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
   * (core_mechanics §3, §7). The Base screen must not block the player behind a gambit, but it
   * should still offer Gambits as a lighter follow-up so default-only drones are a choice.
   */
  it('keeps recommending a mission and offers Gambits when the active drone has no rules', () => {
    const workshop = TestBed.inject(WorkshopStore);
    while (workshop.routines().length > 0) {
      workshop.removeRoutine(0);
    }
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    const step = fixture.nativeElement.querySelector('[data-testid="hub-next-step"]') as HTMLElement;
    const action = fixture.nativeElement.querySelector('[data-testid="hub-next-step-action"]') as HTMLAnchorElement;
    const secondary = fixture.nativeElement.querySelector('[data-testid="hub-next-step-secondary"]') as HTMLAnchorElement;
    expect(step.textContent).toContain('default behavior only');
    expect(action.getAttribute('href')).toBe('/liberation');
    expect(secondary.getAttribute('href')).toBe('/routine');
    expect(secondary.textContent).toContain('a gambit');
  });

  /**
   * WHY: A broken build is the one thing that keeps a drone home. With a single bay and a broken
   * build no drone can deploy, so the Base screen must send the player to the Workshop.
   */
  it('points to the Workshop when the only drone has a broken build', () => {
    const workshop = TestBed.inject(WorkshopStore);
    workshop.equipComponent(workshop.activeShuriken().id, 'engine', null);
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    const action = fixture.nativeElement.querySelector('[data-testid="hub-next-step-action"]') as HTMLAnchorElement;
    expect(action.getAttribute('href')).toBe('/hardware');
    expect(fixture.nativeElement.querySelector('[data-testid="hub-next-step-secondary"]')).toBeNull();
  });

  /**
   * WHY: The starter kit ships with a flight-ready build and starter gambits, so a fresh save
   * must recommend choosing a mission.
   */
  it('recommends a mission for the starter squad', () => {
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    const action = fixture.nativeElement.querySelector('[data-testid="hub-next-step-action"]') as HTMLAnchorElement;
    expect(action.textContent).toContain('Choose a mission');
    expect(action.getAttribute('href')).toBe('/liberation');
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
