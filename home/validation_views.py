"""Pass-through of the TA Engine validation API. The engine decides; this only carries."""
import requests as req
from django.conf import settings
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from home.models import ValidationJob
from home.views import _proxy, _service_headers, _upstream_unreachable, require_reason

TIMEOUT = 30


def _call(method, path, timeout=TIMEOUT, **kwargs):
    try:
        response = getattr(req, method)(f"{settings.TA_ENGINE}{path}", headers=_service_headers(),
                                        timeout=timeout, **kwargs)
    except req.RequestException as exc:
        return _upstream_unreachable(exc)
    return _proxy(response, "TAEngineError")


def _body(request, with_actor=False):
    """The client's JSON object, or None. The actor is always the logged-in user."""
    if not isinstance(request.data, dict):
        return None
    body = dict(request.data)
    if with_actor:
        body["actor"] = request.user.get_username()
    return body


def _invalid(detail):
    return Response({"success": False, "error": "invalid_request", "detail": detail},
                    status=status.HTTP_422_UNPROCESSABLE_ENTITY)


def _refresh_job(validation_id, source):
    changes = {key: source[key] for key in ("status", "verdict") if key in source}
    if changes:
        ValidationJob.objects.filter(pk=validation_id).update(**changes)


class ValidationRunAPIView(APIView):
    def post(self, request):
        body = _body(request)
        if body is None:
            return _invalid("a JSON object is required")
        result = _call("post", "/validation/run", json=body)
        if result.status_code == 202:
            data = result.data["data"]
            ValidationJob.objects.update_or_create(pk=data["validation_id"], defaults={
                "user": request.user, "status": data.get("status", "queued"),
                "strategy": body.get("strategy", ""), "symbol": str(body.get("symbol", "")).upper(),
                "exchange": body.get("exchange", "binance"), "timeframe": body.get("timeframe", ""),
                "kind": body.get("kind", "full"), "profile_id": body.get("profile_id", "baseline"),
            })
        return result


class ValidationHistoryAPIView(APIView):
    """Engine runs merged with this user's own rows; the engine wins."""

    FILTERS = ("strategy", "symbol", "verdict")

    def get(self, request):
        params = {key: request.query_params[key] for key in self.FILTERS + ("limit", "offset")
                  if request.query_params.get(key)}
        result = _call("get", "/validation", params=params)
        if result.status_code != 200:
            return result
        data = result.data["data"]
        items, total = data.get("items", []), data.get("total", 0)
        for item in items:
            _refresh_job(item["validation_id"], item)
        # Local rows the engine does not know are added only when its list is complete.
        if params.get("offset", "0") == "0" and total <= len(items):
            known = {item["validation_id"] for item in items}
            mine = ValidationJob.objects.filter(user=request.user)
            for key in self.FILTERS:
                if key in params:
                    value = params[key].upper() if key == "symbol" else params[key]
                    mine = mine.filter(**{key: value})
            extra = [job.as_item() for job in mine if job.pk not in known]
            items, total = items + extra, total + len(extra)
        return Response({"success": True, "data": {"items": items, "total": total}})


class ValidationStatusAPIView(APIView):
    def get(self, request, validation_id):
        result = _call("get", f"/validation/{validation_id}/status", timeout=10)
        if result.status_code == 200:
            _refresh_job(validation_id, result.data["data"])
        return result


class ValidationReportAPIView(APIView):
    def get(self, request, validation_id):
        result = _call("get", f"/validation/{validation_id}")
        if result.status_code == 200:
            _refresh_job(validation_id, result.data["data"])
        return result


class _ReasonedAction(APIView):
    """A decision by the logged-in user, with a written reason."""

    def forward(self, request, path):
        body = _body(request, with_actor=True)
        if body is None:
            return _invalid("a JSON object is required")
        refused = require_reason(body)
        if refused:
            return refused
        return _call("post", path, json=body)


class ValidationApproveAPIView(_ReasonedAction):
    def post(self, request, validation_id):
        result = self.forward(request, f"/validation/{validation_id}/approve")
        if result.status_code == 200:
            _refresh_job(validation_id, result.data["data"])
        return result


class ValidationPromoteAPIView(_ReasonedAction):
    def post(self, request, profile_id):
        return self.forward(request, f"/validation/profiles/{profile_id}/promote")


class ValidationProfilesAPIView(APIView):
    def get(self, request):
        return _call("get", "/validation/profiles", timeout=10)

    def post(self, request):
        body = _body(request, with_actor=True)
        if body is None:
            return _invalid("a JSON object is required")
        return _call("post", "/validation/profiles", json=body)


class LedgerAPIView(APIView):
    def get(self, request):
        return _call("get", "/ledger", params=request.query_params.dict())


class CostProfileAPIView(APIView):
    def get(self, request):
        return _call("get", "/costs/profile", timeout=10, params=request.query_params.dict())
