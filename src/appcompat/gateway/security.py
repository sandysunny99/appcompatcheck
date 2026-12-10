"""Local trust model for the HTTP gateway.

No user accounts. Instead every request must:
  1. arrive with a loopback Host header (blocks DNS rebinding),
  2. come from no Origin or an allowed one (blocks other websites), and
  3. carry the per-installation bearer token (blocks other local software
     that cannot read the user's data directory).
"""

from __future__ import annotations

import secrets

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

LOOPBACK_NAMES = ("127.0.0.1", "localhost", "[::1]")
PUBLIC_PATHS = frozenset({"/api/health"})

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    ),
}


def allowed_hosts(port: int, extra: list[str]) -> frozenset[str]:
    hosts = {f"{name}:{port}" for name in LOOPBACK_NAMES} | set(LOOPBACK_NAMES)
    return frozenset(hosts | {h.lower() for h in extra})


def allowed_origins(port: int, extra: list[str]) -> frozenset[str]:
    return frozenset({f"http://{name}:{port}" for name in LOOPBACK_NAMES} | set(extra))


def check_request(
    *,
    host: str | None,
    origin: str | None,
    path: str,
    authorization: str | None,
    token: str,
    hosts: frozenset[str],
    origins: frozenset[str],
) -> tuple[int, str] | None:
    """Return (status, reason) when the request must be refused."""
    if not host or host.lower() not in hosts:
        return 403, "Host not allowed: the gateway only serves loopback requests"
    if origin is not None and origin not in origins:
        return 403, "Cross-origin request refused"
    if path.startswith("/api/") and path not in PUBLIC_PATHS:
        scheme, _, supplied = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not secrets.compare_digest(supplied.strip(), token):
            return 401, "Missing or invalid API token"
    return None


class LocalTrustMiddleware:
    def __init__(self, app: ASGIApp, *, token: str, hosts: frozenset[str], origins: frozenset[str]) -> None:
        self.app = app
        self.token = token
        self.hosts = hosts
        self.origins = origins

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope)
        refusal = check_request(
            host=request.headers.get("host"),
            origin=request.headers.get("origin"),
            path=request.url.path,
            authorization=request.headers.get("authorization"),
            token=self.token,
            hosts=self.hosts,
            origins=self.origins,
        )
        if refusal:
            response: Response = JSONResponse({"error": refusal[1]}, status_code=refusal[0])
            await response(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {k.decode().lower() for k, _ in headers}
                for name, value in SECURITY_HEADERS.items():
                    if name.lower() not in present:
                        headers.append((name.encode(), value.encode()))
                path = request.url.path
                if path.startswith("/api/"):
                    headers.append((b"cache-control", b"no-store"))
                elif "cache-control" not in present:
                    if path.startswith("/assets/"):
                        # Vite names these files by content hash, so a new build gets new URLs.
                        headers.append((b"cache-control", b"public, max-age=31536000, immutable"))
                    else:
                        # index.html must be re-checked, or the browser keeps an old build.
                        headers.append((b"cache-control", b"no-cache"))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_with_headers)
