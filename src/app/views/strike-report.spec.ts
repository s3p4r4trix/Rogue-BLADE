import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { CombatArenaComponent } from '../components/combat-arena';
import { CombatTelemetryPanel } from '../components/combat-telemetry-panel';
import { CombatStore } from '../services/combat-store';
import { MissionStore } from '../services/mission.store';
import { StrikeReport } from './strike-report';

describe('StrikeReport leave confirmation and HUD copy', () => {
  let fixture: ComponentFixture<StrikeReport>;
  let root: HTMLElement;
  let missionStore: InstanceType<typeof MissionStore>;
  let combatStore: InstanceType<typeof CombatStore>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [StrikeReport],
      providers: [provideRouter([])],
    })
      // The arena needs WebGL, which jsdom lacks; leaving and HUD copy do not depend on it.
      .overrideComponent(StrikeReport, {
        remove: { imports: [CombatArenaComponent, CombatTelemetryPanel] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
    missionStore = TestBed.inject(MissionStore);
    combatStore = TestBed.inject(CombatStore);
    combatStore.reset();
    missionStore.refreshContracts();
    missionStore.startStrike(missionStore.availableContracts()[0]);
    fixture = TestBed.createComponent(StrikeReport);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  const dialog = () => document.querySelector('[data-testid="leave-confirm"]') ?? root.querySelector('[data-testid="leave-confirm"]');

  /**
   * WHY: Leaving mid-fight used to skip settlement entirely, so the strike stayed active with no
   * retreat recorded. Any exit must now pause the fight and ask first, and must not leave yet.
   */
  it('pauses and asks before leaving mid-fight', async () => {
    const answer = fixture.componentInstance.confirmLeave();
    fixture.detectChanges();
    expect(answer).toBeInstanceOf(Promise);
    expect(combatStore.isPaused()).toBe(true);
    expect(dialog()?.textContent).toContain('Leaving counts as a retreat');
  });

  /**
   * WHY: "Stay and fight" must cancel navigation and restore the exact pause state, so the
   * dialog never silently changes how the fight runs.
   */
  it('cancels the exit and resumes when the player stays', async () => {
    const answer = fixture.componentInstance.confirmLeave() as Promise<boolean>;
    fixture.detectChanges();
    (root.querySelector('[data-testid="leave-confirm-stay"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await expect(answer).resolves.toBe(false);
    expect(combatStore.isPaused()).toBe(false);
    expect(dialog()).toBeNull();
    expect(missionStore.activeStrikeMission()).not.toBeNull();
  });

  /**
   * WHY: A player who paused on purpose and then backs out of leaving must find the fight still
   * paused, not resumed behind their back.
   */
  it('keeps a manual pause after staying', async () => {
    combatStore.setPaused(true);
    const answer = fixture.componentInstance.confirmLeave() as Promise<boolean>;
    fixture.componentInstance.stayInFight();
    await expect(answer).resolves.toBe(false);
    expect(combatStore.isPaused()).toBe(true);
  });

  /**
   * WHY: Confirming must settle a real retreat (failed mission, emergency salvage) exactly like
   * the Retreat button, then clear the strike so it cannot be resumed or exploited later.
   */
  it('retreats, settles, and clears the strike when the player confirms', async () => {
    const answer = fixture.componentInstance.confirmLeave() as Promise<boolean>;
    fixture.detectChanges();
    (root.querySelector('[data-testid="leave-confirm-retreat"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await expect(answer).resolves.toBe(true);
    expect(fixture.componentInstance.settlement()?.success).toBe(false);
    expect(missionStore.activeStrikeMission()).toBeNull();
  });

  /**
   * WHY: Pressing Back twice while the dialog is open must not stack a second dialog or a
   * second pending answer; the second attempt is simply refused.
   */
  it('refuses a second exit attempt while the dialog is open', () => {
    fixture.componentInstance.confirmLeave();
    expect(fixture.componentInstance.confirmLeave()).toBe(false);
  });

  /**
   * WHY: Once the fight is settled there is nothing to lose, so leaving must be immediate, with
   * no dialog, and must clear the finished strike.
   */
  it('leaves freely after the fight is settled', () => {
    fixture.componentInstance.abandon();
    expect(fixture.componentInstance.confirmLeave()).toBe(true);
    expect(missionStore.activeStrikeMission()).toBeNull();
  });

  /**
   * WHY: The copy pass replaced shouted HUD labels ("SPEED: 1X", "OVERLAYS: OFF") with
   * sentence case. The verify recipes drive these exact labels, so they are pinned here.
   */
  it('shows sentence-case arena controls', () => {
    const labels = Array.from(root.querySelectorAll('header button')).map((button) => button.textContent?.trim());
    expect(labels).toEqual(['Pause', 'Speed 1x', 'Overlays off', 'Camera iso', 'Retreat']);
    expect(root.querySelector('[data-testid="strike-leave-base"]')?.textContent?.trim()).toBe('← Base');
    expect(root.querySelector('header')?.className).not.toContain('uppercase');
  });
});
