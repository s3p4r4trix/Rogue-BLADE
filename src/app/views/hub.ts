import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeader } from '../components/page-header';
import { resolveResearchAvailability } from '../models/availability.model';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

/** Conditional guidance banner shown on /hub only when a build issue or gambit tip applies. */
interface HubNextStep {
  readonly eyebrow: string;
  readonly severity: 'issue' | 'tip';
  readonly title: string;
  readonly detail: string;
  readonly path: string;
  readonly actionLabel: string;
}

interface HubRoomCard {
  readonly path: string;
  readonly testId: string;
  readonly title: string;
  readonly eyebrow: string;
  readonly purpose: string;
  readonly status: string;
  readonly backdrop: string;
  readonly accentClasses: string;
}

@Component({
  selector: 'app-hub',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeader],
  template: `
    <div class="substrata-room-stage sx-accent-emerald text-emerald-100 p-4 sm:p-6">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/workshop.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-6xl mx-auto space-y-6">
        <app-page-header title="Base"
                         eyebrow="Resistance HQ"
                         summary="Build drones, program how they fight, then send them on missions." />

        <!-- Conditional banner: shown only for broken builds or gambit-less drones -->
        @if (nextStep(); as step) {
          <section data-testid="hub-next-step"
                   class="substrata-panel border p-5 flex flex-col sm:flex-row sm:items-center gap-4 justify-between"
                   [ngClass]="step.severity === 'issue' ? 'sx-accent-amber border-amber-400/50' : 'border-emerald-400/40'">
            <div>
              <p class="sx-label" [ngClass]="step.severity === 'issue' ? 'text-amber-300' : 'text-emerald-300'">{{ step.eyebrow }}</p>
              <h2 class="mt-1 text-lg font-semibold text-white">{{ step.title }}</h2>
              <p class="mt-0.5 text-sm text-slate-300">{{ step.detail }}</p>
            </div>
            <div class="flex flex-col sm:items-end gap-2 shrink-0">
              <a [routerLink]="step.path"
                 data-testid="hub-next-step-action"
                 class="sx-btn inline-flex items-center justify-center min-h-[44px] px-5 text-sm font-semibold border"
                 [ngClass]="step.severity === 'issue'
                   ? 'bg-amber-500 text-black border-amber-300 hover:bg-amber-400'
                   : 'border-emerald-400/70 bg-emerald-950/60 text-emerald-100 hover:bg-emerald-900/60'">
                {{ step.actionLabel }}
              </a>
            </div>
          </section>
        }

        <!-- Room cards: one purpose line and one status line each -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          @for (room of roomCards(); track room.path) {
            <a [routerLink]="'/' + room.path"
               [attr.data-testid]="'hub-portal-' + room.testId"
               class="group sx-portal relative overflow-hidden border substrata-panel min-h-[168px] flex"
               [ngClass]="room.accentClasses">
              @if (playerStore.roomBackdropsEnabled()) {
                <div class="absolute inset-0 bg-cover bg-center opacity-45 group-hover:opacity-65 transition-opacity duration-500"
                     [style.background-image]="'url(/assets/rooms/' + room.backdrop + ')'"></div>
              }
              <div class="absolute inset-0 bg-gradient-to-t from-[#04090c] via-[#04090c]/85 to-[#04090c]/40 pointer-events-none"></div>

              <div class="relative z-10 p-5 flex flex-col justify-end gap-1.5 w-full">
                <p class="sx-label text-[rgb(var(--sx-accent))]">{{ room.eyebrow }}</p>
                <h2 class="text-xl font-bold text-white">{{ room.title }}</h2>
                <p class="text-sm text-slate-300">{{ room.purpose }}</p>
                <p [attr.data-testid]="'hub-telemetry-' + room.testId"
                   class="mt-2 pt-2 border-t border-white/10 text-sm font-medium text-[rgb(var(--sx-accent))]">
                  {{ room.status }}
                </p>
              </div>
            </a>
          }
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Hub {
  readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly researchService = inject(ResearchService);
  private readonly missionStore = inject(MissionStore);
  private readonly statsService = inject(ShurikenStatsService);

  /** Per-drone readiness, computed once and shared by the next-step banner and room cards. */
  private readonly droneReadiness = computed(() => {
    const fleet = this.workshopStore.availableShurikens();
    const routinesMap = this.workshopStore.routinesMap();
    return fleet.map((drone) => {
      const stats = this.statsService.calculateStats(drone, { fleet });
      const validGambitCount = this.statsService.filterValidRoutines(drone, routinesMap[drone.id] || []).length;
      return {
        name: drone.name,
        buildProblem: stats.isDeployable ? null : (stats.validationErrors[0] ?? 'Build is not flight ready'),
        validGambitCount,
        gambitCapacity: stats.routineCapacity,
      };
    });
  });

  private readonly readyDroneCount = computed(
    // Ready matches who CombatArena deploys (core_mechanics §3): a valid build, gambits or not.
    () => this.droneReadiness().filter((drone) => !drone.buildProblem).length,
  );

  private readonly activeResearch = computed(() => {
    const activeId = this.researchService.activeProjectId();
    return this.researchService.projects().find((project) => project.id === activeId) ?? null;
  });

  /**
   * Surfaces a conditional banner only when something needs attention. WHY: the Missions room card
   * already links to /liberation, so showing a steady-state "Choose a mission" banner duplicated it.
   * Priority: a broken build first (amber issue -> Workshop), then a drone with no gambits (soft
   * tip -> Gambits; it still deploys on Base AI), otherwise null so the four room cards stay clean.
   */
  readonly nextStep = computed<HubNextStep | null>(() => {
    const readiness = this.droneReadiness();
    const brokenBuild = readiness.find((drone) => drone.buildProblem);
    if (brokenBuild) {
      return {
        eyebrow: 'Build issue',
        severity: 'issue',
        title: `Fix ${brokenBuild.name}'s build`,
        detail: this.readyDroneCount() === 0
          ? brokenBuild.buildProblem!
          : `${brokenBuild.buildProblem!} It stays home until fixed.`,
        path: '/hardware',
        actionLabel: 'Open Workshop',
      };
    }
    const withoutGambits = readiness.find((drone) => drone.validGambitCount === 0);
    if (withoutGambits) {
      return {
        eyebrow: 'Tip',
        severity: 'tip',
        title: `${withoutGambits.name} has no gambits`,
        detail: `${withoutGambits.name} still deploys on default behavior only. Add a gambit to control how it fights.`,
        path: '/routine',
        actionLabel: `Give ${withoutGambits.name} a gambit`,
      };
    }
    return null;
  });

  readonly roomCards = computed<HubRoomCard[]>(() => {
    const readiness = this.droneReadiness();
    const projects = this.researchService.projects();
    const research = this.activeResearch();
    const totalGambits = readiness.reduce((sum, drone) => sum + drone.validGambitCount, 0);
    const totalCapacity = readiness.reduce((sum, drone) => sum + drone.gambitCapacity, 0);
    const resources = this.playerStore.resources();
    // Counts only projects the player could start right now, so "ready" never means "locked or unaffordable".
    const startableResearch = projects.filter(
      (project) =>
        resolveResearchAvailability({
          isCompleted: project.isCompleted,
          isStarted: project.isStarted,
          prerequisitesMet: this.researchService.arePrerequisitesMet(project),
          canAfford:
            resources.polymer >= project.costPolymer &&
            resources.scrap >= project.costScrap &&
            resources.credits >= project.costCredits,
        }) === 'available',
    ).length;
    const contractCount = this.missionStore.availableContracts().length;
    const readyCount = this.readyDroneCount();
    const readinessStatus = readyCount === 0
      ? 'No drones ready'
      : readyCount === readiness.length
        ? 'Squad ready'
        : `${readyCount} of ${readiness.length} drones ready`;

    return [
      {
        path: 'hardware',
        testId: 'workshop',
        title: 'Workshop',
        eyebrow: 'Hardware bay',
        purpose: 'Equip parts and pick a chassis for each drone.',
        status: `${readyCount} of ${readiness.length} drones ready · ${this.workshopStore.unlockedComponentIds().length} parts unlocked`,
        backdrop: 'workshop.webp',
        accentClasses: 'sx-accent-cyan border-cyan-500/45 hover:border-cyan-300',
      },
      {
        path: 'routine',
        testId: 'rogue-os',
        title: 'Gambits',
        eyebrow: 'Rogue OS',
        purpose: 'Program the IF / THEN rules your drones follow in combat.',
        status: `${totalGambits} of ${totalCapacity} gambit slots in use`,
        backdrop: 'rogue-os.webp',
        accentClasses: 'sx-accent-emerald border-emerald-500/45 hover:border-emerald-300',
      },
      {
        path: 'genesis',
        testId: 'genesis',
        title: 'Research',
        eyebrow: 'Genesis Chamber',
        purpose: 'Unlock new parts, drone bays, and AI modules.',
        status: research
          ? `Researching ${research.name} · ${research.progressPercent.toFixed(0)}%`
          : `Idle · ${startableResearch} project${startableResearch === 1 ? '' : 's'} you can start now`,
        backdrop: 'genesis.webp',
        accentClasses: 'sx-accent-teal border-teal-500/45 hover:border-teal-300',
      },
      {
        path: 'liberation',
        testId: 'liberation',
        title: 'Missions',
        eyebrow: 'Liberation Strike',
        purpose: 'Send your squad into the city to earn resources.',
        status: `${readinessStatus} · ${contractCount} contract${contractCount === 1 ? '' : 's'} available`,
        backdrop: 'liberation.webp',
        accentClasses: 'sx-accent-rose border-rose-500/45 hover:border-rose-300',
      },
    ];
  });
}
