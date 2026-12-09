import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PageHeader } from '../components/page-header';
import { AudioPreferencesStore } from '../services/audio-preferences.store';
import { CombatAudioService } from '../services/combat-audio.service';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';
import { clearAllSavedData } from '../utils/storage.utils';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, PageHeader],
  template: `
    <div class="substrata-room-stage sx-accent-emerald p-4 sm:p-6 text-emerald-100">
      <div class="max-w-5xl mx-auto space-y-6">
        <app-page-header title="Settings"
                         eyebrow="System"
                         summary="Display, sound, loot handling, and save data." />

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section class="substrata-panel border p-5 space-y-3">
            <h2 class="sx-title sx-divider text-sm text-emerald-300">Profile</h2>
            <dl class="text-sm divide-y divide-white/5">
              <div class="flex justify-between gap-3 py-1.5"><dt class="text-slate-300">Name</dt><dd class="text-white font-medium">{{ playerStore.profile().username }}</dd></div>
              <div class="flex justify-between gap-3 py-1.5"><dt class="text-slate-300">Address</dt><dd class="text-white min-w-0 break-all text-right">{{ playerStore.profile().email }}</dd></div>
            </dl>
          </section>

          <section class="substrata-panel border p-5 space-y-3">
            <h2 class="sx-title sx-divider text-sm text-emerald-300">Career</h2>
            <dl class="text-sm divide-y divide-white/5">
              <div class="flex justify-between gap-3 py-1.5"><dt class="text-slate-300">Time played</dt><dd class="sx-readout text-white">{{ playerStore.formattedPlayTime() }}</dd></div>
              <div class="flex justify-between gap-3 py-1.5"><dt class="text-slate-300">Missions won</dt><dd class="sx-readout text-emerald-300">{{ playerStore.stats().successfulRuns }}</dd></div>
              <div class="flex justify-between gap-3 py-1.5"><dt class="text-slate-300">Missions lost</dt><dd class="sx-readout text-rose-300">{{ playerStore.stats().failedRuns }}</dd></div>
            </dl>
          </section>

          <section class="substrata-panel border p-5 md:col-span-2 space-y-3">
            <h2 class="sx-title sx-divider text-sm text-emerald-300">Display</h2>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p id="backdrops-label" class="font-medium text-white">Room backgrounds</p>
                <p class="text-sm text-slate-300">Show illustrated backgrounds behind each room. Turn off for higher contrast and lower battery use.</p>
              </div>
              <button type="button"
                      role="switch"
                      aria-labelledby="backdrops-label"
                      [attr.aria-checked]="playerStore.roomBackdropsEnabled()"
                      (click)="toggleRoomBackdrops()"
                      data-testid="room-backdrops-toggle"
                      class="sx-btn min-w-[6rem] min-h-[44px] px-4 border text-sm font-semibold shrink-0"
                      [ngClass]="playerStore.roomBackdropsEnabled()
                        ? 'border-emerald-300 bg-emerald-500 text-black'
                        : 'border-slate-600 bg-black/60 text-slate-300'">
                {{ playerStore.roomBackdropsEnabled() ? 'On' : 'Off' }}
              </button>
            </div>
          </section>

          <section class="substrata-panel border p-5 md:col-span-2 space-y-3">
            <h2 class="sx-title sx-divider text-sm text-emerald-300">Sound</h2>
            <div class="flex flex-col sm:flex-row sm:items-center gap-4">
              <button type="button"
                      role="switch"
                      [attr.aria-checked]="!playerStore.audioMuted()"
                      (click)="toggleMute()"
                      data-testid="audio-mute-toggle"
                      class="sx-btn min-w-[7rem] min-h-[44px] px-4 border text-sm font-semibold shrink-0"
                      [ngClass]="playerStore.audioMuted()
                        ? 'border-slate-600 bg-black/60 text-slate-300'
                        : 'border-emerald-300 bg-emerald-500 text-black'">
                {{ playerStore.audioMuted() ? 'Sound off' : 'Sound on' }}
              </button>

              <div class="flex-1 space-y-1">
                <div class="flex justify-between text-sm">
                  <label for="audio-volume-slider" class="text-slate-300">Volume</label>
                  <span data-testid="audio-volume-value" class="sx-readout text-white">{{ volumePercent() }}%</span>
                </div>
                <input id="audio-volume-slider"
                       data-testid="audio-volume-slider"
                       type="range" min="0" max="100" step="5"
                       [value]="volumePercent()"
                       (input)="onVolumeChange($event)"
                       class="w-full accent-cyan-400 cursor-pointer">
              </div>

              <button type="button"
                      (click)="testAudio()"
                      data-testid="audio-test-button"
                      data-ui-cue="none"
                      [disabled]="playerStore.audioMuted() || volumePercent() === 0"
                      class="sx-btn min-h-[44px] px-4 border border-cyan-700 bg-black/40 text-cyan-100 hover:bg-cyan-950/50 hover:border-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold shrink-0">
                Play test sound
              </button>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p id="ambient-label" class="font-medium text-white">Ambient sound</p>
                <p class="text-sm text-slate-300">Background hum in the rooms and the arena. Button and combat sounds are not affected.</p>
              </div>
              <button type="button"
                      role="switch"
                      aria-labelledby="ambient-label"
                      [attr.aria-checked]="audioPreferences.ambientEnabled()"
                      (click)="toggleAmbient()"
                      data-testid="audio-ambient-toggle"
                      class="sx-btn min-w-[6rem] min-h-[44px] px-4 border text-sm font-semibold shrink-0"
                      [ngClass]="audioPreferences.ambientEnabled()
                        ? 'border-emerald-300 bg-emerald-500 text-black'
                        : 'border-slate-600 bg-black/60 text-slate-300'">
                {{ audioPreferences.ambientEnabled() ? 'On' : 'Off' }}
              </button>
            </div>
          </section>

          <section class="substrata-panel border p-5 md:col-span-2 space-y-3">
            <h2 id="auto-scrap-label" class="sx-title sx-divider text-sm text-emerald-300">Auto-scrap</h2>
            <p class="text-sm text-slate-300">Turn part of each mission's Polymer loot into Scrap automatically.</p>
            <div role="radiogroup" aria-labelledby="auto-scrap-label" class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              @for (option of autoScrapOptions; track option.tier) {
                <button type="button"
                        role="radio"
                        [attr.aria-checked]="playerStore.autoScrapTier() === option.tier"
                        [attr.tabindex]="playerStore.autoScrapTier() === option.tier ? 0 : -1"
                        (click)="setAutoScrap(option.tier)"
                        (keydown)="onAutoScrapKeydown($event, $index)"
                        [ngClass]="playerStore.autoScrapTier() === option.tier
                          ? 'bg-emerald-500 text-black border-emerald-300'
                          : 'bg-black/60 text-emerald-100 border-emerald-900/60 hover:border-emerald-500'"
                        class="sx-btn border min-h-[44px] text-sm font-semibold">
                  {{ option.label }}
                </button>
              }
            </div>
          </section>

          <section class="substrata-panel sx-accent-rose border border-rose-900/60 p-5 md:col-span-2 space-y-3">
            <h2 class="sx-title sx-divider text-sm text-rose-300">Save data</h2>
            <p class="text-sm text-slate-300">
              Erases resources, mission history, and research, then restarts you with the starter kit. This cannot be undone.
            </p>

            @if (!confirmReset()) {
              <button type="button" (click)="confirmReset.set(true)"
                      class="sx-btn min-h-[44px] px-4 border border-rose-700 bg-black/40 text-rose-200 hover:bg-rose-950/50 hover:border-rose-400 text-sm font-semibold">
                Reset save data
              </button>
            } @else {
              <div class="flex flex-wrap items-center gap-3">
                <button type="button" (click)="performReset()"
                        class="sx-btn min-h-[44px] px-4 border border-rose-300 bg-rose-500 text-black hover:bg-rose-400 text-sm font-semibold">
                  Yes, erase everything
                </button>
                <button type="button" (click)="confirmReset.set(false)"
                        class="sx-btn min-h-[44px] px-4 border border-slate-600 text-slate-200 hover:bg-slate-800 text-sm font-semibold">
                  Cancel
                </button>
              </div>
            }

            @if (resetCompleteMessage()) {
              <p role="status" aria-live="polite" class="text-sm text-emerald-300 font-medium">{{ resetCompleteMessage() }}</p>
            }
          </section>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Settings {
  readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly researchService = inject(ResearchService);
  private readonly missionStore = inject(MissionStore);
  private readonly combatAudio = inject(CombatAudioService);
  readonly audioPreferences = inject(AudioPreferencesStore);

  /** Auto-scrap tiers as shown to the player; the tier number is what PlayerStore stores. */
  readonly autoScrapOptions = [
    { tier: 0, label: 'Off' },
    { tier: 1, label: '25%' },
    { tier: 2, label: '50%' },
    { tier: 3, label: '75%' },
  ];

  readonly confirmReset = signal(false);
  readonly resetCompleteMessage = signal<string | null>(null);

  volumePercent(): number {
    return Math.round(this.playerStore.audioVolume() * 100);
  }

  toggleRoomBackdrops(): void {
    this.playerStore.setRoomBackdropsEnabled(!this.playerStore.roomBackdropsEnabled());
  }

  toggleMute(): void {
    this.combatAudio.unlock();
    this.playerStore.setAudioMuted(!this.playerStore.audioMuted());
  }

  /** Flips only the ambient beds; master mute and volume still govern every other sound. */
  toggleAmbient(): void {
    this.audioPreferences.setAmbientEnabled(!this.audioPreferences.ambientEnabled());
  }

  onVolumeChange(event: Event): void {
    const raw = parseInt((event.target as HTMLInputElement).value, 10);
    if (!Number.isNaN(raw)) {
      this.playerStore.setAudioVolume(raw / 100);
    }
  }

  testAudio(): void {
    this.combatAudio.unlock();
    this.combatAudio.playSfx('waveClear', 1.0, Date.now() + 1000);
  }

  setAutoScrap(tier: number): void {
    this.playerStore.setAutoScrapTier(tier);
  }

  /** Supports WAI-ARIA arrow/Home/End keyboard navigation across auto-scrap radio options. */
  onAutoScrapKeydown(event: KeyboardEvent, currentIndex: number): void {
    const count = this.autoScrapOptions.length;
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = (currentIndex + 1) % count;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = (currentIndex - 1 + count) % count;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = count - 1;
    }
    if (targetIndex === null) return;

    event.preventDefault();
    this.setAutoScrap(this.autoScrapOptions[targetIndex].tier);
    const radios = (event.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[targetIndex]?.focus();
  }

  performReset(): void {
    clearAllSavedData();
    this.playerStore.resetProgress();
    this.workshopStore.resetWorkshop();
    this.researchService.resetProjects();
    this.missionStore.refreshContracts();
    this.confirmReset.set(false);
    this.resetCompleteMessage.set('Save data erased. You are back to the starter kit.');
  }
}
