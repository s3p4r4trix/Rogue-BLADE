import { inject } from '@angular/core';
import { signalStore, withState, withMethods, patchState, withHooks } from '@ngrx/signals';
import { MissionContract, MissionDifficulty } from '../models/mission-model';
import { WorkshopStore } from './workshop.store';
import { PlayerStore } from './player.store';
import { ShurikenStatsService } from './shuriken-stats.service';
import { WaveManagerService } from './wave-manager.service';
import { CONTRACT_BOARD_TIERS, RESISTANCE_PROFILES, contractDurationSeconds, contractEnemyTypeId } from '../utils/contract-generation.utils';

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
      workshopStore = inject(WorkshopStore),
      playerStore = inject(PlayerStore),
      statsService = inject(ShurikenStatsService),
      waveManager = inject(WaveManagerService)
    ) => {
    /**
     * Internal: Generates a single mission contract based on index (Tier) and fleet squadPower.
     */
    const generateSingleContract = (index: number): MissionContract => {
      const playerStats = playerStore.stats();
      const successfulRuns = playerStats.successfulRuns;
      const squadPower = statsService.calculateFleetSquadPower(workshopStore.availableShurikens());

      const targetName = TARGETS[Math.floor(Math.random() * TARGETS.length)];
      const description = DESCRIPTIONS[Math.floor(Math.random() * DESCRIPTIONS.length)];

      // Logic: Pick a random resistance profile for variety.
      const resistanceProfile = RESISTANCE_PROFILES[Math.floor(Math.random() * RESISTANCE_PROFILES.length)];

      const difficulty: MissionDifficulty = CONTRACT_BOARD_TIERS[index];
      const durationSeconds = contractDurationSeconds(index, successfulRuns);

      // Logic: Progressive scaling. Tier I (0.4 to 0.8), Tier II (1.0 to 2.0), Tier III (2.5 to 5.0).
      const tierMultiplier = [
        Math.min(0.8, 0.4 + (successfulRuns * 0.01)),
        Math.min(2.0, 1.0 + (successfulRuns * 0.02)),
        Math.min(5.0, 2.5 + (successfulRuns * 0.05))
      ][index];

      const baseLoot = squadPower * tierMultiplier;

      const polymerMin = Math.floor(baseLoot * 0.5);
      const polymerMax = Math.floor(baseLoot * 0.8);
      const scrapMin = Math.floor(baseLoot * 0.7);
      const scrapMax = Math.floor(baseLoot * 1.2);
      const creditsBonus = Math.floor(baseLoot * 1.5);


      // Logic: Enemy mapping is shared with the headless battle simulator.
      const enemyTypeId = contractEnemyTypeId(index, resistanceProfile.type);

      return {
        id: `mission-${Date.now()}-${index}`,
        targetName,
        description,
        difficulty,
        durationSeconds,
        expectedResistance: resistanceProfile.label,
        enemyTypeId,
        totalWaves: waveManager.getWaveCountForTier(difficulty),
        potentialLoot: { polymerMin, polymerMax, scrapMin, scrapMax, creditsBonus }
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
       * Refreshes the available contract list with new randomized missions.
       */
      refreshContracts(): void {
        const newContracts: MissionContract[] = [];
        const usedTargets = new Set<string>();

        for (let i = 0; i < 3; i++) {
          let contract: MissionContract;
          do {
            contract = generateSingleContract(i);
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
