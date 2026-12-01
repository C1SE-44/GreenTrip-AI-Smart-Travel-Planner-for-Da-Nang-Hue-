"""Normalize best_time, average_visit_minutes, practical visitor highlights, and media health for iconic & mismatched POIs.

Defaults to DRY-RUN (rolls back all DB writes and skips Supabase uploads).
Pass --live-commit to persist updates to PostgreSQL and Supabase Storage.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import sys
from typing import Any

import httpx

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.db.postgres import get_connection  # noqa: E402
from scripts.audit_and_migrate_poi_images import (  # noqa: E402
    _audit_urls,
    build_public_storage_url,
    build_storage_headers,
    normalize_supabase_url,
    optimize_image_to_webp,
)


@dataclass(frozen=True)
class PoiNormalizationSpec:
    name: str
    average_visit_minutes: int
    best_time: list[str]
    highlight_note: str | None = None
    migrate_hero_to_supabase: bool = False
    opening_status_override: str | None = None


HIGHLIGHT_PREFIX = "[Kinh nghiệm & Điểm nhấn thực tế]:"

ICONIC_SPECS: tuple[PoiNormalizationSpec, ...] = (
    PoiNormalizationSpec(
        name="Cầu Rồng",
        average_visit_minutes=60,
        best_time=["18:30 - 22:00 (phun lửa/nước 21:00 T6, T7, CN)", "evening", "night"],
        highlight_note=(
            "Biểu tượng du lịch Đà Nẵng bắc qua sông Hàn; trình diễn phun lửa và phun nước lúc 21:00 "
            "tối Thứ 6, Thứ 7, Chủ Nhật và các dịp lễ lớn (nên đến sớm 15–20 phút để chọn vị trí đẹp "
            "tại bờ Đông/Tây sông Hàn hoặc kết hợp dạo Chợ đêm Sơn Trà & Cầu Tình Yêu)."
        ),
        migrate_hero_to_supabase=True,
        opening_status_override="Mở cả ngày (Phun lửa & nước 21:00 Thứ 6, Thứ 7 & Chủ Nhật)",
    ),
    PoiNormalizationSpec(
        name="Cầu Quay Sông Hàn",
        average_visit_minutes=45,
        best_time=["19:00 - 23:30 (quay cầu 23:00 T7 & CN)", "evening", "night"],
        highlight_note=(
            "Cây cầu quay lịch sử đầu tiên do kỹ sư Việt Nam thiết kế; lên đèn rực rỡ buổi tối và quay 90 độ "
            "vào khoảng 23:00–24:00 Thứ 7 & Chủ Nhật (01:00–02:00 các ngày trong tuần)."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Cầu Tình Yêu & Tượng Cá Chép Hóa Rồng",
        average_visit_minutes=45,
        best_time=["17:00 - 22:00", "afternoon", "evening"],
        highlight_note=(
            "Nằm ngay bờ Đông sông Hàn cạnh Cầu Rồng; thắp đèn lồng hình trái tim từ 18:00–23:00, "
            "rất thuận tiện ghép tuyến ngắm hoàng hôn và xem Cầu Rồng phun lửa."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Cầu Trường Tiền (Cầu Tràng Tiền)",
        average_visit_minutes=45,
        best_time=["17:00 - 22:00", "afternoon", "evening"],
        highlight_note=(
            "Biểu tượng hơn 125 năm của Cố đô Huế do hãng Eiffel thiết kế; đẹp nhất lúc hoàng hôn và buổi tối "
            "khi hệ thống đèn đổi màu phản chiếu xuống sông Hương, gần phố đi bộ Nguyễn Đình Chiểu."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Phố Đi Bộ Chu Văn An – Phạm Ngũ Lão – Võ Thị Sáu (Phố Tây Huế)",
        average_visit_minutes=120,
        best_time=["18:00 - 23:00", "evening", "night"],
        highlight_note=(
            "Không gian ẩm thực đêm, âm nhạc đường phố và giao lưu sôi động nhất Huế vào tối Thứ 6, Thứ 7 (18:00–02:00) "
            "và Chủ Nhật (18:00–24:00)."
        ),
    ),
    PoiNormalizationSpec(
        name="Chợ Đêm Sơn Trà",
        average_visit_minutes=90,
        best_time=["18:00 - 22:30", "evening", "night"],
        highlight_note=(
            "Mở cửa từ 17:30–24:00 ngay sát Cầu Rồng và Cầu Tình Yêu; tập trung ẩm thực đường phố, hải sản và đặc sản Đà Nẵng."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Chợ Đêm Helio",
        average_visit_minutes=90,
        best_time=["18:00 - 22:30", "evening", "night"],
        highlight_note=(
            "Tổ hợp chợ đêm ẩm thực – âm nhạc ngoài trời sôi động buổi tối tại Hải Châu, phù hợp nhóm bạn và gia đình."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Sông Hàn & Trải Nghiệm Du Thuyền Sông Hàn Về Đêm",
        average_visit_minutes=90,
        best_time=["18:00 - 22:00", "evening", "night"],
        highlight_note=(
            "Các chuyến du thuyền hoạt động buổi tối (18:00, 19:00, 20:00, 21:00), đi qua Cầu Rồng, Cầu Quay Sông Hàn "
            "và Cầu Trần Thị Lý lung linh ánh đèn."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Ca Huế Trên Sông Hương (Bến Tòa Khâm)",
        average_visit_minutes=90,
        best_time=["18:30 - 21:30", "evening", "night"],
        highlight_note=(
            "Trải nghiệm Di sản văn hóa phi vật thể quốc gia trên thuyền rồng sông Hương kết hợp thả hoa đăng buổi tối."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Charming Da Nang Show",
        average_visit_minutes=75,
        best_time=["19:15 - 21:00", "evening"],
        highlight_note="Chương trình nghệ thuật múa – âm nhạc truyền thống diễn hàng ngày từ 19:30–20:45.",
    ),
    PoiNormalizationSpec(
        name="Show Diễn Hồn Việt - Tuồng Nguyễn Hiển Dĩnh",
        average_visit_minutes=60,
        best_time=["19:30 - 21:00", "evening"],
        highlight_note="Biểu diễn nghệ thuật Tuồng cổ truyền Việt Nam lúc 19:45–20:45 vào Thứ 4, Thứ 6 và Chủ Nhật.",
    ),
    PoiNormalizationSpec(
        name="An Nhiên Farm",
        average_visit_minutes=120,
        best_time=["15:30 - 21:00", "afternoon", "evening"],
        highlight_note="Mở cửa từ 15:00–22:00 hàng ngày; thích hợp ghé từ chiều muộn đến tối.",
    ),
    PoiNormalizationSpec(
        name="Tê Bar",
        average_visit_minutes=90,
        best_time=["19:30 - 23:30", "evening", "night"],
    ),
    PoiNormalizationSpec(
        name="Section 30 - Craft Beer & Pub",
        average_visit_minutes=90,
        best_time=["18:00 - 23:30", "evening", "night"],
    ),
    PoiNormalizationSpec(
        name="Tà Vẹt Pub",
        average_visit_minutes=90,
        best_time=["18:00 - 23:30", "evening", "night"],
    ),
    PoiNormalizationSpec(
        name="The Craftsman Cocktail Bar",
        average_visit_minutes=90,
        best_time=["19:30 - 23:30", "evening", "night"],
    ),
    PoiNormalizationSpec(
        name="Cầu Vàng (Sun World Bà Nà Hills)",
        average_visit_minutes=240,
        best_time=["07:30 - 16:00", "morning", "afternoon"],
        highlight_note=(
            "Cụm tham quan trên đỉnh Núi Chúa (1.487m): nên đi cáp treo chuyến sớm (07:30–08:30) để check-in Cầu Vàng "
            "ít đông và kết hợp Làng Pháp, Vườn hoa Le Jardin D'Amour, Hầm rượu Debay, Fantasy Park (trọn tuyến cần tối thiểu 4–6 giờ)."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Đỉnh Núi Chúa – Sun World Bà Nà Hills",
        average_visit_minutes=240,
        best_time=["08:00 - 16:00", "morning", "afternoon"],
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Công Viên Suối Khoáng Nóng Núi Thần Tài",
        average_visit_minutes=240,
        best_time=["08:30 - 16:30", "morning", "afternoon"],
        highlight_note=(
            "Khu du lịch sinh thái – tắm khoáng nóng Onsen, tắm bùn và công viên nước rộng hơn 60ha; "
            "nên dành nửa ngày đến cả ngày (tối thiểu 4 giờ) để trải nghiệm đầy đủ."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Vườn Quốc Gia Bạch Mã – Hải Vọng Đài",
        average_visit_minutes=240,
        best_time=["07:30 - 15:30", "morning", "afternoon"],
        highlight_note=(
            "Cách Đà Nẵng ~60km theo Quốc lộ 1A; nên xuất phát sớm và đi theo tuyến đỉnh Bạch Mã – Hải Vọng Đài – "
            "cụm 139 biệt thự cổ Pháp – Ngũ Hồ – Thác Đỗ Quyên (cần 4–6 giờ tham quan, tránh chiều tối sương mù)."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Cụm Hồ Suối Ngũ Hồ & Thác Đỗ Quyên (VQG Bạch Mã)",
        average_visit_minutes=240,
        best_time=["07:30 - 15:30", "morning", "afternoon"],
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Đại Nội Huế (Hoàng Thành & Tử Cấm Thành)",
        average_visit_minutes=180,
        best_time=["07:30 - 11:00", "14:00 - 17:00"],
        highlight_note=(
            "Di sản Văn hóa Thế giới UNESCO (1993), mở cửa 07:00–17:30; nên dành khoảng 2,5–3 giờ khám phá Ngọ Môn, "
            "Điện Thái Hòa, Cung Diên Thọ và khu Tử Cấm Thành vào sáng sớm hoặc chiều mát."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Lăng Khải Định (Ứng Lăng)",
        average_visit_minutes=90,
        best_time=["07:30 - 11:00", "14:00 - 17:00"],
        highlight_note=(
            "Mở cửa 07:00–17:30; kiến trúc giao thoa Á – Âu độc đáo với nghệ thuật khảm sành sứ tinh xảo tại Cung Thiên Định."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Lăng Minh Mạng (Hiếu Lăng)",
        average_visit_minutes=120,
        best_time=["07:30 - 11:00", "14:00 - 16:30"],
        highlight_note=(
            "Mở cửa 07:00–17:00; quần thể lăng tẩm rộng lớn, đối xứng uy nghiêm hòa quyện hồ nước và rừng thông xanh mát."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Lăng Hoàng đế Tự Đức (Khiêm Lăng)",
        average_visit_minutes=120,
        best_time=["07:30 - 11:00", "14:30 - 17:00"],
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Chùa Thiên Mụ (Linh Mụ Tự)",
        average_visit_minutes=60,
        best_time=["07:30 - 11:00", "15:00 - 17:30"],
        highlight_note=(
            "Ngôi cổ tự hơn 400 năm tuổi bên bờ Bắc sông Hương (Đồi Hạ Khê, Kim Long), nổi bật Tháp Phước Duyên 7 tầng "
            "và không gian thanh tịnh ngắm hoàng hôn sông Hương."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Bảo Tàng Điêu Khắc Chăm Đà Nẵng",
        average_visit_minutes=90,
        best_time=["08:00 - 11:00", "14:00 - 16:30"],
        highlight_note=(
            "Mở cửa 07:00–17:00 tại số 2 đường 2/9; trưng bày bộ sưu tập điêu khắc Chăm Pa lớn nhất Việt Nam."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Bảo Tàng Cổ Vật Cung Đình Huế",
        average_visit_minutes=90,
        best_time=["08:00 - 11:00", "14:00 - 17:00"],
    ),
    PoiNormalizationSpec(
        name="Bảo Tàng Đà Nẵng (Thành Điện Hải)",
        average_visit_minutes=90,
        best_time=["08:00 - 11:00", "14:00 - 16:30"],
    ),
    PoiNormalizationSpec(
        name="Bảo Tàng Mỹ Thuật Đà Nẵng",
        average_visit_minutes=90,
        best_time=["08:00 - 11:00", "14:00 - 16:30"],
    ),
    PoiNormalizationSpec(
        name="Bán Đảo Sơn Trà",
        average_visit_minutes=150,
        best_time=["06:30 - 10:30", "15:00 - 18:00"],
        highlight_note=(
            "Khu bảo tồn rộng 3.439 ha (mở tuyến 06:00–18:30); có thể kết hợp Chùa Linh Ứng Bãi Bụt, Đỉnh Bàn Cờ, "
            "Cây Đa Ngàn Năm Tuổi và ngắm Voọc chà vá chân nâu."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Chùa Linh Ứng Bãi Bụt",
        average_visit_minutes=75,
        best_time=["07:00 - 10:30", "15:30 - 18:00"],
        highlight_note="Nổi tiếng với tượng Phật Bà Quan Âm cao 67m hướng biển Đông và tầm nhìn toàn cảnh vịnh Đà Nẵng.",
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Danh thắng Ngũ Hành Sơn",
        average_visit_minutes=150,
        best_time=["07:00 - 10:30", "15:00 - 17:30"],
        highlight_note=(
            "Quần thể 5 ngọn núi đá vôi (Kim, Mộc, Thủy, Hỏa, Thổ) với Động Huyền Không, Chùa Tam Thai và Làng đá Non Nước hơn 400 năm tuổi."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Đỉnh Đèo Hải Vân & Di Tích Hải Vân Quan (Phía Bắc)",
        average_visit_minutes=90,
        best_time=["07:30 - 11:00", "14:30 - 17:00"],
        highlight_note=(
            "Cung đường đèo ~20–21km nối Đà Nẵng và Huế (đỉnh cao ~496–500m) với di tích Hải Vân Quan (\"Thiên hạ đệ nhất hùng quan\") "
            "đã trùng tu, lý tưởng dừng check-in trên tuyến liên tỉnh."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Vịnh Lăng Cô",
        average_visit_minutes=90,
        best_time=["07:30 - 11:00", "15:00 - 17:30"],
        highlight_note=(
            "Vịnh biển ngay dưới chân đèo Hải Vân (thuộc top vịnh biển đẹp thế giới), rất tiện ghép cùng Đầm Lập An ăn trưa hải sản khi di chuyển Đà Nẵng ↔ Huế."
        ),
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Đầm Lập An",
        average_visit_minutes=75,
        best_time=["06:30 - 09:30", "15:30 - 18:00"],
        highlight_note="Đầm nước lợ dưới chân dãy Bạch Mã nổi tiếng với con đường rẽ nước khi triều rút và đặc sản hàu tươi.",
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Thiền Viện Trúc Lâm Bạch Mã",
        average_visit_minutes=120,
        best_time=["07:30 - 11:00", "14:00 - 16:30"],
        highlight_note="Đi thuyền qua Hồ Truồi lên đảo Linh Sơn (mở cửa 07:00–17:00), không gian thanh tịnh giữa núi rừng Bạch Mã.",
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Chợ Hàn",
        average_visit_minutes=75,
        best_time=["08:00 - 11:30", "14:30 - 18:00"],
        highlight_note="Mở cửa 06:00–19:00 bên sông Hàn; đặc sản mì Quảng, bánh tráng cuốn thịt heo, mực rim, chả bò và quà lưu niệm.",
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Chợ Cồn",
        average_visit_minutes=75,
        best_time=["09:00 - 12:00", "15:00 - 18:30"],
        highlight_note="Thiên đường ẩm thực bình dân Đà Nẵng mở cửa 07:00–19:00 (khu ẩm thực trong nhà và ngoài trời buổi chiều).",
        migrate_hero_to_supabase=True,
    ),
    PoiNormalizationSpec(
        name="Kawara Mỹ An Onsen Resort (KOBI Onsen Hue)",
        average_visit_minutes=150,
        best_time=["09:30 - 12:30", "16:00 - 20:00"],
    ),
)


def merge_highlight_note(description: str | None, note: str | None) -> str:
    base = (description or "").strip()
    if not note:
        return base
    clean_note = note.strip()
    if HIGHLIGHT_PREFIX in base:
        prefix_idx = base.index(HIGHLIGHT_PREFIX)
        before = base[:prefix_idx].strip()
        tail_lines = base[prefix_idx:].splitlines()
        rest = "\n".join(tail_lines[1:]).strip()
        parts = [p for p in (before, f"{HIGHLIGHT_PREFIX} {clean_note}", rest) if p]
        return "\n\n".join(parts)
    if not base:
        return f"{HIGHLIGHT_PREFIX} {clean_note}"
    return f"{base}\n\n{HIGHLIGHT_PREFIX} {clean_note}"


def upload_hero_to_supabase(
    poi_id: str,
    source_url: str,
    supabase_url: str,
    api_key: str,
    dl_client: httpx.Client,
    up_client: httpx.Client,
    dry_run: bool,
) -> str:
    obj_path = f"verified/{poi_id}/hero.webp"
    public_url = build_public_storage_url(supabase_url, "poi-images", obj_path)
    if dry_run:
        return public_url
    resp = dl_client.get(source_url)
    resp.raise_for_status()
    ct = resp.headers.get("content-type", "")
    if not ct.startswith("image/"):
        raise ValueError(f"Non-image content-type from {source_url}: {ct}")
    webp_bytes = optimize_image_to_webp(resp.content)
    upload_url = f"{supabase_url}/storage/v1/object/poi-images/{obj_path}"
    up_headers = {**build_storage_headers(api_key), "Content-Type": "image/webp", "x-upsert": "true"}
    up_resp = up_client.post(upload_url, headers=up_headers, content=webp_bytes)
    up_resp.raise_for_status()
    return public_url


def main() -> int:
    parser = argparse.ArgumentParser(description="Normalize iconic POI times, highlights, and broken/hero images.")
    parser.add_argument("--live-commit", action="store_true", help="Commit changes to PostgreSQL and Supabase Storage.")
    args = parser.parse_args()
    dry_run = not args.live_commit

    spec_by_name = {spec.name: spec for spec in ICONIC_SPECS}
    settings = get_settings()
    supabase_url = normalize_supabase_url(settings.SUPABASE_URL)
    api_key = settings.SUPABASE_SECRET_KEY.strip() or settings.SUPABASE_SERVICE_ROLE_KEY.strip()

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.poi_id, p.name, c.name AS category, p.description, p.average_visit_minutes,
                       p.best_time, p.opening_hours, p.image_url, p.gallery_urls
                FROM public.pois p
                LEFT JOIN public.poi_categories c ON p.category_id = c.category_id
                ORDER BY p.name
                """
            )
            rows = cur.fetchall()

        # Audit media URLs only for POIs we touch or that currently look non-Supabase / suspect
        all_urls: set[str] = set()
        for _, name, _, _, _, _, _, img, gal in rows:
            if img:
                all_urls.add(str(img).strip())
            for u in gal or []:
                if u:
                    all_urls.add(str(u).strip())
        url_status = _audit_urls(all_urls)

        dl_limits = httpx.Limits(max_connections=8, max_keepalive_connections=8)
        updated_specs = 0
        repaired_media = 0
        migrated_heroes = 0

        with (
            httpx.Client(timeout=15.0, follow_redirects=True, limits=dl_limits, headers={"User-Agent": "Mozilla/5.0"}) as dl_client,
            httpx.Client(timeout=20.0, limits=dl_limits) as up_client,
            conn.cursor() as cur,
        ):
            for pid, name, category, desc, cur_mins, cur_bt, cur_oh, cur_img, cur_gal in rows:
                pid_str = str(pid)
                spec = spec_by_name.get(name)
                new_mins = cur_mins
                new_bt = list(cur_bt or [])
                new_desc = desc
                new_oh = cur_oh
                new_img = (cur_img or "").strip()
                raw_gal = [str(u).strip() for u in (cur_gal or []) if str(u).strip()]
                new_gal = [u for u in raw_gal if url_status.get(u, False)]
                changed = False

                if spec:
                    if cur_mins != spec.average_visit_minutes:
                        new_mins = spec.average_visit_minutes
                        changed = True
                    if list(cur_bt or []) != spec.best_time:
                        new_bt = spec.best_time
                        changed = True
                    merged_desc = merge_highlight_note(desc, spec.highlight_note)
                    if merged_desc != (desc or "").strip():
                        new_desc = merged_desc
                        changed = True
                    if spec.opening_status_override and isinstance(cur_oh, dict):
                        oh_copy = dict(cur_oh)
                        if oh_copy.get("status_text") != spec.opening_status_override:
                            oh_copy["status_text"] = spec.opening_status_override
                            new_oh = oh_copy
                            changed = True
                    if changed:
                        updated_specs += 1
                        print(f"[SPEC] {name}: mins {cur_mins}->{new_mins} | bt {cur_bt}->{new_bt}")

                # Repair broken hero or dead gallery entries without fabricating stay images
                hero_alive = bool(new_img) and url_status.get(new_img, False)
                if not hero_alive and new_gal:
                    print(f"[REPAIR_HERO_FROM_GALLERY] {name}: old={new_img[:60]} -> {new_gal[0][:60]}")
                    new_img = new_gal[0]
                    hero_alive = True
                    repaired_media += 1
                    changed = True
                elif not hero_alive and new_img and not new_gal:
                    print(f"[CLEAR_DEAD_HERO] {name}: cleared dead hero {new_img[:60]}")
                    new_img = ""
                    repaired_media += 1
                    changed = True
                elif new_gal != raw_gal:
                    print(f"[PRUNE_DEAD_GALLERY] {name}: {len(raw_gal)} -> {len(new_gal)} alive")
                    repaired_media += 1
                    changed = True

                # Migrate iconic POI hero image to Supabase Storage so Chrome never hits ORB/expiry
                if (
                    spec
                    and spec.migrate_hero_to_supabase
                    and hero_alive
                    and supabase_url
                    and api_key
                    and "/storage/v1/object/public/poi-images/verified/" not in new_img
                ):
                    try:
                        supa_hero = upload_hero_to_supabase(
                            pid_str, new_img, supabase_url, api_key, dl_client, up_client, dry_run
                        )
                        if supa_hero != new_img:
                            if new_img not in new_gal:
                                new_gal.insert(0, new_img)
                            new_img = supa_hero
                            migrated_heroes += 1
                            changed = True
                            print(f"[MIGRATE_HERO] {name} -> {supa_hero}")
                    except Exception as exc:
                        print(f"[WARN_MIGRATE_SKIP] {name}: {exc}")

                if changed and not dry_run:
                    cur.execute(
                        """
                        UPDATE public.pois
                        SET description = %s,
                            average_visit_minutes = %s,
                            best_time = %s,
                            opening_hours = %s::jsonb,
                            image_url = %s,
                            gallery_urls = %s
                        WHERE poi_id = %s
                        """,
                        (
                            new_desc,
                            new_mins,
                            new_bt,
                            json.dumps(new_oh, ensure_ascii=False) if new_oh is not None else None,
                            new_img or None,
                            new_gal,
                            pid,
                        ),
                    )

        if dry_run:
            conn.rollback()
        else:
            conn.commit()

    print(
        f"SUMMARY: dry_run={dry_run} updated_specs={updated_specs} "
        f"repaired_media={repaired_media} migrated_heroes={migrated_heroes}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
