"""Remembers the iPhones this computer has connected to.

Pair records on disk only carry a UDID, so the "paired devices" list
needs somewhere to keep each device's name, the connection types it has
used and when it was last used. A device is recorded every time it
reaches CONNECTED (USB or WiFi); the forget route drops its entry.

Stored as ``DATA_DIR/known_devices.json``:
``{"<udid>": {"name", "ios_version", "connection_types", "last_used"}}``.
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config import DATA_DIR
from services.json_safe import safe_load_json, safe_write_json

logger = logging.getLogger(__name__)

KNOWN_DEVICES_FILE = DATA_DIR / "known_devices.json"

_lock = threading.Lock()


def _path() -> Path:
    return KNOWN_DEVICES_FILE


def load() -> dict[str, dict[str, Any]]:
    data = safe_load_json(_path(), expect=dict)
    if not isinstance(data, dict):
        return {}
    return {k: v for k, v in data.items() if isinstance(k, str) and isinstance(v, dict)}


def record(udid: str, *, name: str = "", ios_version: str = "", connection_type: str = "") -> None:
    """Add or refresh *udid*. Empty fields keep their previous value."""
    if not udid:
        return
    with _lock:
        data = load()
        entry = dict(data.get(udid) or {})
        if name:
            entry["name"] = name
        if ios_version:
            entry["ios_version"] = ios_version
        types = [t for t in entry.get("connection_types") or [] if isinstance(t, str)]
        ctype = (connection_type or "").upper()
        if ctype in ("USB", "NETWORK", "WIFI"):
            ctype = "USB" if ctype == "USB" else "WIFI"
            if ctype not in types:
                types.append(ctype)
        entry["connection_types"] = types
        entry["last_used"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        data[udid] = entry
        if not safe_write_json(_path(), data):
            logger.warning("Could not save known devices")


def remove(udid: str) -> None:
    with _lock:
        data = load()
        if data.pop(udid, None) is not None:
            safe_write_json(_path(), data)


async def connection_observer(event) -> None:
    """ConnectionStateStore subscriber: record every fresh CONNECTED."""
    from services.connection_state import DeviceState

    if event.to_state != DeviceState.CONNECTED:
        return
    md = event.metadata or {}
    try:
        record(
            event.udid,
            name=str(md.get("name") or ""),
            ios_version=str(md.get("ios_version") or ""),
            connection_type=str(md.get("connection_type") or ""),
        )
    except Exception:
        logger.debug("known_devices.record failed", exc_info=True)
