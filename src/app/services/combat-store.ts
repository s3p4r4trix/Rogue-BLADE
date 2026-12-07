import { computed } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AABB, CombatEntity, CombatState, Projectile, PulseEffect } from '../models/combat-model';

const initialState: CombatState = {
  entities: [],
  obstacles: [],
  projectiles: [],
  pulses: [],
  deltaTime: 0,
  timeElapsed: 0,
  isFinished: false,
  success: false,
  logs: [],
  isPaused: false,
  simulationSpeed: 1,
  currentWave: 1,
  totalWaves: 1,
  waveTransitionTimer: 0,
  wavesCleared: 0
};

/**
 * SignalStore for managing the active combat simulation state.
 * Single source of truth for the synchronous game loop and telemetry UI.
 */
export const CombatStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    /** All enemy entities in the current wave. */
    enemyEntities: computed(() => store.entities().filter((e) => e.type === 'ENEMY')),
    /** Living enemy entities in the current wave. */
    activeEnemyEntities: computed(() =>
      store.entities().filter((e) => e.type === 'ENEMY' && e.stats.hp > 0)
    ),
    /** Active player drones (alive and not WITHDRAWN). */
    activePlayerEntities: computed(() =>
      store
        .entities()
        .filter((e) => e.type === 'PLAYER' && e.stats.hp > 0 && e.state !== 'WITHDRAWN')
    ),

    /** Formatted vitals and active Gambit status for player drones. */
    squadStatuses: computed(() =>
      store
        .entities()
        .filter((e) => e.type === 'PLAYER')
        .map((e) => ({
          id: e.id,
          name: e.name,
          hp: e.stats.hp,
          maxHp: e.stats.maxHp,
          energy: e.stats.energy,
          maxEnergy: e.stats.maxEnergy,
          shields: e.stats.shields,
          maxShields: e.stats.maxShields,
          rebootTicks: e.state === 'REBOOTING' ? Math.ceil(e.stateTimer * 10) : 0,
          state: e.state,
          squadRole: e.squadRole ?? 'SOLO',
          masterId: e.masterId,
          chaosTimer: e.chaosTimer ?? 0,
          iffGlitchTimer: e.iffGlitchTimer ?? 0,
          activeGambit: e.activeGambit ?? null,
          damageImmunityTimer: e.damageImmunityTimer ?? 0
        }))
    )
  })),
  withMethods((store) => ({
    /** Updates frame deltaTime and cumulative combat time. */
    setDeltaTime(dt: number): void {
      patchState(store, (state) => ({
        deltaTime: dt,
        timeElapsed: state.timeElapsed + dt
      }));
    },

    /** Updates a single entity's properties. */
    updateEntity(entityId: string, partialEntity: Partial<CombatEntity>): void {
      patchState(store, (state) => ({
        entities: state.entities.map((e) => (e.id === entityId ? { ...e, ...partialEntity } : e))
      }));
    },

    /** Replaces the entire entities list. */
    setEntities(entities: CombatEntity[]): void {
      patchState(store, { entities });
    },

    /** Sets the arena obstacles. */
    setObstacles(obstacles: AABB[]): void {
      patchState(store, { obstacles });
    },

    /** Sets active projectiles. */
    setProjectiles(projectiles: Projectile[]): void {
      patchState(store, { projectiles });
    },

    /** Sets visual pulse effects. */
    setPulses(pulses: PulseEffect[]): void {
      patchState(store, { pulses });
    },

    /** Adds a visual pulse effect. */
    addPulse(pulse: PulseEffect): void {
      patchState(store, (state) => ({
        pulses: [...state.pulses, pulse]
      }));
    },

    /** Toggles or sets simulation pause state. */
    setPaused(isPaused: boolean): void {
      patchState(store, { isPaused });
    },

    /** Sets simulation playback speed (`1x` or `2x`). */
    setSimulationSpeed(simulationSpeed: 1 | 2): void {
      patchState(store, { simulationSpeed });
    },

    /** Appends a timestamped log line capped at the most recent 50 entries. */
    addLog(message: string): void {
      patchState(store, (state) => ({
        logs: [...state.logs.slice(-49), `[${state.timeElapsed.toFixed(1)}s] ${message}`]
      }));
    },

    /** Marks the combat simulation finished with victory/defeat state. */
    setFinished(success: boolean): void {
      patchState(store, { isFinished: true, success });
    },

    /** Updates multi-wave progression counters and transition timer. */
    setWaveState(
      wavePatch: Partial<
        Pick<CombatState, 'currentWave' | 'totalWaves' | 'waveTransitionTimer' | 'wavesCleared'>
      >
    ): void {
      patchState(store, wavePatch);
    },

    /** Resets combat state for a fresh encounter. */
    reset(): void {
      patchState(store, initialState);
    }
  }))
);
