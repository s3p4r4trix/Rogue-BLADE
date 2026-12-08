import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CombatAudioService } from '../services/combat-audio.service';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';
import { clearAllSavedData } from '../utils/storage.utils';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="min-h-screen sx-accent-emerald p-4 sm:p-6 text-emerald-100 font-mono">
      <div class="max-w-5xl mx-auto space-y-6">
        <header class="sx-page-header flex flex-wrap items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <button (click)="goBack()"
                    class="sx-btn bg-black/55 text-emerald-300 border border-emerald-700/70 hover:border-emerald-400 hover:bg-emerald-950/60 px-3 py-2 text-xs uppercase min-h-[40px]">
              &lt; BACK_TO_HUB
            </button>
            <div>
              <h1 class="text-xl sm:text-2xl font-black tracking-[0.2em] text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.35)]">
                SYSTEM SETTINGS
              </h1>
              <p class="sx-label text-cyan-400/70 mt-0.5">Substrata Display, Audio &amp; Save Data</p>
            </div>
          </div>
        </header>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="substrata-panel border p-5 space-y-3">
            <h2 class="sx-title sx-divider text-sm sm:text-base text-emerald-300">
              USER PROFILE
            </h2>
            <div class="sx-well flex justify-between items-center gap-3 p-2.5 text-xs">
              <span class="sx-label text-emerald-400/80">ID Alias</span>
              <span class="sx-readout text-white">{{ playerStore.profile().username }}</span>
            </div>
            <div class="sx-well flex justify-between items-center gap-3 p-2.5 text-xs">
              <span class="sx-label text-emerald-400/80">Net Address</span>
              <span class="text-cyan-200 min-w-0 break-all text-right">{{ playerStore.profile().email }}</span>
            </div>
          </div>

          <div class="substrata-panel border p-5 space-y-3">
            <h2 class="sx-title sx-divider text-sm sm:text-base text-emerald-300">
              CAREER STATISTICS
            </h2>
            <div class="sx-well flex justify-between items-center gap-3 p-2.5 text-xs">
              <span class="sx-label text-emerald-400/80">Time Online</span>
              <span class="sx-readout text-white">{{ playerStore.formattedPlayTime() }}</span>
            </div>
            <div class="sx-well flex justify-between items-center gap-3 p-2.5 text-xs">
              <span class="sx-label text-emerald-400">Victories</span>
              <span class="sx-readout text-emerald-300">{{ playerStore.stats().successfulRuns }}</span>
            </div>
            <div class="sx-well flex justify-between items-center gap-3 p-2.5 text-xs">
              <span class="sx-label text-rose-400">Defeats</span>
              <span class="sx-readout text-rose-300">{{ playerStore.stats().failedRuns }}</span>
            </div>
          </div>

          <!-- Canonical Substrata Display & Room Backdrops Toggle -->
          <div class="substrata-panel border p-5 md:col-span-2 space-y-4">
            <div class="sx-divider flex flex-wrap items-center justify-between gap-2">
              <h2 class="sx-title text-sm sm:text-base text-emerald-300">
                SUBSTRATA HOLOGRAPHIC HUD
              </h2>
              <span class="sx-chip border-cyan-500/60 bg-cyan-950/50 text-cyan-300"><span data-sx-decor class="sx-led"></span>
                ACTIVE THEME: SUBSTRATA
              </span>
            </div>

            <div class="sx-well flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4">
              <div class="space-y-1">
                <div class="sx-label font-bold text-cyan-300">Room Backdrops</div>
                <p class="text-xs text-emerald-100/75">
                  Display atmospheric Substrata bunker &amp; megacity room backdrops behind HUD panels. Turn OFF for pure-terminal / low-battery contrast mode.
                </p>
              </div>
              <button type="button"
                      (click)="toggleRoomBackdrops()"
                      data-testid="room-backdrops-toggle"
                      class="sx-btn px-4 py-2.5 border text-xs font-bold uppercase min-h-[42px] shrink-0"
                      [ngClass]="playerStore.roomBackdropsEnabled()
                        ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60'
                        : 'border-amber-500/70 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'">
                {{ playerStore.roomBackdropsEnabled() ? 'ROOM BACKDROPS: ON' : 'ROOM BACKDROPS: OFF' }}
              </button>
            </div>
          </div>

          <div class="substrata-panel border p-5 md:col-span-2 space-y-4">
            <h2 class="sx-title sx-divider text-sm sm:text-base text-emerald-300">
              COMBAT AUDIO (PROCEDURAL SFX)
            </h2>
            <div class="flex flex-col sm:flex-row sm:items-center gap-4">
              <button (click)="toggleMute()"
                      data-testid="audio-mute-toggle"
                      class="sx-btn px-4 py-2.5 border text-xs font-bold uppercase min-h-[42px] shrink-0"
                      [ngClass]="playerStore.audioMuted()
                        ? 'border-rose-700 bg-rose-950/40 text-rose-300'
                        : 'border-cyan-600 bg-cyan-950/40 text-cyan-300'">
                {{ playerStore.audioMuted() ? 'AUDIO: MUTED' : 'AUDIO: ON' }}
              </button>

              <div class="flex-1 space-y-1">
                <div class="flex justify-between text-xs">
                  <label for="audio-volume-slider" class="sx-label font-bold text-cyan-300">
                    Master SFX Volume
                  </label>
                  <span data-testid="audio-volume-value" class="sx-readout text-white">
                    {{ volumePercent() }}%
                  </span>
                </div>
                <input id="audio-volume-slider"
                       data-testid="audio-volume-slider"
                       type="range"
                       min="0"
                       max="100"
                       step="5"
                       [value]="volumePercent()"
                       (input)="onVolumeChange($event)"
                       class="w-full accent-cyan-400 cursor-pointer">
              </div>

              <button (click)="testAudio()"
                      data-testid="audio-test-button"
                      [disabled]="playerStore.audioMuted() || volumePercent() === 0"
                      class="sx-btn px-4 py-2.5 border border-cyan-700 bg-black/40 text-cyan-200 hover:bg-cyan-950/50 hover:border-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold uppercase min-h-[42px] shrink-0">
                TEST SFX
              </button>
            </div>
          </div>

          <div class="substrata-panel border p-5 md:col-span-2 space-y-3">
            <h2 class="sx-title sx-divider text-sm sm:text-base text-emerald-300">
              AUTO-SCRAP PROTOCOL
            </h2>
            <p class="text-xs text-emerald-200/80">
              Automatically convert incoming Polymer loot into Scrap after each strike.
            </p>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button (click)="setAutoScrap(0)"
                      [ngClass]="playerStore.autoScrapTier() === 0 ? 'bg-emerald-500 text-black border-emerald-300 shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]' : 'bg-black/60 text-emerald-300 border-emerald-900/60 hover:border-emerald-500'"
                      class="sx-btn border p-3 text-xs font-bold uppercase min-h-[42px]">
                OFF
              </button>
              <button (click)="setAutoScrap(1)"
                      [ngClass]="playerStore.autoScrapTier() === 1 ? 'bg-emerald-500 text-black border-emerald-300 shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]' : 'bg-black/60 text-emerald-300 border-emerald-900/60 hover:border-emerald-500'"
                      class="sx-btn border p-3 text-xs font-bold uppercase min-h-[42px]">
                TIER I (25%)
              </button>
              <button (click)="setAutoScrap(2)"
                      [ngClass]="playerStore.autoScrapTier() === 2 ? 'bg-emerald-500 text-black border-emerald-300 shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]' : 'bg-black/60 text-emerald-300 border-emerald-900/60 hover:border-emerald-500'"
                      class="sx-btn border p-3 text-xs font-bold uppercase min-h-[42px]">
                TIER II (50%)
              </button>
              <button (click)="setAutoScrap(3)"
                      [ngClass]="playerStore.autoScrapTier() === 3 ? 'bg-emerald-500 text-black border-emerald-300 shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]' : 'bg-black/60 text-emerald-300 border-emerald-900/60 hover:border-emerald-500'"
                      class="sx-btn border p-3 text-xs font-bold uppercase min-h-[42px]">
                TIER III (75%)
              </button>
            </div>
          </div>

          <!-- Save Data Reset -->
          <div class="substrata-panel sx-accent-rose border border-rose-900/60 p-5 md:col-span-2 space-y-3">
            <h2 class="sx-title sx-divider text-sm sm:text-base text-rose-400">
              SAVE DATA MANAGEMENT
            </h2>
            <p class="text-xs text-gray-300">
              Wipes resources, career runs, unlocked Genesis blueprints, and resets to the Starter Kit.
            </p>

            @if (!confirmReset()) {
              <button (click)="confirmReset.set(true)"
                      class="sx-btn px-4 py-2.5 border border-rose-700 bg-black/40 text-rose-300 hover:bg-rose-950/50 hover:border-rose-400 text-xs font-bold uppercase min-h-[42px]">
                RESET SAVE DATA
              </button>
            } @else {
              <div class="flex flex-wrap items-center gap-3">
                <button (click)="performReset()"
                        class="sx-btn px-4 py-2.5 border border-rose-400 bg-rose-600 text-white hover:bg-rose-500 text-xs font-bold uppercase min-h-[42px]">
                  CONFIRM FULL RESET
                </button>
                <button (click)="confirmReset.set(false)"
                        class="sx-btn px-4 py-2.5 border border-gray-600 text-gray-300 hover:bg-gray-800 text-xs font-bold uppercase min-h-[42px]">
                  CANCEL
                </button>
              </div>
            }

            @if (resetCompleteMessage()) {
              <p class="text-xs text-emerald-400 font-bold">
                {{ resetCompleteMessage() }}
              </p>
            }
          </div>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Settings {
  private readonly router = inject(Router);
  readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly researchService = inject(ResearchService);
  private readonly missionStore = inject(MissionStore);
  private readonly combatAudio = inject(CombatAudioService);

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

  goBack(): void {
    this.router.navigate(['/hub']);
  }

  setAutoScrap(tier: number): void {
    this.playerStore.setAutoScrapTier(tier);
  }

  performReset(): void {
    clearAllSavedData();
    this.playerStore.resetProgress();
    this.workshopStore.resetWorkshop();
    this.researchService.resetProjects();
    this.missionStore.refreshContracts();
    this.confirmReset.set(false);
    this.resetCompleteMessage.set('Save data reset to Starter Kit.');
  }
}
