import { AIState, ActiveGambitState, SquadRole } from '../models/combat-model';
import { GambitActionId } from '../models/gambit-model';

/**
 * Player-facing role names for chips, bay tabs, and telemetry rows. WHY: the internal enum keeps
 * the core_mechanics terms (`MASTER` / `SLAVE`), but players read plain, neutral words. Whole
 * words, not abbreviations: the longest ("Follower") still fits a 375px five-column bay tab.
 */
export const SQUAD_ROLE_SHORT_LABEL: Record<SquadRole, string> = {
  SOLO: 'Solo',
  MASTER: 'Leader',
  SLAVE: 'Follower'
};

/**
 * Centralized canvas rendering constants for multi-drone squad cues, tethers, and Chaos flicker.
 */
export const SQUAD_RENDER_CONFIG = {
  masterColor: '#f59e0b',
  slaveColor: '#a78bfa',
  soloColor: '#06b6d4',
  chaosColor: '#f0abfc',
  withdrawnAlpha: 0.3,
  tetherAlpha: 0.45,
  chaosFlickerHz: 8,
  roleRingOffset: 7,
  badgeFont: 'bold 11px "Courier New", monospace'
} as const;

export type DroneVitalStatus = 'ACTIVE' | 'WITHDRAWN' | 'DESTROYED';

/** Sentence-case labels for coarse post-battle and telemetry lifecycle statuses. */
export const DRONE_VITAL_STATUS_LABEL: Record<DroneVitalStatus, string> = {
  ACTIVE: 'Active',
  WITHDRAWN: 'Withdrawn',
  DESTROYED: 'Destroyed'
};

/**
 * Formats an internal enum or action identifier (e.g. `PATROLLING`, `act_hit_and_run`)
 * into a readable sentence-case label.
 */
function formatSentenceCase(raw: string): string {
  const words = raw.replace(/^act_/, '').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Maps raw HP and AI state to a coarse post-battle / telemetry lifecycle status.
 */
export function getDroneVitalStatus(hp: number, state: AIState): DroneVitalStatus {
  if (hp <= 0) return 'DESTROYED';
  if (state === 'WITHDRAWN') return 'WITHDRAWN';
  return 'ACTIVE';
}

export interface DroneStatusSummaryInput {
  state: AIState;
  chaosTimer?: number;
  iffGlitchTimer?: number;
  activeGambit?: ActiveGambitState | null;
  hp: number;
}

/**
 * Player-facing short designations for Gambit actions matching Rogue OS without the "Execute: " prefix.
 */
export const GAMBIT_ACTION_SHORT_LABEL: Record<GambitActionId, string> = {
  act_hit_and_run: 'Hit & Run',
  act_kinetic_ram: 'Kinetic Ram',
  act_piercing_dash: 'Piercing Dash',
  act_flank_maneuver: 'Flank Maneuver',
  act_take_cover: 'Take Cover',
  act_evasive_orbit: 'Evasive Orbit',
  act_intercept_target: 'Intercept',
  act_shield_flare: 'Shield Flare',
  act_focus_master_target: 'Focus Fire'
};

/**
 * Actions whose avoided damage is exact (immunity block or evasion bonus replay, core_mechanics.md
 * Section 8.11). Movement rules avoid hits by position, which has no exact replay, so the report
 * shows a dash for them instead of a misleading zero.
 */
export const GAMBIT_ACTIONS_WITH_EXACT_AVOIDANCE: ReadonlySet<GambitActionId> = new Set<GambitActionId>([
  'act_shield_flare',
  'act_evasive_orbit'
]);

/**
 * Formats a GambitActionId for compact telemetry displays, returning "None" when no gambit fired.
 */
export function getGambitActionLabel(actionId: GambitActionId | null | undefined): string {
  if (!actionId) return 'None';
  return GAMBIT_ACTION_SHORT_LABEL[actionId] ?? formatSentenceCase(actionId);
}

/**
 * Resolves the highest-priority readable status label for arena badges and telemetry chips,
 * surfacing destruction, Chaos Mode, and IFF glitches ahead of routine/state labels.
 */
export function getDroneStatusLabel(status: DroneStatusSummaryInput): string {
  if (status.hp <= 0) return DRONE_VITAL_STATUS_LABEL.DESTROYED;
  if (status.state === 'WITHDRAWN') return DRONE_VITAL_STATUS_LABEL.WITHDRAWN;
  if ((status.chaosTimer ?? 0) > 0) return 'Chaos';
  if ((status.iffGlitchTimer ?? 0) > 0) return 'IFF glitch';
  if (status.activeGambit) {
    return formatSentenceCase(status.activeGambit.actionId);
  }
  return formatSentenceCase(status.state);
}
