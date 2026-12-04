/**
 * @module inbox/components/issue-list
 *
 * Scrollable list of issues shown in the left pane of the inbox split view.
 *
 * The row is the product's primary surface, so its geometry is fixed:
 *
 *   ┌──────┬──────────────────────────────────────────────────┐
 *   │      │ Title, clamped by density                        │
 *   │ rail │ owner/repo · #412 · author ·            2d       │
 *   │ 28px │                                                  │
 *   └──────┴──────────────────────────────────────────────────┘
 *
 * The rail is always 28px whether or not a row has a priority, and the meta
 * line is indented to the title's x, so a title never moves depending on row
 * content.
 *
 * The repository is elided to an em dash when it repeats the row above, so a
 * queue from one repository does not print the same truncated slug on every
 * line, and the full name stays in `title`.
 */
"use client";

import { useEffect, useRef, memo } from "react";
import Link from "next/link";
import { measureElement, useVirtualizer } from "@tanstack/react-virtual";
import { CircleDot, MessageSquare, SearchX, CheckCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Machine } from "@/components/machine";
import { cn, formatRelativeTime } from "@/lib/utils";
import { priorityLabels } from "@/features/triage/priority";
import { shortenRepoName } from "@/features/repos/repo-label";
import type { IssueWithTriage } from "@/features/inbox/use-issues";

const EMPTY_SELECTED = new Set<string>();
const ESTIMATED_ROW_HEIGHT = 52;

interface IssueListProps {
  issues: IssueWithTriage[];
  selectedIndex: number;
  onSelect: (issue: IssueWithTriage) => void;
  isLoading: boolean;
  selectedIds?: Set<string>;
  onToggleSelected?: (issueId: string) => void;
  /** Repository id → full name, so a cross-repo queue can say where a row is from. */
  repoNames?: ReadonlyMap<string, string>;
  /** The active narrowing, in user-facing words, when the queue is empty. */
  narrowedBy?: string[];
  /** Clears the search and filter that produced an empty queue. */
  onClearNarrowing?: () => void;
  /** The list failed to load, as opposed to loading or being empty. */
  error?: Error | null;
  /** Retries the failed load. */
  onRetry?: () => void;
  /**
   * Whether any repository is connected.
   *
   * This is what separates the two empty states: a queue with no repositories
   * needs onboarding, and a queue with repositories and no issues is caught up.
   */
  hasRepositories?: boolean;
  /** How many rows the density control has chosen. Used for the skeleton. */
  skeletonCount?: number;
}

/**
 * Scrollable issue list with loading skeletons, an error state, and the three
 * distinct empty states.
 */
export function IssueList({
  issues,
  selectedIndex,
  onSelect,
  isLoading,
  selectedIds = EMPTY_SELECTED,
  onToggleSelected,
  repoNames,
  narrowedBy,
  onClearNarrowing,
  error,
  onRetry,
  hasRepositories = true,
  skeletonCount = 10,
}: IssueListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: isLoading ? 0 : issues.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    // Hidden panes report zero; caching that makes restored rows shift the queue.
    measureElement: (element, entry, instance) =>
      measureElement(element, entry, instance) || ESTIMATED_ROW_HEIGHT,
    overscan: 8,
  });

  useEffect(() => {
    if (selectedIndex >= 0 && issues.length > 0) {
      virtualizer.scrollToIndex(selectedIndex, { align: "auto" });
    }
  }, [selectedIndex, virtualizer, issues.length]);

  if (isLoading) {
    return (
      <div className="p-0" aria-busy="true" aria-label="Loading issues">
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <div
            key={i}
            className="flex items-start gap-3 border-b border-border px-4 py-2"
            style={{ minHeight: "var(--queue-row-height, 52px)" }}
          >
            <Skeleton className="h-4 w-7 shrink-0" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        kind="recoverable"
        title="Could not load the queue"
        description={
          error.message.includes("(")
            ? `${error.message}. Nothing was lost; retry when the provider is reachable.`
            : "The request failed before any issues arrived. Nothing was lost."
        }
        action={
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        }
        className="h-full"
      />
    );
  }

  if (issues.length === 0) {
    // Four different facts, four different screens. Telling a user with a
    // thousand issues to connect a repository, at the moment a search hid them
    // all, is a false diagnosis with no way back.
    if (narrowedBy && narrowedBy.length > 0) {
      return (
        <EmptyState
          icon={<SearchX className="h-5 w-5" />}
          title="No issues match"
          description={`Nothing matches ${narrowedBy.join(" and ")}.`}
          action={
            <Button size="sm" variant="outline" onClick={onClearNarrowing}>
              Clear search and filters
            </Button>
          }
          className="h-full"
        />
      );
    }
    if (!hasRepositories) {
      return (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5" />}
          title="No issues to triage"
          description="Connect a repository and its open issues arrive here, newest first."
          action={
            <Button asChild size="sm">
              <Link href="/repos">Connect a repository</Link>
            </Button>
          }
          className="h-full"
        />
      );
    }
    return (
      <EmptyState
        icon={<CheckCheck className="h-5 w-5" />}
        title="All caught up"
        description="No open issues in the repositories you follow. New ones appear here after a check."
        action={
          onRetry ? (
            <Button size="sm" variant="outline" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Check for new issues
            </Button>
          ) : undefined
        }
        className="h-full"
      />
    );
  }

  const selectedIssue = issues[selectedIndex];

  return (
    <>
      {/* j/k moves the selection without moving DOM focus, so the row change is
          silent to a screen reader. This polite region is the announcement; the
          list itself stays a list rather than pretending to be a focused
          listbox that it is not. */}
      <div aria-live="polite" className="sr-only">
        {selectedIssue ? `Selected issue: ${selectedIssue.title}` : ""}
      </div>
      <div ref={parentRef} className="h-full overflow-auto" role="list" aria-label="Issue queue">
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const issue = issues[virtualItem.index];
            const fullRepoName = repoNames?.get(issue.repoId) ?? null;
            const previousRepoId =
              virtualItem.index > 0 ? issues[virtualItem.index - 1].repoId : null;
            return (
              <div
                key={virtualItem.key}
                ref={virtualizer.measureElement}
                data-index={virtualItem.index}
                role="listitem"
                aria-setsize={issues.length}
                aria-posinset={virtualItem.index + 1}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                <IssueRow
                  issue={issue}
                  isSelected={virtualItem.index === selectedIndex}
                  onSelect={onSelect}
                  isSelectedForBulk={selectedIds.has(issue.id)}
                  anySelected={selectedIds.size > 0}
                  onToggleSelected={onToggleSelected}
                  repoName={fullRepoName}
                  repeatsPreviousRepo={fullRepoName !== null && previousRepoId === issue.repoId}
                />
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/** One queue row. */
// Changing the selection index re-renders only the newly selected row and the
// previously selected one (O(1)) instead of all rows (O(N)).
const IssueRow = memo(function IssueRow({
  issue,
  isSelected,
  onSelect,
  isSelectedForBulk,
  anySelected,
  onToggleSelected,
  repoName,
  repeatsPreviousRepo,
}: {
  issue: IssueWithTriage;
  isSelected: boolean;
  onSelect: (issue: IssueWithTriage) => void;
  isSelectedForBulk: boolean;
  /** Whether bulk selection is active anywhere, which reveals every checkbox. */
  anySelected?: boolean;
  onToggleSelected?: (issueId: string) => void;
  repoName?: string | null;
  repeatsPreviousRepo?: boolean;
}) {
  const priority = issue.triage?.priority != null ? priorityLabels[issue.triage.priority] : null;
  const held = issue.triage?.batchPending === true;
  const stateLabel = issue.state === "open" ? "Open issue" : "Closed issue";

  return (
    <div
      className="queue-row group/row"
      data-selected={isSelected ? "true" : undefined}
      data-held={held ? "true" : undefined}
    >
      {/* 28px rail, always present. This is what keeps every title on one x. */}
      <div className="queue-rail">
        {priority ? (
          <span
            className="queue-priority"
            data-priority={issue.triage?.priority}
            aria-label={`Priority ${priority.name}`}
          >
            {priority.label}
          </span>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>

      <button
        type="button"
        aria-current={isSelected ? "true" : undefined}
        aria-describedby={`issue-meta-${issue.id}`}
        onClick={() => onSelect(issue)}
        // `leading-none` and `gap-0` keep the button from contributing its own
        // inherited line box and flex gap: without them the 20px title line and
        // 16px meta line sat inside a 21.7px leaded box, and every 52px row
        // measured 55. The density scale is exact or it is not a scale.
        className={cn(
          "queue-row-button flex min-w-0 flex-1 flex-col gap-0 rounded-sm bg-transparent p-0 text-left leading-none",
          isSelected ? "text-foreground" : "text-foreground"
        )}
      >
        <span className="queue-title">{issue.title}</span>
        <span className="queue-meta" id={`issue-meta-${issue.id}`}>
          <CircleDot
            className={cn(
              "h-3 w-3 shrink-0",
              issue.state === "open" ? "text-[var(--state-open)]" : "text-muted-foreground/60"
            )}
            aria-hidden="true"
          />
          <span className="sr-only">{stateLabel}. </span>
          {onToggleSelected && (
            <input
              type="checkbox"
              aria-label={
                repoName
                  ? `Select ${shortenRepoName(repoName)} #${issue.number}`
                  : `Select issue #${issue.number}`
              }
              // One tab stop per row (the row button). Bulk selection keeps the X
              // shortcut and the visible Select all control; the checkbox stays
              // pointer-accessible without doubling a 1,000-row tab walk.
              tabIndex={-1}
              checked={isSelectedForBulk}
              onClick={(event) => event.stopPropagation()}
              onChange={() => onToggleSelected(issue.id)}
              // The box is a second affordance for a decision the keyboard and
              // the footer already own. Showing 15 unchecked boxes puts a control
              // in front of every title; showing them only once selection mode is
              // live keeps the queue a reading surface. The hover reveal is gated
              // on a fine pointer, because a touch device never hovers and would
              // otherwise paint every box forever.
              className={cn(
                "pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100 h-3.5 w-3.5 shrink-0 accent-[var(--foreground)] transition-opacity",
                isSelectedForBulk || anySelected ? "opacity-100" : "opacity-0"
              )}
            />
          )}
          {repoName && (
            <span
              className="queue-meta-repo"
              title={repoName}
              aria-label={repeatsPreviousRepo ? undefined : repoName}
            >
              {repeatsPreviousRepo ? "—" : shortenRepoName(repoName, 34)}
            </span>
          )}
          <Machine className="shrink-0">#{issue.number}</Machine>
          {issue.author && (
            <span className="queue-meta-author min-w-0 truncate" title={issue.author}>
              {issue.author}
            </span>
          )}
          {held && (
            <span className="shrink-0 text-[var(--warning)]" title="Held until you write changes">
              held
            </span>
          )}
          <Machine className="queue-meta-age">{formatRelativeTime(issue.updatedAt)}</Machine>
        </span>
      </button>
    </div>
  );
});
