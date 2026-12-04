/**
 * @module components/icons/snap-mark
 * SnapTriage wordmark glyph: two issue streams merging into one queue.
 */

interface SnapMarkProps {
  className?: string;
}

/** Renders the mark in the surrounding text colour. */
export function SnapMark({ className }: SnapMarkProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 16h8l16 16h16M12 48h8l16-16" />
    </svg>
  );
}
