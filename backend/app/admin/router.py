from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.admin.repository import AdminUserActionForbidden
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
    AdminUserStatusPatchRequest,
    AdminUserStatusPatchResponse,
)
from app.admin.service import (
    AdminServiceUnavailable,
    create_admin_poi,
    delete_admin_poi,
    delete_admin_user,
    get_admin_overview,
    get_admin_pois,
    get_admin_users,
    patch_admin_poi,
    patch_admin_user_status,
)
from app.auth.dependencies import AuthenticatedUser, require_admin

router = APIRouter(prefix="/admin", tags=["Admin RBAC"])


@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Admin KPI overview & recent audit logs",
)
def read_admin_overview(
    _admin: AuthenticatedUser = Depends(require_admin),
) -> AdminOverviewResponse:
    try:
        return get_admin_overview()
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể tải thống kê quản trị lúc này.",
        ) from exc


@router.get(
    "/pois",
    response_model=AdminPoiListResponse,
    summary="List and filter POIs for admin moderation",
)
def read_admin_pois(
    q: str | None = Query(default=None, max_length=120),
    city: str | None = Query(default=None, max_length=40),
    status_filter: Literal["all", "active", "inactive"] = Query(default="all"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiListResponse:
    try:
        return get_admin_pois(
            q=q,
            city=city,
            status_filter=status_filter,
            page=page,
            limit=limit,
        )
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể tải danh sách địa điểm quản trị.",
        ) from exc


@router.post(
    "/pois",
    response_model=AdminPoiCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new POI with audit log",
)
def create_admin_poi_route(
    payload: AdminPoiCreateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiCreateResponse:
    try:
        return create_admin_poi(admin_user_id=admin.user_id, payload=payload)
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể thêm địa điểm lúc này.",
        ) from exc


@router.patch(
    "/pois/{poi_id}",
    response_model=AdminPoiPatchResponse,
    summary="Update POI active state, estimated cost, or green score with audit log",
)
def update_admin_poi(
    poi_id: str,
    payload: AdminPoiPatchRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiPatchResponse:
    try:
        result = patch_admin_poi(
            poi_id=poi_id,
            admin_user_id=admin.user_id,
            payload=payload,
        )
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể cập nhật địa điểm lúc này.",
        ) from exc

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy địa điểm cần cập nhật.",
        )
    return result


@router.delete(
    "/pois/{poi_id}",
    response_model=AdminPoiDeleteResponse,
    summary="Delete a POI permanently with audit log",
)
def remove_admin_poi(
    poi_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiDeleteResponse:
    try:
        result = delete_admin_poi(poi_id=poi_id, admin_user_id=admin.user_id)
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể xóa địa điểm lúc này.",
        ) from exc

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy địa điểm cần xóa.",
        )
    return result


@router.get(
    "/users",
    response_model=AdminUserListResponse,
    summary="List and filter user accounts for admin management",
)
def read_admin_users(
    q: str | None = Query(default=None, max_length=120),
    status_filter: Literal["all", "ACTIVE", "LOCKED"] = Query(default="all"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> AdminUserListResponse:
    try:
        return get_admin_users(
            q=q,
            status_filter=status_filter,
            page=page,
            limit=limit,
        )
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể tải danh sách người dùng lúc này.",
        ) from exc


@router.post(
    "/pois",
    response_model=AdminPoiCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new POI with audit log",
)
def create_admin_poi_route(
    payload: AdminPoiCreateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiCreateResponse:
    try:
        return create_admin_poi(admin_user_id=admin.user_id, payload=payload)
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể thêm địa điểm lúc này.",
        ) from exc


@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserStatusPatchResponse,
    summary="Lock or unlock a regular user account with audit log",
)
def update_admin_user_status_route(
    user_id: str,
    payload: AdminUserStatusPatchRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminUserStatusPatchResponse:
    try:
        result = patch_admin_user_status(
            target_user_id=user_id,
            admin_user_id=admin.user_id,
            new_status=payload.status,
        )
    except AdminUserActionForbidden as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể cập nhật trạng thái tài khoản lúc này.",
        ) from exc

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy tài khoản cần cập nhật.",
        )
    return result


@router.delete(
    "/users/{user_id}",
    response_model=AdminUserDeleteResponse,
    summary="Permanently delete a regular user account with audit log",
)
def remove_admin_user(
    user_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminUserDeleteResponse:
    try:
        result = delete_admin_user(
            target_user_id=user_id,
            admin_user_id=admin.user_id,
        )
    except AdminUserActionForbidden as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except AdminServiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Không thể xóa tài khoản lúc này.",
        ) from exc

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy tài khoản cần xóa.",
        )
    return result
