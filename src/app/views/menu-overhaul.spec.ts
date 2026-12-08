import { Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app';
import { ResearchProjectCard } from '../components/research-project-card';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';
import { GenesisChamber } from './genesis-chamber';
import { Hub } from './hub';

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
   * WHY: A drone with no gambits cannot be marked ready, so the Base screen must send the
   * player to Gambits rather than recommending a mission they cannot meaningfully run.
   */
  it('points to Gambits when the active drone has no rules', () => {
    const workshop = TestBed.inject(WorkshopStore);
    while (workshop.routines().length > 0) {
      workshop.removeRoutine(0);
    }
    const fixture = TestBed.createComponent(Hub);
    fixture.detectChanges();
    const step = fixture.nativeElement.querySelector('[data-testid="hub-next-step"]') as HTMLElement;
    const action = fixture.nativeElement.querySelector('[data-testid="hub-next-step-action"]') as HTMLAnchorElement;
    expect(step.textContent).toContain('a gambit');
    expect(action.getAttribute('href')).toBe('/routine');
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

describe('Research filter tabs', () => {
  /**
   * WHY: The default "Available" view exists to hide finished and locked work. A completed
   * project must move to "Done" and disappear from the default list.
   */
  it('moves a completed project from Available to Done', async () => {
    TestBed.resetTestingModule();
    // The row component uses signal inputs, which this JIT-only vitest setup cannot bind, so rows
    // render as inert elements and are counted rather than inspected.
    await TestBed.configureTestingModule({
      imports: [GenesisChamber],
      providers: [provideRouter([])],
    })
      .overrideComponent(GenesisChamber, {
        remove: { imports: [ResearchProjectCard] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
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
