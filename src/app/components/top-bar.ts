import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PlayerStore } from '../services/player.store';

@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <header class="sticky top-0 z-50 w-full bg-[#040a0e]/92 border-b border-emerald-800/60 backdrop-blur-sm px-3 sm:px-6 py-2.5">
      <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <a routerLink="/hub" class="font-black tracking-widest text-emerald-400 hover:text-emerald-300 uppercase whitespace-nowrap">
          ROGUE:BLADE
        </a>

        <div class="flex items-center gap-3 sm:gap-5 flex-wrap">
          <div class="flex items-center gap-1" title="Credits">
            <span class="text-emerald-300/60 uppercase">CR:</span>
            <span class="font-bold text-amber-400">{{ playerStore.resources().credits | number }}</span>
          </div>
          <div class="flex items-center gap-1" title="Polymer">
            <span class="text-emerald-300/60 uppercase">PLY:</span>
            <span class="font-bold text-cyan-400">{{ playerStore.resources().polymer | number }}</span>
          </div>
          <div class="flex items-center gap-1" title="Scrap">
            <span class="text-emerald-300/60 uppercase">SCR:</span>
            <span class="font-bold text-orange-400">{{ playerStore.resources().scrap | number }}</span>
          </div>

          <a routerLink="/settings"
             class="bg-black/60 border border-emerald-800/70 hover:border-cyan-400 text-emerald-100 px-2.5 py-1.5 transition-colors tracking-wider inline-flex items-center gap-1.5 min-h-[36px]">
            <span class="text-cyan-400">⚙</span>
            <span class="hidden sm:inline">SETTINGS</span>
          </a>
        </div>
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TopBar {
  readonly playerStore = inject(PlayerStore);
}
