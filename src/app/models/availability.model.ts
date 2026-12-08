/**
 * One availability vocabulary for everything the player can unlock or start: research projects,
 * Gambit triggers/actions, chassis forms, drone bays.
 *
 * WHY: Each screen used to invent its own colors per state. Red meant "locked" in Rogue OS,
 * "can't afford" in the Genesis Chamber, and was also the Liberation room accent, so players
 * could not learn what a color meant. Every badge and action button now derives its label and
 * tone from this single table.
 */
export type AvailabilityState = 'locked' | 'unaffordable' | 'available' | 'in-progress' | 'done';

/** Color role for a state. Rendering maps tones to concrete classes in one place (below). */
export type StatusTone = 'muted' | 'danger' | 'action' | 'progress' | 'success';

export interface AvailabilityPresentation {
  /** Short badge text shown to the player. */
  readonly label: string;
  readonly tone: StatusTone;
  /** Whether the primary action (decode, equip, add) can be pressed in this state. */
  readonly actionable: boolean;
}

export const AVAILABILITY_PRESENTATION: Record<AvailabilityState, AvailabilityPresentation> = {
  locked: { label: 'Locked', tone: 'muted', actionable: false },
  unaffordable: { label: 'Need resources', tone: 'danger', actionable: false },
  available: { label: 'Available', tone: 'action', actionable: true },
  'in-progress': { label: 'In progress', tone: 'progress', actionable: false },
  done: { label: 'Unlocked', tone: 'success', actionable: false },
};

/**
 * Badge classes per tone. Locked is grey (never red), red is reserved for "you are short on
 * something" or danger, and room accent colors are never used for state.
 */
export const STATUS_TONE_BADGE_CLASSES: Record<StatusTone, string> = {
  muted: 'border-slate-600 text-slate-400 bg-slate-900/60',
  danger: 'border-rose-500/70 text-rose-300 bg-rose-950/50',
  action: 'border-emerald-400/80 text-emerald-200 bg-emerald-950/60',
  progress: 'border-cyan-400/80 text-cyan-200 bg-cyan-950/60',
  success: 'border-emerald-600/70 text-emerald-300 bg-emerald-950/40',
};

/** Inputs needed to decide where a research project stands. */
export interface ResearchAvailabilityInput {
  readonly isCompleted: boolean;
  readonly isStarted: boolean;
  readonly prerequisitesMet: boolean;
  readonly canAfford: boolean;
}

/**
 * Resolves a research project's availability. Order matters: a finished project is "done" even
 * if its prerequisites were later reset, and missing prerequisites outrank missing resources
 * because earning resources will not help until the prerequisite is researched.
 */
export function resolveResearchAvailability(input: ResearchAvailabilityInput): AvailabilityState {
  if (input.isCompleted) return 'done';
  if (input.isStarted) return 'in-progress';
  if (!input.prerequisitesMet) return 'locked';
  if (!input.canAfford) return 'unaffordable';
  return 'available';
}
