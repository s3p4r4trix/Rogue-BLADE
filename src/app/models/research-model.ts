export interface ResearchProject {
  id: string;
  name: string;
  description: string;
  category: 'ALLOY' | 'COMPONENT' | 'AI' | 'UTILITY' | 'SHIELD' | 'SQUAD';
  costPolymer: number;
  costScrap: number;
  costCredits: number;
  timeToCompleteSeconds: number;
  unlockedComponentId?: string; // ID of the hardware component this research unlocks
  /** Bay number (2–5) unlocked in WorkshopStore when this Genesis project completes. */
  unlockedBayNumber?: number;
  prerequisites: string[]; // IDs of other research projects
  isCompleted: boolean;
  isStarted: boolean;
  progressPercent: number;
}

export interface ResearchTree {
  projects: ResearchProject[];
}
