"""PIN pairing and session token for the phone-control page.

The desktop shows a 6-digit PIN; the phone sends it once to receive a
32-hex token, then sends the token in ``X-Phone-Token`` on every call.
Wrong PINs are rate-limited per client IP, and after too many wrong
PINs in total the PIN is replaced so a slow scan across addresses can't
work through the 10^6 space either.
"""

from __future__ import annotations

import secrets
import time
from dataclasses import dataclass, field
from typing import Callable

# Per-IP: this many wrong PINs, then wait LOCK_SECONDS (doubling each time).
MAX_FAILS_PER_IP = 5
LOCK_SECONDS = 60.0
# Across all IPs: this many wrong PINs replace the PIN.
MAX_FAILS_TOTAL = 30


def _new_pin() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


@dataclass
class _IpState:
    fails: int = 0
    locks: int = 0
    locked_until: float = 0.0


@dataclass
class PhoneAuth:
    clock: Callable[[], float] = time.monotonic
    pin: str = field(default_factory=_new_pin)
    token: str = field(default_factory=lambda: secrets.token_hex(16))
    total_fails: int = 0
    _ips: dict[str, _IpState] = field(default_factory=dict)

    def rotate(self) -> None:
        """New PIN and token: every paired phone has to enter the PIN again."""
        self.pin = _new_pin()
        self.token = secrets.token_hex(16)
        self.total_fails = 0
        self._ips.clear()

    def retry_after(self, ip: str) -> float:
        st = self._ips.get(ip)
        if st is None:
            return 0.0
        return max(0.0, st.locked_until - self.clock())

    def try_pin(self, ip: str, pin: str) -> str | None:
        """Return the token for a correct PIN, else None (and count the miss).

        The caller must check :meth:`retry_after` first.
        """
        if secrets.compare_digest(pin.encode(), self.pin.encode()):
            self._ips.pop(ip, None)
            return self.token
        st = self._ips.setdefault(ip, _IpState())
        st.fails += 1
        self.total_fails += 1
        if st.fails >= MAX_FAILS_PER_IP:
            st.locks += 1
            st.fails = 0
            st.locked_until = self.clock() + LOCK_SECONDS * (2 ** (st.locks - 1))
        if self.total_fails >= MAX_FAILS_TOTAL:
            # Keeps the token: phones already paired stay paired.
            self.pin = _new_pin()
            self.total_fails = 0
        return None

    def check_token(self, token: str | None) -> bool:
        return bool(token) and secrets.compare_digest(token.encode(), self.token.encode())
