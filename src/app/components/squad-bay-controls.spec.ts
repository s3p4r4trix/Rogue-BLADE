import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { WorkshopStore } from '../services/workshop.store';
import { SquadBayControls } from './squad-bay-controls';

describe('SquadBayControls phone squad setup', () => {
  let fixture: ComponentFixture<SquadBayControls>;
  let workshop: InstanceType<typeof WorkshopStore>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [SquadBayControls],
      providers: [provideRouter([])],
    }).compileComponents();
    workshop = TestBed.inject(WorkshopStore);
    workshop.resetWorkshop();
  });

  function render(): HTMLElement {
    fixture = TestBed.createComponent(SquadBayControls);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const toggle = (root: HTMLElement) => root.querySelector('[data-testid="squad-setup-toggle"]') as HTMLButtonElement;
  const panel = (root: HTMLElement) => root.querySelector('#squad-setup-panel') as HTMLElement;

  /**
   * WHY: Most drones are Solo, and on a 375px phone the open squad setup pushed the 3D preview
   * and parts below the fold. A Solo drone must start collapsed with a one-line summary.
   */
  it('starts collapsed on phones for a Solo drone with a summary line', () => {
    const root = render();
    expect(toggle(root).getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('[data-testid="squad-setup-summary"]')?.textContent?.trim()).toBe('Solo · No AI module');
    expect(panel(root).classList.contains('max-md:hidden')).toBe(true);
    // Desktop layout is unaffected: the toggle itself is phone-only.
    expect(toggle(root).classList.contains('md:hidden')).toBe(true);
  });

  /**
   * WHY: The disclosure must actually open and close, otherwise phone players could not reach
   * the AI module or role at all.
   */
  it('expands and collapses when the summary is tapped', () => {
    const root = render();
    toggle(root).click();
    fixture.detectChanges();
    expect(toggle(root).getAttribute('aria-expanded')).toBe('true');
    expect(panel(root).classList.contains('max-md:hidden')).toBe(false);
    toggle(root).click();
    fixture.detectChanges();
    expect(toggle(root).getAttribute('aria-expanded')).toBe('false');
  });

  /**
   * WHY: A Leader or Follower link changes how the drone fights. It must never be hidden behind
   * a collapsed panel, so a non-Solo drone opens squad setup automatically.
   */
  it('opens automatically when the drone is a Leader', () => {
    workshop.unlockComponent('semi-feral');
    workshop.equipComponent('shuriken-01', 'semiAI', HARDWARE_INVENTORY.semiAIs[0]);
    workshop.setCoordination('shuriken-01', 'MASTER');
    const root = render();
    expect(toggle(root).getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('[data-testid="squad-setup-summary"]')?.textContent).toContain('Leader');
  });

  /**
   * WHY: A rename or part swap must not collapse a panel the player just opened. Only a bay or
   * role change resets it.
   */
  it('stays open across unrelated drone edits', () => {
    const root = render();
    toggle(root).click();
    fixture.detectChanges();
    workshop.renameShuriken('shuriken-01', 'Viper_01');
    fixture.detectChanges();
    expect(toggle(root).getAttribute('aria-expanded')).toBe('true');
  });
});
