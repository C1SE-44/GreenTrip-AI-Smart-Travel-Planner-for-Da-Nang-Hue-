"""Regression tests for business-logic fixes in Copilot mutations and budget parsing."""
import sys
from pathlib import Path
from typing import Any
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app
from app.trips.copilot_mutation import handle_itinerary_mutation_request
from app.trips.itinerary_constraints import (
    enforce_budget_constraint,
    is_unknown_price_text,
    parse_vnd_amount_optional,
)
from app.trips.schemas import TripContextPayload


class _FakeCursor:
    def __init__(self, rows: list[tuple[Any, ...]]) -> None:
        self._rows = rows
        self._last_params: tuple[Any, ...] = ()

    def __enter__(self) -> "_FakeCursor":
        return self

    def __exit__(self, *args: object) -> None:
        return None

    def execute(self, _sql: str, params: tuple[Any, ...] = ()) -> None:
        self._last_params = params

    def fetchall(self) -> list[tuple[Any, ...]]:
        pat = str(self._last_params[0] if self._last_params else "").lower()
        if "hue" in pat:
            return [r for r in self._rows if "hu" in str(r[7]).lower()]
        return [r for r in self._rows if "na" in str(r[7]).lower() or "hội" in str(r[7]).lower()]


class _FakeConnection:
    def __init__(self, rows: list[tuple[Any, ...]]) -> None:
        self._rows = rows

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self._rows)


def test_split_nights_mutation_uses_verified_pois_and_excludes_fake_hotel_or_hoi_an() -> None:
    sample_rows = [
        ("poi-ha-1", "Phố cổ Hội An", "Di tích", "heritage", 120000.0, 90.0, "Hội An, Quảng Nam", "Hội An"),
        ("poi-dn-stay", "Khách sạn Xanh Đà Nẵng", "Lưu trú & nghỉ dưỡng", "hotel", 900000.0, 92.0, "Sơn Trà, Đà Nẵng", "Da Nang"),
        ("poi-dn-1", "Bảo tàng Điêu khắc Chăm", "Di tích & Văn hóa", "museum", 60000.0, 88.0, "Hải Châu, Đà Nẵng", "Da Nang"),
        ("poi-dn-2", "Cà Phê Vườn Xanh", "Ẩm thực & Đồ uống", "cafe", 45000.0, 84.0, "Hải Châu, Đà Nẵng", "Da Nang"),
        ("poi-dn-3", "Cà Phê Sân Vườn Thứ Hai", "Ẩm thực & Đồ uống", "cafe", 50000.0, 83.0, "Thanh Khê, Đà Nẵng", "Da Nang"),
        ("poi-dn-4", "Suối Hoa Hòa Vang", "Cảnh quan thiên nhiên", "eco_nature", 100000.0, 91.0, "Hòa Vang, Đà Nẵng", "Da Nang"),
        ("poi-hue-1", "Đại Nội Huế", "Di tích & Văn hóa", "heritage", 200000.0, 90.0, "Thành phố Huế", "Hue"),
        ("poi-hue-2", "Làng Thủy Biều", "Cảnh quan thiên nhiên", "craft_villages", 0.0, 94.0, "Thủy Biều, Huế", "Hue"),
    ]
    conn = _FakeConnection(sample_rows)
    ctx = TripContextPayload(destination="Đà Nẵng & Huế", days_count=4, current_day=1)

    resp = handle_itinerary_mutation_request(
        message="Chia 2 đêm Đà Nẵng, 2 đêm Huế",
        trip_context=ctx,
        connection=conn,  # type: ignore[arg-type]
        constraints=[],
    )

    assert resp.updated_days_count == 4
    assert resp.updated_itinerary_state is not None
    assert len(resp.updated_itinerary_state) == 4
    assert "Hội An" not in resp.reply_text

    all_stops = [stop for day in resp.updated_itinerary_state for stop in (day.get("stops") or [])]
    all_stop_ids = [stop.get("poi_id") for stop in all_stops]
    assert "poi-ha-1" not in all_stop_ids
    assert "poi-dn-stay" not in all_stop_ids
    # Day 1 keeps at most 1 cafe ('poi-dn-2'), deferring 'poi-dn-3' to Day 2
    day1_ids = [stop.get("poi_id") for stop in resp.updated_itinerary_state[0]["stops"]]
    assert day1_ids == ["poi-dn-1", "poi-dn-2", "poi-dn-4"]
    for day in resp.updated_itinerary_state:
        cafes_in_day = [s for s in (day.get("stops") or []) if "cà phê" in str(s.get("name", "")).lower()]
        assert len(cafes_in_day) <= 1
        assert "hotel" not in day


def test_split_nights_endpoint_never_fabricates_hoi_an_or_eco_cert() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/trips/copilot/chat",
            json={
                "message": "Chia 4 đêm Đà Nẵng, 3 đêm Huế nhé",
                "trip_context": {
                    "destination": "Đà Nẵng & Huế",
                    "days_count": 6,
                    "current_day": 1,
                    "start_date": "2026-12-10",
                },
            },
        )
    assert res.status_code == 200
    data = res.json()
    assert data["updated_days_count"] == 7
    assert "7 ngày" in data["reply_text"]
    assert "Hội An" not in data["reply_text"]
    for day in data["updated_itinerary_state"]:
        assert "hotel" not in day


def test_parse_vnd_amount_optional_distinguishes_listed_ticket_from_free() -> None:
    assert parse_vnd_amount_optional("Miễn phí") == 0.0
    assert is_unknown_price_text("Miễn phí") is False

    assert parse_vnd_amount_optional("Theo vé niêm yết tại cổng") is None
    assert is_unknown_price_text("Theo vé niêm yết tại cổng") is True

    outline = [
        {
            "day": 1,
            "stops": [
                {
                    "stop_id": "s-unknown",
                    "title": "Điểm chưa công bố giá vé",
                    "city": "Đà Nẵng",
                    "category": "Di tích",
                    "estimatedCost": "Theo vé niêm yết tại cổng",
                }
            ],
        }
    ]
    ctx = TripContextPayload(destination="Đà Nẵng", days_count=1, num_people=2, total_budget=500000)
    status = enforce_budget_constraint(outline, ctx, constraints=[])
    assert status["unknown_cost_stops"] == 1
    assert outline[0]["stops"][0]["estimated_cost"] is None
