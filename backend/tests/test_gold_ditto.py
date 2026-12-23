"""Gold Ditto (拉金盆) cycle: push to A, then restore real GPS."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest

_BACKEND = Path(__file__).resolve().parents[1]
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))


class _Service:
    def __init__(self, fail_clear: bool = False) -> None:
        self.calls: list[tuple] = []
        self.fail_clear = fail_clear
        self.engine = None
        self.active_at_set: list[bool] = []

    async def set(self, lat: float, lng: float) -> None:
        if self.engine is not None:
            self.active_at_set.append(self.engine.location_active)
        self.calls.append((lat, lng))

    async def clear(self, *, quick: bool = False) -> None:
        if self.fail_clear:
            raise RuntimeError("clear refused")
        self.calls.append(("clear",))


async def _noop_emit(event_type: str, data: dict) -> None:
    return None


def test_cycle_pushes_anchor_then_clears():
    from core.simulation_engine import SimulationEngine

    async def scenario():
        service = _Service()
        engine = SimulationEngine(service, event_callback=_noop_emit)
        service.engine = engine
        await engine.teleport(25.1, 121.6)  # the gold-flower spot
        assert engine.location_active is True

        await engine.gold_ditto_cycle(25.0, 121.5)

        assert service.calls[-2:] == [(25.0, 121.5), ("clear",)]
        # Keep-alive must not be able to re-send the gold-flower spot
        # while the push to A is in flight.
        assert service.active_at_set[-1] is False
        assert engine.location_active is False

    asyncio.run(scenario())


def test_cycle_stops_idle_jitter(monkeypatch):
    import core.simulation_engine as se
    from core.simulation_engine import SimulationEngine

    monkeypatch.setattr(se, "JITTER_INTERVAL_RANGE_S", (0.01, 0.01))

    async def scenario():
        service = _Service()
        engine = SimulationEngine(service, event_callback=_noop_emit)
        await engine.teleport(25.1, 121.6)
        await engine.set_auto_jitter(True)
        await asyncio.sleep(0.05)

        await engine.gold_ditto_cycle(25.0, 121.5)
        pushes = len(service.calls)
        await asyncio.sleep(0.1)

        assert engine._jitter_task is None
        assert len(service.calls) == pushes
        assert service.calls[-1] == ("clear",)

    asyncio.run(scenario())


def test_cycle_raises_when_clear_fails():
    from core.simulation_engine import SimulationEngine

    async def scenario():
        service = _Service(fail_clear=True)
        engine = SimulationEngine(service, event_callback=_noop_emit)
        with pytest.raises(RuntimeError):
            await engine.gold_ditto_cycle(25.0, 121.5)

    asyncio.run(scenario())


def test_plain_restore_still_swallows_clear_failure():
    from core.simulation_engine import SimulationEngine

    async def scenario():
        service = _Service(fail_clear=True)
        engine = SimulationEngine(service, event_callback=_noop_emit)
        await engine.restore()

    asyncio.run(scenario())
