/**
 * @module tests/unit/app/api/issues/route
 *
 * Unit tests for `PATCH /api/issues/[id]` after it was moved onto the shared
 * triage service.
 *
 * The route's observable contract must not change — 401/400/403/404/502 and a
 * `{ ok: true }` body — but the ordering behind it must: on a live write the
 * provider is called before `triage_state` is touched, and a provider rejection
 * commits nothing at all.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PATCH } from "@/app/api/issues/[id]/route";
import { auth } from "@/auth";
import { getProviderToken } from "@/features/auth/get-provider-token";
import { githubProvider } from "@/lib/github";
import { getProvider } from "@/lib/providers";
import type { IssueProvider } from "@/lib/provider-interface";
import { ISSUE_ID, fakeDb, issueRow, repoRow, triageRow } from "../../../support/fake-db";
import { issues as issuesTable, triageState as triageStateTable } from "@/lib/db/schema";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/get-provider-token", () => ({ getProviderToken: vi.fn() }));
vi.mock("@/lib/providers", () => ({ getProvider: vi.fn() }));
vi.mock("@/lib/db/query", async () => {
  const { fakeDb } = await import("../../../support/fake-db");
  return { typedDb: fakeDb.typedDb };
});
vi.mock("@/lib/logger", () => ({
  apiLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mockAuth = vi.mocked(auth);
const mockGetProviderToken = vi.mocked(getProviderToken);
const mockGetProvider = vi.mocked(getProvider);

let lastStatus = 0;
let lastBody: unknown = null;

vi.mock("next/server", () => ({
  NextResponse: {
    json: vi.fn((body: unknown, init?: { status?: number }) => {
      lastStatus = init?.status ?? 200;
      lastBody = body;
      return { status: lastStatus, body } as never;
    }),
  },
}));

function providerStub(updateIssue: () => Promise<void>) {
  return {
    updateIssue: vi.fn(updateIssue),
    fetchIssues: vi.fn().mockResolvedValue([]),
    getRepoPermission: vi.fn().mockResolvedValue("write"),
  } satisfies IssueProvider;
}

async function patchIssue(body: unknown, issueId = ISSUE_ID) {
  const req = new Request(`http://localhost/api/issues/${issueId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  await PATCH(req, { params: Promise.resolve({ id: issueId }) });
  return { status: lastStatus, body: lastBody };
}

afterEach(() => {
  // Restored here rather than at the end of a test body: a failed assertion
  // would otherwise leave `typedDb.update` throwing for every later test.
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  fakeDb.reset();
  lastStatus = 0;
  lastBody = null;
  mockAuth.mockResolvedValue({ user: { id: "user-1" } } as never);
  mockGetProviderToken.mockResolvedValue("token-abc");
  mockGetProvider.mockReturnValue(providerStub(async () => {}));
});

describe("PATCH /api/issues/:id", () => {
  /**
   * @target PATCH /api/issues/:id
   * @dependencies auth
   * @scenario No session
   * @expectedOutput 401
   */
  it("should return 401 when not authenticated", async () => {
    mockAuth.mockResolvedValue(null as never);

    const res = await patchIssue({ priority: 1 });

    expect(res.status).toBe(401);
    expect(fakeDb.state.log).toHaveLength(0);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies triagePatchSchema
   * @scenario Priority outside the accepted range
   * @expectedOutput 400 and no write
   */
  it("should return 400 for an invalid body", async () => {
    const res = await patchIssue({ priority: 9 });

    expect(res.status).toBe(400);
    expect(fakeDb.state.log).toHaveLength(0);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies loadTriageContext
   * @scenario The issue belongs to another user's repo
   * @expectedOutput 404, never 403
   */
  it("should return 404 for a foreign issue", async () => {
    fakeDb.state.rows.repo.push(repoRow({ userId: "user-2" }));
    fakeDb.state.rows.issue.push(issueRow());

    const res = await patchIssue({ priority: 1 });

    expect(res.status).toBe(404);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies applyTriage
   * @scenario A combined write on a live repo: priority plus a label
   * @expectedOutput `{ ok: true }`, with the provider called before either local
   *                 write. This is the ordering the refactor is for.
   */
  it("should call the provider before committing local fields", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "live" }));
    fakeDb.state.rows.issue.push(issueRow());
    fakeDb.state.rows.triage_state.push(triageRow({ priority: 3 }));

    const updateIssue = vi.fn(async () => {
      fakeDb.state.log.push("provider:updateIssue");
    });
    mockGetProvider.mockReturnValue(providerStub(updateIssue));

    const res = await patchIssue({ priority: 1, labels: { add: ["bug"] } });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      mode: "live",
      applied: { priority: 1, labels: { add: ["bug"] } },
      inverse: { priority: 3, labels: { add: [], remove: ["bug"] } },
    });

    const log = fakeDb.state.log;
    const providerIndex = log.indexOf("provider:updateIssue");
    expect(providerIndex).toBeGreaterThanOrEqual(0);
    expect(log.indexOf("db:update:triage_state")).toBeGreaterThan(providerIndex);
    expect(log.indexOf("db:update:issue")).toBeGreaterThan(providerIndex);

    expect(fakeDb.state.rows.triage_state[0].priority).toBe(1);
    expect(fakeDb.state.rows.issue[0].labels).toEqual(["bug"]);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies getProvider.updateIssue
   * @scenario The provider rejects the write of a payload that also carried a
   *           priority
   * @expectedOutput 502 and the priority is left at its previous value. Before
   *                 the refactor the priority was committed first and survived
   *                 the failure.
   */
  it("should commit nothing when the provider rejects a combined write", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "live" }));
    fakeDb.state.rows.issue.push(issueRow());
    fakeDb.state.rows.triage_state.push(triageRow({ priority: 3 }));
    mockGetProvider.mockReturnValue(
      providerStub(async () => {
        throw new Error("label does not exist");
      })
    );

    const res = await patchIssue({ priority: 0, labels: { add: ["bug"] } });

    expect(res.status).toBe(502);
    expect((res.body as { error: string }).error).toBe("label does not exist");
    expect(fakeDb.state.rows.triage_state[0].priority).toBe(3);
    expect(fakeDb.state.rows.issue[0].labels).toEqual([]);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies applyTriage
   * @scenario A batch repository
   * @expectedOutput 200 with the change staged and the provider never called
   */
  it("should stage the change on a batch repo without a provider call", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "batch" }));
    fakeDb.state.rows.issue.push(issueRow());
    fakeDb.state.rows.triage_state.push(triageRow());

    const res = await patchIssue({ priority: 2, labels: { add: ["bug"] } });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      mode: "batch",
      applied: { priority: 2, labels: { add: ["bug"] } },
      inverse: { priority: null, labels: { add: [], remove: ["bug"] } },
      pendingChanges: { labels: { add: ["bug"], remove: [] } },
    });
    expect(mockGetProvider).not.toHaveBeenCalled();
    expect(fakeDb.state.rows.triage_state[0].batchPending).toBe(true);
    expect(fakeDb.state.rows.triage_state[0].pendingChanges).toEqual({
      labels: { add: ["bug"], remove: [] },
    });
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies applyTriage, mergePendingChanges
   * @scenario Two staging writes run against the same row before either commits
   * @expectedOutput Both sets of values are staged. The merge is a
   *                 read-modify-write, so a second write that merged from its own
   *                 pre-write snapshot would replace the first one's values with
   *                 a bundle that never contained them.
   */
  it("should keep both sets of values when two staging writes race", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "batch" }));
    fakeDb.state.rows.issue.push(issueRow());
    fakeDb.state.rows.triage_state.push(triageRow());

    await Promise.all([
      patchIssue({ labels: { add: ["bug"] } }),
      patchIssue({ assignees: { add: ["octocat"] } }),
    ]);

    const staged = fakeDb.state.rows.triage_state[0].pendingChanges as {
      labels?: { add: string[] };
      assignees?: { add: string[] };
    };

    // Whatever the interleaving, neither write may be lost.
    expect(staged.labels?.add ?? []).toContain("bug");
    expect(staged.assignees?.add ?? []).toContain("octocat");
  });

  it("undoes a staged write to the previous staged values", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "batch" }));
    fakeDb.state.rows.issue.push(issueRow({ labels: ["bug"], state: "open" }));
    const pending = { labels: { add: [], remove: ["bug"] }, state: "closed" as const };
    fakeDb.state.rows.triage_state.push(triageRow({ batchPending: true, pendingChanges: pending }));

    const stage = await patchIssue({ labels: { add: ["bug"] }, state: "open" });
    expect(stage.status).toBe(200);
    expect(stage.body).toMatchObject({ mode: "batch", inverse: pending });

    const { inverse } = stage.body as { inverse: typeof pending };
    const undo = await patchIssue({ ...inverse, batch: true });
    expect(undo.status).toBe(200);
    expect(fakeDb.state.rows.triage_state[0].pendingChanges).toEqual(pending);
    expect(mockGetProvider).not.toHaveBeenCalled();
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies applyTriage
   * @scenario The provider accepts the write, then recording it locally fails
   * @expectedOutput A 200 carrying a warning, not a 502. Upstream really did
   *                 change, so a failure status makes the client roll its
   *                 optimistic update back to values the provider no longer
   *                 holds. The cached issue row is written first, so it still
   *                 mirrors the provider after the personal write fails.
   */
  it("should keep the write successful when only local recording fails", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "live" }));
    fakeDb.state.rows.issue.push(issueRow());
    fakeDb.state.rows.triage_state.push(triageRow({ priority: 3 }));

    const updateIssue = vi.fn(async () => {});
    mockGetProvider.mockReturnValue(providerStub(updateIssue));

    const { typedDb } = await import("@/lib/db/query");
    const originalUpdate = typedDb.update.bind(typedDb);
    vi.spyOn(typedDb, "update").mockImplementation(((table: unknown) => {
      // Only the triage row fails; the issue cache write has already landed.
      if (table === triageStateTable) throw new Error("database is locked");
      return originalUpdate(table as never);
    }) as never);

    const res = await patchIssue({ priority: 0, labels: { add: ["bug"] } });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      mode: "live",
      applied: { priority: 0, labels: { add: ["bug"] } },
      inverse: { priority: 3, labels: { add: [], remove: ["bug"] } },
      warning: expect.stringContaining("accepted the change"),
    });
    expect(updateIssue).toHaveBeenCalledTimes(1);
    expect(fakeDb.state.rows.issue[0].labels).toEqual(["bug"]);
  });

  it("undoes a live label removal after an earlier cache write failed", async () => {
    fakeDb.state.rows.repo.push(repoRow());
    fakeDb.state.rows.issue.push(issueRow());
    mockGetProvider.mockReturnValue(githubProvider);

    const upstreamLabels = new Set<string>(["needs-repro"]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const path = new URL(input).pathname;
        if (path === "/repos/octo/repo/issues/7" && !init?.method) {
          return Response.json({
            labels: [...upstreamLabels].map((name) => ({ name })),
            assignees: [],
            state: "open",
          });
        }
        if (path === "/repos/octo/repo/issues/7/labels" && init?.method === "POST") {
          const { labels } = JSON.parse(String(init.body)) as { labels: string[] };
          for (const label of labels) upstreamLabels.add(label);
        } else if (path === "/repos/octo/repo/issues/7/labels/bug" && init?.method === "DELETE") {
          upstreamLabels.delete("bug");
        } else {
          return new Response(null, { status: 404 });
        }
        return Response.json([...upstreamLabels].map((name) => ({ name })));
      })
    );
    const { typedDb } = await import("@/lib/db/query");
    const originalUpdate = typedDb.update.bind(typedDb);
    const update = vi.spyOn(typedDb, "update").mockImplementation(((table: unknown) => {
      if (table === issuesTable) throw new Error("database is locked");
      return originalUpdate(table as never);
    }) as never);

    const add = await patchIssue({ labels: { add: ["bug"] } });
    expect(add).toMatchObject({
      status: 200,
      body: { warning: expect.stringContaining("accepted the change") },
    });
    expect([...upstreamLabels]).toEqual(["needs-repro", "bug"]);
    expect(fakeDb.state.rows.issue[0].labels).toEqual([]);

    const alreadyPresent = await patchIssue({ labels: { add: ["needs-repro"] } });
    expect(alreadyPresent).toMatchObject({ status: 200, body: { inverse: {} } });
    expect(fakeDb.state.rows.issue[0].labels).toEqual([]);
    update.mockRestore();

    const remove = await patchIssue({ labels: { remove: ["bug"] } });
    const inverse = { labels: { add: ["bug"], remove: [] } };
    expect(remove).toMatchObject({ status: 200, body: { inverse } });
    expect([...upstreamLabels]).toEqual(["needs-repro"]);
    expect(fakeDb.state.rows.issue[0].labels).toEqual(["needs-repro"]);

    expect((await patchIssue(inverse)).status).toBe(200);
    expect([...upstreamLabels]).toEqual(["needs-repro", "bug"]);
    expect(fakeDb.state.rows.issue[0].labels).toEqual(["needs-repro", "bug"]);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies applyTriage
   * @scenario A priority-only change on a live repo with no provider token
   * @expectedOutput 200: priority is personal, so it needs no provider token
   */
  it("should apply a priority-only change without a provider token", async () => {
    fakeDb.state.rows.repo.push(repoRow({ syncMode: "live" }));
    fakeDb.state.rows.issue.push(issueRow());
    mockGetProviderToken.mockResolvedValue(null);

    const res = await patchIssue({ priority: 1 });

    expect(res.status).toBe(200);
    expect(fakeDb.state.rows.triage_state[0].priority).toBe(1);
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies applyTriage
   * @scenario A read-only repository receiving a label change
   * @expectedOutput 403
   */
  it("should return 403 for a provider write on a read-only repo", async () => {
    fakeDb.state.rows.repo.push(repoRow({ permission: "read" }));
    fakeDb.state.rows.issue.push(issueRow());

    const res = await patchIssue({ labels: { add: ["bug"] } });

    expect(res.status).toBe(403);
    expect(mockGetProvider).not.toHaveBeenCalled();
  });

  /**
   * @target PATCH /api/issues/:id
   * @dependencies providerLimits
   * @scenario A label longer than the provider accepts
   * @expectedOutput 400 before anything is written
   */
  it("should return 400 for a label over the provider limit", async () => {
    fakeDb.state.rows.repo.push(repoRow({ provider: "github" }));
    fakeDb.state.rows.issue.push(issueRow());
    fakeDb.state.rows.triage_state.push(triageRow({ priority: 3 }));

    const res = await patchIssue({ priority: 0, labels: { add: ["x".repeat(51)] } });

    expect(res.status).toBe(400);
    expect(fakeDb.state.rows.triage_state[0].priority).toBe(3);
  });
});
