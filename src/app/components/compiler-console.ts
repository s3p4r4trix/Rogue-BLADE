import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  viewChild
} from '@angular/core';
import { Router } from '@angular/router';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-compiler-console',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="mt-4 pt-4 space-y-3 bg-[linear-gradient(90deg,rgba(52,211,153,0.5),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
      <div class="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2">
        <h3 class="sx-title text-xs text-emerald-400">System Console</h3>
        <div class="grid grid-cols-2 sm:flex gap-2">
          <button (click)="compileCode()"
                  [disabled]="!workshopStore.isSystemValid()"
                  class="sx-btn px-4 py-2 font-bold text-xs uppercase border min-h-[42px]"
                  [ngClass]="workshopStore.isSystemValid()
                    ? 'bg-emerald-500 text-black border-emerald-300 hover:bg-emerald-400 shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]'
                    : 'bg-red-900/30 text-red-400 border-red-800 cursor-not-allowed opacity-60'">
            {{ workshopStore.isSystemValid() ? 'UPLOAD GAMBITS' : 'HW / SLOT ERROR' }}
          </button>

          <button (click)="deploy()"
                  class="sx-btn px-4 py-2 font-bold text-xs uppercase border border-rose-600 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 hover:border-rose-400 min-h-[42px]">
            COMBAT DEPLOY
          </button>
        </div>
      </div>

      <div #consoleEl class="sx-well h-24 bg-black/85 border-emerald-900/70 p-2.5 text-[11px] leading-relaxed text-emerald-300/90 overflow-y-auto font-mono space-y-1">
        @for (log of logs(); track $index) {
          <div>{{ log }}</div>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CompilerConsole {
  readonly workshopStore = inject(WorkshopStore);
  private readonly router = inject(Router);
  private readonly consoleEl = viewChild<ElementRef<HTMLDivElement>>('consoleEl');

  readonly logs = this.workshopStore.systemLogs;

  constructor() {
    effect(() => {
      this.logs();
      const element = this.consoleEl()?.nativeElement;
      if (element) {
        element.scrollTop = element.scrollHeight;
      }
    });
  }

  compileCode(): void {
    this.workshopStore.compileCode();
  }

  deploy(): void {
    this.router.navigate(['/liberation']);
  }
}
