import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.trips import my_trips_router
from app.trips.pdf_service import _escape_pdf_text, generate_itinerary_pdf, sanitize_pdf_filename
from app.trips.schemas import TripItineraryResponse


def _sample_special_itinerary(trip_id: str = "trip-xml-safe") -> TripItineraryResponse:
    return TripItineraryResponse.model_validate(
        {
            "trip_id": trip_id,
            "title": 'Đà Nẵng & Huế <script>alert("x")</script> > 2026',
            "destination": "Đà Nẵng & <Huế>",
            "start_date": "2026-07-01",
            "days_count": 1,
            "days": [
                {
                    "day_id": "d1",
                    "day_number": 1,
                    "date": "2026-07-01",
                    "title": 'Ngày 1: <b>Ẩm thực & "Chợ" <3',
                    "stops": [
                        {
                            "stop_id": "s1",
                            "poi_id": "poi-1",
                            "title": 'Quán Mì Quảng <unclosed> & "Bà Mua"',
                            "city": "Đà Nẵng <Center>",
                            "address": "19 Trần Bình Trọng & <Hải Châu>\nTầng 2 'khu A'",
                            "category": "quan-an",
                            "stop_type": "poi",
                            "source": "idea",
                            "sequence": 0,
                            "duration_minutes": 60,
                            "start_time": "08:00",
                            "end_time": "09:00",
                            "comment": 'Ghi chú dòng 1: mang <áo mưa> & nước\r\nDòng 2: giá < 100k "rất ổn"',
                            "latitude": 16.06,
                            "longitude": 108.22,
                        }
                    ],
                }
            ],
        }
    )


def test_escape_pdf_text_handles_xml_entities_control_chars_unicode_and_newlines():
    raw = 'Quán <b>Bánh Xèo</b> & Cafe <3 > "ngon"\x00\x0b\nDòng 2: \'Đà Nẵng – Huế\''
    single_line = _escape_pdf_text(raw, preserve_newlines=False)
    assert "&lt;b&gt;Bánh Xèo&lt;/b&gt;" in single_line
    assert "&amp; Cafe &lt;3 &gt; &quot;ngon&quot;" in single_line
    assert "&apos;Đà Nẵng – Huế&apos;" in single_line
    assert "\x00" not in single_line and "\x0b" not in single_line
    assert "<br/>" not in single_line

    multiline = _escape_pdf_text(raw, preserve_newlines=True)
    assert "<br/>" in multiline
    assert "&lt;br/&gt;" not in multiline  # intentional <br/> markup preserved, not double-escaped

    safe = _escape_pdf_text("Đại Nội Huế 2026")
    assert safe == "Đại Nội Huế 2026"


def test_generate_itinerary_pdf_survives_malicious_xml_and_multiline_unicode():
    pdf_bytes = generate_itinerary_pdf(_sample_special_itinerary())
    assert pdf_bytes.startswith(b"%PDF-")
    assert b"/Type /Page" in pdf_bytes
    assert b"startxref" in pdf_bytes
    assert pdf_bytes.rstrip().endswith(b"%%EOF")


def test_sanitize_pdf_filename_prevents_header_injection_and_preserves_utf8():
    ascii_name, disposition = sanitize_pdf_filename('../Đà Nẵng & Huế"\r\nSet-Cookie: evil=1<script>')
    assert "\r" not in disposition
    assert "\n" not in disposition
    assert ".." not in ascii_name
    assert "/" not in ascii_name
    assert ascii_name.startswith("GreenTrip_")
    assert ascii_name.endswith(".pdf")
    assert 'attachment; filename="' in disposition
    assert "filename*=UTF-8''" in disposition


def test_export_my_trip_pdf_route_preserves_headers_and_ownership_in_memory(monkeypatch: pytest.MonkeyPatch):
    owner_id = "user-owner-1"
    other_id = "user-other-2"
    trip_id = "trip-t097-inmemory"
    stored = _sample_special_itinerary(trip_id)

    def fake_get_itinerary_with_ownership(*, trip_id: str, user_id: str) -> TripItineraryResponse:
        if trip_id != stored.trip_id:
            raise HTTPException(status_code=404, detail="Không tìm thấy chuyến đi.")
        if user_id != owner_id:
            raise HTTPException(status_code=403, detail="Bạn không có quyền truy cập chuyến đi này.")
        return stored

    monkeypatch.setattr(my_trips_router, "get_itinerary_with_ownership", fake_get_itinerary_with_ownership)

    # Owner receives valid PDF with safe Content-Type, Content-Disposition, and Content-Length
    response = my_trips_router.export_my_trip_pdf(trip_id=trip_id, current_user_id=owner_id)
    assert response.status_code == 200
    assert response.media_type == "application/pdf"
    assert "attachment; filename=" in response.headers["Content-Disposition"]
    assert "filename*=UTF-8''" in response.headers["Content-Disposition"]
    assert "\r" not in response.headers["Content-Disposition"]
    assert "\n" not in response.headers["Content-Disposition"]
    assert int(response.headers["Content-Length"]) == len(response.body)
    assert response.body.startswith(b"%PDF-")
    assert response.body.rstrip().endswith(b"%%EOF")

    # Non-owner is strictly rejected with 403 and exposes no PDF bytes
    with pytest.raises(HTTPException) as forbidden_exc:
        my_trips_router.export_my_trip_pdf(trip_id=trip_id, current_user_id=other_id)
    assert forbidden_exc.value.status_code == 403

    # Unknown trip returns 404
    with pytest.raises(HTTPException) as not_found_exc:
        my_trips_router.export_my_trip_pdf(trip_id="missing-trip", current_user_id=owner_id)
    assert not_found_exc.value.status_code == 404
