"""Unit tests covering AI Assistant response quality, NLU refinement, weather routing, grounding, and catalog UUID fallbacks."""

import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings
from app.main import app
from app.trips.copilot_consultant import (
    _query_elderly_friendly_pois,
    deduplicate_pois_against_session,
    upgrade_handler_response_to_mindtrip_standard,
)
from app.trips.copilot_grounding import verify_and_ground_reply_text
from app.trips.copilot_hybrid_nlu import classify_copilot_request_hybrid
from app.trips.copilot_intent import extract_persistent_constraints
from app.trips.copilot_poi_guard import sanitize_copilot_poi_references
from app.trips.schemas import (
    CopilotChatRequest,
    CopilotChatResponse,
    CopilotSuggestedPoiItem,
    TripContextPayload,
)


@pytest.fixture
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


def test_weather_november_multi_city_answers_directly_for_both_cities(client: TestClient) -> None:
    resp = client.post(
        "/trips/copilot/chat",
        json={
            "message": "Tháng 11 đi Đà Nẵng – Huế thời tiết thế nào, có hay mưa không?",
            "trip_context": {"mode": "ideation", "destination": "Đà Nẵng & Huế", "days_count": 4, "current_day": 1},
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["intent"] == "travel_tips_budget"
    text_low = data["reply_text"].lower()
    assert "tháng 11" in text_low
    assert "mưa" in text_low
    assert "đà nẵng" in text_low and "huế" in text_low
    for poi in data.get("suggested_pois") or []:
        assert "lưu trú" not in (poi.get("category") or "").lower()


def test_hybrid_nlu_allows_high_confidence_gemini_override_on_soft_regex_intents(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    get_settings.cache_clear()

    nlu_json = json.dumps(
        {
            "intent_category": "POI_RECOMMENDATION",
            "sub_intent": "night_eco_activities",
            "target_city": "Đà Nẵng",
            "constraints": ["quiet_vibe"],
            "confidence": 0.91,
        }
    )
    mock_resp = MagicMock(status_code=200)
    mock_resp.json.return_value = {"candidates": [{"content": {"parts": [{"text": nlu_json}]}}]}

    ctx = TripContextPayload(destination="Đà Nẵng", days_count=3, current_day=1)
    with patch("app.trips.copilot_hybrid_nlu.httpx.post", return_value=mock_resp):
        category, intent, _, constraints, _, meta = classify_copilot_request_hybrid(
            "Buổi tối chill ngắm sông Hàn ở đâu vắng người vậy bạn?",
            ctx,
        )

    assert category == "POI_RECOMMENDATION"
    assert intent == "night_eco_activities"
    assert "quiet_vibe" in constraints
    assert meta["source"] == "gemini"


def test_extract_persistent_constraints_respects_user_negation_turns() -> None:
    ctx = TripContextPayload(
        destination="Đà Nẵng",
        days_count=3,
        current_day=2,
        active_constraints=["vegetarian", "elderly_friendly"],
        conversation_history=[{"role": "user", "content": "Trưa nay ăn chay nhé"}],
    )
    updated = extract_persistent_constraints("Hôm nay mình đổi ý không ăn chay nữa nhé, ăn bình thường thôi", ctx)
    assert "vegetarian" not in updated
    assert "elderly_friendly" in updated


def test_elderly_and_quiet_cafe_fallbacks_use_real_catalog_uuids_surviving_poi_guard(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()

    class EmptyCursor:
        def execute(self, *args: object, **kwargs: object) -> None:
            return None

        def fetchall(self) -> list[tuple]:
            return []

        def __enter__(self) -> "EmptyCursor":
            return self

        def __exit__(self, *args: object) -> None:
            return None

    class EmptyConn:
        def cursor(self) -> EmptyCursor:
            return EmptyCursor()

    elderly_pois = _query_elderly_friendly_pois(EmptyConn(), "Đà Nẵng", is_both=False, constraints=["elderly_friendly"])
    assert len(elderly_pois) >= 1

    from app.db.postgres import get_connection

    ctx_dn = TripContextPayload(destination="Đà Nẵng", days_count=3, current_day=1)
    req = CopilotChatRequest(message="Tìm quán cafe yên tĩnh chill ở Đà Nẵng", trip_context=ctx_dn)
    raw = CopilotChatResponse(
        reply_text="Gợi ý quán cafe yên tĩnh cho bạn.",
        intent="cafe_culture",
        suggested_pois=[],
        action_type="view_on_map",
    )
    upgraded = upgrade_handler_response_to_mindtrip_standard(
        req,
        raw,
        "POI_RECOMMENDATION",
        ["quiet_vibe"],
        connection=EmptyConn(),
    )
    assert len(upgraded.suggested_pois) >= 2

    with get_connection() as real_conn:
        sanitized_elderly = sanitize_copilot_poi_references(
            CopilotChatResponse(reply_text="ok", intent="travel_tips_budget", suggested_pois=elderly_pois),
            ctx_dn,
            real_conn,
        )
        sanitized_cafes = sanitize_copilot_poi_references(upgraded, ctx_dn, real_conn)

    assert len(sanitized_elderly.suggested_pois) == len(elderly_pois)
    assert len(sanitized_cafes.suggested_pois) >= 2


def test_swapped_repeats_keeps_handler_lead_and_excludes_stays_for_dining_query() -> None:
    ctx = TripContextPayload(
        destination="Huế",
        days_count=2,
        current_day=1,
        suggested_places=["Quán Bún Bò Mệ Kéo", "Cơm Hến Hoa Đông", "Bánh Ép Gia Di"],
    )
    repeated_item = CopilotSuggestedPoiItem(
        id="00000000-0000-0000-0000-000000000001",
        name="Quán Bún Bò Mệ Kéo",
        category="Ẩm thực và quán ăn",
        city="Huế",
        image_url="https://example.com/a.webp",
        green_score=88,
        rating=4.8,
        address="20 Bạch Đằng, Huế",
        swap_reason="Đặc sản Huế",
    )
    deduped = deduplicate_pois_against_session(
        pois=[repeated_item, repeated_item],
        trip_context=ctx,
        target_city_display="Huế",
        is_both_cities=False,
        constraints=[],
        user_message="Quán ăn trưa bản địa ngon ở Huế?",
    )
    assert len(deduped) >= 1
    assert all("lưu trú" not in (p.category or "").lower() for p in deduped)

    req = CopilotChatRequest(message="Quán ăn trưa bản địa ngon ở Huế?", trip_context=ctx)
    raw = CopilotChatResponse(
        reply_text="Bữa trưa tại Huế bạn nên ưu tiên các món địa phương đậm vị như bún bò và cơm hến.\n\n- **Quán Bún Bò Mệ Kéo**: Ngon chuẩn vị",
        intent="culinary_guide",
        suggested_pois=[repeated_item, repeated_item],
        action_type="view_on_map",
    )
    out = upgrade_handler_response_to_mindtrip_standard(req, raw, "POI_RECOMMENDATION", [])
    assert "Bữa trưa tại Huế bạn nên ưu tiên" in out.reply_text
    assert "không lặp lại" in out.reply_text


def test_grounding_allows_canonical_landmarks_while_still_blocking_fabricated_places() -> None:
    ctx = TripContextPayload(destination="Đà Nẵng & Huế", days_count=3, current_day=1)
    good_candidate = "Bạn có thể ghé **Chợ Đông Ba** rồi đi **Tàu hỏa** qua **Đèo Hải Vân** đến **Cầu Rồng**."
    kept_reply, bad_good = verify_and_ground_reply_text(
        candidate_reply=good_candidate,
        fallback_reply="fallback",
        suggested_pois=[],
        trip_context=ctx,
        connection=None,
    )
    assert bad_good == []
    assert kept_reply == good_candidate

    bad_candidate = "Hãy ghé **Quán Ốc Hoàng Gia Giả Tưởng 999** gần biển."
    reverted_reply, bad_mentions = verify_and_ground_reply_text(
        candidate_reply=bad_candidate,
        fallback_reply="fallback",
        suggested_pois=[],
        trip_context=ctx,
        connection=None,
    )
    assert "Quán Ốc Hoàng Gia Giả Tưởng 999" in bad_mentions
    assert reverted_reply == "fallback"


def test_explicit_itinerary_generation_with_budget_reaches_orchestrator(client: TestClient) -> None:
    resp = client.post(
        "/trips/copilot/chat",
        json={
            "message": "Lập lịch trình 2 ngày ở Đà Nẵng cho 2 người ngân sách 3 triệu ưu tiên du lịch xanh",
            "trip_context": {
                "mode": "ideation",
                "destination": "Đà Nẵng",
                "days_count": 2,
                "current_day": 1,
                "num_people": 2,
                "total_budget": 3000000,
                "current_itinerary_state": [],
            },
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    outline = data.get("updated_itinerary_state")
    assert outline is not None and len(outline) == 2
    assert all(len(day.get("stops") or []) >= 1 for day in outline)



def test_is_stay_poi_filters_resorts():
    from app.tools.implementations import _is_stay_poi

    assert _is_stay_poi({"name": "InterContinental Danang Resort", "category": "Lưu trú"})
    assert not _is_stay_poi({"name": "Bảo tàng Chăm", "category": "Di tích"})


def test_sync_stop_times_updates_all_time_fields():
    import app.trips.copilot_consultant  # noqa: F401  (tránh import vòng)
    from app.trips.itinerary_constraints import _sync_stop_times_after_reorder as sync

    a = {"time_slot": "08:30 - 10:30", "timeSlot": "08:30 - 10:30", "arrival_time": "08:30", "departure_time": "10:30", "order": 1, "duration_mins": 120}
    b = {"time_slot": "11:30 - 13:00", "timeSlot": "11:30 - 13:00", "arrival_time": "11:30", "departure_time": "13:00", "order": 2, "duration_mins": 90}
    out = sync([b, a], [], [a.copy(), b.copy()])
    assert [s["order"] for s in out] == [1, 2]
    assert out[0]["time_slot"] == out[0]["timeSlot"]
    assert out[0]["arrival_time"] == "08:30"
