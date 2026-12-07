import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResearchProject } from '../models/research-model';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';

@Component({
  selector: 'app-genesis-chamber',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="min-h-screen text-purple-300 p-4 sm:p-6 font-mono">
      <div class="max-w-7xl mx-auto space-y-6">
        <header class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-purple-800 pb-3">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="text-purple-400 border border-purple-800 hover:bg-purple-900/50 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold tracking-widest text-purple-400">
                GENESIS CHAMBER // RESEARCH
              </h1>
              <p class="text-xs text-purple-500">Reverse-Engineer Zenith Tech into Workshop Blueprints</p>
            </div>
          </div>

          <a routerLink="/hardware"
             class="bg-blue-900/30 border border-blue-600 text-blue-300 hover:bg-blue-800/50 px-4 py-2 text-xs uppercase font-bold min-h-[40px] inline-flex items-center">
            WORKSHOP
          </a>
        </header>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Active Project Panel -->
          <section class="lg:col-span-4 bg-[#030014]/95 border border-purple-900/50 p-5 neuro-panel space-y-4">
            <h2 class="text-base text-purple-400 font-bold border-b border-purple-800 pb-2 uppercase tracking-wider">
              Active Decoder
            </h2>

            @if (activeProject(); as project) {
              <div class="space-y-4 py-2">
                <div class="text-center">
                  <div class="text-4xl text-purple-400 mb-2">⚛</div>
                  <h3 class="text-lg font-black text-white uppercase">{{ project.name }}</h3>
                  <p class="text-xs text-purple-400 mt-1">{{ project.description }}</p>
                </div>

                <div class="space-y-2">
                  <div class="flex justify-between text-xs font-bold text-purple-300">
                    <span>Decoding Blueprint</span>
                    <span>{{ project.progressPercent.toFixed(0) }}%</span>
                  </div>
                  <div class="w-full h-3 bg-purple-950/40 border border-purple-800 overflow-hidden">
                    <div class="h-full bg-purple-500 transition-all duration-300"
                         [style.width.%]="project.progressPercent"></div>
                  </div>
                </div>
              </div>
            } @else {
              <div class="py-8 text-center text-purple-500 space-y-2">
                <div class="text-3xl font-bold">IDLE</div>
                <p class="text-xs">Select an unlocked blueprint from the queue to start decoding.</p>
              </div>
            }
          </section>

          <!-- Reverse Engineering Queue -->
          <section class="lg:col-span-8 bg-[#030014]/95 border border-purple-900/50 p-5 neuro-panel space-y-4">
            <div class="flex flex-wrap justify-between items-center gap-2 border-b border-purple-800 pb-2">
              <h2 class="text-base text-purple-400 font-bold uppercase tracking-wider">
                Blueprint Queue ({{ completedCount() }} / {{ projects().length }})
              </h2>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              @for (project of projects(); track project.id) {
                @let prereqsMet = research.arePrerequisitesMet(project);
                <div class="p-4 border flex flex-col gap-3"
                     [ngClass]="{
                       'border-green-700 bg-green-950/15': project.isCompleted,
                       'border-purple-400 bg-purple-950/20': project.isStarted,
                       'border-purple-800/70 bg-black/70': !project.isStarted && !project.isCompleted && prereqsMet,
                       'border-gray-800 bg-black/40 opacity-60': !project.isCompleted && !prereqsMet
                     }">
                  <div class="flex justify-between items-center gap-2">
                    <span class="text-xs font-bold px-2 py-0.5 border uppercase"
                          [ngClass]="project.isCompleted ? 'border-green-600 text-green-400' : 'border-purple-700 text-purple-300'">
                      {{ project.isCompleted ? 'UNLOCKED' : project.category }}
                    </span>
                    <span class="text-xs text-purple-400">{{ project.timeToCompleteSeconds }}s</span>
                  </div>

                  <div>
                    <h3 class="text-sm font-bold text-white uppercase">{{ project.name }}</h3>
                    <p class="text-xs text-gray-300 mt-1">{{ project.description }}</p>
                  </div>

                  @if (!prereqsMet && !project.isCompleted) {
                    <p class="text-xs text-yellow-400">
                      Requires: {{ getPrereqLabels(project) }}
                    </p>
                  }

                  <div class="mt-auto pt-3 border-t border-purple-900/30">
                    @if (!project.isCompleted && !project.isStarted) {
                      <div class="grid grid-cols-3 gap-2 mb-3 text-xs text-center">
                        <div [ngClass]="playerStore.resources().polymer >= project.costPolymer ? 'text-blue-300' : 'text-red-400'">
                          PLY {{ project.costPolymer }}
                        </div>
                        <div [ngClass]="playerStore.resources().scrap >= project.costScrap ? 'text-orange-300' : 'text-red-400'">
                          SCR {{ project.costScrap }}
                        </div>
                        <div [ngClass]="playerStore.resources().credits >= project.costCredits ? 'text-yellow-300' : 'text-red-400'">
                          CR {{ project.costCredits }}
                        </div>
                      </div>
                      <button (click)="startResearch(project.id)"
                              [disabled]="!prereqsMet || !canAfford(project) || !!activeProjectId()"
                              class="w-full py-2.5 bg-purple-900/40 border border-purple-500 text-purple-200 uppercase text-xs font-bold hover:bg-purple-600 hover:text-black disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px]">
                        {{ !prereqsMet ? 'PREREQUISITE LOCKED' : activeProjectId() ? 'DECODER BUSY' : 'DECODE BLUEPRINT' }}
                      </button>
                    } @else if (project.isStarted) {
                      <div class="text-center py-2 text-purple-300 text-xs font-bold uppercase animate-pulse">
                        Decoding ({{ project.progressPercent.toFixed(0) }}%)...
                      </div>
                    } @else {
                      <div class="text-center py-2 text-green-400 text-xs font-bold uppercase border border-green-800/50 bg-green-950/20">
                        Available in Workshop
                      </div>
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GenesisChamber {
  readonly research = inject(ResearchService);
  readonly playerStore = inject(PlayerStore);

  readonly projects = this.research.projects;
  readonly activeProjectId = this.research.activeProjectId;

  readonly activeProject = computed(() =>
    this.projects().find((project) => project.id === this.activeProjectId())
  );

  readonly completedCount = computed(
    () => this.projects().filter((project) => project.isCompleted).length
  );

  canAfford(project: ResearchProject): boolean {
    const resources = this.playerStore.resources();
    return (
      resources.polymer >= project.costPolymer &&
      resources.scrap >= project.costScrap &&
      resources.credits >= project.costCredits
    );
  }

  getPrereqLabels(project: ResearchProject): string {
    const all = this.projects();
    return project.prerequisites
      .map((preId) => all.find((p) => p.id === preId)?.name || preId)
      .join(', ');
  }

  startResearch(projectId: string): void {
    this.research.startResearch(projectId);
  }
}
