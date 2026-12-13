import { inject } from '@angular/core';
import { signalStore, withState, withMethods, patchState, withHooks } from '@ngrx/signals';
import { MissionContract, MissionDifficulty } from '../models/mission-model';
import { PlayerStore } from './player.store';
import { WaveManagerService } from './wave-manager.service';
import { CONTRACT_BOARD_SLOTS, RESISTANCE_PROFILES, contractBoardTiers, contractDurationSeconds, contractEnemyTypeId } from '../utils/contract-generation.utils';

/** ─── Mission Data Constants ─────────────────────────────────────────────── */

const TARGETS = [
  'Corporate Supply Convoy',
  'Zenith Outpost Beta',
  'Scrap-Town Raider Camp',
  'Automated Defense Grid',
  'Abandoned Tech Vault',
  'Mercenary Forward Base'
];

const DESCRIPTIONS = [
  'Heavily guarded. High value tech inside.',
  'Standard patrol. Easy picking if isolated.',
  'A fortified position. Expect casualties.',
  'Minimal lifeforms. High automated resistance.',
  'Unknown variables. High risk, high reward.'
];


/** ─── Mission State Definition ─────────────────────────────────────────────── */

export interface MissionState {
  /** Array of currently available mission contracts for selection. */
  availableContracts: MissionContract[];
  /** The contract that has been actively selected for deployment. */
  activeStrikeMission: MissionContract | null;
}

const initialState: MissionState = {
  availableContracts: [],
  activeStrikeMission: null
};

/**
 * MissionStore
 * Centralized SignalStore for managing liberation strike contracts and active deployments.
 */
export const MissionStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  /** ─── Methods (Actions) ─────────────────────────────────────────────── */
  withMethods(
    (
      store,
      playerStore = inject(PlayerStore),
      waveManager = inject(WaveManagerService)
    ) => {
    /**
     * Internal: Generates a single mission contract for a board slot. Loot is fixed per tier (core_mechanics.md Section 6.8.2), so it is read from the tier at settlement, not stored on the contract.
     */
    const generateSingleContract = (index: number, difficulty: MissionDifficulty): MissionContract => {
      const targetName = TARGETS[Math.floor(Math.random() * TARGETS.length)];
      const description = DESCRIPTIONS[Math.floor(Math.random() * DESCRIPTIONS.length)];

      // Logic: Pick a random resistance profile for variety.
      const resistanceProfile = RESISTANCE_PROFILES[Math.floor(Math.random() * RESISTANCE_PROFILES.length)];

      const durationSeconds = contractDurationSeconds(difficulty);

      // Logic: Enemy mapping is shared with the headless battle simulator.
      const enemyTypeId = contractEnemyTypeId(difficulty, resistanceProfile.type);

      return {
        id: `mission-${Date.now()}-${index}`,
        targetName,
        description,
        difficulty,
        durationSeconds,
        expectedResistance: resistanceProfile.label,
        enemyTypeId,
        totalWaves: waveManager.getWaveCountForTier(difficulty),
      };
    };

    return {
      /**
       * Starts a strike mission by locking in a contract.
       */
      startStrike(mission: MissionContract): void {
        patchState(store, { activeStrikeMission: mission });
      },

      /**
       * Clears the current active mission state.
       */
      clearStrike(): void {
        patchState(store, { activeStrikeMission: null });
      },

      /**
       * Refreshes the available contract list with new randomized missions for the current Threat Bar window.
       */
      refreshContracts(): void {
        const newContracts: MissionContract[] = [];
        const usedTargets = new Set<string>();

        // The Threat Bar window decides each slot's tier (core_mechanics.md Section 6.0).
        const boardTiers = contractBoardTiers(playerStore.threatLevel());

        for (let i = 0; i < CONTRACT_BOARD_SLOTS; i++) {
          let contract: MissionContract;
          do {
            contract = generateSingleContract(i, boardTiers[i]);
          } while (usedTargets.has(contract.targetName));

          usedTargets.add(contract.targetName);
          newContracts.push(contract);
        }

        patchState(store, { 
          availableContracts: newContracts, 
          activeStrikeMission: null // Reset selection on refresh
        });
      }
    };
  }),

  /** ─── Lifecycle Hooks ─────────────────────────────────────────────── */
  withHooks({
    onInit(store) {
      // Logic: Initialize the store with a fresh set of contracts on startup.
      store.refreshContracts();
    }
  })
);
