import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CompilerConsole } from '../components/compiler-console';
import { GambitSlot } from '../components/gambit-slot';
import { Inventory } from '../components/inventory';
import { SquadBayControls } from '../components/squad-bay-controls';
import { PlayerStore } from '../services/player.store';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-routine-compiler',
  standalone: true,
  imports: [CommonModule, RouterLink, Inventory, GambitSlot, CompilerConsole, SquadBayControls],
  template: `
    <div class="min-h-screen p-4 sm:p-6 font-mono text-green-300">
      <div class="max-w-7xl mx-auto space-y-5">
        <!-- Header -->
        <header class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-green-600 pb-3">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="text-green-400 border border-green-800 hover:bg-green-900/40 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold tracking-widest text-green-400">
                ROGUE-OS // GAMBIT COMPILER
              </h1>
              <p class="text-xs text-green-600">
                Operative: {{ playerStore.profile().username }} | Auto-Battler Priority Logic
              </p>
            </div>
          </div>

          <a routerLink="/hardware"
             class="bg-blue-900/30 border border-blue-600 text-blue-300 hover:bg-blue-800/50 px-4 py-2 text-xs uppercase font-bold min-h-[40px] inline-flex items-center">
            HARDWARE WORKSHOP
          </a>
        </header>

        <app-squad-bay-controls />

        <!-- Mobile Tab Switcher (< lg) -->
        <div class="grid grid-cols-2 gap-2 lg:hidden">
          <button (click)="mobileTab.set('SLOTS')"
                  class="py-2.5 text-xs font-bold uppercase border min-h-[42px]"
                  [ngClass]="mobileTab() === 'SLOTS'
                    ? 'bg-green-900/40 border-green-400 text-green-200'
                    : 'bg-black/60 border-green-900 text-green-600'">
            Gambit Slots ({{ routines().length }})
          </button>
          <button (click)="mobileTab.set('REFERENCE')"
                  class="py-2.5 text-xs font-bold uppercase border min-h-[42px]"
                  [ngClass]="mobileTab() === 'REFERENCE'
                    ? 'bg-green-900/40 border-green-400 text-green-200'
                    : 'bg-black/60 border-green-900 text-green-600'">
            System Reference
          </button>
        </div>

        <!-- Main Responsive Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Reference Wiki -->
          <section class="lg:col-span-4 neon-border bg-[#030014]/95 p-4 neuro-panel"
                   [class.hidden]="mobileTab() !== 'REFERENCE'"
                   [class.lg:block]="true">
            <app-inventory />
          </section>

          <!-- Priority Slots & Console -->
          <section class="lg:col-span-8 neon-border bg-[#030014]/95 p-4 sm:p-5 neuro-panel space-y-4"
                   [class.hidden]="mobileTab() !== 'SLOTS'"
                   [class.lg:block]="true">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-green-800 pb-3 gap-3">
              <div>
                <h2 class="text-base sm:text-lg font-bold tracking-wider text-green-400">
                  PRIORITY GAMBIT STACK
                </h2>
                <p class="text-xs text-green-600">
                  Evaluated top-to-bottom every {{ activeShuriken().processor?.reactionTime || 0.5 }}s base latency
                </p>
              </div>
              <div class="text-xs font-bold text-green-300 border border-green-900/60 bg-black/60 px-3 py-2">
                {{ activeShuriken().name }} (Cap: {{ processorCapacity() }})
              </div>
            </div>

            <div class="space-y-3">
              @for (routine of routines(); track routine.priority; let index = $index) {
                <app-gambit-slot [routine]="routine" [index]="index" />
              } @empty {
                <div class="p-4 border border-green-900/40 bg-black/50 text-xs text-green-500 text-center">
                  No Gambit slots allocated. Drone will run Base AI state machine only.
                </div>
              }

              <div class="pt-2 space-y-2">
                <button class="w-full py-2.5 border uppercase font-bold text-xs tracking-wider transition-colors min-h-[42px]"
                        [ngClass]="capacityReached()
                          ? 'opacity-50 cursor-not-allowed bg-red-900/20 border-red-800 text-red-400'
                          : 'border-green-700 text-green-400 hover:bg-green-900/30 hover:border-green-400 cursor-pointer'"
                        (click)="addRoutine()"
                        [disabled]="capacityReached()">
                  + Allocate Priority Slot
                </button>
                <div class="text-xs text-center"
                     [ngClass]="capacityReached() ? 'text-red-400' : 'text-green-600'">
                  {{
                    capacityReached()
                      ? 'Processor slot capacity reached (' + routines().length + ' / ' + processorCapacity() + '). Upgrade Processor in Genesis Chamber.'
                      : 'Active Cycles: ' + routines().length + ' / ' + processorCapacity()
                  }}
                </div>
              </div>

              <div class="bg-gray-900/30 border border-gray-800 p-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-400">
                <span class="font-bold text-gray-300">DEFAULT FALLBACK</span>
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

  readonly routines = this.workshopStore.routines;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  readonly mobileTab = signal<'SLOTS' | 'REFERENCE'>('SLOTS');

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
