# Architecture & Technology Stack

SnapTriage is a keyboard-first issue triage tool. It aggregates issues, repositories, and labels from the GitHub and GitLab APIs.

## Core Stack

- **Framework**: Next.js 16 (App Router) with TypeScript
- **Styling**: Tailwind CSS v4 & shadcn/ui
- **State Management**:
  - Server State: TanStack Query (React Query), with `staleTime: 60s` and `refetchOnWindowFocus: false`. Each feature names its own key: `["issues"]`, `["issue", id]`, `["draft", issueId]`, `["comments", issueId]`, `["presets", repoId]`, `["follow-ups"]`, `["saved-replies"]`.
  - Client State: Zustand, for what has no server copy: selection, open pickers, and the undo stack.
- **Database**:
  - Local/Self-Hosted: SQLite
  - Serverless/Vercel: Postgres via Drizzle ORM
- **Authentication**: Auth.js (NextAuth v5) supporting OAuth and Personal Access Tokens (PAT).

## Data Flow & Sync Modes

SnapTriage connects to remote providers (GitHub and GitLab) to fetch issues, repositories, and labels. The provider round trip is the slow part of triage, so writes are optimistic.

Labels, assignees, and open or closed state are provider fields. Live mode sends those changes immediately. The UI updates ahead of the request and rolls back if the provider rejects it. Batch mode stages provider changes in `pendingChanges` until the user presses `Shift+P`. Priority, snoozing, and dismissal stay in SnapTriage.

Webhook updates (optional): a GitHub or GitLab webhook calling `/api/webhooks/[provider]` syncs the matching connected repos immediately, on top of the polling interval. The shared secret travels in the provider's own header: `X-Hub-Signature-256` (HMAC-SHA256 over the raw body) for GitHub, `X-Gitlab-Token` for GitLab. It never travels in a query string that would land in access logs.

## Presets, replies, and follow-ups

A preset re-applies a saved decision, a reply publishes a comment, and a follow-up parks an issue until something changes. The three share `triage_state` but not their invariants.

**Presets** live in `triage_preset`, scoped to one repository. Applying one resolves it against the issue before writing, so the preview and the write use the same input. The resolver only ever adds, and a value the issue already carries is reported as `=` and kept out of the payload, so re-applying a preset changes nothing. In live mode the provider is called before `triage_state` is written, so a failed provider call leaves the issue as it was. In batch mode the resolution is merged into `pendingChanges`, and the write is conditional on a `revision` counter so two tabs staging at once cannot overwrite each other.

**Replies** are published with no idempotency key. `reply_draft` holds the text and a claim. Before the provider call, `claimAttempt` records `sendAttemptedAt`, a random `sendClaimId`, and a `sendInFlightUntil` lease. The claim is an insert-then-conditional-update, so only one caller can take it. A confirmed success deletes the draft. A definitive provider rejection clears the claim and keeps the text, so the reply stays editable. Anything ambiguous (timeout, abort, 5xx) keeps the claim, so Send stays withheld until the user checks the issue. Every completion write is scoped to `sendClaimId`, so a call that outlives its lease cannot touch a newer attempt.

**Follow-ups** live in `follow_up`, one row per issue, and the row itself is the baseline. `lastSeenCommentId` and `lastSeenCommentAt` record what the user had read when they parked the issue. A detection pass reads comments after that baseline and raises the issue when a human replies or it reopens. `attemptedAt` drives scheduling and `checkedAt` means the last completed check, so a row that keeps failing rotates behind the ones that have not had a turn. A detection pass never advances the baseline; only an explicit review does, or a re-arm.

## Deployment Strategy

Set `AUTH_SECRET` to the output of `openssl rand -base64 32` and keep it when you upgrade. Set `AUTH_URL` to the URL users open. Token sign-in works with either provider. For OAuth, set the provider credentials from [the environment template](../.env.example) and register the callback using your deployment URL.

Set `TRUSTED_PROXY_HOPS` to the number of trusted proxies that append the client address to `X-Forwarded-For`. For example, use `1` behind a single proxy that appends that address. With `0`, the app ignores forwarding headers and unauthenticated traffic shares one rate-limit bucket.

<a name="deploy-docker"></a>

### Docker (Local & Self-Hosted)

From the repository root, copy `.env.example` to `.env.local` and set `AUTH_SECRET` and `AUTH_URL`. Keep the default `SQLITE_PATH` to store SQLite in the `snaptriage-data` volume.

```sh
docker compose -f docker/docker-compose.yml up --build -d
```

Compose runs the migrations against the same database the app uses and starts the app after they succeed. The app listens on port 3000. If startup stops at migration, inspect it with `docker compose -f docker/docker-compose.yml logs migrate`.

Before upgrading, stop the app and back up the database. Keep `AUTH_SECRET` and any configured `AUTH_SALT` with the deployment configuration so you can still decrypt provider tokens after restoring the database. Pull the revision you want to run, then repeat the startup command to apply its migrations.

<a name="deploy-vercel"></a>

### Vercel (Serverless)

1. Create a Neon Postgres database. Set `DATABASE_URL` to its connection string in the Vercel project, alongside the settings above.
2. From a checkout of the revision you plan to deploy, run `npm ci` and then `npm run db:migrate` with the same `DATABASE_URL` exported in your shell. The migration command reads the shell environment and applies the migrations in `drizzle-pg/`.
3. Deploy the revision and verify sign-in and the first sync before sending users to it.

For upgrades, back up the database before applying migrations. The migration command tracks applied changes in `drizzle.__drizzle_migrations`. For a legacy database created by hand, check that its schema matches `drizzle-pg/0000_jittery_dreadnoughts.sql` exactly before recording that migration as applied:

<details>
<summary>Record the initial migration for an existing database</summary>

```sql
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint);
-- The file's SHA-256 and its "when" in drizzle-pg/meta/_journal.json.
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
VALUES ('9093841b1621d9a6c68465cd8b7d55729e2f6457050469dbd55f53be909f397d', 1793682804053);
```

</details>

### Webhooks

Set `WEBHOOK_SECRET` and register `/api/webhooks/github` or `/api/webhooks/gitlab` at your provider. Append the route to your deployment URL and put the shared secret in the provider’s webhook settings. See [webhook authentication](security.md#webhooks) for the headers SnapTriage checks.

## Design Language

One vocabulary across the landing page, the sign-in page, and the app. It is
encoded in shared components so new surfaces inherit it instead of reinventing
it.

**Principles.**

- A surface inherits the language. When something is missing, add it to the
  shared vocabulary rather than styling the page.
- Sans for human sentences, mono for machine data.
- Neutral tokens hold all structure. Saturated colour appears only where the
  data itself is coloured.
- Motion answers an action. Anything the reader can interrupt is a spring;
  everything else is a short transition, and both respect reduced motion.
- Hairlines divide rows. A box is for a panel that genuinely frames a tool.

For the tokens, type scale, and row geometry, see [`design.md`](../design.md).
This section records what each region of the architecture is responsible for.

**Type.** Geist Sans for human sentences, Geist Mono for machine data (keys,
repo slugs, issue numbers, counts, times, sync stamps). Display sizes get
negative tracking, body copy stays at zero. The split is enforced by
`src/components/machine.tsx` rather than left to each call site, and machine
values carry tabular figures so a column of numbers cannot go ragged.

**Surfaces.** The page canvas is `bg-background`. The sidebar uses `--sidebar`; the reading pane and working controls use `bg-card`. Hairlines divide regions and rows. The selected issue uses `--selection-surface` and `--selection-rule`, so it stays distinct from pointer hover. Panels frame a tool rather than boxing each row.

**Colour.** Neutral tokens carry all structure. The only saturated colour is real data: priority chips, provider icons, and meaningful issue state. Colour never carries a signal alone, so the row states stay readable in greyscale.

**Controls.** Panels are `rounded-lg` (8px), controls `rounded-md` (6px), pills `rounded-full`. Heights: `h-8` for toolbar controls, `h-11` on a phone. Coarse-pointer devices raise app controls to a 44px touch target. Triage controls form one bar with a priority select, Dismiss, Close, and a More menu carrying Wait, labels, assignees, snooze, and presets, and the group wraps as a unit when the pane narrows. A queue row is a fixed 28px rail plus a title line and a meta line; the density control sets it to 52px (compact, the default), 40px, or 64px.

The toolbar is one 48px row: identity, count, the Queue/Follow-ups switch, then search, sort, filter, saved filters, density, and sync. On an empty queue it reduces to identity and sync, and a filter bar appears beneath it only while a narrowing is active. The desktop shell is capped at 1600px and the sidebar collapses to a 56px icon rail below 1024px.

Below 960px navigation becomes a horizontal bar. On phones the inbox opens on
the queue, and selecting a row or opening a follow-up gives the issue the full
width and hides the queue toolbar. Virtualized rows keep an estimated height while
their pane is hidden, so showing the queue does not shift its scroll position.

**Keyboard.** In the inbox, `Mod+K` opens the command palette. It lists each command with its
accelerator and passes the selected command ID to the same dispatcher a keypress uses. The
palette needs its own capture-phase listener (`src/features/keyboard/components/command-palette.tsx`) because the
registry's `matchShortcut` rejects every modified keystroke, so that Cmd+C copies instead of
closing the selected issue. `?` opens the overlay, which scrolls, keeps its header and its
Reset control on screen, and fades at the bottom while more remains. The queue footer carries
the reading position, `Select all`, and the `?` affordance; the full key list lives in the
overlay and the palette rather than being printed a third time.

**Shared pieces.**

| Piece                                                  | Purpose                                                         |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| `src/components/brand.tsx`                             | The wordmark, used on every public surface and in the app shell |
| `src/components/page-header.tsx`                       | Page title, description, and actions                            |
| `src/components/empty-state.tsx`                       | The empty pattern, with a next step and never an error          |
| `src/components/error-state.tsx`                       | A failure, named, with one retry action                         |
| `src/components/machine.tsx`                           | Machine data (mono, tabular) and the shared keycap              |
| `src/components/segmented-control.tsx`                 | Mutually exclusive choices (provider, theme, sync mode)         |
| `src/components/select-field.tsx`                      | The styled native select the project has no primitive for       |
| `src/features/inbox/components/density-control.tsx`    | The three queue row heights                                     |
| `src/features/inbox/components/filter-chip.tsx`        | One removable active narrowing                                  |
| `src/features/keyboard/components/command-palette.tsx` | `Mod+K`: every action and its accelerator                       |
| `src/features/keyboard/components/shortcut-list.tsx`   | The shortcut registry rendered as a list                        |
| `src/features/triage/priority.ts`                      | Priority names, keys, and the chip tints                        |

**Motion.** Movement that the user can interrupt uses a spring
(`src/features/landing/spring.ts`) and writes transforms straight to the DOM.
State changes use short CSS transitions. `prefers-reduced-motion` snaps instead
of animating; `prefers-reduced-transparency` turns the translucent chrome
solid.

**Worst-case data.** Every layout in the app was tested against real provider
limits, not against kind demo data, and the harness for that ships with the
code. `?data=worst|empty|one|many` swaps the data at the query boundary, and a
chip in the bottom-right corner shows the active mode and expands into the
segmented control on hover or focus. The fixtures
(`src/features/dev-tools/fixtures.ts`) encode documented limits: a
256-character title, a 50-character label, a hundred labels on one issue, a
104-character repository slug, a Vietnamese and Thai title, a body at the
provider's size cap. The toggle renders only when `NODE_ENV` is `development`
and the fixture data is imported lazily, so a production build contains
neither. Add a fixture when you add a field to a row; the next person to change
that row will need it.

## Public Surface

- `/` is the public landing page. Signed-out visitors get it; signed-in users are redirected to `/inbox` so a self-hosted instance never makes them pass through a marketing page.
- The landing hero is a live demo of the inbox, not a screenshot. It is a client component under `src/features/landing/` that renders a hard-coded queue and reuses the priority colours, so the page cannot advertise a colour the app does not have. The shortcut map beside it renders the real registry.
- Keyboard feedback on the landing page is driven by a small spring integrator (`src/features/landing/spring.ts`) that writes transforms straight to the DOM. It snaps instead of animating when the reader asks for reduced motion.

## Extensibility

- **Providers**: The `IssueProvider` interface abstracts provider logic, so adding integrations like Jira or Linear means implementing it.
- **Shortcuts**: A shared registry binds React components to key presses. The same registry renders the in-app `?` overlay and the landing page's keyboard map.
