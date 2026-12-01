import { fetchJson } from '../lib/api';

export type AdminPoiStatusFilter = 'all' | 'active' | 'inactive';

export interface AdminAuditLogItem {
  audit_id: string;
  admin_user_id: string;
  admin_email: string | null;
  action: string;
  target_table: string;
  target_id: string;
  changes_json: Record<string, unknown>;
  created_at: string;
}

export interface AdminOverview {
  total_pois: number;
  active_pois: number;
  inactive_pois: number;
  total_users: number;
  admin_users: number;
  total_itineraries: number;
  recent_audit_logs: AdminAuditLogItem[];
}

export interface AdminPoiItem {
  poi_id: string;
  name: string;
  city: string;
  category: string;
  address: string | null;
  estimated_cost: number | null;
  green_score: number | null;
  is_active: boolean;
  image_url: string | null;
}

export interface AdminUserItem {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
}

export interface AdminUserListResponse {
  items: AdminUserItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface AdminUserDeleteResponse {
  user_id: string;
  message: string;
  avatar_cleanup_pending: boolean;
}

export interface AdminLookupOption {
  id: string;
  name: string;
}

export interface AdminPoiOptions {
  cities: AdminLookupOption[];
  categories: AdminLookupOption[];
}

export interface AdminPoiDetail extends AdminPoiItem {
  city_id: string | null;
  category_id: string | null;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  average_visit_minutes: number;
}

export interface AdminPoiFormPayload {
  name: string;
  city_id: string;
  category_id: string;
  address: string | null;
  description: string | null;
  latitude: number;
  longitude: number;
  average_visit_minutes: number;
  estimated_cost: number | null;
  green_score: number | null;
  image_url: string | null;
  is_active: boolean;
}

export interface AdminPoiMutationResponse {
  poi: AdminPoiDetail;
  audit_id: string;
  message: string;
}

export interface AdminPoiListResponse {
  items: AdminPoiItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface AdminPoiPatchPayload {
  is_active?: boolean;
  estimated_cost?: number;
  green_score?: number;
}

export interface AdminPoiPatchResponse {
  poi: AdminPoiItem;
  audit_id: string;
  message: string;
}

export interface AdminPoiQueryParams {
  q?: string;
  city?: string;
  status_filter?: AdminPoiStatusFilter;
  page?: number;
  limit?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  if (typeof val !== 'string') {
    throw new Error(`Dữ liệu quản trị không hợp lệ: thiếu chuỗi '${key}'.`);
  }
  return val;
}

function readNullableString(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key];
  if (val === undefined || val === null) return null;
  return typeof val === 'string' ? val : String(val);
}

function readInt(obj: Record<string, unknown>, key: string): number {
  const val = obj[key];
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`Dữ liệu quản trị không hợp lệ: thiếu số '${key}'.`);
  }
  return Math.trunc(val);
}

function readNullableNumber(obj: Record<string, unknown>, key: string): number | null {
  const val = obj[key];
  if (val === undefined || val === null) return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return val;
}

function readNumberOrNull(obj: Record<string, unknown>, key: string): number | null {
  return readNullableNumber(obj, key);
}

function parseAdminUser(raw: unknown): AdminUserItem {
  if (!isRecord(raw)) throw new Error('Dữ liệu tài khoản quản trị không hợp lệ.');
  return {
    user_id: readString(raw, 'user_id'),
    full_name: readString(raw, 'full_name'),
    email: readString(raw, 'email'),
    role: readString(raw, 'role'),
    status: readString(raw, 'status'),
    created_at: readString(raw, 'created_at'),
  };
}

function parseAdminLookupOption(raw: unknown): AdminLookupOption {
  if (!isRecord(raw)) throw new Error('Danh mục điểm đến không hợp lệ.');
  return { id: readString(raw, 'id'), name: readString(raw, 'name') };
}

function parseAuditLogItem(raw: unknown): AdminAuditLogItem {
  if (!isRecord(raw)) {
    throw new Error('Dữ liệu nhật ký kiểm toán không hợp lệ.');
  }
  const rawChanges = raw['changes_json'];
  return {
    audit_id: readString(raw, 'audit_id'),
    admin_user_id: readString(raw, 'admin_user_id'),
    admin_email: readNullableString(raw, 'admin_email'),
    action: readString(raw, 'action'),
    target_table: readString(raw, 'target_table'),
    target_id: readString(raw, 'target_id'),
    changes_json: isRecord(rawChanges) ? rawChanges : {},
    created_at: readString(raw, 'created_at'),
  };
}

export function parseAdminOverview(raw: unknown): AdminOverview {
  if (!isRecord(raw)) {
    throw new Error('Phản hồi tổng quan quản trị không hợp lệ.');
  }
  const rawLogs = raw['recent_audit_logs'];
  const logs = Array.isArray(rawLogs) ? rawLogs.map(parseAuditLogItem) : [];
  return {
    total_pois: readInt(raw, 'total_pois'),
    active_pois: readInt(raw, 'active_pois'),
    inactive_pois: readInt(raw, 'inactive_pois'),
    total_users: readInt(raw, 'total_users'),
    admin_users: readInt(raw, 'admin_users'),
    total_itineraries: readInt(raw, 'total_itineraries'),
    recent_audit_logs: logs,
  };
}

export function parseAdminPoiItem(raw: unknown): AdminPoiItem {
  if (!isRecord(raw)) {
    throw new Error('Dữ liệu địa điểm quản trị không hợp lệ.');
  }
  const rawActive = raw['is_active'];
  if (typeof rawActive !== 'boolean') {
    throw new Error("Dữ liệu địa điểm thiếu cờ boolean 'is_active'.");
  }
  return {
    poi_id: readString(raw, 'poi_id'),
    name: readString(raw, 'name'),
    city: readString(raw, 'city'),
    category: readString(raw, 'category'),
    address: readNullableString(raw, 'address'),
    estimated_cost: readNullableNumber(raw, 'estimated_cost'),
    green_score: readNullableNumber(raw, 'green_score'),
    is_active: rawActive,
    image_url: readNullableString(raw, 'image_url'),
  };
}

export function parseAdminPoiDetail(raw: unknown): AdminPoiDetail {
  if (!isRecord(raw)) throw new Error('Chi tiết điểm đến không hợp lệ.');
  return {
    ...parseAdminPoiItem(raw),
    city_id: readNullableString(raw, 'city_id'),
    category_id: readNullableString(raw, 'category_id'),
    description: readNullableString(raw, 'description'),
    latitude: readNumberOrNull(raw, 'latitude'),
    longitude: readNumberOrNull(raw, 'longitude'),
    average_visit_minutes: readInt(raw, 'average_visit_minutes'),
  };
}

export function parseAdminPoiMutation(raw: unknown): AdminPoiMutationResponse {
  if (!isRecord(raw)) throw new Error('Phản hồi lưu điểm đến không hợp lệ.');
  return {
    poi: parseAdminPoiDetail(raw['poi']),
    audit_id: readString(raw, 'audit_id'),
    message: readString(raw, 'message'),
  };
}

export function parseAdminPoiList(raw: unknown): AdminPoiListResponse {
  if (!isRecord(raw) || !Array.isArray(raw['items'])) {
    throw new Error('Danh sách địa điểm quản trị không hợp lệ.');
  }
  return {
    items: raw['items'].map(parseAdminPoiItem),
    total: readInt(raw, 'total'),
    page: readInt(raw, 'page'),
    limit: readInt(raw, 'limit'),
    total_pages: readInt(raw, 'total_pages'),
  };
}

export function parseAdminPoiPatchResponse(raw: unknown): AdminPoiPatchResponse {
  if (!isRecord(raw)) {
    throw new Error('Phản hồi cập nhật địa điểm không hợp lệ.');
  }
  return {
    poi: parseAdminPoiItem(raw['poi']),
    audit_id: readString(raw, 'audit_id'),
    message: readString(raw, 'message'),
  };
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const raw: unknown = await fetchJson<unknown>('/admin/overview');
  return parseAdminOverview(raw);
}

export async function getAdminPois(params: AdminPoiQueryParams = {}): Promise<AdminPoiListResponse> {
  const query = new URLSearchParams();
  if (params.q && params.q.trim()) query.set('q', params.q.trim());
  if (params.city && params.city !== 'all') query.set('city', params.city);
  if (params.status_filter && params.status_filter !== 'all') {
    query.set('status_filter', params.status_filter);
  }
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));

  const qs = query.toString();
  const path = qs ? `/admin/pois?${qs}` : '/admin/pois';
  const raw: unknown = await fetchJson<unknown>(path);
  return parseAdminPoiList(raw);
}

export async function patchAdminPoi(
  poiId: string,
  payload: AdminPoiPatchPayload,
): Promise<AdminPoiPatchResponse> {
  const raw: unknown = await fetchJson<unknown>(`/admin/pois/${encodeURIComponent(poiId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseAdminPoiPatchResponse(raw);
}

export async function getAdminUsers(params: { q?: string; page?: number; limit?: number } = {}): Promise<AdminUserListResponse> {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set('q', params.q.trim());
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  const suffix = query.size ? `?${query.toString()}` : '';
  const raw: unknown = await fetchJson<unknown>(`/admin/users${suffix}`);
  if (!isRecord(raw) || !Array.isArray(raw['items'])) throw new Error('Danh sách tài khoản không hợp lệ.');
  return {
    items: raw['items'].map(parseAdminUser),
    total: readInt(raw, 'total'),
    page: readInt(raw, 'page'),
    limit: readInt(raw, 'limit'),
    total_pages: readInt(raw, 'total_pages'),
  };
}

export async function deleteAdminUser(userId: string): Promise<AdminUserDeleteResponse> {
  const raw: unknown = await fetchJson<unknown>(`/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
  if (!isRecord(raw)) throw new Error('Phản hồi xóa tài khoản không hợp lệ.');
  return {
    user_id: readString(raw, 'user_id'),
    message: readString(raw, 'message'),
    avatar_cleanup_pending: raw['avatar_cleanup_pending'] === true,
  };
}

export async function getAdminPoiOptions(): Promise<AdminPoiOptions> {
  const raw: unknown = await fetchJson<unknown>('/admin/destination-options');
  if (!isRecord(raw) || !Array.isArray(raw['cities']) || !Array.isArray(raw['categories'])) {
    throw new Error('Danh mục điểm đến không hợp lệ.');
  }
  return {
    cities: raw['cities'].map(parseAdminLookupOption),
    categories: raw['categories'].map(parseAdminLookupOption),
  };
}

export async function getAdminPoi(poiId: string): Promise<AdminPoiDetail> {
  const raw: unknown = await fetchJson<unknown>(`/admin/pois/${encodeURIComponent(poiId)}`);
  return parseAdminPoiDetail(raw);
}

export async function createAdminPoi(payload: AdminPoiFormPayload): Promise<AdminPoiMutationResponse> {
  const raw: unknown = await fetchJson<unknown>('/admin/pois', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseAdminPoiMutation(raw);
}

export async function updateAdminPoi(
  poiId: string,
  payload: AdminPoiFormPayload,
): Promise<AdminPoiMutationResponse> {
  const raw: unknown = await fetchJson<unknown>(`/admin/pois/${encodeURIComponent(poiId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseAdminPoiMutation(raw);
}

export async function deleteAdminPoi(poiId: string): Promise<AdminPoiMutationResponse> {
  const raw: unknown = await fetchJson<unknown>(`/admin/pois/${encodeURIComponent(poiId)}`, {
    method: 'DELETE',
  });
  return parseAdminPoiMutation(raw);
}
