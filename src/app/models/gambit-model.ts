export type TriggerType = 'trigger';
export type ActionType = 'action';

/**
 * Canonical trigger IDs supported in Solo MVP combat.
 */
export type SoloTriggerId =
  | 'trig_target_acquired'
  | 'trig_self_hull_critical'
  | 'trig_incoming_fire'
  | 'trig_enemy_vulnerable'
  | 'trig_enemy_charging'
  | 'trig_enemy_shielded'
  | 'trig_flank_exposed';

/**
 * Full set of trigger IDs including Milestone 2 squad triggers.
 */
export type GambitTriggerId = SoloTriggerId | 'trig_ally_critical';

/**
 * Canonical action IDs supported in Solo MVP combat.
 */
export type SoloActionId =
  | 'act_hit_and_run'
  | 'act_kinetic_ram'
  | 'act_flank_maneuver'
  | 'act_take_cover'
  | 'act_evasive_orbit'
  | 'act_intercept_target'
  | 'act_shield_flare';

/**
 * Full set of action IDs including Milestone 2 squad actions.
 */
export type GambitActionId = SoloActionId | 'act_focus_master_target';

/**
 * Represents an IF condition in the Gambit programming system.
 * The Shuriken evaluates this condition during combat.
 */
export interface Trigger {
  id: GambitTriggerId;
  type: TriggerType;
  value: string;
  name: string;
  description?: string;
  lore?: string;
  disabled?: boolean;
  requiredSensor?: string;
}

/**
 * Represents a THEN action in the Gambit programming system.
 * Executed when its corresponding Trigger evaluates true.
 */
export interface Action {
  id: GambitActionId;
  type: ActionType;
  value: string;
  name: string;
  description?: string;
  lore?: string;
  baseLatency?: number;
  energyCost?: number;
}

/**
 * A Routine binds one Trigger and one Action at a numeric priority (1 = highest).
 */
export interface GambitRoutine {
  priority: number;
  trigger: Trigger | null;
  action: Action | null;
}
