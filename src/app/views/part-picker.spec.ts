import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { DroneDiagnosticsPanel } from '../components/drone-diagnostics-panel';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { SquadBayControls } from '../components/squad-bay-controls';
import { PlayerStore } from '../services/player.store';
import { WorkshopStore } from '../services/workshop.store';
import { HardwareWorkshop } from './hardware-workshop';

describe('Workshop part picker', () => {
  let fixture: ComponentFixture<HardwareWorkshop>;
  let root: HTMLElement;
  let workshop: InstanceType<typeof WorkshopStore>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [HardwareWorkshop],
      providers: [provideRouter([])],
    })
      // The 3D turntable needs WebGL, which jsdom lacks; the picker does not depend on it.
      .overrideComponent(HardwareWorkshop, {
        remove: { imports: [DroneDiagnosticsPanel, DroneTurntableComponent, SquadBayControls] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
    workshop = TestBed.inject(WorkshopStore);
    workshop.resetWorkshop();
    workshop.unlockComponent('eng-screamer');
    workshop.addPartToStash('eng-screamer');
    fixture = TestBed.createComponent(HardwareWorkshop);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  function slotToggle(slotId: string): HTMLButtonElement {
    return root.querySelector(`#slot-${slotId}`) as HTMLButtonElement;
  }

  /**
   * WHY: All eight part slots must stay reachable under their old `#slot-*` IDs, and none may
   * open by default, or the phone layout would start with a long list already expanded.
   */
  it('renders all eight slots collapsed with the equipped part named', () => {
    for (const slotId of ['engine', 'hull', 'blade', 'energy-cell', 'reactor', 'processor', 'sensor', 'shield']) {
      expect(slotToggle(slotId)?.getAttribute('aria-expanded')).toBe('false');
    }
    expect(slotToggle('engine').textContent).toContain('Drifter (Basic)');
    expect(slotToggle('shield').textContent).toContain('None');
    expect(root.querySelector('app-part-slot-picker [role="radiogroup"]')).toBeNull();
  });

  /**
   * WHY: This is the point of the feature: before equipping, each unlocked option shows exactly
   * how the Stats panel would change, with gains and losses told apart.
   */
  it('previews stat deltas for each option before equipping', () => {
    slotToggle('engine').click();
    fixture.detectChanges();
    expect(slotToggle('engine').getAttribute('aria-expanded')).toBe('true');
    const equippedRow = root.querySelector('[data-testid="part-option-engine-eng-drifter"]') as HTMLElement;
    expect(equippedRow.getAttribute('aria-checked')).toBe('true');
    expect(equippedRow.textContent).toContain('Equipped');

    const screamerDeltas = root.querySelector('[data-testid="part-deltas-eng-screamer"]') as HTMLElement;
    expect(screamerDeltas.textContent).toContain('+240 u/s');
    const speedChip = Array.from(screamerDeltas.querySelectorAll('span')).find((chip) => chip.textContent?.includes('u/s'))!;
    expect(speedChip.className).toContain('text-emerald-300');
    // Locked engines are not offered.
    expect(root.querySelector('[data-testid="part-option-engine-eng-hauler"]')).toBeNull();
    // Equipping has not happened yet.
    expect(workshop.activeShuriken().engine?.id).toBe('eng-drifter');
  });

  /**
   * WHY: Choosing an option must equip it through the store (so it saves) and close the list,
   * so the player sees the result in the slot header and Stats panel.
   */
  it('equips the chosen part and collapses the slot', () => {
    slotToggle('engine').click();
    fixture.detectChanges();
    (root.querySelector('[data-testid="part-option-engine-eng-screamer"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(workshop.activeShuriken().engine?.id).toBe('eng-screamer');
    expect(slotToggle('engine').getAttribute('aria-expanded')).toBe('false');
    expect(slotToggle('engine').textContent).toContain('Screamer (Speed)');
  });

  /**
   * WHY: Only one list may be open at a time, otherwise the phone layout grows without bound
   * and deltas would be computed for slots the player is not looking at.
   */
  it('keeps at most one slot open', () => {
    slotToggle('engine').click();
    fixture.detectChanges();
    slotToggle('hull').click();
    fixture.detectChanges();
    expect(slotToggle('engine').getAttribute('aria-expanded')).toBe('false');
    expect(slotToggle('hull').getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelectorAll('app-part-slot-picker [role="radiogroup"]').length).toBe(1);
    slotToggle('hull').click();
    fixture.detectChanges();
    expect(root.querySelector('app-part-slot-picker [role="radiogroup"]')).toBeNull();
  });

  /**
   * WHY: The shield is the one optional part slot. "None" must stay selectable and must not be
   * flagged as breaking the build, while removing a shield still previews the lost capacity.
   */
  it('offers None for the optional shield slot without a Cannot deploy flag', () => {
    workshop.unlockComponent('shield-basic');
    slotToggle('shield').click();
    fixture.detectChanges();
    const noneRow = root.querySelector('[data-testid="part-option-shield-none"]') as HTMLElement;
    expect(noneRow.getAttribute('aria-checked')).toBe('true');
    const shieldDeltas = root.querySelector('[data-testid="part-deltas-shield-basic"]') as HTMLElement;
    expect(shieldDeltas.textContent).toContain('+50 shield');
    expect(shieldDeltas.textContent).not.toContain('Cannot deploy');
  });

  /**
   * WHY: Switching bays must close any open list; otherwise the next drone would show deltas
   * computed against a build it does not have.
   */
  it('closes the open slot when the active bay changes', () => {
    workshop.unlockDroneBay(2);
    workshop.fabricateDrone(2);
    slotToggle('engine').click();
    fixture.detectChanges();
    workshop.setActiveShuriken('shuriken-02');
    fixture.detectChanges();
    expect(slotToggle('engine').getAttribute('aria-expanded')).toBe('false');
  });

  /**
   * WHY: Renaming replaces the drone object in the store. That must not count as a bay switch,
   * or any unrelated edit would snap the open list shut while the player is comparing parts.
   */
  it('keeps the slot open across a rename', () => {
    slotToggle('engine').click();
    fixture.detectChanges();
    workshop.renameShuriken('shuriken-01', 'Viper_01');
    fixture.detectChanges();
    expect(slotToggle('engine').getAttribute('aria-expanded')).toBe('true');
  });

  /**
   * WHY: core_mechanics.md 6.8.4. A part with no stash copy shows its fabrication price, takes one
   * tap to fabricate and equip, and charges the run-bound Credits and Scrap exactly once.
   */
  it('fabricates and equips a part with no stash copy, charging its price', () => {
    const player = TestBed.inject(PlayerStore);
    player.wipeRunResources();
    workshop.unlockComponent('hull-carbon');
    player.addResources({ credits: 100, scrap: 50 });
    slotToggle('hull').click();
    fixture.detectChanges();
    const option = root.querySelector('[data-testid="part-option-hull-hull-carbon"]') as HTMLButtonElement;
    expect(root.querySelector('[data-testid="part-price-hull-carbon"]')?.textContent).toContain('48 CR / 24 Scrap');
    expect(option.disabled).toBe(false);

    option.click();
    fixture.detectChanges();

    expect(workshop.activeShuriken().hull?.id).toBe('hull-carbon');
    expect(player.resources().credits).toBe(52);
    expect(player.resources().scrap).toBe(26);
    // The replaced starter hull is unlimited, so nothing returns to the stash.
    expect(workshop.partStash()).toEqual({ 'eng-screamer': 1 });
  });

  /** WHY: an option the player cannot pay for must be disabled, not silently do nothing. */
  it('disables a part that is not in the stash and cannot be paid for', () => {
    TestBed.inject(PlayerStore).wipeRunResources();
    workshop.unlockComponent('hull-carbon');
    slotToggle('hull').click();
    fixture.detectChanges();
    const option = root.querySelector('[data-testid="part-option-hull-hull-carbon"]') as HTMLButtonElement;
    expect(option.disabled).toBe(true);
  });
});
