# SnapTriage

![Review, prioritize, and reply without leaving the queue.](docs/assets/readme-hero.svg)

[![CI](https://github.com/chiranjeevi-max/snaptriage/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chiranjeevi-max/snaptriage/actions/workflows/ci.yml)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

SnapTriage is a self-hosted, keyboard-first inbox for GitHub and GitLab issues. Connect the repositories you maintain, then review, prioritize, and reply from one queue. Each account has its own inbox, even when several people share a deployment.

## Quick start

Use Node.js 26 and npm 10 or later.

```sh
git clone https://github.com/chiranjeevi-max/SnapTriage.git
cd SnapTriage
npm ci
cp .env.example .env.local
```

Run `openssl rand -base64 32` and set `AUTH_SECRET` in `.env.local` to the output.
Keep the database settings in the template for a local SQLite install.

```sh
mkdir -p data
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000). Try the sample inbox on the landing page, or sign in with a GitHub or GitLab personal access token that can read and update the issues you plan to triage. Token sign-in works without an OAuth app. To use OAuth, register an app and set the matching credentials and callback URL from [the environment template](.env.example).

In **Repos**, choose **Add** next to a repository with an open issue. Open **Inbox** and choose **Sync now** to fetch its issues.

## Use the inbox

Move through the queue with `J` and `K`, open an issue with `Enter`, and set priority with `1`–`4`. Press `W` to wait for a reply or reopening. Press `?` for the full keymap and `⌘K` or `Ctrl+K` for the command palette.

Priority, snoozing, and dismissal are personal. Labels, assignees, and open or closed state follow the repository’s write mode. Live mode sends those changes to the provider immediately. Batch mode holds them until you choose **Write changes** (`Shift+P`). **Send** publishes a reply immediately in either mode.

## Self-host

[Docker Compose](docs/architecture.md#deploy-docker) runs the app with SQLite and applies migrations before startup. [Vercel](docs/architecture.md#deploy-vercel) uses Neon Postgres. The deployment guide covers environment variables, reverse proxies, webhooks, and upgrades.

## Help and contributions

- [Ask a question](https://github.com/chiranjeevi-max/SnapTriage/discussions) or [report a bug](https://github.com/chiranjeevi-max/SnapTriage/issues/new?template=bug_report.md).
- [Contribute](CONTRIBUTING.md) or read the [architecture](docs/architecture.md) and [design guide](design.md).
- [Report a vulnerability privately](https://github.com/chiranjeevi-max/SnapTriage/security/advisories) or read the [security policy](docs/security.md).

[MIT License](LICENSE)
