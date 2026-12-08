import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-hub',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="substrata-room-stage sx-accent-emerald text-emerald-100 p-4 sm:p-6 font-mono">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/workshop.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-6xl mx-auto space-y-6">
        <header class="sx-page-header flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 class="text-2xl sm:text-3xl font-black tracking-[0.22em] text-emerald-300 drop-shadow-[0_0_14px_rgba(52,211,153,0.35)]">
              RESISTANCE HQ
            </h1>
            <p class="sx-label text-cyan-400/75 mt-1.5">
              Substrata Command Bunker // Sector Operations
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px]">
            <span class="sx-chip border-emerald-600/60 bg-black/65 text-emerald-300 px-2.5 py-1"><span data-sx-decor class="sx-led"></span>
              BAYS: {{ unlockedBayCount() }} / 5
            </span>
            <span class="sx-chip border-cyan-600/60 bg-black/65 text-cyan-300 px-2.5 py-1"><span data-sx-decor class="sx-led"></span>
              READY: {{ squadReadyCount() }} / {{ unlockedBayCount() }}
            </span>
          </div>
        </header>

        <!-- Illustrated Room Portal Cards -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <!-- Rogue OS Portal -->
          <a routerLink="/routine"
             data-testid="hub-portal-rogue-os"
             class="group sx-portal sx-accent-emerald relative overflow-hidden border border-emerald-500/45 hover:border-emerald-300 substrata-panel flex flex-col justify-between min-h-[210px] focus-visible:border-emerald-200 text-emerald-300">
            @if (playerStore.roomBackdropsEnabled()) {
              <div class="absolute inset-0 bg-cover bg-center opacity-55 group-hover:opacity-80 group-hover:scale-[1.04] transition-[opacity,transform] duration-500 ease-out"
                   style="background-image: url('/assets/rooms/rogue-os.webp')"></div>
            }
            <div class="absolute inset-0 bg-gradient-to-t from-[#04090c]/96 via-[#04090c]/70 to-[#04090c]/20 pointer-events-none"></div>
            <div data-sx-decor class="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,rgb(var(--sx-accent)/0.16),transparent_60%)]"></div>

            <div class="relative z-10 p-5 sm:p-6 flex flex-col justify-between h-full gap-4">
              <div class="flex items-start justify-between gap-2">
                <span class="sx-chip border-emerald-500/60 bg-emerald-950/75 text-emerald-300">
                  SYS // PRIORITY STACK
                </span>
                <span data-testid="hub-telemetry-rogue-os"
                      class="sx-chip border-emerald-400/60 bg-black/80 text-emerald-300 sx-readout">
                  {{ validGambitCount() }}/{{ processorCapacity() }} GAMBITS
                </span>
              </div>

              <div class="space-y-1.5">
                <h2 class="text-lg sm:text-xl font-black text-emerald-300 group-hover:text-emerald-100 tracking-[0.16em] transition-colors drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">
                  &gt; ROGUE OS
                </h2>
                <p class="text-xs sm:text-sm text-emerald-50/75 leading-relaxed max-w-md">
                  Program IF-THEN Gambit priority logic controlling autonomous combat behavior.
                </p>
              </div>

              <div class="flex items-center justify-between gap-2 pt-2.5 text-[11px] tracking-wider bg-[linear-gradient(90deg,rgb(var(--sx-accent)/0.5),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
                <span class="text-emerald-400 font-bold uppercase truncate">
                  Active: {{ activeDroneName() }}
                </span>
                <span class="sx-chip border-amber-400/50 bg-black/70 text-amber-300 shrink-0"><span data-sx-decor class="sx-led animate-pulse"></span>ONLINE</span>
              </div>
            </div>
          </a>

          <!-- Hardware Workshop Portal -->
          <a routerLink="/hardware"
             data-testid="hub-portal-workshop"
             class="group sx-portal sx-accent-cyan relative overflow-hidden border border-cyan-500/45 hover:border-cyan-300 substrata-panel flex flex-col justify-between min-h-[210px] focus-visible:border-cyan-200 text-cyan-300">
            @if (playerStore.roomBackdropsEnabled()) {
              <div class="absolute inset-0 bg-cover bg-center opacity-55 group-hover:opacity-80 group-hover:scale-[1.04] transition-[opacity,transform] duration-500 ease-out"
                   style="background-image: url('/assets/rooms/workshop.webp')"></div>
            }
            <div class="absolute inset-0 bg-gradient-to-t from-[#04090c]/96 via-[#04090c]/70 to-[#04090c]/20 pointer-events-none"></div>
            <div data-sx-decor class="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,rgb(var(--sx-accent)/0.16),transparent_60%)]"></div>

            <div class="relative z-10 p-5 sm:p-6 flex flex-col justify-between h-full gap-4">
              <div class="flex items-start justify-between gap-2">
                <span class="sx-chip border-cyan-500/60 bg-cyan-950/75 text-cyan-300">
                  RIG // 5 CHASSIS FORMS
                </span>
                <span data-testid="hub-telemetry-workshop"
                      class="sx-chip border-cyan-400/60 bg-black/80 text-cyan-300 sx-readout">
                  BAYS {{ unlockedBayCount() }}/5
                </span>
              </div>

              <div class="space-y-1.5">
                <h2 class="text-lg sm:text-xl font-black text-cyan-300 group-hover:text-cyan-100 tracking-[0.16em] transition-colors drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">
                  &gt; HARDWARE WORKSHOP
                </h2>
                <p class="text-xs sm:text-sm text-emerald-50/75 leading-relaxed max-w-md">
                  Swap Chassis Forms, Engines, Hulls, Sensors, Blades, and Shields.
                </p>
              </div>

              <div class="flex items-center justify-between gap-2 pt-2.5 text-[11px] tracking-wider bg-[linear-gradient(90deg,rgb(var(--sx-accent)/0.5),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
                <span class="text-cyan-300 font-bold uppercase">
                  Blueprints: {{ unlockedPartsCount() }}
                </span>
                <span class="text-emerald-300 font-bold uppercase">
                  {{ squadReadyCount() }}/{{ unlockedBayCount() }} FIT
                </span>
              </div>
            </div>
          </a>

          <!-- Genesis Chamber Portal -->
          <a routerLink="/genesis"
             data-testid="hub-portal-genesis"
             class="group sx-portal sx-accent-teal relative overflow-hidden border border-teal-500/45 hover:border-teal-300 substrata-panel flex flex-col justify-between min-h-[210px] focus-visible:border-teal-200 text-teal-300">
            @if (playerStore.roomBackdropsEnabled()) {
              <div class="absolute inset-0 bg-cover bg-center opacity-55 group-hover:opacity-80 group-hover:scale-[1.04] transition-[opacity,transform] duration-500 ease-out"
                   style="background-image: url('/assets/rooms/genesis.webp')"></div>
            }
            <div class="absolute inset-0 bg-gradient-to-t from-[#04090c]/96 via-[#04090c]/70 to-[#04090c]/20 pointer-events-none"></div>
            <div data-sx-decor class="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,rgb(var(--sx-accent)/0.16),transparent_60%)]"></div>

            <div class="relative z-10 p-5 sm:p-6 flex flex-col justify-between h-full gap-4">
              <div class="flex items-start justify-between gap-2">
                <span class="sx-chip border-teal-500/60 bg-teal-950/75 text-teal-300">
                  VAULT // MONOLITH DECODER
                </span>
                <span data-testid="hub-telemetry-genesis"
                      class="sx-chip bg-black/80 sx-readout"
                      [ngClass]="activeResearch()
                        ? 'border-amber-400 text-amber-300 animate-pulse'
                        : 'border-teal-500/60 text-teal-300'">
                  {{ activeResearch()
                    ? 'DECODING ' + activeResearch()!.progressPercent.toFixed(0) + '%'
                    : completedProjectsCount() + '/' + totalProjectsCount() + ' DECODED' }}
                </span>
              </div>

              <div class="space-y-1.5">
                <h2 class="text-lg sm:text-xl font-black text-teal-300 group-hover:text-teal-100 tracking-[0.16em] transition-colors drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">
                  &gt; GENESIS CHAMBER
                </h2>
                <p class="text-xs sm:text-sm text-emerald-50/75 leading-relaxed max-w-md">
                  Spend Credits, Polymer, and Scrap to unlock Tier I-III drone hardware.
                </p>
              </div>

              <div class="pt-2.5 space-y-1.5 text-[11px] tracking-wider bg-[linear-gradient(90deg,rgb(var(--sx-accent)/0.5),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
                @if (activeResearch(); as current) {
                  <div class="flex justify-between text-amber-300 font-bold uppercase">
                    <span class="truncate">{{ current.name }}</span>
                    <span>{{ current.progressPercent.toFixed(0) }}%</span>
                  </div>
                  <div class="sx-meter w-full h-2">
                    <div class="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                         [style.width.%]="current.progressPercent"></div>
                  </div>
                } @else {
                  <div class="flex items-center justify-between text-teal-300 font-bold uppercase">
                    <span>Decoder Node: Idle</span>
                    <span>{{ completedProjectsCount() }} / {{ totalProjectsCount() }}</span>
                  </div>
                }
              </div>
            </div>
          </a>

          <!-- Liberation Strike Portal -->
          <a routerLink="/liberation"
             data-testid="hub-portal-liberation"
             class="group sx-portal sx-accent-rose relative overflow-hidden border border-rose-500/45 hover:border-rose-300 substrata-panel flex flex-col justify-between min-h-[210px] focus-visible:border-rose-200 text-rose-300">
            @if (playerStore.roomBackdropsEnabled()) {
              <div class="absolute inset-0 bg-cover bg-center opacity-55 group-hover:opacity-80 group-hover:scale-[1.04] transition-[opacity,transform] duration-500 ease-out"
                   style="background-image: url('/assets/rooms/liberation.webp')"></div>
            }
            <div class="absolute inset-0 bg-gradient-to-t from-[#04090c]/96 via-[#04090c]/70 to-[#04090c]/20 pointer-events-none"></div>
            <div data-sx-decor class="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,rgb(var(--sx-accent)/0.16),transparent_60%)]"></div>

            <div class="relative z-10 p-5 sm:p-6 flex flex-col justify-between h-full gap-4">
              <div class="flex items-start justify-between gap-2">
                <span class="sx-chip border-rose-500/60 bg-rose-950/75 text-rose-300">
                  SURFACE // 3D ARENA
                </span>
                <span data-testid="hub-telemetry-liberation"
                      class="sx-chip border-rose-400/60 bg-black/80 text-rose-300 sx-readout">
                  THREAT: {{ contractCount() }} TARGETS
                </span>
              </div>

              <div class="space-y-1.5">
                <h2 class="text-lg sm:text-xl font-black text-rose-300 group-hover:text-rose-100 tracking-[0.16em] transition-colors drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">
                  &gt; LIBERATION STRIKE
                </h2>
                <p class="text-xs sm:text-sm text-emerald-50/75 leading-relaxed max-w-md">
                  Deploy your programmed Shuriken against Zenith patrols and collect salvage.
                </p>
              </div>

              <div class="flex items-center justify-between gap-2 pt-2.5 text-[11px] tracking-wider bg-[linear-gradient(90deg,rgb(var(--sx-accent)/0.5),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
                <span class="font-bold uppercase"
                      [ngClass]="squadReadyCount() > 0 ? 'text-emerald-300' : 'text-amber-300'">
                  Squad: {{ squadReadyCount() }} Ready
                </span>
                <span class="text-rose-300 font-bold uppercase">
                  Up to {{ maxContractWaves() }} Waves
                </span>
              </div>
            </div>
          </a>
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

  readonly unlockedBayCount = this.workshopStore.unlockedBayCount;
  readonly unlockedPartsCount = computed(() => this.workshopStore.unlockedComponentIds().length);
  readonly activeDroneName = computed(() => this.workshopStore.activeShuriken().name);
  readonly processorCapacity = computed(
    () => this.workshopStore.activeShuriken().processor?.routineCapacity || 2
  );
  readonly validGambitCount = computed(() => {
    const active = this.workshopStore.activeShuriken();
    const routines = this.workshopStore.routinesMap()[active.id] || [];
    return this.statsService.filterValidRoutines(active, routines).length;
  });

  readonly squadReadyCount = computed(() => {
    const fleet = this.workshopStore.availableShurikens();
    const routinesMap = this.workshopStore.routinesMap();
    return fleet.filter((drone) => {
      const validRoutines = this.statsService.filterValidRoutines(
        drone,
        routinesMap[drone.id] || []
      ).length;
      const stats = this.statsService.calculateStats(drone, { fleet });
      return validRoutines > 0 && stats.isDeployable;
    }).length;
  });

  readonly totalProjectsCount = computed(() => this.researchService.projects().length);
  readonly completedProjectsCount = computed(
    () => this.researchService.projects().filter((project) => project.isCompleted).length
  );
  readonly activeResearch = computed(() => {
    const activeId = this.researchService.activeProjectId();
    return this.researchService.projects().find((project) => project.id === activeId) ?? null;
  });

  readonly contractCount = computed(() => this.missionStore.availableContracts().length);
  readonly maxContractWaves = computed(() =>
    Math.max(1, ...this.missionStore.availableContracts().map((c) => c.totalWaves ?? 1))
  );
}
