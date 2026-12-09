/**
 * @module inbox/components/inbox-view
 *
 * Renders the workbench's queue, reading pane, and triage controls.
 */
"use client";

import { useEffect, useMemo, useCallback, useState } from "react";
import { BellRing, BookmarkPlus, List } from "lucide-react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/segmented-control";
import { SelectField } from "@/components/select-field";
import { Machine } from "@/components/machine";
import { DensityControl } from "@/features/inbox/components/density-control";
import { FilterChip } from "@/features/inbox/components/filter-chip";
import { useDensity } from "@/features/inbox/use-density";
import { cn } from "@/lib/utils";
import { IssueList } from "@/features/inbox/components/issue-list";
import { IssueDetail } from "@/features/inbox/components/issue-detail";
import { QueueShortcuts } from "@/features/inbox/components/queue-shortcuts";
import { useConnectedRepos } from "@/features/repos/use-connected-repos";
import { repoNameMap } from "@/features/repos/repo-label";
import { useIssue, useIssues } from "@/features/inbox/use-issues";
import { useInboxWorkbench, type InboxSurface } from "@/features/inbox/use-inbox-workbench";
import { useIssueFilter } from "@/features/inbox/use-issue-filter";
import { useIssueQuery } from "@/features/inbox/use-issue-query";
import { filterByQuery } from "@/features/inbox/issue-query";
import { useIssueSort } from "@/features/inbox/use-issue-sort";
import { ISSUE_SORTS, sortIssues, type IssueSort } from "@/features/inbox/issue-sort";
import { filterIssues, ISSUE_FILTERS } from "@/features/inbox/issue-filters";
import { useSavedViews, useSaveCurrentView } from "@/features/inbox/use-saved-views";
import { useBulkTriage } from "@/features/triage/use-bulk-triage";
import { priorityOptions } from "@/features/triage/priority";
import {
  useKeyboardStore,
  useKeyboardShortcuts,
  CommandPalette,
  ShortcutOverlay,
  Kbd,
} from "@/features/keyboard";
import {
  LabelPicker,
  AssigneePicker,
  SnoozePicker,
  BatchStatusBar,
  SyncStatus,
} from "@/features/triage";
import { PresetPicker } from "@/features/presets";
import { FollowUpView } from "@/features/follow-up";

/** The toolbar toggle's options. */
const SURFACES: Array<{ value: InboxSurface; label: string; icon: React.ReactNode }> = [
  { value: "queue", label: "Queue", icon: <List className="h-3 w-3" /> },
  { value: "follow-ups", label: "Follow-ups", icon: <BellRing className="h-3 w-3" /> },
];

const PICKERS = {
  labels: LabelPicker,
  assignees: AssigneePicker,
  snooze: SnoozePicker,
};

export function InboxView() {
  const { data: issues, isLoading, isFetching, error, refetch } = useIssues();
  const [filter, setFilter] = useIssueFilter();
  const [queryText, setQueryText, query] = useIssueQuery();
  const [sort, setSort] = useIssueSort();
  const density = useDensity();
  const [namingView, setNamingView] = useState(false);
  const [viewName, setViewName] = useState("");
  const [savedViewId, setSavedViewId] = useState("");
  const bulkTriage = useBulkTriage();
  const { data: savedViews } = useSavedViews();
  const saveCurrentView = useSaveCurrentView();

  const issueList = useMemo(() => issues ?? [], [issues]);
  // The rows and the pane name their repository from the same connected-repo
  // list the sidebar already loads. The queue payload carries `repoId` only, and
  // a second per-issue request for its name would be a request per row.
  const { data: connectedRepos } = useConnectedRepos();
  const repoNames = useMemo(() => repoNameMap(connectedRepos ?? []), [connectedRepos]);
  // The query narrows first, so the count, the virtualizer, and the keyboard all
  // read the same visible list. Applying it after `filterIssues` would leave the
  // two disagreeing about what is on screen.
  const searchedIssues = useMemo(() => filterByQuery(issueList, query), [issueList, query]);
  // Sorting comes last so the visible order is the order the keyboard walks and
  // the virtualizer renders.
  const sortedIssues = useMemo(() => sortIssues(searchedIssues, sort), [searchedIssues, sort]);
  const filteredIssues = useMemo(() => filterIssues(sortedIssues, filter), [sortedIssues, filter]);

  const showAll = useCallback(() => setFilter("all"), [setFilter]);
  const {
    surface,
    selectSurface,
    shownIssues,
    selectedIndex,
    queueIssue,
    readingTarget,
    detailOpen,
    mobileDetailOpen,
    selectIssue,
    openDetail,
    closeDetail,
    moveSelection,
    openFollowUp,
    undoAllowed,
    selectedIds,
    visibleSelectedIds,
    toggleSelection,
    clearSelection,
    selectAllVisible,
    bulkConfirmOpen,
    setBulkConfirmOpen,
  } = useInboxWorkbench(filteredIssues, sortedIssues, error !== null, showAll);

  const toggleOverlay = useKeyboardStore((state) => state.toggleOverlay);
  const triagePicker = useKeyboardStore((state) => state.triagePicker);
  const setTriagePicker = useKeyboardStore((state) => state.setTriagePicker);
  const pickerRow = issueList.find((row) => row.id === triagePicker?.issueId);
  const pickerDetail = useIssue(pickerRow ? undefined : triagePicker?.issueId);
  const pickerIssue = pickerRow ?? pickerDetail.data ?? null;
  const presetsOpen = triagePicker?.kind === "presets";
  const Picker =
    triagePicker && triagePicker.kind !== "presets" ? PICKERS[triagePicker.kind] : null;
  const onPickerOpenChange = useCallback(
    (open: boolean) => {
      if (!open) setTriagePicker(null);
    },
    [setTriagePicker]
  );

  useEffect(() => {
    if (triagePicker && !pickerIssue && (pickerDetail.isError || pickerDetail.isSuccess)) {
      setTriagePicker(null);
    }
  }, [pickerDetail.isError, pickerDetail.isSuccess, pickerIssue, setTriagePicker, triagePicker]);

  /**
   * The active narrowing, named the way the controls name it.
   *
   * Only used to explain an empty queue. Without it the empty state cannot tell
   * a first-use queue from a search that hid everything.
   */
  const activeFilterLabel =
    ISSUE_FILTERS.find((option) => option.value === filter)?.label ?? filter;
  const narrowedBy = useMemo(() => {
    const narrowing: string[] = [];
    const trimmed = queryText.trim();
    if (trimmed) narrowing.push(`the search “${trimmed}”`);
    if (filter !== "all") narrowing.push(`the “${activeFilterLabel}” filter`);
    return narrowing;
  }, [queryText, filter, activeFilterLabel]);

  const clearNarrowing = useCallback(() => {
    setQueryText("");
    setFilter("all");
    setSavedViewId("");
    clearSelection();
  }, [setQueryText, setFilter, clearSelection]);

  const detailEmptyDescription = !detailOpen
    ? "Details are closed. Press Enter or select a row to read it here."
    : issueList.length === 0
      ? "Issues appear here after a repository is connected and synced."
      : filteredIssues.length === 0
        ? "Clear the search or filter to choose an issue."
        : "Select a row in the queue to read it here.";

  const keyboardOptions = useMemo(
    () => ({
      toggleSelection,
      selectAllVisible,
      moveSelection,
      openDetail,
      closeDetail,
      undoAllowed,
    }),
    [toggleSelection, selectAllVisible, moveSelection, openDetail, closeDetail, undoAllowed]
  );
  const executeShortcut = useKeyboardShortcuts(queueIssue, keyboardOptions);

  const hasBulkTargets = visibleSelectedIds.length > 0;
  const allVisibleSelected = hasBulkTargets && visibleSelectedIds.length === shownIssues.length;
  const selectedPreview = useMemo(
    () =>
      shownIssues
        .filter((issue) => selectedIds.has(issue.id))
        .slice(0, 3)
        .map((issue) => issue.title),
    [shownIssues, selectedIds]
  );

  const runBulk = useCallback(
    (payload: Parameters<typeof bulkTriage.mutate>[0]["payload"]) => {
      if (visibleSelectedIds.length === 0) return;
      bulkTriage.mutate(
        { issueIds: visibleSelectedIds, payload },
        { onSuccess: () => clearSelection() }
      );
    },
    [visibleSelectedIds, bulkTriage, clearSelection]
  );

  /** Saves the current filter as a named view and closes the name field. */
  function commitViewName() {
    const name = viewName.trim();
    setNamingView(false);
    setViewName("");
    if (!name) return;
    saveCurrentView.mutate({ name, filter });
  }

  /**
   * Whether the queue carries any narrowing at all.
   *
   * The filter bar exists only when this is true. On a first run or an empty
   * queue every narrowing control is inert, so none of them is rendered.
   */
  const narrowed = surface === "queue" && (filter !== "all" || queryText.trim().length > 0);
  const hasRepositories = (connectedRepos?.length ?? 0) > 0;
  const queueIsEmpty = !isLoading && filteredIssues.length === 0;
  /**
   * Where the cursor sits, in the user's terms.
   *
   * The one thing the footer carries that cannot live anywhere else: how far
   * through the queue this burst has reached. The key list moved to the
   * palette and the overlay, because a permanent list of six keys was the
   * third copy of the same reference.
   */
  const positionLabel =
    selectedIndex >= 0 && filteredIssues.length > 0
      ? `${selectedIndex + 1} of ${filteredIssues.length}`
      : null;
  /**
   * An empty queue owns the whole content width.
   *
   * There is nothing to read, so a reading pane can only repeat the queue's
   * apology on the other half of the screen. Collapsing it is a structural
   * rule, not a copy change.
   */
  const showReadingPane =
    (detailOpen && readingTarget !== null) || surface !== "queue" || (!error && !queueIsEmpty);

  return (
    <div
      className={cn(
        "triage-inbox flex h-full min-h-0 flex-col",
        readingTarget && detailOpen && mobileDetailOpen && "has-selection"
      )}
      data-density={density}
      // The dev fixture chip docks to the top-right; this hides it once a phone
      // is reading an issue, where the chip would sit on the composer.
      data-detail-open={readingTarget && detailOpen && mobileDetailOpen ? "true" : "false"}
    >
      {/* Toolbar: one row of identity plus the controls that can act. */}
      <div className="inbox-toolbar">
        <div className="flex min-w-0 shrink-0 items-center gap-3">
          <h1 className="shrink-0 text-xl font-semibold tracking-tight">Inbox</h1>
          {issues && surface === "queue" && (
            <Machine
              className={cn(
                "hidden shrink-0 whitespace-nowrap text-xs text-muted-foreground sm:inline",
                isFetching && "opacity-60"
              )}
              aria-live="polite"
            >
              {filteredIssues.length === issues.length
                ? `${issues.length} issue${issues.length === 1 ? "" : "s"}`
                : `${filteredIssues.length} of ${issues.length}`}
            </Machine>
          )}
          {/* The surface switch belongs with the page identity, not with the
              narrowing controls: Queue and Follow-ups are two lists of the same
              inbox, not filters of the queue. */}
          <SegmentedControl
            ariaLabel="Inbox surface"
            options={SURFACES}
            value={surface}
            onChange={selectSurface}
          />
        </div>

        <div className="inbox-controls" role="toolbar" aria-label="Inbox controls">
          {/* The queue filters and the follow-up list are alternatives, not
              layers: a follow-up row can be dismissed, snoozed, or closed, so
              applying the queue's filter to it would hide the rows the queue
              exists to surface. The controls hide rather than sit inert. */}
          {surface === "queue" && (narrowed || !queueIsEmpty) ? (
            <>
              <span id="issue-search-help" className="sr-only">
                Narrow the queue by label, author, or issue number. Use label:bug, author:nadia, or
                #123.
              </span>
              <Input
                type="search"
                aria-label="Search issues"
                aria-describedby="issue-search-help"
                placeholder="Search issues…"
                title="Filter by label, author, or issue number: label:bug, author:nadia, #123"
                value={queryText}
                onChange={(event) => setQueryText(event.target.value)}
                className="inbox-search h-8 text-sm"
              />
              <SelectField
                aria-label="Sort issues"
                value={sort}
                onChange={(event) => setSort(event.target.value as IssueSort)}
                className="h-8"
              >
                {ISSUE_SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    Sort: {option.label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                aria-label="Filter issues"
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value as (typeof ISSUE_FILTERS)[number]["value"]);
                  setSavedViewId("");
                  clearSelection();
                }}
                className="h-8"
              >
                {ISSUE_FILTERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    Filter: {option.label}
                  </option>
                ))}
              </SelectField>
              {savedViews && savedViews.length > 0 && (
                <div className="hidden xl:block">
                  <SelectField
                    aria-label="Saved filters"
                    value={savedViewId}
                    className="h-8 max-w-[9rem]"
                    onChange={(event) => {
                      const id = event.target.value;
                      setSavedViewId(id);
                      const view = savedViews.find((item) => item.id === id);
                      if (view) {
                        setFilter(view.filter);
                        clearSelection();
                      }
                    }}
                  >
                    <option value="">Saved filters</option>
                    {savedViews.map((view) => (
                      <option key={view.id} value={view.id}>
                        {view.name}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
              {namingView ? (
                <input
                  autoFocus
                  value={viewName}
                  aria-label="Name this filter"
                  placeholder="Name this filter"
                  onChange={(event) => setViewName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitViewName();
                    }
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setNamingView(false);
                      setViewName("");
                    }
                  }}
                  className="h-8 min-w-0 w-full max-w-40 rounded-md border border-input bg-card px-2 text-xs placeholder:text-muted-foreground focus-visible:outline-none sm:w-40"
                />
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden h-8 w-8 shrink-0 px-0 text-muted-foreground lg:inline-flex"
                  title="Save the current filter"
                  aria-label="Save the current filter"
                  onClick={() => {
                    setViewName("");
                    setNamingView(true);
                  }}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                </Button>
              )}
            </>
          ) : null}

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {/* Density is a property of the queue, so it appears only when
                there is a queue to set it for. */}
            {!queueIsEmpty && <DensityControl />}
            <SyncStatus />
          </div>
        </div>
      </div>

      {/* The filter bar appears only when it carries state, and each chip is
          removable. This is what keeps an empty or caught-up queue free of
          controls that cannot act on anything. */}
      {narrowed && (
        <div className="filter-bar" role="group" aria-label="Active filters">
          <span className="shrink-0 text-muted-foreground">Narrowed by</span>
          {queryText.trim() && (
            <FilterChip
              label={`Search “${queryText.trim()}”`}
              onRemove={() => setQueryText("")}
              removeLabel="Clear search"
            />
          )}
          {filter !== "all" && (
            <FilterChip
              label={activeFilterLabel}
              onRemove={() => {
                setFilter("all");
                setSavedViewId("");
              }}
              removeLabel={`Clear the ${activeFilterLabel} filter`}
            />
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-muted-foreground"
            onClick={clearNarrowing}
          >
            Clear all
          </Button>
        </div>
      )}

      {/* Split pane. An empty queue has no reading pane, so the list owns the
          content width instead of two panes repeating the same absence. */}
      <ResizablePanelGroup orientation="horizontal" className="triage-panels min-h-0 flex-1">
        <ResizablePanel defaultSize={showReadingPane ? "42%" : "100%"} minSize="28%">
          <div className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1">
              {surface === "queue" ? (
                <IssueList
                  issues={filteredIssues}
                  selectedIndex={selectedIndex}
                  onSelect={selectIssue}
                  isLoading={isLoading}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelection}
                  repoNames={repoNames}
                  narrowedBy={narrowedBy}
                  onClearNarrowing={clearNarrowing}
                  error={error}
                  onRetry={() => void refetch()}
                  hasRepositories={hasRepositories}
                />
              ) : (
                <FollowUpView onOpenIssue={openFollowUp} />
              )}
            </div>
            {hasBulkTargets ? (
              // The bulk bar belongs to the queue, not the page toolbar. Here it
              // replaces the shortcut footer for one row instead of growing the
              // toolbar and pushing the whole split pane down mid-task.
              <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-t bg-card px-3 py-1.5">
                <span
                  className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground"
                  aria-live="polite"
                >
                  {visibleSelectedIds.length} selected
                </span>
                <div
                  className="flex min-w-0 flex-wrap items-center gap-1"
                  aria-busy={bulkTriage.isPending}
                >
                  {priorityOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      disabled={bulkTriage.isPending}
                      onClick={() => runBulk({ priority: option.value })}
                      className={cn(
                        "h-8 shrink-0 rounded-md border px-2 text-xs font-medium transition-opacity hover:opacity-90",
                        option.className
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 px-2 text-xs"
                    disabled={bulkTriage.isPending}
                    onClick={() => setBulkConfirmOpen(true)}
                  >
                    Dismiss selected
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 px-2 text-xs"
                    disabled={bulkTriage.isPending}
                    onClick={() => runBulk({ dismissed: false })}
                  >
                    Undismiss selected
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 px-2 text-xs"
                    onClick={selectAllVisible}
                  >
                    {allVisibleSelected ? "Clear selection" : "Select all"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 px-2 text-xs"
                    onClick={clearSelection}
                  >
                    Clear
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    aria-label="Keyboard shortcuts"
                    onClick={toggleOverlay}
                  >
                    <Kbd>?</Kbd>
                  </Button>
                </div>
              </div>
            ) : shownIssues.length > 0 ? (
              <QueueShortcuts position={positionLabel} onSelectAll={selectAllVisible} />
            ) : null}
          </div>
        </ResizablePanel>
        {showReadingPane && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="58%" minSize="32%">
              <IssueDetail
                issue={detailOpen ? readingTarget : null}
                shortcutIssue={surface === "queue" ? queueIssue : null}
                repoNames={repoNames}
                emptyTitle={detailOpen ? "No issue selected" : "Details closed"}
                emptyDescription={detailEmptyDescription}
                triagePaused={surface === "follow-ups"}
                shortcutTarget={queueIssue !== null && readingTarget?.id === queueIssue.id}
                onClose={closeDetail}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>

      {/* The follow-up list owns the whole pane on phones. `has-selection` hides
          the queue and shows the detail at full width; while the follow-ups are
          up there is no queue row to hide, so the selection class is dropped and
          the list keeps the screen even though the detail pane still holds the
          last issue and its unsaved reply. */}
      <BatchStatusBar />

      <PresetPicker
        issue={presetsOpen ? pickerIssue : null}
        open={presetsOpen}
        opener={presetsOpen ? triagePicker.opener : undefined}
        onOpenChange={onPickerOpenChange}
      />
      {Picker && pickerIssue && (
        <Picker key={pickerIssue.id} issue={pickerIssue} open onOpenChange={onPickerOpenChange} />
      )}

      {/* Dismissing a selection is the one bulk action that changes what is on
          screen with no undo path; the other bulk actions are reversible by
          selecting the rows again. */}
      <AlertDialog open={bulkConfirmOpen && hasBulkTargets} onOpenChange={setBulkConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Dismiss {visibleSelectedIds.length} issue{visibleSelectedIds.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Dismissed issues leave the queue. You can show them again with the Dismissed filter
              and undismiss them there.
              {selectedPreview.length > 0 && (
                <span className="mt-1 block text-foreground">
                  Includes{" "}
                  {selectedPreview
                    .map((title) => `“${title.length > 48 ? `${title.slice(0, 48)}…` : title}”`)
                    .join(", ")}
                  {visibleSelectedIds.length > selectedPreview.length
                    ? ` and ${visibleSelectedIds.length - selectedPreview.length} more`
                    : ""}
                  .
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => runBulk({ dismissed: true })}
            >
              Dismiss {visibleSelectedIds.length} issue{visibleSelectedIds.length === 1 ? "" : "s"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CommandPalette onCommand={executeShortcut} />
      <ShortcutOverlay />
    </div>
  );
}
