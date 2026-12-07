import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResearchProjectCard } from '../components/research-project-card';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { ResearchProject } from '../models/research-model';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-genesis-chamber',
  standalone: true,
  imports: [CommonModule, RouterLink, ResearchProjectCard],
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

          <!-- Squad Expansion & Reverse Engineering Queue -->
          <div class="lg:col-span-8 space-y-6">
            <section data-testid="squad-expansion"
                     class="bg-[#030014]/95 border border-purple-900/50 p-5 neuro-panel space-y-4">
              <div class="flex flex-wrap justify-between items-center gap-2 border-b border-purple-800 pb-2">
                <h2 class="text-base text-purple-400 font-bold uppercase tracking-wider">
                  SQUAD EXPANSION // DRONE BAYS &amp; SEMI-AI ({{ squadCompletedCount() }}/{{ squadProjects().length }})
                </h2>
                <span class="text-xs font-bold text-cyan-300">
                  Active Bays: {{ workshopStore.unlockedBayCount() }} / 5
                </span>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                @for (project of squadProjects(); track project.id) {
                  <app-research-project-card
                    [project]="project"
                    [prereqsMet]="research.arePrerequisitesMet(project)"
                    [canAfford]="canAfford(project)"
                    [decoderBusy]="!!activeProjectId()"
                    [prereqLabels]="getPrereqLabels(project)"
                    [resources]="playerStore.resources()"
                    [statLine]="getSquadStatLine(project)"
                    (decode)="startResearch($event)" />
                }
              </div>
            </section>

            <section class="bg-[#030014]/95 border border-purple-900/50 p-5 neuro-panel space-y-4">
              <div class="flex flex-wrap justify-between items-center gap-2 border-b border-purple-800 pb-2">
                <h2 class="text-base text-purple-400 font-bold uppercase tracking-wider">
                  Blueprint Queue ({{ blueprintCompletedCount() }} / {{ blueprintProjects().length }})
                </h2>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                @for (project of blueprintProjects(); track project.id) {
                  <app-research-project-card
                    [project]="project"
                    [prereqsMet]="research.arePrerequisitesMet(project)"
                    [canAfford]="canAfford(project)"
                    [decoderBusy]="!!activeProjectId()"
                    [prereqLabels]="getPrereqLabels(project)"
                    [resources]="playerStore.resources()"
                    (decode)="startResearch($event)" />
                }
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GenesisChamber {
  readonly research = inject(ResearchService);
  readonly playerStore = inject(PlayerStore);
  readonly workshopStore = inject(WorkshopStore);

  readonly projects = this.research.projects;
  readonly activeProjectId = this.research.activeProjectId;

  readonly activeProject = computed(() =>
    this.projects().find((project) => project.id === this.activeProjectId())
  );

  readonly squadProjects = computed(() => {
    const squad = this.projects().filter(
      (project) =>
        project.unlockedBayNumber !== undefined || project.unlockedComponentId?.startsWith('semi-')
    );
    return [...squad].sort((a, b) => {
      const aBay = a.unlockedBayNumber ?? Number.MAX_SAFE_INTEGER;
      const bBay = b.unlockedBayNumber ?? Number.MAX_SAFE_INTEGER;
      return aBay - bBay;
    });
  });

  readonly blueprintProjects = computed(() =>
    this.projects().filter(
      (project) =>
        project.unlockedBayNumber === undefined && !project.unlockedComponentId?.startsWith('semi-')
    )
  );

  readonly squadCompletedCount = computed(
    () => this.squadProjects().filter((project) => project.isCompleted).length
  );

  readonly blueprintCompletedCount = computed(
    () => this.blueprintProjects().filter((project) => project.isCompleted).length
  );

  /** Formats Semi-AI stat highlights so players can compare IFF and reaction scaling before decoding. */
  getSquadStatLine(project: ResearchProject): string | null {
    if (!project.unlockedComponentId?.startsWith('semi-')) return null;
    const semiAI = HARDWARE_INVENTORY.semiAIs.find((ai) => ai.id === project.unlockedComponentId);
    if (!semiAI) return null;
    return `IFF ${semiAI.iffAccuracy}% | Reaction x${semiAI.reactionTimeMult}`;
  }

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
