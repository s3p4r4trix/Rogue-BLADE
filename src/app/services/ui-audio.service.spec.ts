import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioContextService } from './audio-context.service';
import { PlayerStore } from './player.store';
import { UiAudioService, resolveUiCue } from './ui-audio.service';

/** Builds a detached DOM fragment and returns the element matching `selector`. */
function render(markup: string, selector: string): Element {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return host.querySelector(selector) as Element;
}

describe('resolveUiCue', () => {
  /**
   * WHY: The whole feature rests on one delegated listener. A plain button with no annotation
   * must tick, otherwise every new screen ships silent until someone remembers to wire it.
   */
  it('gives an unannotated button the default tap', () => {
    expect(resolveUiCue(render('<button>Go</button>', 'button'))).toBe('tap');
  });

  /**
   * WHY: Players tap the label or icon inside a button, not the button box. The click target is the
   * inner span, so the resolver must walk up to the control or most taps would be silent.
   */
  it('resolves clicks on nested content to the enclosing control', () => {
    const icon = render('<button data-ui-cue="equip"><span><i>x</i></span></button>', 'i');
    expect(resolveUiCue(icon)).toBe('equip');
  });

  /**
   * WHY: A sound on a disabled Deploy button would tell the player the strike launched when it
   * did not. Both native `disabled` and `aria-disabled` controls must stay silent.
   */
  it('stays silent on disabled and aria-disabled controls', () => {
    expect(resolveUiCue(render('<button disabled>Deploy</button>', 'button'))).toBeNull();
    expect(resolveUiCue(render('<a href="#" aria-disabled="true">Go</a>', 'a'))).toBeNull();
  });

  /**
   * WHY: Controls that already play a sound (the Settings test button) opt out with
   * `data-ui-cue="none"`, or the player hears a tick stacked on the test chord.
   */
  it('honours the explicit opt-out', () => {
    expect(resolveUiCue(render('<button data-ui-cue="none">Test</button>', 'button'))).toBeNull();
  });

  /**
   * WHY: A typo in a template attribute must degrade to the normal tick rather than to silence
   * or to an undefined voice lookup at runtime.
   */
  it('falls back to tap for an unknown cue name', () => {
    expect(resolveUiCue(render('<button data-ui-cue="kaboom">X</button>', 'button'))).toBe('tap');
  });

  /**
   * WHY: Clicks on text, panels, and the arena canvas are not interactions and must not tick,
   * and `window`/`document` targets (no `closest`) must not throw inside a capture listener.
   */
  it('ignores non-interactive targets, null, and non-element targets', () => {
    expect(resolveUiCue(render('<p><span>Text</span></p>', 'span'))).toBeNull();
    expect(resolveUiCue(render('<canvas></canvas>', 'canvas'))).toBeNull();
    expect(resolveUiCue(null)).toBeNull();
    expect(resolveUiCue(window)).toBeNull();
  });

  /**
   * WHY: Room tabs, switches, and radio pickers are often non-button elements with ARIA roles;
   * they are the most frequent taps in the Workshop and must tick too.
   */
  it('ticks for ARIA tab, switch, and radio roles', () => {
    expect(resolveUiCue(render('<div role="tab">A</div>', 'div'))).toBe('tap');
    expect(resolveUiCue(render('<div role="switch">A</div>', 'div'))).toBe('tap');
    expect(resolveUiCue(render('<div role="radio">A</div>', 'div'))).toBe('tap');
  });
});

describe('UiAudioService', () => {
  let service: UiAudioService;
  const muted = signal(false);
  const volume = signal(0.6);

  beforeEach(() => {
    muted.set(false);
    volume.set(0.6);
    TestBed.configureTestingModule({
      providers: [
        { provide: PlayerStore, useValue: { audioMuted: muted, audioVolume: volume } },
        { provide: AudioContextService, useValue: { context: () => null, unlock: () => undefined } }
      ]
    });
    service = TestBed.inject(UiAudioService);
  });

  /**
   * WHY: Master mute and a zero volume are the player's explicit "no sound" choice; UI cues must
   * obey them exactly like combat SFX do.
   */
  it('refuses to play while muted or at zero volume', () => {
    muted.set(true);
    expect(service.play('tap', 1_000)).toBe(false);
    muted.set(false);
    volume.set(0);
    expect(service.play('tap', 2_000)).toBe(false);
  });

  /**
   * WHY: Double-taps and key repeat on a focused button would otherwise stack identical ticks
   * into a buzz. Each cue has its own window, so a tap never blocks an equip latch.
   */
  it('throttles repeats of the same cue but not different cues', () => {
    expect(service.play('tap', 1_000)).toBe(true);
    expect(service.play('tap', 1_010)).toBe(false);
    expect(service.play('equip', 1_010)).toBe(true);
    expect(service.play('tap', 1_100)).toBe(true);
  });

  /**
   * WHY: Headless tests and old browsers have no WebAudio. The cue must still be accepted so the
   * throttle and settings logic behave identically everywhere instead of crashing.
   */
  it('accepts cues without an AudioContext', () => {
    expect(service.play('confirm', 5_000)).toBe(true);
  });

  /**
   * WHY: The listener is installed from the app initializer; a second install would double every
   * tick. `listen()` must be idempotent and the installed listener must route real DOM clicks.
   */
  it('routes document clicks through one listener even if listen() is called twice', () => {
    const played: string[] = [];
    service.play = (cue) => {
      played.push(cue);
      return true;
    };
    service.listen();
    service.listen();

    const button = document.createElement('button');
    button.setAttribute('data-ui-cue', 'confirm');
    document.body.appendChild(button);
    button.click();
    button.remove();

    expect(played).toEqual(['confirm']);
  });
});
