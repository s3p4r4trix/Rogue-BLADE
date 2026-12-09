/**
 * Stateless WebAudio voice builders shared by combat SFX, UI cues, and ambient layers.
 *
 * WHY: Every procedural sound in Rogue:BLADE is a short oscillator or filtered-noise voice with an
 * exponential decay. Keeping the node wiring in one place lets each audio service own only its
 * cue table and throttling, and routes every voice into a caller-chosen destination so a service
 * can put its own bus gain in front of the speakers.
 */

/** Floor for exponential ramps: WebAudio rejects ramps that start or end at exactly zero. */
const SILENT_GAIN = 0.0001;

/** Extra time after the decay before the voice is stopped, so the tail is never clipped. */
const VOICE_STOP_PADDING_SECONDS = 0.01;

/** Lowest frequency a sweep may fall to; below this the ramp is inaudible and wastes the voice. */
const MIN_SWEEP_FREQUENCY_HZ = 20;

/**
 * Plays a fixed-pitch oscillator voice that decays to silence.
 * WHY: Used for clean, pitched confirmations (shield pings, UI ticks, wave-clear chords).
 */
export function playTone(
  context: BaseAudioContext,
  destination: AudioNode,
  waveform: OscillatorType,
  frequencyHz: number,
  durationSeconds: number,
  volume: number,
  startTime: number
): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(frequencyHz, startTime);
  envelope.gain.setValueAtTime(Math.max(SILENT_GAIN, volume), startTime);
  envelope.gain.exponentialRampToValueAtTime(SILENT_GAIN, startTime + durationSeconds);
  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + durationSeconds + VOICE_STOP_PADDING_SECONDS);
}

/**
 * Plays an oscillator voice whose pitch glides from one frequency to another while decaying.
 * WHY: Pitch drops read as impact and weight (thuds, EMP), pitch rises read as energy or "go".
 */
export function playSweep(
  context: BaseAudioContext,
  destination: AudioNode,
  waveform: OscillatorType,
  startFrequencyHz: number,
  endFrequencyHz: number,
  durationSeconds: number,
  volume: number,
  startTime: number
): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(startFrequencyHz, startTime);
  oscillator.frequency.exponentialRampToValueAtTime(
    Math.max(MIN_SWEEP_FREQUENCY_HZ, endFrequencyHz),
    startTime + durationSeconds
  );
  envelope.gain.setValueAtTime(Math.max(SILENT_GAIN, volume), startTime);
  envelope.gain.exponentialRampToValueAtTime(SILENT_GAIN, startTime + durationSeconds);
  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + durationSeconds + VOICE_STOP_PADDING_SECONDS);
}

/**
 * Plays a band-passed burst of white noise that decays to silence.
 * WHY: Noise gives slashes, shield shatters, and clicks their texture, which pure tones lack.
 */
export function playFilteredNoise(
  context: BaseAudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  centerFrequencyHz: number,
  durationSeconds: number,
  volume: number,
  startTime: number
): void {
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(centerFrequencyHz, startTime);
  filter.Q.setValueAtTime(1.8, startTime);

  const envelope = context.createGain();
  envelope.gain.setValueAtTime(Math.max(SILENT_GAIN, volume), startTime);
  envelope.gain.exponentialRampToValueAtTime(SILENT_GAIN, startTime + durationSeconds);

  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(destination);
  source.start(startTime);
  source.stop(startTime + durationSeconds + VOICE_STOP_PADDING_SECONDS);
}
