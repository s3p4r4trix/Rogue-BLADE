import { Injectable, signal } from '@angular/core';

/**
 * Length of the shared white-noise buffer. Two seconds is long enough that ambient layers can
 * loop it without an audible repeat, and short SFX bursts simply read its first fraction.
 */
const NOISE_BUFFER_SECONDS = 2;

/**
 * Owns the single WebAudio context shared by combat SFX, UI cues, and ambient layers.
 *
 * WHY: Browsers cap the number of live AudioContexts and each one costs a hardware stream, so all
 * three audio services must share one. The context is created lazily because browsers only let it
 * run after a user gesture, and headless tests have no WebAudio at all; every caller must treat a
 * `null` context as "silent, but otherwise behave normally".
 */
@Injectable({ providedIn: 'root' })
export class AudioContextService {
  private audioContext: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly isRunning = signal(false);

  /**
   * True once the context exists and the browser lets it play.
   * WHY: Long-running voices (ambient layers) wait for this instead of creating the context
   * themselves, which would trigger the browser's "AudioContext was not allowed to start" warning.
   */
  public readonly running = this.isRunning.asReadonly();

  /**
   * Returns the shared context, creating it on first use, or `null` where WebAudio is missing.
   */
  public context(): AudioContext | null {
    if (this.audioContext) return this.audioContext;
    if (typeof window === 'undefined') return null;
    const AudioConstructor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioConstructor) return null;

    try {
      const audioContext = new AudioConstructor();
      this.audioContext = audioContext;
      this.isRunning.set(audioContext.state === 'running');
      audioContext.addEventListener('statechange', () => {
        this.isRunning.set(audioContext.state === 'running');
      });
      return audioContext;
    } catch {
      return null;
    }
  }

  /**
   * Creates or resumes the context from inside a user gesture.
   * WHY: Autoplay policy keeps a context suspended until the page receives a tap, click, or key.
   */
  public unlock(): void {
    const audioContext = this.context();
    if (audioContext && audioContext.state === 'suspended') {
      void audioContext.resume().catch(() => undefined);
    }
  }

  /**
   * Returns a cached mono white-noise buffer matching the context's sample rate.
   */
  public noise(audioContext: BaseAudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === audioContext.sampleRate) {
      return this.noiseBuffer;
    }
    const sampleCount = Math.floor(audioContext.sampleRate * NOISE_BUFFER_SECONDS);
    const buffer = audioContext.createBuffer(1, sampleCount, audioContext.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) {
      samples[sampleIndex] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }
}
