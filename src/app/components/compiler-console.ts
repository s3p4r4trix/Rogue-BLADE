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
    <div class="mt-4 pt-4 border-t border-green-800 space-y-3">
      <div class="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2">
        <h3 class="text-xs font-bold text-green-500 uppercase">System Console</h3>
        <div class="grid grid-cols-2 sm:flex gap-2">
          <button (click)="compileCode()"
                  [disabled]="!workshopStore.isSystemValid()"
                  class="px-4 py-2 font-bold text-xs uppercase border transition-colors min-h-[42px]"
                  [ngClass]="workshopStore.isSystemValid()
                    ? 'bg-green-600 text-black border-green-400 hover:bg-green-500'
                    : 'bg-red-900/30 text-red-400 border-red-800 cursor-not-allowed opacity-60'">
            {{ workshopStore.isSystemValid() ? 'UPLOAD GAMBITS' : 'HW / SLOT ERROR' }}
          </button>

          <button (click)="deploy()"
                  class="px-4 py-2 font-bold text-xs uppercase border border-red-600 bg-red-900/30 text-red-300 hover:bg-red-800/50 min-h-[42px]">
            COMBAT DEPLOY
          </button>
        </div>
      </div>

      <div #consoleEl class="h-24 bg-[#0a0a0a] border border-green-900 p-2 text-xs overflow-y-auto font-mono space-y-1">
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
