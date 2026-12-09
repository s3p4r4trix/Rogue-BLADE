import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DroneFabricationPanel } from '../components/drone-fabrication-panel';
import { PageHeader } from '../components/page-header';
import { ResearchProjectCard } from '../components/research-project-card';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { ResearchProject } from '../models/research-model';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';
import { canAffordCost } from '../utils/economy.utils';

/** Project list filters. "Available" also holds unaffordable and in-progress work. */
type ResearchFilter = 'available' | 'locked' | 'done';

interface ProjectGroup {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  readonly projects: ResearchProject[];
}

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
  imports: [CommonModule, DroneFabricationPanel, PageHeader, ResearchProjectCard],
  template: `
    <div class="substrata-room-stage sx-accent-teal text-teal-100 p-4 sm:p-6">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/genesis.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-6">
        <app-page-header title="Research"
                         eyebrow="Genesis Chamber"
                         summary="Spend Polymer and Zenith Data to permanently unlock parts, drone bays, and AI modules. Research survives a squad wipe. One project at a time." />

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Left Stage: Framed Zenith Monolith Active Decoder + Containment Canister Strip -->
          <div class="lg:col-span-4 space-y-5">
            <section class="substrata-panel border border-teal-500/45 p-5 space-y-4">
              <div class="sx-divider flex items-center justify-between gap-2">
                <h2 class="sx-title text-sm sm:text-base text-teal-300">
                  Current research
                </h2>
                <span class="sx-chip"
                      [ngClass]="activeProject()
                        ? 'border-cyan-400 text-cyan-300 bg-cyan-950/60 animate-pulse'
                        : 'border-teal-800 text-teal-500 bg-black/50'">
                  {{ activeProject() ? 'Researching' : 'Idle' }}
                </span>
              </div>

              <!-- Framed Zenith Monolith Viewport -->
              <div data-testid="monolith-decoder-stage"
                   [class.max-lg:hidden]="!activeProject()"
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

                <div class="relative z-10 text-xs font-bold uppercase tracking-wide mt-1"
                     [ngClass]="activeProject() ? 'text-cyan-300' : 'text-teal-600'">
                  {{ activeProject() ? 'Monolith link locked' : 'Monolith standby' }}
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
                      <span class="sx-label">Progress</span>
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
                  <p class="text-sm">Nothing is being researched. Pick an available project and press <span class="text-emerald-300 font-semibold">Start</span>.</p>
                </div>
              }
            </section>

            <!-- Containment Canister Progress Strip -->
            <section data-testid="containment-canister-strip"
                     class="max-lg:hidden substrata-panel border border-teal-500/40 p-4 space-y-3">
              <div class="sx-divider flex items-center justify-between gap-2">
                <h2 class="sx-title text-xs text-teal-300">
                  Unlocked so far
                </h2>
              </div>

              <div class="grid grid-cols-4 gap-2">
                @for (canister of canisters(); track canister.id) {
                  <div class="sx-well min-w-0 p-2 flex flex-col items-center gap-0">
                    <div data-sx-decor aria-hidden="true" class="w-9 h-1.5 bg-gradient-to-b from-slate-400/70 to-slate-700/80 border border-slate-500/50"></div>
                    <div class="relative w-7 h-16 border-x border-cyan-600/60 bg-black/80 overflow-hidden flex items-end shadow-[inset_3px_0_4px_rgba(255,255,255,0.06),inset_-3px_0_6px_rgba(0,0,0,0.6)]">
                      <div data-testid="canister-fill"
                           class="w-full bg-gradient-to-t transition-all duration-300"
                           [ngClass]="canisterFillClasses[canister.tone]"
                           [style.height.%]="canister.fillPercent"></div>
                      <span aria-hidden="true"
                            class="pointer-events-none absolute inset-0 border-x border-white/10"></span>
                    </div>
                    <div data-sx-decor aria-hidden="true" class="w-9 h-1.5 mb-1.5 bg-gradient-to-t from-slate-400/60 to-slate-700/80 border border-slate-500/50"></div>
                    <div class="sx-readout text-xs text-white">
                      {{ canister.completed }}/{{ canister.total }}
                    </div>
                    <div class="text-xs text-teal-200/80 text-center leading-tight mt-0.5 break-words max-w-full">
                      {{ canister.label }}
                    </div>
                  </div>
                }
              </div>
            </section>
          </div>

          <!-- Project list, filtered by availability -->
          <div class="lg:col-span-8 space-y-6">
            <app-drone-fabrication-panel />

            <div role="tablist" aria-label="Filter projects" class="grid grid-cols-3 gap-2" data-testid="research-filter-tabs">
              @for (filter of filterTabs(); track filter.id) {
                <button type="button" role="tab"
                        [id]="'research-tab-' + filter.id"
                        aria-controls="research-tabpanel"
                        [attr.aria-selected]="activeFilter() === filter.id"
                        [attr.tabindex]="activeFilter() === filter.id ? 0 : -1"
                        (click)="activeFilter.set(filter.id)"
                        (keydown)="onFilterKeydown($event, $index)"
                        class="sx-btn min-h-[44px] px-2 text-sm font-semibold border whitespace-nowrap"
                        [ngClass]="activeFilter() === filter.id
                          ? 'bg-teal-400 text-black border-teal-300'
                          : 'bg-black/60 text-teal-200 border-teal-800 hover:border-teal-500'">
                  {{ filter.label }} <span class="sx-readout opacity-75">{{ filter.count }}</span>
                </button>
              }
            </div>

            <div id="research-tabpanel"
                 role="tabpanel"
                 [attr.aria-labelledby]="'research-tab-' + activeFilter()"
                 class="space-y-6">
              @for (group of visibleGroups(); track group.id) {
                <section [attr.data-testid]="group.id" class="substrata-panel border border-teal-500/40 p-5 space-y-4">
                  <div class="sx-divider">
                    <h2 class="sx-title text-sm sm:text-base text-teal-300">{{ group.title }}</h2>
                    <p class="mt-1 text-sm text-slate-400">{{ group.hint }}</p>
                  </div>
                  <div>
                    @for (project of group.projects; track project.id) {
                      <app-research-project-card
                        [project]="project"
                        [prereqsMet]="research.arePrerequisitesMet(project)"
                        [canAfford]="canAfford(project)"
                        [decoderBusy]="!!activeProjectId()"
                        [prereqLabels]="getPrereqLabels(project)"
                        [resources]="playerStore.resources()"
                        [statLine]="getSquadStatLine(project)"
                        [slotLabel]="getBlueprintSlotLabel(project)"
                        (decode)="startResearch($event)" />
                    }
                  </div>
                </section>
              } @empty {
                <p class="substrata-panel border border-teal-500/40 p-5 text-sm text-slate-300">
                  {{ emptyMessage() }}
                </p>
              }
            </div>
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

  /** Gradient stops per canister tone; kept separate from `bg-gradient-to-t` so NgClass never strips it. */
  protected readonly canisterFillClasses: Record<CanisterMetric['tone'], string> = {
    cyan: 'from-cyan-500 to-emerald-300',
    emerald: 'from-emerald-500 to-teal-300',
    amber: 'from-amber-500 to-yellow-300',
    teal: 'from-teal-500 to-cyan-300'
  };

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

  readonly maxDroneBays = COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS;

  readonly activeFilter = signal<ResearchFilter>('available');

  /**
   * Buckets a project for the filter tabs. WHY: the full list mixed finished, locked, and
   * startable projects with similar styling; filtering by what the player can act on now keeps
   * the default view short and actionable.
   */
  private filterOf(project: ResearchProject): ResearchFilter {
    if (project.isCompleted) return 'done';
    if (project.isStarted || this.research.arePrerequisitesMet(project)) return 'available';
    return 'locked';
  }

  readonly filterTabs = computed(() => {
    const all = this.projects();
    const countOf = (filter: ResearchFilter) => all.filter((project) => this.filterOf(project) === filter).length;
    return [
      { id: 'available' as const, label: 'Available', count: countOf('available') },
      { id: 'locked' as const, label: 'Locked', count: countOf('locked') },
      { id: 'done' as const, label: 'Done', count: countOf('done') },
    ];
  });

  readonly visibleGroups = computed<ProjectGroup[]>(() => {
    const filter = this.activeFilter();
    const groups: ProjectGroup[] = [
      {
        id: 'squad-expansion',
        title: 'Drone bays & AI modules',
        hint: `Each bay permanently lets you field one more drone. You have ${this.workshopStore.unlockedBayCount()} of ${this.maxDroneBays} bays.`,
        projects: this.squadProjects().filter((project) => this.filterOf(project) === filter),
      },
      {
        id: 'blueprint-queue',
        title: 'Part blueprints',
        hint: 'Unlocked parts appear in the Workshop part pickers.',
        projects: this.blueprintProjects().filter((project) => this.filterOf(project) === filter),
      },
    ];
    return groups.filter((group) => group.projects.length > 0);
  });

  readonly emptyMessage = computed(() => {
    const tabs = this.filterTabs();
    const availableCount = tabs.find((tab) => tab.id === 'available')?.count ?? 0;
    const lockedCount = tabs.find((tab) => tab.id === 'locked')?.count ?? 0;
    if ((this.activeFilter() === 'available' || this.activeFilter() === 'locked') && availableCount === 0 && lockedCount === 0) {
      return 'All research projects are complete.';
    }
    switch (this.activeFilter()) {
      case 'available':
        return 'Nothing to research right now. Finish the prerequisites shown under Locked.';
      case 'locked':
        return 'No locked projects. Everything left is ready to research.';
      default:
        return 'No research finished yet.';
    }
  });

  /** Supports WAI-ARIA arrow/Home/End keyboard navigation across research filter tabs. */
  onFilterKeydown(event: KeyboardEvent, currentIndex: number): void {
    const tabs = this.filterTabs();
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      targetIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      targetIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = tabs.length - 1;
    }
    if (targetIndex === null) return;

    event.preventDefault();
    this.activeFilter.set(tabs[targetIndex].id);
    const tabEls = (event.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabEls?.[targetIndex]?.focus();
  }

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
      {
        // Bay 1 ships with the starter kit, so count it here to match every other bay counter.
        id: 'bays',
        label: 'Drone bays',
        completed: this.workshopStore.unlockedBayCount(),
        total: this.maxDroneBays,
        fillPercent: Math.round((this.workshopStore.unlockedBayCount() / this.maxDroneBays) * 100),
        tone: 'cyan'
      },
      buildMetric('semi', 'AI modules', 'amber', (p) => !!p.unlockedComponentId?.startsWith('semi-')),
      buildMetric(
        'chassis',
        'Frames',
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
        'Systems',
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

  /** Maps a Part blueprint's unlockedComponentId prefix to its Workshop slot label; returns null for bays/AI. */
  getBlueprintSlotLabel(project: ResearchProject): string | null {
    const id = project.unlockedComponentId;
    if (!id) return null;
    const prefixMap: [string, string][] = [
      ['form-', 'Chassis'],
      ['eng-', 'Engine'],
      ['hull-', 'Hull'],
      ['blade-', 'Blade'],
      ['cell-', 'Energy Cell'],
      ['react-', 'Reactor'],
      ['proc-', 'Processor'],
      ['sens-', 'Sensor'],
      ['shield-', 'Shield'],
    ];
    return prefixMap.find(([prefix]) => id.startsWith(prefix))?.[1] ?? null;
  }

  /** Formats Semi-AI stat highlights so players can compare IFF and reaction scaling before decoding. */
  getSquadStatLine(project: ResearchProject): string | null {
    if (!project.unlockedComponentId?.startsWith('semi-')) return null;
    const semiAI = HARDWARE_INVENTORY.semiAIs.find((ai) => ai.id === project.unlockedComponentId);
    if (!semiAI) return null;
    return `IFF ${semiAI.iffAccuracy}% | Reaction x${semiAI.reactionTimeMult}`;
  }

  canAfford(project: ResearchProject): boolean {
    return canAffordCost(this.playerStore.resources(), project.cost);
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
