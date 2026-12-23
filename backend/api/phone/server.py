"""Starts and stops the phone-control server on the LAN.

Off by default on every launch: the desktop turns it on from Settings.
It listens on all interfaces at ``PHONE_PORT`` and serves only the
phone app (``api.phone.app``), never the desktop API.
"""

from __future__ import annotations

import asyncio
import logging
import socket
import time

import uvicorn

from api.phone.app import create_phone_app
from api.phone.auth import PhoneAuth
from config import PHONE_PORT

logger = logging.getLogger("geomirage.phone")


def lan_ipv4s() -> list[str]:
    """This computer's private IPv4 addresses, the default route's first."""
    found: list[str] = []
    try:
        # No packet is sent: connect() on UDP only picks the outgoing interface.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            found.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip not in found:
                found.append(ip)
    except OSError:
        pass

    def private(ip: str) -> bool:
        parts = ip.split(".")
        if len(parts) != 4:
            return False
        a, b = int(parts[0]), int(parts[1])
        return a == 10 or (a == 172 and 16 <= b <= 31) or (a == 192 and b == 168)

    return [ip for ip in found if private(ip)]


class PhoneServer:
    def __init__(self, port: int = PHONE_PORT) -> None:
        self.port = port
        self.auth = PhoneAuth()
        self._server: uvicorn.Server | None = None
        self._task: asyncio.Task | None = None
        self._sock: socket.socket | None = None
        self._last_hit: float = 0.0

    @property
    def running(self) -> bool:
        return self._task is not None and not self._task.done()

    def _hit(self) -> None:
        self._last_hit = time.monotonic()

    def info(self) -> dict:
        ips = lan_ipv4s()
        ago = None if self._last_hit <= 0 else round(time.monotonic() - self._last_hit)
        return {
            "enabled": self.running,
            "port": self.port,
            "urls": [f"http://{ip}:{self.port}/" for ip in ips],
            "pin": self.auth.pin if self.running else None,
            "last_phone_seconds_ago": ago,
        }

    async def start(self) -> None:
        """Bind and serve. Raises OSError when the port can't be bound."""
        if self.running:
            return
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(("0.0.0.0", self.port))
            sock.listen(64)
            sock.setblocking(False)
        except OSError:
            sock.close()
            raise
        # A fresh PIN and token each time it is turned on.
        self.auth.rotate()
        config = uvicorn.Config(
            create_phone_app(self.auth, on_hit=self._hit),
            lifespan="off",
            log_config=None,
            access_log=False,
        )
        server = uvicorn.Server(config)
        # `serve()` would install its own SIGINT/SIGTERM handlers over the
        # main server's for as long as this one runs; `_serve` is the same
        # minus that.
        serve = getattr(server, "_serve", None) or server.serve
        self._server, self._sock = server, sock
        self._task = asyncio.create_task(serve(sockets=[sock]), name="phone-control-server")
        logger.info("phone control listening on port %s", self.port)

    async def stop(self) -> None:
        server, task, sock = self._server, self._task, self._sock
        self._server = self._task = self._sock = None
        if server is None or task is None:
            return
        server.should_exit = True
        try:
            await asyncio.wait_for(task, timeout=5.0)
        except (asyncio.TimeoutError, Exception):
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        if sock is not None:
            sock.close()
        logger.info("phone control stopped")

    async def rotate(self) -> None:
        self.auth.rotate()


phone_server = PhoneServer()
