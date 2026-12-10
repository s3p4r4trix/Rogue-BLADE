import { createCombatIdToken } from '../utils/combat-id.utils';
import { Injectable } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { PART_VISUALS } from '../constants/arena-3d-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { CombatEntity, DamageType, EnemyArchetype, SquadRole, Vector2D } from '../models/combat-model';
import { GambitRoutine } from '../models/gambit-model';
import { Shuriken } from '../models/hardware-model';
import { MissionContract } from '../models/mission-model';
import { UnitVisualProfile } from '../models/visual-rig-model';
import { createEmptyDroneTelemetry } from '../utils/combat-telemetry.utils';
import { computeMaxHullHp, resolveHullHp } from '../utils/drone-hull.utils';
import { SQUAD_RENDER_CONFIG } from '../utils/squad-display.utils';

/**
 * Maps a Workshop Shuriken loadout to the pure 3D UnitVisualProfile consumed by both
 * ThreeArenaRendererService and DroneTurntableComponent so visuals stay identical.
 */
export function buildShurikenVisualProfile(
  shuriken: Shuriken,
  roleOverride?: SquadRole
): UnitVisualProfile {
  const effectiveRole = roleOverride ?? shuriken.coordinationMode ?? 'SOLO';
  const roleColor =
    effectiveRole === 'MASTER'
      ? SQUAD_RENDER_CONFIG.masterColor
      : effectiveRole === 'SLAVE'
        ? SQUAD_RENDER_CONFIG.slaveColor
        : SQUAD_RENDER_CONFIG.soloColor;

  return {
    entityType: 'PLAYER',
    formShape: shuriken.formDesign?.shape ?? 'shuriken',
    hullFinish: shuriken.hull
      ? (PART_VISUALS.HULL_FINISH_BY_PART_ID[shuriken.hull.id] ?? PART_VISUALS.DEFAULT_HULL_FINISH)
      : PART_VISUALS.DEFAULT_HULL_FINISH,
    damageType: shuriken.blade?.damageType ?? 'SLASHING',
    bladeGlow: shuriken.blade ? !PART_VISUALS.NON_GLOWING_BLADE_IDS.includes(shuriken.blade.id) : false,
    exhaust: shuriken.engine
      ? (PART_VISUALS.EXHAUST_BY_ENGINE_ID[shuriken.engine.id] ?? PART_VISUALS.DEFAULT_EXHAUST)
      : PART_VISUALS.DEFAULT_EXHAUST,
    squadRole: effectiveRole,
    hasShieldCap: (shuriken.shield?.shieldCapacity ?? 0) > 0,
    radius: 12,
    baseColor: roleColor
  };
}

/**
 * Aggregated combat and telemetry stats computed from a Shuriken's hardware build.
 * Serves as the single source of truth for both Workshop UI and CombatArena spawning.
 */
export interface ComputedShurikenStats {
  maxHp: number;
  maxShields: number;
  shieldRegenRate: number;
  shieldEnergyCostPerRegen: number;
  armorValue: number;
  evasionRate: number;
  stealthValue: number;
  weight: number;
  topSpeed: number;
  acceleration: number;
  maxEnergy: number;
  energyRegen: number;
  energyDrain: number;
  bladeEnergyCost: number;
  baseDamage: number;
  damageType: DamageType;
  critChance: number;
  critMultiplier: number;
  critArmorPenetration: number;
  sensorRange: number;
  canBypassObstacleLOS: boolean;
  routineCapacity: number;
  effectiveReactionTime: number;
  isDeployable: boolean;
  validationErrors: string[];
}

/**
 * Single source of truth for Shuriken stat aggregation and CombatEntity creation.
 * Eliminates formula divergence between HardwareWorkshop telemetry and CombatArena spawns.
 */
@Injectable({ providedIn: 'root' })
export class ShurikenStatsService {
  /**
   * Computes final Shuriken attributes from all equipped components, FormDesign multipliers,
   * Semi-AI processor synergy, and active Master-to-Slave latency reduction.
   * Implements core_mechanics.md Sections 1, 2, 3, 5.2, and 5.4.
   */
  public calculateStats(
    shuriken: Shuriken,
    options?: { hasActiveMaster?: boolean; fleet?: Shuriken[] }
  ): ComputedShurikenStats {
    const form = shuriken.formDesign;
    const hull = shuriken.hull;
    const engine = shuriken.engine;
    const blade = shuriken.blade;
    const processor = shuriken.processor;
    const energyCell = shuriken.energyCell;
    const reactor = shuriken.reactor;
    const sensor = shuriken.sensor;
    const shield = shuriken.shield;
    const semiAI = shuriken.semiAI;

    const validationErrors: string[] = [];
    if (!engine) validationErrors.push('Missing Anti-Grav Engine.');
    if (!hull) validationErrors.push('Missing Hull Material.');
    if (!energyCell) validationErrors.push('Missing Energy Cell.');
    if (!reactor) validationErrors.push('Missing Reactor.');
    if (!sensor) validationErrors.push('Missing Sensor Array.');
    if (!blade) validationErrors.push('Missing Blade Profile.');
    if (!form) validationErrors.push('Missing Form Design.');
    if (!processor) validationErrors.push('Missing Processor.');

    // Formula (core_mechanics.md Sec 1): armored engine housing (Hauler) adds to the hull before the chassis armorMult.
    const maxHp = computeMaxHullHp(hull, engine);
    const armorValue = Math.round(
      ((hull?.armorValue || 0) + (engine?.armorBonus ?? 0)) * (form?.armorMult ?? 1.0)
    );
    const maxShields = shield?.shieldCapacity || 0;
    const shieldRegenRate = shield?.regenRate || 0;
    const shieldEnergyCostPerRegen = shield?.energyCostPerRegen || 0;

    const evasionRate = Math.min(COMBAT_CONFIG.PHYSICS.MAX_EVASION_CAP, engine?.evasionRate || 0);
    // Formula (core_mechanics.md Sec 1): a hot reactor's heat signature offsets engine stealth.
    const stealthValue = (engine?.stealthValue || 0) + (reactor?.stealthValue ?? 0);

    // Formula (core_mechanics.md Sec 1): (hullWeight * formDesignWeightMult) + sum(other weights)
    const hullWeight = (hull?.weight || 0) * (form?.weightMult ?? 1.0);
    const otherWeight =
      (engine?.weight || 0) +
      (energyCell?.weight || 0) +
      (reactor?.weight || 0) +
      (sensor?.weight || 0) +
      (blade?.weight || 0) +
      (form?.weight || 0) +
      (processor?.weight || 0) +
      (shield?.weight || 0) +
      (semiAI?.weight || 0);
    const weight = Math.round((hullWeight + otherWeight) * 10) / 10;

    if (weight > COMBAT_CONFIG.PHYSICS.MAX_DEPLOYABLE_WEIGHT) {
      validationErrors.push(
        `Weight ${weight} exceeds ${COMBAT_CONFIG.PHYSICS.MAX_DEPLOYABLE_WEIGHT} mass limit.`
      );
    }

    const topSpeed = Math.round((engine?.topSpeed || 0) * (form?.speedMult ?? 1.0));
    const acceleration = engine?.acceleration || 0;

    const maxEnergy = energyCell?.maxEnergy || 0;
    // Formula (core_mechanics.md Sec 1): processors add passive draw on top of the engine.
    const energyRegen = reactor?.energyRegen || 0;
    const energyDrain = (engine?.energyDrain || 0) + (processor?.energyDrain ?? 0);
    const bladeEnergyCost = blade?.energyDrain || 0;

    const baseDamage = Math.round((blade?.baseDamage || 0) * (form?.damageMult ?? 1.0));
    const damageType: DamageType = blade?.damageType || 'KINETIC';
    const critChance = Math.min(1.0, (blade?.critChance || 0) * (form?.critChanceMult ?? 1.0));
    const critMultiplier = blade?.critMultiplier || 1.5;

    const sensorRange = sensor?.range || COMBAT_CONFIG.RANGES.RADAR_RANGE;
    const canBypassObstacleLOS = sensor?.id === 'sens-terahertz';
    const routineCapacity = processor?.routineCapacity || 2;

    // Formula (core_mechanics.md Sec 2.H & 5.2): Master Semi-AI synergy & Slave 15% latency reduction
    const baseReaction = processor?.reactionTime || 0.2;
    const processorSpeed = processor?.processorSpeed || 5;
    const reactionMultiplier =
      (1.0 + weight / 250 - acceleration / 1000) / (1.0 + processorSpeed / 20);
    const semiAiMultiplier =
      shuriken.coordinationMode === 'MASTER' && semiAI ? semiAI.reactionTimeMult : 1.0;

    let hasActiveMaster = false;
    if (shuriken.coordinationMode === 'SLAVE') {
      if (options?.hasActiveMaster !== undefined) {
        hasActiveMaster = options.hasActiveMaster;
      } else if (options?.fleet) {
        hasActiveMaster =
          !!shuriken.masterId &&
          options.fleet.some(
            (candidate) =>
              candidate.id === shuriken.masterId &&
              candidate.coordinationMode === 'MASTER' &&
              candidate.semiAI !== null
          );
      } else {
        hasActiveMaster = !!shuriken.masterId;
      }
    }

    const slaveLatencyMult = hasActiveMaster ? COMBAT_CONFIG.SWARM.SLAVE_LATENCY_MULT : 1.0;
    const effectiveReactionTime = Math.max(
      baseReaction * COMBAT_CONFIG.PHYSICS.MIN_REACTION_TIME_FLOOR,
      baseReaction * reactionMultiplier * semiAiMultiplier * slaveLatencyMult
    );

    return {
      maxHp,
      maxShields,
      shieldRegenRate,
      shieldEnergyCostPerRegen,
      armorValue,
      evasionRate,
      stealthValue,
      weight,
      topSpeed,
      acceleration,
      maxEnergy,
      energyRegen,
      energyDrain,
      bladeEnergyCost,
      baseDamage,
      damageType,
      critChance,
      critMultiplier,
      critArmorPenetration: form?.critArmorPenetration ?? 0,
      sensorRange,
      canBypassObstacleLOS,
      routineCapacity,
      effectiveReactionTime,
      isDeployable: validationErrors.length === 0,
      validationErrors
    };
  }

  /**
   * Filters a shuriken's routine list to complete, sensor-valid Gambits within processor capacity, sorted by priority.
   */
  public filterValidRoutines(shuriken: Shuriken, routines: GambitRoutine[]): GambitRoutine[] {
    const equippedSensorName = shuriken.sensor?.name;
    const capacity = shuriken.processor?.routineCapacity ?? 2;
    return [...routines]
      .sort((a, b) => a.priority - b.priority)
      .slice(0, capacity)
      .filter((routine) => {
        if (!routine.trigger || !routine.action) return false;
        if (routine.trigger.requiredSensor && routine.trigger.requiredSensor !== equippedSensorName) {
          return false;
        }
        // Chassis-bound actions (Piercing Dash) only run on their chassis (core_mechanics.md Section 7.2).
        if (routine.action.requiredFormId && routine.action.requiredFormId !== shuriken.formDesign?.id) {
          return false;
        }
        return true;
      });
  }

  /**
   * Calculates individual Shuriken power using core_mechanics.md Section 6.1.
   */
  public calculateShurikenPower(shuriken: Shuriken): number {
    const stats = this.calculateStats(shuriken);
    return stats.routineCapacity * 25 + stats.baseDamage * 15 + stats.maxHp * 0.5;
  }

  /**
   * Calculates fleet-wide average squadPower across all available shurikens (core_mechanics.md Section 6.1).
   */
  public calculateFleetSquadPower(shurikens: Shuriken[]): number {
    if (shurikens.length === 0) return 100;
    const totalPower = shurikens.reduce(
      (sum, shuriken) => sum + this.calculateShurikenPower(shuriken),
      0
    );
    return totalPower / shurikens.length;
  }

  /**
   * Builds a combat-ready player CombatEntity directly from Workshop hardware and valid Gambits.
   */
  public createPlayerCombatEntity(
    shuriken: Shuriken,
    routines: GambitRoutine[],
    spawnPosition: Vector2D,
    fleet?: Shuriken[]
  ): CombatEntity {
    let effectiveRole: SquadRole = 'SOLO';
    if (shuriken.coordinationMode === 'MASTER' && shuriken.semiAI) {
      effectiveRole = 'MASTER';
    } else if (shuriken.coordinationMode === 'SLAVE' && shuriken.masterId) {
      const hasValidMaster = fleet
        ? fleet.some(
            (candidate) =>
              candidate.id === shuriken.masterId &&
              candidate.coordinationMode === 'MASTER' &&
              candidate.semiAI !== null
          )
        : true;
      if (hasValidMaster) {
        effectiveRole = 'SLAVE';
      }
    }

    const computedStats = this.calculateStats(shuriken, { hasActiveMaster: effectiveRole === 'SLAVE' });
    const baseStats = this.calculateStats(shuriken, { hasActiveMaster: false });
    const validRoutines = this.filterValidRoutines(shuriken, routines);

    return {
      id: shuriken.id,
      name: shuriken.name,
      type: 'PLAYER',
      position: { ...spawnPosition },
      z: 25,
      velocity: { x: 0, y: 0 },
      rotation: -Math.PI / 2,
      stats: {
        hp: resolveHullHp(shuriken, computedStats.maxHp),
        maxHp: computedStats.maxHp,
        shields: computedStats.maxShields,
        maxShields: computedStats.maxShields,
        shieldRegenRate: computedStats.shieldRegenRate,
        shieldEnergyCostPerRegen: computedStats.shieldEnergyCostPerRegen,
        armorValue: computedStats.armorValue,
        armorType: (shuriken.hull?.tier || 1) >= 2 ? 'HEAVY_ARMOR' : 'UNARMORED',
        evasionRate: computedStats.evasionRate,
        stealthValue: computedStats.stealthValue,
        energy: computedStats.maxEnergy,
        maxEnergy: computedStats.maxEnergy,
        energyRegen: computedStats.energyRegen,
        energyDrain: computedStats.energyDrain,
        bladeEnergyCost: computedStats.bladeEnergyCost,
        speed: 0,
        maxSpeed: computedStats.topSpeed,
        acceleration: computedStats.acceleration,
        weight: computedStats.weight,
        baseDamage: computedStats.baseDamage,
        damageType: computedStats.damageType,
        critChance: computedStats.critChance,
        critMultiplier: computedStats.critMultiplier,
        critArmorPenetration: computedStats.critArmorPenetration,
        sensorRange: computedStats.sensorRange,
        canBypassObstacleLOS: computedStats.canBypassObstacleLOS,
        effectiveReactionTime: computedStats.effectiveReactionTime,
        baseEffectiveReactionTime: baseStats.effectiveReactionTime
      },
      state: 'PATROLLING',
      targetPriority: shuriken.targetPriority ?? 'NEAREST',
      squadRole: effectiveRole,
      masterId: effectiveRole === 'SLAVE' ? shuriken.masterId : undefined,
      iffAccuracy:
        effectiveRole === 'MASTER' && shuriken.semiAI ? shuriken.semiAI.iffAccuracy : undefined,
      chaosTimer: 0,
      iffGlitchTimer: 0,
      gambits: validRoutines,
      activeGambit: null,
      gambitCooldowns: {},
      gambitEvalTimer: computedStats.effectiveReactionTime,
      damageImmunityTimer: 0,
      evasionBonus: 0,
      postHitExtendedRetreat: false,
      radius: 12,
      color: '#06b6d4',
      visual: buildShurikenVisualProfile(shuriken, effectiveRole),
      stateTimer: 0,
      retaliationTimer: 0,
      hitFlash: 0,
      telemetry: createEmptyDroneTelemetry()
    };
  }

  /**
   * Builds a Tier-scaled enemy CombatEntity from ENEMY_TEMPLATES preserving archetype identity.
   */
  public createEnemyCombatEntity(
    mission: MissionContract,
    successfulRuns: number,
    spawnPosition: Vector2D,
    templateOverrideId?: string
  ): CombatEntity {
    const resolvedTypeId = templateOverrideId || mission.enemyTypeId;
    const archetype: EnemyArchetype = (
      resolvedTypeId in ENEMY_TEMPLATES ? resolvedTypeId : 'GUARDIAN_UNIT'
    ) as EnemyArchetype;
    const template = ENEMY_TEMPLATES[archetype];
    const tierConfig =
      COMBAT_CONFIG.TIER_SCALING[mission.difficulty] || COMBAT_CONFIG.TIER_SCALING['Tier I (Low)'];
    const runScale = Math.min(
      COMBAT_CONFIG.RUN_SCALE_MAX,
      1.0 + successfulRuns * COMBAT_CONFIG.RUN_SCALE_STEP
    );

    const scaledMaxHp = Math.floor(template.stats.maxHp * tierConfig.hpMult * runScale);
    const scaledMaxShields = Math.floor((template.stats.maxShields || 0) * tierConfig.shieldMult * runScale);

    return {
      id: `enemy-${createCombatIdToken()}`,
      name: template.name,
      type: 'ENEMY',
      position: { ...spawnPosition },
      z: 0,
      velocity: { x: 0, y: 0 },
      rotation: Math.PI / 2,
      stats: {
        hp: scaledMaxHp,
        maxHp: scaledMaxHp,
        shields: scaledMaxShields,
        maxShields: scaledMaxShields,
        armorValue: template.stats.armorValue,
        armorType: template.stats.armorType,
        evasionRate: template.stats.evasionRate,
        stealthValue: template.stats.stealthValue,
        energy: template.stats.energy,
        maxEnergy: template.stats.maxEnergy,
        energyRegen: template.stats.energyRegen,
        energyDrain: template.stats.energyDrain,
        speed: 0,
        maxSpeed: template.stats.maxSpeed,
        acceleration: template.stats.acceleration,
        weight: template.stats.weight,
        // Tier damage scaling (core_mechanics.md Section 6.3): higher tiers hit harder, not only faster.
        baseDamage: template.stats.baseDamage * tierConfig.damageMult,
        damageType: template.stats.damageType,
        critChance: template.stats.critChance,
        critMultiplier: template.stats.critMultiplier,
        sensorRange: template.stats.sensorRange,
        aoeRadius: template.stats.aoeRadius,
        pulseCooldownSeconds: template.stats.pulseCooldownSeconds,
        arcLashDamage:
          template.stats.arcLashDamage !== undefined
            ? template.stats.arcLashDamage * tierConfig.damageMult
            : undefined,
        fireCooldownSeconds: tierConfig.fireRateSeconds,
        leadAimRatio: tierConfig.leadAimRatio
      },
      state: 'PATROLLING',
      archetype,
      gambits: [],
      radius: template.radius,
      color: template.color,
      visual: {
        entityType: 'ENEMY',
        archetype,
        damageType: template.stats.damageType,
        hasShieldCap: scaledMaxShields > 0,
        radius: template.radius,
        baseColor: template.color
      },
      stateTimer: 0,
      retaliationTimer: 0,
      hitFlash: 0,
      telemetry: createEmptyDroneTelemetry()
    };
  }
}
