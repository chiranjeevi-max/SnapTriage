/**
 * @module inbox/components/filter-chip
 *
 * One active narrowing, removable.
 *
 * The chip bar exists so the user can see and undo each narrowing without
 * opening a select and remembering which value it holds. The remove button is
 * a real button with its own accessible name, because "the X icon" is not a
 * name a screen reader can act on.
 */
"use client";

import { X } from "lucide-react";

interface FilterChipProps {
  /** What the narrowing is, in the user's words. */
  label: string;
  /** Called when the chip's remove button is pressed. */
  onRemove: () => void;
  /** Accessible name for the remove button, e.g. "Clear the Dismissed filter". */
  removeLabel: string;
}

/**
 * A removable narrowing.
 *
 * @param props - {@link FilterChipProps}
 */
export function FilterChip({ label, onRemove, removeLabel }: FilterChipProps) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-card py-0.5 pl-2.5 pr-1 text-xs">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
