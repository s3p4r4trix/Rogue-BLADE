import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { HARDWARE_INVENTORY, createStarterShuriken } from '../data/hardware-inventory.data';
import { buildShurikenVisualProfile } from '../services/shuriken-stats.service';
import { DroneTurntableComponent } from './drone-turntable';

describe('DroneTurntableComponent', () => {
  it('mounts with graceful WebGL-absent fallback and transparent solid defaults, disposing cleanly', () => {
    const fixture = TestBed.createComponent(DroneTurntableComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.webglReady()).toBe(false);
    expect(fixture.componentInstance.transparent()).toBe(true);
    expect(fixture.componentInstance.mode()).toBe('solid');
    const fallback = fixture.nativeElement.querySelector('[data-testid="turntable-fallback"]') as HTMLElement;
    expect(fallback).not.toBeNull();
    expect(fallback.textContent).toContain('CHASSIS');
    expect(() => fixture.destroy()).not.toThrow();
  });

  it('derives distinct UnitVisualProfiles when swapping Form, Hull, Blade, Shield, or Role', () => {
    const starter = createStarterShuriken(1);
    const baseProfile = buildShurikenVisualProfile(starter);

    expect(baseProfile.formShape).toBe('shuriken');
    expect(baseProfile.hullFinish).toBe('scrap');
    expect(baseProfile.bladeGlow).toBe(false);
    expect(baseProfile.exhaust).toBe('standard');
    expect(baseProfile.damageType).toBe('SLASHING');
    expect(baseProfile.squadRole).toBe('SOLO');
    expect(baseProfile.hasShieldCap).toBe(false);

    const upgraded = buildShurikenVisualProfile({
      ...starter,
      formDesign: HARDWARE_INVENTORY.formDesigns[3], // Sphere
      hull: HARDWARE_INVENTORY.hulls[2], // Durasteel (tier 2)
      blade: HARDWARE_INVENTORY.blades[3], // Energy Blade
      shield: HARDWARE_INVENTORY.shields[0],
      coordinationMode: 'MASTER'
    });

    expect(upgraded.formShape).toBe('sphere');
    expect(upgraded.hullFinish).toBe('durasteel');
    expect(upgraded.bladeGlow).toBe(true);
    expect(upgraded.damageType).toBe('ENERGY');
    expect(upgraded.squadRole).toBe('MASTER');
    expect(upgraded.hasShieldCap).toBe(true);
  });

  /**
   * WHY: Scrap-Metal and Carbon-Composite share hull tier 1 and Sharpened Edge and Vibro-Blade
   * share SLASHING, so keying visuals on tier or damage type made swaps between them invisible.
   * Every hull and engine in the catalog must map to its own look, keyed by part id.
   */
  it('gives every catalog hull and engine its own visual, keyed by part id', () => {
    const starter = createStarterShuriken(1);
    const hullFinishes = HARDWARE_INVENTORY.hulls.map(
      (hull) => buildShurikenVisualProfile({ ...starter, hull }).hullFinish
    );
    expect(new Set(hullFinishes).size).toBe(HARDWARE_INVENTORY.hulls.length);

    const exhausts = HARDWARE_INVENTORY.engines.map(
      (engine) => buildShurikenVisualProfile({ ...starter, engine }).exhaust
    );
    expect(new Set(exhausts).size).toBe(HARDWARE_INVENTORY.engines.length);

    const vibro = HARDWARE_INVENTORY.blades.find((blade) => blade.id === 'blade-vibro')!;
    expect(buildShurikenVisualProfile({ ...starter, blade: vibro }).bladeGlow).toBe(true);
  });

  /**
   * WHY: Saves persist whole part objects and future drops may carry ids the visual map does
   * not know yet. An unknown or empty slot must fall back to a default look, never crash the rig.
   */
  it('falls back to default visuals for unknown part ids and empty slots', () => {
    const starter = createStarterShuriken(1);
    const profile = buildShurikenVisualProfile({
      ...starter,
      hull: starter.hull ? { ...starter.hull, id: 'hull-unknown-drop' } : null,
      engine: null,
      blade: null
    });
    expect(profile.hullFinish).toBe('scrap');
    expect(profile.exhaust).toBe('standard');
    expect(profile.bladeGlow).toBe(false);
  });
});
