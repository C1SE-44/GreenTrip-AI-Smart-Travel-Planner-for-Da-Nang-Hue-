from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from app.trips.schemas import TripItinerarySyncRequest


VIETNAM_TZ = ZoneInfo("Asia/Ho_Chi_Minh")


def vietnam_now(now: datetime | None = None) -> datetime:
    if now is None:
        return datetime.now(VIETNAM_TZ)
    if now.tzinfo is None:
        return now.replace(tzinfo=VIETNAM_TZ)
    return now.astimezone(VIETNAM_TZ)


def vietnam_today(now: datetime | None = None) -> date:
    return vietnam_now(now).date()


def validate_start_date_change(
    start_date: str | None,
    previous_start_date: str | None = None,
    now: datetime | None = None,
) -> str | None:
    if not start_date:
        return None
    try:
        parsed = date.fromisoformat(str(start_date).strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail="Ngày bắt đầu phải có định dạng YYYY-MM-DD.",
        ) from exc
    if previous_start_date:
        try:
            prev_parsed = date.fromisoformat(str(previous_start_date).strip()).isoformat()
        except ValueError:
            prev_parsed = None
        if prev_parsed == parsed.isoformat():
            return parsed.isoformat()
    if parsed < vietnam_today(now):
        raise HTTPException(
            status_code=422,
            detail="Ngày bắt đầu không được ở trong quá khứ (giờ Việt Nam).",
        )
    return parsed.isoformat()


def validate_schedule_changes(
    payload: TripItinerarySyncRequest,
    previous: TripItinerarySyncRequest | None,
    now: datetime | None = None,
) -> None:
    current = vietnam_now(now)

    def parse_iso_date(raw: str | None) -> str | None:
        if not raw:
            return None
        try:
            return date.fromisoformat(raw.strip()).isoformat()
        except Exception:
            return None

    def schedules(plan: TripItinerarySyncRequest | None) -> dict:
        if plan is None:
            return {}
        entries = {}
        for day in plan.days:
            day_date = parse_iso_date(day.date)
            if not day_date and plan.start_date:
                base = parse_iso_date(plan.start_date)
                if base:
                    day_date = (date.fromisoformat(base) + timedelta(days=day.day_number - 1)).isoformat()
            for stop in day.stops:
                s_id = stop.get("stop_id") if isinstance(stop, dict) else getattr(stop, "stop_id", None)
                s_start = stop.get("start_time") if isinstance(stop, dict) else getattr(stop, "start_time", None)
                s_end = stop.get("end_time") if isinstance(stop, dict) else getattr(stop, "end_time", None)
                if s_id:
                    entries[s_id] = (day_date, s_start, s_end)
        return entries

    old = schedules(previous)
    prev_start = parse_iso_date(previous.start_date) if previous else None
    new_start = parse_iso_date(payload.start_date)
    validate_start_date_change(new_start, prev_start, now=current)
    is_trip_shift_forward = bool(
        previous
        and new_start
        and new_start >= current.date().isoformat()
        and (prev_start is None or new_start > prev_start)
    )

    for stop_id, schedule in schedules(payload).items():
        day_date, start, end = schedule
        if schedule == old.get(stop_id) or not day_date or not start:
            continue
        old_entry = old.get(stop_id)
        if (
            is_trip_shift_forward
            and old_entry
            and old_entry[1] == start
            and old_entry[2] == end
            and day_date >= current.date().isoformat()
        ):
            continue
        if (
            prev_start
            and new_start == prev_start
            and new_start < current.date().isoformat()
            and old_entry
        ):
            continue
        hour, minute = map(int, start.split(":"))
        if day_date < current.date().isoformat() or (
            day_date == current.date().isoformat() and hour * 60 + minute < current.hour * 60 + current.minute
        ):
            raise HTTPException(status_code=422, detail="Không thể thêm hoặc dời hoạt động vào quá khứ (giờ Việt Nam).")
