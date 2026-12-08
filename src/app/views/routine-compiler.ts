import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CompilerConsole } from '../components/compiler-console';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { GambitSlot } from '../components/gambit-slot';
import { Inventory } from '../components/inventory';
import { SquadBayControls } from '../components/squad-bay-controls';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-routine-compiler',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    Inventory,
    GambitSlot,
    CompilerConsole,
    SquadBayControls,
    DroneTurntableComponent
  ],
  template: `
    <div class="substrata-room-stage sx-accent-emerald p-4 sm:p-6 font-mono text-emerald-100">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/rogue-os.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-5">
        <!-- Header -->
        <header class="sx-page-header flex flex-wrap items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="sx-btn bg-black/55 text-emerald-300 border border-emerald-700/70 hover:border-emerald-400 hover:bg-emerald-950/60 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-black tracking-[0.2em] text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.35)]">
                ROGUE-OS // GAMBIT COMPILER
              </h1>
              <p class="text-[11px] tracking-wider text-amber-300/75 mt-0.5">
                Operative: {{ playerStore.profile().username }} | Auto-Battler Priority Logic
              </p>
            </div>
          </div>

          <a routerLink="/hardware"
             class="sx-btn bg-cyan-950/50 border border-cyan-500/70 text-cyan-300 hover:bg-cyan-900/50 hover:border-cyan-300 px-4 py-2 text-xs uppercase font-bold min-h-[40px] inline-flex items-center">
            HARDWARE WORKSHOP
          </a>
        </header>

        <app-squad-bay-controls />

        <!-- Collapsible Mobile Wireframe Telemetry Toggle (< lg) -->
        <div class="lg:hidden">
          <button type="button"
                  data-testid="mobile-wireframe-toggle"
                  (click)="mobileTelemetryExpanded.set(!mobileTelemetryExpanded())"
                  class="sx-btn w-full py-2 px-3 border border-emerald-500/50 bg-black/70 hover:bg-emerald-950/40 text-emerald-300 text-xs font-bold uppercase flex items-center justify-between gap-2 min-h-[40px] text-left">
            <span class="min-w-0 break-words">WIREFRAME SHURIKEN TELEMETRY ({{ activeShuriken().name }})</span>
            <span class="text-amber-300 shrink-0">{{ mobileTelemetryExpanded() ? '[HIDE]' : '[SHOW]' }}</span>
          </button>

          @if (mobileTelemetryExpanded()) {
            <div class="mt-2 substrata-panel border border-emerald-500/45 p-3 space-y-3">
              <app-drone-turntable [shuriken]="activeShuriken()" mode="hologram" [transparent]="true" />
              @if (activeStats(); as stats) {
                <div class="grid grid-cols-2 gap-2 text-[11px]">
                  <div class="sx-well px-2 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">SPD</span>
                    <span class="sx-readout text-emerald-200">{{ stats.topSpeed }} u/s</span>
                  </div>
                  <div class="sx-well px-2 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">REACT</span>
                    <span class="sx-readout text-amber-300">{{ stats.effectiveReactionTime.toFixed(2) }}s</span>
                  </div>
                  <div class="sx-well px-2 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">EN</span>
                    <span class="sx-readout text-cyan-300">{{ stats.maxEnergy }} EU</span>
                  </div>
                  <div class="sx-well px-2 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">SENSOR</span>
                    <span class="sx-readout text-cyan-300">{{ stats.sensorRange }}u</span>
                  </div>
                </div>
              }
            </div>
          }
        </div>

        <!-- Mobile Tab Switcher (< lg) -->
        <div class="grid grid-cols-2 gap-2 lg:hidden">
          <button (click)="mobileTab.set('SLOTS')"
                  class="sx-btn py-2.5 text-xs font-bold uppercase border min-h-[42px]"
                  [ngClass]="mobileTab() === 'SLOTS'
                    ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200 shadow-[inset_0_-2px_0_rgb(52,211,153),inset_0_0_14px_rgba(52,211,153,0.2)]'
                    : 'bg-black/60 border-emerald-900/60 text-emerald-500 hover:text-emerald-300 hover:border-emerald-700'">
            Gambit Slots ({{ routines().length }})
          </button>
          <button (click)="mobileTab.set('REFERENCE')"
                  class="sx-btn py-2.5 text-xs font-bold uppercase border min-h-[42px]"
                  [ngClass]="mobileTab() === 'REFERENCE'
                    ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200 shadow-[inset_0_-2px_0_rgb(52,211,153),inset_0_0_14px_rgba(52,211,153,0.2)]'
                    : 'bg-black/60 border-emerald-900/60 text-emerald-500 hover:text-emerald-300 hover:border-emerald-700'">
            System Reference
          </button>
        </div>

        <!-- Main Responsive Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Left Column: Desktop Wireframe Telemetry + System Reference -->
          <div class="lg:col-span-4 space-y-5"
               [class.hidden]="mobileTab() !== 'REFERENCE'"
               [class.lg:block]="true">
            <section data-testid="rogue-os-wireframe-hud"
                     class="hidden lg:block substrata-panel border border-emerald-500/45 p-4 space-y-3">
              <div class="sx-divider flex items-center justify-between gap-2">
                <h2 class="sx-title text-xs text-emerald-300">
                  WIREFRAME TELEMETRY
                </h2>
                <span class="sx-chip border-amber-500/50 bg-black/60 text-amber-300">
                  {{ activeShuriken().formDesign?.name || 'SHURIKEN' }}
                </span>
              </div>

              <app-drone-turntable [shuriken]="activeShuriken()" mode="hologram" [transparent]="true" />

              @if (activeStats(); as stats) {
                <div class="grid grid-cols-2 gap-2 text-[11px]">
                  <div class="sx-well px-2.5 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">SPEED</span>
                    <span class="sx-readout text-emerald-200">{{ stats.topSpeed }} u/s</span>
                  </div>
                  <div class="sx-well px-2.5 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">REACT</span>
                    <span class="sx-readout text-amber-300">{{ stats.effectiveReactionTime.toFixed(2) }}s</span>
                  </div>
                  <div class="sx-well px-2.5 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">ENERGY</span>
                    <span class="sx-readout text-cyan-300">{{ stats.maxEnergy }} EU</span>
                  </div>
                  <div class="sx-well px-2.5 py-1.5 flex justify-between items-baseline gap-2">
                    <span class="sx-label text-emerald-400/65">SENSOR</span>
                    <span class="sx-readout text-cyan-300">{{ stats.sensorRange }}u</span>
                  </div>
                </div>
              }
            </section>

            <section class="substrata-panel border border-emerald-500/45 p-4">
              <app-inventory />
            </section>
          </div>

          <!-- Priority Slots + Emerald/Amber Flow Rail & Console -->
          <section class="lg:col-span-8 substrata-panel border border-emerald-500/50 p-4 sm:p-5 space-y-4"
                   [class.hidden]="mobileTab() !== 'SLOTS'"
                   [class.lg:block]="true">
            <div class="sx-divider flex flex-col sm:flex-row sm:items-center justify-between pb-3 gap-3">
              <div>
                <h2 class="sx-title text-base sm:text-lg text-emerald-300 tracking-[0.16em]">
                  PRIORITY GAMBIT STACK
                </h2>
                <p class="text-[11px] tracking-wide text-emerald-400/70 mt-0.5">
                  Evaluated top-to-bottom every {{ activeShuriken().processor?.reactionTime || 0.5 }}s base latency
                </p>
              </div>
              <div class="sx-chip self-start sm:self-auto max-w-full text-[11px] border-emerald-700/60 bg-black/65 text-amber-300 px-3 py-1.5 tracking-wider whitespace-normal">
                {{ activeShuriken().name }} (Cap: {{ processorCapacity() }})
              </div>
            </div>

            <!-- Linear Priority Flow Rail connecting P1..Pn down to DEFAULT FALLBACK -->
            <div class="relative pl-6 sm:pl-7 space-y-3" data-testid="priority-flow-rail">
              <!-- Glowing vertical emerald-to-amber spine -->
              <div aria-hidden="true"
                   class="pointer-events-none absolute left-2 top-4 bottom-5 w-0.5 bg-gradient-to-b from-emerald-400 via-emerald-500/80 to-amber-400 shadow-[0_0_10px_rgba(16,185,129,0.6),0_0_2px_rgba(255,255,255,0.4)]"></div>

              @for (routine of routines(); track routine.priority; let index = $index) {
                <div class="relative">
                  <span aria-hidden="true"
                        class="pointer-events-none absolute -left-[22px] sm:-left-[26px] top-6 w-3 h-3 rounded-full border-2"
                        [ngClass]="workshopStore.isRoutineValid(routine) && routine.trigger && routine.action
                          ? 'bg-emerald-400 border-emerald-200 shadow-[0_0_8px_rgba(16,185,129,0.85)]'
                          : 'bg-amber-500 border-amber-200 shadow-[0_0_8px_rgba(245,158,11,0.75)]'"></span>
                  <app-gambit-slot [routine]="routine" [index]="index" />
                </div>
              } @empty {
                <div class="sx-well p-4 text-xs text-emerald-400 text-center">
                  No Gambit slots allocated. Drone will run Base AI state machine only.
                </div>
              }

              <div class="pt-1 space-y-2">
                <button class="sx-btn w-full py-2.5 border border-dashed uppercase font-bold text-xs tracking-[0.18em] min-h-[42px]"
                        [ngClass]="capacityReached()
                          ? 'opacity-50 cursor-not-allowed bg-rose-950/30 border-rose-800 text-rose-400'
                          : 'border-emerald-600/80 text-emerald-300 hover:bg-emerald-950/50 hover:border-emerald-400 cursor-pointer'"
                        (click)="addRoutine()"
                        [disabled]="capacityReached()">
                  + Allocate Priority Slot
                </button>
                <div class="text-xs text-center"
                     [ngClass]="capacityReached() ? 'text-amber-300' : 'text-emerald-400/80'">
                  {{
                    capacityReached()
                      ? 'Processor slot capacity reached (' + routines().length + ' / ' + processorCapacity() + '). Upgrade Processor in Genesis Chamber.'
                      : 'Active Cycles: ' + routines().length + ' / ' + processorCapacity()
                  }}
                </div>
              </div>

              <!-- Terminal Base AI Fallback Node -->
              <div class="relative bg-black/65 bg-[linear-gradient(90deg,rgba(245,158,11,0.14),rgba(0,0,0,0)_45%)] border border-amber-500/45 border-l-2 border-l-amber-400 p-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-amber-100/90 shadow-[inset_0_0_18px_rgba(245,158,11,0.1)]">
                <span aria-hidden="true"
                      class="pointer-events-none absolute -left-[22px] sm:-left-[26px] top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-amber-400 border border-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.9)]"></span>
                <span class="sx-chip border-amber-400/60 bg-amber-950/50 text-amber-300 shrink-0">DEFAULT FALLBACK</span>
                <span>When no Gambit triggers or energy is low -> Base AI (Patrol / Pursue / Strike / Orbit)</span>
              </div>
            </div>

            <app-compiler-console />
          </section>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RoutineCompiler {
  readonly workshopStore = inject(WorkshopStore);
  readonly playerStore = inject(PlayerStore);
  private readonly statsService = inject(ShurikenStatsService);

  readonly routines = this.workshopStore.routines;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  readonly mobileTab = signal<'SLOTS' | 'REFERENCE'>('SLOTS');
  readonly mobileTelemetryExpanded = signal(false);

  readonly activeStats = computed(() =>
    this.statsService.calculateStats(this.activeShuriken(), {
      fleet: this.workshopStore.availableShurikens()
    })
  );

  readonly processorCapacity = computed(
    () => this.activeShuriken().processor?.routineCapacity || 2
  );

  readonly capacityReached = computed(
    () => this.routines().length >= this.processorCapacity()
  );

  addRoutine(): void {
    this.workshopStore.addRoutine();
  }
}
