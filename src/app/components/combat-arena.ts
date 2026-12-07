import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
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

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('combatCanvas');
  private ctx: CanvasRenderingContext2D | null = null;
  private animationFrameId: number | null = null;
  private lastTimestamp = 0;
  private initializedMissionId: string | null = null;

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
        showTacticalOverlays: this.showTacticalOverlays()
      });
    }

    if (!this.store.isFinished()) {
      this.animationFrameId = requestAnimationFrame((next) => this.gameLoop(next));
    }
  }

  private checkMissionStatus(): void {
    if (this.store.isFinished()) return;

    const entities = this.store.entities();
    const drones = entities.filter((e) => e.type === 'PLAYER');
    const enemy = entities.find((e) => e.type === 'ENEMY');

    if (enemy && enemy.stats.hp <= 0) {
      this.store.setFinished(true);
      this.store.addLog('CRITICAL: TARGET_ENTITY_NEUTRALIZED. EXTRACTION_PROTOCOL_INITIATED.');
      this.missionComplete.emit({ success: true });
      return;
    }

    if (drones.filter((d) => d.stats.hp > 0).length === 0) {
      this.store.setFinished(false);
      this.store.addLog('CRITICAL: SQUAD_SIGNAL_LOST. MISSION_TERMINATED.');
      this.missionComplete.emit({ success: false });
      return;
    }

    const activeMission = this.mission();
    if (activeMission && this.store.timeElapsed() >= activeMission.durationSeconds) {
      this.store.setFinished(false);
      this.store.addLog('CRITICAL: MISSION_TIME_EXPIRED. RECALLING_UNIT.');
      this.missionComplete.emit({ success: false });
    }
  }

  private initializeCombatState(shurikens: Shuriken[], mission: MissionContract): void {
    this.store.reset();

    const obstacles: AABB[] = [
      { id: 'wall-1', x: 300, y: 300, width: 200, height: 60, zHeight: 50 },
      { id: 'wall-2', x: 150, y: 500, width: 80, height: 120, zHeight: 50 },
      { id: 'wall-3', x: 550, y: 150, width: 80, height: 120, zHeight: 50 },
      { id: 'wall-4', x: 400, y: 600, width: 120, height: 60, zHeight: 50 }
    ];
    this.store.setObstacles(obstacles);

    const routinesMap = this.workshopStore.routinesMap();
    const combatEntities: CombatEntity[] = [];

    // Solo MVP deploys active drone (index 0) with full Workshop stats and validated Gambits
    const activeShuriken =
      shurikens.find((s) => s.id === this.workshopStore.activeShurikenId()) || shurikens[0];
    if (activeShuriken) {
      const routines = routinesMap[activeShuriken.id] || [];
      combatEntities.push(
        this.statsService.createPlayerCombatEntity(activeShuriken, routines, { x: 120, y: 700 })
      );
    }

    const successfulRuns = this.playerStore.stats().successfulRuns;
    combatEntities.push(
      this.statsService.createEnemyCombatEntity(mission, successfulRuns, { x: 400, y: 100 })
    );

    this.store.setEntities(combatEntities);
    this.store.addLog('[SYSTEM] Combat simulation initialized. Gambits uploaded.');
  }
}
