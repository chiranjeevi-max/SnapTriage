/** @module tests/unit/features/triage/use-triage-mutation */
/* @vitest-environment jsdom */
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORST_CASE_ISSUES } from "@/features/dev-tools/fixtures";
import { useIssue, useIssues, type IssueDetail } from "@/features/inbox/use-issues";
import { useApplyPreset } from "@/features/presets/use-apply-preset";
import { useTriageMutation } from "@/features/triage/use-triage-mutation";
import type { TriageWrite } from "@/features/triage/types";
import { useUndoStore } from "@/features/triage/use-undo";

const FIRST = "/api/issues/a";
const SECOND = "/api/issues/b";
const PRESET = FIRST + "/apply-preset";

function issue(id: string): IssueDetail {
  return {
    ...WORST_CASE_ISSUES[0],
    state: "open",
    id,
    body: null,
    triage: { id: "triage-" + id, priority: 3, dismissed: false, snoozedUntil: null },
  };
}

function renderWrites() {
  const rows = [issue("a"), issue("b")];
  const requests: Array<{
    path: string;
    method: string;
    body: unknown;
    resolve: (response: Response) => void;
  }> = [];
  const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (init?.method) {
      const request = Promise.withResolvers<Response>();
      requests.push({
        path,
        method: init.method,
        body: JSON.parse(String(init.body)),
        resolve: request.resolve,
      });
      return request.promise;
    }
    const data = path.startsWith("/api/issues?")
      ? rows
      : rows.find((row) => path === "/api/issues/" + row.id);
    return Promise.resolve(Response.json(data ?? null));
  });
  vi.stubGlobal("fetch", fetcher);

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(["issues", "all", "open"], rows);
  for (const row of rows) client.setQueryData(["issue", row.id], row);

  const { result } = renderHook(
    () => ({
      direct: useTriageMutation(),
      preset: useApplyPreset(),
      queue: useIssues().data,
      first: useIssue("a").data,
      second: useIssue("b").data,
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    }
  );
  const priority = (id: string) =>
    result.current.queue?.find((row) => row.id === id)?.triage?.priority;
  function edit(id: string, priority: number) {
    result.current.direct.mutate({
      issueId: id,
      payload: { priority },
      description: "Changed priority",
    });
  }
  async function accept(index: number, write: TriageWrite & { noChange?: false; changes?: [] }) {
    const request = requests[index];
    const row = rows.find((row) => request.path.startsWith("/api/issues/" + row.id));
    if (row?.triage && !write.warning && write.applied.priority !== undefined) {
      rows[rows.indexOf(row)] = {
        ...row,
        triage: { ...row.triage, priority: write.applied.priority },
      };
    }
    await act(async () => request.resolve(Response.json({ ok: true, ...write })));
  }
  async function reject(index: number) {
    await act(async () =>
      requests[index].resolve(Response.json({ error: "Rejected" }, { status: 502 }))
    );
  }

  return { client, fetcher, requests, result, priority, edit, accept, reject };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useUndoStore.getState().clear();
});

describe("optimistic triage writes", () => {
  it("keeps an accepted edit and refetches its detail and the queue", async () => {
    const { edit, accept, requests, fetcher, priority, result } = renderWrites();
    act(() => edit("a", 1));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(priority("a")).toBe(1);
    await accept(0, { mode: "live", applied: { priority: 1 }, inverse: { priority: 3 } });

    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/issues?state=open"));
    expect(fetcher).toHaveBeenCalledWith(FIRST);
    expect(fetcher).not.toHaveBeenCalledWith(SECOND);
    expect(priority("a")).toBe(1);
    expect(result.current.first?.triage?.priority).toBe(1);
  });

  it("keeps a provider-accepted warning in both views without refetching stale values", async () => {
    const { accept, requests, fetcher, result } = renderWrites();
    const labels = { add: ["confirmed"] };
    act(() =>
      result.current.direct.mutate({
        issueId: "a",
        payload: { labels },
        description: "Added label",
      })
    );
    await waitFor(() => expect(requests).toHaveLength(1));
    await accept(0, {
      mode: "live",
      applied: { labels },
      inverse: { labels: { remove: ["confirmed"] } },
      warning: "Accepted upstream, pending local sync",
    });

    await waitFor(() => expect(result.current.direct.isSuccess).toBe(true));
    expect(result.current.first?.labels).toContain("confirmed");
    expect(result.current.queue?.find((row) => row.id === "a")?.labels).toContain("confirmed");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rolls back a failed edit without losing a different issue's pending edit", async () => {
    const { edit, reject, accept, requests, priority, result, fetcher } = renderWrites();
    act(() => {
      edit("a", 1);
      edit("b", 2);
    });
    await waitFor(() => expect(requests.map((request) => request.path)).toEqual([FIRST, SECOND]));
    await waitFor(() => expect(priority("b")).toBe(2));
    await reject(0);

    await waitFor(() => expect(priority("a")).toBe(3));
    expect(priority("b")).toBe(2);
    expect(result.current.second?.triage?.priority).toBe(2);
    expect(fetcher).toHaveBeenCalledWith(FIRST);
    await accept(1, { mode: "live", applied: { priority: 2 }, inverse: { priority: 3 } });
    expect(priority("b")).toBe(2);
  });

  it("shows a queued preset immediately and undoes it to the server value after an earlier edit fails", async () => {
    const { edit, reject, accept, requests, priority, result } = renderWrites();
    act(() => {
      edit("a", 1);
      result.current.preset.mutate({
        issueId: "a",
        presetId: "preset",
        presetName: "Set P2",
        preview: { noChange: false, payload: { priority: 2 }, changes: [] },
      });
    });

    await waitFor(() => expect(priority("a")).toBe(2));
    expect(result.current.first?.triage?.priority).toBe(2);
    expect(requests.map((request) => request.path)).toEqual([FIRST]);
    await reject(0);

    await waitFor(() => expect(requests.map((request) => request.path)).toEqual([FIRST, PRESET]));
    expect(priority("a")).toBe(2);
    expect(result.current.first?.triage?.priority).toBe(2);
    await accept(1, {
      mode: "live",
      applied: { priority: 2 },
      inverse: { priority: 3 },
      noChange: false,
      changes: [],
    });

    await waitFor(() => expect(result.current.preset.isSuccess).toBe(true));
    const undo = useUndoStore.getState().popLive();
    expect(undo?.previousPayload).toEqual({ priority: 3 });
    if (!undo) throw new Error("Missing live undo");
    act(() => result.current.direct.undoAction(undo));

    await waitFor(() => expect(requests[2]).toMatchObject({ path: FIRST, body: { priority: 3 } }));
    await accept(2, { mode: "live", applied: { priority: 3 }, inverse: { priority: 2 } });
    await waitFor(() => expect(result.current.direct.isSuccess).toBe(true));
    expect(useUndoStore.getState().liveStack).toEqual([]);
    expect(priority("a")).toBe(3);
  });
});
