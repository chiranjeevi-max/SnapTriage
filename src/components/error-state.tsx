/**
 * @module components/error-state
 *
 * A failure, stated as a failure.
 *
 * The product's worst current behaviour is a provider failure that renders as
 * an empty list: the user reads "your account has no repositories" while the
 * request actually returned 500, and concludes their account is wrong instead
 * of retrying. This component exists so that can never happen: it names what
 * failed, why (when the reason is known), and exactly one next action.
 *
 * Copy rules: no blame, no "Oops", no raw stack traces. The provider's own
 * sentence is quoted only when it is written for a human.
 */
import { AlertTriangle, Lock, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** The three failure shapes the app distinguishes. */
export type ErrorKind = "recoverable" | "fatal" | "partial";

interface ErrorStateProps {
  /** Which failure shape this is. */
  kind?: ErrorKind;
  /** What failed, in one line. */
  title: string;
  /** Why, in plain words, when that is known. */
  description?: string;
  /** The one next action. */
  action?: React.ReactNode;
  /** A second, quieter action such as "Reconnect". */
  secondaryAction?: React.ReactNode;
  /** Extra classes for the wrapper. */
  className?: string;
}

const ICONS: Record<ErrorKind, React.ReactNode> = {
  recoverable: <WifiOff className="h-5 w-5" />,
  partial: <AlertTriangle className="h-5 w-5" />,
  fatal: <Lock className="h-5 w-5" />,
};

/**
 * Panel-sized error with a single clear next step.
 *
 * @param props - {@link ErrorStateProps}
 */
export function ErrorState({
  kind = "recoverable",
  title,
  description,
  action,
  secondaryAction,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn("flex flex-col items-center justify-center px-6 py-16 text-center", className)}
    >
      <div
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-full border",
          kind === "fatal"
            ? "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
            : "border-[var(--warning)]/30 bg-[var(--warning)]/10 text-[var(--warning)]"
        )}
      >
        {ICONS[kind]}
      </div>
      <p className="mt-4 text-base font-medium">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
