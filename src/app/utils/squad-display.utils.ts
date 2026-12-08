import { AIState, ActiveGambitState, SquadRole } from '../models/combat-model';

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
 * Resolves the highest-priority readable status label for arena badges and telemetry chips,
 * surfacing destruction, Chaos Mode, and IFF glitches ahead of routine/state labels.
 */
export function getDroneStatusLabel(status: DroneStatusSummaryInput): string {
  if (status.hp <= 0) return 'DESTROYED';
  if (status.state === 'WITHDRAWN') return 'WITHDRAWN';
  if ((status.chaosTimer ?? 0) > 0) return 'CHAOS';
  if ((status.iffGlitchTimer ?? 0) > 0) return 'IFF GLITCH';
  if (status.activeGambit) {
    return status.activeGambit.actionId.replace('act_', '').toUpperCase();
  }
  return status.state;
}
