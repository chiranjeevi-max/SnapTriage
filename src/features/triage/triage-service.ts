/**
 * @module triage/triage-service
 *
 * The one server-side path that writes a triage change.
 *
 * `PATCH /api/issues/[id]` and `POST /api/issues/[id]/apply-preset` both call
 * {@link applyTriage}, so a preset cannot reach the provider through a route
 * ordinary triage does not also take.
 *
 * The ordering is why this module exists. A live write calls the provider
 * first and commits personal fields only after it succeeds, because the inline
 * implementation that preceded it wrote priority, snooze, and dismiss before
 * the provider call: a rejected label then left the personal half applied with
 * no label to show for it. Batch mode cannot half-fail, so it stages the merge
 * in a single write and never calls the provider.
 *
 * Everything is re-derived here from the session. Ownership, write permission,
 * provider limits, and the effective sync mode are all read from the database,
 * so a caller cannot widen what the payload is allowed to do by omitting a
 * check or by claiming a mode.
 */
import { and, eq } from "drizzle-orm";
import { typedDb } from "@/lib/db/query";
import { issues, repos, triageState } from "@/lib/db/schema";
import { getProvider } from "@/lib/providers";
import { providerLimits, type IssueUpdate, type ProviderName } from "@/lib/provider-interface";
import { getProviderToken } from "@/features/auth/get-provider-token";
import {
  applyNameChanges,
  effectiveTriageState,
  mergePendingChanges,
  type PendingChanges,
  type TriagePayload,
  type TriageWrite,
} from "@/features/triage/types";
import { apiLogger } from "@/lib/logger";

/** How a triage write landed: written to the provider, or staged for a batch push. */
export type TriageMode = TriageWrite["mode"];

/** One triage write, already scoped to the user who requested it. */
export interface ApplyTriageInput {
  userId: string;
  issueId: string;
  payload: TriagePayload;
  batch?: boolean;
}

/** The triage values a write replaced, as read inside the same operation. */
interface ReplacedValues {
  priority: number | null;
  labels: string[];
  assignees: string[];
}

type AppliedTriage = TriageWrite & {
  ok: true;
  previous: ReplacedValues;
  staged: PendingChanges | null;
};

export type ApplyTriageResult = AppliedTriage | { ok: false; status: number; error: string };

function hasProviderChanges({ labels, assignees, state }: IssueUpdate): boolean {
  return Boolean(
    state ||
    labels?.add?.length ||
    labels?.remove?.length ||
    assignees?.add?.length ||
    assignees?.remove?.length
  );
}

/**
 * What to tell the user when the provider accepted a write that could not be
 * recorded locally.
 *
 * The repair differs by field, so the message has to as well. A sync rewrites the
 * issue row from the provider, so labels, assignees, and state do catch up.
 * Personal settings live in `triage_state`, which no sync touches, so those are
 * genuinely lost and saying otherwise would be a promise the app cannot keep.
 *
 * @param provider - The provider that accepted the write.
 * @param payload - The change that was sent.
 * @returns One sentence describing which half, if any, will reconcile.
 */
export function localRecordingFailureMessage(provider: string, payload: TriagePayload): string {
  // A pair whose values all cancelled out sends nothing to the provider, which is
  // the same rule `payloadToIssueUpdate` applies. Counting it here would promise a
  // sync for a no-op.
  const providerFields = hasProviderChanges(payload);
  const personalFields =
    "priority" in payload || "snoozedUntil" in payload || "dismissed" in payload;

  if (providerFields && personalFields) {
    return `${provider} accepted the change, but it could not be recorded locally. The provider side will catch up on the next sync; the priority, snooze, and dismiss settings may need to be set again.`;
  }
  if (providerFields) {
    return `${provider} accepted the change, but it could not be recorded locally. The next sync will catch up.`;
  }
  return "The change could not be saved. Please try again.";
}

/**
 * Decide how a write to one repository lands.
 *
 * The repository's `syncMode` wins over the request's `batch` flag, so a batch
 * repository cannot be pushed live by a client that omits the flag, and the
 * mode a client is told about is the mode the server actually used.
 *
 * @param syncMode - The repository's stored `syncMode`.
 * @param batch - The request's own batch preference, if it sent one.
 * @returns The mode the write will use.
 */
export function resolveTriageMode(syncMode: string, batch?: boolean): TriageMode {
  return batch === true || syncMode === "batch" ? "batch" : "live";
}

/**
 * Load an issue with its repository and the user's triage row.
 *
 * The join through `repos.userId` is the ownership check: an issue in another
 * user's repository resolves to nothing here, so every caller gets "not found"
 * for it without a separate permission test that could be forgotten.
 *
 * @param userId - The authenticated user.
 * @param issueId - The issue's primary key.
 * @returns The issue, its repo, the triage row (or `null`), or `null` when unowned.
 */
export async function loadTriageContext(userId: string, issueId: string) {
  const rows = await typedDb
    .select({ issue: issues, repo: repos })
    .from(issues)
    .innerJoin(repos, eq(repos.id, issues.repoId))
    .where(and(eq(issues.id, issueId), eq(repos.userId, userId)));

  const row = rows[0];
  if (!row) return null;

  const triageRows = await typedDb
    .select()
    .from(triageState)
    .where(and(eq(triageState.issueId, issueId), eq(triageState.userId, userId)));

  return { issue: row.issue, repo: row.repo, triage: triageRows[0] ?? null };
}

/**
 * Convert the personal half of a payload into a `triage_state` update.
 *
 * `priority: null` and `dismissed: false` are meaningful values, so presence is
 * tested with `!== undefined` rather than truthiness — a clear must not be read
 * as "leave it alone".
 *
 * @param payload - The payload being applied.
 * @returns The columns to write, or `null` when the payload touches none of them.
 */
function personalFields(payload: TriagePayload): Record<string, unknown> | null {
  const fields: Record<string, unknown> = {};
  if (payload.priority !== undefined) fields.priority = payload.priority;
  if (payload.snoozedUntil !== undefined)
    fields.snoozedUntil = payload.snoozedUntil ? new Date(payload.snoozedUntil) : null;
  if (payload.dismissed !== undefined) fields.dismissed = payload.dismissed;
  if (Object.keys(fields).length === 0) return null;
  return fields;
}

/**
 * Merge the provider-facing half of a payload into a cached issue row.
 *
 * The provider is the source of truth and has already accepted the change by
 * the time this runs; the local row is the cache being brought level with it.
 *
 * @param issue - The cached issue row.
 * @param payload - The payload the provider accepted.
 * @returns The columns to write, or `null` when no provider field was touched.
 */
type IssueFields = Pick<typeof issues.$inferSelect, "labels" | "assignees" | "state">;
type PersonalFields = Pick<
  typeof triageState.$inferSelect,
  "priority" | "snoozedUntil" | "dismissed"
>;

function providerFields(
  issue: IssueFields,
  payload: IssueUpdate,
  provider: string
): Partial<IssueFields> {
  const fields: Partial<IssueFields> = {};

  if (payload.labels) {
    fields.labels = applyNameChanges(issue.labels ?? [], payload.labels);
  }

  if (payload.assignees) {
    const { add, remove } = payload.assignees;
    // GitLab rebuilds its assignee IDs by removing first and then adding.
    fields.assignees =
      provider === "gitlab"
        ? applyNameChanges(applyNameChanges(issue.assignees, { remove }), { add })
        : applyNameChanges(issue.assignees, payload.assignees);
  }

  if (payload.state) fields.state = payload.state;

  return fields;
}

function reverseNames(before: string[], after: string[]): TriagePayload["labels"] {
  const oldNames = new Set(before.map((name) => name.toLowerCase()));
  const newNames = new Set(after.map((name) => name.toLowerCase()));
  const add = before.filter((name) => !newNames.has(name.toLowerCase()));
  const remove = after.filter((name) => !oldNames.has(name.toLowerCase()));
  return add.length || remove.length ? { add, remove } : undefined;
}

function appliedWrite(
  mode: TriageMode,
  applied: TriagePayload,
  issue: IssueFields,
  personal: PersonalFields | null,
  {
    batch,
    liveAfter,
  }: {
    batch?: { before: PendingChanges | null; after: PendingChanges };
    liveAfter?: Partial<IssueFields>;
  } = {}
): AppliedTriage {
  const before = effectiveTriageState(issue, batch?.before);
  const after = batch ? effectiveTriageState(issue, batch.after) : liveAfter;
  const inverse: TriagePayload = {};
  if (applied.priority !== undefined && applied.priority !== (personal?.priority ?? null)) {
    inverse.priority = personal?.priority ?? null;
  }
  if (applied.snoozedUntil !== undefined) {
    const previous = personal?.snoozedUntil?.toISOString() ?? null;
    if (applied.snoozedUntil !== previous) inverse.snoozedUntil = previous;
  }
  if (applied.dismissed !== undefined && applied.dismissed !== (personal?.dismissed ?? false)) {
    inverse.dismissed = personal?.dismissed ?? false;
  }
  if (applied.state) {
    const state = batch?.before?.state ?? (issue.state === "closed" ? "closed" : "open");
    if (state !== applied.state) inverse.state = state;
  }
  const labels =
    applied.labels && after?.labels ? reverseNames(before.labels, after.labels) : undefined;
  if (labels) inverse.labels = labels;
  const assignees =
    applied.assignees && after?.assignees
      ? reverseNames(before.assignees, after.assignees)
      : undefined;
  if (assignees) inverse.assignees = assignees;

  return {
    ok: true,
    mode,
    applied,
    inverse,
    previous: {
      priority: personal?.priority ?? null,
      labels: issue.labels ?? [],
      assignees: issue.assignees ?? [],
    },
    staged: batch?.before ?? null,
    pendingChanges: batch?.after,
  };
}

/**
 * How many times a staged merge is re-attempted after losing a write race.
 *
 * Three is enough to absorb the realistic case — two tabs, occasionally a third
 * writer — without a loop that could run long under contention. Exhausting them
 * is reported rather than retried forever.
 */
const STAGE_RETRIES = 3;

/**
 * Apply one triage payload to one of the user's issues.
 *
 * Batch repositories merge into `triage_state.pendingChanges` and set
 * `batchPending`; nothing reaches the provider until an explicit push. Live
 * repositories call the provider first and commit the personal fields and the
 * cached issue row only once that call has succeeded, so a failed write leaves
 * the issue exactly as it was.
 *
 * @param input - The user, the issue, the payload, and an optional batch request.
 * @returns The mode used and the payload applied, or a status and message.
 */
export async function applyTriage(input: ApplyTriageInput): Promise<ApplyTriageResult> {
  const { userId, issueId, payload, batch } = input;
  const startedAt = performance.now();

  const context = await loadTriageContext(userId, issueId);
  if (!context) return { ok: false, status: 404, error: "Issue not found" };
  const { issue, repo, triage } = context;

  const { labels, assignees, state } = payload;
  const touchesProvider = Boolean(labels || assignees || state);

  // The provider decides how long a label or a login may be. Checking before
  // anything is written keeps a value the provider would reject from changing
  // local state first.
  const limits = providerLimits[repo.provider as ProviderName];
  const overLimit = (values: string[] | undefined, max: number) =>
    values?.some((value) => value.length > max) ?? false;

  if (overLimit(labels?.add, limits.label) || overLimit(labels?.remove, limits.label)) {
    return {
      ok: false,
      status: 400,
      error: `Label names are limited to ${limits.label} characters on ${repo.provider}`,
    };
  }

  if (overLimit(assignees?.add, limits.login) || overLimit(assignees?.remove, limits.login)) {
    return {
      ok: false,
      status: 400,
      error: `Logins are limited to ${limits.login} characters on ${repo.provider}`,
    };
  }

  // GitLab reads label lists as comma-separated, so a comma would split one name
  // in two and the provider would silently apply labels the user never named.
  if (repo.provider === "gitlab") {
    const labelNames = [...(labels?.add ?? []), ...(labels?.remove ?? [])];
    if (labelNames.some((name) => name.includes(","))) {
      return { ok: false, status: 400, error: "Label names cannot contain commas on gitlab" };
    }
  }

  if (touchesProvider && repo.permission !== "admin" && repo.permission !== "write") {
    return { ok: false, status: 403, error: "Insufficient repository permission" };
  }

  const mode = resolveTriageMode(repo.syncMode, batch);

  let triageRow = triage;

  // Two concurrent first writes to the same issue would otherwise race to
  // insert; the unique index settles it and the loser re-reads the winner's row.
  const ensureTriageRow = async () => {
    if (triageRow) return triageRow.id;

    await typedDb
      .insert(triageState)
      .values({ issueId, userId, updatedAt: new Date() })
      .onConflictDoNothing({ target: [triageState.issueId, triageState.userId] });

    const existing = await typedDb
      .select()
      .from(triageState)
      .where(and(eq(triageState.issueId, issueId), eq(triageState.userId, userId)));
    if (!existing[0]) throw new Error("Failed to get triage state");
    triageRow = existing[0];
    return existing[0].id;
  };

  const personal = personalFields(payload);

  if (mode === "batch") {
    if (!personal && !touchesProvider) {
      return appliedWrite(mode, payload, issue, triage);
    }

    const triageId = await ensureTriageRow();

    if (touchesProvider) {
      // Retry against the winning revision so concurrent staging keeps both changes.
      for (let attempt = 0; attempt < STAGE_RETRIES; attempt++) {
        const current = await typedDb
          .select()
          .from(triageState)
          .where(and(eq(triageState.id, triageId), eq(triageState.userId, userId)));
        const seen = current[0];
        if (!seen) break;

        const staged = seen.pendingChanges as PendingChanges | null;
        const merged = mergePendingChanges(
          staged ?? {},
          { labels, assignees, state },
          // What the issue carries upstream. A removal of a label that is staged
          // as an addition is only real when the issue already has it, and the
          // diff alone cannot tell those apart.
          issue.labels ?? [],
          issue.assignees ?? []
        );
        const write = appliedWrite(mode, payload, issue, seen, {
          batch: { before: staged, after: merged },
        });
        const written = await typedDb
          .update(triageState)
          .set({
            ...personal,
            batchPending: true,
            pendingChanges: merged as Record<string, unknown>,
            // The token and the value that invalidates it move together, so a
            // concurrent writer always sees a revision it did not read.
            revision: seen.revision + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(triageState.id, triageId),
              eq(triageState.userId, userId),
              eq(triageState.revision, seen.revision)
            )
          )
          .returning({ id: triageState.id });

        if (written.length > 0) {
          apiLogger.info(
            { issueId, mode, durationMs: Math.round(performance.now() - startedAt) },
            "Triage write staged for batch push"
          );
          return write;
        }
      }

      return {
        ok: false,
        status: 409,
        error: "Another change was staged at the same time. Try again.",
      };
    }

    const write = appliedWrite(mode, payload, issue, triageRow);
    await typedDb
      .update(triageState)
      .set({ ...personal, updatedAt: new Date() })
      .where(and(eq(triageState.id, triageId), eq(triageState.userId, userId)));

    apiLogger.info(
      { issueId, mode, durationMs: Math.round(performance.now() - startedAt) },
      "Triage write staged for batch push"
    );
    return write;
  }

  const providerChanges = { labels, assignees, state };
  const capturePrevious = hasProviderChanges(providerChanges);
  let before: IssueFields = issue;

  if (touchesProvider) {
    const token = await getProviderToken(userId, repo.provider as ProviderName);
    if (!token) return { ok: false, status: 403, error: "No provider token available" };

    const provider = getProvider(repo.provider);
    try {
      const previous = await provider.updateIssue(
        repo.owner,
        repo.name,
        issue.number,
        token,
        providerChanges,
        { capturePrevious }
      );
      if (previous) before = previous;
    } catch (err) {
      // Nothing is committed on this path: the caller's optimistic update
      // rolls back to a local state that still matches upstream.
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : "Provider update failed",
      };
    }
  }

  const cacheUpdate = capturePrevious ? providerFields(before, providerChanges, repo.provider) : {};
  const write = appliedWrite(mode, payload, before, triage, { liveAfter: cacheUpdate });

  // Everything below runs after the provider has already accepted the write, so
  // it cannot be rolled back: a throw here would reach the route as a 500 and the
  // client would roll its optimistic update back to values upstream no longer
  // holds. The cached issue row is written first because it mirrors what the
  // provider just did — a failure in the personal write after this cannot leave
  // the cache disagreeing with upstream, and a sync would otherwise silently
  // revert the change the user just saw succeed.
  try {
    if (Object.keys(cacheUpdate).length > 0) {
      await typedDb
        .update(issues)
        .set(cacheUpdate)
        .where(and(eq(issues.id, issueId), eq(issues.repoId, repo.id)));
    }

    if (personal) {
      const triageId = await ensureTriageRow();
      await typedDb
        .update(triageState)
        .set({ ...personal, updatedAt: new Date() })
        .where(and(eq(triageState.id, triageId), eq(triageState.userId, userId)));
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    apiLogger.error(
      { issueId, mode, touchesProvider, error: message },
      "Triage write not recorded"
    );

    // A personal-only write never reached the provider, so there is nothing
    // upstream that succeeded and the message must not claim otherwise.
    if (!touchesProvider) {
      return {
        ok: false,
        status: 502,
        error: "Could not record the change. Try again.",
      };
    }

    // The provider accepted it, so the client must keep its optimistic state
    // rather than roll back to values upstream no longer holds.
    //
    return {
      ...write,
      warning: localRecordingFailureMessage(repo.provider, payload),
    };
  }

  apiLogger.info(
    { issueId, mode, durationMs: Math.round(performance.now() - startedAt) },
    "Triage write completed"
  );
  return write;
}
