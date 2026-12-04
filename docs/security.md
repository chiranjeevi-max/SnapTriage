# Security Policy

SnapTriage handles sensitive access tokens for GitHub and GitLab, as well as triage data.

## Reporting a vulnerability

Use [Report a vulnerability](https://github.com/chiranjeevi-max/SnapTriage/security/advisories/new) to contact the maintainer privately. Include the commit or release, the deployment type, the affected behavior, and steps to reproduce it. Redact access tokens and private issue data.

SnapTriage is in early development. Security fixes land on `main`.

## Authentication & Tokens

SnapTriage supports two ways to authenticate:

1. **OAuth Applications**: Standard OAuth 2.0 flow. Access tokens are provided by the identity provider.
2. **Personal Access Tokens (PAT)**: Used as a fallback or for strict environments.

### PAT Sign-in Identity

A PAT signs in as the user that owns its provider account: the account id GitHub or GitLab reports for the token, qualified by the instance that issued it, since ids repeat across GitLab instances. It is matched against stored PATs, then against PATs stored before account ids were recorded, then against OAuth links from the same instance. The email address the provider reports does not decide it, and new PAT users are created without one: providers do not all verify the addresses they report, so matching on one would hand the SnapTriage account holding an address to anyone able to claim it.

A PAT stored before account ids were recorded is matched to its owner by email only when an OAuth link from the same account, or the stored token itself, proves the owner holds that provider account. When neither can (the token was revoked, or was encrypted under a previous `AUTH_SECRET`), the sign-in logs a warning and starts a new user, logging that user's id, so an operator can reconcile the two. The stored token does not count when the same user's OAuth link names a different account at that instance, since only the old email match could have put it there. If the old sign-in ever ran against a GitLab instance that does not confirm email addresses, review `access_token` rows whose `providerAccountId` is null before upgrading.

Because new PAT users carry no address, a later OAuth sign-in with the same account starts a separate user unless it happens while signed in, which links the two. GitLab accounts are keyed by the host and path of `AUTH_GITLAB_URL`. If the same instance moves to a new address, rewrite the stored keys before switching, or every GitLab PAT user starts over:

```sql
UPDATE access_token
SET "providerAccountId" = 'git.new.example.com/' || substr("providerAccountId", length('gitlab.old.example.com/') + 1)
WHERE provider = 'gitlab' AND "providerAccountId" LIKE 'gitlab.old.example.com/%';
```

### Token Encryption at Rest

Any access tokens (both OAuth and PAT) are encrypted at rest in the database using AES-256-GCM.

- The encryption key is derived using PBKDF2-HMAC-SHA256 from the `AUTH_SECRET` environment variable and the `AUTH_SALT` (a per-deployment salt, with a built-in default).
- Each encrypted payload includes a unique initialization vector (IV) and an authentication tag, so tampering is detected on decrypt.
- Records are stored as `v1:iv:tag:ciphertext`. Records written before the version tag existed (`iv:tag:ciphertext`) are still readable, and the pre-bump PBKDF2 work factor is still accepted for them.
- Decryption is fail-closed: a value that cannot be authenticated raises an error and the user is asked to re-authenticate. No plaintext is ever returned as a fallback.

## Rate Limiting

To protect the PAT login endpoint from brute-force attacks, SnapTriage rate-limits attempts by IP.

- Limits a single IP to 5 attempts (successful or failed) within a 15-minute window, per scope: `pat:validate` for the token endpoint and `pat:signin` for the sign-in callback, so one flow cannot exhaust the other's allowance.
- The client address comes from `x-forwarded-for`, and only the entries written by the app's own proxies are believed: `TRUSTED_PROXY_HOPS` states how many proxies append to that chain. With the default of `0` (the app exposed directly), no forwarding header is believable and all such traffic shares a single bucket.
- Counters live in the shared `rate_limit_bucket` table, so the limit holds across app instances. Expired rows are purged on each check, using the longest window in use, so a short-window scope can never reset a long-window one.
- If the database is unreachable, it falls back to an in-memory limiter with a capped map size, so protection stays on.

**Other limits.** Three user-keyed scopes bound the routes that touch a provider:

- `reply:send:<userId>` — 10 publishes per minute. Publishing is public and irreversible, so this bounds a runaway client without constraining ordinary triage. A 429 is a definitive refusal, not an unconfirmed send, so the composer keeps Send available.
- `provider:comments:<userId>` — 60 discussion page reads per minute, so one client cannot use the route as an amplifier against the provider.
- `provider:follow-up:<userId>` — 30 follow-up arms per 15 minutes. Only arming reads the provider to take a baseline; review and stop are local writes and are deliberately not limited.

All three use the shared `rate_limit_bucket` table, so the limits hold across app instances. `runFollowUpCheck` is bounded by its own pass caps (`MAX_CHECKS_PER_PASS` and `MAX_COMMENT_PAGES_PER_CHECK`) rather than by a bucket.

## Security Headers (Content Security Policy)

SnapTriage enforces strict HTTP response headers via `next.config.ts` and `src/proxy.ts`:

- **Content-Security-Policy**: Prevents execution of unauthorized scripts. Issue bodies can contain attacker-controlled HTML, so CSP is the main XSS defense. The policy is nonce-based: `src/proxy.ts` mints a fresh nonce per request and applies it to the request and the response, so `script-src` can stay at `'self' 'nonce-…' 'strict-dynamic'` without `'unsafe-inline'`. Next.js stamps the nonce onto the scripts it emits, which is why every page is rendered per request (`dynamic = "force-dynamic"` in the root layout).
- **X-Frame-Options: DENY**: Prevents clickjacking by disabling embedding in iframes.
- **X-Content-Type-Options: nosniff**: Prevents MIME-type confusion attacks.
- **Referrer-Policy**: Set to `strict-origin-when-cross-origin`.
- **Strict-Transport-Security (HSTS)**: Ensures all connections run over HTTPS.

## Webhooks

Webhook deliveries are authenticated with a shared secret carried in a header, never in the URL:

- GitHub sends `X-Hub-Signature-256: sha256=<HMAC-SHA256(secret, raw body)>`; the MAC is computed over the exact bytes received, so a body that is not valid UTF-8 still verifies.
- GitLab sends `X-Gitlab-Token: <secret>`.
- Both are compared in constant time, and a delivery is only processed once: its ID is recorded before the sync runs, and a failed sync drops the record again so the delivery stays retryable.
- Deliveries are rate-limited and bodies above 4 MB are refused unread.

## Logging & Monitoring

- Uses `pino` for structured JSON logging.
- Sensitive information (such as tokens or passwords) is never logged.
- Failed authentication attempts log the IP and provider for anomaly detection.

## Static Analysis (CodeQL)

SnapTriage runs [GitHub CodeQL](https://codeql.github.com/) on every pull request and push to `main`, plus a weekly scheduled scan. Results are surfaced in the repository's **Security → Code scanning alerts** tab. The workflow lives at `.github/workflows/codeql.yml` and query config at `.github/codeql/codeql-config.yml`.

To run CodeQL locally, install the `codeql` CLI and the JavaScript query pack, then:

```sh
codeql database create .codeql-db --language=javascript --source-root .
codeql database analyze .codeql-db codeql/javascript-queries:codeql-suites/javascript-security-and-quality.qls --format=sarif-latest --output=codeql.sarif
```

Severity `high`/`critical` findings from CodeQL or the existing gitleaks scan are expected to block merge where reported by the security workflow.
