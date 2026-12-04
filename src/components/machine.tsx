/**
 * @module components/machine
 *
 * Machine data, rendered as machine data.
 *
 * The design language splits type semantically: sans for anything a human
 * wrote to a human, mono for anything a machine emitted (counts, issue
 * numbers, repository slugs, timestamps, keys). That split only holds if it is
 * enforced in one place instead of left to each call site, so every machine
 * value in the app goes through here.
 *
 * Numerals are tabular by default. A proportional `1` in a right-aligned age
 * column makes the column visibly ragged, which is exactly the kind of drift a
 * dense queue cannot afford.
 */
import { cn } from "@/lib/utils";

interface MachineProps extends React.ComponentProps<"span"> {
  /** Skip tabular figures for a value that never sits in a column. */
  proportional?: boolean;
}

/**
 * Renders a machine value in mono with tabular figures.
 *
 * @param props - {@link MachineProps}
 */
export function Machine({ className, proportional = false, ...props }: MachineProps) {
  return (
    <span className={cn("font-mono", !proportional && "tabular-nums", className)} {...props} />
  );
}

interface KbdProps extends React.ComponentProps<"kbd"> {
  /** Renders the keycap at the dense size used inside rows and footers. */
  compact?: boolean;
}

/**
 * A keycap.
 *
 * Uses the real `kbd` element so assistive technology announces it as input
 * rather than as text, and so the visual language of a key is one component
 * rather than a class string repeated at every call site.
 *
 * @param props - {@link KbdProps}
 */
export function Kbd({ className, compact = false, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center rounded border border-border bg-muted font-mono font-medium text-muted-foreground",
        compact
          ? "h-4 min-w-4 px-1 text-[10px] leading-none"
          : "h-5 min-w-5 px-1.5 text-[11px] leading-none",
        className
      )}
      {...props}
    />
  );
}
