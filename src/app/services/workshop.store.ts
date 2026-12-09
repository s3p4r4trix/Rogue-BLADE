import { computed, effect } from '@angular/core';
import { moveItemInArray } from '@angular/cdk/drag-drop';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState
} from '@ngrx/signals';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  STARTER_UNLOCKED_COMPONENT_IDS,
  createDefaultRoutines,
  createDefaultShurikens,
  createStarterShuriken,
  loadSavedRoutinesMap,
  loadShurikens,
  loadUnlockedComponents
} from '../data/hardware-inventory.data';
import { Action, GambitRoutine, Trigger } from '../models/gambit-model';
import { Shuriken, SquadRole } from '../models/hardware-model';
import { SAVE_KEYS, safeGetItem, safeSetItem } from '../utils/storage.utils';
import { migrateWorkshopSnapshot } from '../utils/workshop-migration.utils';

export interface WorkshopState {
  availableTriggers: Trigger[];
  availableActions: Action[];
  availableShurikens: Shuriken[];
  unlockedComponentIds: string[];
  activeShurikenId: string;
  routinesMap: Record<string, GambitRoutine[]>;
  selectedInfoItem: Trigger | Action | null;
}

function buildInitialWorkshopState(): WorkshopState {
  const loadedShurikens = loadShurikens();
  const loadedUnlocked = loadUnlockedComponents();
  const loadedRoutines = loadSavedRoutinesMap(loadedShurikens);
  const savedActiveId = safeGetItem(SAVE_KEYS.activeShuriken);
  const resolvedActiveId =
    savedActiveId && loadedShurikens.some((shuriken) => shuriken.id === savedActiveId)
      ? savedActiveId
      : loadedShurikens[0]?.id || 'shuriken-01';

  return {
    availableTriggers: AVAILABLE_TRIGGERS,
    availableActions: AVAILABLE_ACTIONS,
    availableShurikens: loadedShurikens,
    unlockedComponentIds: loadedUnlocked,
    activeShurikenId: resolvedActiveId,
    routinesMap: loadedRoutines,
    selectedInfoItem: null
  };
}

/**
 * WorkshopStore
 * Centralized SignalStore managing player drone loadouts, Gambit routines, and hardware unlocks.
 */
export const WorkshopStore = signalStore(
  { providedIn: 'root' },
  withState<WorkshopState>(buildInitialWorkshopState),

  withComputed((store) => ({
    /** Currently inspected or equipped Shuriken. */
    activeShuriken: computed(() => {
      const shurikens = store.availableShurikens();
      return shurikens.find((s) => s.id === store.activeShurikenId()) || shurikens[0];
    }),

    /** Priority-ordered Gambit routines for the active Shuriken. */
    routines: computed(() => {
      const shurikens = store.availableShurikens();
      const activeId =
        shurikens.find((s) => s.id === store.activeShurikenId())?.id || shurikens[0]?.id || '';
      return store.routinesMap()[activeId] || [];
    }),

    /** Triggers allowed by the active Shuriken's equipped sensor. */
    unlockedTriggers: computed(() => {
      const shuriken =
        store.availableShurikens().find((s) => s.id === store.activeShurikenId()) ||
        store.availableShurikens()[0];
      return store
        .availableTriggers()
        .filter(
          (trigger) => !trigger.requiredSensor || shuriken.sensor?.name === trigger.requiredSensor
        );
    }),

    /** Solo MVP Gambit actions available to slot. */
    unlockedActions: computed(() => {
      const unlocked = store.unlockedComponentIds();
      return store
        .availableActions()
        .filter((a) => !a.unlockedByComponentId || unlocked.includes(a.unlockedByComponentId));
    }),

    /** Validates that every slotted routine has a trigger, action, and satisfied sensor requirement. */
    isSystemValid: computed(() => {
      const shurikens = store.availableShurikens();
      const activeShuriken =
        shurikens.find((s) => s.id === store.activeShurikenId()) || shurikens[0];
      const activeRoutines = activeShuriken ? store.routinesMap()[activeShuriken.id] || [] : [];
      return activeRoutines.every(
        (routine) =>
          !!(routine.trigger && routine.action) &&
          (!routine.trigger.requiredSensor ||
            activeShuriken?.sensor?.name === routine.trigger.requiredSensor)
      );
    }),

    /** True when any slotted routine on the active drone requires a sensor that is not equipped. */
    hasMissingSensorRoutine: computed(() => {
      const shurikens = store.availableShurikens();
      const activeShuriken =
        shurikens.find((s) => s.id === store.activeShurikenId()) || shurikens[0];
      const activeRoutines = activeShuriken ? store.routinesMap()[activeShuriken.id] || [] : [];
      return activeRoutines.some(
        (routine) =>
          !!routine.trigger?.requiredSensor &&
          activeShuriken?.sensor?.name !== routine.trigger.requiredSensor
      );
    }),

    /** True when any routine slot on the active drone is missing its IF trigger or THEN action. */
    hasIncompleteRoutine: computed(() => {
      const shurikens = store.availableShurikens();
      const activeShuriken =
        shurikens.find((s) => s.id === store.activeShurikenId()) || shurikens[0];
      const activeRoutines = activeShuriken ? store.routinesMap()[activeShuriken.id] || [] : [];
      return activeRoutines.some((routine) => !routine.trigger || !routine.action);
    }),

    /** Number of unlocked Drone Bays (1–5). */
    unlockedBayCount: computed(() => store.availableShurikens().length),

    /** Shurikens currently designated as Swarm Masters with an equipped Semi-AI. */
    availableMasters: computed(() =>
      store
        .availableShurikens()
        .filter((shuriken) => shuriken.coordinationMode === 'MASTER' && shuriken.semiAI !== null)
    )
  })),

  withMethods((store) => {
    const resolveActiveId = (): string => {
      const shurikens = store.availableShurikens();
      return (
        shurikens.find((s) => s.id === store.activeShurikenId())?.id ||
        shurikens[0]?.id ||
        'shuriken-01'
      );
    };

    const updateActiveRoutines = (updater: (routines: GambitRoutine[]) => GambitRoutine[]) => {
      const activeId = resolveActiveId();
      const currentMap = store.routinesMap();
      const updatedRoutines = updater(currentMap[activeId] || []);
      patchState(store, {
        routinesMap: { ...currentMap, [activeId]: updatedRoutines }
      });
    };

    return {
      /**
       * Hydrates saved Shurikens to canonical inventory definitions and keeps starter unlocks clean.
       */
      migrateHardware(): void {
        const migrated = migrateWorkshopSnapshot(
          store.availableShurikens(),
          store.unlockedComponentIds(),
          store.routinesMap()
        );
        const resolvedActiveId = migrated.shurikens.some((s) => s.id === store.activeShurikenId())
          ? store.activeShurikenId()
          : migrated.shurikens[0]?.id || 'shuriken-01';

        patchState(store, {
          availableShurikens: migrated.shurikens,
          unlockedComponentIds: migrated.unlockedComponentIds,
          routinesMap: migrated.routinesMap,
          activeShurikenId: resolvedActiveId
        });
      },

      setActiveShuriken(id: string): void {
        patchState(store, { activeShurikenId: id });
      },

      renameShuriken(id: string, newName: string): void {
        const updated = store
          .availableShurikens()
          .map((s) => (s.id === id ? { ...s, name: newName } : s));
        patchState(store, { availableShurikens: updated });
      },

      equipComponent<K extends keyof Shuriken>(
        shurikenId: string,
        slot: K,
        component: Shuriken[K]
      ): void {
        const demotingMaster = slot === 'semiAI' && component === null;
        const updated = store.availableShurikens().map((shuriken) => {
          if (shuriken.id === shurikenId) {
            const next = { ...shuriken, [slot]: component };
            if (demotingMaster && next.coordinationMode === 'MASTER') {
              next.coordinationMode = 'SOLO';
              next.masterId = undefined;
            }
            return next;
          }
          if (demotingMaster && shuriken.coordinationMode === 'SLAVE' && shuriken.masterId === shurikenId) {
            return { ...shuriken, coordinationMode: 'SOLO' as SquadRole, masterId: undefined };
          }
          return shuriken;
        });
        patchState(store, { availableShurikens: updated });
      },

      /**
       * Assigns SOLO, MASTER, or SLAVE coordination role while enforcing Semi-AI and 4-slave cap invariants.
       */
      setCoordination(shurikenId: string, mode: SquadRole, masterId?: string): void {
        const shurikens = store.availableShurikens();
        const target = shurikens.find((s) => s.id === shurikenId);
        if (!target) return;

        if (mode === 'MASTER') {
          if (!target.semiAI) return;
          const updated = shurikens.map((s) =>
            s.id === shurikenId ? { ...s, coordinationMode: 'MASTER' as SquadRole, masterId: undefined } : s
          );
          patchState(store, { availableShurikens: updated });
          return;
        }

        if (mode === 'SLAVE') {
          if (!masterId || masterId === shurikenId) return;
          const master = shurikens.find((s) => s.id === masterId);
          if (!master || master.coordinationMode !== 'MASTER' || !master.semiAI) return;

          const linkedCount = shurikens.filter(
            (s) => s.id !== shurikenId && s.coordinationMode === 'SLAVE' && s.masterId === masterId
          ).length;
          if (linkedCount >= COMBAT_CONFIG.SWARM.MAX_SLAVES_PER_MASTER) return;

          const updated = shurikens.map((s) => {
            if (s.id === shurikenId) {
              return { ...s, coordinationMode: 'SLAVE' as SquadRole, masterId };
            }
            if (s.coordinationMode === 'SLAVE' && s.masterId === shurikenId) {
              return { ...s, coordinationMode: 'SOLO' as SquadRole, masterId: undefined };
            }
            return s;
          });
          patchState(store, { availableShurikens: updated });
          return;
        }

        const updated = shurikens.map((s) => {
          if (s.id === shurikenId) {
            return { ...s, coordinationMode: 'SOLO' as SquadRole, masterId: undefined };
          }
          if (s.coordinationMode === 'SLAVE' && s.masterId === shurikenId) {
            return { ...s, coordinationMode: 'SOLO' as SquadRole, masterId: undefined };
          }
          return s;
        });
        patchState(store, { availableShurikens: updated });
      },

      /**
       * Unlocks Drone Bay 2–5 idempotently, auto-initializing starter hardware and default Gambits.
       */
      unlockDroneBay(bayNumber: number): void {
        if (
          !Number.isInteger(bayNumber) ||
          bayNumber < 2 ||
          bayNumber > COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS
        ) {
          return;
        }
        const newDrone = createStarterShuriken(bayNumber);
        const existing = store.availableShurikens();
        if (existing.some((s) => s.id === newDrone.id)) return;

        const currentMap = store.routinesMap();
        patchState(store, {
          availableShurikens: [...existing, newDrone],
          routinesMap: {
            ...currentMap,
            [newDrone.id]: currentMap[newDrone.id] ?? createDefaultRoutines()
          }
        });
      },

      addRoutine(): void {
        const shurikens = store.availableShurikens();
        const activeId = store.activeShurikenId();
        const activeShuriken = shurikens.find((s) => s.id === activeId) || shurikens[0];
        const capacity = activeShuriken.processor?.routineCapacity || 2;

        const currentRoutines = store.routinesMap()[activeId] || [];
        if (currentRoutines.length >= capacity) return;

        updateActiveRoutines((routines) => [
          ...routines,
          { priority: routines.length + 1, trigger: null, action: null }
        ]);
      },

      removeRoutine(index: number): void {
        updateActiveRoutines((routines) =>
          routines.filter((_, i) => i !== index).map((r, i) => ({ ...r, priority: i + 1 }))
        );
      },

      moveRoutineUp(index: number): void {
        if (index <= 0) return;
        updateActiveRoutines((routines) => {
          const updated = [...routines];
          moveItemInArray(updated, index, index - 1);
          return updated.map((r, i) => ({ ...r, priority: i + 1 }));
        });
      },

      moveRoutineDown(index: number): void {
        const activeId = store.activeShurikenId();
        const activeRoutines = store.routinesMap()[activeId] || [];
        if (index >= activeRoutines.length - 1) return;

        updateActiveRoutines((routines) => {
          const updated = [...routines];
          moveItemInArray(updated, index, index + 1);
          return updated.map((r, i) => ({ ...r, priority: i + 1 }));
        });
      },

      setTrigger(index: number, trigger: Trigger): void {
        updateActiveRoutines((routines) => {
          const updated = [...routines];
          if (updated[index]) updated[index] = { ...updated[index], trigger };
          return updated;
        });
      },

      setAction(index: number, action: Action): void {
        updateActiveRoutines((routines) => {
          const updated = [...routines];
          if (updated[index]) updated[index] = { ...updated[index], action };
          return updated;
        });
      },

      clearSlot(index: number): void {
        updateActiveRoutines((routines) => {
          const updated = [...routines];
          if (updated[index]) updated[index] = { ...updated[index], trigger: null, action: null };
          return updated;
        });
      },

      setInfoItem(item: Trigger | Action | null): void {
        patchState(store, { selectedInfoItem: item });
      },

      unlockComponent(componentId: string): void {
        const updated = Array.from(new Set([...store.unlockedComponentIds(), componentId]));
        patchState(store, { unlockedComponentIds: updated });
      },

      /** Records persistent career combat telemetry after a completed strike. */
      recordCombatStats(
        shurikenId: string,
        delta: { enemiesKilled: number; lostHealth: number; timeOnline: number }
      ): void {
        const updated = store.availableShurikens().map((shuriken) => {
          if (shuriken.id !== shurikenId) return shuriken;
          return {
            ...shuriken,
            stats: {
              ...shuriken.stats,
              enemiesKilled: shuriken.stats.enemiesKilled + delta.enemiesKilled,
              lostHealth: shuriken.stats.lostHealth + delta.lostHealth,
              timeOnline: shuriken.stats.timeOnline + delta.timeOnline
            }
          };
        });
        patchState(store, { availableShurikens: updated });
      },

      /** Resets hangar, unlocks, and routines back to the Solo MVP starter kit. */
      resetWorkshop(): void {
        const defaults = createDefaultShurikens();
        const routinesMap: Record<string, GambitRoutine[]> = {};
        defaults.forEach((s) => {
          routinesMap[s.id] = createDefaultRoutines();
        });

        patchState(store, {
          availableShurikens: defaults,
          unlockedComponentIds: [...STARTER_UNLOCKED_COMPONENT_IDS],
          activeShurikenId: defaults[0].id,
          routinesMap,
          selectedInfoItem: null
        });
      },

      isRoutineValid(routine: GambitRoutine): boolean {
        if (!routine.trigger?.requiredSensor) return true;
        const shuriken =
          store.availableShurikens().find((s) => s.id === store.activeShurikenId()) ||
          store.availableShurikens()[0];
        return shuriken.sensor?.name === routine.trigger.requiredSensor;
      }
    };
  }),

  withHooks({
    onInit(store) {
      store.migrateHardware();

      effect(() => {
        safeSetItem(SAVE_KEYS.shurikens, JSON.stringify(store.availableShurikens()));
        safeSetItem(
          SAVE_KEYS.unlockedComponents,
          JSON.stringify(store.unlockedComponentIds())
        );
        safeSetItem(SAVE_KEYS.routinesMap, JSON.stringify(store.routinesMap()));
        safeSetItem(SAVE_KEYS.activeShuriken, store.activeShurikenId());
      });
    }
  })
);
