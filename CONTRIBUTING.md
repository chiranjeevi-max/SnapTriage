# Contributing to SnapTriage

## Development Setup

Follow the [quick start](README.md#quick-start) to install dependencies, configure
`.env.local`, and migrate the local database.

Run the checks before opening a pull request.

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

The build reads `AUTH_SECRET` from the environment or `.env.local`. CI also
regenerates both sets of database migrations and checks them for drift.

## Project Structure

```
src/
├── app/          # Next.js App Router pages and API routes
├── components/   # Shared UI components (shadcn/ui)
├── features/     # One folder per feature: auth, inbox, triage, keyboard, sync,
│                 # repos, presets, replies, follow-up, webhooks, landing, dev-tools
└── lib/          # Core libraries (db, github, gitlab, providers)
```

## Guidelines

### Code Style

- TypeScript strict mode
- Prettier for formatting (run `npm run format`)
- ESLint for linting (run `npm run lint`)
- Use `@/` path aliases for imports

### Commits

- Write clear, descriptive commit messages
- Keep commits focused on a single change
- Reference issue numbers where applicable

### Pull Requests

- Create a feature branch from `main`
- Write tests for new functionality
- Run the checks above.
- Fill out the PR template
- Keep PRs focused and reasonably sized

### Testing

- Unit tests (Vitest): `tests/unit/`
- E2E tests (Playwright): `tests/e2e/` (set `E2E_GITHUB_PAT` for authenticated coverage)
- Write tests for business logic, especially triage actions and sync engine

### Database changes

A migration is only correct when both dialects carry it. Edit `src/lib/db/schema.ts` and `src/lib/db/schema.pg.ts`, run `npm run db:generate`, and commit both output folders. CI re-runs `db:generate` and fails if either changed, and `tests/unit/lib/db/schema-parity.test.ts` catches the case where only one schema was edited.

## Architecture

SnapTriage uses a feature-based folder structure. Each feature is self-contained with its own components, hooks, and logic.

Key patterns:

- **TanStack Query** for all server state (caching, polling, optimistic updates)
- **Zustand** for client-only UI state (keyboard selection, modal states)
- **Provider abstraction** (`IssueProvider` interface) for GitHub/GitLab interchangeability
- **Drizzle ORM** with SQLite (default) or Postgres

Before changing the sync, reply, or follow-up code, read the invariants at the top of `AGENTS.md`. They record the write ordering, the send-claim rules, and what a detection pass may not touch; each one exists because getting it wrong shipped a bug.

## Reporting Issues

- Use the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.md) template for bugs
- Use the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.md) template for ideas
- Use [Discussions](https://github.com/chiranjeevi-max/SnapTriage/discussions) for setup and usage questions.
- Follow the [security policy](docs/security.md#reporting-a-vulnerability) for vulnerabilities.

## Releases

Before tagging a release, check sign-in and the first sync against a test repository.
Include setup changes and any upgrade or migration steps in the release notes.
The release workflow checks that a fresh Docker install can migrate SQLite and serve
the sign-in page before it publishes the release.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
