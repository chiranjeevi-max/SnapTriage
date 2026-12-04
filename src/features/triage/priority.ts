/**
 * @module triage/priority
 *
 * Display metadata for triage priorities.
 *
 * Shared by the inbox list, the issue detail, the bulk action bar, and the
 * landing page demo so every surface speaks the same colour language. The
 * light-theme values are darker than the dark-theme ones because a 400-weight
 * tint on a pale surface does not hold its contrast.
 *
 * The chip tints live in `tokens.css` as `--priority-p0-*` pairs, so the queue
 * rail, the triage control, and the landing demo cannot drift apart. Every pair
 * was measured: the weakest clears 6.29:1.
 */

/** One priority level and everything needed to display it. */
export interface PriorityOption {
  /** Priority value, `0` (P0) through `3` (P3). */
  value: number;
  /** Short badge text, e.g. "P1". */
  label: string;
  /** Full name, e.g. "P1 High". */
  name: string;
  /** Tailwind classes for a standalone picker chip. */
  className: string;
  /** Key that sets this priority. */
  key: string;
}

/** Priority metadata, keyed by priority number. */
export const priorityLabels: Record<number, PriorityOption> = {
  0: {
    value: 0,
    label: "P0",
    name: "P0 Critical",
    className:
      "border-[var(--priority-p0-text)]/30 bg-[var(--priority-p0-surface)] text-[var(--priority-p0-text)]",
    key: "1",
  },
  1: {
    value: 1,
    label: "P1",
    name: "P1 High",
    className:
      "border-[var(--priority-p1-text)]/30 bg-[var(--priority-p1-surface)] text-[var(--priority-p1-text)]",
    key: "2",
  },
  2: {
    value: 2,
    label: "P2",
    name: "P2 Medium",
    className:
      "border-[var(--priority-p2-text)]/30 bg-[var(--priority-p2-surface)] text-[var(--priority-p2-text)]",
    key: "3",
  },
  3: {
    value: 3,
    label: "P3",
    name: "P3 Low",
    className:
      "border-[var(--priority-p3-text)]/30 bg-[var(--priority-p3-surface)] text-[var(--priority-p3-text)]",
    key: "4",
  },
};

/** Priority options in display order, P0 first. */
export const priorityOptions: PriorityOption[] = [0, 1, 2, 3].map((value) => priorityLabels[value]);
