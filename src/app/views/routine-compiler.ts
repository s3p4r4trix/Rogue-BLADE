import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GambitSlot } from '../components/gambit-slot';
import { Inventory } from '../components/inventory';
import { PageHeader } from '../components/page-header';
import { SquadBayControls } from '../components/squad-bay-controls';
import { TargetPriority } from '../models/combat-model';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-routine-compiler',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeader, Inventory, GambitSlot, SquadBayControls],
  template: `
    <div class="substrata-room-stage sx-accent-emerald p-4 sm:p-6 text-emerald-100">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/rogue-os.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-5">
        <app-page-header title="Gambits"
                         eyebrow="Rogue OS"
                         summary="In combat, a drone checks its rules from top to bottom and runs the first one whose IF is true. If none match, it uses its default behavior." />

        <app-squad-bay-controls [showSquadSetup]="false" />

        <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-5 items-start">
          <!-- Rule list -->
          <section aria-labelledby="rules-heading"
                   class="substrata-panel border border-emerald-500/45 p-4 sm:p-5 space-y-4">
            <div class="sx-divider flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="rules-heading" class="sx-title text-sm sm:text-base text-emerald-300">
                Rules for {{ activeShuriken().name }}
              </h2>
              <span class="text-sm text-slate-300">
                <span class="sx-readout text-white">{{ activeSlotCount() }}</span> of {{ processorCapacity() }} slots used
                @if (overCapacityCount() > 0) {
                  <span data-testid="over-capacity-note" class="text-amber-300">({{ overCapacityCount() }} inactive over limit)</span>
                }
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-emerald-500/30 bg-black/40 px-3 py-2.5">
              <label for="target-priority" class="text-sm font-semibold text-emerald-300">Target first</label>
              <select id="target-priority"
                      data-testid="target-priority"
                      class="min-h-[44px] bg-black border border-emerald-700/70 text-emerald-100 text-sm px-2"
                      [value]="activeShuriken().targetPriority ?? 'NEAREST'"
                      (change)="setTargetPriority($any($event.target).value)">
                @for (option of targetPriorityOptions; track option.value) {
                  <option [value]="option.value" [selected]="(activeShuriken().targetPriority ?? 'NEAREST') === option.value">{{ option.label }}</option>
                }
              </select>
              <span class="text-sm text-slate-300">Uses no slot. Falls back to nearest when the pick is out of sensor reach.</span>
            </div>

            <ol class="space-y-3" data-testid="priority-flow-rail">
              @for (routine of routines(); track routine.priority; let index = $index) {
                <li><app-gambit-slot [routine]="routine" [index]="index" /></li>
              } @empty {
                <li class="text-sm text-slate-300">No rules yet. This drone will only use its default behavior.</li>
              }
            </ol>

            <div class="space-y-1.5">
              <button type="button"
                      class="sx-btn w-full min-h-[44px] border border-dashed text-sm font-semibold"
                      [ngClass]="capacityReached()
                        ? 'border-slate-700 text-slate-500 cursor-not-allowed'
                        : 'border-emerald-500/80 text-emerald-200 hover:bg-emerald-950/50 hover:border-emerald-300'"
                      (click)="addRoutine()"
                      [disabled]="capacityReached()">
                + Add rule
              </button>
              @if (capacityReached()) {
                <p class="text-sm text-slate-400 text-center">
                  All {{ processorCapacity() }} slots used. A processor with more gambit slots
                  (<a routerLink="/hardware" class="text-cyan-300 underline hover:text-cyan-200">Workshop</a>) adds room.
                </p>
              }
            </div>

            <!-- Default behavior -->
            <div class="border-l-2 border-amber-400 bg-amber-950/20 px-3 py-2.5 text-sm text-amber-100/90">
              <span class="font-semibold text-amber-300">Otherwise:</span>
              default behavior (patrol, chase, strike, circle back). Also used when energy runs low.
            </div>

            <p class="pt-3 border-t border-white/10 text-sm text-slate-300">
              Rules save automatically.
              @if (workshopStore.hasMissingSensorRoutine()) {
                <span role="status" class="text-rose-300">Some rules need a sensor this drone doesn't have and will be skipped.</span>
              } @else if (workshopStore.hasIncompleteRoutine()) {
                <span role="status" class="text-amber-200">Incomplete rules are ignored until both If and Then are chosen.</span>
                Ready? <a routerLink="/liberation" class="text-rose-300 underline hover:text-rose-200">Choose a mission</a>.
              } @else {
                Ready? <a routerLink="/liberation" class="text-rose-300 underline hover:text-rose-200">Choose a mission</a>.
              }
            </p>
          </section>

          <!-- Reference: always visible on desktop, collapsible on phones -->
          <aside class="space-y-2">
            <button type="button"
                    data-testid="reference-toggle"
                    [attr.aria-expanded]="referenceOpen()"
                    aria-controls="gambit-reference"
                    (click)="referenceOpen.set(!referenceOpen())"
                    class="lg:hidden sx-btn w-full min-h-[44px] px-4 border border-emerald-700/70 bg-black/60 text-emerald-200 text-sm font-semibold flex items-center justify-between">
              <span>All conditions &amp; actions</span>
              <span aria-hidden="true">{{ referenceOpen() ? '−' : '+' }}</span>
            </button>
            <section id="gambit-reference"
                     class="substrata-panel border border-emerald-500/45 p-4 lg:block"
                     [class.hidden]="!referenceOpen()">
              <app-inventory />
            </section>
          </aside>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RoutineCompiler {
  readonly workshopStore = inject(WorkshopStore);

  readonly routines = this.workshopStore.routines;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  /** Phone-only: the reference list starts collapsed so the rules are the first thing shown. */
  readonly referenceOpen = signal(false);

  /** Target-priority choices shown in the selector; labels are player-facing hostile names. */
  readonly targetPriorityOptions: { value: TargetPriority; label: string }[] = [
    { value: 'NEAREST', label: 'Nearest (default)' },
    { value: 'EMP_WARDEN', label: 'EMP Warden' },
    { value: 'SCYTHE_DRONE', label: 'Scythe Drone' },
    { value: 'GUARDIAN_UNIT', label: 'Guardian Unit' },
    { value: 'PHALANX_TANK', label: 'Phalanx Tank' }
    // CARRIER stays out of this list until Elite nodes exist (M3); the sim and saves already accept it.
  ];

  /** Persists the active drone's target priority. */
  setTargetPriority(priority: TargetPriority): void {
    this.workshopStore.setTargetPriority(this.activeShuriken().id, priority);
  }

  readonly processorCapacity = computed(
    () => this.activeShuriken().processor?.routineCapacity || 2
  );

  readonly activeSlotCount = computed(() =>
    Math.min(this.routines().length, this.processorCapacity())
  );

  readonly overCapacityCount = computed(() =>
    Math.max(0, this.routines().length - this.processorCapacity())
  );

  readonly capacityReached = computed(
    () => this.routines().length >= this.processorCapacity()
  );

  addRoutine(): void {
    this.workshopStore.addRoutine();
  }
}
