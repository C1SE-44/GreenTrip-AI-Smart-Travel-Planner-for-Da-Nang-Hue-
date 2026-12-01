from math import ceil
import logging
from typing import Literal
from uuid import uuid4

from app.auth.avatar_storage import AvatarStorageError, delete_avatar
from app.admin.repository import (
    AdminUserDeletionForbidden,
    AdminPoiReferenceError,
    create_poi_with_audit,
    delete_admin_user_with_audit,
    fetch_admin_overview,
    get_admin_poi_detail,
    get_admin_poi_options,
    list_admin_users,
    list_admin_pois,
    update_poi_with_audit,
    update_admin_poi_with_audit,
)
from app.admin.schemas import (
    AdminOverviewResponse,
    AdminPoiCreateRequest,
    AdminPoiDetail,
    AdminPoiListResponse,
    AdminPoiOptionsResponse,
    AdminPoiMutationResponse,
    AdminPoiPatchRequest,
    AdminPoiPatchResponse,
    AdminPoiUpdateRequest,
    AdminUserListResponse,
    AdminUserDeleteResponse,
)
from app.cache import poi_cache


class AdminServiceUnavailable(Exception):
    """Raised when the database cannot serve admin queries."""


logger = logging.getLogger(__name__)


def get_admin_users(*, q: str | None, page: int, limit: int) -> AdminUserListResponse:
    try:
        items, total = list_admin_users(q=q, page=page, limit=limit)
    except Exception as exc:
        raise AdminServiceUnavailable from exc
    total_pages = ceil(total / limit) if total else 0
    return AdminUserListResponse(items=items, total=total, page=page, limit=limit, total_pages=total_pages)


def delete_admin_user(*, target_user_id: str, admin_user_id: str) -> AdminUserDeleteResponse | None:
    try:
        deleted, avatar_path = delete_admin_user_with_audit(
            target_user_id=target_user_id,
            admin_user_id=admin_user_id,
        )
    except AdminUserDeletionForbidden:
        raise
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    if not deleted:
        return None

    avatar_cleanup_pending = False
    if avatar_path:
        try:
            delete_avatar(avatar_path)
        except (AvatarStorageError, ValueError):
            # Account deletion has committed; keep the result clear and leave a
            # server-side warning so the orphaned private object can be cleaned up.
            avatar_cleanup_pending = True
            logger.warning("Avatar cleanup pending after deleting user %s", target_user_id)

    message = "Đã xóa tài khoản người dùng và ghi nhật ký quản trị."
    if avatar_cleanup_pending:
        message += " Ảnh đại diện trên Supabase Storage chưa được dọn dẹp."
    return AdminUserDeleteResponse(
        user_id=target_user_id,
        message=message,
        avatar_cleanup_pending=avatar_cleanup_pending,
    )


def get_admin_destination_options() -> AdminPoiOptionsResponse:
    try:
        cities, categories = get_admin_poi_options()
    except Exception as exc:
        raise AdminServiceUnavailable from exc
    return AdminPoiOptionsResponse(cities=cities, categories=categories)


def get_admin_destination(poi_id: str) -> AdminPoiDetail | None:
    try:
        return get_admin_poi_detail(poi_id)
    except Exception as exc:
        raise AdminServiceUnavailable from exc


def create_admin_destination(
    *, admin_user_id: str, payload: AdminPoiCreateRequest
) -> AdminPoiMutationResponse:
    try:
        poi, audit_id = create_poi_with_audit(
            poi_id=str(uuid4()),
            admin_user_id=admin_user_id,
            values=payload.model_dump(mode="json"),
        )
    except AdminPoiReferenceError:
        raise
    except Exception as exc:
        raise AdminServiceUnavailable from exc
    poi_cache.invalidate_pois()
    return AdminPoiMutationResponse(
        poi=poi,
        audit_id=audit_id,
        message=f"Đã thêm địa điểm '{poi.name}' và ghi nhật ký kiểm toán.",
    )


def update_admin_destination(
    *, poi_id: str, admin_user_id: str, payload: AdminPoiUpdateRequest, archive: bool = False
) -> AdminPoiMutationResponse | None:
    try:
        result = update_admin_poi_with_audit(
            poi_id=poi_id,
            admin_user_id=admin_user_id,
            updates=payload.model_dump(mode="json", exclude_unset=True),
            action="ARCHIVE_POI" if archive else "UPDATE_POI",
        )
    except AdminPoiReferenceError:
        raise
    except Exception as exc:
        raise AdminServiceUnavailable from exc
    if result is None:
        return None
    poi, audit_id = result
    if audit_id:
        poi_cache.invalidate_pois()
    return AdminPoiMutationResponse(
        poi=poi,
        audit_id=audit_id,
        message=f"Đã cập nhật địa điểm '{poi.name}' và ghi nhật ký kiểm toán.",
    )


def get_admin_overview() -> AdminOverviewResponse:
    try:
        return fetch_admin_overview()
    except Exception as exc:
        raise AdminServiceUnavailable from exc


def get_admin_pois(
    *,
    q: str | None = None,
    city: str | None = None,
    status_filter: Literal["all", "active", "inactive"] = "all",
    page: int = 1,
    limit: int = 15,
) -> AdminPoiListResponse:
    try:
        items, total = list_admin_pois(
            q=q,
            city=city,
            status_filter=status_filter,
            page=page,
            limit=limit,
        )
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    total_pages = ceil(total / limit) if total else 0
    return AdminPoiListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


def patch_admin_poi(
    *,
    poi_id: str,
    admin_user_id: str,
    payload: AdminPoiPatchRequest,
) -> AdminPoiPatchResponse | None:
    updates = payload.model_dump(exclude_none=True)
    try:
        result = update_poi_with_audit(
            poi_id=poi_id,
            admin_user_id=admin_user_id,
            updates=updates,
        )
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    if result is None:
        return None
    poi, audit_id = result
    poi_cache.invalidate_pois()
    return AdminPoiPatchResponse(
        poi=poi,
        audit_id=audit_id,
        message=f"Đã cập nhật địa điểm '{poi.name}' và ghi nhật ký kiểm toán.",
    )
