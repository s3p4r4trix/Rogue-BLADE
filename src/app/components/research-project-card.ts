import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PlayerResources } from '../models/player-model';
import { ResearchProject } from '../models/research-model';

/**
 * Reusable research blueprint card for GenesisChamber, supporting standard
 * hardware blueprints, Drone Bay 2-5 unlocks, and Semi-AI modules.
 */
@Component({
  selector: 'app-research-project-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div [attr.data-testid]="'research-card-' + project().id"
         class="p-4 border flex flex-col gap-3 h-full"
         [ngClass]="{
           'border-green-700 bg-green-950/15': project().isCompleted,
           'border-purple-400 bg-purple-950/20': project().isStarted,
           'border-purple-800/70 bg-black/70': !project().isStarted && !project().isCompleted && prereqsMet(),
           'border-gray-800 bg-black/40 opacity-60': !project().isCompleted && !prereqsMet()
         }">
      <div class="flex justify-between items-center gap-2">
        <span class="text-xs font-bold px-2 py-0.5 border uppercase"
              [ngClass]="project().isCompleted ? 'border-green-600 text-green-400' : 'border-purple-700 text-purple-300'">
          {{ project().isCompleted ? 'UNLOCKED' : (project().unlockedBayNumber ? 'BAY ' + project().unlockedBayNumber : project().category) }}
        </span>
        <span class="text-xs text-purple-400">{{ project().timeToCompleteSeconds }}s</span>
      </div>

      <div>
        <h3 class="text-sm font-bold text-white uppercase">{{ project().name }}</h3>
        <p class="text-xs text-gray-300 mt-1">{{ project().description }}</p>
        @if (statLine(); as stats) {
          <p class="text-xs text-cyan-300 font-bold mt-1.5">{{ stats }}</p>
        }
      </div>

      @if (!prereqsMet() && !project().isCompleted) {
        <p class="text-xs text-yellow-400">
          Requires: {{ prereqLabels() }}
        </p>
      }

      <div class="mt-auto pt-3 border-t border-purple-900/30">
        @if (!project().isCompleted && !project().isStarted) {
          <div class="grid grid-cols-3 gap-2 mb-3 text-xs text-center">
            <div [ngClass]="resources().polymer >= project().costPolymer ? 'text-blue-300' : 'text-red-400'">
              PLY {{ project().costPolymer }}
            </div>
            <div [ngClass]="resources().scrap >= project().costScrap ? 'text-orange-300' : 'text-red-400'">
              SCR {{ project().costScrap }}
            </div>
            <div [ngClass]="resources().credits >= project().costCredits ? 'text-yellow-300' : 'text-red-400'">
              CR {{ project().costCredits }}
            </div>
          </div>
          <button type="button"
                  (click)="decode.emit(project().id)"
                  [disabled]="!prereqsMet() || !canAfford() || decoderBusy()"
                  class="w-full py-2.5 bg-purple-900/40 border border-purple-500 text-purple-200 uppercase text-xs font-bold hover:bg-purple-600 hover:text-black disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px]">
            {{ !prereqsMet() ? 'PREREQUISITE LOCKED' : decoderBusy() ? 'DECODER BUSY' : 'DECODE BLUEPRINT' }}
          </button>
        } @else if (project().isStarted) {
          <div class="text-center py-2 text-purple-300 text-xs font-bold uppercase animate-pulse">
            Decoding ({{ project().progressPercent.toFixed(0) }}%)...
          </div>
        } @else {
          <div class="text-center py-2 text-green-400 text-xs font-bold uppercase border border-green-800/50 bg-green-950/20">
            {{ project().unlockedBayNumber ? 'Drone Bay Online' : 'Available in Workshop' }}
          </div>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ResearchProjectCard {
  project = input.required<ResearchProject>();
  prereqsMet = input.required<boolean>();
  canAfford = input.required<boolean>();
  decoderBusy = input.required<boolean>();
  prereqLabels = input.required<string>();
  resources = input.required<PlayerResources>();
  statLine = input<string | null>(null);

  decode = output<string>();
}
