import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi } from 'vitest';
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
import { CollisionResolverService } from './collision-resolver.service';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { EnergyShieldService } from './energy-shield.service';
import { ShurikenStatsService, buildShurikenVisualProfile } from './shuriken-stats.service';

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

    // Sphere: speedMult 0.7, weightMult 1.5, damageMult 1.2, armorMult 1.7, critChanceMult 0.3
    // Drifter speed 340 * 0.7 = 238; Durasteel armor 25 * 1.7 = 42.5 -> 43
    expect(stats.topSpeed).toBe(238);
    expect(stats.armorValue).toBe(43);
    expect(stats.baseDamage).toBe(48); // Hammer 40 * 1.2
    expect(stats.critMultiplier).toBe(2.0);
    expect(stats.maxShields).toBe(50); // Scrap-Capacitor only; hulls grant no shields
    expect(stats.isDeployable).toBe(true);

    // Weight: (Durasteel 60 * 1.5 = 90) + Drifter 10 + ScrapCell 15 + Atomic 5 + Prox 1 + Hammer 15 + Abacus 1 + Shield 10 = 147
    expect(stats.weight).toBe(147);
  });

  /**
   * WHY: Some upgrades earn their slot through stats outside their own slot's main number
   * (core_mechanics.md Sec 1 and 2.I). The Hauler adds hull HP and armor, reactor heat moves
   * stealth, and the Omni-Node draws power. If the aggregation dropped any of these, the upgrade
   * would silently fall back to being dominated.
   */
  /**
   * WHY: Regression. Durasteel/Neutronium hulls used to carry shieldCapacity, so an empty Shield slot
   * still produced maxShields > 0, the SHIELD tag, the 3D bubble and arena shields.
   */
  it('grants no shields, shield flag, or combat shields when the Shield slot is empty', () => {
    for (const hull of HARDWARE_INVENTORY.hulls) {
      const shuriken = createShuriken({ hull, shield: null });
      expect(service.calculateStats(shuriken).maxShields, hull.id).toBe(0);
      expect(buildShurikenVisualProfile(shuriken).hasShieldCap, hull.id).toBe(false);
    }
  });

  it('grants shields and the shield flag only from an equipped generator', () => {
    const shield = HARDWARE_INVENTORY.shields[0];
    const shuriken = createShuriken({ shield });
    expect(service.calculateStats(shuriken).maxShields).toBe(shield.shieldCapacity);
    expect(buildShurikenVisualProfile(shuriken).hasShieldCap).toBe(true);
  });

  it('aggregates cross-slot bonuses from engine, reactor, and processor', () => {
    const find = <T extends { id: string }>(list: T[], id: string): T => list.find((part) => part.id === id)!;
    const hauler = find(HARDWARE_INVENTORY.engines, 'eng-hauler');
    const disc = find(HARDWARE_INVENTORY.formDesigns, 'form-disc');
    const fusion = find(HARDWARE_INVENTORY.reactors, 'react-fusion');
    const antimatter = find(HARDWARE_INVENTORY.reactors, 'react-antimatter');
    const omni = find(HARDWARE_INVENTORY.processors, 'proc-omni');

    // Starter: Drifter 10 stealth + Atomic -10 heat.
    expect(service.calculateStats(createShuriken()).stealthValue).toBe(0);
    expect(service.calculateStats(createShuriken({ reactor: fusion })).stealthValue).toBe(10);

    const tank = service.calculateStats(createShuriken({ engine: hauler, formDesign: disc }));
    expect(tank.maxHp).toBe(140); // Scrap-Metal 80 + 60
    expect(tank.armorValue).toBe(10); // (2 + 6) * 1.3 = 10.4 -> 10

    const loud = service.calculateStats(createShuriken({ reactor: antimatter, processor: omni }));
    expect(loud.stealthValue).toBe(-15); // Drifter 10 + Antimatter -25
    expect(loud.energyDrain).toBe(6); // Drifter 3 + Omni 3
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
   * WHY: The Workshop setting only matters if it reaches the combat entity the sensor reads; an
   * unset field must default to NEAREST so old saves fight exactly as before.
   */
  it('carries targetPriority onto the player CombatEntity and defaults to NEAREST', () => {
    const withPriority = service.createPlayerCombatEntity(createShuriken({ targetPriority: 'EMP_WARDEN' }), [], { x: 0, y: 0 });
    const withoutPriority = service.createPlayerCombatEntity(createShuriken(), [], { x: 0, y: 0 });
    expect(withPriority.targetPriority).toBe('EMP_WARDEN');
    expect(withoutPriority.targetPriority).toBe('NEAREST');
  });

  /**
   * WHY: Piercing Dash is locked to the Dagger chassis (core_mechanics.md Section 7.2). On Sphere +
   * Hammer its guaranteed crit and full armor ignore one-shot Tier I hostiles, so a dash rule on
   * any other chassis must be dropped before combat, and kept on a Dagger.
   */
  it('should run Piercing Dash only on the Dagger chassis', () => {
    const trigger = AVAILABLE_TRIGGERS.find((t) => t.id === 'trig_target_acquired')!;
    const dash = AVAILABLE_ACTIONS.find((a) => a.id === 'act_piercing_dash')!;
    const routines = [{ priority: 1, trigger, action: dash }];
    const sphere = HARDWARE_INVENTORY.formDesigns.find((f) => f.id === 'form-sphere')!;
    const dagger = HARDWARE_INVENTORY.formDesigns.find((f) => f.id === 'form-dagger')!;

    const onSphere = service.createPlayerCombatEntity(createShuriken({ formDesign: sphere }), routines, { x: 0, y: 0 });
    const onDagger = service.createPlayerCombatEntity(createShuriken({ formDesign: dagger }), routines, { x: 0, y: 0 });

    expect(onSphere.gambits).toEqual([]);
    expect(onDagger.gambits.map((g) => g.action?.id)).toEqual(['act_piercing_dash']);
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
      enemyTypeId: 'EMP_WARDEN'
    };

    // EMP_WARDEN base: 150 HP, 300 Shields. Tier III: 1.85x. 10 runs -> runScale 1.2.
    const enemy = service.createEnemyCombatEntity(mission, 10, { x: 400, y: 100 });
    expect(enemy.archetype).toBe('EMP_WARDEN');
    expect(enemy.stats.maxHp).toBe(Math.floor(150 * 1.85 * 1.2));
    expect(enemy.stats.maxShields).toBe(Math.floor(300 * 1.85 * 1.2));
    expect(enemy.stats.fireCooldownSeconds).toBe(0.7);
    expect(enemy.stats.leadAimRatio).toBe(0.55);
  });

  /**
   * WHY: All 4 Zenith templates must populate explicit archetype tags and tier-scaled leadAimRatio
   * (Tier I: 0.25, Tier II: 0.40, Tier III: 0.55, Tier IV: 0.70) for Archetype AI & ballistic lead-aim.
   */
  it('should assign archetype tags for all templates and leadAimRatio across Tiers I-IV', () => {
    const baseMission: MissionContract = {
      id: 'm-arch',
      targetName: 'Test',
      description: 'Test',
      difficulty: 'Tier I (Low)',
      durationSeconds: 60,
      expectedResistance: 'Balanced Defense',
      enemyTypeId: 'SCYTHE_DRONE'
    };

    expect(service.createEnemyCombatEntity(baseMission, 0, { x: 0, y: 0 }, 'SCYTHE_DRONE').archetype).toBe(
      'SCYTHE_DRONE'
    );
    expect(service.createEnemyCombatEntity(baseMission, 0, { x: 0, y: 0 }, 'GUARDIAN_UNIT').archetype).toBe(
      'GUARDIAN_UNIT'
    );
    expect(service.createEnemyCombatEntity(baseMission, 0, { x: 0, y: 0 }, 'PHALANX_TANK').archetype).toBe(
      'PHALANX_TANK'
    );
    expect(service.createEnemyCombatEntity(baseMission, 0, { x: 0, y: 0 }, 'EMP_WARDEN').archetype).toBe(
      'EMP_WARDEN'
    );

    expect(
      service.createEnemyCombatEntity({ ...baseMission, difficulty: 'Tier I (Low)' }, 0, { x: 0, y: 0 })
        .stats.leadAimRatio
    ).toBe(0.25);
    expect(
      service.createEnemyCombatEntity({ ...baseMission, difficulty: 'Tier II (Moderate)' }, 0, { x: 0, y: 0 })
        .stats.leadAimRatio
    ).toBe(0.4);
    expect(
      service.createEnemyCombatEntity({ ...baseMission, difficulty: 'Tier III (High)' }, 0, { x: 0, y: 0 })
        .stats.leadAimRatio
    ).toBe(0.55);
    expect(
      service.createEnemyCombatEntity({ ...baseMission, difficulty: 'Tier IV (Extreme)' }, 0, { x: 0, y: 0 })
        .stats.leadAimRatio
    ).toBe(0.7);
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
    // 10 absorbed by shields -> 30/40 = 0.75 overflow ratio -> 15 gross remaining.
    // Armor ratio: 2 / (2 + 25) = 0.074 -> 15 * 0.926 = 13.9 -> 14 hull dmg.
    const overflow = resolveIncomingDamage(target, 20, 'ENERGY', 0.99);
    expect(overflow.shieldDamage).toBe(10);
    expect(overflow.remainingShields).toBe(0);
    expect(overflow.hullDamage).toBe(14);
    expect(overflow.remainingHp).toBe(86);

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

  /**
   * WHY: Guardian Semi-AI (0.90x reactionTimeMult, weight 1, iffAccuracy 95), exact 0.15x reaction floor
   * clamping, inactive-Master opt-out, role fallbacks, and Radar Array gating must hold across deployment.
   */
  it('should enforce Guardian Semi-AI, 0.15x clamp, inactive-Master fallbacks, and Radar Array gating', () => {
    const guardian = HARDWARE_INVENTORY.semiAIs.find((a) => a.id === 'semi-guardian')!;
    const feral = HARDWARE_INVENTORY.semiAIs.find((a) => a.id === 'semi-feral')!;
    const omni = HARDWARE_INVENTORY.processors.find((p) => p.id === 'proc-omni')!;
    const screamer = HARDWARE_INVENTORY.engines.find((e) => e.id === 'eng-screamer')!;
    const radar = HARDWARE_INVENTORY.sensors.find((s) => s.id === 'sens-radar')!;
    const proximity = HARDWARE_INVENTORY.sensors.find((s) => s.id === 'sens-proximity')!;

    const soloGuardian = createShuriken({ id: 'g-solo', semiAI: guardian, coordinationMode: 'SOLO' });
    const masterGuardian = createShuriken({ id: 'g-master', semiAI: guardian, coordinationMode: 'MASTER' });
    expect(service.calculateStats(masterGuardian).effectiveReactionTime).toBeCloseTo(
      service.calculateStats(soloGuardian).effectiveReactionTime * 0.9,
      5
    );

    // Force raw reactionTime below 0.15 * baseReactionTime using Omni-Node + Screamer + Feral + Slave 0.85x
    const fastMaster = createShuriken({
      id: 'fast-master',
      processor: omni,
      engine: screamer,
      semiAI: feral,
      coordinationMode: 'MASTER'
    });
    const fastSlave = createShuriken({
      id: 'fast-slave',
      processor: omni,
      engine: screamer,
      coordinationMode: 'SLAVE',
      masterId: 'fast-master'
    });
    expect(service.calculateStats(fastMaster).effectiveReactionTime).toBeCloseTo(0.15 * omni.reactionTime, 6);
    expect(
      service.calculateStats(fastSlave, { fleet: [fastMaster, fastSlave] }).effectiveReactionTime
    ).toBeCloseTo(0.15 * omni.reactionTime, 6);

    // Inactive Master cases: explicit hasActiveMaster: false, or Master with semiAI: null / SOLO mode
    const plainSlave = createShuriken({ id: 's-slave', coordinationMode: 'SLAVE', masterId: 'm-1' });
    const plainExpected = service.calculateStats(createShuriken({ id: 's-ref', coordinationMode: 'SOLO' })).effectiveReactionTime;
    expect(
      service.calculateStats(plainSlave, { fleet: [masterGuardian, plainSlave], hasActiveMaster: false })
        .effectiveReactionTime
    ).toBeCloseTo(plainExpected, 5);

    const noChipMaster = createShuriken({ id: 'm-1', semiAI: null, coordinationMode: 'MASTER' });
    const soloModeMaster = createShuriken({ id: 'm-1', semiAI: feral, coordinationMode: 'SOLO' });
    expect(service.calculateStats(plainSlave, { fleet: [noChipMaster, plainSlave] }).effectiveReactionTime).toBeCloseTo(
      plainExpected,
      5
    );
    expect(service.calculateStats(plainSlave, { fleet: [soloModeMaster, plainSlave] }).effectiveReactionTime).toBeCloseTo(
      plainExpected,
      5
    );

    // createPlayerCombatEntity role fallbacks
    const degradedMaster = service.createPlayerCombatEntity(noChipMaster, [], { x: 100, y: 700 }, [noChipMaster]);
    expect(degradedMaster.squadRole).toBe('SOLO');
    expect(degradedMaster.iffAccuracy).toBeUndefined();

    const orphanSlave = service.createPlayerCombatEntity(plainSlave, [], { x: 200, y: 700 }, [plainSlave]);
    expect(orphanSlave.squadRole).toBe('SOLO');
    expect(orphanSlave.masterId).toBeUndefined();
    expect(orphanSlave.stats.effectiveReactionTime).toBeCloseTo(plainExpected, 5);

    // Radar Array gating on trig_ally_critical at deployment
    const allyRoutine = [
      {
        priority: 1,
        trigger: AVAILABLE_TRIGGERS.find((t) => t.id === 'trig_ally_critical')!,
        action: AVAILABLE_ACTIONS.find((a) => a.id === 'act_hit_and_run')!
      }
    ];
    const withoutRadar = service.createPlayerCombatEntity(
      createShuriken({ id: 'no-radar', sensor: proximity }),
      allyRoutine,
      { x: 100, y: 700 }
    );
    const withRadar = service.createPlayerCombatEntity(
      createShuriken({ id: 'with-radar', sensor: radar }),
      allyRoutine,
      { x: 100, y: 700 }
    );
    expect(withoutRadar.gambits).toHaveLength(0);
    expect(withRadar.gambits).toHaveLength(1);
    expect(withRadar.gambits[0].trigger?.id).toBe('trig_ally_critical');
  });

  /**
   * WHY: Starter Atomic Reactor (4/s) must sustain Drifter flight (3/s) at +1 EU/s net,
   * while Vibro/Energy Blades move energy cost to per-hit strikes with a 0.5x unpowered fallback.
   */
  it('should sustain starter flight net-positively and apply per-hit blade cost with 0.5x unpowered fallback', () => {
    const starter = createShuriken();
    const starterStats = service.calculateStats(starter);
    expect(starterStats.energyRegen).toBe(4);
    expect(starterStats.energyDrain).toBe(3);
    expect(starterStats.bladeEnergyCost).toBe(0);

    const energyBlade = HARDWARE_INVENTORY.blades.find((b) => b.id === 'blade-energy')!;
    const plasmaStats = service.calculateStats(createShuriken({ blade: energyBlade }));
    expect(plasmaStats.energyDrain).toBe(3);
    expect(plasmaStats.bladeEnergyCost).toBe(15);

    const energyService = TestBed.inject(EnergyShieldService);
    const collisionResolver = TestBed.inject(CollisionResolverService);

    // Moving starter drone gains net +1 EU/s
    const flyingStarter = service.createPlayerCombatEntity(starter, [], { x: 400, y: 700 });
    const afterFlight = energyService.processEnergyAndTimers(
      { ...flyingStarter, velocity: { x: 200, y: 0 }, stats: { ...flyingStarter.stats, energy: 50 } },
      1.0
    );
    expect(afterFlight.stats.energy).toBeCloseTo(51, 5);

    // Powered strike (energy 20 >= 15): full 100 damage and deducts 15 -> 5 EU
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const plasmaDrone = service.createPlayerCombatEntity(
      createShuriken({ blade: energyBlade }),
      [],
      { x: 400, y: 400 }
    );
    const target: CombatEntity = {
      ...plasmaDrone,
      id: 'enemy-1',
      type: 'ENEMY',
      position: { x: 410, y: 400 },
      stats: { ...plasmaDrone.stats, hp: 500, maxHp: 500, shields: 0, maxShields: 0, armorValue: 0, evasionRate: 0 }
    };
    const poweredAttacker: CombatEntity = {
      ...plasmaDrone,
      state: 'STRIKING',
      targetId: 'enemy-1',
      velocity: { x: 200, y: 0 },
      stats: { ...plasmaDrone.stats, energy: 20, baseDamage: 100, damageType: 'ENERGY' }
    };
    const poweredStrike = collisionResolver.resolveStrikes([poweredAttacker, target], [poweredAttacker, target]);
    expect(poweredStrike[0].stats.energy).toBe(5);
    expect(poweredStrike[1].stats.hp).toBe(400);

    // Unpowered glancing blow (energy 10 < 15): 50% damage, 0 EU spent, no reboot
    const lowAttacker: CombatEntity = {
      ...plasmaDrone,
      state: 'PURSUING',
      velocity: { x: 50, y: 0 },
      stats: { ...plasmaDrone.stats, energy: 10, baseDamage: 100, damageType: 'ENERGY' }
    };
    const lowTarget: CombatEntity = { ...target, position: { x: 405, y: 400 } };
    const unpoweredGlance = collisionResolver.resolvePhysicalCollisions(
      [lowAttacker, lowTarget],
      [lowAttacker, lowTarget]
    );
    expect(unpoweredGlance[0].stats.energy).toBe(10);
    expect(unpoweredGlance[0].state).not.toBe('REBOOTING');
    expect(unpoweredGlance[1].stats.hp).toBe(450);
  });

  /**
   * WHY: Sudden-Death Overdrive replaces abrupt 60s cancels: at t >= durationSeconds,
   * damage escalates +25% every 10s, shield regen stops, and combat continues until resolution.
   */
  it('should escalate Sudden-Death Overdrive damage, disable shield regen, and never abruptly cancel', () => {
    TestBed.resetTestingModule();
    const combatStore = TestBed.inject(CombatStore);
    const energyService = TestBed.inject(EnergyShieldService);
    const collisionResolver = TestBed.inject(CollisionResolverService);
    const combatEngine = TestBed.inject(CombatEngineService);

    const mission: MissionContract = {
      id: 'm-overdrive',
      targetName: 'Overdrive Test',
      description: 'Test',
      difficulty: 'Tier I (Low)',
      durationSeconds: 60,
      expectedResistance: 'Balanced Defense',
      enemyTypeId: 'SCYTHE_DRONE'
    };
    const drone = service.createPlayerCombatEntity(createShuriken(), [], { x: 400, y: 700 });
    combatEngine.initializeEncounter([drone], mission, 0, [], [['SCYTHE_DRONE']]);

    expect(combatStore.isOverdriveActive()).toBe(false);
    expect(combatStore.overdriveDamageMult()).toBe(1);
    expect(combatStore.secondsUntilOverdrive()).toBe(60);

    // Advance to 60s -> Step 1 (1.25x DMG, shield regen offline, battle still running)
    combatEngine.updateTick(60);
    expect(combatStore.isOverdriveActive()).toBe(true);
    expect(combatStore.overdriveStep()).toBe(1);
    expect(combatStore.overdriveDamageMult()).toBe(1.25);
    expect(combatStore.isFinished()).toBe(false);
    expect(combatStore.logs().some((l) => l.includes('SUDDEN-DEATH OVERDRIVE ENGAGED'))).toBe(true);

    // Shield regen must stay off during Overdrive
    const shieldedDrone: CombatEntity = {
      ...drone,
      stats: {
        ...drone.stats,
        shields: 10,
        maxShields: 50,
        shieldRegenRate: 10,
        shieldEnergyCostPerRegen: 1,
        energy: 100
      }
    };
    const afterRegenTick = energyService.processEnergyAndTimers(shieldedDrone, 1.0);
    expect(afterRegenTick.stats.shields).toBe(10);

    // Strike damage scales by 1.25x during Step 1 Overdrive
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const target: CombatEntity = {
      ...drone,
      id: 'enemy-od',
      type: 'ENEMY',
      position: { x: 410, y: 400 },
      stats: { ...drone.stats, hp: 500, maxHp: 500, shields: 0, maxShields: 0, armorValue: 0, evasionRate: 0 }
    };
    const striker: CombatEntity = {
      ...drone,
      position: { x: 400, y: 400 },
      state: 'STRIKING',
      targetId: 'enemy-od',
      stats: { ...drone.stats, baseDamage: 100, damageType: 'ENERGY', bladeEnergyCost: 0 }
    };
    const odStrike = collisionResolver.resolveStrikes([striker, target], [striker, target]);
    expect(odStrike[1].stats.hp).toBe(375);

    // Advance +10s to 70s -> Step 2 (1.50x DMG)
    combatStore.setDeltaTime(10);
    expect(combatStore.overdriveStep()).toBe(2);
    expect(combatStore.overdriveDamageMult()).toBe(1.5);
  });

  /**
   * WHY: Dagger chassis owns high-speed crit + 50% crit armor pierce, while Piercing Dash
   * must pass cleanly through targets without bouncing, guarantee a crit, and ignore 100% of armor.
   */
  it('applies Dagger crit armor pierce and Piercing Dash pass-through', () => {
    const collisionResolver = TestBed.inject(CollisionResolverService);
    const dagger = HARDWARE_INVENTORY.formDesigns.find((f) => f.id === 'form-dagger')!;
    const stats = service.calculateStats(createShuriken({ formDesign: dagger }));
    expect(stats.critArmorPenetration).toBe(0.5);
    expect(stats.critChance).toBeCloseTo(0.1, 5);

    const drone = service.createPlayerCombatEntity(createShuriken({ formDesign: dagger }), [], { x: 400, y: 400 });
    const armoredEnemy: CombatEntity = {
      ...drone,
      id: 'enemy-armored',
      type: 'ENEMY',
      position: { x: 410, y: 400 },
      stats: {
        ...drone.stats,
        hp: 200,
        maxHp: 200,
        shields: 0,
        maxShields: 0,
        armorValue: 20,
        armorType: 'UNARMORED',
        evasionRate: 0
      }
    };

    // 50% crit armor pierce: effective armor 10 -> reduction 10 / 35 = 0.286 -> 100 * 0.714 = 71 DMG
    const halfPierce = resolveIncomingDamage(armoredEnemy, 100, 'ENERGY', 0.99, 0.5);
    expect(halfPierce.hullDamage).toBe(71);

    // Piercing Dash: guaranteed crit (even with random=0.99), 100% armor ignore, no bounce into ORBITING
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const dashAttacker: CombatEntity = {
      ...drone,
      position: { x: 400, y: 400 },
      velocity: { x: 450, y: 0 },
      state: 'STRIKING',
      targetId: 'enemy-armored',
      activeGambit: { actionId: 'act_piercing_dash', remainingDuration: 0.8 },
      stats: {
        ...drone.stats,
        baseDamage: 40,
        damageType: 'ENERGY',
        critChance: 0.05,
        critMultiplier: 1.5,
        bladeEnergyCost: 0
      }
    };

    const resolved = collisionResolver.resolveStrikes(
      [dashAttacker, armoredEnemy],
      [dashAttacker, armoredEnemy]
    );
    // 40 * 1.5 (crit) = 60, 100% armor ignored -> 60 hull damage -> 200 - 60 = 140 HP
    expect(resolved[1].stats.hp).toBe(140);
    // Pass-through keeps forward velocity and PURSUING state instead of deflecting into ORBITING
    expect(resolved[0].state).toBe('PURSUING');
    expect(resolved[0].velocity).toEqual({ x: 450, y: 0 });
    expect(resolved[0].strikeCooldown).toBeGreaterThan(0);
  });

  /**
   * WHY: core_mechanics.md 6.8.3. A drone enters the arena with its stored hull HP (not full), and a
   * save without stored HP still starts full.
   */
  it('should start a combat entity at stored hull HP and default to a full hull', () => {
    const damaged = service.createPlayerCombatEntity(createShuriken({ hp: 31.5 }), [], { x: 0, y: 0 });
    const untouched = service.createPlayerCombatEntity(createShuriken(), [], { x: 0, y: 0 });

    expect(damaged.stats.hp).toBe(31.5);
    expect(damaged.stats.maxHp).toBe(untouched.stats.maxHp);
    expect(untouched.stats.hp).toBe(untouched.stats.maxHp);
  });
});
