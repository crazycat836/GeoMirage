"""WiFi connection diagnosis and current-network lookup.

``GET  /api/device/wifi/network``  → this computer's IPv4 and its /24, so
the renderer can keep remembered iPhone IPs per network.
``POST /api/device/wifi/diagnose`` → run the checks one by one and report
which one fails, so "can't connect over WiFi" has a concrete answer.

Every check returns ``{"id", "status", "detail"}`` with status
``ok`` / ``warn`` / ``fail`` / ``skip``; the renderer owns the wording.
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import os
import sys

from fastapi import APIRouter
from pydantic import BaseModel

from api.tunnel._helpers import validate_local_ip
from config import REMOTE_PAIRING_PORT
from services.wifi_discovery import discover_remotepairing_ports
from services.wifi_tunnel_service import _tcp_probe
from utils.net import get_primary_local_ip

logger = logging.getLogger("wifi_tunnel")

router = APIRouter()

# The LAN scan and tunnel logic already assume a /24 home network.
_PREFIX = 24


def _network_of(ip: str | None) -> str | None:
    if not ip:
        return None
    try:
        return str(ipaddress.ip_network(f"{ip}/{_PREFIX}", strict=False))
    except ValueError:
        return None


@router.get("/wifi/network")
async def wifi_network():
    ip = await asyncio.to_thread(get_primary_local_ip)
    return {"ip": ip, "network": _network_of(ip)}


class WifiDiagnoseRequest(BaseModel):
    ip: str | None = None
    port: int | None = None


def _check(cid: str, status: str, detail: str = "") -> dict:
    return {"id": cid, "status": status, "detail": detail}


def _is_admin() -> bool:
    if sys.platform == "win32":
        try:
            import ctypes
            return bool(ctypes.windll.shell32.IsUserAnAdmin())  # type: ignore[attr-defined]
        except Exception:
            return False
    return hasattr(os, "geteuid") and os.geteuid() == 0


async def _mdns_hits() -> list[str]:
    try:
        from pymobiledevice3.bonjour import browse_remotepairing
        instances = await browse_remotepairing(timeout=3.0)
    except Exception:
        logger.debug("diagnose: mDNS browse failed", exc_info=True)
        return []
    ips: list[str] = []
    for inst in instances:
        for a in inst.addresses or []:
            if ":" not in a.ip and not a.ip.startswith("169.254."):
                ips.append(a.ip)
    return ips


def _remote_record_count() -> int:
    try:
        from pymobiledevice3.pair_records import iter_remote_paired_identifiers
        return sum(1 for _ in iter_remote_paired_identifiers())
    except Exception:
        return 0


@router.post("/wifi/diagnose")
async def wifi_diagnose(req: WifiDiagnoseRequest):
    checks: list[dict] = []

    # 1. This computer has a usable network address.
    local_ip = await asyncio.to_thread(get_primary_local_ip)
    if not local_ip or local_ip.startswith("127."):
        checks.append(_check("local_network", "fail"))
    else:
        checks.append(_check("local_network", "ok", local_ip))

    # 2. Admin rights — iOS 17+ WiFi tunnels need them.
    checks.append(_check("admin", "ok" if _is_admin() else "fail"))

    # 3. RemotePairing record made over USB.
    records = await asyncio.to_thread(_remote_record_count)
    # iOS 16 and earlier never need one, so a missing record is a warning.
    checks.append(_check("pair_record", "ok" if records else "warn", str(records)))

    # 4. mDNS finds the iPhone.
    mdns_ips = await _mdns_hits()
    target = None
    if req.ip:
        try:
            target = validate_local_ip(req.ip.strip())
        except Exception:
            checks.append(_check("target_ip", "fail", req.ip))
            return {"checks": checks, "local_ip": local_ip}
    if mdns_ips:
        detail = ", ".join(sorted(set(mdns_ips)))
        if target and target not in mdns_ips:
            checks.append(_check("mdns", "warn", detail))
        else:
            checks.append(_check("mdns", "ok", detail))
    else:
        checks.append(_check("mdns", "warn"))
    if target is None and len(set(mdns_ips)) == 1:
        target = mdns_ips[0]

    if target is None:
        checks.append(_check("same_subnet", "skip"))
        checks.append(_check("reachable", "skip"))
        return {"checks": checks, "local_ip": local_ip, "target_ip": None}

    # 5. Same subnet as this computer.
    local_net = _network_of(local_ip)
    try:
        same = local_net is not None and ipaddress.ip_address(target) in ipaddress.ip_network(local_net)
    except ValueError:
        same = False
    checks.append(_check("same_subnet", "ok" if same else "fail", f"{target} / {local_net or '-'}"))

    # 6. RemotePairing answers on TCP.
    port = req.port or REMOTE_PAIRING_PORT
    if await _tcp_probe(target, port, timeout=1.5):
        checks.append(_check("reachable", "ok", f"{target}:{port}"))
    else:
        others = await discover_remotepairing_ports(target, exclude={port})
        if others:
            checks.append(_check("reachable", "warn", f"{target}:{others[0]}"))
        else:
            checks.append(_check("reachable", "fail", f"{target}:{port}"))

    return {"checks": checks, "local_ip": local_ip, "target_ip": target}
