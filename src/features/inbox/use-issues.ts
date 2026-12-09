/**
 * @module inbox/use-issues
 *
 * TanStack Query hooks for fetching and managing issue data from the API.
 *
 * - {@link useIssues}: Polls `/api/issues` every 5 minutes with optional repo/state filters
 * - {@link useIssue}: Fetches one issue with its description, for the detail pane
 * - {@link useSync}: Triggers a manual sync and invalidates issue + status queries on success
 * - {@link useSyncStatus}: Polls `/api/sync/status` every minute for last-sync timestamps
 */
import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { devIssues, readDataMode } from "@/features/dev-tools/data-mode";
import { projectTriage, usePendingTriage } from "@/features/triage/optimistic-triage";
import type { PendingChanges } from "@/features/triage/types";

/**
 * Triage state recorded for one issue, or null when it has never been triaged.
 *
 * `pendingChanges` carries the staged diff for a batch repository. It travels
 * with the queue because a preview has to resolve against the state the push
 * will produce, not against the last synced row.
 */
export interface IssueTriage {
  id: string;
  priority: number | null;
  snoozedUntil: string | null;
  dismissed: boolean;
  /**
   * Whether this row has staged work for a batch push.
   *
   * The authoritative marker: `pendingChanges` defaults to `{}` for every
   * ordinary triage row, so a truthy object there does not mean anything is
   * waiting to be pushed.
   */
  batchPending?: boolean;
  pendingChanges?: PendingChanges | null;
}

/**
 * The issue fields the queue needs.
 *
 * The description is not part of it: descriptions are large and only the pane
 * showing one issue needs one, so it is fetched per issue instead of
 * travelling with every poll.
 */
export interface IssueSummary {
  id: string;
  repoId: string;
  provider: string;
  number: number;
  title: string;
  author: string | null;
  authorAvatar: string | null;
  state: string;
  labels: string[];
  assignees: string[];
  url: string;
  providerIssueId: string;
  createdAt: string;
  updatedAt: string;
  fetchedAt: string;
}

/** A queue entry: the issue summary plus the triage state. */
export interface IssueWithTriage extends IssueSummary {
  triage: IssueTriage | null;
}

/** A full issue: the queue entry plus the description. */
export interface IssueDetail extends IssueWithTriage {
  body: string | null;
}

/** Default polling interval for issue refetching (5 minutes). */
const POLL_INTERVAL = 5 * 60 * 1000; // 5 minutes

/**
 * Fetches issues from the API with automatic 5-minute polling.
 * @param repoId - Optional repo filter; omit for all connected repos.
 * @param state - Issue state filter (default "open").
 * @returns TanStack Query result containing the issue list.
 */
export function useIssues(repoId?: string, state: string = "open") {
  const params = new URLSearchParams({ state });
  if (repoId) params.set("repoId", repoId);

  const query = useQuery<IssueWithTriage[]>({
    queryKey: ["issues", repoId ?? "all", state],
    queryFn: async () => {
      // The dev-only data toggle swaps the real issues for the worst case.
      const fixture = await devIssues(readDataMode());
      if (fixture) return fixture;
      const res = await fetch(`/api/issues?${params}`);
      if (!res.ok) {
        // The status travels with the message so the queue can tell a provider
        // failure from a network failure and say which one it was.
        throw new Error(`Could not load the queue (${res.status})`);
      }
      return res.json();
    },
    refetchInterval: POLL_INTERVAL,
  });

  const pending = usePendingTriage();
  const data = useMemo(() => {
    if (!query.data) return query.data;
    const rows = pending.length
      ? query.data.map((issue) => projectTriage(issue, pending))
      : query.data;
    return state === "open" || state === "closed"
      ? rows.filter((issue) => issue.state === state)
      : rows;
  }, [query.data, pending, state]);
  return { ...query, data };
}

/**
 * Mutation hook that triggers a manual sync via `POST /api/sync`.
 * Invalidates both issue and sync-status queries on success so the UI refreshes.
 * @returns TanStack Mutation with `mutate(repoId?)`.
 */
export function useSync() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (repoId?: string) => {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(repoId ? { repoId } : {}),
      });
      if (!res.ok) throw new Error("Sync failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["sync-status"] });
    },
  });
}

/** Per-repo sync status entry returned by the sync status API. */
interface SyncStatusEntry {
  repoId: string;
  fullName: string;
  lastSyncedAt: string | null;
}

/**
 * Polls sync status for all connected repos (1-minute interval).
 * Used by {@link SyncStatus} to show last-synced timestamps in the UI.
 */
export function useSyncStatus() {
  return useQuery<SyncStatusEntry[]>({
    queryKey: ["sync-status"],
    queryFn: async () => {
      const res = await fetch("/api/sync/status");
      if (!res.ok) throw new Error("Failed to fetch sync status");
      return res.json();
    },
    refetchInterval: 60_000, // 1 minute
  });
}

/**
 * Fetches a single issue with its description by ID.
 * Used by the detail pane, which loads the body separately from the queue.
 * @param id - Database ID of the issue.
 * @returns TanStack Query result containing the issue.
 */
export function useIssue(id?: string) {
  const query = useQuery<IssueDetail | null>({
    queryKey: ["issue", id],
    enabled: !!id,
    queryFn: async () => {
      const fixture = await devIssues(readDataMode());
      if (fixture) return fixture.find((i) => i.id === id) ?? null;
      const res = await fetch(`/api/issues/${id}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to fetch issue");
      return res.json();
    },
  });
  const pending = usePendingTriage();
  const data = useMemo(
    () => (query.data ? projectTriage(query.data, pending) : query.data),
    [query.data, pending]
  );
  return { ...query, data };
}
