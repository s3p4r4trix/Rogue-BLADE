import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { playSweep, playTone } from '../utils/procedural-synth';
import { AudioContextService } from './audio-context.service';
import { PlayerStore } from './player.store';

export type UiCueId = 'tap' | 'confirm' | 'equip';

/** Opt-out value for `data-ui-cue`, for controls that already play their own sound. */
const SILENT_CUE_ATTRIBUTE = 'none';

/**
 * Elements that tick by default when clicked. Anything else only sounds if it carries a
 * `data-ui-cue` attribute, so text, panels, and the 3D arena canvas stay silent.
 */
const INTERACTIVE_SELECTOR = 'button, a[href], [role="tab"], [role="switch"], [role="radio"], [data-ui-cue]';

/**
 * UI cues sit well under combat SFX. They confirm a tap, they must never compete with a hit.
 */
const UI_BUS_LEVEL = 0.22;

/**
 * Minimum gap between two plays of the same cue. Stops a double-tap or a key held on a
 * focused button from machine-gunning ticks.
 */
const UI_CUE_MIN_INTERVAL_MS: Record<UiCueId, number> = {
  tap: 45,
  confirm: 160,
  equip: 90
};

const UI_CUE_IDS: readonly UiCueId[] = ['tap', 'confirm', 'equip'];

/**
 * Resolves which cue a click on `target` should play, or `null` for silence.
 *
 * WHY: One delegated listener covers every button in the app, so new screens get feedback with no
 * wiring. Views opt into a richer cue (or out of sound) with `data-ui-cue` on the control itself;
 * an explicit attribute always wins over the default tick. Disabled controls stay silent so sound
 * never implies an action that did not happen.
 */
export function resolveUiCue(target: EventTarget | null): UiCueId | null {
  if (!target || typeof (target as Element).closest !== 'function') return null;
  const control = (target as Element).closest(INTERACTIVE_SELECTOR);
  if (!control) return null;
  if (control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true') return null;

  const requestedCue = control.getAttribute('data-ui-cue');
  if (requestedCue === null) return 'tap';
  if (requestedCue === SILENT_CUE_ATTRIBUTE) return null;
  return (UI_CUE_IDS as readonly string[]).includes(requestedCue) ? (requestedCue as UiCueId) : 'tap';
}

/**
 * Procedural UI feedback: short, quiet ticks and chirps on taps across the Workshop and Arena HUD.
 *
 * WHY: The Workshop is the active half of the loop, so it needs the same tactile feedback the
 * Arena already has. A single document-level listener also doubles as the app's audio unlock,
 * so ambient layers can start on the player's very first tap instead of waiting for a fight.
 */
@Injectable({ providedIn: 'root' })
export class UiAudioService {
  private readonly playerStore = inject(PlayerStore);
  private readonly audioContexts = inject(AudioContextService);
  private readonly document = inject(DOCUMENT);

  private readonly lastPlayedAtMs = new Map<UiCueId, number>();
  private listening = false;

  /**
   * Installs the app-wide gesture listeners once. Safe to call repeatedly.
   */
  public listen(): void {
    if (this.listening) return;
    this.listening = true;

    const unlockOnGesture = () => this.audioContexts.unlock();
    this.document.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
    this.document.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });
    this.document.addEventListener(
      'click',
      (event: Event) => {
        const cue = resolveUiCue(event.target);
        if (cue) this.play(cue);
      },
      { capture: true, passive: true }
    );
  }

  /**
   * Plays one cue if sound is on and the cue is outside its throttle window.
   * Returns whether the cue was accepted, which is what tests assert on (headless has no WebAudio).
   */
  public play(cue: UiCueId, nowMs: number = Date.now()): boolean {
    const volume = this.playerStore.audioVolume();
    if (this.playerStore.audioMuted() || volume <= 0) return false;

    const lastPlayedAtMs = this.lastPlayedAtMs.get(cue) ?? -Infinity;
    if (nowMs - lastPlayedAtMs < UI_CUE_MIN_INTERVAL_MS[cue]) return false;
    this.lastPlayedAtMs.set(cue, nowMs);

    const audioContext = this.audioContexts.context();
    if (audioContext) this.synthesize(audioContext, cue, volume * UI_BUS_LEVEL);
    return true;
  }

  /**
   * Voices for each cue.
   * WHY: `tap` is a near-click so it can repeat all session without fatigue; `equip` is a
   * low-to-high mechanical latch for slotting hardware; `confirm` is a rising two-note chirp kept
   * for commitments such as deploying a strike.
   */
  private synthesize(audioContext: AudioContext, cue: UiCueId, busGain: number): void {
    const startTime = audioContext.currentTime;
    const speakers = audioContext.destination;

    switch (cue) {
      case 'tap':
        playTone(audioContext, speakers, 'triangle', 1850, 0.035, busGain * 0.55, startTime);
        break;

      case 'equip':
        playSweep(audioContext, speakers, 'square', 220, 140, 0.05, busGain * 0.4, startTime);
        playTone(audioContext, speakers, 'triangle', 1320, 0.06, busGain * 0.5, startTime + 0.035);
        break;

      case 'confirm':
        playTone(audioContext, speakers, 'triangle', 880, 0.07, busGain * 0.6, startTime);
        playTone(audioContext, speakers, 'triangle', 1318.5, 0.1, busGain * 0.6, startTime + 0.06);
        break;
    }
  }
}
