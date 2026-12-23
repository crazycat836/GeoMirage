"""Known-devices store, paired-devices listing and WiFi diagnosis."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

_BACKEND = Path(__file__).resolve().parents[1]
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))


def test_known_devices_record_merges_types_and_remove(tmp_path, monkeypatch):
    from services import known_devices

    monkeypatch.setattr(known_devices, "KNOWN_DEVICES_FILE", tmp_path / "known.json")
    known_devices.record("U1", name="Gary iPhone", ios_version="18.1", connection_type="USB")
    known_devices.record("U1", connection_type="Network")
    data = known_devices.load()
    assert data["U1"]["name"] == "Gary iPhone"
    assert data["U1"]["connection_types"] == ["USB", "WIFI"]
    assert data["U1"]["last_used"]
    known_devices.remove("U1")
    assert known_devices.load() == {}


def test_list_paired_merges_records_and_names(tmp_path, monkeypatch):
    from services import known_devices, paired_devices

    monkeypatch.setattr(known_devices, "KNOWN_DEVICES_FILE", tmp_path / "known.json")
    lockdown = tmp_path / "lockdown"
    lockdown.mkdir()
    (lockdown / "U1.plist").write_text("x")
    (lockdown / "SystemConfiguration.plist").write_text("x")
    monkeypatch.setattr(paired_devices, "_lockdown_dirs", lambda: [lockdown])
    monkeypatch.setattr(paired_devices, "_remote_udids", lambda: {"U2"})
    known_devices.record("U2", name="iPad", connection_type="Network")

    out = paired_devices.list_paired({"U1"})
    by = {d["udid"]: d for d in out}
    assert set(by) == {"U1", "U2"}
    assert by["U1"]["has_usb_record"] and by["U1"]["connected"]
    assert by["U2"]["has_wifi_record"] and by["U2"]["name"] == "iPad"
    # Most recently used first; U1 has no last_used.
    assert out[0]["udid"] == "U2"


def test_diagnose_reports_other_subnet_and_unreachable(monkeypatch):
    from api.tunnel import diagnose

    monkeypatch.setattr(diagnose, "get_primary_local_ip", lambda: "192.168.1.20")
    monkeypatch.setattr(diagnose, "_is_admin", lambda: True)
    monkeypatch.setattr(diagnose, "_remote_record_count", lambda: 1)

    async def no_mdns():
        return []

    async def probe(ip, port, timeout=0.4):
        return False

    async def no_ports(ip, exclude=None):
        return []

    monkeypatch.setattr(diagnose, "_mdns_hits", no_mdns)
    monkeypatch.setattr(diagnose, "_tcp_probe", probe)
    monkeypatch.setattr(diagnose, "discover_remotepairing_ports", no_ports)

    res = asyncio.run(diagnose.wifi_diagnose(diagnose.WifiDiagnoseRequest(ip="192.168.2.5")))
    status = {c["id"]: c["status"] for c in res["checks"]}
    assert status["local_network"] == "ok"
    assert status["mdns"] == "warn"
    assert status["same_subnet"] == "fail"
    assert status["reachable"] == "fail"


def test_network_endpoint_returns_slash24(monkeypatch):
    from api.tunnel import diagnose

    monkeypatch.setattr(diagnose, "get_primary_local_ip", lambda: "10.0.0.7")
    res = asyncio.run(diagnose.wifi_network())
    assert res == {"ip": "10.0.0.7", "network": "10.0.0.0/24"}
