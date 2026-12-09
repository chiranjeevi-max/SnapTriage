/**
 * @module tests/unit/features/presets/use-apply-preset
 *
 * The apply mutation's contract, which is mostly about what it does *not* do:
 * a no-op reports itself and leaves no undo entry, a batch apply stages instead
 * of showing a live undo, and a rejection repeats the server's sentence rather
 * than claiming a rollback it never performed.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

/* @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useApplyPreset } from "@/features/presets/use-apply-preset";
import { resolvePreset } from "@/features/presets/types";
import type { ApplyPresetInput } from "@/features/presets/use-apply-preset";
import type { IssueWithTriage } from "@/features/inbox/use-issues";
import { useUndoStore } from "@/features/triage/use-undo";

const { toastMock, toastError, toastSuccess } = vi.hoisted(() => ({
  toastMock: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(toastMock, { error: toastError, success: toastSuccess }),
}));

/** The issue the preset is applied to: it already has `bug` and P2. */
const ISSUE: IssueWithTriage = {
  id: "issue-1",
  repoId: "repo-1",
  provider: "github",
  number: 42,
  title: "Checkout returns 500 on retry",
  author: "jo",
  authorAvatar: null,
  state: "open",
  labels: ["bug"],
  assignees: [],
  url: "https://github.com/acme/console/issues/42",
  providerIssueId: "42",
  createdAt: "2026-11-14T00:00:00.000Z",
  updatedAt: "2026-11-15T00:00:00.000Z",
  fetchedAt: "2026-11-15T00:00:00.000Z",
  triage: { id: "triage-1", priority: 2, snoozedUntil: null, dismissed: false },
};

/** The resolution the user approved before the request went out. */
const PREVIEW = resolvePreset({ priority: 1, labels: { add: ["bug", "confirmed"] } }, ISSUE);

describe("useApplyPreset", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData<IssueWithTriage[]>(["issues", "all", "open"], [ISSUE]);
    queryClient.setQueryData(["issue", "issue-1"], ISSUE);
    global.fetch = vi.fn();
    vi.clearAllMocks();
    useUndoStore.getState().clear();
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  function input(overrides: Partial<ApplyPresetInput> = {}): ApplyPresetInput {
    return {
      issueId: "issue-1",
      presetId: "preset-1",
      presetName: "Confirmed bug",
      preview: PREVIEW,
      ...overrides,
    };
  }

  it("posts the preset id and the requested mode", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mode: "live",
        noChange: false,
        applied: PREVIEW.payload,
        changes: PREVIEW.changes,
        inverse: { priority: 2, labels: { add: [], remove: ["confirmed"] } },
      }),
    } as Response);

    const { result } = renderHook(() => useApplyPreset(), { wrapper });
    result.current.mutate(input());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(global.fetch).toHaveBeenCalledWith("/api/issues/issue-1/apply-preset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ presetId: "preset-1", batch: undefined }),
    });
  });

  it("reports a no-op without offering an undo", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, mode: "live", noChange: true, applied: {}, changes: [] }),
    } as Response);

    const { result } = renderHook(() => useApplyPreset(), { wrapper });
    result.current.mutate(input());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(toastMock).toHaveBeenCalledWith("Already applied", {
      description: "This issue already matches the preset.",
    });
    expect(toastMock).not.toHaveBeenCalledWith(
      'Applied "Confirmed bug"',
      expect.objectContaining({ action: expect.anything() })
    );
    expect(useUndoStore.getState().stack).toEqual([]);
    expect(useUndoStore.getState().liveStack).toEqual([]);
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("registers a live undo whose inverse only reverses what the preset changed", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mode: "live",
        noChange: false,
        applied: PREVIEW.payload,
        changes: PREVIEW.changes,
        inverse: { priority: 2, labels: { add: [], remove: ["confirmed"] } },
      }),
    } as Response);

    const { result } = renderHook(() => useApplyPreset(), { wrapper });
    result.current.mutate(input());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const description = 'Applied "Confirmed bug"';
    expect(toastMock).toHaveBeenCalledWith(
      description,
      expect.objectContaining({ action: { label: "Undo", onClick: expect.any(Function) } })
    );
    expect(useUndoStore.getState().stack).toEqual([]);
    expect(useUndoStore.getState().liveStack).toEqual([
      expect.objectContaining({
        issueId: "issue-1",
        payload: PREVIEW.payload,
        previousPayload: { priority: 2, labels: { add: [], remove: ["confirmed"] } },
        description,
      }),
    ]);
    vi.mocked(global.fetch).mockResolvedValueOnce(
      Response.json({
        ok: true,
        mode: "live",
        applied: { priority: 2, labels: { remove: ["confirmed"] } },
        inverse: PREVIEW.payload,
      })
    );
    toastMock.mock.calls[0][1].action.onClick();

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith("/api/issues/issue-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priority: 2,
          labels: { add: [], remove: ["confirmed"] },
        }),
      })
    );
  });

  it("stages instead of showing a live undo when the server answered batch", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mode: "batch",
        noChange: false,
        applied: PREVIEW.payload,
        changes: PREVIEW.changes,
        inverse: { priority: 2, labels: { add: [], remove: ["confirmed"] } },
      }),
    } as Response);

    const { result } = renderHook(() => useApplyPreset(), { wrapper });
    result.current.mutate(input({ batch: true }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // The request must actually ask for staging. Without this the test passes
    // even if the flag were dropped, because the stub answers batch regardless.
    const [, init] = vi.mocked(global.fetch).mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({ presetId: "preset-1", batch: true });

    expect(toastMock).not.toHaveBeenCalledWith(
      'Applied "Confirmed bug"',
      expect.objectContaining({ action: expect.anything() })
    );
    expect(useUndoStore.getState().stack).toEqual([
      expect.objectContaining({
        issueId: "issue-1",
        payload: PREVIEW.payload,
        previousPayload: { priority: 2, labels: { add: [], remove: ["confirmed"] } },
        description: 'Applied "Confirmed bug"',
      }),
    ]);
  });

  /**
   * @target useApplyPreset
   * @dependencies recordTriageUndo
   * @scenario Batch: the apply added a label that was already staged for removal
   * @expectedOutput The staged undo puts the removal back. The apply cancels the
   *                 staged removal by adding the label, so undoing it only through
   *                 `previous` — which still carries the label in the cached set —
   *                 would merge an empty diff and leave the label in place at push.
   */
  it("restores a staged removal the apply cancelled when building batch undo", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mode: "batch",
        noChange: false,
        applied: { labels: { add: ["bug"], remove: [] } },
        changes: [{ kind: "label", value: "bug", operation: "+" }],
        inverse: { labels: { add: [], remove: ["bug"] } },
      }),
    } as Response);

    const { result } = renderHook(() => useApplyPreset(), { wrapper });
    result.current.mutate(input({ presetId: "preset-1", batch: true }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(useUndoStore.getState().stack).toEqual([
      expect.objectContaining({
        previousPayload: { labels: { add: [], remove: ["bug"] } },
      }),
    ]);
  });

  it("surfaces the server's rejection verbatim and restores the cache", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Preset and issue belong to different repositories" }),
    } as Response);

    const { result } = renderHook(() => useApplyPreset(), { wrapper });
    result.current.mutate(input());

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(toastError).toHaveBeenCalledWith("Preset and issue belong to different repositories");
    expect(toastMock).not.toHaveBeenCalledWith(
      'Applied "Confirmed bug"',
      expect.objectContaining({ action: expect.anything() })
    );
    expect(useUndoStore.getState().stack).toEqual([]);
    expect(queryClient.getQueryData<IssueWithTriage[]>(["issues", "all", "open"])).toEqual([ISSUE]);
  });
});
