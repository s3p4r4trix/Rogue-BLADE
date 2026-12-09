export type TriggerType = 'trigger';
export type ActionType = 'action';

/**
 * Canonical trigger IDs supported in combat (Solo + Milestone 2 squad triggers).
 */
export type GambitTriggerId =
  | 'trig_target_acquired'
  | 'trig_self_hull_critical'
  | 'trig_incoming_fire'
  | 'trig_enemy_vulnerable'
  | 'trig_enemy_charging'
  | 'trig_enemy_shielded'
  | 'trig_flank_exposed'
  | 'trig_ally_critical';

/**
 * Canonical action IDs supported in combat (Solo + Milestone 2 squad actions).
 */
export type GambitActionId =
  | 'act_hit_and_run'
  | 'act_kinetic_ram'
  | 'act_piercing_dash'
  | 'act_flank_maneuver'
  | 'act_take_cover'
  | 'act_evasive_orbit'
  | 'act_intercept_target'
  | 'act_shield_flare'
  | 'act_focus_master_target';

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
  /** Optional hardware component ID (e.g. `form-dagger`) required to unlock this action. */
  unlockedByComponentId?: string;
  /**
   * Optional chassis (Form Design ID) the drone must have equipped for this action to run.
   * WHY: Piercing Dash is the Dagger's signature; on heavier chassis its guaranteed crit and full
   * armor ignore one-shot Tier I hostiles (core_mechanics.md Section 7.2).
   */
  requiredFormId?: string;
}

/**
 * A Routine binds one Trigger and one Action at a numeric priority (1 = highest).
 */
export interface GambitRoutine {
  priority: number;
  trigger: Trigger | null;
  action: Action | null;
}
