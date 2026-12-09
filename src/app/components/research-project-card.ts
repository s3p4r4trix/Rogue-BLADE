import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  AVAILABILITY_PRESENTATION,
  resolveResearchAvailability,
  STATUS_TONE_BADGE_CLASSES,
} from '../models/availability.model';
import { PlayerResources } from '../models/player-model';
import { ResearchProject } from '../models/research-model';
import { RESOURCE_KEYS, RESOURCE_LABELS } from '../utils/economy.utils';

interface CostLine {
  readonly name: string;
  readonly have: number;
  readonly need: number;
}

/**
 * Research blueprint card for the Genesis Chamber (hardware blueprints, Drone Bay 2-5 unlocks,
 * Semi-AI modules). Every visual state comes from the shared availability vocabulary so the
 * badge, cost colors, and button always agree.
 */
@Component({
  selector: 'app-research-project-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <article [attr.data-testid]="'research-card-' + project().id"
             [attr.data-state]="state()"
             class="py-3.5 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_14rem_8.5rem] gap-x-5 gap-y-2.5 md:items-center border-b border-white/10 last:border-b-0"
             [class.opacity-70]="state() === 'locked'">
      <div class="min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="font-semibold text-white">{{ project().name }}</h3>
          @if (slotLabel(); as slot) {
            <span data-testid="blueprint-slot-tag"
                  class="sx-chip border-cyan-500/45 bg-cyan-950/40 text-cyan-200">{{ slot }}</span>
          }
          <span class="sx-chip" [ngClass]="badgeClasses()">{{ presentation().label }}</span>
        </div>
        <p class="mt-0.5 text-sm text-slate-300 line-clamp-2">{{ project().description }}</p>
        @if (statLine(); as stats) {
          <p class="sx-readout mt-0.5 text-xs text-cyan-300">{{ stats }}</p>
        }
        @if (state() === 'locked') {
          <p class="mt-0.5 text-sm text-slate-400">Requires {{ prereqLabels() }}</p>
        }
      </div>

      @switch (state()) {
        @case ('in-progress') {
          <div class="md:col-span-2 space-y-1">
            <div class="flex justify-between text-sm text-cyan-200">
              <span>Researching…</span>
              <span class="sx-readout">{{ project().progressPercent.toFixed(0) }}%</span>
            </div>
            <div class="sx-meter sx-accent-cyan h-2">
              <div class="h-full bg-cyan-400 transition-[width] duration-300" [style.width.%]="project().progressPercent"></div>
            </div>
          </div>
        }
        @case ('done') {
          <p class="md:col-span-2 md:text-right text-sm text-emerald-300">
            {{ project().unlockedBayNumber ? 'Bay unlocked for good' : 'Find it in the Workshop' }}
          </p>
        }
        @default {
          <dl class="grid grid-cols-2 gap-2 text-xs" [attr.aria-label]="'Cost, takes ' + project().timeToCompleteSeconds + ' seconds'">
            @for (cost of costLines(); track cost.name) {
              <div>
                <dt class="text-slate-400">{{ cost.name }}</dt>
                <dd class="sx-readout" [ngClass]="cost.have >= cost.need ? 'text-slate-100' : 'text-rose-300'">
                  {{ cost.have }}<span class="text-slate-500">/{{ cost.need }}</span>
                </dd>
              </div>
            }
          </dl>
          @if (presentation().actionable) {
            <button type="button"
                    (click)="decode.emit(project().id)"
                    [disabled]="decoderBusy()"
                    [title]="decoderBusy() ? 'Another project is researching' : 'Takes ' + project().timeToCompleteSeconds + 's'"
                    class="sx-btn min-h-[44px] px-4 text-sm font-semibold border
                           enabled:bg-emerald-500 enabled:text-black enabled:border-emerald-400 enabled:hover:bg-emerald-400
                           disabled:text-slate-400 disabled:border-slate-700 disabled:cursor-not-allowed">
              {{ decoderBusy() ? 'Slot busy' : 'Start · ' + project().timeToCompleteSeconds + 's' }}
            </button>
          } @else {
            <p class="text-xs text-slate-400 md:text-right">Takes {{ project().timeToCompleteSeconds }}s</p>
          }
        }
      }
    </article>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResearchProjectCard {
  project = input.required<ResearchProject>();
  prereqsMet = input.required<boolean>();
  canAfford = input.required<boolean>();
  decoderBusy = input.required<boolean>();
  prereqLabels = input.required<string>();
  resources = input.required<PlayerResources>();
  statLine = input<string | null>(null);
  slotLabel = input<string | null>(null);

  decode = output<string>();

  readonly state = computed(() =>
    resolveResearchAvailability({
      isCompleted: this.project().isCompleted,
      isStarted: this.project().isStarted,
      prerequisitesMet: this.prereqsMet(),
      canAfford: this.canAfford(),
    }),
  );

  readonly presentation = computed(() => AVAILABILITY_PRESENTATION[this.state()]);
  readonly badgeClasses = computed(() => STATUS_TONE_BADGE_CLASSES[this.presentation().tone]);

  /** Costs as "have / need" so the player sees the shortfall, not just the price. */
  readonly costLines = computed<CostLine[]>(() => {
    const resources = this.resources();
    const project = this.project();
    return RESOURCE_KEYS.filter((key) => (project.cost[key] ?? 0) > 0).map((key) => ({
      name: RESOURCE_LABELS[key],
      have: resources[key],
      need: project.cost[key] ?? 0,
    }));
  });
}
