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
         class="sx-well p-4 flex flex-col gap-3 h-full"
         [ngClass]="{
           'border-emerald-500/70 bg-emerald-950/20': project().isCompleted,
           'border-cyan-400 bg-cyan-950/30 shadow-[inset_0_0_24px_rgba(34,211,238,0.18)]': project().isStarted,
           'border-teal-700/70 bg-black/65 hover:border-teal-500/80': !project().isStarted && !project().isCompleted && prereqsMet(),
           'border-gray-800 bg-black/45 opacity-60': !project().isCompleted && !prereqsMet()
         }">
      <div class="flex justify-between items-center gap-2">
        <span class="sx-chip text-[10px]"
              [ngClass]="project().isCompleted ? 'border-emerald-500 text-emerald-300' : 'border-teal-600 text-teal-300'">
          {{ project().isCompleted ? 'UNLOCKED' : (project().unlockedBayNumber ? 'BAY ' + project().unlockedBayNumber : project().category) }}
        </span>
        <span class="sx-chip sx-readout border-cyan-800/60 bg-black/50 text-cyan-400">{{ project().timeToCompleteSeconds }}s</span>
      </div>

      <div>
        <h3 class="text-sm font-bold text-white uppercase tracking-wider">{{ project().name }}</h3>
        <p class="text-xs text-gray-300/85 leading-relaxed mt-1">{{ project().description }}</p>
        @if (statLine(); as stats) {
          <p class="sx-readout text-[11px] text-cyan-300 mt-1.5">{{ stats }}</p>
        }
      </div>

      @if (!prereqsMet() && !project().isCompleted) {
        <p class="text-xs text-amber-300 border-l-2 border-amber-500/60 pl-2">
          Requires: {{ prereqLabels() }}
        </p>
      }

      <div class="mt-auto pt-3 bg-[linear-gradient(90deg,rgba(45,212,191,0.35),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
        @if (!project().isCompleted && !project().isStarted) {
          <div class="grid grid-cols-3 gap-2 mb-3 text-[11px] text-center sx-readout">
            <div class="bg-black/40 py-1 border border-white/5" [ngClass]="resources().polymer >= project().costPolymer ? 'text-cyan-300' : 'text-rose-400'">
              PLY {{ project().costPolymer }}
            </div>
            <div class="bg-black/40 py-1 border border-white/5" [ngClass]="resources().scrap >= project().costScrap ? 'text-orange-300' : 'text-rose-400'">
              SCR {{ project().costScrap }}
            </div>
            <div class="bg-black/40 py-1 border border-white/5" [ngClass]="resources().credits >= project().costCredits ? 'text-amber-300' : 'text-rose-400'">
              CR {{ project().costCredits }}
            </div>
          </div>
          <button type="button"
                  (click)="decode.emit(project().id)"
                  [disabled]="!prereqsMet() || !canAfford() || decoderBusy()"
                  class="sx-btn w-full py-2.5 bg-teal-950/60 border border-teal-400 text-teal-200 uppercase text-xs font-bold hover:bg-teal-400 hover:text-black disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px]">
            {{ !prereqsMet() ? 'PREREQUISITE LOCKED' : decoderBusy() ? 'DECODER BUSY' : 'DECODE BLUEPRINT' }}
          </button>
        } @else if (project().isStarted) {
          <div class="text-center py-2 text-cyan-300 text-xs font-bold uppercase animate-pulse">
            Decoding ({{ project().progressPercent.toFixed(0) }}%)...
          </div>
        } @else {
          <div class="sx-well sx-accent-emerald text-center py-2 text-emerald-300 text-xs font-bold uppercase tracking-wider border-emerald-700/60 bg-emerald-950/30">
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
