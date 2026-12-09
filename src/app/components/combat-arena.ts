import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  isDevMode,
  input,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { ARENA_DENSITY_LABELS, ARENA_TEMPLATE_LABELS } from '../constants/arena-layout-config';
import { describeHazardCounts } from '../utils/arena-hazard.utils';
import { CombatEntity, CombatEvent } from '../models/combat-model';
import { Shuriken } from '../models/hardware-model';
import { MissionContract } from '../models/mission-model';
import { CameraMode } from '../models/visual-rig-model';
import { CombatAudioService } from '../services/combat-audio.service';
import { CombatEngineService } from '../services/combat-engine.service';
import { CombatStore } from '../services/combat-store';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { ThreeArenaRendererService } from '../services/three-arena-renderer.service';
import { WorkshopStore } from '../services/workshop.store';
import { deriveArenaSeed, generateArenaLayout } from '../utils/arena-layout.utils';

interface GambitPop {
  id: number;
  label: string;
  xPct: number;
  yPct: number;
  remaining: number;
  duration: number;
}

@Component({
  selector: 'app-combat-arena',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="substrata-panel w-full max-w-[640px] mx-auto border border-rose-500/35 p-3 sm:p-4">
      <div class="flex justify-between items-center gap-2 mb-3">
        <div class="min-w-0">
          <h2 class="sx-title text-sm sm:text-base text-cyan-300 truncate">
            {{ mission()?.targetName || 'Tactical Arena' }}
          </h2>
          <p class="text-xs text-slate-400">
            {{ cameraMode() === 'ISO' ? 'Isometric view' : 'Top-down view' }}@if (arenaTemplateLabel(); as layoutLabel) {<span data-testid="arena-layout-label"> · {{ layoutLabel }}</span>}
          </p>
        </div>
        @if (isDevBuild) {
          <button type="button"
                  data-testid="arena-reroll-layout"
                  class="sx-btn min-h-[36px] px-2 text-xs border border-amber-400/60 text-amber-200 shrink-0"
                  [title]="'Dev only. Seed ' + arenaSeed()"
                  (click)="rerollArenaLayout()">
            Re-roll layout
          </button>
        }
        <div class="sx-chip border-cyan-500/60 bg-black/60 text-cyan-200 shrink-0">
          <span class="sx-led animate-pulse" aria-hidden="true"></span>
          <span>
            {{ store.isPaused() ? 'Paused' : 'Live · ' + store.simulationSpeed() + 'x' }}
          </span>
        </div>
      </div>

      <div #viewportContainer
           class="sx-well relative w-full aspect-square bg-[#050711] overflow-hidden border-white/15">
        <canvas #combatCanvas
                data-testid="arena-3d-canvas"
                width="800"
                height="800"
                class="block w-full h-full"></canvas>

        <div data-testid="arena-wave-counter"
             class="sx-chip pointer-events-none absolute top-2 left-2 bg-black/80 border-rose-500/60 text-rose-200">
          Wave <span class="sx-readout">{{ store.currentWave() }}/{{ store.totalWaves() }}</span>{{ store.waveTransitionTimer() > 0 ? ' · Cleared' : '' }}
        </div>
        <div data-testid="arena-squad-counter"
             class="sx-chip pointer-events-none absolute top-2 right-2 bg-black/80 border-cyan-500/60 text-cyan-200">
          Squad <span class="sx-readout">{{ store.activePlayerEntities().length }}/{{ totalPlayerCount() }}</span>
        </div>

        <!-- Wave Transition Banner -->
        @if (waveBannerText(); as banner) {
          <div data-testid="arena-wave-banner"
               class="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 flex justify-center">
            <div class="bg-black/85 border border-cyan-400/80 px-4 py-2 text-center shadow-lg">
              <div class="text-xs sm:text-sm font-bold tracking-wide text-cyan-300">
                {{ banner }}
              </div>
            </div>
          </div>
        }

        <!-- Brief Projected Gambit Trigger Pops -->
        @for (pop of gambitPops(); track pop.id) {
          <div data-testid="gambit-pop"
               class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 bg-black/80 border border-cyan-400/70 text-xs font-semibold text-cyan-200 whitespace-nowrap"
               [style.left.%]="pop.xPct"
               [style.top.%]="pop.yPct"
               [style.opacity]="pop.remaining / pop.duration">
            {{ pop.label }}
          </div>
        }
      </div>
    </div>
  `,
  styles: [':host { display: block; width: 100%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CombatArenaComponent implements AfterViewInit, OnDestroy {
  readonly store = inject(CombatStore);
  private readonly engine = inject(CombatEngineService);
  private readonly renderer = inject(ThreeArenaRendererService);
  private readonly audio = inject(CombatAudioService);
  private readonly statsService = inject(ShurikenStatsService);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly playerStore = inject(PlayerStore);

  mission = input<MissionContract | null>(null);
  shurikens = input<Shuriken[]>([]);
  showTacticalOverlays = input<boolean>(false);
  cameraMode = input<CameraMode>('ISO');
  missionComplete = output<{ success: boolean }>();

  readonly totalPlayerCount = computed(
    () => this.store.entities().filter((entity) => entity.type === 'PLAYER').length
  );

  readonly gambitPops = signal<GambitPop[]>([]);
  /** Player-facing name of the seeded arena template for the HUD subtitle. */
  readonly arenaTemplateLabel = signal<string | null>(null);
  /** Seed of the deployed layout, shown on the dev re-roll button so a layout can be reproduced. */
  readonly arenaSeed = signal<number | null>(null);
  /** The re-roll button exists only in dev builds; production players never see it. */
  readonly isDevBuild = isDevMode();
  private readonly inboundBannerTimer = signal<number>(0);

  readonly waveBannerText = computed(() => {
    const transition = this.store.waveTransitionTimer();
    const wave = this.store.currentWave();
    const total = this.store.totalWaves();
    if (transition > 0 && wave < total) {
      return `Wave ${wave} cleared · Wave ${wave + 1} inbound`;
    }
    if (this.inboundBannerTimer() > 0 && wave > 1) {
      return `Wave ${wave}/${total} · Hostiles engaged`;
    }
    return null;
  });

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('combatCanvas');
  private readonly viewportContainer = viewChild<ElementRef<HTMLElement>>('viewportContainer');
  private resizeObserver: ResizeObserver | null = null;
  private animationFrameId: number | null = null;
  private lastTimestamp = 0;
  private initializedMissionId: string | null = null;
  private hasEmittedCompletion = false;
  private isDestroyed = false;
  private lastHudEventSeq = 0;
  private lastHitStopEventSeq = 0;
  private hitStopRemaining = 0;
  private hitStopCooldown = 0;

  constructor() {
    effect(() => {
      const missionData = this.mission();
      const shurikenList = this.shurikens();

      if (
        missionData &&
        shurikenList.length > 0 &&
        missionData.id !== this.initializedMissionId
      ) {
        this.initializedMissionId = missionData.id;
        untracked(() => this.initializeCombatState(shurikenList, missionData));
      }
    });
  }

  ngAfterViewInit(): void {
    const canvasEl = this.canvas()?.nativeElement;
    if (!canvasEl) return;

    void this.renderer.init(canvasEl, this.cameraMode()).then((ready) => {
      if (this.isDestroyed) {
        this.renderer.dispose();
        return;
      }
      if (ready) {
        this.syncViewportSize();
        this.observeResize();
      }
    });

    this.animationFrameId = requestAnimationFrame((timestamp) => this.gameLoop(timestamp));
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.renderer.dispose();
  }

  private observeResize(): void {
    const container = this.viewportContainer()?.nativeElement;
    if (!container || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => this.syncViewportSize());
    this.resizeObserver.observe(container);
  }

  private syncViewportSize(): void {
    const container = this.viewportContainer()?.nativeElement;
    if (!container) return;
    const width = Math.floor(container.clientWidth);
    const height = Math.floor(container.clientHeight);
    if (width > 0 && height > 0) {
      this.renderer.resize(width, height);
    }
  }

  private gameLoop(timestamp: number): void {
    if (this.isDestroyed) return;
    if (!this.lastTimestamp) this.lastTimestamp = timestamp;

    // Clamp deltaTime so tab-switching never causes huge physics jumps
    const deltaTime = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    const isPaused = this.store.isPaused();

    if (!isPaused) {
      this.hitStopCooldown = Math.max(0, this.hitStopCooldown - deltaTime);
      if (this.hitStopRemaining > 0) {
        this.hitStopRemaining = Math.max(0, this.hitStopRemaining - deltaTime);
      } else {
        const steps = this.store.simulationSpeed();
        for (let step = 0; step < steps; step++) {
          if (this.store.isFinished() || this.hitStopRemaining > 0) break;
          this.engine.updateTick(deltaTime);
          this.checkMissionStatus();
          this.armHitStopFromEvents(this.store.combatEvents());
          if (this.hitStopRemaining > 0) break;
        }
      }
    }

    const events = this.store.combatEvents();
    this.renderer.renderFrame({
      entities: this.store.entities(),
      obstacles: this.store.obstacles(),
      hazards: this.store.hazards(),
      projectiles: this.store.projectiles(),
      pulses: this.store.pulses(),
      combatEvents: events,
      showTacticalOverlays: this.showTacticalOverlays(),
      cameraMode: this.cameraMode(),
      timeElapsed: this.store.timeElapsed(),
      deltaTime: isPaused ? 0 : deltaTime,
      isPaused
    });

    if (!isPaused) {
      this.updateProjectedHud(events, deltaTime);
      this.audio.processEvents(events);
    }

    if (!this.store.isFinished()) {
      this.animationFrameId = requestAnimationFrame((next) => this.gameLoop(next));
    }
  }

  /**
   * Inspects newly emitted CombatEvents immediately after each simulation step so critical hits
   * and full Kinetic Ram strikes engage micro hit-stop before a 2X second step can advance.
   */
  private armHitStopFromEvents(events: CombatEvent[]): void {
    if (events.length === 0) {
      this.lastHitStopEventSeq = 0;
      return;
    }
    if (events[events.length - 1].seq < this.lastHitStopEventSeq) {
      this.lastHitStopEventSeq = 0;
    }

    for (const event of events) {
      if (event.seq <= this.lastHitStopEventSeq) continue;
      this.lastHitStopEventSeq = event.seq;

      if (
        event.type === 'HIT' &&
        (event.isCrit || event.isKineticRam) &&
        !this.store.isFinished() &&
        this.hitStopCooldown <= 0
      ) {
        this.hitStopRemaining = ARENA_3D_CONFIG.VFX.HIT_STOP_DURATION_SECONDS;
        this.hitStopCooldown = ARENA_3D_CONFIG.VFX.HIT_STOP_COOLDOWN_SECONDS;
      }
    }
  }

  private updateProjectedHud(events: CombatEvent[], deltaTime: number): void {
    if (events.length === 0) {
      this.lastHudEventSeq = 0;
    } else if (events[events.length - 1].seq < this.lastHudEventSeq) {
      this.lastHudEventSeq = 0;
    }

    const newPops: GambitPop[] = [];
    for (const event of events) {
      if (event.seq <= this.lastHudEventSeq) continue;
      this.lastHudEventSeq = event.seq;

      if (event.type === 'GAMBIT_TRIGGERED') {
        const projected = this.renderer.projectSimToViewport(event.x, event.y, event.z + 24);
        const xPct = Math.min(86, Math.max(14, projected ? projected.x : (event.x / 800) * 100));
        const yPct = Math.min(84, Math.max(14, projected ? projected.y : (event.y / 800) * 100));
        newPops.push({
          id: event.seq,
          label: event.label,
          xPct,
          yPct,
          remaining: ARENA_3D_CONFIG.VFX.GAMBIT_POP_DURATION,
          duration: ARENA_3D_CONFIG.VFX.GAMBIT_POP_DURATION
        });
      } else if (event.type === 'WAVE_STARTED') {
        this.inboundBannerTimer.set(1.1);
      }
    }

    if (this.inboundBannerTimer() > 0) {
      this.inboundBannerTimer.set(Math.max(0, this.inboundBannerTimer() - deltaTime));
    }

    const existing = this.gambitPops();
    if (existing.length > 0 || newPops.length > 0) {
      const updated = [
        ...existing
          .map((pop) => ({
            ...pop,
            yPct: Math.max(8, pop.yPct - deltaTime * 8),
            remaining: pop.remaining - deltaTime
          }))
          .filter((pop) => pop.remaining > 0),
        ...newPops
      ].slice(-ARENA_3D_CONFIG.VFX.MAX_GAMBIT_POPS);
      this.gambitPops.set(updated);
    }
  }

  private checkMissionStatus(): void {
    if (this.hasEmittedCompletion) return;

    if (this.store.isFinished()) {
      this.hasEmittedCompletion = true;
      this.missionComplete.emit({ success: this.store.success() });
    }
  }

  /**
   * Dev-only: restarts the encounter on a fresh random layout so layout variety can be reviewed
   * quickly without deploying new contracts. Uses Math.random on purpose; it is not gameplay.
   */
  rerollArenaLayout(): void {
    const mission = this.mission();
    const shurikenList = this.shurikens();
    if (!mission || shurikenList.length === 0) return;
    const freshSeed = Math.floor(Math.random() * 2 ** 32) >>> 0;
    this.initializeCombatState(shurikenList, mission, freshSeed);
  }

  private initializeCombatState(shurikens: Shuriken[], mission: MissionContract, seedOverride?: number): void {
    this.hasEmittedCompletion = false;
    this.lastHudEventSeq = 0;
    this.lastHitStopEventSeq = 0;
    this.hitStopRemaining = 0;
    this.hitStopCooldown = 0;
    this.gambitPops.set([]);
    this.inboundBannerTimer.set(0);
    this.renderer.resetSession();
    this.audio.resetSession();

    // Seeded per contract so a replayed mission rebuilds identical cover (core_mechanics.md Section 8.16).
    const arenaLayout = generateArenaLayout(seedOverride ?? deriveArenaSeed(mission.id));
    this.arenaSeed.set(arenaLayout.seed);
    this.arenaTemplateLabel.set(
      [
        `${ARENA_TEMPLATE_LABELS[arenaLayout.templateId]} layout`,
        ARENA_DENSITY_LABELS[arenaLayout.density],
        ...describeHazardCounts(arenaLayout.hazards)
      ].join(', ')
    );

    const routinesMap = this.workshopStore.routinesMap();
    const deployableDrones = shurikens.filter(
      (s) => this.statsService.calculateStats(s, { fleet: shurikens }).isDeployable
    );
    const squadToDeploy =
      deployableDrones.length > 0
        ? deployableDrones
        : [shurikens.find((s) => s.id === this.workshopStore.activeShurikenId()) || shurikens[0]].filter(
            Boolean
          );

    const count = squadToDeploy.length;
    const spacing = 120;
    const startX = 400 - ((count - 1) * spacing) / 2;

    const playerEntities: CombatEntity[] = squadToDeploy.map((drone, index) => {
      const routines = routinesMap[drone.id] || [];
      return this.statsService.createPlayerCombatEntity(
        drone,
        routines,
        { x: startX + index * spacing, y: 720 },
        squadToDeploy
      );
    });

    const successfulRuns = this.playerStore.stats().successfulRuns;
    this.engine.initializeEncounter(playerEntities, mission, successfulRuns, arenaLayout);
  }
}
