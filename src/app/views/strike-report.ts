import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnInit, effect, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CombatArenaComponent } from '../components/combat-arena';
import { CombatTelemetryPanel } from '../components/combat-telemetry-panel';
import { StrikeSettlement } from '../models/combat-model';
import { CameraMode } from '../models/visual-rig-model';
import { CombatAudioService } from '../services/combat-audio.service';
import { CombatStore } from '../services/combat-store';
import { MissionStore } from '../services/mission.store';
import { StrikeRewardService } from '../services/strike-reward.service';
import { WorkshopStore } from '../services/workshop.store';
import { DRONE_VITAL_STATUS_LABEL, SQUAD_ROLE_SHORT_LABEL } from '../utils/squad-display.utils';
import { getBayNumber } from '../utils/squad-link.utils';
import { LeaveConfirmable } from '../utils/leave-confirm.guard';

@Component({
  selector: 'app-strike-report',
  standalone: true,
  imports: [CommonModule, RouterLink, CombatArenaComponent, CombatTelemetryPanel],
  template: `
    <div class="min-h-screen bg-black text-green-400 p-4 sm:p-6">
      <div class="max-w-7xl mx-auto space-y-5">
        <!-- War Room Header & Pure Auto-Battler Controls -->
        <header class="border-b border-green-900 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               data-testid="strike-leave-base"
               class="text-green-400 border border-green-800 hover:bg-green-900/40 px-3 py-2 text-xs min-h-[40px] inline-flex items-center">
              ← Base
            </a>
            <div>
              <h1 class="text-lg sm:text-xl font-black uppercase text-red-400">
                {{ mission()?.targetName || 'Liberation Strike' }}
              </h1>
              <p class="text-xs text-green-600 flex flex-wrap items-center gap-2">
                <span>{{ mission()?.difficulty }} | Elapsed: {{ formatTime(combatStore.timeElapsed()) }}</span>
                @if (combatStore.isOverdriveActive()) {
                  <span data-testid="overdrive-badge"
                        class="px-1.5 py-0.5 text-xs font-bold border border-red-500 bg-red-950/60 text-red-300 animate-pulse">
                    Overdrive {{ combatStore.overdriveDamageMult().toFixed(2) }}x · No shield regen
                  </span>
                } @else {
                  <span class="text-amber-400">| Overdrive in {{ formatTime(combatStore.secondsUntilOverdrive()) }}</span>
                }
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button (click)="togglePause()"
                    [disabled]="combatStore.isFinished()"
                    class="px-3 py-2 text-xs font-bold border border-cyan-700 text-cyan-300 hover:bg-cyan-900/30 disabled:opacity-40 min-h-[40px]">
              {{ combatStore.isPaused() ? 'Resume' : 'Pause' }}
            </button>
            <button (click)="toggleSpeed()"
                    [disabled]="combatStore.isFinished()"
                    class="px-3 py-2 text-xs font-bold border border-blue-700 text-blue-300 hover:bg-blue-900/30 disabled:opacity-40 min-h-[40px]">
              Speed {{ combatStore.simulationSpeed() }}x
            </button>
            <button (click)="toggleOverlays()"
                    class="px-3 py-2 text-xs font-bold border border-purple-700 text-purple-300 hover:bg-purple-900/30 min-h-[40px]"
                    [ngClass]="showOverlays() ? 'bg-purple-900/40' : ''">
              Overlays {{ showOverlays() ? 'on' : 'off' }}
            </button>
            <button (click)="toggleCameraMode()"
                    data-testid="camera-mode-toggle"
                    class="px-3 py-2 text-xs font-bold border border-amber-700 text-amber-300 hover:bg-amber-900/30 min-h-[40px]">
              Camera {{ cameraMode() === 'ISO' ? 'iso' : 'top' }}
            </button>
            @if (!combatStore.isFinished()) {
              <button (click)="abandon()"
                      data-testid="strike-retreat"
                      class="px-3 py-2 text-xs font-bold border border-red-800 text-red-400 hover:bg-red-900/40 min-h-[40px]">
                Retreat
              </button>
            }
          </div>
        </header>

        <!-- Post-Battle Settlement Card -->
        @if (settlement(); as result) {
          <section data-testid="settlement-card"
                   class="substrata-panel border p-4 sm:p-5 space-y-4 min-w-0"
                   [ngClass]="result.success ? 'sx-accent-emerald border-emerald-500/60' : 'sx-accent-rose border-rose-500/60'">
            <div class="sx-divider space-y-1.5">
              <p class="text-xs font-semibold"
                 [ngClass]="result.success ? 'text-emerald-300' : 'text-rose-300'">
                After-action report
              </p>
              <h2 class="text-lg sm:text-xl font-bold text-white">
                {{ result.success ? 'Mission complete' : 'Mission failed: emergency salvage recovered' }}
              </h2>
              <p class="text-xs sm:text-sm text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Target <span class="text-white font-medium">{{ result.enemyName }}</span></span>
                <span aria-hidden="true" class="text-slate-600">·</span>
                <span>Duration <span class="sx-readout text-white">{{ result.durationSeconds.toFixed(1) }}s</span></span>
                <span aria-hidden="true" class="text-slate-600">·</span>
                <span>Squad hull <span class="sx-readout text-white">{{ result.hullRemaining }}/{{ result.maxHull }}</span></span>
                <span aria-hidden="true" class="text-slate-600">·</span>
                <span>Waves <span class="sx-readout text-white">{{ result.wavesCleared ?? 0 }}/{{ result.totalWaves ?? 1 }}</span></span>
              </p>
            </div>

            <div class="grid grid-cols-3 gap-2 sm:gap-3 min-w-0">
              <div class="sx-well border border-amber-700/50 p-2.5 sm:p-3 text-center min-w-0">
                <div class="text-xs text-slate-400">Credits</div>
                <div class="sx-readout text-base sm:text-lg text-amber-300">+{{ result.creditsEarned }}</div>
              </div>
              <div class="sx-well border border-cyan-700/50 p-2.5 sm:p-3 text-center min-w-0">
                <div class="text-xs text-slate-400">Polymer</div>
                <div class="sx-readout text-base sm:text-lg text-cyan-300">+{{ result.polymerEarned }}</div>
              </div>
              <div class="sx-well border border-orange-700/50 p-2.5 sm:p-3 text-center min-w-0">
                <div class="text-xs text-slate-400">Scrap</div>
                <div class="sx-readout text-base sm:text-lg text-orange-300">+{{ result.scrapEarned }}</div>
              </div>
            </div>

            @if (result.convertedPolymerToScrap > 0) {
              <p class="text-xs text-cyan-300">
                Auto-Scrap converted <span class="sx-readout">{{ result.convertedPolymerToScrap }}</span> Polymer into Scrap.
              </p>
            }

            @if (result.droneOutcomes && result.droneOutcomes.length > 0) {
              <div data-testid="settlement-outcomes"
                   class="sx-well border border-white/10 p-3 space-y-1.5 min-w-0">
                <div class="text-xs font-semibold text-slate-300">Squad outcome</div>
                @for (outcome of result.droneOutcomes; track outcome.id; let idx = $index) {
                  <div data-testid="outcome-row"
                       class="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2 items-center text-xs pt-1.5 border-t border-white/5 first:border-t-0 first:pt-0">
                    <span class="sx-readout px-1.5 py-0.5 text-xs border border-cyan-800/80 bg-black/60 text-cyan-300 shrink-0">
                      B{{ getBayNum(outcome.id, idx) }}
                    </span>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="font-semibold text-white truncate">{{ outcome.name }}</span>
                      <span class="sx-chip border-white/20 bg-black/50 text-slate-300 shrink-0">
                        {{ roleShortLabel[outcome.squadRole] }}
                      </span>
                    </div>
                    <span class="text-xs font-semibold shrink-0 flex items-center gap-1.5"
                          [ngClass]="outcome.status === 'ACTIVE'
                            ? 'text-emerald-300'
                            : outcome.status === 'WITHDRAWN'
                              ? 'text-slate-400'
                              : 'text-rose-300'">
                      <span>{{ vitalStatusLabel[outcome.status] }}</span>
                      <span class="sx-readout">{{ outcome.hp }}/{{ outcome.maxHp }}</span>
                    </span>
                  </div>
                }
              </div>
            }

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button type="button"
                      (click)="finalize('/liberation')"
                      class="sx-btn min-h-[44px] px-4 py-2.5 border border-rose-500/80 bg-rose-950/60 text-rose-100 hover:bg-rose-900/60 font-semibold text-sm">
                Next mission
              </button>
              <button type="button"
                      (click)="finalize('/genesis')"
                      class="sx-btn min-h-[44px] px-4 py-2.5 border border-purple-500/80 bg-purple-950/60 text-purple-100 hover:bg-purple-900/60 font-semibold text-sm">
                Research
              </button>
              <button type="button"
                      (click)="finalize('/hardware')"
                      class="sx-btn min-h-[44px] px-4 py-2.5 border border-cyan-500/80 bg-cyan-950/60 text-cyan-100 hover:bg-cyan-900/60 font-semibold text-sm">
                Workshop
              </button>
            </div>
          </section>
        }

        <!-- Arena + Telemetry Responsive Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div class="lg:col-span-7">
            <app-combat-arena
              [mission]="mission()"
              [shurikens]="shurikens()"
              [showTacticalOverlays]="showOverlays()"
              [cameraMode]="cameraMode()"
              (missionComplete)="onMissionComplete($event)" />
          </div>
          <div class="lg:col-span-5">
            <app-combat-telemetry-panel />
          </div>
        </div>
      </div>
    </div>

    <!-- Leave confirmation: any exit mid-fight (Base link, browser Back) counts as a retreat -->
    @if (leaveConfirmOpen()) {
      <div class="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-4"
           (keydown.escape)="stayInFight()"
           (keydown)="onLeaveDialogKeydown($event)">
        <div #leaveDialog
             role="alertdialog"
             aria-modal="true"
             aria-labelledby="leave-confirm-title"
             aria-describedby="leave-confirm-text"
             data-testid="leave-confirm"
             class="substrata-panel sx-accent-rose border border-rose-500/60 bg-[#05090c] p-5 w-full max-w-sm space-y-4">
          <h2 id="leave-confirm-title" class="text-lg font-semibold text-white">Leave the mission?</h2>
          <p id="leave-confirm-text" class="text-sm text-slate-300">
            Leaving counts as a retreat: the mission fails and you keep only emergency salvage.
            The fight is paused until you choose.
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button #stayButton
                    type="button"
                    data-testid="leave-confirm-stay"
                    (click)="stayInFight()"
                    class="sx-btn min-h-[44px] px-4 text-sm font-semibold border border-cyan-500 text-cyan-100 bg-cyan-950/60 hover:bg-cyan-900/60">
              Stay and fight
            </button>
            <button type="button"
                    data-testid="leave-confirm-retreat"
                    (click)="retreatAndLeave()"
                    class="sx-btn min-h-[44px] px-4 text-sm font-semibold border border-rose-400 text-black bg-rose-500 hover:bg-rose-400">
              Retreat and leave
            </button>
          </div>
        </div>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StrikeReport implements OnInit, LeaveConfirmable {
  private readonly router = inject(Router);
  private readonly missionStore = inject(MissionStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly rewardService = inject(StrikeRewardService);
  private readonly combatAudio = inject(CombatAudioService);
  readonly combatStore = inject(CombatStore);

  protected readonly roleShortLabel = SQUAD_ROLE_SHORT_LABEL;
  protected readonly vitalStatusLabel = DRONE_VITAL_STATUS_LABEL;
  readonly mission = this.missionStore.activeStrikeMission;
  readonly shurikens = this.workshopStore.availableShurikens;
  readonly showOverlays = signal<boolean>(false);
  readonly cameraMode = signal<CameraMode>('ISO');
  readonly settlement = signal<StrikeSettlement | null>(null);

  private isSettled = false;
  /** Set once the strike is cleared from MissionStore, so leaving twice never rerolls contracts twice. */
  private isStrikeReleased = false;

  /** Whether the in-page "Leave the mission?" dialog is showing. */
  readonly leaveConfirmOpen = signal(false);
  /** Answers the pending guard call once the player picks Stay or Retreat. */
  private resolvePendingLeave: ((mayLeave: boolean) => void) | null = null;
  /** Pause state before the dialog opened, restored when the player chooses to stay. */
  private wasPausedBeforeConfirm = false;
  /** Element focused before the leave dialog opened, restored when the player stays. */
  private previouslyFocusedElement: HTMLElement | null = null;
  private readonly stayButton = viewChild<ElementRef<HTMLButtonElement>>('stayButton');
  private readonly leaveDialog = viewChild<ElementRef<HTMLElement>>('leaveDialog');

  constructor() {
    // Move focus into the dialog when it opens so keyboard and screen-reader players land on the safe choice.
    effect(() => this.stayButton()?.nativeElement.focus());
  }

  ngOnInit(): void {
    if (!this.mission()) {
      this.router.navigate(['/liberation']);
    }
  }

  togglePause(): void {
    this.combatAudio.unlock();
    this.combatStore.setPaused(!this.combatStore.isPaused());
  }

  toggleSpeed(): void {
    this.combatAudio.unlock();
    this.combatStore.setSimulationSpeed(this.combatStore.simulationSpeed() === 1 ? 2 : 1);
  }

  toggleOverlays(): void {
    this.combatAudio.unlock();
    this.showOverlays.update((v) => !v);
  }

  toggleCameraMode(): void {
    this.combatAudio.unlock();
    this.cameraMode.update((mode) => (mode === 'ISO' ? 'TOP' : 'ISO'));
  }

  onMissionComplete(completionEvent: { success: boolean }): void {
    this.settleOutcome(completionEvent.success);
  }

  abandon(): void {
    this.combatStore.setFinished(false);
    this.combatStore.addLog('[SYSTEM] Tactical retreat initiated. Salvage protocol active.');
    this.settleOutcome(false);
  }

  finalize(route: '/liberation' | '/genesis' | '/hardware'): void {
    this.releaseStrike();
    this.router.navigate([route]);
  }

  /**
   * Called by `leaveConfirmGuard` for every navigation away. WHY: before this, the Base link
   * left mid-fight without settling, so the strike stayed active and no retreat was recorded.
   * Mid-fight the game now pauses and asks; leaving means retreating (game_design §12.6). After
   * the fight is settled, leaving is free and just clears the finished strike.
   */
  confirmLeave(): boolean | Promise<boolean> {
    if (!this.mission()) return true;
    if (this.isSettled) {
      this.releaseStrike();
      return true;
    }
    if (this.resolvePendingLeave) {
      // A second exit attempt while the dialog is open (e.g. Back pressed twice) is refused; the dialog stays.
      return false;
    }
    this.wasPausedBeforeConfirm = this.combatStore.isPaused();
    this.combatStore.setPaused(true);
    this.previouslyFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.leaveConfirmOpen.set(true);
    return new Promise<boolean>((resolve) => {
      this.resolvePendingLeave = resolve;
    });
  }

  /** Closes the dialog and resumes the fight exactly as it was (paused stays paused). */
  stayInFight(): void {
    this.leaveConfirmOpen.set(false);
    this.combatStore.setPaused(this.wasPausedBeforeConfirm);
    this.restoreTriggerFocus();
    this.answerPendingLeave(false);
  }

  /** Retreats (settling emergency salvage as the Retreat button does), then lets navigation continue. */
  retreatAndLeave(): void {
    this.leaveConfirmOpen.set(false);
    this.previouslyFocusedElement = null;
    this.abandon();
    this.releaseStrike();
    this.answerPendingLeave(true);
  }

  /**
   * Traps Tab and Shift+Tab inside the leave confirmation dialog so keyboard focus cannot
   * escape to the arena controls behind the modal backdrop.
   */
  onLeaveDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialogEl = this.leaveDialog()?.nativeElement;
    if (!dialogEl) return;

    const focusables = Array.from(
      dialogEl.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || !dialogEl.contains(active)) {
        event.preventDefault();
        last.focus();
      }
      return;
    }

    if (active === last || !dialogEl.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  private restoreTriggerFocus(): void {
    const trigger = this.previouslyFocusedElement;
    this.previouslyFocusedElement = null;
    if (trigger && trigger.isConnected) {
      trigger.focus();
    }
  }

  private answerPendingLeave(mayLeave: boolean): void {
    const resolve = this.resolvePendingLeave;
    this.resolvePendingLeave = null;
    resolve?.(mayLeave);
  }

  /** Rerolls contracts and clears the active strike once, whichever exit the player takes. */
  private releaseStrike(): void {
    if (this.isStrikeReleased) return;
    this.isStrikeReleased = true;
    this.missionStore.refreshContracts();
    this.missionStore.clearStrike();
  }

  getBayNum(id: string, fallbackIndex: number): number {
    return getBayNumber(id, fallbackIndex);
  }

  formatTime(totalSeconds: number): string {
    const floored = Math.floor(totalSeconds);
    const minutes = Math.floor(floored / 60);
    const seconds = floored % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }

  private settleOutcome(success: boolean): void {
    if (this.isSettled) return;
    const activeMission = this.mission();
    if (!activeMission) return;

    this.isSettled = true;
    const entities = this.combatStore.entities();
    const playerEntities = entities.filter((e) => e.type === 'PLAYER');
    const enemyEntity = entities.find((e) => e.type === 'ENEMY');

    const result = this.rewardService.settleStrike(
      activeMission,
      success,
      this.combatStore.timeElapsed(),
      playerEntities,
      enemyEntity?.name || activeMission.targetName,
      {
        wavesCleared: this.combatStore.wavesCleared(),
        totalWaves: this.combatStore.totalWaves()
      }
    );
    this.settlement.set(result);
  }
}
