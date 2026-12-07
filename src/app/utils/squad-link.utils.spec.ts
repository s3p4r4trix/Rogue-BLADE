import { describe, expect, it } from 'vitest';
import { DEFAULT_SHURIKEN, HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { Shuriken } from '../models/hardware-model';
import { countLinkedSlaves, getBayNumber, getEligibleMasters } from './squad-link.utils';

function makeDrone(id: string, overrides: Partial<Shuriken> = {}): Shuriken {
  return {
    ...DEFAULT_SHURIKEN,
    id,
    name: id,
    stats: { ...DEFAULT_SHURIKEN.stats },
    ...overrides
  };
}

describe('squad-link.utils', () => {
  it('parses bay numbers from shuriken IDs and falls back to 1-based index', () => {
    expect(getBayNumber('shuriken-03', 0)).toBe(3);
    expect(getBayNumber('custom-drone', 2)).toBe(3);
  });

  it('excludes self and full masters while keeping the current master selectable', () => {
    const semiAI = HARDWARE_INVENTORY.semiAIs[0];
    const fullMaster = makeDrone('shuriken-01', { coordinationMode: 'MASTER', semiAI });
    const otherMaster = makeDrone('shuriken-02', { coordinationMode: 'MASTER', semiAI });
    const slaveA = makeDrone('shuriken-03', { coordinationMode: 'SLAVE', masterId: 'shuriken-01' });
    const slaveB = makeDrone('shuriken-04', { coordinationMode: 'SLAVE', masterId: 'shuriken-01' });
    const slaveC = makeDrone('shuriken-05', { coordinationMode: 'SLAVE', masterId: 'shuriken-01' });
    const slaveD = makeDrone('shuriken-06', { coordinationMode: 'SLAVE', masterId: 'shuriken-01' });
    const soloDrone = makeDrone('shuriken-07', { coordinationMode: 'SOLO' });

    const fleet = [fullMaster, otherMaster, slaveA, slaveB, slaveC, slaveD, soloDrone];

    expect(countLinkedSlaves(fleet, 'shuriken-01')).toBe(4);
    // Solo drone cannot join fullMaster (4/4), only otherMaster (0/4)
    expect(getEligibleMasters(fleet, 'shuriken-07').map((d) => d.id)).toEqual(['shuriken-02']);
    // Existing slaveA retains fullMaster as an eligible selection alongside otherMaster
    expect(getEligibleMasters(fleet, 'shuriken-03').map((d) => d.id)).toEqual([
      'shuriken-01',
      'shuriken-02'
    ]);
    // Self is never eligible
    expect(getEligibleMasters(fleet, 'shuriken-02').map((d) => d.id)).toEqual([]);
  });
});
