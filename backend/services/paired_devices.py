"""List the iPhones this computer holds a pair record for.

Two kinds of record exist:

- the lockdown (USB) record usbmuxd keeps per UDID — shared with Finder,
  iTunes and the Apple Devices app;
- the RemotePairing record pymobiledevice3 writes for iOS 17+ WiFi
  tunnels (``~/.pymobiledevice3/remote_<id>``).

Names, connection types and last-used times come from
:mod:`services.known_devices`, since the records themselves only carry a
UDID.
"""

from __future__ import annotations

import logging
import os
import sys
from pathlib import Path
from typing import Any

from services import known_devices

logger = logging.getLogger(__name__)


def _lockdown_dirs() -> list[Path]:
    if sys.platform == "win32":
        base = Path(os.environ.get("ALLUSERSPROFILE", "C:/ProgramData"))
        return [base / "Apple" / "Lockdown"]
    return [Path("/var/db/lockdown"), Path("/var/lib/lockdown")]


def _lockdown_udids() -> set[str]:
    udids: set[str] = set()
    for d in _lockdown_dirs():
        try:
            for p in d.glob("*.plist"):
                stem = p.stem
                # SystemConfiguration.plist holds the host's own identity.
                if stem and stem != "SystemConfiguration":
                    udids.add(stem)
        except OSError:
            # /var/db/lockdown needs root; without it we only know what
            # known_devices recorded.
            logger.debug("Cannot list %s", d, exc_info=True)
    return udids


def _remote_udids() -> set[str]:
    try:
        from pymobiledevice3.pair_records import iter_remote_paired_identifiers
        return set(iter_remote_paired_identifiers())
    except Exception:
        logger.debug("Cannot list RemotePairing records", exc_info=True)
        return set()


def list_paired(connected_udids: set[str] | None = None) -> list[dict[str, Any]]:
    """Every UDID with a pair record or a known-devices entry, newest first."""
    connected = connected_udids or set()
    known = known_devices.load()
    usb = _lockdown_udids()
    remote = _remote_udids()
    out: list[dict[str, Any]] = []
    for udid in sorted(usb | remote | set(known)):
        entry = known.get(udid) or {}
        out.append({
            "udid": udid,
            "name": str(entry.get("name") or ""),
            "ios_version": str(entry.get("ios_version") or ""),
            "connection_types": list(entry.get("connection_types") or []),
            "last_used": entry.get("last_used"),
            "has_usb_record": udid in usb,
            "has_wifi_record": udid in remote,
            "connected": udid in connected,
        })
    out.sort(key=lambda d: d["last_used"] or "", reverse=True)
    return out
