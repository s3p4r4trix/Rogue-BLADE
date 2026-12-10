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
  parseBayNumber,
  loadSavedRoutinesMap,
  loadPartStash,
  loadPendingSalvage,
  loadShurikens,
  loadUnlockedBayCount,
  loadUnlockedComponents
} from '../data/hardware-inventory.data';
import { TargetPriority, isTargetPriority } from '../models/combat-model';
import { Action, GambitRoutine, Trigger } from '../models/gambit-model';
import { SalvageOffer, Shuriken, SquadRole } from '../models/hardware-model';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import { computeMaxHullHp, resolveHullHp } from '../utils/drone-hull.utils';
import { isStarterPart } from '../data/hardware-inventory.data';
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
  /**
   * Permanent Drone Bay count (1–5). Separate from `availableShurikens.length` because a
   * total squad wipe empties Bays 2–5 without re-locking them (core_mechanics.md Section 6.7).
   */
  unlockedBayCount: number;
  /**
   * Run-bound Part Stash (core_mechanics.md Section 6.8.4): component id to unequipped copies.
   * Starter parts are unlimited and never stored. A total wipe empties it.
   */
  partStash: Record<string, number>;
  /** Wipe salvage the player has not claimed yet (Section 6.7.3 step 7); persisted so a reload cannot lose it. */
  pendingSalvage: SalvageOffer[];
}

/** Slots that can hold a salvageable part. */
const SALVAGE_SLOTS = ['engine', 'hull', 'energyCell', 'sensor', 'blade', 'formDesign', 'processor', 'shield', 'reactor', 'semiAI'] as const;

/**
 * Builds the salvage offers of a hangar about to be wiped: per drone, each distinct non-starter part
 * it carries. Drones with only starter parts offer nothing (core_mechanics.md Section 6.7.3 step 7).
 */
function buildSalvageOffers(hangar: readonly Shuriken[]): SalvageOffer[] {
  return hangar.flatMap((drone) => {
    const seen = new Set<string>();
    const parts: { id: string; name: string }[] = [];
    for (const slot of SALVAGE_SLOTS) {
      const part = drone[slot] as { id: string; name: string } | null;
      if (part && !isStarterPart(part.id) && !seen.has(part.id)) {
        seen.add(part.id);
        parts.push({ id: part.id, name: part.name });
      }
    }
    return parts.length > 0 ? [{ droneId: drone.id, droneName: drone.name, parts }] : [];
  });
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
    selectedInfoItem: null,
    unlockedBayCount: loadUnlockedBayCount(loadedShurikens),
    partStash: loadPartStash(),
    pendingSalvage: loadPendingSalvage()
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

    /** Unlocked bays (2–5) with no fabricated drone, in ascending order: the fabrication queue. */
    emptyBayNumbers: computed(() => {
      const filled = new Set(store.availableShurikens().map((drone) => parseBayNumber(drone.id)));
      const empty: number[] = [];
      for (let bay = 2; bay <= store.unlockedBayCount(); bay++) {
        if (!filled.has(bay)) empty.push(bay);
      }
      return empty;
    }),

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

    /**
     * Removes the given drones and keeps the hangar playable (core_mechanics.md Sections 6.7.3, 6.8.3).
     * Bay 1 is always present afterwards: a scrapped (or missing) Bay 1 is replaced by the free Starter
     * Kit at full HP, keeping its identity, career stats, and target setting. Bays 2-5 stay empty.
     * WHY one helper: a total wipe and a single lost drone differ only in which drones are doomed.
     */
    const scrapDroneSet = (doomedIds: ReadonlySet<string>): void => {
      const shurikens = store.availableShurikens();
      const starter = createStarterShuriken(1);
      const previousBayOne = shurikens.find((drone) => drone.id === starter.id);
      const bayOneLost = !previousBayOne || doomedIds.has(starter.id);
      const survivors = shurikens.filter((drone) => !doomedIds.has(drone.id));
      const bayOne = previousBayOne
        ? { ...starter, name: previousBayOne.name, stats: { ...previousBayOne.stats }, creationDate: previousBayOne.creationDate, targetPriority: previousBayOne.targetPriority ?? 'NEAREST' }
        : starter;
      const lostMasterIds = new Set(doomedIds);
      const hangar = (bayOneLost ? [bayOne, ...survivors] : survivors).map((drone) =>
        drone.coordinationMode === 'SLAVE' && drone.masterId && lostMasterIds.has(drone.masterId)
          ? { ...drone, coordinationMode: 'SOLO' as SquadRole, masterId: undefined }
          : drone
      );
      const activeLost = doomedIds.has(store.activeShurikenId()) || !hangar.some((drone) => drone.id === store.activeShurikenId());
      const currentMap = store.routinesMap();
      patchState(store, {
        availableShurikens: hangar,
        activeShurikenId: activeLost ? bayOne.id : store.activeShurikenId(),
        routinesMap: {
          ...currentMap,
          [bayOne.id]: currentMap[bayOne.id] ?? createDefaultRoutines()
        }
      });
    };

    /**
     * Raw equip with no stash rules: pins hull HP before a hull or engine swap so swaps never heal,
     * and demotes a Leader that loses its AI module. Player-facing equips go through `equipPart`.
     */
    const equipComponentRaw = <K extends keyof Shuriken>(
      shurikenId: string,
      slot: K,
      component: Shuriken[K]
    ): void => {
      const demotingMaster = slot === 'semiAI' && component === null;
      const updated = store.availableShurikens().map((shuriken) => {
        if (shuriken.id === shurikenId) {
          const next = { ...shuriken, [slot]: component };
          if (
            (slot === 'hull' || slot === 'engine') &&
            computeMaxHullHp(shuriken.hull, shuriken.engine) > 0 &&
            computeMaxHullHp(next.hull, next.engine) > 0
          ) {
            // Swapping hull or engine never heals (Section 6.8.3): pin the current HP before the
            // maximum changes, so a bigger hull leaves its deficit to repair and a smaller one clamps. Skipped while no hull is fitted before or after (max 0), so a temporary unequip cannot pin HP to 0.
            const previousMaxHp = computeMaxHullHp(shuriken.hull, shuriken.engine);
            next.hp = Math.min(
              resolveHullHp(shuriken, previousMaxHp),
              computeMaxHullHp(next.hull, next.engine)
            );
          }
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

      /**
       * Sets which hostile archetype a drone locks first (core_mechanics.md Section 7.4). A setting,
       * not a Gambit slot, so it costs no processor capacity. Illegal values are ignored.
       */
      setTargetPriority(shurikenId: string, priority: TargetPriority): void {
        if (!isTargetPriority(priority)) return;
        const updated = store
          .availableShurikens()
          .map((shuriken) => (shuriken.id === shurikenId ? { ...shuriken, targetPriority: priority } : shuriken));
        patchState(store, { availableShurikens: updated });
      },

      equipComponent<K extends keyof Shuriken>(shurikenId: string, slot: K, component: Shuriken[K]): void {
        equipComponentRaw(shurikenId, slot, component);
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
       * Permanently unlocks Drone Bay 2–5. Idempotent and never lowers the count.
       * The bay starts empty: its drone is bought per run via `fabricateDrone` (Section 6.7.4).
       */
      unlockDroneBay(bayNumber: number): void {
        if (
          !Number.isInteger(bayNumber) ||
          bayNumber < 2 ||
          bayNumber > COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS
        ) {
          return;
        }
        patchState(store, { unlockedBayCount: Math.max(store.unlockedBayCount(), bayNumber) });
      },

      /**
       * Places a fresh Starter Kit drone in an unlocked, empty Bay 2–5. Payment is the caller's
       * job (DroneFabricationService) so this store stays free of currency logic.
       * Returns false and changes nothing when the bay is locked, filled, or out of range.
       * Restores the bay's saved routines so a refabricated drone keeps its program across wipes.
       */
      fabricateDrone(bayNumber: number): boolean {
        if (!store.emptyBayNumbers().includes(bayNumber)) return false;
        const newDrone = createStarterShuriken(bayNumber);
        const hangar = [...store.availableShurikens(), newDrone].sort(
          (left, right) => (parseBayNumber(left.id) ?? 0) - (parseBayNumber(right.id) ?? 0)
        );
        const currentMap = store.routinesMap();
        patchState(store, {
          availableShurikens: hangar,
          routinesMap: {
            ...currentMap,
            [newDrone.id]: currentMap[newDrone.id] ?? createDefaultRoutines()
          }
        });
        return true;
      },

      /**
       * Equips a part the way a player does (Section 6.8.4): a non-starter part must come out of the
       * Part Stash, and the part it replaces goes back in. Only `shield` and `semiAI` may be emptied.
       * Returns false and changes nothing when the part is not in the stash, the slot may not be
       * empty, or the drone is unknown. Use `equipComponent` only for tests and the simulator.
       */
      equipPart<K extends keyof Shuriken>(shurikenId: string, slot: K, component: Shuriken[K]): boolean {
        const drone = store.availableShurikens().find((candidate) => candidate.id === shurikenId);
        if (!drone) return false;
        const incoming = component as { id: string } | null;
        const outgoing = drone[slot] as { id: string } | null;
        if (incoming === null && slot !== 'shield' && slot !== 'semiAI') return false;
        if (incoming?.id === outgoing?.id) return false;
        const stash = { ...store.partStash() };
        if (incoming && !isStarterPart(incoming.id)) {
          if ((stash[incoming.id] ?? 0) < 1) return false;
          stash[incoming.id] -= 1;
          if (stash[incoming.id] === 0) delete stash[incoming.id];
        }
        if (outgoing && !isStarterPart(outgoing.id)) {
          stash[outgoing.id] = (stash[outgoing.id] ?? 0) + 1;
        }
        patchState(store, { partStash: stash });
        equipComponentRaw(shurikenId, slot, component);
        return true;
      },

      /** Adds `count` copies of a non-starter part to the stash. Payment is the caller's job (PartFabricationService). */
      addPartToStash(componentId: string, count = 1): void {
        if (isStarterPart(componentId) || !Number.isInteger(count) || count < 1) return;
        const stash = store.partStash();
        patchState(store, { partStash: { ...stash, [componentId]: (stash[componentId] ?? 0) + count } });
      },

      /**
       * Claims wipe salvage (Section 6.7.3 step 7): each pick adds one copy to the stash. At most one
       * pick per offered drone and `WIPE_SALVAGE_MAX_PARTS` in total; picks that break a rule, or
       * name a part its drone did not offer, are rejected as a whole and nothing changes.
       * Always clears the pending offers on success. Returns false when rejected.
       */
      claimSalvage(picks: readonly { droneId: string; partId: string }[]): boolean {
        const offers = store.pendingSalvage();
        if (picks.length > ECONOMY_CONFIG.WIPE_SALVAGE_MAX_PARTS) return false;
        const pickedDrones = new Set<string>();
        for (const pick of picks) {
          const offer = offers.find((candidate) => candidate.droneId === pick.droneId);
          if (!offer || pickedDrones.has(pick.droneId) || !offer.parts.some((part) => part.id === pick.partId)) {
            return false;
          }
          pickedDrones.add(pick.droneId);
        }
        const stash = { ...store.partStash() };
        for (const pick of picks) stash[pick.partId] = (stash[pick.partId] ?? 0) + 1;
        patchState(store, { partStash: stash, pendingSalvage: [] });
        return true;
      },

      /** Gives up the wipe salvage without keeping anything. */
      skipSalvage(): void {
        patchState(store, { pendingSalvage: [] });
      },

      /** Removes one copy from the stash (used to undo a fabrication whose equip was refused). */
      removePartFromStash(componentId: string): void {
        const stash = { ...store.partStash() };
        if ((stash[componentId] ?? 0) < 1) return;
        stash[componentId] -= 1;
        if (stash[componentId] === 0) delete stash[componentId];
        patchState(store, { partStash: stash });
      },

      /**
       * Total squad wipe (core_mechanics.md Section 6.7.3). Bay 1 keeps its identity and career
       * stats but returns to the free Starter Kit; Bays 2–5 are emptied but stay unlocked.
       * Routines and blueprints are permanent, so they are left untouched.
       */
      wipeSquad(): void {
        const salvageOffers = buildSalvageOffers(store.availableShurikens());
        scrapDroneSet(new Set(store.availableShurikens().map((drone) => drone.id)));
        // A later wipe must not erase unclaimed offers: keep the old offers of drones with no new offer.
        const unclaimedOffers = store.pendingSalvage().filter(
          (old) => !salvageOffers.some((offer) => offer.droneId === old.droneId)
        );
        patchState(store, { partStash: {}, pendingSalvage: [...salvageOffers, ...unclaimedOffers] });
      },

      /**
       * Scraps destroyed drones after a strike that did not wipe the squad (Section 6.8.3): each
       * listed drone and its parts are lost, Bay 1 refills at once with a free Starter Kit drone,
       * and Bays 2-5 stay empty until fabricated. Unknown ids are ignored.
       */
      scrapDrones(droneIds: readonly string[]): void {
        const knownIds = new Set(store.availableShurikens().map((drone) => drone.id));
        const doomedIds = new Set(droneIds.filter((id) => knownIds.has(id)));
        if (doomedIds.size === 0) return;
        scrapDroneSet(doomedIds);
      },

      /**
       * Stores a drone's settled or repaired hull HP, clamped to `[0, maxHp]`. Payment for repairs
       * is the caller's job (DroneRepairService), so this store stays free of currency logic.
       */
      setHullHp(shurikenId: string, hullHp: number): void {
        const updated = store.availableShurikens().map((shuriken) => {
          if (shuriken.id !== shurikenId) return shuriken;
          const maxHp = computeMaxHullHp(shuriken.hull, shuriken.engine);
          return { ...shuriken, hp: Math.min(maxHp, Math.max(0, Number.isFinite(hullHp) ? hullHp : maxHp)) };
        });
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
          selectedInfoItem: null,
          unlockedBayCount: 1,
          partStash: {},
          pendingSalvage: []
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
        safeSetItem(SAVE_KEYS.unlockedBays, String(store.unlockedBayCount()));
        safeSetItem(SAVE_KEYS.partStash, JSON.stringify(store.partStash()));
        safeSetItem(SAVE_KEYS.pendingSalvage, JSON.stringify(store.pendingSalvage()));
      });
    }
  })
);
