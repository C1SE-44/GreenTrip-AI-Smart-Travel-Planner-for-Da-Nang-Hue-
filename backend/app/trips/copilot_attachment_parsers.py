"""Pure metadata parsers and verified Central Vietnam geo-anchors for Copilot attachments."""
from __future__ import annotations

import html
import json
import re
from typing import Any
from urllib.parse import parse_qs, urlparse

from app.trips.text_utils import strip_vietnamese_accents

_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)
_META_TAG_RE = re.compile(r"<meta\s+[^>]*>", re.IGNORECASE)
_ATTR_RE = re.compile(r'([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\')')
_SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_CAPTION_P_RE = re.compile(r'<p\s+[^>]*t="(\d+)"[^>]*>(.*?)</p>', re.IGNORECASE | re.DOTALL)
_TIMESTAMP_LINE_RE = re.compile(r"^\s*(?:[-•*]\s*)?(?:\d{1,2}:)?\d{1,2}:\d{2}\s*[-–—:|•]?\s*\S+")
_YT_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

_TRANSCRIPT_PLACE_HINTS = (
    "bien", "chua", "cau", "lang", "cho", "nha hang", "quan", "khach san",
    "resort", "homestay", "khu du lich", "bao tang", "pho co", "nui", "deo",
    "ban dao", "suoi", "dao", "vinh", "cafe", "ca phe", "hai san", "check-in",
    "my khe", "son tra", "ba na", "linh ung", "hoi an", "dai noi", "thien mu",
    "ngu hanh son", "than tai", "vinpearl", "vinwonder", "muoi bien", "mikazuki",
    "cu lao cham", "rung dua", "song han", "song huong", "ky uc", "nha tho",
)

# Verified Central Vietnam geo-anchors for iconic Da Nang / Hue / Hoi An places
_CENTRAL_VIETNAM_GEO_ANCHORS: list[dict[str, Any]] = [
    {
        "keys": ("nui than tai", "cong vien suoi khoang nong nui than tai", "nui thanh tai"),
        "id": "ext-nui-than-tai",
        "name": "KDL Suối Khoáng Nóng Núi Thần Tài",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Đà Nẵng",
        "lat": 15.9707,
        "lng": 108.0191,
        "address": "QL14G, Hòa Phú, Hòa Vang, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1540541338287-41700207dee6?w=800&auto=format&fit=crop&q=80",
        "green_score": 82,
        "rating": 4.5,
        "estimated_cost": 450000.0,
    },
    {
        "keys": ("muoi bien", "nha hang muoi bien", "muoi bien seafood"),
        "id": "ext-muoi-bien-seafood",
        "name": "Nhà Hàng Muối Biển Seafood",
        "category": "Ẩm thực và quán ăn",
        "city": "Đà Nẵng",
        "lat": 16.0585,
        "lng": 108.2465,
        "address": "51 Võ Nguyên Giáp, Mỹ An, Ngũ Hành Sơn, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1559339352-11d035aa65de?w=800&auto=format&fit=crop&q=80",
        "green_score": 80,
        "rating": 4.7,
        "estimated_cost": 300000.0,
    },
    {
        "keys": ("pho co hoi an", "chua cau"),
        "id": "ext-pho-co-hoi-an",
        "name": "Phố Cổ Hội An (Chùa Cầu)",
        "category": "Di tích lịch sử và văn hóa",
        "city": "Hội An",
        "lat": 15.8771,
        "lng": 108.3261,
        "address": "Phường Minh An, TP. Hội An, Quảng Nam",
        "image_url": "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800&auto=format&fit=crop&q=80",
        "green_score": 91,
        "rating": 4.8,
        "estimated_cost": 120000.0,
    },
    {
        "keys": ("vinpearl nam hoi an", "vinwonders nam hoi an", "vinwonder hoi an", "vinwonders hoi an"),
        "id": "ext-vinpearl-nam-hoi-an",
        "name": "VinWonders / Vinpearl Nam Hội An",
        "category": "Giải trí & trải nghiệm",
        "city": "Hội An",
        "lat": 15.7785,
        "lng": 108.4209,
        "address": "Đường Võ Chí Công, Bình Minh, Thăng Bình, Quảng Nam",
        "image_url": "https://images.unsplash.com/photo-1519046904884-53103b34b206?w=800&auto=format&fit=crop&q=80",
        "green_score": 78,
        "rating": 4.6,
        "estimated_cost": 600000.0,
    },
    {
        "keys": ("ba na hills", "ba na hill", "sun world ba na", "cau vang", "golden bridge"),
        "id": "ext-ba-na-hills",
        "name": "Bà Nà Hills & Cầu Vàng",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Đà Nẵng",
        "lat": 15.9951,
        "lng": 107.9962,
        "address": "Thôn An Sơn, xã Hòa Ninh, huyện Hòa Vang, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1583417319070-4a69db38a482?w=800&auto=format&fit=crop&q=80",
        "green_score": 81,
        "rating": 4.7,
        "estimated_cost": 900000.0,
    },
    {
        "keys": ("rung dua bay mau", "rung dua hoi an", "cam thanh"),
        "id": "ext-rung-dua-bay-mau",
        "name": "Rừng Dừa Bảy Mẫu Hội An",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Hội An",
        "lat": 15.8752,
        "lng": 108.3885,
        "address": "Xã Cẩm Thanh, TP. Hội An, Quảng Nam",
        "image_url": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80",
        "green_score": 89,
        "rating": 4.6,
        "estimated_cost": 150000.0,
    },
    {
        "keys": ("cu lao cham", "tour cu lao cham"),
        "id": "ext-cu-lao-cham",
        "name": "Cù Lao Chàm",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Hội An",
        "lat": 15.9565,
        "lng": 108.5082,
        "address": "Xã Tân Hiệp, TP. Hội An, Quảng Nam",
        "image_url": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80",
        "green_score": 94,
        "rating": 4.8,
        "estimated_cost": 500000.0,
    },
    {
        "keys": ("ky uc hoi an", "show ky uc hoi an", "dao ky uc"),
        "id": "ext-ky-uc-hoi-an",
        "name": "Show Ký Ức Hội An (Đảo Ký Ức)",
        "category": "Văn hóa & nghệ thuật",
        "city": "Hội An",
        "lat": 15.8756,
        "lng": 108.3389,
        "address": "Cồn Hến, 200 Nguyễn Tri Phương, Cẩm Nam, Hội An",
        "image_url": "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800&auto=format&fit=crop&q=80",
        "green_score": 86,
        "rating": 4.8,
        "estimated_cost": 460000.0,
    },
    {
        "keys": ("du thuyen song han", "cheo sup song han"),
        "id": "ext-du-thuyen-song-han",
        "name": "Bến Du Thuyền Sông Hàn Đà Nẵng",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Đà Nẵng",
        "lat": 16.0772,
        "lng": 108.2248,
        "address": "32 Bạch Đằng, Hải Châu, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800&auto=format&fit=crop&q=80",
        "green_score": 83,
        "rating": 4.6,
        "estimated_cost": 150000.0,
    },
    {
        "keys": ("mikazuki", "da nang mikazuki"),
        "id": "ext-mikazuki-da-nang",
        "name": "Da Nang Mikazuki Japanese Resorts & Spa",
        "category": "Lưu trú & nghỉ dưỡng",
        "city": "Đà Nẵng",
        "lat": 16.0919,
        "lng": 108.1517,
        "address": "Khu du lịch Xuân Thiều, Nguyễn Tất Thành, Liên Chiểu, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1540541338287-41700207dee6?w=800&auto=format&fit=crop&q=80",
        "green_score": 81,
        "rating": 4.6,
        "estimated_cost": 310000.0,
    },
    {
        "keys": ("cau tinh yeu", "love lock bridge", "love pier"),
        "id": "ext-cau-tinh-yeu",
        "name": "Cầu Tình Yêu Đà Nẵng",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Đà Nẵng",
        "lat": 16.0631,
        "lng": 108.2298,
        "address": "Đường Trần Hưng Đạo, An Hải Trung, Sơn Trà, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800&auto=format&fit=crop&q=80",
        "green_score": 87,
        "rating": 4.5,
        "estimated_cost": 0.0,
    },
    {
        "keys": ("nha tho con ga", "nha tho chinh toa da nang", "da nang cathedral", "pink church"),
        "id": "ext-nha-tho-con-ga",
        "name": "Nhà Thờ Chính Tòa Đà Nẵng (Nhà Thờ Con Gà)",
        "category": "Di tích lịch sử và văn hóa",
        "city": "Đà Nẵng",
        "lat": 16.0664,
        "lng": 108.2233,
        "address": "156 Trần Phú, Hải Châu 1, Hải Châu, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800&auto=format&fit=crop&q=80",
        "green_score": 89,
        "rating": 4.5,
        "estimated_cost": 0.0,
    },
    {
        "keys": ("bien my khe", "bai bien my khe", "my khe beach"),
        "id": "ext-bien-my-khe",
        "name": "Bãi Biển Mỹ Khê",
        "category": "Cảnh quan và thiên nhiên",
        "city": "Đà Nẵng",
        "lat": 16.0598,
        "lng": 108.2464,
        "address": "Đường Võ Nguyên Giáp, Phước Mỹ, Sơn Trà, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80",
        "green_score": 92,
        "rating": 4.7,
        "estimated_cost": 0.0,
    },
    {
        "keys": ("chua linh ung", "linh ung pagoda"),
        "id": "ext-chua-linh-ung-son-tra",
        "name": "Chùa Linh Ứng Bán Đảo Sơn Trà",
        "category": "Tâm linh và chùa thiền",
        "city": "Đà Nẵng",
        "lat": 16.0996,
        "lng": 108.2775,
        "address": "Hoàng Sa, Thọ Quang, Sơn Trà, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1583417319070-4a69db38a482?w=800&auto=format&fit=crop&q=80",
        "green_score": 93,
        "rating": 4.8,
        "estimated_cost": 0.0,
    },
    {
        "keys": ("sala danang", "sala danang beach hotel"),
        "id": "ext-sala-danang-hotel",
        "name": "Sala Danang Beach Hotel",
        "category": "Lưu trú & nghỉ dưỡng",
        "city": "Đà Nẵng",
        "lat": 16.0609,
        "lng": 108.2454,
        "address": "36-38 Lâm Hoành, Phước Mỹ, Sơn Trà, Đà Nẵng",
        "image_url": "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80",
        "green_score": 84,
        "rating": 4.7,
        "estimated_cost": 1600000.0,
    },
]

def detect_link_platform(url: str) -> str:
    """Identify the social/content platform for a shared travel URL."""
    host = (urlparse(url).hostname or "").lower()
    if any(k in host for k in ("youtube.com", "youtu.be")):
        return "YouTube"
    if "tiktok.com" in host:
        return "TikTok"
    if "instagram.com" in host:
        return "Instagram"
    if any(k in host for k in ("facebook.com", "fb.watch", "fb.com")):
        return "Facebook"
    if any(k in host for k in ("pinterest.com", "pin.it")):
        return "Pinterest"
    if any(k in host for k in ("maps.google.", "goo.gl", "maps.app.goo.gl")):
        return "Google Maps"
    return "Bài viết du lịch"


def extract_youtube_video_id(url: str) -> str | None:
    """Extract the 11-character YouTube video ID from watch, youtu.be, shorts, or embed URLs."""
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        if "youtu.be" in host:
            candidate = parsed.path.strip("/").split("/")[0]
            return candidate if _YT_VIDEO_ID_RE.match(candidate) else None
        if "youtube.com" in host:
            if parsed.path == "/watch":
                vid = (parse_qs(parsed.query).get("v") or [""])[0]
                return vid if _YT_VIDEO_ID_RE.match(vid) else None
            parts = [p for p in parsed.path.split("/") if p]
            if len(parts) >= 2 and parts[0] in ("shorts", "embed", "live", "v"):
                return parts[1] if _YT_VIDEO_ID_RE.match(parts[1]) else None
    except Exception:
        return None
    return None


def _extract_json_string_field(raw_text: str, field_name: str) -> str:
    """Safely extract and JSON-unescape a string property like "shortDescription":"..." from HTML."""
    marker = f'"{field_name}":"'
    start = raw_text.find(marker)
    if start == -1:
        return ""
    idx = start + len(marker)
    buf: list[str] = []
    escaped = False
    max_end = min(len(raw_text), idx + 25_000)
    while idx < max_end:
        ch = raw_text[idx]
        if escaped:
            buf.append(ch)
            escaped = False
        elif ch == "\\":
            buf.append(ch)
            escaped = True
        elif ch == '"':
            break
        else:
            buf.append(ch)
        idx += 1
    try:
        return str(json.loads(f'"{"".join(buf)}"'))
    except Exception:
        return "".join(buf).replace("\\n", "\n")


def _extract_chapter_lines(description: str) -> list[str]:
    """Extract timestamped chapter lines (e.g. '1:30 KDL Núi Thần Tài', '11:03 Nhà Hàng Muối Biển')."""
    chapters: list[str] = []
    for raw_line in (description or "").splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if line and _TIMESTAMP_LINE_RE.match(line):
            chapters.append(line[:180])
    return chapters[:40]


def _parse_timedtext_xml_to_highlights(xml_text: str, max_chars: int = 3400) -> str:
    """Parse YouTube timedtext XML (<p t="ms">...</p>) and keep place-bearing spoken segments + periodic samples."""
    segments: list[tuple[int, str]] = []
    for match in _CAPTION_P_RE.finditer(xml_text):
        t_sec = int(match.group(1)) // 1000
        cleaned = html.unescape(_HTML_TAG_RE.sub(" ", match.group(2)))
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        if cleaned and cleaned not in ("[âm nhạc]", "[music]"):
            segments.append((t_sec, cleaned))

    if not segments:
        plain = html.unescape(_HTML_TAG_RE.sub(" ", xml_text))
        return re.sub(r"\s+", " ", plain).strip()[:max_chars]

    # Group into ~15-second spoken blocks for clean context
    blocks: list[tuple[int, str]] = []
    cur_start = segments[0][0]
    cur_words: list[str] = []
    for t_sec, txt in segments:
        if t_sec - cur_start >= 16 and cur_words:
            blocks.append((cur_start, " ".join(cur_words)))
            cur_start = t_sec
            cur_words = [txt]
        else:
            cur_words.append(txt)
    if cur_words:
        blocks.append((cur_start, " ".join(cur_words)))

    # Prioritize blocks that mention travel/place words so long videos never miss spoken venues
    selected: list[str] = []
    used_indices: set[int] = set()
    total_len = 0

    for idx, (t_sec, text_block) in enumerate(blocks):
        folded = strip_vietnamese_accents(text_block).lower()
        if any(hint in folded for hint in _TRANSCRIPT_PLACE_HINTS):
            formatted = f"[{t_sec // 60:02d}:{t_sec % 60:02d}] {text_block}"
            if total_len + len(formatted) + 1 <= max_chars:
                selected.append(formatted)
                used_indices.add(idx)
                total_len += len(formatted) + 1

    # Fill remaining budget with evenly spaced blocks
    if total_len < max_chars - 200 and blocks:
        step = max(1, len(blocks) // 12)
        for idx in range(0, len(blocks), step):
            if idx in used_indices:
                continue
            t_sec, text_block = blocks[idx]
            formatted = f"[{t_sec // 60:02d}:{t_sec % 60:02d}] {text_block}"
            if total_len + len(formatted) + 1 > max_chars:
                break
            selected.append(formatted)
            total_len += len(formatted) + 1

    selected.sort()
    return "\n".join(selected)[:max_chars]


def _extract_html_metadata(raw_html: str) -> dict[str, str]:
    """Parse title, og:title, og:description, og:image, and plain text snippet from HTML."""
    meta: dict[str, str] = {"title": "", "description": "", "snippet": "", "thumbnail_url": ""}
    title_match = _TITLE_RE.search(raw_html)
    if title_match:
        meta["title"] = html.unescape(re.sub(r"\s+", " ", title_match.group(1))).strip()[:240]

    for tag_match in _META_TAG_RE.finditer(raw_html[:60_000]):
        attrs: dict[str, str] = {}
        for attr_m in _ATTR_RE.finditer(tag_match.group(0)):
            key = attr_m.group(1).lower()
            val = attr_m.group(2) if attr_m.group(2) is not None else (attr_m.group(3) or "")
            attrs[key] = html.unescape(val).strip()
        prop = attrs.get("property", "").lower() or attrs.get("name", "").lower()
        content = attrs.get("content", "")
        if not content:
            continue
        if prop in ("og:title", "twitter:title") and len(content) > len(meta["title"]):
            meta["title"] = content[:240]
        elif prop in ("og:description", "description", "twitter:description") and len(content) > len(meta["description"]):
            meta["description"] = content[:600]
        elif prop in ("og:image", "twitter:image") and not meta["thumbnail_url"] and content.startswith("http"):
            meta["thumbnail_url"] = content[:500]

    cleaned = _SCRIPT_STYLE_RE.sub(" ", raw_html[:120_000])
    cleaned = _HTML_TAG_RE.sub(" ", cleaned)
    cleaned = html.unescape(re.sub(r"\s+", " ", cleaned)).strip()
    meta["snippet"] = cleaned[:1600]
    return meta


_BOT_CHALLENGE_MARKERS = (
    "please wait",
    "just a moment",
    "attention required!",
    "cloudflare",
    "verify you are human",
    "verify to continue",
    "security check",
    "checking your browser",
    "enable javascript and cookies",
    "access denied",
    "log in to facebook",
    "you must log in to continue",
    "tiktok - make your day",
    "video currently unavailable",
)


def _is_bot_challenge_text(text: str) -> bool:
    norm = (text or "").strip().lower()
    if not norm:
        return False
    return any(marker in norm for marker in _BOT_CHALLENGE_MARKERS)
