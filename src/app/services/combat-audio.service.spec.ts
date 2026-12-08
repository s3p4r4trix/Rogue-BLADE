import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CombatEvent } from '../models/combat-model';
import { CombatAudioService, mapCombatEventToSfx } from './combat-audio.service';
import { PlayerStore } from './player.store';

describe('CombatAudioService', () => {
  let audioService: CombatAudioService;
  let playerStore: InstanceType<typeof PlayerStore>;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    playerStore = TestBed.inject(PlayerStore);
    playerStore.resetProgress();
    audioService = TestBed.inject(CombatAudioService);
    audioService.resetSession();
  });

  it('maps combat events deterministically to the 7 core procedural SFX cues', () => {
    expect(
      mapCombatEventToSfx({
        seq: 1,
        type: 'HIT',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        damageType: 'SLASHING',
        totalDamage: 20,
        isCrit: false,
        isKineticRam: false,
        shieldAbsorbed: false,
        shieldBroke: false,
        targetType: 'ENEMY'
      })
    ).toBe('slash');

    expect(
      mapCombatEventToSfx({
        seq: 2,
        type: 'HIT',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        damageType: 'KINETIC',
        totalDamage: 45,
        isCrit: false,
        isKineticRam: true,
        shieldAbsorbed: false,
        shieldBroke: false,
        targetType: 'ENEMY'
      })
    ).toBe('kineticThud');

    expect(
      mapCombatEventToSfx({
        seq: 3,
        type: 'HIT',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        damageType: 'ENERGY',
        totalDamage: 30,
        isCrit: false,
        isKineticRam: false,
        shieldAbsorbed: true,
        shieldBroke: false,
        targetType: 'PLAYER'
      })
    ).toBe('shieldDeflect');

    expect(
      mapCombatEventToSfx({
        seq: 4,
        type: 'SHIELD_BREAK',
        entityId: 'e1',
        x: 0,
        y: 0,
        z: 0,
        radius: 15
      })
    ).toBe('shieldBreak');

    expect(
      mapCombatEventToSfx({ seq: 5, type: 'PROJECTILE_FIRED', x: 0, y: 0, damageType: 'ENERGY' })
    ).toBe('laserShot');

    expect(
      mapCombatEventToSfx({ seq: 6, type: 'EMP_PULSE', x: 0, y: 0, maxRadius: 150 })
    ).toBe('empPulse');

    expect(
      mapCombatEventToSfx({ seq: 7, type: 'WAVE_CLEARED', clearedWave: 1, totalWaves: 2 })
    ).toBe('waveClear');
  });

  it('respects PlayerStore mute/volume settings and throttles rapid swarm bursts cleanly', () => {
    const events: CombatEvent[] = [
      { seq: 1, type: 'PROJECTILE_FIRED', x: 100, y: 100, damageType: 'ENERGY' },
      { seq: 2, type: 'PROJECTILE_FIRED', x: 120, y: 100, damageType: 'ENERGY' },
      { seq: 3, type: 'EMP_PULSE', x: 200, y: 200, maxRadius: 150 }
    ];

    // Second laserShot at same timestamp is throttled; EMP still plays
    const played = audioService.processEvents(events, 1000);
    expect(played).toEqual(['laserShot', 'empPulse']);

    // Muted blocks all playback
    playerStore.setAudioMuted(true);
    expect(
      audioService.processEvents(
        [{ seq: 4, type: 'WAVE_CLEARED', clearedWave: 1, totalWaves: 1 }],
        2000
      )
    ).toEqual([]);

    // Unmuted with zero volume also blocks playback
    playerStore.setAudioMuted(false);
    playerStore.setAudioVolume(0);
    expect(
      audioService.processEvents(
        [{ seq: 5, type: 'WAVE_CLEARED', clearedWave: 1, totalWaves: 1 }],
        3000
      )
    ).toEqual([]);
  });
});
