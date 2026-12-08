import { CanDeactivateFn } from '@angular/router';

/** A routed view that may need the player's confirmation before it can be left. */
export interface LeaveConfirmable {
  /** Resolves true when navigation may continue, false to stay on the page. */
  confirmLeave(): boolean | Promise<boolean>;
}

/**
 * Asks the active view before any navigation away from it: the `Base` link, a settlement
 * button, or the browser Back button. WHY a guard instead of a click handler: leaving mid-fight
 * must always count as a retreat (game_design §12.6), and only a guard covers every exit,
 * including Back, with one rule. The view owns the dialog; the guard only waits for its answer.
 */
export const leaveConfirmGuard: CanDeactivateFn<LeaveConfirmable> = (view) => view.confirmLeave();
