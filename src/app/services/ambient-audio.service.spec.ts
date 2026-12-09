import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AmbientAudioService, ambientBusGain, resolveAmbientLayer } from './ambient-audio.service';
import { AudioContextService } from './audio-context.service';
import {
  AMBIENT_ENABLED_STORAGE_KEY,
  AudioPreferencesStore,
  loadAmbientEnabled
} from './audio-preferences.store';
import { PlayerStore } from './player.store';

/** Minimal AudioParam stand-in that records the last glide target. */
function fakeParam() {
  return {
    value: 0,
    lastTarget: null as number | null,
    setValueAtTime(value: number) {
      this.value = value;
    },
    setTargetAtTime(target: number) {
      this.lastTarget = target;
    },
    cancelScheduledValues() {}
  };
}

/** Counts started and stopped sources so tests can see whether a layer is really running. */
function createFakeAudioContext() {
  const stats = { started: 0, stopped: 0, gains: [] as ReturnType<typeof fakeParam>[] };
  const node = () => ({ connect() {} });
  const source = () => ({
    ...node(),
    type: '',
    loop: false,
    buffer: null as unknown,
    frequency: fakeParam(),
    start() {
      stats.started++;
    },
    stop() {
      stats.stopped++;
    }
  });
  const context = {
    currentTime: 10,
    sampleRate: 8000,
    destination: node(),
    createOscillator: source,
    createBufferSource: source,
    createGain: () => {
      const gain = fakeParam();
      stats.gains.push(gain);
      return { ...node(), gain };
    },
    createBiquadFilter: () => ({ ...node(), type: '', frequency: fakeParam(), Q: fakeParam() })
  };
  return { context, stats };
}

describe('ambient mix helpers', () => {
  /**
   * WHY: The arena bed must play only while combat is on screen; every Substrata room shares
   * the workshop hum, including the mission board where the player picks a contract.
   */
  it('maps the strike report to the arena layer and every room to the workshop', () => {
    expect(resolveAmbientLayer('/strike-report')).toBe('arena');
    expect(resolveAmbientLayer('/strike-report?contract=3')).toBe('arena');
    for (const room of ['/hub', '/hardware', '/routine', '/genesis', '/liberation', '/settings', '/']) {
      expect(resolveAmbientLayer(room)).toBe('workshop');
    }
  });

  /**
   * WHY: Master mute is authoritative, the ambient toggle removes only this layer, and a hidden
   * tab must go silent so a backgrounded phone does not hum in a pocket.
   */
  it('returns zero gain whenever any silencing condition holds', () => {
    const audible = { ambientEnabled: true, muted: false, volume: 0.6, pageVisible: true };
    expect(ambientBusGain(audible)).toBeGreaterThan(0);
    expect(ambientBusGain({ ...audible, ambientEnabled: false })).toBe(0);
    expect(ambientBusGain({ ...audible, muted: true })).toBe(0);
    expect(ambientBusGain({ ...audible, pageVisible: false })).toBe(0);
    expect(ambientBusGain({ ...audible, volume: 0 })).toBe(0);
  });

  /**
   * WHY: Ambient must sit well under combat SFX at any setting, and a corrupted out-of-range
   * volume must not blow the bed up past full scale or flip it negative.
   */
  it('scales with volume, stays quiet, and clamps out-of-range volume', () => {
    const base = { ambientEnabled: true, muted: false, pageVisible: true };
    const full = ambientBusGain({ ...base, volume: 1 });
    expect(full).toBeLessThan(0.2);
    expect(ambientBusGain({ ...base, volume: 0.5 })).toBeCloseTo(full / 2);
    expect(ambientBusGain({ ...base, volume: 50 })).toBe(full);
    expect(ambientBusGain({ ...base, volume: -3 })).toBe(0);
  });
});

describe('AudioPreferencesStore persistence', () => {
  /**
   * WHY: The toggle lives outside the save schema; a missing or corrupted key must default to
   * ambient on, and only an explicit 'false' turns it off.
   */
  it('defaults to on unless the stored value is exactly false', () => {
    localStorage.removeItem(AMBIENT_ENABLED_STORAGE_KEY);
    expect(loadAmbientEnabled()).toBe(true);
    localStorage.setItem(AMBIENT_ENABLED_STORAGE_KEY, '{garbage');
    expect(loadAmbientEnabled()).toBe(true);
    localStorage.setItem(AMBIENT_ENABLED_STORAGE_KEY, 'false');
    expect(loadAmbientEnabled()).toBe(false);
    localStorage.removeItem(AMBIENT_ENABLED_STORAGE_KEY);
  });

  /**
   * WHY: Flipping the Settings switch must survive a reload, so the store has to write through.
   */
  it('writes the toggle through to localStorage', () => {
    localStorage.removeItem(AMBIENT_ENABLED_STORAGE_KEY);
    TestBed.configureTestingModule({});
    const store = TestBed.inject(AudioPreferencesStore);
    store.setAmbientEnabled(false);
    TestBed.tick();
    expect(localStorage.getItem(AMBIENT_ENABLED_STORAGE_KEY)).toBe('false');
    store.setAmbientEnabled(true);
    TestBed.tick();
    expect(localStorage.getItem(AMBIENT_ENABLED_STORAGE_KEY)).toBe('true');
    localStorage.removeItem(AMBIENT_ENABLED_STORAGE_KEY);
  });
});

describe('AmbientAudioService', () => {
  const muted = signal(false);
  const volume = signal(0.6);
  const ambientEnabled = signal(true);
  const running = signal(false);
  const routerEvents = new Subject<unknown>();
  let fake: ReturnType<typeof createFakeAudioContext>;
  let service: AmbientAudioService;

  /** Emits a completed navigation, the only event the service listens to. */
  function navigate(url: string): void {
    routerEvents.next(new NavigationEnd(1, url, url));
    TestBed.tick();
  }

  beforeEach(() => {
    muted.set(false);
    volume.set(0.6);
    ambientEnabled.set(true);
    running.set(false);
    fake = createFakeAudioContext();
    TestBed.configureTestingModule({
      providers: [
        { provide: PlayerStore, useValue: { audioMuted: muted, audioVolume: volume } },
        { provide: AudioPreferencesStore, useValue: { ambientEnabled } },
        { provide: Router, useValue: { url: '/hub', events: routerEvents } },
        {
          provide: AudioContextService,
          useValue: { running, context: () => fake.context, noise: () => ({}) }
        }
      ]
    });
    service = TestBed.inject(AmbientAudioService);
    TestBed.tick();
  });

  /**
   * WHY: Before the first tap the browser forbids playback. Building voices then would leak
   * oscillators into a suspended context and trigger autoplay warnings.
   */
  it('builds nothing until the audio context is running', () => {
    expect(service.liveLayers()).toEqual([]);
    expect(fake.stats.started).toBe(0);
    running.set(true);
    TestBed.tick();
    expect(service.liveLayers()).toEqual(['workshop']);
    expect(fake.stats.started).toBeGreaterThan(0);
  });

  /**
   * WHY: Entering the strike report must crossfade to the arena bed and release the workshop
   * voices, so two beds never run at once and stopped voices are freed.
   */
  it('crossfades from workshop to arena on navigation and releases the old layer', () => {
    running.set(true);
    TestBed.tick();
    const startedForWorkshop = fake.stats.started;

    navigate('/strike-report');
    expect(service.liveLayers()).toEqual(['arena']);
    expect(fake.stats.stopped).toBe(startedForWorkshop);

    navigate('/hub');
    expect(service.liveLayers()).toEqual(['workshop']);
  });

  /**
   * WHY: Muting or switching ambient off must actually stop the oscillators, not just park them
   * at zero gain, so a silent game costs no audio CPU on phones.
   */
  it('stops every voice when muted or when ambient is switched off', () => {
    running.set(true);
    TestBed.tick();

    muted.set(true);
    TestBed.tick();
    expect(service.liveLayers()).toEqual([]);
    expect(fake.stats.stopped).toBe(fake.stats.started);

    muted.set(false);
    TestBed.tick();
    expect(service.liveLayers()).toEqual(['workshop']);

    ambientEnabled.set(false);
    TestBed.tick();
    expect(service.liveLayers()).toEqual([]);
    expect(fake.stats.stopped).toBe(fake.stats.started);
  });

  /**
   * WHY: Dragging the volume slider must re-target the live bed instead of rebuilding it, which
   * would restart the hum with an audible click on every slider step.
   */
  it('re-targets the live layer on volume change without rebuilding it', () => {
    running.set(true);
    TestBed.tick();
    const startedBefore = fake.stats.started;
    const layerOutput = fake.stats.gains[0];

    volume.set(0.3);
    TestBed.tick();

    expect(fake.stats.started).toBe(startedBefore);
    expect(layerOutput.lastTarget).toBeCloseTo(
      ambientBusGain({ ambientEnabled: true, muted: false, volume: 0.3, pageVisible: true })
    );
  });
});
