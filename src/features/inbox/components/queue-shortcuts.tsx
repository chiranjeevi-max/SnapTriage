/**
 * @module inbox/components/queue-shortcuts
 *
 * The queue's footer strip.
 *
 * The shortcut overlay is the reference, but it is only reachable if the user
 * already knows `?`. This strip teaches precisely one thing: that the reference
 * exists. It also carries the reading position, which is the one fact about the
 * queue that changes as the user works and has nowhere else to live.
 *
 * The full key list lives in the overlay, where it is complete and searchable.
 * Repeating it here made the footer a second copy that could drift.
 */
"use client";

import { Kbd } from "@/components/machine";
import { useKeyboardStore } from "@/features/keyboard";

interface QueueShortcutsProps {
  /** Where the cursor is, e.g. "12 of 247". */
  position?: string | null;
  /** Select every visible issue, or clear when all are selected. */
  onSelectAll?: () => void;
}

/**
 * A 28px strip carrying the reading position and the reference affordance.
 *
 * @param props - {@link QueueShortcutsProps}
 * @returns The footer element, or nothing below the small-screen breakpoint.
 */
export function QueueShortcuts({ position, onSelectAll }: QueueShortcutsProps) {
  const toggleOverlay = useKeyboardStore((state) => state.toggleOverlay);

  return (
    <div className="hidden h-7 shrink-0 items-center gap-3 border-t bg-card px-4 text-[11px] text-muted-foreground sm:flex">
      {position && (
        <span className="font-mono tabular-nums" aria-live="polite">
          {position}
        </span>
      )}
      {onSelectAll && (
        <button
          type="button"
          onClick={onSelectAll}
          className="rounded px-1 py-0.5 underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          Select all
        </button>
      )}
      <button
        type="button"
        onClick={toggleOverlay}
        className="ml-auto inline-flex items-center gap-1.5 rounded px-1 py-0.5 underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <Kbd compact>?</Kbd>
        Shortcuts
      </button>
    </div>
  );
}
