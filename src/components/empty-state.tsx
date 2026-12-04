/**
 * @module components/empty-state
 *
 * The shared empty state. An empty screen is an invitation to act, so the
 * pattern is always the same: a glyph, a line about what is missing, and the
 * next step when there is one.
 *
 * An empty state is not an error state. This component never renders a
 * failure; `error-state.tsx` owns that, because a user reading "nothing here"
 * when something actually broke will not retry.
 */
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  /** Glyph shown above the title. */
  icon: React.ReactNode;
  /** What is missing, in one line. */
  title: string;
  /** Renders the title as a page heading instead of a line of text. */
  titleAs?: "h1" | "h2" | "p";
  /** What to do about it. */
  description?: string;
  /** The next step, usually a button. */
  action?: React.ReactNode;
  /** A quiet line under the action, e.g. the three keys for the first decision. */
  hint?: React.ReactNode;
  /** Extra classes for the wrapper. */
  className?: string;
}

/**
 * Centered empty state with an optional call to action.
 *
 * @param props - {@link EmptyStateProps}
 */
export function EmptyState({
  icon,
  title,
  titleAs = "p",
  description,
  action,
  hint,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn("flex flex-col items-center justify-center px-6 py-16 text-center", className)}
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
        {icon}
      </div>
      {titleAs === "h1" ? (
        <h1 className="mt-4 text-lg font-semibold">{title}</h1>
      ) : titleAs === "h2" ? (
        <h2 className="mt-4 text-base font-semibold tracking-normal">{title}</h2>
      ) : (
        <p className="mt-4 text-base font-medium">{title}</p>
      )}
      {description && (
        <p className="mt-1.5 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
      {hint && <div className="mt-6 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
