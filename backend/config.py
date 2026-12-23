import os
import random
from pathlib import Path
from typing import TypedDict

from version import __version__

# Paths
DATA_DIR = Path.home() / ".geomirage"
SETTINGS_FILE = DATA_DIR / "settings.json"
BOOKMARKS_FILE = DATA_DIR / "bookmarks.json"
ROUTES_FILE = DATA_DIR / "routes.json"
# Session-scoped token used by the renderer to authenticate every REST
# and WebSocket call. Regenerated on each backend startup and written
# with mode 0600 so only the current user can read it.
TOKEN_FILE = DATA_DIR / "token"


def ensure_data_dir() -> None:
    """Create ``DATA_DIR`` if missing. Call once from app startup.

    Kept out of module load so importing ``config`` (e.g. from tests) is a
    pure operation with no filesystem side effects.
    """
    DATA_DIR.mkdir(exist_ok=True)

# OSRM — overridable via $OSRM_BASE_URL for self-hosted / restricted-network
# operators who can't reach the public demo server.
OSRM_BASE_URL = os.environ.get("OSRM_BASE_URL", "https://router.project-osrm.org")

# Nominatim — overridable via $NOMINATIM_BASE_URL for the same reason.
NOMINATIM_BASE_URL = os.environ.get(
    "NOMINATIM_BASE_URL", "https://nominatim.openstreetmap.org"
)

# Photon (https://photon.komoot.io) — the default forward-search provider.
# Keyless, OSM-backed, and tuned for typeahead/typo tolerance, so it beats
# Nominatim for the search box. Overridable for self-hosted instances.
PHOTON_BASE_URL = os.environ.get("PHOTON_BASE_URL", "https://photon.komoot.io")
ARCGIS_GEOCODE_URL = os.environ.get(
    "ARCGIS_GEOCODE_URL",
    "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates",
)

# Google Places (New) Text Search — opt-in, used only when the renderer
# forwards a user-supplied API key on the request. The key never lives in
# this config; it travels renderer -> local backend -> Google and back.
GOOGLE_PLACES_BASE_URL = os.environ.get(
    "GOOGLE_PLACES_BASE_URL", "https://places.googleapis.com/v1"
)
# Nominatim's usage policy requires a UA that identifies the application
# *and* provides a way to reach the operator (contact email or website).
# Plain "ProductName/Version" UAs have been blocklisted in the past once
# they generated enough traffic without a contact channel.
NOMINATIM_USER_AGENT = (
    f"GeoMirage/{__version__} "
    "(+https://github.com/crazycat836/GeoMirage)"
)


class SpeedProfile(TypedDict):
    """Runtime speed profile consumed by the simulation engine."""
    speed_mps: float        # metres per second
    jitter: float           # ± jitter added to each tick for realism (metres)
    update_interval: float  # tick period (seconds)


# Speed profiles (m/s). km/h equivalents: walking 10.8, running 19.8,
# driving 60. Must match the frontend `SPEED_MAP` / `SPEED_PRESETS`.
SPEED_PROFILES: dict[str, SpeedProfile] = {
    "walking": {"speed_mps": 3.0,    "jitter": 0.3, "update_interval": 1.0},
    "running": {"speed_mps": 5.5,    "jitter": 0.5, "update_interval": 1.0},
    "driving": {"speed_mps": 16.667, "jitter": 1.0, "update_interval": 0.5},
}


def make_speed_profile(speed_kmh: float) -> SpeedProfile:
    """Build a speed profile dict from a km/h value."""
    speed_mps = speed_kmh / 3.6
    jitter = min(speed_mps * 0.2, 1.5)
    update_interval = 0.5 if speed_mps > 5 else 1.0
    return {"speed_mps": speed_mps, "jitter": jitter, "update_interval": update_interval}


def resolve_speed_profile(
    profile_name: str,
    speed_kmh: float | None = None,
    speed_min_kmh: float | None = None,
    speed_max_kmh: float | None = None,
) -> SpeedProfile:
    """Return a speed profile, picking a random km/h from the range if provided.
    Precedence: range > fixed custom > mode default."""
    if speed_min_kmh is not None and speed_max_kmh is not None:
        lo, hi = sorted((float(speed_min_kmh), float(speed_max_kmh)))
        if lo <= 0:
            lo = 0.1
        return make_speed_profile(random.uniform(lo, hi))
    if speed_kmh:
        return make_speed_profile(speed_kmh)
    return SPEED_PROFILES[profile_name]


# Cooldown table: (max_distance_km, cooldown_seconds)
COOLDOWN_TABLE = [
    (1, 0),
    (5, 30),
    (10, 120),
    (25, 300),
    (100, 900),
    (250, 1500),
    (500, 2700),
    (750, 3600),
    (1000, 5400),
    (float("inf"), 7200),
]

# Pause defaults (used across all movement modes)
DEFAULT_PAUSE_ENABLED = True
DEFAULT_PAUSE_MIN = 5.0
DEFAULT_PAUSE_MAX = 20.0


# RemotePairing port advertised over mDNS / scanned by the /24 fallback.
# Must match `frontend/src/lib/constants.ts::DEFAULT_TUNNEL_PORT`.
REMOTE_PAIRING_PORT = 49152

# DVT reconnect backoff schedule. Cumulative wait across the schedule
# is 0.5 + 1.5 + 3 + 4 + 6 = 15s. Early intervals stay tight so an
# instant blip recovers quickly; later intervals stretch so we don't
# hammer a device that's mid-unlock.
DVT_RECONNECT_DELAYS = [0.5, 1.5, 3.0, 4.0, 6.0]


def clamp_pause_range(pause_min: float, pause_max: float) -> tuple[float, float]:
    """Sort + lower-bound a (min, max) pause range to non-negative seconds.

    Movement modes consume this via
    ``core.handler_common.random_pause_seconds``, which layers the
    "skip if hi <= 0" rule and the uniform draw on top — this helper
    just collapses the shared sort + negative-guard.
    """
    lo, hi = sorted((float(pause_min), float(pause_max)))
    if lo < 0:
        lo = 0.0
    return lo, hi

# Reconnect
RECONNECT_BASE_DELAY = 2.0
RECONNECT_MAX_DELAY = 60.0
RECONNECT_MAX_RETRIES = 30

# Default location (Taipei City Hall)
DEFAULT_LOCATION = {"lat": 25.0375, "lng": 121.5637}

# Server
# Bind to loopback only — this is a local desktop app. Exposing the API on
# 0.0.0.0 lets any LAN peer drive the simulator without authentication.
API_HOST = "127.0.0.1"
API_PORT = 8777
# Phone-control page (LAN, opt-in; see api/phone).
PHONE_PORT = 8778

# Group / dual-device cap. Auto-connect, manual /devices/connect, and the
# usbmux watchdog all enforce this ceiling so the simulation engine pool
# never exceeds the supported size.
MAX_DEVICES = 2

# AppState throttles disk writes for the high-frequency position_update
# event stream (~10 Hz during navigation) — persists at most once every
# this many seconds so the JSON file isn't rewritten on every tick.
STATE_SAVE_INTERVAL_SEC = 2.0
