"""Upgrade hero images of flagship Da Nang & Hue landmarks using verified high-res photos.

Defaults to DRY-RUN (skips Supabase uploads and rolls back DB updates).
Pass --live-commit to convert images to optimized WebP, upload to Supabase Storage,
and update public.pois.image_url.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path
import sys

import httpx

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

BACKEND_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.db.postgres import get_connection  # noqa: E402
from scripts.audit_and_migrate_poi_images import (  # noqa: E402
    build_public_storage_url,
    build_storage_headers,
    normalize_supabase_url,
    optimize_image_to_webp,
)


@dataclass(frozen=True)
class FlagshipImageSpec:
    poi_name: str
    source: str
    is_local: bool = False


FLAGSHIP_IMAGE_SPECS: tuple[FlagshipImageSpec, ...] = (
    FlagshipImageSpec(
        poi_name="Cầu Rồng",
        source="frontend/public/images/landing/hero-cau-rong-dem.jpg",
        is_local=True,
    ),
    FlagshipImageSpec(
        poi_name="Cầu Vàng (Sun World Bà Nà Hills)",
        source="frontend/public/images/landing/hero-cau-vang.png",
        is_local=True,
    ),
    FlagshipImageSpec(
        poi_name="Đỉnh Đèo Hải Vân & Di Tích Hải Vân Quan (Phía Bắc)",
        source="frontend/public/images/landing/hero-hai-van-quan.jpg",
        is_local=True,
    ),
    FlagshipImageSpec(
        poi_name="Đại Nội Huế (Hoàng Thành & Tử Cấm Thành)",
        source="frontend/public/images/landing/hue-hero-1376.webp",
        is_local=True,
    ),
    FlagshipImageSpec(
        poi_name="Đỉnh Núi Chúa – Sun World Bà Nà Hills",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/sun-world-ba-na-hills.webp",
    ),
    FlagshipImageSpec(
        poi_name="Bán Đảo Sơn Trà",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/ban-dao-son-tra-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Chùa Linh Ứng Bãi Bụt",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/chua-linh-ung-son-tra-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Danh thắng Ngũ Hành Sơn",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/nui-ngu-hanh-son-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Bãi Biển Mỹ Khê",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/bien-my-khe-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name='Công Viên APEC (Vòm Kiến Trúc "Cánh Diều Bay Cao")',
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/cong-vien-apec-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Chợ Cồn",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/cho-con-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Chợ Hàn",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/cho-han-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Sông Hàn & Trải Nghiệm Du Thuyền Sông Hàn Về Đêm",
        source="https://tiawellnessresort.com/wp-content/uploads/2026/07/song-han-tai-da-nang.webp",
    ),
    FlagshipImageSpec(
        poi_name="Vườn Quốc Gia Bạch Mã – Hải Vọng Đài",
        source="https://vipsedan.vn/media/data/tuvan/2023/vuon-quoc-gia-bach-ma-hue-2.jpg",
    ),
)


def _load_source_bytes(spec: FlagshipImageSpec, dl_client: httpx.Client) -> bytes:
    if spec.is_local:
        local_path = PROJECT_ROOT / spec.source
        if not local_path.is_file():
            raise FileNotFoundError(f"Local image not found: {local_path}")
        return local_path.read_bytes()

    resp = dl_client.get(spec.source)
    resp.raise_for_status()
    content_type = resp.headers.get("content-type", "")
    if not content_type.startswith("image/"):
        raise ValueError(f"Unexpected content-type {content_type!r} for {spec.source}")
    return resp.content


def main() -> int:
    parser = argparse.ArgumentParser(description="Upgrade flagship POI hero images.")
    parser.add_argument(
        "--live-commit",
        action="store_true",
        help="Upload WebP images to Supabase Storage and commit DB updates.",
    )
    args = parser.parse_args()
    dry_run = not args.live_commit

    settings = get_settings()
    supabase_url = normalize_supabase_url(settings.SUPABASE_URL)
    api_key = settings.SUPABASE_SECRET_KEY.strip() or settings.SUPABASE_SERVICE_ROLE_KEY.strip()
    if not supabase_url or not api_key:
        print("ERROR: Missing SUPABASE_URL or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.")
        return 2

    target_names = [spec.poi_name for spec in FLAGSHIP_IMAGE_SPECS]
    spec_by_name = {spec.poi_name: spec for spec in FLAGSHIP_IMAGE_SPECS}

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT poi_id, name, image_url FROM public.pois WHERE name = ANY(%s) ORDER BY name",
                (target_names,),
            )
            rows = cur.fetchall()

        matched_by_name = {name: (str(pid), old_img) for pid, name, old_img in rows}
        missing = [name for name in target_names if name not in matched_by_name]
        if missing:
            print(f"MISSING_POIS={missing}")

        updated = 0
        skipped = 0
        storage_headers = build_storage_headers(api_key)

        with (
            httpx.Client(timeout=20.0, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as dl_client,
            httpx.Client(timeout=25.0) as up_client,
            conn.cursor() as cur,
        ):
            for name in target_names:
                match = matched_by_name.get(name)
                if not match:
                    skipped += 1
                    continue
                poi_id, old_img = match
                spec = spec_by_name[name]
                obj_path = f"verified/{poi_id}/hero-v2.webp"
                public_url = build_public_storage_url(supabase_url, "poi-images", obj_path)

                try:
                    raw_bytes = _load_source_bytes(spec, dl_client)
                    webp_bytes = optimize_image_to_webp(raw_bytes, max_width=1280, quality=85)
                except Exception as exc:
                    print(f"[WARN_SKIP] {name}: failed loading/converting {spec.source}: {exc}")
                    skipped += 1
                    continue

                if not dry_run:
                    upload_url = f"{supabase_url}/storage/v1/object/poi-images/{obj_path}"
                    up_headers = {**storage_headers, "Content-Type": "image/webp", "x-upsert": "true"}
                    up_resp = up_client.post(upload_url, headers=up_headers, content=webp_bytes)
                    up_resp.raise_for_status()
                    cur.execute(
                        "UPDATE public.pois SET image_url = %s WHERE poi_id = %s",
                        (public_url, poi_id),
                    )

                updated += 1
                print(
                    f"[{'DRY_RUN' if dry_run else 'UPDATED'}] {name} "
                    f"({len(webp_bytes) // 1024} KB WebP) -> {public_url} (was: {str(old_img or '')[:55]})"
                )

        if dry_run:
            conn.rollback()
        else:
            conn.commit()

    print(f"SUMMARY: dry_run={dry_run} matched={len(matched_by_name)} updated={updated} skipped={skipped}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
