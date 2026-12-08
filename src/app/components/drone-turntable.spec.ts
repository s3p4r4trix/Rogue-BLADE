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
    expect(baseProfile.hullTier).toBe(1);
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
    expect(upgraded.hullTier).toBe(2);
    expect(upgraded.damageType).toBe('ENERGY');
    expect(upgraded.squadRole).toBe('MASTER');
    expect(upgraded.hasShieldCap).toBe(true);
  });
});
