import { ResourceCost } from './player-model';

export interface ResearchProject {
  id: string;
  name: string;
  description: string;
  category: 'ALLOY' | 'COMPONENT' | 'AI' | 'UTILITY' | 'SHIELD' | 'SQUAD';
  /** Price in permanent currencies only (Polymer + Zenith Data, core_mechanics.md Section 6.5). */
  cost: ResourceCost;
  timeToCompleteSeconds: number;
  unlockedComponentId?: string; // ID of the hardware component this research unlocks
  /** Bay number (2–5) permanently unlocked in WorkshopStore when this Genesis project completes. */
  unlockedBayNumber?: number;
  prerequisites: string[]; // IDs of other research projects
  isCompleted: boolean;
  isStarted: boolean;
  progressPercent: number;
}
