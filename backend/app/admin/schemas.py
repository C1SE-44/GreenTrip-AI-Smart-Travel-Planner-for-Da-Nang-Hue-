from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AdminAuditLogItem(BaseModel):
    audit_id: str
    admin_user_id: str
    admin_email: str | None = None
    action: str
    target_table: str
    target_id: str
    target_name: str | None = None
    changes_json: dict[str, Any] = Field(default_factory=dict)
    created_at: str


class AdminOverviewResponse(BaseModel):
    total_pois: int
    active_pois: int
    inactive_pois: int
    total_users: int
    admin_users: int
    total_itineraries: int
    recent_audit_logs: list[AdminAuditLogItem] = Field(default_factory=list)


class AdminPoiItem(BaseModel):
    poi_id: str
    name: str
    city: str
    category: str
    address: str | None = None
    description: str | None = None
    estimated_cost: float | None = None
    green_score: float | None = None
    average_visit_minutes: int | None = None
    opening_hours: str | None = None
    phone_number: str | None = None
    website_url: str | None = None
    is_local_business: bool | None = None
    is_active: bool
    image_url: str | None = None


class AdminPoiListResponse(BaseModel):
    items: list[AdminPoiItem] = Field(default_factory=list)
    total: int
    page: int
    limit: int
    total_pages: int


class AdminPoiCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=160)
    city: Literal["Đà Nẵng", "Huế", "Da Nang", "Hue"]
    category: str = Field(..., min_length=2, max_length=100)
    address: str | None = Field(default=None, max_length=240)
    description: str | None = Field(default=None, max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)
    opening_hours: str | None = Field(default=None, max_length=240)
    average_visit_minutes: int = Field(default=60, ge=5, le=1440)
    phone_number: str | None = Field(default=None, max_length=60)
    website_url: str | None = Field(default=None, max_length=500)
    is_local_business: bool = False
    is_active: bool = True
    estimated_cost: float = Field(default=0.0, ge=0)
    green_score: float = Field(default=0.75, ge=0.0, le=1.0)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)


class AdminPoiCreateResponse(BaseModel):
    poi: AdminPoiItem
    audit_id: str
    message: str


class AdminPoiPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=160)
    address: str | None = Field(default=None, max_length=240)
    description: str | None = Field(default=None, max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)
    opening_hours: str | None = Field(default=None, max_length=240)
    average_visit_minutes: int | None = Field(default=None, ge=5, le=1440)
    phone_number: str | None = Field(default=None, max_length=60)
    website_url: str | None = Field(default=None, max_length=500)
    is_local_business: bool | None = None
    is_active: bool | None = None
    estimated_cost: float | None = Field(default=None, ge=0)
    green_score: float | None = Field(default=None, ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_non_empty_patch(self) -> "AdminPoiPatchRequest":
        if (
            self.name is None
            and self.address is None
            and self.description is None
            and self.image_url is None
            and self.opening_hours is None
            and self.average_visit_minutes is None
            and self.phone_number is None
            and self.website_url is None
            and self.is_local_business is None
            and self.is_active is None
            and self.estimated_cost is None
            and self.green_score is None
        ):
            raise ValueError("Cần cung cấp ít nhất một trường để cập nhật địa điểm.")
        return self


class AdminPoiPatchResponse(BaseModel):
    poi: AdminPoiItem
    audit_id: str
    message: str


class AdminPoiDeleteResponse(BaseModel):
    poi_id: str
    name: str
    audit_id: str
    message: str


class AdminUserItem(BaseModel):
    user_id: str
    full_name: str
    email: str
    role: str
    status: str
    created_at: str


class AdminUserListResponse(BaseModel):
    items: list[AdminUserItem] = Field(default_factory=list)
    total: int
    page: int
    limit: int
    total_pages: int


class AdminUserStatusPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["ACTIVE", "LOCKED"]


class AdminUserStatusPatchResponse(BaseModel):
    user: AdminUserItem
    audit_id: str
    message: str


class AdminUserDeleteResponse(BaseModel):
    user_id: str
    email: str
    audit_id: str
    message: str
