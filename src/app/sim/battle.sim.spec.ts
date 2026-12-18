import { TestBed } from '@angular/core/testing';
import { describe, it } from 'vitest';
import { AVAILABLE_ACTIONS, AVAILABLE_TRIGGERS, DEFAULT_SHURIKEN, HARDWARE_INVENTORY, createDefaultRoutines } from '../data/hardware-inventory.data';
import { TARGET_PRIORITY_VALUES, TargetPriority, isTargetPriority } from '../models/combat-model';
import { GambitRoutine } from '../models/gambit-model';
import { Shuriken } from '../models/hardware-model';
import { MissionContract } from '../models/mission-model';
import { CombatEngineService } from '../services/combat-engine.service';
import { CombatStore } from '../services/combat-store';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WaveManagerService } from '../services/wave-manager.service';
import { generateArenaLayout } from '../utils/arena-layout.utils';
import {
  MISSION_TIERS,
  RESISTANCE_PROFILES,
  contractDurationSeconds,
  contractEnemyTypeId
} from '../utils/contract-generation.utils';

/**
 * Headless battle simulator. Run it with `npm run sim` (scripts/sim.mjs), never directly: the
 * script owns the protocol (fresh run, fights to settlement, at least 100 runs per cell) and
 * computes the Wilson intervals. This spec only plays fights and prints raw outcomes.
 *
 * WHY a spec: `CombatEngineService` needs an Angular injection context, and the Angular unit-test
 * builder compiles signals exactly as the app does. The `sim` target in angular.json runs only
 * `*.sim.spec.ts`; the default `test` target excludes them, so `npm run check` never runs a sim.
 */

type PartSlot = 'engine' | 'hull' | 'blade' | 'formDesign' | 'sensor' | 'energyCell' | 'reactor' | 'processor' | 'shield' | 'semiAI';

/** One drone in a simulated squad. Slots left out keep the starter part. */
interface SimDroneSpec {
  parts?: Partial<Record<PartSlot, string>>;
  /**
   * Squad link, as in the Workshop. A 'SLAVE' follows the first 'MASTER' in its squad (a squad
   * with a Follower and no Leader is rejected). Omitted means 'SOLO'. Leaders need a `semiAI` part.
   */
  role?: 'SOLO' | 'MASTER' | 'SLAVE';
  /** Target priority setting (core_mechanics.md Section 7.4). Omitted means 'NEAREST'. */
  targetPriority?: TargetPriority;
  /** 'default' (createDefaultRoutines), 'none', or ordered [triggerId, actionId] pairs. */
  gambits?: 'default' | 'none' | [string, string][];
}

interface SimBuildSpec {
  name: string;
  drones: SimDroneSpec[];
}

/** Config the runner passes through the SIM_CONFIG environment variable. */
interface SimConfig {
  builds: SimBuildSpec[];
  /** Board slots to fight: 0 = Tier I, 1 = Tier II, 2 = Tier III. */
  boardSlots: number[];
  runs: number;
  /** Seconds past the contract length before a fight counts as unsettled. */
  settleCapSeconds: number;
  tickSeconds: number;
  /** What-if part stat patches: slot -> part id -> field -> value. */
  overrides?: Partial<Record<PartSlot, Record<string, Record<string, number>>>>;
  whatIf?: SimWhatIf;
  /** Shifts the run index used for seeds, so a number tuned on offset 0 can be confirmed on unseen fights. */
  seedOffset?: number;
  /** Fraction of max hull every player drone starts with (core_mechanics 6.10.6: Elite and Boss nodes start near 0.6). Default 1. */
  startHull?: number;
  /** When true the spec only prints the SIMCATALOG line (no fights), for the search driver. */
  catalogOnly?: boolean;
}

/**
 * Prototype levers for balance what-ifs. Nothing here ships: each field patches runtime data
 * for one sim invocation so a candidate change can be measured before any production number moves.
 */
interface SimWhatIf {
  /** Replaces the whole wave plan, keyed by board difficulty then primary enemy template id. */
  wavePlans?: Record<string, Record<string, string[][]>>;
  /** Patches enemy template stats, keyed by archetype then stat field. */
  enemyStats?: Record<string, Record<string, number>>;
  /** Patches the damage effectiveness matrix: damage type -> armor type -> multiplier. */
  effectiveness?: Record<string, Record<string, number>>;
  /** Patches tier scaling: difficulty -> field -> value. */
  tierScaling?: Record<string, Record<string, number>>;
}

const PART_CATALOG: Record<PartSlot, { id: string }[]> = {
  engine: HARDWARE_INVENTORY.engines,
  hull: HARDWARE_INVENTORY.hulls,
  blade: HARDWARE_INVENTORY.blades,
  formDesign: HARDWARE_INVENTORY.formDesigns,
  sensor: HARDWARE_INVENTORY.sensors,
  energyCell: HARDWARE_INVENTORY.energyCells,
  reactor: HARDWARE_INVENTORY.reactors,
  processor: HARDWARE_INVENTORY.processors,
  shield: HARDWARE_INVENTORY.shields,
  semiAI: HARDWARE_INVENTORY.semiAIs
};

/** Finds a catalog entry or fails loudly, so a typo in a build file never silently runs the starter part. */
function findById<T extends { id: string }>(list: readonly T[], id: string, what: string): T {
  const found = list.find((entry) => entry.id === id);
  if (!found) throw new Error(`Unknown ${what} id "${id}"`);
  return found;
}

/** Builds a Shuriken from a spec. Each drone gets its own stats object so fights never share state. */
function buildShuriken(spec: SimDroneSpec, index: number, masterId: string | undefined): Shuriken {
  const allowedDroneKeys = ['parts', 'role', 'gambits', 'targetPriority'];
  for (const key of Object.keys(spec)) {
    // WHY: a misspelled key such as "targetPriorty" would silently run the default and print a normal-looking result.
    if (!allowedDroneKeys.includes(key)) throw new Error(`Unknown drone key "${key}". Allowed: ${allowedDroneKeys.join(', ')}`);
  }
  const drone = { ...DEFAULT_SHURIKEN, id: `sim-${index}`, name: `Sim ${index + 1}`, stats: { ...DEFAULT_SHURIKEN.stats } } as Shuriken;
  for (const [slot, partId] of Object.entries(spec.parts ?? {}) as [PartSlot, string][]) {
    if (!(slot in PART_CATALOG)) throw new Error(`Unknown slot "${slot}" in parts. Valid slots: ${Object.keys(PART_CATALOG).join(', ')}`);
    (drone as unknown as Record<string, unknown>)[slot] = findById(PART_CATALOG[slot], partId, slot);
  }
  if (spec.targetPriority !== undefined && !isTargetPriority(spec.targetPriority)) {
    throw new Error(`Unknown targetPriority "${spec.targetPriority}". Valid: ${TARGET_PRIORITY_VALUES.join(', ')}`);
  }
  drone.targetPriority = spec.targetPriority ?? 'NEAREST';
  drone.coordinationMode = spec.role ?? 'SOLO';
  if (spec.role === 'SLAVE') drone.masterId = masterId;
  return drone;
}

/**
 * Rejects build specs that would silently run a meaningless fight.
 * WHY: an empty squad never settles (no wipe check without players) and burns every run at the time cap,
 * and a Follower with no Leader would fight as an unlinked drone while the output claims a squad.
 */
function validateBuild(build: SimBuildSpec): void {
  if (!Array.isArray(build.drones) || build.drones.length === 0) {
    throw new Error(`Build "${build.name}" has no drones.`);
  }
  const masterCount = build.drones.filter((drone) => drone.role === 'MASTER').length;
  if (masterCount > 1) throw new Error(`Build "${build.name}" has ${masterCount} Leaders; a squad has at most one.`);
  if (build.drones.some((drone) => drone.role === 'SLAVE') && masterCount === 0) {
    throw new Error(`Build "${build.name}" has a Follower but no Leader.`);
  }
}

/** Resolves a drone's Gambit loadout. Default routines match a fresh save. */
function buildRoutines(spec: SimDroneSpec): GambitRoutine[] {
  const gambits = spec.gambits ?? 'default';
  if (gambits === 'default') return createDefaultRoutines();
  if (gambits === 'none') return [];
  return gambits.map(([triggerId, actionId], index) => ({
    priority: index + 1,
    trigger: findById(AVAILABLE_TRIGGERS, triggerId, 'trigger'),
    action: findById(AVAILABLE_ACTIONS, actionId, 'action')
  }));
}

/** Applies the what-if levers by patching shared runtime data and service instances for this process only. */
function applyWhatIf(whatIf: SimWhatIf | undefined, waves: WaveManagerService): void {
  if (!whatIf) return;
  const allowedWhatIfKeys = ['wavePlans', 'enemyStats', 'effectiveness', 'tierScaling'];
  for (const key of Object.keys(whatIf)) {
    // WHY: a typo or a removed lever (the old whatIf.targetPriority) must fail loudly, not run an unpatched baseline.
    if (!allowedWhatIfKeys.includes(key)) {
      throw new Error(`Unknown whatIf key "${key}". Allowed: ${allowedWhatIfKeys.join(', ')}. Target priority is now a per-drone field.`);
    }
  }
  for (const [archetype, patch] of Object.entries(whatIf.enemyStats ?? {})) {
    const template = ENEMY_TEMPLATES[archetype];
    if (!template) throw new Error(`whatIf.enemyStats: unknown archetype "${archetype}"`);
    for (const [field, value] of Object.entries(patch)) {
      if (!(field in template.stats)) throw new Error(`whatIf.enemyStats: ${archetype} has no stat "${field}"`);
      (template.stats as unknown as Record<string, number>)[field] = value;
    }
  }
  for (const [damageType, row] of Object.entries(whatIf.effectiveness ?? {})) {
    const matrixRow = COMBAT_CONFIG.EFFECTIVENESS_MATRIX[damageType];
    if (!matrixRow) throw new Error(`whatIf.effectiveness: unknown damage type "${damageType}"`);
    Object.assign(matrixRow, row);
  }
  for (const [difficulty, patch] of Object.entries(whatIf.tierScaling ?? {})) {
    const scaling = (COMBAT_CONFIG.TIER_SCALING as unknown as Record<string, Record<string, number>>)[difficulty];
    if (!scaling) throw new Error(`whatIf.tierScaling: unknown difficulty "${difficulty}"`);
    for (const field of Object.keys(patch)) {
      if (!(field in scaling)) throw new Error(`whatIf.tierScaling: no field "${field}"`);
    }
    Object.assign(scaling, patch);
  }
  if (whatIf.wavePlans) {
    const originalBuildWavePlan = waves.buildWavePlan.bind(waves);
    waves.buildWavePlan = (mission) =>
      whatIf.wavePlans?.[mission.difficulty]?.[mission.enemyTypeId] ?? originalBuildWavePlan(mission);
  }
}

describe('battle simulator', () => {
  it('plays every configured cell', { timeout: 6 * 60 * 60 * 1000 }, () => {
    const nodeProcess = (globalThis as unknown as {
      process: { env: Record<string, string | undefined>; stdout: { write(text: string): void } };
    }).process;
    const rawConfig = nodeProcess.env['SIM_CONFIG'];
    if (!rawConfig) throw new Error('SIM_CONFIG is missing. Run the simulator with `npm run sim`.');
    const config = JSON.parse(rawConfig) as SimConfig;

    if (config.catalogOnly) {
      // WHY: the search driver reads triggers, actions, sensors and processors from the engine's own data
      // instead of parsing TypeScript. Processor slot count is stored as routineCapacity.
      nodeProcess.stdout.write(
        'SIMCATALOG' +
          JSON.stringify({
            triggers: AVAILABLE_TRIGGERS.map((trigger) => ({ id: trigger.id, requiredSensor: trigger.requiredSensor })),
            actions: AVAILABLE_ACTIONS.map((action) => ({ id: action.id, requiredFormId: action.requiredFormId })),
            sensors: HARDWARE_INVENTORY.sensors.map((sensor) => ({ id: sensor.id, name: sensor.name })),
            processors: HARDWARE_INVENTORY.processors.map((processor) => ({ id: processor.id, slots: processor.routineCapacity }))
          }) +
          '\n'
      );
      return;
    }

    for (const [slot, patches] of Object.entries(config.overrides ?? {}) as [PartSlot, Record<string, Record<string, number>>][]) {
      if (!(slot in PART_CATALOG)) throw new Error(`Unknown slot "${slot}" in overrides. Valid slots: ${Object.keys(PART_CATALOG).join(', ')}`);
      for (const [partId, patch] of Object.entries(patches)) {
        const part = findById(PART_CATALOG[slot], partId, slot);
        for (const field of Object.keys(patch)) {
          // WHY: Object.assign would add a misspelled field as a new unused property and the run would
          // print an unmodified result under a what-if header.
          if (!(field in part)) throw new Error(`Part "${partId}" has no field "${field}". Fields: ${Object.keys(part).join(', ')}`);
        }
        Object.assign(part, patch);
      }
    }
    config.builds.forEach(validateBuild);

    TestBed.configureTestingModule({});
    const engine = TestBed.inject(CombatEngineService);
    const store = TestBed.inject(CombatStore);
    const stats = TestBed.inject(ShurikenStatsService);
    const waves = TestBed.inject(WaveManagerService);
    applyWhatIf(config.whatIf, waves);

    for (const build of config.builds) {
      for (const boardSlot of config.boardSlots) {
        const difficulty = MISSION_TIERS[boardSlot];
        const durationSeconds = contractDurationSeconds(difficulty);
        const runs: unknown[] = [];
        for (let run = 0; run < config.runs; run++) {
          // Stratified draw: run r fights profile r mod 4, so every cell has the board's exact enemy mix.
          const profile = RESISTANCE_PROFILES[run % RESISTANCE_PROFILES.length];
          const enemyTypeId = contractEnemyTypeId(difficulty, profile.type);
          const seedIndex = run + (config.seedOffset ?? 0);
          const arenaSeed = 1000 + seedIndex * 7919;
          // Same seed per run index across builds: loadouts face the same crit/evasion/jitter stream (common random numbers).
          const combatSeed = 5000 + seedIndex * 104729;
          const mission: MissionContract = {
            id: `sim-${boardSlot}-${run}`,
            targetName: 'Simulation',
            description: '',
            difficulty,
            durationSeconds,
            expectedResistance: profile.label,
            enemyTypeId,
            totalWaves: waves.getWaveCountForTier(difficulty)
          };
          const masterIndex = build.drones.findIndex((spec) => spec.role === 'MASTER');
          const squad = build.drones.map((spec, index) => buildShuriken(spec, index, masterIndex >= 0 ? `sim-${masterIndex}` : undefined));
          const startX = 400 - ((squad.length - 1) * 120) / 2;
          const startHull = config.startHull ?? 1;
          const players = squad.map((drone, index) => {
            const entity = stats.createPlayerCombatEntity(drone, buildRoutines(build.drones[index]), { x: startX + index * 120, y: 720 }, squad);
            // WHY: Elite and Boss nodes are fought from carried-over hull, not a fresh one (6.10.6), so the sim can start damaged.
            return startHull < 1
              ? { ...entity, stats: { ...entity.stats, hp: Math.max(1, Math.floor(entity.stats.maxHp * startHull)) } }
              : entity;
          });
          engine.initializeEncounter(players, mission, generateArenaLayout(arenaSeed).obstacles, undefined, combatSeed);

          let elapsed = 0;
          const timeLimit = durationSeconds + config.settleCapSeconds;
          while (!store.isFinished() && elapsed < timeLimit) {
            engine.updateTick(config.tickSeconds);
            elapsed += config.tickSeconds;
          }
          const drones = store.entities().filter((entity) => entity.type === 'PLAYER');
          runs.push({
            enemy: enemyTypeId,
            settled: store.isFinished(),
            win: store.isFinished() && store.success(),
            seconds: Math.round(elapsed * 10) / 10,
            wavesCleared: store.wavesCleared(),
            hullLost: drones.map((entity) => 1 - Math.max(0, entity.stats.hp) / entity.stats.maxHp),
            died: drones.map((entity) => entity.stats.hp <= 0)
          });
        }
        nodeProcess.stdout.write('SIMCELL' + JSON.stringify({ build: build.name, tier: difficulty, runs }) + '\n');
      }
    }
  });
});
