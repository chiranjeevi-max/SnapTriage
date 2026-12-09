/** @module tests/unit/features/inbox/inbox-view */
/* @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WORST_CASE_ISSUES, WORST_CASE_REPOS } from "@/features/dev-tools/fixtures";
import { InboxView } from "@/features/inbox/components/inbox-view";
import { useKeyboardStore } from "@/features/keyboard";

const issue = { ...WORST_CASE_ISSUES[0], title: "Fix stale issue state", body: "Issue body" };
const followUp = {
  issueId: issue.id,
  repoId: issue.repoId,
  number: issue.number,
  title: issue.title,
  url: issue.url,
  provider: issue.provider,
  fullName: issue.repo,
  state: "waiting",
  reason: "reopened",
  checkedAt: null,
  due: true,
};

function renderInbox({
  queue = [issue],
  patch,
}: { queue?: (typeof issue)[]; patch?: (init: RequestInit) => Response | Promise<Response> } = {}) {
  let refreshFails = false;
  const mutations = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (init?.method && init.method !== "GET") mutations(path, init);
      if (init?.method === "PATCH" && patch) return patch(init);
      if (path.startsWith("/api/issues?")) {
        return refreshFails ? Response.json(null, { status: 503 }) : Response.json(queue);
      }
      if (path === "/api/repos") return Response.json(WORST_CASE_REPOS);
      if (path === "/api/follow-ups")
        return Response.json({ entries: [followUp], checkedAt: null });
      if (path === `/api/issues/${issue.id}`) return Response.json(issue);
      const queueIssue = queue.find((entry) => path === `/api/issues/${entry.id}`);
      if (queueIssue) return Response.json(queueIssue);
      if (path.endsWith("/draft")) return Response.json(null);
      if (path.includes("/comments?")) {
        return Response.json({ comments: [], olderCursor: null, supported: true });
      }
      return Response.json([]);
    })
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <InboxView />
      </TooltipProvider>
    </QueryClientProvider>
  );
  return {
    mutations,
    failRefresh: async () => {
      refreshFails = true;
      await act(async () => queryClient.refetchQueries({ queryKey: ["issues"] }));
    },
    allowRefresh: () => {
      refreshFails = false;
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
  useKeyboardStore.getState().reset();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Inbox workbench", () => {
  it("keeps a focused search and its clear control when there are no matches", async () => {
    renderInbox();
    const search = await screen.findByRole("searchbox", { name: "Search issues" });
    search.focus();
    fireEvent.change(search, { target: { value: "no such issue" } });

    expect(await screen.findByText("No issues match")).toBeDefined();
    expect(document.activeElement).toBe(search);
    expect(screen.getByRole("button", { name: "Save the current filter" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect((search as HTMLInputElement).value).toBe("");
  });

  it("opens a pinned follow-up when no open issues are in the queue", async () => {
    renderInbox({ queue: [] });
    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: issue.title }));

    expect(await screen.findByRole("heading", { name: issue.title })).toBeDefined();
  });

  it("keeps a pinned follow-up in the reading pane when switching surfaces", async () => {
    const other = { ...issue, id: "queue-only", title: "Issue in the queue" };
    renderInbox({ queue: [other] });
    await screen.findByRole("heading", { name: other.title });
    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: issue.title }));
    await screen.findByRole("heading", { name: issue.title });

    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));

    expect(screen.getByRole("heading", { name: issue.title })).toBeDefined();
    expect(useKeyboardStore.getState().queueCursor?.issueId).toBe(other.id);
  });

  it("returns focus to the keyboard opener when Escape closes Presets", async () => {
    renderInbox();
    await screen.findByRole("heading", { name: issue.title });
    const opener = screen.getByRole("button", { name: "Dismiss" });
    opener.focus();
    fireEvent.keyDown(opener, { key: "t" });

    const picker = await screen.findByRole("dialog", { name: "Presets" });
    fireEvent.keyDown(within(picker).getByRole("combobox"), { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole("dialog", { name: "Presets" })).toBeNull();
  });

  it("returns focus to More when closing Presets opened from its menu", async () => {
    renderInbox();
    await screen.findByRole("heading", { name: issue.title });
    const more = screen.getByRole("button", { name: "More" });
    more.focus();
    fireEvent.keyDown(more, { key: "Enter" });
    const menuItem = await screen.findByRole("menuitem", { name: /use a saved decision/i });
    menuItem.focus();
    fireEvent.click(menuItem);

    const picker = await screen.findByRole("dialog", { name: "Presets" });
    fireEvent.click(within(picker).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(document.activeElement).toBe(more));
    expect(screen.queryByRole("dialog", { name: "Presets" })).toBeNull();
  });

  it("opens the chosen follow-up when switching from Open to All shifts its row", async () => {
    const first = {
      ...issue,
      id: "dismissed",
      title: "Earlier dismissed issue",
      updatedAt: "2026-11-03T00:00:00.000Z",
      triage: { id: "dismissed-triage", priority: null, snoozedUntil: null, dismissed: true },
    };
    const last = {
      ...issue,
      id: "later",
      title: "Later open issue",
      updatedAt: "2026-11-01T00:00:00.000Z",
      triage: null,
    };
    renderInbox({
      queue: [first, { ...issue, triage: null, updatedAt: "2026-11-02T00:00:00.000Z" }, last],
    });
    await screen.findByRole("heading", { name: first.title });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter issues" }), {
      target: { value: "open" },
    });
    await screen.findByRole("heading", { name: issue.title });
    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: issue.title }));

    expect(screen.getByRole("combobox", { name: "Filter issues" })).toHaveProperty("value", "all");
    expect(await screen.findByRole("heading", { name: issue.title })).toBeDefined();
    expect(useKeyboardStore.getState().queueCursor?.issueId).toBe(issue.id);
  });

  it("snoozes the displayed follow-up through More while queue shortcuts await a row selection", async () => {
    const other = { ...issue, id: "queue-only", title: "Issue in the queue" };
    const { mutations } = renderInbox({
      queue: [other],
      patch: (init) =>
        Response.json({
          ok: true,
          mode: "live",
          applied: JSON.parse(String(init.body)),
          inverse: { snoozedUntil: null },
        }),
    });
    await screen.findByRole("heading", { name: other.title });
    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: issue.title }));
    await screen.findByRole("heading", { name: issue.title });

    fireEvent.keyDown(window, { key: "d" });
    expect(mutations.mock.calls.filter(([, init]) => init.method === "PATCH")).toEqual([]);

    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Snooze for later" }));
    const snooze = await screen.findByRole("dialog", { name: "Snooze issue" });
    fireEvent.click(within(snooze).getByRole("button", { name: "1 hour" }));

    await waitFor(() =>
      expect(mutations).toHaveBeenCalledWith(
        "/api/issues/" + issue.id,
        expect.objectContaining({ method: "PATCH" })
      )
    );
    expect(mutations.mock.calls.filter(([, init]) => init.method === "PATCH")).toHaveLength(1);
    fireEvent.keyDown(window, { key: "j" });
    expect(await screen.findByRole("heading", { name: other.title })).toBeDefined();
  });

  it("keeps the next issue selected when a failed dismissal restores the first row", async () => {
    const other = {
      ...issue,
      id: "next-in-queue",
      title: "Issue after the dismissal",
      updatedAt: "2026-11-01T00:00:00.000Z",
      triage: null,
    };
    const rejection = Promise.withResolvers<Response>();
    const errorToast = vi.spyOn(toast, "error");
    renderInbox({
      queue: [{ ...issue, triage: null, updatedAt: "2026-11-02T00:00:00.000Z" }, other],
      patch: () => rejection.promise,
    });
    await screen.findByRole("heading", { name: issue.title });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter issues" }), {
      target: { value: "open" },
    });
    fireEvent.keyDown(window, { key: "d" });
    await screen.findByRole("heading", { name: other.title });

    rejection.resolve(Response.json({ error: "Dismissal refused" }, { status: 502 }));
    await waitFor(() =>
      expect(errorToast).toHaveBeenCalledWith(
        "Failed to update issue",
        expect.objectContaining({ action: expect.objectContaining({ label: "Retry" }) })
      )
    );
    expect(screen.getByRole("heading", { name: other.title })).toBeDefined();
    expect(useKeyboardStore.getState().queueCursor?.issueId).toBe(other.id);
    fireEvent.keyDown(window, { key: "k" });
    expect(await screen.findByRole("heading", { name: issue.title })).toBeDefined();
  });

  it("opens a follow-up for a cached row when the queue refresh fails", async () => {
    const { failRefresh, allowRefresh, mutations } = renderInbox();
    await screen.findByRole("heading", { name: issue.title });
    await failRefresh();
    await screen.findByRole("button", { name: "Retry" });
    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: issue.title }));

    expect(await screen.findByRole("heading", { name: issue.title })).toBeDefined();
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    expect(mutations).not.toHaveBeenCalledWith(
      `/api/issues/${issue.id}`,
      expect.objectContaining({ method: "PATCH" })
    );

    allowRefresh();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByRole("button", { name: "Select all" });
    expect(screen.getByRole("heading", { name: issue.title })).toBeDefined();
  });

  it("keeps the queue cursor in place during a failed refresh", async () => {
    const secondIssue = {
      ...issue,
      id: "worst-2",
      number: issue.number + 1,
      title: "Second issue",
    };
    const { failRefresh, allowRefresh } = renderInbox({ queue: [issue, secondIssue] });
    await screen.findByRole("heading", { name: issue.title });
    await failRefresh();
    const retry = await screen.findByRole("button", { name: "Retry" });

    fireEvent.keyDown(window, { key: "j" });
    expect(useKeyboardStore.getState().queueCursor?.issueId).toBe(issue.id);

    allowRefresh();
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: issue.title })).toBeDefined();
    fireEvent.keyDown(window, { key: "j" });
    expect(await screen.findByRole("heading", { name: secondIssue.title })).toBeDefined();
  });

  it("ignores row shortcuts after a failed refresh hides cached rows", async () => {
    const { failRefresh, mutations } = renderInbox();
    await screen.findByRole("heading", { name: issue.title });
    fireEvent.keyDown(window, { key: "Escape" });
    await failRefresh();
    expect(await screen.findByRole("button", { name: "Retry" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Select all" })).toBeNull();

    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    expect(mutations).not.toHaveBeenCalled();
  });

  it("cancels an open bulk-dismiss confirmation when a refresh fails", async () => {
    const { failRefresh, allowRefresh, mutations } = renderInbox();
    fireEvent.click(await screen.findByRole("button", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss selected" }));
    const dialog = screen.getByRole("alertdialog", { name: "Dismiss 1 issue?" });
    const confirm = within(dialog).getByRole("button", { name: "Dismiss 1 issue" });

    await failRefresh();
    await screen.findByText("Could not load the queue");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(useKeyboardStore.getState().bulkConfirmOpen).toBe(false);

    await act(async () => fireEvent.click(confirm));
    expect(mutations).not.toHaveBeenCalled();

    allowRefresh();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Dismiss selected" })).toBeDefined();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("opens follow-up details with W while the reading pane is closed", async () => {
    renderInbox();
    await screen.findByRole("heading", { name: issue.title });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("heading", { name: issue.title })).toBeNull());
    fireEvent.keyDown(window, { key: "w" });

    expect(await screen.findByRole("dialog", { name: "Follow-up" })).toBeDefined();
  });
});
