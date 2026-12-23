"""Phone control: PIN pairing, token gate, fan-out and server lifecycle."""

from __future__ import annotations

import asyncio
import socket

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from api.phone import app as phone_app_mod
from api.phone.auth import LOCK_SECONDS, MAX_FAILS_PER_IP, MAX_FAILS_TOTAL, PhoneAuth
from api.phone.server import PhoneServer


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_pin_lockout_per_ip_and_rotation_after_many_misses():
    clock = _Clock()
    auth = PhoneAuth(clock=clock)
    wrong = "000000" if auth.pin != "000000" else "111111"
    for _ in range(MAX_FAILS_PER_IP):
        assert auth.try_pin("1.1.1.1", wrong) is None
    assert auth.retry_after("1.1.1.1") == pytest.approx(LOCK_SECONDS)
    assert auth.retry_after("2.2.2.2") == 0
    clock.now += LOCK_SECONDS + 1
    assert auth.retry_after("1.1.1.1") == 0
    assert auth.try_pin("1.1.1.1", auth.pin) == auth.token

    old_token = auth.token
    auth.pin = "123456"
    auth.total_fails = 0
    for i in range(MAX_FAILS_TOTAL - 1):
        auth.try_pin(f"10.0.0.{i}", "000000")
    assert auth.pin == "123456"
    auth.try_pin("10.0.1.1", "000000")
    # A new random PIN (1 in 10^6 it repeats; then only the counter shows it).
    assert auth.total_fails == 0
    assert auth.token == old_token


def _client(auth: PhoneAuth) -> TestClient:
    return TestClient(phone_app_mod.create_phone_app(auth))


def test_pair_then_actions_need_token_and_json():
    auth = PhoneAuth()
    c = _client(auth)
    assert c.get("/").status_code == 200
    assert c.post("/api/auth", json={"pin": "12345"}).status_code == 422
    r = c.post("/api/auth", json={"pin": auth.pin})
    assert r.status_code == 200 and r.json()["token"] == auth.token

    assert c.get("/api/status").status_code == 401
    assert c.post("/api/stop", headers={"X-Phone-Token": "nope"}, json={}).status_code == 401
    # Form posts (no preflight) are refused even with the token.
    r = c.post("/api/stop", headers={"X-Phone-Token": auth.token, "Content-Type": "text/plain"}, content="{}")
    assert r.status_code == 415


def test_actions_fan_out_to_every_engine(monkeypatch):
    auth = PhoneAuth()
    c = _client(auth)

    class _State:
        simulation_engines = {"AAA": object(), "BBB": object()}

    monkeypatch.setattr(phone_app_mod, "get_app_state", lambda: _State())
    calls = []

    async def fake_teleport(req):
        calls.append((req.udid, req.lat, req.lng))
        if req.udid == "BBB":
            raise HTTPException(status_code=503, detail={"code": "device_lost", "message": "lost"})
        return {"status": "ok"}

    monkeypatch.setattr(phone_app_mod.modes, "teleport", fake_teleport)
    r = c.post("/api/teleport", headers={"X-Phone-Token": auth.token}, json={"lat": 25.0, "lng": 121.5})
    assert r.status_code == 200
    assert r.json() == {"ok": True, "devices": 2, "errors": ["lost"]}
    assert calls == [("AAA", 25.0, 121.5), ("BBB", 25.0, 121.5)]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_server_start_stop_and_port_in_use():
    async def run():
        port = _free_port()
        server = PhoneServer(port=port)
        await server.start()
        info = server.info()
        assert info["enabled"] and len(info["pin"]) == 6
        # Reachable on loopback too, since it listens on all interfaces.
        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        writer.write(b"GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
        await writer.drain()
        head = await reader.read(64)
        writer.close()
        assert head.startswith(b"HTTP/1.1 200")
        assert server.info()["last_phone_seconds_ago"] is not None

        other = PhoneServer(port=port)
        with pytest.raises(OSError):
            await other.start()

        await server.stop()
        assert not server.info()["enabled"] and server.info()["pin"] is None

    asyncio.run(run())
