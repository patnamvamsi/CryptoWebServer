"""The strategy list published by the TA Engine, cached briefly."""
import time

import requests as req
from django.conf import settings

CACHE_SECONDS = 60
_cache = {"at": 0.0, "ids": None}


class EngineUnavailable(Exception):
    pass


def clear_cache():
    _cache.update(at=0.0, ids=None)


def strategy_ids():
    if _cache["ids"] is not None and time.monotonic() - _cache["at"] < CACHE_SECONDS:
        return _cache["ids"]
    key = getattr(settings, "SERVICE_API_KEY", "") or ""
    try:
        response = req.get(f"{settings.TA_ENGINE}/backtest/strategies",
                           headers={"X-API-Key": key} if key else {}, timeout=10)
        if response.status_code != 200:
            raise EngineUnavailable(f"TA Engine answered {response.status_code}")
        body = response.json()
        ids = {item["id"] for item in body.get("strategies", [])}
    except (req.RequestException, ValueError, KeyError, TypeError, AttributeError) as exc:
        raise EngineUnavailable(f"TA Engine unavailable: {type(exc).__name__}")
    _cache.update(at=time.monotonic(), ids=ids)
    return ids
