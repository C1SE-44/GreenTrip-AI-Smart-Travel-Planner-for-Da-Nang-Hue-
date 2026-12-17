from math import ceil
from typing import Literal

from app.admin.repository import (
    AdminUserActionForbidden,
    create_poi_with_audit,
    delete_poi_with_audit,
    delete_user_with_audit,
    fetch_admin_overview,
    list_admin_pois,
    list_admin_users,
    update_poi_with_audit,
    update_user_status_with_audit,
)
from app.admin.schemas import (
    AdminOverviewResponse,
    AdminPoiCreateRequest,
    AdminPoiCreateResponse,
    AdminPoiDeleteResponse,
    AdminPoiListResponse,
    AdminPoiPatchRequest,
    AdminPoiPatchResponse,
    AdminUserDeleteResponse,
    AdminUserListResponse,
    AdminUserStatusPatchResponse,
)
from app.cache import poi_cache


class AdminServiceUnavailable(Exception):
    """Raised when the database cannot serve admin queries."""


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


def create_admin_poi(
    *,
    admin_user_id: str,
    payload: AdminPoiCreateRequest,
) -> AdminPoiCreateResponse:
    try:
        poi, audit_id = create_poi_with_audit(
            admin_user_id=admin_user_id,
            payload=payload,
        )
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    poi_cache.invalidate_pois()
    return AdminPoiCreateResponse(
        poi=poi,
        audit_id=audit_id,
        message=f"Đã thêm địa điểm '{poi.name}' vào hệ thống.",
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


def delete_admin_poi(*, poi_id: str, admin_user_id: str) -> AdminPoiDeleteResponse | None:
    try:
        result = delete_poi_with_audit(poi_id=poi_id, admin_user_id=admin_user_id)
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    if result is None:
        return None
    poi_name, audit_id = result
    poi_cache.invalidate_pois()
    return AdminPoiDeleteResponse(
        poi_id=poi_id,
        name=poi_name,
        audit_id=audit_id,
        message=f"Đã xóa địa điểm '{poi_name}' khỏi hệ thống.",
    )


def get_admin_users(
    *,
    q: str | None = None,
    status_filter: Literal["all", "ACTIVE", "LOCKED"] = "all",
    page: int = 1,
    limit: int = 20,
) -> AdminUserListResponse:
    try:
        items, total = list_admin_users(
            q=q,
            status_filter=status_filter,
            page=page,
            limit=limit,
        )
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    total_pages = ceil(total / limit) if total else 0
    return AdminUserListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


def patch_admin_user_status(
    *,
    target_user_id: str,
    admin_user_id: str,
    new_status: Literal["ACTIVE", "LOCKED"],
) -> AdminUserStatusPatchResponse | None:
    try:
        result = update_user_status_with_audit(
            target_user_id=target_user_id,
            admin_user_id=admin_user_id,
            new_status=new_status,
        )
    except AdminUserActionForbidden:
        raise
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    if result is None:
        return None
    user, audit_id = result
    verb = "khóa" if new_status == "LOCKED" else "mở khóa"
    return AdminUserStatusPatchResponse(
        user=user,
        audit_id=audit_id,
        message=f"Đã {verb} tài khoản {user.email}.",
    )


def delete_admin_user(
    *,
    target_user_id: str,
    admin_user_id: str,
) -> AdminUserDeleteResponse | None:
    try:
        result = delete_user_with_audit(
            target_user_id=target_user_id,
            admin_user_id=admin_user_id,
        )
    except AdminUserActionForbidden:
        raise
    except Exception as exc:
        raise AdminServiceUnavailable from exc

    if result is None:
        return None
    email, audit_id = result
    return AdminUserDeleteResponse(
        user_id=target_user_id,
        email=email,
        audit_id=audit_id,
        message=f"Đã xóa tài khoản {email}.",
    )
