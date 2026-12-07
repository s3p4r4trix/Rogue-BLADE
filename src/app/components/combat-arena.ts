import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { AABB, CombatEntity } from '../models/combat-model';
import { Shuriken } from '../models/hardware-model';
import { MissionContract } from '../models/mission-model';
import { ArenaRendererService } from '../services/arena-renderer.service';
import { CombatEngineService } from '../services/combat-engine.service';
import { CombatStore } from '../services/combat-store';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-combat-arena',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="w-full max-w-[640px] mx-auto bg-gray-900/95 p-3 sm:p-4 rounded-xl border border-gray-700 shadow-2xl">
      <div class="flex justify-between items-center gap-2 mb-3">
        <div class="min-w-0">
          <h2 class="text-cyan-400 font-bold text-sm sm:text-base tracking-wider uppercase truncate">
            {{ mission()?.targetName || 'Tactical Arena' }}
          </h2>
          <p class="text-xs text-cyan-600 font-mono">800x800 // 3/4 VIEW</p>
        </div>
        <div class="px-2.5 py-1 bg-cyan-900/30 border border-cyan-500/50 rounded-full flex items-center gap-2 shrink-0">
          <span class="w-2 h-2 bg-cyan-400 rounded-full animate-pulse"></span>
          <span class="text-cyan-300 text-xs font-mono uppercase">
            {{ store.isPaused() ? 'PAUSED' : 'LIVE ' + store.simulationSpeed() + 'X' }}
          </span>
        </div>
      </div>

      <div class="relative w-full aspect-square bg-[#05050a] rounded-lg overflow-hidden border border-white/10">
        <canvas #combatCanvas width="800" height="800" class="block w-full h-full"></canvas>
        <div data-testid="arena-wave-counter"
             class="pointer-events-none absolute top-2 left-2 text-xs font-mono bg-black/70 border border-red-500/50 text-red-300 px-2 py-0.5">
          WAVE {{ store.currentWave() }}/{{ store.totalWaves() }}{{ store.waveTransitionTimer() > 0 ? ' // CLEAR' : '' }}
        </div>
        <div data-testid="arena-squad-counter"
             class="pointer-events-none absolute top-2 right-2 text-xs font-mono bg-black/70 border border-cyan-500/50 text-cyan-300 px-2 py-0.5">
          SQUAD {{ store.activePlayerEntities().length }}/{{ totalPlayerCount() }}
        </div>
        <div class="absolute inset-0 pointer-events-none opacity-[0.04]"
             [style.background-image]="'radial-gradient(circle, #22d3ee 1px, transparent 1px)'"
             [style.background-size]="'40px 28px'">
        </div>
      </div>
    </div>
  `,
  styles: [':host { display: block; width: 100%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CombatArenaComponent implements AfterViewInit, OnDestroy {
  readonly store = inject(CombatStore);
  private readonly engine = inject(CombatEngineService);
  private readonly renderer = inject(ArenaRendererService);
  private readonly statsService = inject(ShurikenStatsService);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly playerStore = inject(PlayerStore);

  mission = input<MissionContract | null>(null);
  shurikens = input<Shuriken[]>([]);
  showTacticalOverlays = input<boolean>(false);
  missionComplete = output<{ success: boolean }>();

  readonly totalPlayerCount = computed(
    () => this.store.entities().filter((entity) => entity.type === 'PLAYER').length
  );

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('combatCanvas');
  private ctx: CanvasRenderingContext2D | null = null;
  private animationFrameId: number | null = null;
  private lastTimestamp = 0;
  private initializedMissionId: string | null = null;
  private hasEmittedCompletion = false;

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
    if (canvasEl) {
      this.ctx = canvasEl.getContext('2d');
      this.animationFrameId = requestAnimationFrame((timestamp) => this.gameLoop(timestamp));
    }
  }

  ngOnDestroy(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }

  private gameLoop(timestamp: number): void {
    if (!this.lastTimestamp) this.lastTimestamp = timestamp;

    // Clamp deltaTime so tab-switching never causes huge physics jumps
    const deltaTime = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    const steps = this.store.simulationSpeed();
    for (let step = 0; step < steps; step++) {
      if (this.store.isFinished()) break;
      this.engine.updateTick(deltaTime);
      this.checkMissionStatus();
    }

    if (this.ctx) {
      this.renderer.drawFrame(this.ctx, {
        entities: this.store.entities(),
        obstacles: this.store.obstacles(),
        projectiles: this.store.projectiles(),
        pulses: this.store.pulses(),
        showTacticalOverlays: this.showTacticalOverlays(),
        timeElapsed: this.store.timeElapsed()
      });
    }

    if (!this.store.isFinished()) {
      this.animationFrameId = requestAnimationFrame((next) => this.gameLoop(next));
    }
  }

  private checkMissionStatus(): void {
    if (this.hasEmittedCompletion) return;

    if (this.store.isFinished()) {
      this.hasEmittedCompletion = true;
      this.missionComplete.emit({ success: this.store.success() });
      return;
    }

    const activeMission = this.mission();
    if (activeMission && this.store.timeElapsed() >= activeMission.durationSeconds) {
      this.store.setFinished(false);
      this.store.addLog('CRITICAL: MISSION_TIME_EXPIRED. RECALLING_UNIT.');
      this.hasEmittedCompletion = true;
      this.missionComplete.emit({ success: false });
    }
  }

  private initializeCombatState(shurikens: Shuriken[], mission: MissionContract): void {
    this.hasEmittedCompletion = false;

    const obstacles: AABB[] = [
      { id: 'wall-1', x: 300, y: 300, width: 200, height: 60, zHeight: 50 },
      { id: 'wall-2', x: 150, y: 500, width: 80, height: 120, zHeight: 50 },
      { id: 'wall-3', x: 550, y: 150, width: 80, height: 120, zHeight: 50 },
      { id: 'wall-4', x: 400, y: 600, width: 120, height: 60, zHeight: 50 }
    ];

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
    this.engine.initializeEncounter(playerEntities, mission, successfulRuns, obstacles);
  }
}
