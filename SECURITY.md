# Security policy

## Supported versions

Fateboard has no versioned releases yet. Fixes go to `main` (the live web app and the desktop builds made from it).

## Reporting a vulnerability

Please do not open a public issue with the details.

1. Use **Report a vulnerability** on the repository's Security tab (GitHub private vulnerability reporting).
2. If that button is not there, open an issue that only asks for a private contact, with no details.

Include what you did, what happened, the browser or desktop version, and a sample file if one is needed.

## In scope

- The web app: opening files, saved data in the browser, exports.
- The desktop app: file access, the page-to-app bridge, the local MCP server, the packaged binary.

Advisories in build-only dependencies that never ship are tracked in `apps/web/docs/BUGS.md`.
