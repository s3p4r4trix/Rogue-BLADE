import { Injectable, inject } from '@angular/core';
import { CombatEvent } from '../models/combat-model';
import { PlayerStore } from './player.store';

export type CombatSfxId =
  | 'slash'
  | 'kineticThud'
  | 'laserShot'
  | 'shieldDeflect'
  | 'shieldBreak'
  | 'empPulse'
  | 'waveClear';

const SFX_MIN_INTERVAL_MS: Record<CombatSfxId, number> = {
  slash: 55,
  kineticThud: 65,
  laserShot: 60,
  shieldDeflect: 55,
  shieldBreak: 120,
  empPulse: 220,
  waveClear: 250
};

/**
 * Pure mapper translating typed CombatEvents into procedural WebAudio SFX cues.
 * Exported for deterministic unit testing without browser AudioContext dependencies.
 */
export function mapCombatEventToSfx(event: CombatEvent): CombatSfxId | null {
  switch (event.type) {
    case 'HIT':
      if (event.shieldBroke) return null; // Handled by dedicated SHIELD_BREAK event
      if (event.shieldAbsorbed) return 'shieldDeflect';
      if (event.damageType === 'KINETIC') return 'kineticThud';
      if (event.damageType === 'ENERGY') return 'laserShot';
      return 'slash';

    case 'SHIELD_BREAK':
      return 'shieldBreak';

    case 'PROJECTILE_FIRED':
      return 'laserShot';

    case 'EMP_PULSE':
      return 'empPulse';

    case 'WAVE_CLEARED':
      return 'waveClear';

    default:
      return null;
  }
}

/**
 * Zero-asset procedural WebAudio synthesizer for Rogue:BLADE combat feedback.
 * Drains CombatStore events via monotonic cursor, enforces per-SFX throttling to prevent
 * 5v3 swarm clipping, respects Settings mute/volume, and no-ops cleanly in headless tests.
 */
@Injectable({ providedIn: 'root' })
export class CombatAudioService {
  private readonly playerStore = inject(PlayerStore);

  private audioCtx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastProcessedSeq = 0;
  private readonly lastPlayedAtMs = new Map<CombatSfxId, number>();

  /**
   * Unlocks or creates the WebAudio context on user interaction (satisfying browser autoplay policy).
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  /**
   * Resets the event cursor between encounters so fresh battle events play cleanly.
   */
  public resetSession(): void {
    this.lastProcessedSeq = 0;
    this.lastPlayedAtMs.clear();
  }

  /**
   * Consumes new CombatEvents since the last cursor position and synthesizes matching SFX.
   */
  public processEvents(events: CombatEvent[], nowMs: number = Date.now()): CombatSfxId[] {
    if (events.length === 0) {
      this.lastProcessedSeq = 0;
      return [];
    }
    if (events[events.length - 1].seq < this.lastProcessedSeq) {
      this.lastProcessedSeq = 0;
    }

    const triggered: CombatSfxId[] = [];
    for (const event of events) {
      if (event.seq <= this.lastProcessedSeq) continue;
      this.lastProcessedSeq = event.seq;

      const sfx = mapCombatEventToSfx(event);
      if (!sfx) continue;

      const heavyAccent =
        event.type === 'HIT' && (event.isCrit || event.isKineticRam) ? 1.25 : 1.0;

      if (this.playSfx(sfx, heavyAccent, nowMs)) {
        triggered.push(sfx);
      }
    }
    return triggered;
  }

  /**
   * Plays one procedural sound if unmuted, volume > 0, and outside its cooldown throttle window.
   */
  public playSfx(sfx: CombatSfxId, intensity: number = 1.0, nowMs: number = Date.now()): boolean {
    const volume = this.playerStore.audioVolume();
    if (this.playerStore.audioMuted() || volume <= 0) {
      return false;
    }

    const lastAt = this.lastPlayedAtMs.get(sfx) ?? -Infinity;
    if (nowMs - lastAt < SFX_MIN_INTERVAL_MS[sfx]) {
      return false;
    }
    this.lastPlayedAtMs.set(sfx, nowMs);

    const ctx = this.ensureContext();
    if (!ctx) {
      return true;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const gainLevel = Math.min(1, volume * intensity * 0.35);
    this.synthesize(ctx, sfx, gainLevel);
    return true;
  }

  private ensureContext(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx;
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    try {
      this.audioCtx = new AudioCtor();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.35);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private synthesize(ctx: AudioContext, sfx: CombatSfxId, masterGain: number): void {
    const t = ctx.currentTime;

    switch (sfx) {
      case 'slash': {
        this.playSweep(ctx, 'sawtooth', 1950, 420, 0.085, masterGain * 0.65, t);
        this.playFilteredNoise(ctx, 2600, 0.075, masterGain * 0.55, t);
        break;
      }

      case 'kineticThud': {
        this.playSweep(ctx, 'sine', 165, 38, 0.14, masterGain * 1.15, t);
        this.playSweep(ctx, 'triangle', 320, 75, 0.07, masterGain * 0.65, t);
        break;
      }

      case 'laserShot': {
        this.playSweep(ctx, 'square', 1120, 290, 0.085, masterGain * 0.42, t);
        break;
      }

      case 'shieldDeflect': {
        this.playTone(ctx, 'sine', 980, 0.11, masterGain * 0.55, t);
        this.playTone(ctx, 'triangle', 1470, 0.09, masterGain * 0.35, t + 0.01);
        break;
      }

      case 'shieldBreak': {
        this.playSweep(ctx, 'sawtooth', 1500, 210, 0.24, masterGain * 0.75, t);
        this.playFilteredNoise(ctx, 1800, 0.22, masterGain * 0.7, t);
        break;
      }

      case 'empPulse': {
        this.playSweep(ctx, 'sine', 120, 28, 0.32, masterGain * 1.2, t);
        this.playSweep(ctx, 'sawtooth', 940, 110, 0.28, masterGain * 0.45, t);
        break;
      }

      case 'waveClear': {
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
          this.playTone(ctx, 'triangle', freq, 0.14, masterGain * 0.7, t + idx * 0.08);
        });
        break;
      }
    }
  }

  private playTone(
    ctx: AudioContext,
    type: OscillatorType,
    freq: number,
    duration: number,
    volume: number,
    startTime: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(Math.max(0.0001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playSweep(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    startTime: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    gain.gain.setValueAtTime(Math.max(0.0001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    centerFreq: number,
    duration: number,
    volume: number,
    startTime: number
  ): void {
    const source = ctx.createBufferSource();
    source.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, startTime);
    filter.Q.setValueAtTime(1.8, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }
}
