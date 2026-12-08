import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResearchProjectCard } from '../components/research-project-card';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { ResearchProject } from '../models/research-model';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';

interface CanisterMetric {
  id: string;
  label: string;
  completed: number;
  total: number;
  fillPercent: number;
  tone: 'cyan' | 'emerald' | 'amber' | 'teal';
}

@Component({
  selector: 'app-genesis-chamber',
  standalone: true,
  imports: [CommonModule, RouterLink, ResearchProjectCard],
  template: `
    <div class="substrata-room-stage sx-accent-teal text-teal-100 p-4 sm:p-6 font-mono">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/genesis.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-6">
        <header class="sx-page-header flex flex-wrap items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="sx-btn bg-black/55 text-teal-300 border border-teal-700/70 hover:border-teal-400 hover:bg-teal-950/60 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-black tracking-[0.2em] text-teal-300 drop-shadow-[0_0_12px_rgba(45,212,191,0.35)]">
                GENESIS CHAMBER // RESEARCH
              </h1>
              <p class="sx-label text-cyan-400/70 mt-0.5">Reverse-Engineer Zenith Tech into Workshop Blueprints</p>
            </div>
          </div>

          <a routerLink="/hardware"
             class="sx-btn bg-cyan-950/50 border border-cyan-500/70 text-cyan-300 hover:bg-cyan-900/50 hover:border-cyan-300 px-4 py-2 text-xs uppercase font-bold min-h-[40px] inline-flex items-center">
            WORKSHOP
          </a>
        </header>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Left Stage: Framed Zenith Monolith Active Decoder + Containment Canister Strip -->
          <div class="lg:col-span-4 space-y-5">
            <section class="substrata-panel border border-teal-500/45 p-5 space-y-4">
              <div class="sx-divider flex items-center justify-between gap-2">
                <h2 class="sx-title text-sm sm:text-base text-teal-300">
                  Active Decoder
                </h2>
                <span class="sx-chip"
                      [ngClass]="activeProject()
                        ? 'border-cyan-400 text-cyan-300 bg-cyan-950/60 animate-pulse'
                        : 'border-teal-800 text-teal-500 bg-black/50'">
                  {{ activeProject() ? 'SYNTHESIZING' : 'DORMANT' }}
                </span>
              </div>

              <!-- Framed Zenith Monolith Viewport -->
              <div data-testid="monolith-decoder-stage"
                   class="relative h-52 border overflow-hidden flex flex-col items-center justify-center p-3 substrata-scanlines transition-[border-color,box-shadow] duration-300"
                   [ngClass]="activeProject()
                     ? 'border-cyan-400/80 bg-gradient-to-b from-teal-950/55 via-black/70 to-cyan-950/55 shadow-[inset_0_0_32px_rgba(34,211,238,0.22)]'
                     : 'border-teal-900/60 bg-black/65'">
                @if (activeProject()) {
                  <div aria-hidden="true"
                       class="pointer-events-none absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-cyan-400/20 to-transparent substrata-scan-beam"></div>
                }

                <!-- Containment Gantry Brackets -->
                <span class="pointer-events-none absolute top-1.5 left-1.5 w-3 h-3 border-t border-l border-cyan-400/70"></span>
                <span class="pointer-events-none absolute top-1.5 right-1.5 w-3 h-3 border-t border-r border-cyan-400/70"></span>
                <span class="pointer-events-none absolute bottom-1.5 left-1.5 w-3 h-3 border-b border-l border-cyan-400/70"></span>
                <span class="pointer-events-none absolute bottom-1.5 right-1.5 w-3 h-3 border-b border-r border-cyan-400/70"></span>

                <div data-sx-decor aria-hidden="true" class="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 w-36 h-8 rounded-[50%] bg-cyan-400/20 blur-lg"></div>

                <!-- Zenith Monolith SVG -->
                <svg viewBox="0 0 120 140" class="w-24 h-28 relative z-10"
                     [ngClass]="activeProject() ? 'drop-shadow-[0_0_12px_rgba(16,185,129,0.7)]' : 'opacity-45'">
                  <!-- Industrial gantry frame -->
                  <rect x="24" y="6" width="72" height="106" fill="none" stroke="#1e3a4a" stroke-width="2" />
                  <line x1="24" y1="24" x2="96" y2="24" stroke="#1e3a4a" stroke-width="1.5" />
                  <!-- Monolith shard -->
                  <polygon points="60,12 80,38 76,94 60,114 44,94 40,38"
                           [attr.fill]="activeProject() ? '#062c2b' : '#081318'"
                           [attr.stroke]="activeProject() ? '#22d3ee' : '#1f4e52'"
                           stroke-width="2" />
                  <!-- Inner glowing circuit channels -->
                  <polyline points="60,22 60,48 70,58 70,84"
                            fill="none"
                            [attr.stroke]="activeProject() ? '#10b981' : '#134e4a'"
                            stroke-width="2" />
                  <polyline points="60,48 50,58 50,84"
                            fill="none"
                            [attr.stroke]="activeProject() ? '#22d3ee' : '#134e4a'"
                            stroke-width="2" />
                  <circle cx="60" cy="48" r="4"
                          [attr.fill]="activeProject() ? '#34d399' : '#115e59'" />
                  <!-- Energy Pedestal Ring -->
                  <ellipse cx="60" cy="126" rx="34" ry="6"
                           fill="none"
                           [attr.stroke]="activeProject() ? '#22d3ee' : '#155e75'"
                           stroke-width="2.2" />
                </svg>

                <div class="relative z-10 text-[10px] font-bold uppercase tracking-widest mt-1"
                     [ngClass]="activeProject() ? 'text-cyan-300' : 'text-teal-600'">
                  {{ activeProject() ? 'MONOLITH LINK LOCKED' : 'MONOLITH STANDBY' }}
                </div>
              </div>

              @if (activeProject(); as project) {
                <div class="space-y-3 pt-1">
                  <div class="text-center">
                    <h3 class="text-base font-black text-white uppercase">{{ project.name }}</h3>
                    <p class="text-xs text-teal-300/85 mt-1">{{ project.description }}</p>
                  </div>

                  <div class="space-y-1.5">
                    <div class="flex justify-between items-baseline text-xs font-bold text-cyan-300">
                      <span class="sx-label">Decoding Blueprint</span>
                      <span class="sx-readout text-sm">{{ project.progressPercent.toFixed(0) }}%</span>
                    </div>
                    <div class="sx-meter sx-accent-cyan w-full h-3">
                      <div class="h-full bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 transition-all duration-300"
                           [style.width.%]="project.progressPercent"></div>
                    </div>
                  </div>
                </div>
              } @else {
                <div class="py-3 text-center text-teal-400/85 space-y-1.5">
                  <div class="text-xl font-black tracking-[0.4em] text-teal-300/90">IDLE</div>
                  <p class="text-xs">Select an unlocked blueprint from the queue to start decoding.</p>
                </div>
              }
            </section>

            <!-- Containment Canister Progress Strip -->
            <section data-testid="containment-canister-strip"
                     class="substrata-panel border border-teal-500/40 p-4 space-y-3">
              <div class="sx-divider flex items-center justify-between gap-2">
                <h2 class="sx-title text-xs text-teal-300">
                  CONTAINMENT CANISTERS
                </h2>
                <span class="sx-chip border-cyan-700/60 bg-black/60 text-cyan-400">M3 ARCHIVE BRIDGE</span>
              </div>

              <div class="grid grid-cols-4 gap-2">
                @for (canister of canisters(); track canister.id) {
                  <div class="sx-well min-w-0 p-2 flex flex-col items-center gap-0">
                    <div data-sx-decor aria-hidden="true" class="w-9 h-1.5 bg-gradient-to-b from-slate-400/70 to-slate-700/80 border border-slate-500/50"></div>
                    <div class="relative w-7 h-16 border-x border-cyan-600/60 bg-black/80 overflow-hidden flex items-end shadow-[inset_3px_0_4px_rgba(255,255,255,0.06),inset_-3px_0_6px_rgba(0,0,0,0.6)]">
                      <div class="w-full transition-all duration-300"
                           [ngClass]="{
                             'bg-gradient-to-t from-cyan-500 to-emerald-300': canister.tone === 'cyan',
                             'bg-gradient-to-t from-emerald-500 to-teal-300': canister.tone === 'emerald',
                             'bg-gradient-to-t from-amber-500 to-yellow-300': canister.tone === 'amber',
                             'bg-gradient-to-t from-teal-500 to-cyan-300': canister.tone === 'teal'
                           }"
                           [style.height.%]="canister.fillPercent"></div>
                      <span aria-hidden="true"
                            class="pointer-events-none absolute inset-0 border-x border-white/10"></span>
                    </div>
                    <div data-sx-decor aria-hidden="true" class="w-9 h-1.5 mb-1.5 bg-gradient-to-t from-slate-400/60 to-slate-700/80 border border-slate-500/50"></div>
                    <div class="sx-readout text-[10px] text-white">
                      {{ canister.completed }}/{{ canister.total }}
                    </div>
                    <div class="text-[9px] tracking-wider text-teal-300/70 uppercase text-center leading-tight mt-0.5 break-words max-w-full">
                      {{ canister.label }}
                    </div>
                  </div>
                }
              </div>
            </section>
          </div>

          <!-- Squad Expansion & Reverse Engineering Queue -->
          <div class="lg:col-span-8 space-y-6">
            <section data-testid="squad-expansion"
                     class="substrata-panel border border-teal-500/40 p-5 space-y-4">
              <div class="sx-divider flex flex-wrap justify-between items-center gap-2">
                <h2 class="sx-title text-sm sm:text-base text-teal-300 tracking-[0.14em]">
                  SQUAD EXPANSION // DRONE BAYS &amp; SEMI-AI ({{ squadCompletedCount() }}/{{ squadProjects().length }})
                </h2>
                <span class="sx-chip border-cyan-700/60 bg-black/60 text-cyan-300">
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

            <section class="substrata-panel border border-teal-500/40 p-5 space-y-4">
              <div class="sx-divider flex flex-wrap justify-between items-center gap-2">
                <h2 class="sx-title text-sm sm:text-base text-teal-300 tracking-[0.14em]">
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

  readonly canisters = computed<CanisterMetric[]>(() => {
    const all = this.projects();
    const buildMetric = (
      id: string,
      label: string,
      tone: CanisterMetric['tone'],
      predicate: (project: ResearchProject) => boolean
    ): CanisterMetric => {
      const subset = all.filter(predicate);
      const completed = subset.filter((p) => p.isCompleted).length;
      const total = Math.max(1, subset.length);
      return {
        id,
        label,
        completed,
        total: subset.length,
        fillPercent: Math.round((completed / total) * 100),
        tone
      };
    };

    return [
      buildMetric('bays', 'BAYS', 'cyan', (p) => p.unlockedBayNumber !== undefined),
      buildMetric('semi', 'SEMI-AI', 'amber', (p) => !!p.unlockedComponentId?.startsWith('semi-')),
      buildMetric(
        'chassis',
        'FRAMES',
        'emerald',
        (p) =>
          !!p.unlockedComponentId &&
          (p.unlockedComponentId.startsWith('form-') ||
            p.unlockedComponentId.startsWith('hull-') ||
            p.unlockedComponentId.startsWith('blade-') ||
            p.unlockedComponentId.startsWith('shield-'))
      ),
      buildMetric(
        'systems',
        'SYSTEMS',
        'teal',
        (p) =>
          !!p.unlockedComponentId &&
          (p.unlockedComponentId.startsWith('eng-') ||
            p.unlockedComponentId.startsWith('cell-') ||
            p.unlockedComponentId.startsWith('react-') ||
            p.unlockedComponentId.startsWith('proc-') ||
            p.unlockedComponentId.startsWith('sens-'))
      )
    ];
  });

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
