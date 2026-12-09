import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { AudioContextService } from './audio-context.service';
import { AudioPreferencesStore } from './audio-preferences.store';
import { PlayerStore } from './player.store';

export type AmbientLayerId = 'workshop' | 'arena';

const AMBIENT_LAYER_IDS: readonly AmbientLayerId[] = ['workshop', 'arena'];

/** Route that hosts the live combat arena. Every other route is a Substrata workshop room. */
const ARENA_ROUTE_PREFIX = '/strike-report';

/**
 * Ambient sits far below SFX. It should be felt more than heard, and vanish under any hit.
 */
const AMBIENT_BUS_LEVEL = 0.12;

/** Time constant of the gain glide used for crossfades, mute, and volume changes. */
const AMBIENT_FADE_TIME_CONSTANT_SECONDS = 0.6;

/** A faded-out layer is stopped after this long, once its glide is inaudible, to free the voices. */
const AMBIENT_RELEASE_SECONDS = 3;

/**
 * Voice tuning for each layer.
 * WHY: The workshop is a server-room hum (two detuned low sines that beat slowly, plus filtered
 * "air handler" noise that swells). The arena is a darker tension bed (a sub drone, a muffled
 * sawtooth with a slow pulse, and thin static that drifts). Both are pure synthesis, no assets.
 */
const AMBIENT_LAYER_TUNING = {
  workshop: {
    humFrequencyHz: 55,
    humLevel: 0.5,
    beatingFrequencyHz: 110.6,
    beatingLevel: 0.22,
    airFilterHz: 380,
    airLevel: 0.6,
    airSwellRateHz: 0.07,
    airSwellDepthHz: 140
  },
  arena: {
    subFrequencyHz: 41.2,
    subLevel: 0.6,
    pulseFrequencyHz: 82.4,
    pulseFilterHz: 180,
    pulseLevel: 0.25,
    pulseRateHz: 0.5,
    pulseDepth: 0.2,
    staticFilterHz: 900,
    staticLevel: 0.18,
    staticDriftRateHz: 0.11,
    staticDriftDepthHz: 400
  }
} as const;

export interface AmbientMixInput {
  ambientEnabled: boolean;
  muted: boolean;
  volume: number;
  pageVisible: boolean;
}

/**
 * Picks the ambient layer for a router URL.
 */
export function resolveAmbientLayer(url: string): AmbientLayerId {
  return url.startsWith(ARENA_ROUTE_PREFIX) ? 'arena' : 'workshop';
}

/**
 * Gain the active ambient layer should glide to.
 * WHY: Master mute and volume stay authoritative; the ambient toggle only removes this layer.
 * A hidden tab goes silent so a backgrounded phone does not hum in a pocket.
 */
export function ambientBusGain(mix: AmbientMixInput): number {
  if (!mix.ambientEnabled || mix.muted || !mix.pageVisible) return 0;
  return Math.max(0, Math.min(1, mix.volume)) * AMBIENT_BUS_LEVEL;
}

interface AmbientVoice {
  output: GainNode;
  sources: AudioScheduledSourceNode[];
}

/**
 * Procedural ambient beds for the Workshop rooms and the combat Arena.
 *
 * WHY: Follows the router rather than being started by views, so the arena renderer and room
 * components need no audio code and the layer always matches what is on screen. Layers are only
 * built while the shared context is running and some gain is wanted, and are stopped after they
 * fade out, so a muted game runs no oscillators.
 */
@Injectable({ providedIn: 'root' })
export class AmbientAudioService {
  private readonly playerStore = inject(PlayerStore);
  private readonly preferences = inject(AudioPreferencesStore);
  private readonly audioContexts = inject(AudioContextService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  private readonly activeLayer = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => resolveAmbientLayer(event.urlAfterRedirects))
    ),
    { initialValue: resolveAmbientLayer(this.router.url) }
  );

  private readonly pageVisible = signal(this.document.visibilityState !== 'hidden');
  private readonly voices = new Map<AmbientLayerId, AmbientVoice>();

  constructor() {
    this.document.addEventListener('visibilitychange', () => {
      this.pageVisible.set(this.document.visibilityState !== 'hidden');
    });

    effect(() => {
      const layer = this.activeLayer();
      const gain = ambientBusGain({
        ambientEnabled: this.preferences.ambientEnabled(),
        muted: this.playerStore.audioMuted(),
        volume: this.playerStore.audioVolume(),
        pageVisible: this.pageVisible()
      });
      const running = this.audioContexts.running();
      untracked(() => this.applyMix(layer, gain, running));
    });
  }

  /** Layers currently holding live voices. Exposed for tests and diagnostics. */
  public liveLayers(): AmbientLayerId[] {
    return [...this.voices.keys()];
  }

  /**
   * Crossfades toward `activeLayer` at `gain` and releases every other layer.
   * Idempotent: re-applying the same mix only re-targets the existing glides.
   */
  private applyMix(activeLayer: AmbientLayerId, gain: number, running: boolean): void {
    if (!running) return;
    const audioContext = this.audioContexts.context();
    if (!audioContext) return;
    const now = audioContext.currentTime;

    for (const layer of AMBIENT_LAYER_IDS) {
      const target = layer === activeLayer ? gain : 0;
      let voice = this.voices.get(layer);

      if (target > 0) {
        if (!voice) {
          voice = this.buildLayer(audioContext, layer);
          this.voices.set(layer, voice);
        }
        voice.output.gain.cancelScheduledValues(now);
        voice.output.gain.setTargetAtTime(target, now, AMBIENT_FADE_TIME_CONSTANT_SECONDS);
      } else if (voice) {
        voice.output.gain.cancelScheduledValues(now);
        voice.output.gain.setTargetAtTime(0, now, AMBIENT_FADE_TIME_CONSTANT_SECONDS);
        for (const source of voice.sources) source.stop(now + AMBIENT_RELEASE_SECONDS);
        this.voices.delete(layer);
      }
    }
  }

  private buildLayer(audioContext: AudioContext, layer: AmbientLayerId): AmbientVoice {
    const output = audioContext.createGain();
    output.gain.setValueAtTime(0, audioContext.currentTime);
    output.connect(audioContext.destination);
    const sources =
      layer === 'workshop'
        ? this.buildWorkshopLayer(audioContext, output)
        : this.buildArenaLayer(audioContext, output);
    for (const source of sources) source.start();
    return { output, sources };
  }

  /** Server-room hum: beating low sines plus a slowly swelling, low-passed air bed. */
  private buildWorkshopLayer(audioContext: AudioContext, output: GainNode): AudioScheduledSourceNode[] {
    const tuning = AMBIENT_LAYER_TUNING.workshop;
    const hum = this.sustainedOscillator(audioContext, output, 'sine', tuning.humFrequencyHz, tuning.humLevel);
    const beating = this.sustainedOscillator(audioContext, output, 'sine', tuning.beatingFrequencyHz, tuning.beatingLevel);

    const airFilter = audioContext.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.value = tuning.airFilterHz;
    const air = this.loopedNoise(audioContext, airFilter, tuning.airLevel, output);
    const airSwell = this.modulator(audioContext, tuning.airSwellRateHz, tuning.airSwellDepthHz, airFilter.frequency);

    return [hum, beating, air, airSwell];
  }

  /** Tension bed: sub drone, a muffled pulsing sawtooth, and drifting thin static. */
  private buildArenaLayer(audioContext: AudioContext, output: GainNode): AudioScheduledSourceNode[] {
    const tuning = AMBIENT_LAYER_TUNING.arena;
    const sub = this.sustainedOscillator(audioContext, output, 'sine', tuning.subFrequencyHz, tuning.subLevel);

    const pulseGain = audioContext.createGain();
    pulseGain.gain.value = tuning.pulseLevel;
    pulseGain.connect(output);
    const pulseFilter = audioContext.createBiquadFilter();
    pulseFilter.type = 'lowpass';
    pulseFilter.frequency.value = tuning.pulseFilterHz;
    pulseFilter.connect(pulseGain);
    const pulse = audioContext.createOscillator();
    pulse.type = 'sawtooth';
    pulse.frequency.value = tuning.pulseFrequencyHz;
    pulse.connect(pulseFilter);
    const pulseLfo = this.modulator(audioContext, tuning.pulseRateHz, tuning.pulseDepth, pulseGain.gain);

    const staticFilter = audioContext.createBiquadFilter();
    staticFilter.type = 'bandpass';
    staticFilter.frequency.value = tuning.staticFilterHz;
    const staticNoise = this.loopedNoise(audioContext, staticFilter, tuning.staticLevel, output);
    const staticDrift = this.modulator(audioContext, tuning.staticDriftRateHz, tuning.staticDriftDepthHz, staticFilter.frequency);

    return [sub, pulse, pulseLfo, staticNoise, staticDrift];
  }

  private sustainedOscillator(
    audioContext: AudioContext,
    output: AudioNode,
    waveform: OscillatorType,
    frequencyHz: number,
    level: number
  ): OscillatorNode {
    const oscillator = audioContext.createOscillator();
    oscillator.type = waveform;
    oscillator.frequency.value = frequencyHz;
    const levelGain = audioContext.createGain();
    levelGain.gain.value = level;
    oscillator.connect(levelGain);
    levelGain.connect(output);
    return oscillator;
  }

  /** Loops the shared noise buffer through `shapingFilter` into `output` at `level`. */
  private loopedNoise(
    audioContext: AudioContext,
    shapingFilter: BiquadFilterNode,
    level: number,
    output: AudioNode
  ): AudioBufferSourceNode {
    const source = audioContext.createBufferSource();
    source.buffer = this.audioContexts.noise(audioContext);
    source.loop = true;
    const levelGain = audioContext.createGain();
    levelGain.gain.value = level;
    source.connect(shapingFilter);
    shapingFilter.connect(levelGain);
    levelGain.connect(output);
    return source;
  }

  /** Slow sine LFO that adds +/- `depth` to `target`, giving the beds movement instead of a static tone. */
  private modulator(audioContext: AudioContext, rateHz: number, depth: number, target: AudioParam): OscillatorNode {
    const lfo = audioContext.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rateHz;
    const depthGain = audioContext.createGain();
    depthGain.gain.value = depth;
    lfo.connect(depthGain);
    depthGain.connect(target);
    return lfo;
  }
}
