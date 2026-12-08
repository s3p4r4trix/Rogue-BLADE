/**
 * Single registry of the Substrata rooms the player navigates between.
 *
 * WHY: Before this registry every room page hand-picked its own cross-links (Workshop linked to
 * Rogue OS and Strike, Rogue OS only to Workshop, Genesis only to Workshop), so the player could
 * never learn a stable mental map. The phone bottom tab bar and the desktop top-bar navigation
 * both render from this one list, which keeps order, wording, and icons identical everywhere.
 */
export interface RoomNavigationEntry {
  /** Router path without a leading slash. */
  readonly path: string;
  /** Full room name shown on desktop navigation. */
  readonly label: string;
  /** Short name that fits a 375px-wide five-tab bar. */
  readonly shortLabel: string;
  /** One-line plain-language purpose, used as the link's accessible description. */
  readonly purpose: string;
  /** SVG path data drawn on a 24x24 viewBox with a 1.75 stroke. */
  readonly iconPath: string;
}

export const ROOM_NAVIGATION: readonly RoomNavigationEntry[] = [
  {
    path: 'hub',
    label: 'Base',
    shortLabel: 'Base',
    purpose: 'Overview of your squad and what to do next',
    iconPath: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5',
  },
  {
    path: 'hardware',
    label: 'Workshop',
    shortLabel: 'Workshop',
    purpose: 'Equip parts and choose the chassis for each drone',
    iconPath: 'M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4z',
  },
  {
    path: 'routine',
    label: 'Gambits',
    shortLabel: 'Gambits',
    purpose: 'Program the IF / THEN rules your drones follow in combat',
    iconPath: 'M8 6 3 12l5 6M16 6l5 6-5 6M13.5 4l-3 16',
  },
  {
    path: 'genesis',
    label: 'Research',
    shortLabel: 'Research',
    purpose: 'Spend resources to unlock parts, drone bays, and AI modules',
    iconPath: 'M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 14h9',
  },
  {
    path: 'liberation',
    label: 'Missions',
    shortLabel: 'Missions',
    purpose: 'Pick a contract and deploy your squad',
    iconPath: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  },
];
