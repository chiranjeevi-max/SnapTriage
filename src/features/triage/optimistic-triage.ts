/**
 * @module triage/optimistic-triage
 * Orders writes per issue and projects pending changes over the issue queries.
 */
"use client";

import {
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { IssueDetail, IssueTriage, IssueWithTriage } from "@/features/inbox/use-issues";
import { applyNameChanges, type TriagePayload, type TriageWrite } from "@/features/triage/types";

const writeKey = ["triage-write"] as const;
const inFlight = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();

interface PendingWrite {
  issueId: string;
  payload: TriagePayload;
}

function enqueue<T>(client: QueryClient, issueId: string, write: () => Promise<T>): Promise<T> {
  let issues = inFlight.get(client);
  if (!issues) {
    issues = new Map();
    inFlight.set(client, issues);
  }
  const queue = issues;
  const tail = queue.get(issueId);
  const next = tail ? tail.then(write, write) : write();
  queue.set(issueId, next);
  const release = () => {
    if (queue.get(issueId) === next) queue.delete(issueId);
  };
  void next.then(release, release);
  return next;
}

const emptyTriage: IssueTriage = { id: "", priority: null, snoozedUntil: null, dismissed: false };

function applyPayload<T extends IssueWithTriage>(issue: T, payload: TriagePayload): T {
  const { priority, snoozedUntil, dismissed, labels, assignees, state } = payload;
  const updated = { ...issue };
  if (labels) updated.labels = applyNameChanges(issue.labels, labels);
  if (assignees) updated.assignees = applyNameChanges(issue.assignees, assignees);
  if (state) updated.state = state;
  if (priority !== undefined || snoozedUntil !== undefined || dismissed !== undefined) {
    const triage = { ...(issue.triage ?? emptyTriage) };
    if (priority !== undefined) triage.priority = priority;
    if (snoozedUntil !== undefined) triage.snoozedUntil = snoozedUntil;
    if (dismissed !== undefined) triage.dismissed = dismissed;
    updated.triage = triage;
  }
  return updated;
}

export function usePendingTriage() {
  return useMutationState({
    filters: { mutationKey: writeKey, exact: true, status: "pending" },
    select: (mutation) => mutation.state.context as PendingWrite | undefined,
  });
}

export function projectTriage<T extends IssueWithTriage>(
  issue: T,
  writes: readonly (PendingWrite | undefined)[]
): T {
  return writes.reduce(
    (row, write) => (write?.issueId === row.id ? applyPayload(row, write.payload) : row),
    issue
  );
}

function recordWrite(client: QueryClient, issueId: string, write: TriageWrite) {
  const { applied, pendingChanges, mode } = write;
  const { priority, snoozedUntil, dismissed } = applied;
  const patch = mode === "batch" ? { priority, snoozedUntil, dismissed } : applied;

  function update<T extends IssueWithTriage>(issue: T): T {
    const updated = applyPayload(issue, patch);
    if (!pendingChanges) return updated;
    return {
      ...updated,
      triage: { ...emptyTriage, ...updated.triage, batchPending: true, pendingChanges },
    };
  }

  client.setQueriesData<IssueWithTriage[]>({ queryKey: ["issues"] }, (rows) =>
    rows?.map((row) => (row.id === issueId ? update(row) : row))
  );
  client.setQueryData<IssueDetail | null>(["issue", issueId], (issue) =>
    issue ? update(issue) : issue
  );
}

type WriteOutcome = (TriageWrite & { noChange?: false }) | { noChange: true };

interface WriteOptions<TInput, TResult> {
  request: (input: TInput) => Promise<TResult>;
  optimisticPayload: (input: TInput) => TriagePayload;
  onSuccess: (result: TResult, input: TInput) => void;
  onError: (error: Error, input: TInput) => void;
}

export function useIssueWrite<TInput extends { issueId: string }, TResult extends WriteOutcome>({
  request,
  optimisticPayload,
  onSuccess,
  onError,
}: WriteOptions<TInput, TResult>) {
  const client = useQueryClient();
  return useMutation<TResult, Error, TInput, PendingWrite>({
    mutationKey: writeKey,
    onMutate: (input) => ({ issueId: input.issueId, payload: optimisticPayload(input) }),
    mutationFn: (input) =>
      enqueue(client, input.issueId, async () => {
        const result = await request(input);
        if (!result.noChange) {
          await Promise.all([
            client.cancelQueries({ queryKey: ["issues"] }),
            client.cancelQueries({ queryKey: ["issue", input.issueId] }),
          ]);
          recordWrite(client, input.issueId, result);
        }
        return result;
      }),
    onError,
    onSuccess,
    onSettled: (result, _error, input) => {
      if (result && !result.noChange) {
        if (result.mode === "batch") {
          void client.invalidateQueries({ queryKey: ["batch-pending-changes"] });
        }
        // A provider-accepted warning can leave the server's cached issue stale.
        if (result.warning) return;
      }
      void client.invalidateQueries({ queryKey: ["issue", input.issueId] });
      void client.invalidateQueries({ queryKey: ["issues"] });
    },
  });
}
