# Privacy and security

## Where data lives
`%LOCALAPPDATA%\AppCompatCheck` (override with `APPCOMPAT_DATA_DIR`):
`appcompatcheck.db`, `config.json`, `api-token`, `rules\`. On Windows the
folder inherits the user-only ACL of `%LOCALAPPDATA%`; on Linux/macOS the
folder is `0700` and the token `0600`.

Nothing is uploaded. Data reaches Claude only when you call an MCP tool from
a Claude conversation or app you opened; each call is in the audit log
(Privacy & settings page, or the `audit_log` table).

## Local trust model (no accounts)
| Threat | Control |
| --- | --- |
| Another computer on the network | Gateway binds to loopback; non-loopback `host` is rejected by configuration validation |
| A website in your browser (CSRF, DNS rebinding) | Host header must be a loopback name with the gateway port; requests with a foreign `Origin` are refused; no CORS headers are sent |
| Other local programs or users | Bearer token required for every `/api/*` route except `/api/health`; token file readable only by the user |
| Token leaking through URLs or logs | Token passed in the URL fragment only once, moved to `sessionStorage`; API uses the `Authorization` header (SSE via fetch) |
| Clickjacking / XSS | CSP `default-src 'self'`, `frame-ancestors 'none'`, React escaping; collected text is never rendered as HTML |
| Over-broad AI access | MCP tools are read-only, typed, bounded (≤200 items, ≤30 days, ≤24 h history) and audited; no shell, SQL, file or network tools |
| Sensitive text in events | User-profile names and e-mail addresses are redacted; messages truncated to 2,000 characters |

Residual risks: software running as the same Windows user can read the token
file and the database, as it can read any of the user's files. The database
is not encrypted at rest; use BitLocker for disk encryption.

## Dependency and code scanning
CI runs Gitleaks, OSV-Scanner (both lockfiles), npm audit, Semgrep, CodeQL
(Python and TypeScript), actionlint and zizmor. Actions are pinned to commit
SHAs and check out code without persisted credentials.

## Legacy secrets
Secrets committed by v1.x remain in git history and must be rotated by the
owner where they were used; see [SECURITY.md](../SECURITY.md).
