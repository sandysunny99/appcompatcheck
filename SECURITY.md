# Security policy

## Reporting

Report vulnerabilities privately through GitHub's "Report a vulnerability"
(Security tab) on this repository. Please do not open a public issue.

## Model

AppCompatCheck runs on one computer for one user. There are no accounts.
Protection comes from:

- the gateway binding to loopback only (configuration refuses other hosts),
- a per-installation bearer token in a file only the user can read,
- Host header allowlisting (DNS rebinding) and Origin checks (other websites),
- read-only collectors and read-only, size-limited MCP tools with an audit log,
- redaction of user names and e-mail addresses in event messages.

Details and residual risks: [docs/PRIVACY_AND_SECURITY.md](docs/PRIVACY_AND_SECURITY.md).

## Known exposure in history

Version 1.x committed an administrator password and other secrets. They
were removed from the tree but remain in git history; the history has not
been rewritten. Treat those values as compromised: they must be rotated
wherever they were used. 2.x does not use them.
