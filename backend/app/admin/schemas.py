from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator


class AdminAuditLogItem(BaseModel):
    audit_id: str
    admin_user_id: str
    admin_email: str | None = None
    action: str
    target_table: str
    target_id: str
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
    estimated_cost: float | None = None
    green_score: float | None = None
    is_active: bool
    image_url: str | None = None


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


class AdminUserDeleteResponse(BaseModel):
    user_id: str
    message: str
    avatar_cleanup_pending: bool = False


class AdminLookupOption(BaseModel):
    id: str
    name: str


class AdminPoiOptionsResponse(BaseModel):
    cities: list[AdminLookupOption] = Field(default_factory=list)
    categories: list[AdminLookupOption] = Field(default_factory=list)


class AdminPoiDetail(AdminPoiItem):
    city_id: str | None = None
    category_id: str | None = None
    description: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    average_visit_minutes: int


class AdminPoiMutationResponse(BaseModel):
    poi: AdminPoiDetail
    audit_id: str
    message: str


class AdminPoiCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=255)
    city_id: UUID
    category_id: UUID
    address: str | None = Field(default=None, max_length=1000)
    description: str | None = Field(default=None, max_length=10000)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    average_visit_minutes: int = Field(default=90, ge=1, le=1440)
    estimated_cost: float | None = Field(default=None, ge=0)
    green_score: float | None = Field(default=0.85, ge=0, le=1)
    image_url: str | None = Field(default=None, max_length=2000)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Tên điểm đến không được để trống.")
        return value

class AdminPoiUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=255)
    city_id: UUID | None = None
    category_id: UUID | None = None
    address: str | None = Field(default=None, max_length=1000)
    description: str | None = Field(default=None, max_length=10000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    average_visit_minutes: int | None = Field(default=None, ge=1, le=1440)
    estimated_cost: float | None = Field(default=None, ge=0)
    green_score: float | None = Field(default=None, ge=0, le=1)
    image_url: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None

    @model_validator(mode="after")
    def validate_update(self) -> "AdminPoiUpdateRequest":
        if not self.model_fields_set:
            raise ValueError("Cần cung cấp ít nhất một trường để cập nhật.")
        for field_name in ("name", "city_id", "category_id", "average_visit_minutes"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Trường {field_name} không được để trống.")
        if ("latitude" in self.model_fields_set) != ("longitude" in self.model_fields_set):
            raise ValueError("Cần cập nhật đồng thời vĩ độ và kinh độ.")
        if self.latitude is not None and self.longitude is None:
            raise ValueError("Cần nhập đồng thời vĩ độ và kinh độ.")
        if self.longitude is not None and self.latitude is None:
            raise ValueError("Cần nhập đồng thời vĩ độ và kinh độ.")
        if "latitude" in self.model_fields_set and self.latitude is None:
            raise ValueError("Không thể xóa tọa độ đã lưu; hãy nhập cả vĩ độ và kinh độ.")
        if "longitude" in self.model_fields_set and self.longitude is None:
            raise ValueError("Không thể xóa tọa độ đã lưu; hãy nhập cả vĩ độ và kinh độ.")
        return self


class AdminPoiListResponse(BaseModel):
    items: list[AdminPoiItem] = Field(default_factory=list)
    total: int
    page: int
    limit: int
    total_pages: int


class AdminPoiPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: bool | None = None
    estimated_cost: float | None = Field(default=None, ge=0)
    green_score: float | None = Field(default=None, ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_non_empty_patch(self) -> "AdminPoiPatchRequest":
        if self.is_active is None and self.estimated_cost is None and self.green_score is None:
            raise ValueError("Cần cung cấp ít nhất một trường để cập nhật (is_active, estimated_cost hoặc green_score).")
        return self


class AdminPoiPatchResponse(BaseModel):
    poi: AdminPoiItem
    audit_id: str
    message: str
