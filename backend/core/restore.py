"""Restore handler -- stop simulation and clear device location."""

from __future__ import annotations

import logging

from models.schemas import SimulationState

logger = logging.getLogger(__name__)


class RestoreHandler:
    """Stops all active simulation and clears the simulated location
    on the device, restoring the real GPS signal."""

    def __init__(self, engine):
        self.engine = engine

    async def restore(self, *, strict: bool = False) -> None:
        """Stop everything and clear the location service.

        ``strict=True`` re-raises a failed clear instead of logging it, so a
        caller that reports success to the user (Gold Ditto) can't claim the
        iPhone is back on real GPS when it isn't.

        1. Stop any active movement task.
        2. Clear the simulated location on the device.
        3. Reset engine state to IDLE.
        """
        engine = self.engine

        # Idle auto-jitter runs while IDLE, so the stop() below would miss it
        engine._cancel_jitter()

        # Stop any running movement
        if engine.is_busy():
            await engine.stop()

        # Clear the simulated location on the device
        try:
            await engine.location_service.clear()
            engine.location_active = False
            logger.info("Device location simulation cleared (restored real GPS)")
        except Exception:
            logger.exception("Failed to clear device location")
            if strict:
                raise

        # Reset engine state (keep current_position so user can restart without teleporting)
        engine.distance_traveled = 0.0
        engine.distance_remaining = 0.0
        engine.lap_count = 0
        engine.segment_index = 0
        engine.total_segments = 0
        engine.state = SimulationState.IDLE

        await engine._emit("restored", {})
        await engine._emit("state_change", {"state": engine.state.value})

        logger.info("Simulation fully restored")
