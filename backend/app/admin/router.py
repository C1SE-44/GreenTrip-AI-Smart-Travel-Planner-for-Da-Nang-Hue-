from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.admin.schemas import (
    AdminOverviewResponse,
    AdminPoiCreateRequest,
    AdminPoiDetail,
    AdminPoiListResponse,
    AdminPoiOptionsResponse,
    AdminPoiMutationResponse,
    AdminPoiUpdateRequest,
    AdminUserDeleteResponse,
    AdminUserListResponse,
)
from app.admin.repository import AdminPoiReferenceError, AdminUserDeletionForbidden
from app.admin.service import (
    AdminServiceUnavailable,
    create_admin_destination,
    delete_admin_user,
    get_admin_destination,
    get_admin_destination_options,
    get_admin_overview,
    get_admin_pois,
    get_admin_users,
    update_admin_destination,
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


@router.get(
    "/users",
    response_model=AdminUserListResponse,
    summary="List basic account details for administrators",
)
def read_admin_users(
    q: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> AdminUserListResponse:
    try:
        return get_admin_users(q=q, page=page, limit=limit)
    except AdminServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail="Không thể tải danh sách tài khoản.") from exc


@router.delete(
    "/users/{user_id}",
    response_model=AdminUserDeleteResponse,
    summary="Permanently delete a regular user account",
)
def delete_admin_user_account(
    user_id: UUID,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminUserDeleteResponse:
    try:
        result = delete_admin_user(target_user_id=str(user_id), admin_user_id=admin.user_id)
    except AdminUserDeletionForbidden as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except AdminServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail="Không thể xóa tài khoản lúc này.") from exc
    if result is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản cần xóa.")
    return result


@router.get(
    "/destination-options",
    response_model=AdminPoiOptionsResponse,
    summary="List available city and POI category values for destination forms",
)
def read_admin_destination_options(
    _admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiOptionsResponse:
    try:
        return get_admin_destination_options()
    except AdminServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail="Không thể tải danh mục điểm đến.") from exc


@router.post(
    "/pois",
    response_model=AdminPoiMutationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a destination with an audit record",
)
def create_admin_poi(
    payload: AdminPoiCreateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiMutationResponse:
    try:
        return create_admin_destination(admin_user_id=admin.user_id, payload=payload)
    except AdminPoiReferenceError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except AdminServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail="Không thể thêm địa điểm lúc này.") from exc


@router.get(
    "/pois/{poi_id}",
    response_model=AdminPoiDetail,
    summary="Read destination details for administration",
)
def read_admin_poi(
    poi_id: UUID,
    _admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiDetail:
    try:
        poi = get_admin_destination(str(poi_id))
    except AdminServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail="Không thể tải chi tiết địa điểm.") from exc
    if poi is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy địa điểm.")
    return poi


@router.patch(
    "/pois/{poi_id}",
    response_model=AdminPoiMutationResponse,
    summary="Update destination fields with an audit record",
)
def update_admin_poi(
    poi_id: UUID,
    payload: AdminPoiUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiMutationResponse:
    try:
        result = update_admin_destination(
            poi_id=str(poi_id),
            admin_user_id=admin.user_id,
            payload=payload,
        )
    except AdminPoiReferenceError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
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
    response_model=AdminPoiMutationResponse,
    summary="Archive a destination without breaking saved places or itineraries",
)
def archive_admin_poi(
    poi_id: UUID,
    admin: AuthenticatedUser = Depends(require_admin),
) -> AdminPoiMutationResponse:
    try:
        result = update_admin_destination(
            poi_id=str(poi_id),
            admin_user_id=admin.user_id,
            payload=AdminPoiUpdateRequest(is_active=False),
            archive=True,
        )
    except AdminServiceUnavailable as exc:
        raise HTTPException(status_code=503, detail="Không thể lưu trữ địa điểm lúc này.") from exc
    if result is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy địa điểm cần lưu trữ.")
    result.message = f"Đã lưu trữ địa điểm '{result.poi.name}'. Dữ liệu favorites và lịch trình được giữ lại."
    return result
