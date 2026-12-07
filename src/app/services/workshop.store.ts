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
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  HARDWARE_INVENTORY,
  STARTER_UNLOCKED_COMPONENT_IDS,
  createDefaultRoutines,
  createDefaultShurikens,
  loadSavedRoutinesMap,
  loadShurikens,
  loadUnlockedComponents
} from '../data/hardware-inventory.data';
import { Action, GambitRoutine, Trigger } from '../models/gambit-model';
import { Shuriken } from '../models/hardware-model';
import { SAVE_KEYS, safeGetItem, safeSetItem } from '../utils/storage.utils';

export interface WorkshopState {
  availableTriggers: Trigger[];
  availableActions: Action[];
  availableShurikens: Shuriken[];
  unlockedComponentIds: string[];
  activeShurikenId: string;
  routinesMap: Record<string, GambitRoutine[]>;
  systemLogs: string[];
  selectedInfoItem: Trigger | Action | null;
}

function buildInitialWorkshopState(): WorkshopState {
  const loadedShurikens = loadShurikens();
  const loadedUnlocked = loadUnlockedComponents();
  const loadedRoutines = loadSavedRoutinesMap(loadedShurikens);
  const savedActiveId = safeGetItem(SAVE_KEYS.activeShuriken);

  return {
    availableTriggers: AVAILABLE_TRIGGERS,
    availableActions: AVAILABLE_ACTIONS,
    availableShurikens: loadedShurikens,
    unlockedComponentIds: loadedUnlocked,
    activeShurikenId: savedActiveId || loadedShurikens[0]?.id || 'shuriken-01',
    routinesMap: loadedRoutines,
    systemLogs: ['> System ready.', '> Waiting for input...'],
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
    routines: computed(() => store.routinesMap()[store.activeShurikenId()] || []),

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
    unlockedActions: computed(() => store.availableActions()),

    /** Validates that every slotted routine has both a trigger and an action. */
    isSystemValid: computed(() => {
      const activeRoutines = store.routinesMap()[store.activeShurikenId()] || [];
      return activeRoutines.every((routine) => !!(routine.trigger && routine.action));
    }),

    /** Validates that every mandatory hardware slot is filled across the fleet. */
    isFleetValid: computed(() => {
      return store
        .availableShurikens()
        .every(
          (shuriken) =>
            !!(
              shuriken.engine &&
              shuriken.hull &&
              shuriken.energyCell &&
              shuriken.reactor &&
              shuriken.sensor &&
              shuriken.blade &&
              shuriken.processor &&
              shuriken.formDesign
            )
        );
    })
  })),

  withMethods((store) => {
    const updateActiveRoutines = (updater: (routines: GambitRoutine[]) => GambitRoutine[]) => {
      const activeId = store.activeShurikenId();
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
        const updatedUnlocked = Array.from(
          new Set([...store.unlockedComponentIds(), ...STARTER_UNLOCKED_COMPONENT_IDS])
        );

        const validTriggerIds = new Set(AVAILABLE_TRIGGERS.map((t) => t.id));
        const validActionIds = new Set(AVAILABLE_ACTIONS.map((a) => a.id));

        const migratedShurikens = store.availableShurikens().map((shuriken) => {
          const drone = { ...shuriken };

          const refresh = <T extends { id: string }>(
            current: T | string | null | undefined,
            category: T[]
          ): T => {
            if (!current) return category[0];
            const currentId = typeof current === 'string' ? current : current.id;
            return category.find((c) => c.id === currentId) ?? category[0];
          };

          const refreshOptional = <T extends { id: string }>(
            current: T | string | null | undefined,
            category: T[]
          ): T | null => {
            if (!current) return null;
            const currentId = typeof current === 'string' ? current : current.id;
            return category.find((c) => c.id === currentId) ?? null;
          };

          drone.engine = refresh(drone.engine, HARDWARE_INVENTORY.engines);
          drone.hull = refresh(drone.hull, HARDWARE_INVENTORY.hulls);
          drone.energyCell = refresh(drone.energyCell, HARDWARE_INVENTORY.energyCells);
          drone.sensor = refresh(drone.sensor, HARDWARE_INVENTORY.sensors);
          drone.blade = refresh(drone.blade, HARDWARE_INVENTORY.blades);
          drone.formDesign = refresh(drone.formDesign, HARDWARE_INVENTORY.formDesigns);
          drone.processor = refresh(drone.processor, HARDWARE_INVENTORY.processors);
          drone.reactor = refresh(drone.reactor, HARDWARE_INVENTORY.reactors);
          drone.shield = refreshOptional(drone.shield, HARDWARE_INVENTORY.shields);
          drone.semiAI = null;
          drone.coordinationMode = 'SOLO';
          drone.masterId = undefined;

          return drone;
        });

        const sanitizedRoutinesMap: Record<string, GambitRoutine[]> = {};
        const currentRoutinesMap = store.routinesMap();
        for (const [id, list] of Object.entries(currentRoutinesMap)) {
          sanitizedRoutinesMap[id] = list.map((r, index) => ({
            priority: index + 1,
            trigger: r.trigger && validTriggerIds.has(r.trigger.id) ? r.trigger : null,
            action: r.action && validActionIds.has(r.action.id) ? r.action : null
          }));
        }

        patchState(store, {
          availableShurikens: migratedShurikens,
          unlockedComponentIds: updatedUnlocked,
          routinesMap: sanitizedRoutinesMap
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
        const updated = store.availableShurikens().map((shuriken) => {
          if (shuriken.id !== shurikenId) return shuriken;
          return { ...shuriken, [slot]: component };
        });
        patchState(store, { availableShurikens: updated });
      },

      setCoordination(
        shurikenId: string,
        mode: 'SOLO' | 'MASTER' | 'SLAVE',
        masterId?: string
      ): void {
        const updated = store
          .availableShurikens()
          .map((s) => (s.id === shurikenId ? { ...s, coordinationMode: mode, masterId } : s));
        patchState(store, { availableShurikens: updated });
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

      compileCode(): void {
        patchState(store, {
          systemLogs: [...store.systemLogs(), '> Compiling routines...', '> Upload successful.']
        });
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
          systemLogs: ['> System reset.', '> Starter hardware initialized.'],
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
