import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { CombatArenaComponent } from '../components/combat-arena';
import { CombatTelemetryPanel } from '../components/combat-telemetry-panel';
import { DroneOutcome, StrikeSettlement } from '../models/combat-model';
import { CombatStore } from '../services/combat-store';
import { MissionStore } from '../services/mission.store';
import { StrikeReport } from './strike-report';

const makeOutcome = (overrides: Partial<DroneOutcome> & Pick<DroneOutcome, 'id' | 'name' | 'squadRole' | 'status' | 'hp' | 'maxHp'>): DroneOutcome => ({
  damageDealt: 0,
  kills: 0,
  damageTaken: 0,
  hitsEvaded: 0,
  gambitsTriggered: 0,
  topGambitActionId: null,
  gambitImpact: [],
  emergencyReboots: 0,
  ...overrides
});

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

  /**
   * WHY: Keyboard players tabbing inside the modal alertdialog must stay trapped between
   * "Stay and fight" and "Retreat and leave" instead of reaching arena buttons behind it.
   */
  it('traps Tab and Shift+Tab inside the leave confirmation dialog', () => {
    fixture.componentInstance.confirmLeave();
    fixture.detectChanges();

    const stayButton = root.querySelector('[data-testid="leave-confirm-stay"]') as HTMLButtonElement;
    const retreatButton = root.querySelector('[data-testid="leave-confirm-retreat"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(stayButton);

    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true
    });
    stayButton.dispatchEvent(shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(retreatButton);

    const tabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true
    });
    retreatButton.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(stayButton);
  });

  /**
   * WHY: Closing the leave dialog without leaving must return keyboard focus to the trigger
   * element (such as ← Base) rather than dropping focus onto document.body.
   */
  it('restores focus to the trigger element when the leave dialog closes', async () => {
    const baseLink = root.querySelector('[data-testid="strike-leave-base"]') as HTMLAnchorElement;
    baseLink.focus();
    expect(document.activeElement).toBe(baseLink);

    const answer = fixture.componentInstance.confirmLeave() as Promise<boolean>;
    fixture.detectChanges();
    const stayButton = root.querySelector('[data-testid="leave-confirm-stay"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(stayButton);

    stayButton.click();
    fixture.detectChanges();
    await expect(answer).resolves.toBe(false);
    expect(document.activeElement).toBe(baseLink);
  });

  /**
   * WHY: The settlement card must follow the substrata-panel / sx-btn design language,
   * use sentence-case status labels (Active / Withdrawn / Destroyed), and keep monospace
   * strictly on .sx-readout values.
   */
  it('renders the redesigned settlement card with sentence-case squad outcomes', () => {
    fixture.componentInstance.settlement.set({
      success: true,
      enemyName: 'Zenith Sentry',
      durationSeconds: 18.4,
      hullRemaining: 82,
      maxHull: 100,
      wavesCleared: 2,
      totalWaves: 2,
      creditsEarned: 120,
      polymerEarned: 15,
      scrapEarned: 40,
      convertedPolymerToScrap: 0,
      zenithDataEarned: 0,
      squadWiped: false,
      scrappedDroneIds: [],
      repairScrapDue: 0,
      creditsLost: 0,
      scrapLost: 0,
      droneOutcomes: [
        makeOutcome({ id: 'shuriken-01', name: 'Vanguard-1', squadRole: 'MASTER', status: 'ACTIVE', hp: 82, maxHp: 100 }),
        makeOutcome({ id: 'shuriken-02', name: 'Scout-2', squadRole: 'SLAVE', status: 'WITHDRAWN', hp: 12, maxHp: 80 })
      ]
    });
    fixture.detectChanges();

    const card = root.querySelector('[data-testid="settlement-card"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.className).toContain('substrata-panel');
    expect(card.className).toContain('sx-accent-emerald');
    expect(card.textContent).toContain('Mission complete');
    expect(card.querySelector('[data-testid="settlement-status-chip"]')?.textContent?.trim()).toBe('Victory');
    expect(card.textContent).toContain('Active');
    expect(card.textContent).toContain('Withdrawn');
    expect(card.textContent).not.toContain('ACTIVE');
    expect(card.textContent).not.toContain('WITHDRAWN');

    const exitButtons = Array.from(card.querySelectorAll('div.grid > button'));
    expect(exitButtons.map((b) => b.textContent?.trim())).toEqual(['Next mission', 'Research', 'Workshop']);
    for (const btn of exitButtons) {
      expect(btn.className).toContain('sx-btn');
    }
  });

  /**
   * WHY: Milestone 2.7 Observe & Learn requires a compact 3-stat summary visible per drone
   * row (`Damage + share %`, `Kills`, `Gambits`) and an accessible >= 44px expandable
   * breakdown (`Damage taken`, `Hits evaded`, `Top gambit`, `Reboots`).
   */
  it('renders 3-stat squad outcome summary and expands/collapses per-drone breakdown', () => {
    fixture.componentInstance.settlement.set({
      success: true,
      enemyName: 'Zenith Sentry',
      durationSeconds: 24.5,
      hullRemaining: 140,
      maxHull: 200,
      wavesCleared: 2,
      totalWaves: 2,
      creditsEarned: 150,
      polymerEarned: 25,
      scrapEarned: 45,
      convertedPolymerToScrap: 0,
      zenithDataEarned: 0,
      squadWiped: false,
      scrappedDroneIds: [],
      repairScrapDue: 0,
      creditsLost: 0,
      scrapLost: 0,
      droneOutcomes: [
        makeOutcome({
          id: 'shuriken-01',
          name: 'Vanguard-1',
          squadRole: 'MASTER',
          status: 'ACTIVE',
          hp: 90,
          maxHp: 100,
          damageDealt: 150,
          kills: 2,
          damageTaken: 25,
          hitsEvaded: 4,
          gambitsTriggered: 6,
          topGambitActionId: 'act_kinetic_ram',
          gambitImpact: [
            { actionId: 'act_kinetic_ram', fires: 3, damageDealt: 90, damageAvoided: 0, hitsAvoided: 0 },
            { actionId: 'act_shield_flare', fires: 1, damageDealt: 0, damageAvoided: 24, hitsAvoided: 2 }
          ],
          emergencyReboots: 1
        }),
        makeOutcome({
          id: 'shuriken-02',
          name: 'Scout-2',
          squadRole: 'SLAVE',
          status: 'WITHDRAWN',
          hp: 50,
          maxHp: 100,
          damageDealt: 50,
          kills: 0,
          damageTaken: 60,
          hitsEvaded: 2,
          gambitsTriggered: 0,
          topGambitActionId: null,
          gambitImpact: [],
          emergencyReboots: 0
        })
      ]
    });
    fixture.detectChanges();

    const rows = Array.from(root.querySelectorAll('[data-testid="outcome-row"]'));
    expect(rows.length).toBe(2);

    const row1Toggle = rows[0].querySelector('[data-testid="outcome-toggle"]') as HTMLButtonElement;
    const row2Toggle = rows[1].querySelector('[data-testid="outcome-toggle"]') as HTMLButtonElement;
    expect(row1Toggle.className).toContain('min-h-[44px]');
    expect(row1Toggle.getAttribute('aria-expanded')).toBe('false');
    expect(row2Toggle.getAttribute('aria-expanded')).toBe('false');
    expect(rows[0].querySelector('[data-testid="outcome-breakdown"]')).toBeNull();

    // Always-visible 3-stat summary line (150/200 = 75%, 50/200 = 25%)
    expect(rows[0].querySelector('[data-testid="outcome-damage-dealt"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('150 (75%)');
    expect(rows[0].querySelector('[data-testid="outcome-kills"]')?.textContent?.trim()).toBe('2');
    expect(rows[0].querySelector('[data-testid="outcome-gambits"]')?.textContent?.trim()).toBe('6');
    expect(rows[1].querySelector('[data-testid="outcome-damage-dealt"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('50 (25%)');

    // Expand row 1 only
    row1Toggle.click();
    fixture.detectChanges();
    expect(row1Toggle.getAttribute('aria-expanded')).toBe('true');
    expect(row2Toggle.getAttribute('aria-expanded')).toBe('false');
    const breakdown1 = rows[0].querySelector('[data-testid="outcome-breakdown"]') as HTMLElement;
    expect(breakdown1).not.toBeNull();
    expect(breakdown1.querySelector('[data-testid="outcome-damage-taken"]')?.textContent?.trim()).toBe('25');
    expect(breakdown1.querySelector('[data-testid="outcome-hits-evaded"]')?.textContent?.trim()).toBe('4');
    expect(breakdown1.querySelector('[data-testid="outcome-top-gambit"]')?.textContent?.trim()).toBe('Kinetic Ram');
    expect(breakdown1.querySelector('[data-testid="outcome-reboots"]')?.textContent?.trim()).toBe('1');
    // Impact rows: movement rule shows a dash, defensive rule shows exact avoided damage
    const impactRows = Array.from(breakdown1.querySelectorAll('[data-testid="outcome-gambit-row"]'));
    expect(impactRows.length).toBe(2);
    expect(impactRows[0].querySelector('[data-testid="gambit-row-dealt"]')?.textContent?.trim()).toBe('90 dealt');
    expect(impactRows[0].querySelector('[data-testid="gambit-row-avoided"]')?.textContent?.trim()).toBe('—');
    expect(impactRows[1].querySelector('[data-testid="gambit-row-avoided"]')?.textContent?.trim()).toBe('24 avoided');
    expect(rows[1].querySelector('[data-testid="outcome-breakdown"]')).toBeNull();

    // Expand row 2 (shows None when 0 gambits triggered), collapse row 1
    row2Toggle.click();
    row1Toggle.click();
    fixture.detectChanges();
    expect(row1Toggle.getAttribute('aria-expanded')).toBe('false');
    expect(row2Toggle.getAttribute('aria-expanded')).toBe('true');
    expect(rows[0].querySelector('[data-testid="outcome-breakdown"]')).toBeNull();
    expect(rows[1].querySelector('[data-testid="outcome-top-gambit"]')?.textContent?.trim()).toBe('None');
    expect(rows[1].querySelector('[data-testid="outcome-gambit-impact"]')).toBeNull();
  });

  /**
   * WHY: The page shell and header controls must share the Substrata room stage vocabulary
   * (`substrata-room-stage`, `sx-page-header`, `.sx-btn`) instead of the legacy green-on-black shell.
   */
  it('uses the Substrata room stage shell and sx-btn header controls', () => {
    const stage = root.firstElementChild as HTMLElement;
    expect(stage.className).toContain('substrata-room-stage');
    expect(stage.className).toContain('sx-accent-rose');
    expect(stage.className).not.toContain('bg-black');
    expect(stage.className).not.toContain('text-green-400');

    const header = root.querySelector('header') as HTMLElement;
    expect(header.className).toContain('sx-page-header');

    const baseLink = root.querySelector('[data-testid="strike-leave-base"]') as HTMLAnchorElement;
    expect(baseLink.className).toContain('sx-btn');
    for (const button of Array.from(header.querySelectorAll('button'))) {
      expect(button.className).toContain('sx-btn');
    }
  });

  /**
   * WHY: Defeat/retreat and total squad wipes must clearly switch to rose salvage hierarchy,
   * show 0 surviving drones, and render Auto-Scrap conversion only when Polymer was converted.
   */
  it('renders defeat salvage, squad wipe, and Auto-Scrap notice when applicable', () => {
    fixture.componentInstance.settlement.set({
      success: false,
      enemyName: 'Zenith Phalanx',
      durationSeconds: 42.3,
      hullRemaining: 0,
      maxHull: 240,
      wavesCleared: 1,
      totalWaves: 3,
      creditsEarned: 45,
      polymerEarned: 3,
      scrapEarned: 28,
      convertedPolymerToScrap: 6,
      zenithDataEarned: 0,
      squadWiped: false,
      scrappedDroneIds: [],
      repairScrapDue: 0,
      creditsLost: 0,
      scrapLost: 0,
      droneOutcomes: [
        makeOutcome({ id: 'shuriken-01', name: 'Vanguard-1', squadRole: 'MASTER', status: 'DESTROYED', hp: 0, maxHp: 120 }),
        makeOutcome({ id: 'shuriken-02', name: 'Scout-2', squadRole: 'SLAVE', status: 'DESTROYED', hp: 0, maxHp: 120 })
      ]
    });
    fixture.detectChanges();

    const card = root.querySelector('[data-testid="settlement-card"]') as HTMLElement;
    expect(card.className).toContain('sx-accent-rose');
    expect(card.querySelector('[data-testid="settlement-status-chip"]')?.textContent?.trim()).toBe('Salvage only');
    expect(card.textContent).toContain('Mission failed: emergency salvage recovered');
    expect(card.querySelector('[data-testid="settlement-surviving-count"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('0/2 survived');
    expect(card.querySelector('[data-testid="auto-scrap-notice"]')?.textContent).toContain('Converted 6 Polymer into Scrap.');

    fixture.componentInstance.settlement.update((prev) => (prev ? { ...prev, convertedPolymerToScrap: 0 } : prev));
    fixture.detectChanges();
    expect(card.querySelector('[data-testid="auto-scrap-notice"]')).toBeNull();
  });

  /**
   * WHY: Full 5-drone squads must render B1-B5 outcome rows with role chips, status labels,
   * and clamped HP meters without dropping or mislabeling any bay.
   */
  it('renders all 5 drone outcome rows with roles and clamped hull meters', () => {
    fixture.componentInstance.settlement.set({
      success: true,
      enemyName: 'Zenith Overlord',
      durationSeconds: 61.0,
      hullRemaining: 210,
      maxHull: 500,
      wavesCleared: 3,
      totalWaves: 3,
      creditsEarned: 400,
      polymerEarned: 55,
      scrapEarned: 90,
      convertedPolymerToScrap: 0,
      zenithDataEarned: 0,
      squadWiped: false,
      scrappedDroneIds: [],
      repairScrapDue: 0,
      creditsLost: 0,
      scrapLost: 0,
      droneOutcomes: [
        makeOutcome({ id: 'shuriken-01', name: 'Alpha-Prime', squadRole: 'MASTER', status: 'ACTIVE', hp: 90, maxHp: 100 }),
        makeOutcome({ id: 'shuriken-02', name: 'Beta-Wing', squadRole: 'SLAVE', status: 'ACTIVE', hp: 70, maxHp: 100 }),
        makeOutcome({ id: 'shuriken-03', name: 'Gamma-Edge', squadRole: 'SLAVE', status: 'WITHDRAWN', hp: 15, maxHp: 100 }),
        makeOutcome({ id: 'shuriken-04', name: 'Delta-Dart', squadRole: 'SLAVE', status: 'DESTROYED', hp: 0, maxHp: 100 }),
        makeOutcome({ id: 'shuriken-05', name: 'Epsilon-Solo', squadRole: 'SOLO', status: 'ACTIVE', hp: 35, maxHp: 100 })
      ]
    });
    fixture.detectChanges();

    const rows = Array.from(root.querySelectorAll('[data-testid="outcome-row"]'));
    expect(rows.length).toBe(5);
    expect(rows.map((row) => row.textContent?.includes('B1') || row.textContent?.includes('B2') || row.textContent?.includes('B3') || row.textContent?.includes('B4') || row.textContent?.includes('B5'))).toEqual([true, true, true, true, true]);
    expect(root.querySelector('[data-testid="settlement-surviving-count"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('4/5 survived');
    expect(fixture.componentInstance.hullPercent(150, 100)).toBe(100);
    expect(fixture.componentInstance.hullPercent(-10, 100)).toBe(0);
    expect(fixture.componentInstance.hullPercent(50, 0)).toBe(0);
  });

  /**
   * WHY: Pressing Escape inside the leave confirmation modal must stay in the fight
   * and return focus to the trigger element, matching Tab focus-trap expectations.
   */
  it('closes the leave dialog on Escape and restores focus', async () => {
    const baseLink = root.querySelector('[data-testid="strike-leave-base"]') as HTMLAnchorElement;
    baseLink.focus();

    const answer = fixture.componentInstance.confirmLeave() as Promise<boolean>;
    fixture.detectChanges();
    const leaveDialogEl = dialog() as HTMLElement;
    leaveDialogEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();

    await expect(answer).resolves.toBe(false);
    expect(dialog()).toBeNull();
    expect(combatStore.isPaused()).toBe(false);
    expect(document.activeElement).toBe(baseLink);
  });

  /**
   * WHY: Clicking the modal backdrop drops focus onto document.body; Escape and Tab must still
   * close or trap focus back inside the dialog via document-level keydown handling.
   */
  it('handles Escape and Tab when focus is on document.body while leave dialog is open', async () => {
    const baseLink = root.querySelector('[data-testid="strike-leave-base"]') as HTMLAnchorElement;
    baseLink.focus();

    const answer = fixture.componentInstance.confirmLeave() as Promise<boolean>;
    fixture.detectChanges();

    const stayButton = root.querySelector('[data-testid="leave-confirm-stay"]') as HTMLButtonElement;
    stayButton.blur();
    expect(document.activeElement).toBe(document.body);

    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.body.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(stayButton);

    stayButton.blur();
    const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escEvent);
    fixture.detectChanges();

    await expect(answer).resolves.toBe(false);
    expect(dialog()).toBeNull();
    expect(combatStore.isPaused()).toBe(false);
    expect(document.activeElement).toBe(baseLink);
  });
});
