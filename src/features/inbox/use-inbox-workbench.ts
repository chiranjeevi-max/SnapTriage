/**
 * @module inbox/use-inbox-workbench
 * Resolves the queue cursor, reading target, and visible action targets.
 */
"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { FollowUpEntry } from "@/features/follow-up";
import type { IssueDetailTarget } from "@/features/inbox/components/issue-detail";
import type { IssueWithTriage } from "@/features/inbox/use-issues";
import { useKeyboardStore, type QueueCursor } from "@/features/keyboard/keyboard-store";
import { toggleSelectAll, toggleSelected, visibleSelection } from "@/features/triage/selection";

export type InboxSurface = "queue" | "follow-ups";

const NO_ISSUES: IssueWithTriage[] = [];

export function queuePosition(rows: readonly { id: string }[], cursor: QueueCursor | null) {
  if (rows.length === 0) return -1;
  if (!cursor) return 0;
  const index = rows.findIndex((row) => row.id === cursor.issueId);
  return index >= 0 ? index : Math.min(cursor.index, rows.length - 1);
}

export function resolveDetailTarget(
  pinned: FollowUpEntry | null,
  queueIssue: IssueDetailTarget | null
): IssueDetailTarget | null {
  if (queueIssue) return queueIssue;
  return pinned
    ? {
        id: pinned.issueId,
        provider: pinned.provider,
        url: pinned.url,
        number: pinned.number,
        title: pinned.title,
      }
    : null;
}

export function useInboxWorkbench(
  filteredIssues: IssueWithTriage[],
  allIssues: IssueWithTriage[],
  queueFailed: boolean,
  showAll: () => void
) {
  const [surface, setSurface] = useState<InboxSurface>("queue");
  const [pinnedIssue, setPinnedIssue] = useState<FollowUpEntry | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const cursor = useKeyboardStore((state) => state.queueCursor);
  const setCursor = useKeyboardStore((state) => state.setQueueCursor);
  const detailOpen = useKeyboardStore((state) => state.detailOpen);
  const setDetailOpen = useKeyboardStore((state) => state.setDetailOpen);
  const advanceFromIssueId = useKeyboardStore((state) => state.advanceFromIssueId);
  const clearAdvance = useKeyboardStore((state) => state.clearAdvance);
  const bulkConfirmOpen = useKeyboardStore((state) => state.bulkConfirmOpen);
  const setBulkConfirmOpen = useKeyboardStore((state) => state.setBulkConfirmOpen);

  const queueAvailable = surface === "queue" && !queueFailed;
  const shownIssues = queueAvailable ? filteredIssues : NO_ISSUES;
  const selectedIndex = pinnedIssue ? -1 : queuePosition(shownIssues, cursor);
  const queueIssue = shownIssues[selectedIndex] ?? null;
  const readingTarget = resolveDetailTarget(
    pinnedIssue,
    queueIssue ??
      (!pinnedIssue && surface === "follow-ups" && cursor ? { id: cursor.issueId } : null)
  );

  // Remember the fallback position before the next list change. The ID is the
  // cursor whenever that issue still has a visible row.
  useLayoutEffect(() => {
    if (queueIssue && (queueIssue.id !== cursor?.issueId || selectedIndex !== cursor.index)) {
      setCursor({ issueId: queueIssue.id, index: selectedIndex });
    }
  }, [cursor, queueIssue, selectedIndex, setCursor]);

  const showDetail = useCallback(() => {
    setDetailOpen(true);
    setMobileDetailOpen(true);
  }, [setDetailOpen]);

  const closeDetail = useCallback(() => {
    setPinnedIssue(null);
    setDetailOpen(false);
    setMobileDetailOpen(false);
  }, [setDetailOpen]);

  const selectRow = useCallback(
    (index: number) => {
      const issue = shownIssues[index];
      if (!issue) return;
      setPinnedIssue(null);
      setCursor({ issueId: issue.id, index });
      showDetail();
    },
    [setCursor, showDetail, shownIssues]
  );

  const selectIssue = useCallback(
    ({ id }: { id: string }) => selectRow(shownIssues.findIndex((issue) => issue.id === id)),
    [selectRow, shownIssues]
  );

  const moveSelection = useCallback(
    (delta: number) => {
      const index = Math.min(Math.max(selectedIndex + delta, 0), shownIssues.length - 1);
      selectRow(index);
    },
    [selectRow, selectedIndex, shownIssues.length]
  );

  const openDetail = useCallback(() => {
    if (selectedIndex < 0 && shownIssues.length) selectRow(0);
    else showDetail();
  }, [selectRow, selectedIndex, showDetail, shownIssues.length]);

  useEffect(() => {
    if (advanceFromIssueId === null) return;
    const index = selectedIndex + 1;
    const next = shownIssues[index];
    if (queueIssue?.id === advanceFromIssueId && next) {
      setCursor({ issueId: next.id, index });
    }
    clearAdvance();
  }, [advanceFromIssueId, clearAdvance, queueIssue, selectedIndex, setCursor, shownIssues]);

  const openFollowUp = useCallback(
    (entry: FollowUpEntry) => {
      const index = queueFailed ? -1 : allIssues.findIndex((issue) => issue.id === entry.issueId);
      setPinnedIssue(index < 0 ? entry : null);
      if (index >= 0) setCursor({ issueId: entry.issueId, index });
      setSurface("queue");
      showAll();
      showDetail();
    },
    [allIssues, queueFailed, setCursor, showAll, showDetail]
  );

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((previous) => toggleSelected(previous, id));
  }, []);
  const selectAllVisible = useCallback(() => {
    if (shownIssues.length) setSelectedIds((previous) => toggleSelectAll(previous, shownIssues));
  }, [shownIssues]);
  const selectSurface = useCallback(
    (next: InboxSurface) => {
      setSurface(next);
      if (next === "follow-ups") {
        clearSelection();
        setMobileDetailOpen(false);
      }
    },
    [clearSelection]
  );

  const visibleSelectedIds = useMemo(
    () => visibleSelection(selectedIds, shownIssues),
    [selectedIds, shownIssues]
  );
  useEffect(() => {
    if (bulkConfirmOpen && visibleSelectedIds.length === 0) setBulkConfirmOpen(false);
  }, [bulkConfirmOpen, setBulkConfirmOpen, visibleSelectedIds.length]);
  useEffect(
    () => () => {
      const state = useKeyboardStore.getState();
      state.setBulkConfirmOpen(false);
      state.setTriagePicker(null);
    },
    []
  );

  return {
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
    undoAllowed: queueAvailable && !pinnedIssue,
    selectedIds,
    visibleSelectedIds,
    toggleSelection,
    clearSelection,
    selectAllVisible,
    bulkConfirmOpen,
    setBulkConfirmOpen,
  };
}
