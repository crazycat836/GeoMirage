"""ArcGIS (Esri World Geocoder) forward-geocoding provider.

Keyless, global POI + address coverage with Chinese names, and usually
answers in about a second. Esri reports its own failures (quota, bad
request) as HTTP 200 with an ``error`` body, so those are treated like
HTTP failures. Any failure returns ``None`` so the caller can fall back
to Photon; an empty result list is a real "no match".
"""

from __future__ import annotations

import logging

import httpx

from config import ARCGIS_GEOCODE_URL
from models.schemas import GeocodingResult
from services.http_client import (
    GEOCODING_HTTP_TIMEOUT,
    make_async_client_singleton,
    make_min_interval_gate,
)

logger = logging.getLogger(__name__)

_get_client, close_client = make_async_client_singleton(
    GEOCODING_HTTP_TIMEOUT,
    headers={"Accept": "application/json"},
)

# Same fairness guard as Photon: the search box only fires on Enter, but a
# runaway caller must not hammer the shared endpoint.
_ARCGIS_MIN_INTERVAL_S = 0.30
_rate_limit = make_min_interval_gate(_ARCGIS_MIN_INTERVAL_S)

# ISO 3166-1 alpha-3 → alpha-2 for the countries a flag lookup most often
# needs. Anything else leaves country_code empty, which the UI already
# treats as "no flag".
_ISO3_TO_ISO2 = {
    "TWN": "tw", "JPN": "jp", "KOR": "kr", "CHN": "cn", "HKG": "hk",
    "MAC": "mo", "USA": "us", "GBR": "gb", "FRA": "fr", "DEU": "de",
    "ITA": "it", "ESP": "es", "CAN": "ca", "AUS": "au", "NZL": "nz",
    "SGP": "sg", "MYS": "my", "THA": "th", "VNM": "vn", "PHL": "ph",
    "IDN": "id", "IND": "in",
}


def _lang_code(lang: str | None) -> str | None:
    """First tag of the UI language chain, e.g. ``"zh-Hant,zh-TW"`` → ``"zh-TW"``
    style codes ArcGIS accepts. Traditional Chinese maps to ``zh-TW``."""
    if not lang:
        return None
    first = lang.split(",", 1)[0].strip()
    low = first.lower()
    if low.startswith("zh"):
        return "zh-CN" if low in ("zh-cn", "zh-hans", "zh-sg") else "zh-TW"
    return first.split("-", 1)[0] or None


async def search(
    query: str, limit: int = 5, lang: str | None = None
) -> list[GeocodingResult] | None:
    """Forward geocode via ArcGIS. ``None`` means the service failed."""
    params: dict[str, object] = {
        "SingleLine": query,
        "f": "json",
        "maxLocations": min(limit, 40),
        "outFields": "LongLabel,ShortLabel,Type,Addr_type,Country,CntryName",
    }
    lang_code = _lang_code(lang)
    if lang_code:
        params["langCode"] = lang_code

    logger.debug("ArcGIS search: %s", query)
    try:
        await _rate_limit()
        client = await _get_client()
        resp = await client.get(ARCGIS_GEOCODE_URL, params=params)
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPStatusError as exc:
        logger.warning("ArcGIS search HTTP %d: %s", exc.response.status_code, exc.response.text[:200])
        return None
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("ArcGIS search failed (%s): %s", type(exc).__name__, exc)
        return None

    if not isinstance(data, dict):
        return None
    if "error" in data:
        err = data.get("error") or {}
        logger.warning("ArcGIS search error %s: %s", err.get("code"), err.get("message"))
        return None

    results: list[GeocodingResult] = []
    for cand in data.get("candidates") or []:
        try:
            loc = cand["location"]
            attrs = cand.get("attributes") or {}
            display = attrs.get("LongLabel") or cand.get("address") or ""
            if not display:
                continue
            results.append(
                GeocodingResult(
                    display_name=str(display),
                    lat=float(loc["y"]),
                    lng=float(loc["x"]),
                    type=str(attrs.get("Type") or attrs.get("Addr_type") or ""),
                    importance=float(cand.get("score", 0)) / 100,
                    country_code=_ISO3_TO_ISO2.get(str(attrs.get("Country") or "").upper(), ""),
                    country=str(attrs.get("CntryName") or ""),
                    place_name=str(attrs.get("ShortLabel") or ""),
                )
            )
        except (KeyError, ValueError, TypeError) as exc:
            logger.warning("Skipping malformed ArcGIS candidate: %s", exc)
    return results
