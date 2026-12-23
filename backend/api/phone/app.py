"""The phone-control web app: a separate FastAPI app served on the LAN.

It is not the desktop API. It runs on its own port only while the user
has turned phone control on, and exposes a small fixed set of actions
that call the same handlers as the desktop UI, so cooldown, retry and
device-lost handling behave the same. Every action goes to every
connected device, matching the desktop's group mode.

Cross-site protection: action calls need the ``X-Phone-Token`` header and
a JSON body, both of which force a CORS preflight that this app never
answers, so another web page can't drive it from the phone's browser.
"""

from __future__ import annotations

import logging
from typing import Awaitable, Callable

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field

from api._deps import get_app_state, get_bookmark_manager
from api.location import lifecycle, modes
from api.location.info import get_status
from api.phone.auth import PhoneAuth
from api.phone.page import PAGE_HTML
from models.schemas import Latitude, Longitude, MovementMode, NavigateRequest, TeleportRequest

logger = logging.getLogger("geomirage.phone")

_NO_STORE = {"Cache-Control": "no-store"}


class PinBody(BaseModel):
    pin: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class PointBody(BaseModel):
    lat: Latitude
    lng: Longitude


class NavigateBody(PointBody):
    mode: MovementMode = MovementMode.WALKING


def _detail(exc: HTTPException) -> str:
    d = exc.detail
    if isinstance(d, dict):
        return str(d.get("message") or d.get("code") or d)
    return str(d)


def create_phone_app(auth: PhoneAuth, on_hit: Callable[[], None] | None = None) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def require(token: str | None) -> None:
        if not auth.check_token(token):
            raise HTTPException(status_code=401, detail="pin_required")

    def require_json(request: Request) -> None:
        ctype = request.headers.get("content-type", "")
        if not ctype.split(";")[0].strip().lower() == "application/json":
            raise HTTPException(status_code=415, detail="json_required")

    async def fanout(call: Callable[[str | None], Awaitable[object]]) -> dict:
        udids = list(get_app_state().simulation_engines.keys()) or [None]
        errors: list[str] = []
        for udid in udids:
            try:
                await call(udid)
            except HTTPException as exc:
                errors.append(_detail(exc))
            except Exception as exc:  # noqa: BLE001 — reported to the phone
                logger.exception("phone action failed for %s", udid)
                errors.append(str(exc) or exc.__class__.__name__)
        ok = len(errors) < len(udids)
        return {"ok": ok, "devices": len(udids), "errors": errors}

    @app.get("/", response_class=HTMLResponse)
    async def page():
        if on_hit:
            on_hit()
        return HTMLResponse(PAGE_HTML, headers={
            **_NO_STORE,
            "Content-Security-Policy": (
                "default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com; "
                "style-src 'self' 'unsafe-inline' https://unpkg.com; "
                "img-src 'self' data: https://tile.openstreetmap.org https://unpkg.com; "
                "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
            ),
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
        })

    @app.post("/api/auth")
    async def pair(body: PinBody, request: Request):
        require_json(request)
        ip = request.client.host if request.client else "?"
        wait = auth.retry_after(ip)
        if wait > 0:
            return JSONResponse({"error": "locked", "retry_after": round(wait)}, status_code=429)
        token = auth.try_pin(ip, body.pin)
        if token is None:
            return JSONResponse({"error": "wrong_pin"}, status_code=401)
        return JSONResponse({"token": token}, headers=_NO_STORE)

    @app.get("/api/status")
    async def status(x_phone_token: str | None = Header(default=None)):
        require(x_phone_token)
        devices = []
        for udid in list(get_app_state().simulation_engines.keys()):
            try:
                s = await get_status(udid)
            except HTTPException:
                continue
            pos = s.current_position
            devices.append({
                "udid_tail": udid[-6:],
                "state": s.state.value if hasattr(s.state, "value") else str(s.state),
                "paused": s.is_paused,
                "lat": pos.lat if pos else None,
                "lng": pos.lng if pos else None,
                "eta_seconds": s.eta_seconds,
                "distance_remaining": s.distance_remaining,
                "cooldown_remaining": s.cooldown_remaining,
            })
        return JSONResponse({"devices": devices}, headers=_NO_STORE)

    @app.post("/api/teleport")
    async def teleport(body: PointBody, request: Request, x_phone_token: str | None = Header(default=None)):
        require(x_phone_token)
        require_json(request)
        return await fanout(lambda u: modes.teleport(TeleportRequest(lat=body.lat, lng=body.lng, udid=u)))

    @app.post("/api/navigate")
    async def navigate(body: NavigateBody, request: Request, x_phone_token: str | None = Header(default=None)):
        require(x_phone_token)
        require_json(request)
        return await fanout(lambda u: modes.navigate(
            NavigateRequest(lat=body.lat, lng=body.lng, mode=body.mode, udid=u)))

    def simple(name: str, fn):
        async def handler(request: Request, x_phone_token: str | None = Header(default=None)):
            require(x_phone_token)
            require_json(request)
            return await fanout(lambda u: fn(u))
        app.post(f"/api/{name}")(handler)

    simple("pause", lifecycle.pause)
    simple("resume", lifecycle.resume)
    simple("stop", lifecycle.stop_movement)
    simple("restore", lifecycle.restore)

    @app.get("/api/bookmarks")
    async def bookmarks(x_phone_token: str | None = Header(default=None)):
        require(x_phone_token)
        items = [
            {"name": b.name, "lat": b.lat, "lng": b.lng}
            for b in get_bookmark_manager().list_bookmarks()
        ]
        return JSONResponse({"bookmarks": items[:500]}, headers=_NO_STORE)

    @app.get("/api/search")
    async def search(
        q: str = Query(min_length=1, max_length=200),
        x_phone_token: str | None = Header(default=None),
    ):
        require(x_phone_token)
        from api.geocode import geocoding_service
        results = await geocoding_service.search(q, 8, lang="zh-TW,en")
        return JSONResponse({"results": [
            {"name": r.display_name, "lat": r.lat, "lng": r.lng} for r in results
        ]}, headers=_NO_STORE)

    return app
