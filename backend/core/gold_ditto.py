"""Gold Ditto (拉金盆) handler.

Pikmin Bloom game-assist action. The in-game gold flower bud needs a
"swipe down" gesture to harvest its reward, which the game detects by
watching for a fast GPS coordinate change. We approximate that by
pushing the device's simulated location to the user's real-position
anchor (``A``) and then immediately restoring real GPS.

Flow:

  1. Stop any active simulation and idle auto-jitter, and mark the
     location inactive so neither the movement loop nor the WiFi
     keep-alive can re-send the gold-flower spot mid-cycle.
  2. Push location_service.set() directly (NOT engine.teleport): the
     teleport handler emits ``position_update`` which would auto-recenter
     the desktop map on A. The user wants to keep watching the
     manually-flown gold-flower view, so we route around the WS emit.
  3. Hand off to engine.restore(strict=True) — the iPhone goes back on
     real GPS, completing the "swipe" the game looks for. A failed clear
     raises so the UI reports an error instead of "done".

There's deliberately no internal delay; the user picks the timing
visually (after the flower bud animation prompt), and pressing the
button is the trigger.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from core.simulation_engine import SimulationEngine

logger = logging.getLogger(__name__)


class GoldDittoHandler:
    """One-shot cycle helper that swaps simulated→real GPS at the
    user-supplied anchor coordinate."""

    def __init__(self, engine: "SimulationEngine") -> None:
        self.engine = engine

    async def cycle(self, lat: float, lng: float) -> None:
        """Run a single Gold Ditto cycle anchored at ``(lat, lng)``.

        ``lat``/``lng`` is the user's real-world position — pushing the
        simulated location there and then restoring real GPS is what
        the game sees as a "swipe", because the apparent jump from the
        gold-flower spot back to real GPS goes through this anchor.
        """
        engine = self.engine
        # Idle auto-jitter is not covered by is_busy(); a jitter tick landing
        # between the push to A and the restore would put the device back on
        # the gold-flower spot.
        engine._cancel_jitter()
        if engine.is_busy():
            await engine.stop()

        # Mark the location inactive before the push so the WiFi keep-alive
        # loop can't re-send the gold-flower spot (engine.current_position)
        # while the cycle is in flight. location_service.set() bypasses
        # last_push_at, so the keep-alive would otherwise see a stale channel.
        engine.location_active = False

        await engine.location_service.set(lat, lng)
        await engine._emit("gold_ditto_cycle", {
            "phase": "teleported",
            "lat": lat,
            "lng": lng,
        })

        # strict: a failed clear must surface as an error, not as "done".
        await engine.restore(strict=True)
        await engine._emit("gold_ditto_cycle", {"phase": "restored"})

        logger.info("Gold Ditto cycle done at (%.6f, %.6f)", lat, lng)
