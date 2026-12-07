import { describe, it, expect } from 'vitest';
import {
  AVAILABLE_TRIGGERS,
  AVAILABLE_ACTIONS,
  DEFAULT_SHURIKEN,
  HARDWARE_INVENTORY
} from '../data/hardware-inventory.data';
import { Shuriken } from '../models/hardware-model';
import { MissionContract } from '../models/mission-model';
import { resolveIncomingDamage } from '../utils/damage-math.utils';
import { CombatEntity } from '../models/combat-model';
import { ShurikenStatsService } from './shuriken-stats.service';

describe('ShurikenStatsService & DamageMath', () => {
  const service = new ShurikenStatsService();

  const createShuriken = (overrides: Partial<Shuriken> = {}): Shuriken => ({
    ...DEFAULT_SHURIKEN,
    id: 'shuriken-test',
    name: 'Test_Drone',
    ...overrides
  });

  /**
   * WHY: FormDesign multipliers (speedMult, weightMult on hull only, damageMult, armorMult, critChanceMult)
   * distinguish chassis archetypes. Workshop and CombatArena must apply the exact same formula.
   */
  it('should apply FormDesign multipliers, hull-only weightMult, and blade critMultiplier', () => {
    const sphere = HARDWARE_INVENTORY.formDesigns.find((f) => f.id === 'form-sphere')!;
    const hammer = HARDWARE_INVENTORY.blades.find((b) => b.id === 'blade-hammer')!;
    const durasteel = HARDWARE_INVENTORY.hulls.find((h) => h.id === 'hull-durasteel')!;
    const shield = HARDWARE_INVENTORY.shields[0];

    const shuriken = createShuriken({
      formDesign: sphere,
      blade: hammer,
      hull: durasteel,
      shield
    });

    const stats = service.calculateStats(shuriken);

    // Sphere: speedMult 0.7, weightMult 1.5, damageMult 2.0, armorMult 1.7, critChanceMult 0.3
    // Drifter speed 230 * 0.7 = 161; Durasteel armor 25 * 1.7 = 42.5 -> 43
    expect(stats.topSpeed).toBe(161);
    expect(stats.armorValue).toBe(43);
    expect(stats.baseDamage).toBe(80); // Hammer 40 * 2.0
    expect(stats.critMultiplier).toBe(2.0);
    expect(stats.maxShields).toBe(150); // Durasteel 100 + Scrap-Capacitor 50
    expect(stats.isDeployable).toBe(true);

    // Weight: (Durasteel 60 * 1.5 = 90) + Drifter 10 + ScrapCell 15 + Atomic 5 + Prox 1 + Hammer 15 + Abacus 1 + Shield 10 = 147
    expect(stats.weight).toBe(147);
  });

  /**
   * WHY: Overweight builds (>= 1000 mass) reach zero acceleration in movement physics.
   * Validation must reject overweight builds before deployment to prevent immobile soft-locks.
   */
  it('should mark build non-deployable when weight exceeds 999 mass cap', () => {
    const sphere = HARDWARE_INVENTORY.formDesigns.find((f) => f.id === 'form-sphere')!; // 1.5x hull weight
    const neutronium = HARDWARE_INVENTORY.hulls.find((h) => h.id === 'hull-neutronium')!; // 300 * 1.5 = 450
    const heavy = createShuriken({ formDesign: sphere, hull: neutronium });
    expect(service.calculateStats(heavy).isDeployable).toBe(true);

    const overweight = createShuriken({
      formDesign: sphere,
      hull: { ...neutronium, weight: 700 }
    });
    const result = service.calculateStats(overweight);
    expect(result.weight).toBeGreaterThan(999);
    expect(result.isDeployable).toBe(false);
    expect(result.validationErrors.length).toBeGreaterThan(0);
  });

  /**
   * WHY: core_mechanics.md Section 5.2 clamps effectiveReactionTime at 0.15x baseReactionTime
   * so ultra-fast processors cannot reduce reaction time to zero or negative values.
   */
  it('should enforce 0.15x minimum floor on effectiveReactionTime', () => {
    const omni = HARDWARE_INVENTORY.processors.find((p) => p.id === 'proc-omni')!;
    const screamer = HARDWARE_INVENTORY.engines.find((e) => e.id === 'eng-screamer')!;
    const shuriken = createShuriken({ processor: omni, engine: screamer });

    const stats = service.calculateStats(shuriken);
    expect(stats.effectiveReactionTime).toBeGreaterThanOrEqual(omni.reactionTime * 0.15);
  });

  /**
   * WHY: Sensor-gated triggers must only deploy into combat when their matching sensor is equipped,
   * preventing players from bypassing Workshop sensor tradeoffs by editing hardware after programming Gambits.
   */
  it('should strip sensor-invalid Gambits when creating a player CombatEntity', () => {
    const shieldTrigger = AVAILABLE_TRIGGERS.find((t) => t.id === 'trig_enemy_shielded')!; // Requires EM Scanner
    const baseTrigger = AVAILABLE_TRIGGERS.find((t) => t.id === 'trig_target_acquired')!;
    const action = AVAILABLE_ACTIONS[0];

    const entity = service.createPlayerCombatEntity(
      createShuriken(),
      [
        { priority: 1, trigger: shieldTrigger, action },
        { priority: 2, trigger: baseTrigger, action }
      ],
      { x: 100, y: 700 }
    );

    expect(entity.gambits.length).toBe(1);
    expect(entity.gambits[0].trigger?.id).toBe('trig_target_acquired');
  });

  /**
   * WHY: Enemy templates must scale cleanly by Tier and successfulRuns while keeping each
   * Zenith archetype's armor/shield identity intact instead of flattening all enemies to one HP formula.
   */
  it('should scale enemy HP and shields by Tier and successfulRuns', () => {
    const mission: MissionContract = {
      id: 'm1',
      targetName: 'Test Target',
      description: 'Test',
      difficulty: 'Tier III (High)',
      durationSeconds: 120,
      expectedResistance: 'Shields',
      enemyTypeId: 'EMP_WARDEN',
      potentialLoot: { polymerMin: 10, polymerMax: 20, scrapMin: 10, scrapMax: 20, creditsBonus: 50 }
    };

    // EMP_WARDEN base: 150 HP, 300 Shields. Tier III: 2.4x. 10 runs -> runScale 1.2.
    const enemy = service.createEnemyCombatEntity(mission, 10, { x: 400, y: 100 });
    expect(enemy.stats.maxHp).toBe(Math.floor(150 * 2.4 * 1.2));
    expect(enemy.stats.maxShields).toBe(Math.floor(300 * 2.4 * 1.2));
    expect(enemy.stats.fireCooldownSeconds).toBe(0.7);
  });

  /**
   * WHY: Unified damage math must absorb damage with shields first (applying ENERGY_SHIELD multipliers),
   * carry unabsorbed overflow fraction into hull armor, and block all damage during Shield Flare immunity.
   */
  it('should resolve shield absorption, overflow into hull, and Shield Flare immunity', () => {
    const target: CombatEntity = service.createPlayerCombatEntity(createShuriken(), [], { x: 0, y: 0 });
    target.stats.shields = 10;
    target.stats.maxShields = 50;
    target.stats.hp = 100;
    target.stats.armorValue = 2;
    target.stats.evasionRate = 0;

    // 20 ENERGY damage: vs ENERGY_SHIELD = 2.0x -> 40 potential shield dmg.
    // 10 absorbed by shields -> 30/40 = 0.75 overflow ratio -> 15 gross remaining -> 15 * 1.0 - 2 = 13 hull dmg.
    const overflow = resolveIncomingDamage(target, 20, 'ENERGY', 0.99);
    expect(overflow.shieldDamage).toBe(10);
    expect(overflow.remainingShields).toBe(0);
    expect(overflow.hullDamage).toBe(13);
    expect(overflow.remainingHp).toBe(87);

    // Shield Flare immunity blocks everything
    const immuneTarget: CombatEntity = { ...target, damageImmunityTimer: 1.0 };
    const blocked = resolveIncomingDamage(immuneTarget, 500, 'ENERGY', 0.99);
    expect(blocked.blockedByImmunity).toBe(true);
    expect(blocked.totalDamage).toBe(0);
    expect(blocked.remainingHp).toBe(100);
  });

  /**
   * WHY: core_mechanics.md Sec 2.H & 5.2 specify that MASTER drones apply semiAI.reactionTimeMult,
   * linked SLAVE drones receive 0.85x latency reduction while Master is active, and fleet squadPower
   * averages across all unlocked drones.
   */
  it('should apply Master Semi-AI reactionTimeMult, Slave 0.85 latency mult, and fleet squadPower averaging', () => {
    const feral = HARDWARE_INVENTORY.semiAIs.find((a) => a.id === 'semi-feral')!;
    const soloWithChip = createShuriken({ id: 's-solo', semiAI: feral, coordinationMode: 'SOLO' });
    const master = createShuriken({ id: 's-master', semiAI: feral, coordinationMode: 'MASTER' });
    const slaveBase = createShuriken({ id: 's-slave', coordinationMode: 'SLAVE', masterId: 's-master' });
    const soloNoChip = createShuriken({ id: 's-plain', coordinationMode: 'SOLO' });

    const soloStats = service.calculateStats(soloWithChip);
    const plainStats = service.calculateStats(soloNoChip);
    const masterStats = service.calculateStats(master);
    const slaveLinkedStats = service.calculateStats(slaveBase, { fleet: [master, slaveBase] });
    const slaveUnlinkedStats = service.calculateStats(slaveBase, { fleet: [slaveBase] });

    // SOLO ignores semiAI.reactionTimeMult (only MASTER applies it), though semiAI.weight still counts
    expect(soloStats.weight).toBe(plainStats.weight + feral.weight);
    expect(masterStats.effectiveReactionTime).toBeCloseTo(
      soloStats.effectiveReactionTime * feral.reactionTimeMult,
      5
    );
    expect(slaveLinkedStats.effectiveReactionTime).toBeCloseTo(
      plainStats.effectiveReactionTime * 0.85,
      5
    );
    expect(slaveUnlinkedStats.effectiveReactionTime).toBeCloseTo(plainStats.effectiveReactionTime, 5);

    const slaveEntity = service.createPlayerCombatEntity(
      slaveBase,
      [],
      { x: 300, y: 720 },
      [master, slaveBase]
    );
    expect(slaveEntity.squadRole).toBe('SLAVE');
    expect(slaveEntity.masterId).toBe('s-master');
    expect(slaveEntity.stats.effectiveReactionTime).toBeCloseTo(
      plainStats.effectiveReactionTime * 0.85,
      5
    );
    expect(slaveEntity.stats.baseEffectiveReactionTime).toBeCloseTo(plainStats.effectiveReactionTime, 5);

    // Fleet squadPower averaging
    const heavyBlade = HARDWARE_INVENTORY.blades.find((b) => b.id === 'blade-energy')!;
    const heavyDrone = createShuriken({ id: 's-heavy', blade: heavyBlade });
    const expectedAvg =
      (service.calculateShurikenPower(plainStats ? soloNoChip : soloNoChip) +
        service.calculateShurikenPower(heavyDrone)) /
      2;
    expect(service.calculateFleetSquadPower([soloNoChip, heavyDrone])).toBeCloseTo(expectedAvg, 5);
    expect(service.calculateFleetSquadPower([])).toBe(100);
  });
});
