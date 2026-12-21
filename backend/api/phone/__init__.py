"""Phone control: a PIN-paired page a phone on the same WiFi can open to
drive the simulation. ``router`` is the desktop-side switch (under the
desktop API's token auth); the phone itself talks to ``api.phone.app``.
"""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from api._errors import ErrorCode, http_err
from api.phone.server import phone_server

router = APIRouter(prefix="/api/phone-control", tags=["phone-control"])


class PhoneControlToggle(BaseModel):
    enabled: bool


@router.get("")
async def get_phone_control():
    return phone_server.info()


@router.put("")
async def set_phone_control(body: PhoneControlToggle):
    if body.enabled:
        try:
            await phone_server.start()
        except OSError as exc:
            raise http_err(409, ErrorCode.PORT_IN_USE, f"Port {phone_server.port} is unavailable: {exc}")
    else:
        await phone_server.stop()
    return phone_server.info()


@router.post("/rotate")
async def rotate_phone_pin():
    await phone_server.rotate()
    return phone_server.info()
