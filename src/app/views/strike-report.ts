import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnInit, effect, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CombatArenaComponent } from '../components/combat-arena';
import { CombatTelemetryPanel } from '../components/combat-telemetry-panel';
import { SalvagePicker } from '../components/salvage-picker';
import { DroneOutcome, GambitImpactRow, SquadRole, StrikeSettlement } from '../models/combat-model';
import { GambitActionId } from '../models/gambit-model';
import { CameraMode } from '../models/visual-rig-model';
import { CombatAudioService } from '../services/combat-audio.service';
import { CombatStore } from '../services/combat-store';
import { MissionStore } from '../services/mission.store';
import { StrikeRewardService } from '../services/strike-reward.service';
import { WorkshopStore } from '../services/workshop.store';
import { computeDamageSharePercent } from '../utils/combat-telemetry.utils';
import {
  DRONE_VITAL_STATUS_LABEL,
  GAMBIT_ACTIONS_WITH_EXACT_AVOIDANCE,
  SQUAD_ROLE_SHORT_LABEL,
  getGambitActionLabel
} from '../utils/squad-display.utils';
import { getBayNumber } from '../utils/squad-link.utils';
import { LeaveConfirmable } from '../utils/leave-confirm.guard';

@Component({
  selector: 'app-strike-report',
  standalone: true,
  imports: [CommonModule, RouterLink, CombatArenaComponent, CombatTelemetryPanel, SalvagePicker],
  host: {
    '(document:keydown)': 'onDocumentKeydown($event)',
  },
  template: `
    <div class="substrata-room-stage sx-accent-rose text-rose-100 p-4 sm:p-6">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/liberation.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-5">
        <!-- War Room Header & Pure Auto-Battler Controls -->
        <header class="sx-page-header flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div class="flex items-start gap-3 min-w-0">
            <a routerLink="/hub"
               data-testid="strike-leave-base"
               class="sx-btn inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-semibold border border-white/20 bg-black/55 text-slate-200 hover:border-rose-400/70 hover:text-white shrink-0">
              ← Base
            </a>
            <div class="min-w-0">
              <p class="sx-label text-rose-300/80">Liberation Strike</p>
              <h1 class="mt-0.5 text-xl sm:text-2xl font-bold text-white leading-tight truncate">
                {{ mission()?.targetName || 'Liberation Strike' }}
              </h1>
              <div class="mt-1.5 text-xs text-slate-300 flex flex-wrap items-center gap-2">
                @if (mission()?.difficulty; as difficulty) {
                  <span class="sx-chip border-rose-500/50 bg-black/50 text-rose-200">{{ difficulty }}</span>
                }
                <span>Elapsed <span class="sx-readout text-white">{{ formatTime(combatStore.timeElapsed()) }}</span></span>
                @if (combatStore.isOverdriveActive()) {
                  <span data-testid="overdrive-badge"
                        class="sx-chip border-rose-400/80 bg-rose-950/70 text-rose-200 animate-pulse">
                    <span class="sx-led" aria-hidden="true"></span>
                    Overdrive {{ combatStore.overdriveDamageMult().toFixed(2) }}x · No shield regen
                  </span>
                } @else {
                  <span class="text-slate-400">
                    Overdrive in <span class="sx-readout text-amber-200">{{ formatTime(combatStore.secondsUntilOverdrive()) }}</span>
                  </span>
                }
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button"
                    (click)="togglePause()"
                    [disabled]="combatStore.isFinished()"
                    class="sx-btn min-h-[44px] px-3 text-xs font-semibold border disabled:opacity-40 disabled:cursor-not-allowed"
                    [ngClass]="combatStore.isPaused()
                      ? 'border-emerald-400/80 bg-emerald-950/55 text-emerald-200 hover:bg-emerald-900/50'
                      : 'border-cyan-500/60 bg-black/55 text-cyan-200 hover:bg-cyan-950/50 hover:border-cyan-400'">
              {{ combatStore.isPaused() ? 'Resume' : 'Pause' }}
            </button>
            <button type="button"
                    (click)="toggleSpeed()"
                    [disabled]="combatStore.isFinished()"
                    class="sx-btn min-h-[44px] px-3 text-xs font-semibold border disabled:opacity-40 disabled:cursor-not-allowed"
                    [ngClass]="combatStore.simulationSpeed() === 2
                      ? 'border-cyan-400/80 bg-cyan-950/60 text-cyan-100'
                      : 'border-white/20 bg-black/55 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-200'">
              Speed {{ combatStore.simulationSpeed() }}x
            </button>
            <button type="button"
                    (click)="toggleOverlays()"
                    class="sx-btn min-h-[44px] px-3 text-xs font-semibold border"
                    [ngClass]="showOverlays()
                      ? 'border-teal-400/80 bg-teal-950/60 text-teal-100'
                      : 'border-white/20 bg-black/55 text-slate-200 hover:border-teal-400/70 hover:text-teal-200'">
              Overlays {{ showOverlays() ? 'on' : 'off' }}
            </button>
            <button type="button"
                    (click)="toggleCameraMode()"
                    data-testid="camera-mode-toggle"
                    class="sx-btn min-h-[44px] px-3 text-xs font-semibold border border-amber-500/60 bg-black/55 text-amber-200 hover:bg-amber-950/40 hover:border-amber-400">
              Camera {{ cameraMode() === 'ISO' ? 'iso' : 'top' }}
            </button>
            @if (!combatStore.isFinished()) {
              <button type="button"
                      (click)="abandon()"
                      data-testid="strike-retreat"
                      class="sx-btn min-h-[44px] px-3 text-xs font-semibold border border-rose-500/70 bg-rose-950/55 text-rose-200 hover:bg-rose-900/60 hover:border-rose-400">
                Retreat
              </button>
            }
          </div>
        </header>

        <!-- Post-Battle Settlement Card -->
        @if (settlement(); as result) {
          <section data-testid="settlement-card"
                   aria-labelledby="settlement-heading"
                   class="substrata-panel border p-4 sm:p-6 space-y-5 min-w-0"
                   [ngClass]="result.success ? 'sx-accent-emerald border-emerald-400/60' : 'sx-accent-rose border-rose-400/60'">
            <div class="sx-divider space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="sx-label" [ngClass]="result.success ? 'text-emerald-300' : 'text-rose-300'">
                  After-action report
                </p>
                <span data-testid="settlement-status-chip"
                      class="sx-chip"
                      [ngClass]="result.success
                        ? 'border-emerald-400/70 bg-emerald-950/60 text-emerald-200'
                        : 'border-rose-400/70 bg-rose-950/60 text-rose-200'">
                  <span class="sx-led" aria-hidden="true"></span>
                  {{ result.success ? 'Victory' : result.squadWiped ? 'Squad wiped' : 'Salvage only' }}
                </span>
              </div>
              <h2 id="settlement-heading" class="text-xl sm:text-2xl font-bold text-white leading-tight">
                {{ result.success
                  ? 'Mission complete'
                  : result.squadWiped
                    ? 'Squad wiped: run lost'
                    : 'Mission failed: emergency salvage recovered' }}
              </h2>
              <p class="text-xs sm:text-sm text-slate-300">
                Target: <span class="text-white font-semibold">{{ result.enemyName }}</span>
              </p>
            </div>

            <div class="sx-well border-white/10 p-3">
              <dl class="grid grid-cols-3 gap-2 sm:gap-4 text-center sm:text-left divide-x divide-white/10">
                <div class="min-w-0 px-1 sm:px-0">
                  <dt class="sx-label text-slate-400">Duration</dt>
                  <dd class="sx-readout mt-0.5 text-sm sm:text-base text-white">{{ result.durationSeconds.toFixed(1) }}s</dd>
                </div>
                <div class="min-w-0 px-1 sm:pl-4">
                  <dt class="sx-label text-slate-400">Squad hull</dt>
                  <dd class="sx-readout mt-0.5 text-sm sm:text-base"
                      [ngClass]="getSquadHullClass(result.hullRemaining, result.maxHull)">
                    {{ result.hullRemaining }}/{{ result.maxHull }}
                  </dd>
                </div>
                <div class="min-w-0 px-1 sm:pl-4">
                  <dt class="sx-label text-slate-400">Waves</dt>
                  <dd class="sx-readout mt-0.5 text-sm sm:text-base text-white">
                    {{ result.wavesCleared ?? 0 }}/{{ result.totalWaves ?? 1 }}
                  </dd>
                </div>
              </dl>
            </div>

            @if (result.squadWiped) {
              <div data-testid="squad-wipe-notice"
                   role="status"
                   class="sx-well border-rose-500/60 bg-rose-950/40 p-3 space-y-1.5 text-xs sm:text-sm text-rose-100">
                <p class="font-semibold text-rose-200">Every drone was destroyed. This run is over.</p>
                <p>
                  Lost <span class="sx-readout text-white">{{ result.creditsLost }}</span> Credits,
                  <span class="sx-readout text-white">{{ result.scrapLost }}</span> Scrap, all fitted parts,
                  and the drones in Bays 2 to 5. The bays themselves stay unlocked.
                </p>
                <p class="text-rose-200/90">
                  Kept: Zenith Data, Polymer, unlocked bays, blueprints, Gambits, and the parts you salvage below.
                  Bay 1 is back on the free Starter Kit. Rebuilding Bays 2 to 5 in Research also costs Polymer.
                </p>
              </div>
            }

            @if (result.scrappedDroneIds.length > 0) {
              <div data-testid="drone-scrapped-notice"
                   role="status"
                   class="sx-well border-rose-500/60 bg-rose-950/40 p-3 space-y-1 text-xs sm:text-sm text-rose-100">
                <p class="font-semibold text-rose-200">
                  {{ scrappedDroneNames(result).join(', ') }}
                  {{ result.scrappedDroneIds.length === 1 ? 'was' : 'were' }} destroyed and scrapped with every fitted part.
                </p>
                <p class="text-rose-200/90">Bay 1 refills with a free Starter Kit drone. Other bays stay empty until you fabricate a drone.</p>
              </div>
            }
            @if (!result.squadWiped && result.repairScrapDue > 0) {
              <p data-testid="repair-due-notice" class="text-xs sm:text-sm text-orange-200">
                Hull damage stays until repaired. Full repair of the surviving drones costs
                <span class="sx-readout text-white">{{ result.repairScrapDue }}</span> Scrap, in the Workshop.
              </p>
            }

            @if (result.squadWiped) {
              <app-salvage-picker />
            }

            <div class="space-y-2.5">
              <h3 class="sx-title text-xs sm:text-sm"
                  [ngClass]="result.success ? 'text-emerald-300' : 'text-rose-300'">
                Recovered rewards
              </h3>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 min-w-0">
                <div class="sx-well border-amber-500/45 p-2.5 sm:p-3 text-center min-w-0">
                  <div class="sx-label text-slate-400">Credits</div>
                  <div data-testid="reward-credits" class="sx-readout mt-1 text-base sm:text-lg text-amber-300">
                    +{{ result.creditsEarned }}
                  </div>
                </div>
                <div class="sx-well border-cyan-500/45 p-2.5 sm:p-3 text-center min-w-0">
                  <div class="sx-label text-slate-400">Polymer</div>
                  <div data-testid="reward-polymer" class="sx-readout mt-1 text-base sm:text-lg text-cyan-300">
                    +{{ result.polymerEarned }}
                  </div>
                </div>
                <div class="sx-well border-orange-500/45 p-2.5 sm:p-3 text-center min-w-0">
                  <div class="sx-label text-slate-400">Scrap</div>
                  <div data-testid="reward-scrap" class="sx-readout mt-1 text-base sm:text-lg text-orange-300">
                    +{{ result.scrapEarned }}
                  </div>
                </div>
                <div class="sx-well border-violet-500/45 p-2.5 sm:p-3 text-center min-w-0">
                  <div class="sx-label text-slate-400">Zenith Data</div>
                  <div data-testid="reward-zenith-data" class="sx-readout mt-1 text-base sm:text-lg text-violet-300">
                    +{{ result.zenithDataEarned }}
                  </div>
                </div>
              </div>

              @if (result.convertedPolymerToScrap > 0) {
                <div data-testid="auto-scrap-notice"
                     class="sx-well border-cyan-500/40 bg-cyan-950/20 px-3 py-2 text-xs sm:text-sm text-cyan-200 flex flex-wrap items-center gap-2">
                  <span class="sx-chip border-cyan-400/60 bg-black/50 text-cyan-300 shrink-0">Auto-scrap</span>
                  <span>Converted <span class="sx-readout text-white">{{ result.convertedPolymerToScrap }}</span> Polymer into Scrap.</span>
                </div>
              }
            </div>

            @if (result.droneOutcomes && result.droneOutcomes.length > 0) {
              <div data-testid="settlement-outcomes"
                   class="sx-well border-white/10 p-3 sm:p-4 space-y-2.5 min-w-0">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="sx-title text-xs sm:text-sm text-slate-200">Squad outcome</h3>
                  <span data-testid="settlement-surviving-count" class="text-xs text-slate-400">
                    <span class="sx-readout text-white">{{ survivingOutcomeCount(result.droneOutcomes) }}/{{ result.droneOutcomes.length }}</span>
                    survived
                  </span>
                </div>

                @let squadDamageTotal = totalSquadDamageDealt(result.droneOutcomes);
                @for (outcome of result.droneOutcomes; track outcome.id; let idx = $index) {
                  @let isExpanded = isOutcomeExpanded(outcome.id);
                  @let breakdownId = 'outcome-breakdown-' + idx;
                  <div data-testid="outcome-row"
                       class="pt-2.5 border-t border-white/10 first:border-t-0 first:pt-0 min-w-0">
                    <div class="flex items-center justify-between gap-2 min-w-0">
                      <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
                        <span class="sx-readout px-1.5 py-0.5 text-xs border border-cyan-500/50 bg-black/60 text-cyan-300 shrink-0">
                          B{{ getBayNum(outcome.id, idx) }}
                        </span>
                        <span class="text-xs sm:text-sm font-semibold text-white truncate min-w-0">{{ outcome.name }}</span>
                        <span class="sx-chip shrink-0" [ngClass]="getRoleChipClass(outcome.squadRole)">
                          {{ roleShortLabel[outcome.squadRole] }}
                        </span>
                      </div>
                      <span class="sx-chip shrink-0" [ngClass]="getOutcomeStatusChipClass(outcome.status)">
                        {{ vitalStatusLabel[outcome.status] }}
                      </span>
                    </div>
                    <div class="flex items-center gap-2.5 mt-1.5 min-w-0">
                      <div class="sx-meter flex-1 h-1.5 min-w-0">
                        <div class="h-full transition-[width] duration-300"
                             [ngClass]="getOutcomeBarClass(outcome.status)"
                             [style.width.%]="hullPercent(outcome.hp, outcome.maxHp)"></div>
                      </div>
                      <span class="sx-readout text-xs text-slate-200 shrink-0">
                        {{ outcome.hp }}/{{ outcome.maxHp }} HP
                      </span>
                    </div>

                    <button type="button"
                            data-testid="outcome-toggle"
                            [attr.aria-expanded]="isExpanded"
                            [attr.aria-controls]="breakdownId"
                            (click)="toggleOutcomeExpanded(outcome.id)"
                            class="mt-2 w-full min-h-[44px] px-2.5 py-2 sx-well border-white/10 bg-black/45 hover:border-white/25 flex items-center justify-between gap-2 text-left min-w-0">
                      <span data-testid="outcome-summary"
                            class="grid grid-cols-3 gap-2 flex-1 min-w-0 text-xs">
                        <span class="min-w-0">
                          <span class="block text-slate-400">Damage</span>
                          <span data-testid="outcome-damage-dealt" class="sx-readout text-white">
                            {{ outcome.damageDealt }}
                            <span data-testid="outcome-damage-share" class="text-slate-400 font-normal">({{ damageSharePercent(outcome.damageDealt, squadDamageTotal) }}%)</span>
                          </span>
                        </span>
                        <span class="min-w-0">
                          <span class="block text-slate-400">Kills</span>
                          <span data-testid="outcome-kills" class="sx-readout text-white">{{ outcome.kills }}</span>
                        </span>
                        <span class="min-w-0">
                          <span class="block text-slate-400">Gambits</span>
                          <span data-testid="outcome-gambits" class="sx-readout text-white">{{ outcome.gambitsTriggered }}</span>
                        </span>
                      </span>
                      <svg viewBox="0 0 12 12" aria-hidden="true"
                           class="w-3 h-3 shrink-0 text-slate-300 transition-transform duration-150"
                           [class.rotate-180]="isExpanded" fill="currentColor">
                        <path d="M1 4l5 5 5-5z" />
                      </svg>
                    </button>

                    @if (isExpanded) {
                      <div [id]="breakdownId"
                           data-testid="outcome-breakdown"
                           class="mt-1.5 sx-well border-white/10 bg-black/65 p-2.5 sm:p-3 min-w-0">
                        <dl class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs min-w-0">
                          <div class="min-w-0">
                            <dt class="sx-label text-slate-400">Damage taken</dt>
                            <dd data-testid="outcome-damage-taken" class="sx-readout mt-0.5 text-sm text-rose-200">
                              {{ outcome.damageTaken }}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="sx-label text-slate-400">Hits evaded</dt>
                            <dd data-testid="outcome-hits-evaded" class="sx-readout mt-0.5 text-sm text-cyan-200">
                              {{ outcome.hitsEvaded }}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="sx-label text-slate-400">Top gambit</dt>
                            <dd data-testid="outcome-top-gambit" class="sx-readout mt-0.5 text-sm text-emerald-200 truncate">
                              {{ formatTopGambit(outcome.topGambitActionId) }}
                            </dd>
                          </div>
                          <div class="min-w-0">
                            <dt class="sx-label text-slate-400">Reboots</dt>
                            <dd data-testid="outcome-reboots" class="sx-readout mt-0.5 text-sm text-amber-200">
                              {{ outcome.emergencyReboots }}
                            </dd>
                          </div>
                        </dl>
                        @if (outcome.gambitImpact.length > 0) {
                          <div data-testid="outcome-gambit-impact" class="mt-2.5 min-w-0">
                            <p class="sx-label text-slate-400">Gambit impact</p>
                            <ul class="mt-1 space-y-1">
                              @for (row of outcome.gambitImpact; track row.actionId) {
                                <li data-testid="outcome-gambit-row"
                                    class="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-2.5 items-baseline text-xs min-w-0">
                                  <span class="text-emerald-200 truncate">{{ formatTopGambit(row.actionId) }}</span>
                                  <span class="sx-readout text-slate-300" title="Activations">{{ row.fires }}x</span>
                                  <span data-testid="gambit-row-dealt" class="sx-readout text-white" title="Damage dealt while active">{{ row.damageDealt }} dealt</span>
                                  <span data-testid="gambit-row-avoided" class="sx-readout text-cyan-200" title="Damage avoided, exact">{{ formatAvoided(row) }}</span>
                                </li>
                              }
                            </ul>
                            <p class="mt-1 text-[11px] text-slate-500">Dealt = damage landed while the rule was active, not extra damage it caused. Avoided = exact hits negated; movement rules show a dash.</p>
                          </div>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button type="button"
                      (click)="finalize('/liberation')"
                      class="sx-btn min-h-[44px] px-4 py-2.5 border font-semibold text-sm"
                      [ngClass]="result.success
                        ? 'border-emerald-300 bg-emerald-500 text-black hover:bg-emerald-400'
                        : 'border-rose-300 bg-rose-500 text-black hover:bg-rose-400'">
                Next mission
              </button>
              <button type="button"
                      (click)="finalize('/genesis')"
                      class="sx-btn min-h-[44px] px-4 py-2.5 border border-teal-500/70 bg-black/55 text-teal-200 hover:bg-teal-950/50 hover:border-teal-400 font-semibold text-sm">
                Research
              </button>
              <button type="button"
                      (click)="finalize('/hardware')"
                      class="sx-btn min-h-[44px] px-4 py-2.5 border border-cyan-500/70 bg-black/55 text-cyan-200 hover:bg-cyan-950/50 hover:border-cyan-400 font-semibold text-sm">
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
      <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
        <div #leaveDialog
             role="alertdialog"
             aria-modal="true"
             aria-labelledby="leave-confirm-title"
             aria-describedby="leave-confirm-text"
             data-testid="leave-confirm"
             class="substrata-panel sx-accent-rose border border-rose-500/60 bg-[#05090c] p-5 w-full max-w-sm space-y-4">
          <div class="sx-divider space-y-1">
            <p class="sx-label text-rose-300">Active strike</p>
            <h2 id="leave-confirm-title" class="text-lg font-semibold text-white">Leave the mission?</h2>
          </div>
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
  /** Drone IDs whose per-drone after-action telemetry breakdown row is currently expanded. */
  readonly expandedOutcomeIds = signal<ReadonlySet<string>>(new Set());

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
   * Handles Escape and Tab/Shift+Tab at the document level while the leave dialog is open so
   * keyboard focus cannot escape to background arena controls even if focus moves to document.body.
   */
  onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.leaveConfirmOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.stayInFight();
      return;
    }
    this.onLeaveDialogKeydown(event);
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

  /** Clamps drone hull percentage into `[0, 100]` so zero or negative HP/maxHp never breaks `.sx-meter` width. */
  /** Names of drones scrapped by this strike, for the report notice. */
  scrappedDroneNames(result: StrikeSettlement): string[] {
    const outcomes = result.droneOutcomes ?? [];
    return result.scrappedDroneIds.map((id) => outcomes.find((outcome) => outcome.id === id)?.name ?? id);
  }

  hullPercent(hp: number, maxHp: number): number {
    if (maxHp <= 0) return 0;
    return Math.max(0, Math.min(100, (hp / maxHp) * 100));
  }

  /** Counts drones that finished the strike intact (`ACTIVE` or `WITHDRAWN`) for the settlement summary. */
  survivingOutcomeCount(outcomes: DroneOutcome[]): number {
    return outcomes.filter((outcome) => outcome.status !== 'DESTROYED').length;
  }

  /** Returns whether a drone's expandable after-action breakdown row is open. */
  isOutcomeExpanded(droneId: string): boolean {
    return this.expandedOutcomeIds().has(droneId);
  }

  /** Toggles visibility of a drone's detailed telemetry breakdown row. */
  toggleOutcomeExpanded(droneId: string): void {
    this.expandedOutcomeIds.update((current) => {
      const next = new Set(current);
      if (next.has(droneId)) {
        next.delete(droneId);
      } else {
        next.add(droneId);
      }
      return next;
    });
  }

  /** Computes combined squad damage dealt across all deployed drones for share-percentage display. */
  totalSquadDamageDealt(outcomes: DroneOutcome[]): number {
    return outcomes.reduce((sum, outcome) => sum + Math.max(0, outcome.damageDealt), 0);
  }

  /** Returns rounded percentage share of squad damage dealt by a single drone. */
  damageSharePercent(damageDealt: number, totalSquadDamage: number): number {
    return computeDamageSharePercent(damageDealt, totalSquadDamage);
  }

  /**
   * Formats the avoided-damage cell: a number for defensive rules (Shield Flare, Evasive Orbit),
   * a dash for movement rules whose avoidance has no exact replay (Section 8.11).
   */
  formatAvoided(row: GambitImpactRow): string {
    return GAMBIT_ACTIONS_WITH_EXACT_AVOIDANCE.has(row.actionId)
      ? `${row.damageAvoided} avoided`
      : '—';
  }

  /** Formats the most frequently triggered Gambit action label (or "None"). */
  formatTopGambit(actionId: GambitActionId | null): string {
    return getGambitActionLabel(actionId);
  }

  /** Maps squad role to consistent Substrata chip tones (`Leader` amber, `Follower` teal, `Solo` cyan). */
  getRoleChipClass(role: SquadRole): string {
    if (role === 'MASTER') return 'border-amber-500/60 bg-amber-950/45 text-amber-200';
    if (role === 'SLAVE') return 'border-teal-500/60 bg-teal-950/45 text-teal-200';
    return 'border-cyan-500/50 bg-black/50 text-cyan-200';
  }

  /** Maps drone vital status to semantic chip styling (`Active` emerald, `Withdrawn` muted slate, `Destroyed` rose). */
  getOutcomeStatusChipClass(status: DroneOutcome['status']): string {
    if (status === 'ACTIVE') return 'border-emerald-500/60 bg-emerald-950/50 text-emerald-200';
    if (status === 'WITHDRAWN') return 'border-slate-500/60 bg-slate-900/70 text-slate-300';
    return 'border-rose-500/60 bg-rose-950/50 text-rose-200';
  }

  /** Maps drone vital status to `.sx-meter` bar fill color matching its status chip. */
  getOutcomeBarClass(status: DroneOutcome['status']): string {
    if (status === 'ACTIVE') return 'bg-emerald-400';
    if (status === 'WITHDRAWN') return 'bg-slate-400';
    return 'bg-rose-500';
  }

  /** Highlights squad hull readout by remaining ratio so wipes and heavy damage read immediately. */
  getSquadHullClass(hullRemaining: number, maxHull: number): string {
    if (hullRemaining <= 0 || maxHull <= 0) return 'text-rose-300';
    const ratio = hullRemaining / maxHull;
    if (ratio >= 0.6) return 'text-emerald-300';
    if (ratio >= 0.3) return 'text-amber-300';
    return 'text-rose-300';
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
    this.expandedOutcomeIds.set(new Set());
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
