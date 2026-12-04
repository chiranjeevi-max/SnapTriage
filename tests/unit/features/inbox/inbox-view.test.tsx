/** @module tests/unit/features/inbox/inbox-view */
/* @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

function renderInbox({ empty = false } = {}) {
  let refreshFails = false;
  const mutations = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (init?.method && init.method !== "GET") mutations(path, init);
      if (path.startsWith("/api/issues?")) {
        return refreshFails
          ? Response.json(null, { status: 503 })
          : Response.json(empty ? [] : [issue]);
      }
      if (path === "/api/repos") return Response.json(WORST_CASE_REPOS);
      if (path === "/api/follow-ups")
        return Response.json({ entries: [followUp], checkedAt: null });
      if (path === `/api/issues/${issue.id}`) return Response.json(issue);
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
    renderInbox({ empty: true });
    fireEvent.click(screen.getByText("Follow-ups", { exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: issue.title }));

    expect(await screen.findByRole("heading", { name: issue.title })).toBeDefined();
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
