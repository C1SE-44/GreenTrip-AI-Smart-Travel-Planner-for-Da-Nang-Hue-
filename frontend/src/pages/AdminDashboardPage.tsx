import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  Compass,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import PoiImage from '@/components/ui/PoiImage';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import { AppModalShell, AppPillButton, AppSegmentedTrack } from '@/components/ui';
import { normalizeCategory, normalizeCity } from '@/data/pois';
import {
  type AdminOverview,
  type AdminPoiItem,
  type AdminPoiStatusFilter,
  type AdminUserItem,
  type AdminUserStatusFilter,
  createAdminPoi,
  deleteAdminPoi,
  deleteAdminUser,
  getAdminOverview,
  getAdminPois,
  getAdminUsers,
  patchAdminPoi,
  updateAdminUserStatus,
} from '@/services/adminService';
import { clearAuthSession } from '@/services/auth';
import { clearAllPoisCache } from '@/services/poi';
import type { AuthenticatedAdminUser } from '@/types/auth';

const ADMIN_CITY_FILTERS = [
  { value: 'all', label: 'Đà Nẵng & Huế' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
  { value: 'Huế', label: 'Huế' },
] as const satisfies readonly { value: string; label: string }[];

interface AdminDashboardPageProps {
  adminUser: AuthenticatedAdminUser;
}

const ADMIN_POI_CATEGORIES = [
  'Cảnh quan và thiên nhiên',
  'Di tích lịch sử và văn hóa',
  'Tâm linh & Tôn giáo',
  'Ẩm thực và quán ăn',
  'Quán cafe giải khát',
  'Lưu trú và nghỉ dưỡng',
] as const;

interface CreatingPoiState {
  nameInput: string;
  city: 'Đà Nẵng' | 'Huế';
  category: string;
  addressInput: string;
  descriptionInput: string;
  openingHoursInput: string;
  visitMinutesInput: string;
  phoneInput: string;
  websiteInput: string;
  imageUrlInput: string;
  costInput: string;
  greenPercentInput: string;
  latitudeInput: string;
  longitudeInput: string;
  isLocalBusiness: boolean;
  isActive: boolean;
}

interface EditingPoiState {
  poi: AdminPoiItem;
  nameInput: string;
  addressInput: string;
  descriptionInput: string;
  openingHoursInput: string;
  visitMinutesInput: string;
  phoneInput: string;
  websiteInput: string;
  imageUrlInput: string;
  costInput: string;
  greenPercentInput: string;
  isLocalBusiness: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface AuditActionMeta {
  label: string;
  badgeClass: string;
}

function getAuditActionMeta(action: string, changes: Record<string, unknown>): AuditActionMeta {
  const upper = action.toUpperCase();
  if (upper === 'ARCHIVE_POI') {
    return { label: 'Tạm ẩn', badgeClass: 'bg-neutral-200/80 text-neutral-800' };
  }
  if (upper === 'RESTORE_POI') {
    return { label: 'Hiển thị lại', badgeClass: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/70' };
  }
  if (upper === 'CREATE_POI') {
    return { label: 'Thêm mới', badgeClass: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200/70' };
  }
  if (upper === 'DELETE_POI') {
    return { label: 'Xóa địa điểm', badgeClass: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200/70' };
  }
  if (upper === 'LOCK_USER') {
    return { label: 'Khóa tài khoản', badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/70' };
  }
  if (upper === 'UNLOCK_USER') {
    return { label: 'Mở khóa', badgeClass: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/70' };
  }
  if (upper === 'DELETE_USER') {
    return { label: 'Xóa tài khoản', badgeClass: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200/70' };
  }
  const activeDiff = changes['is_active'];
  if (isPlainRecord(activeDiff) && Object.keys(changes).length === 1) {
    return activeDiff['after'] === false
      ? { label: 'Tạm ẩn', badgeClass: 'bg-neutral-200/80 text-neutral-800' }
      : { label: 'Hiển thị lại', badgeClass: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/70' };
  }
  return { label: 'Chỉnh sửa', badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/70' };
}

function formatAuditTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const datePart = parsed.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = parsed.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
}

function formatVndValue(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Chưa rõ';
  return value <= 0 ? 'Miễn phí' : `${Math.round(value).toLocaleString('vi-VN')} ₫`;
}

function formatGreenPercentValue(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const pct = value <= 1 ? Math.round(value * 100) : Math.round(value);
  return `${pct}/100`;
}

function extractAuditChangeTags(changes: Record<string, unknown>): string[] {
  const parts: string[] = [];

  const activeDiff = changes['is_active'];
  if (isPlainRecord(activeDiff) && 'after' in activeDiff) {
    const beforeLabel = activeDiff['before'] === false ? 'Đang ẩn' : 'Đang hiển thị';
    const afterLabel = activeDiff['after'] === false ? 'Tạm ẩn' : 'Đang hiển thị';
    parts.push(`Trạng thái: ${beforeLabel} → ${afterLabel}`);
  }

  const nameVal = changes['name'];
  if (isPlainRecord(nameVal) && typeof nameVal['after'] === 'string') {
    parts.push(`Tên: ${typeof nameVal['before'] === 'string' ? nameVal['before'] : '—'} → ${nameVal['after']}`);
  }

  const addrVal = changes['address'];
  if (isPlainRecord(addrVal) && typeof addrVal['after'] === 'string') {
    parts.push(`Địa chỉ: ${addrVal['after'] || '(Trống)'}`);
  } else if (typeof addrVal === 'string' && addrVal.trim()) {
    parts.push(`Địa chỉ: ${addrVal.trim()}`);
  }

  if (isPlainRecord(changes['description']) && 'after' in changes['description']) {
    parts.push('Đã sửa mô tả chi tiết');
  }

  const hoursVal = changes['opening_hours'];
  if (isPlainRecord(hoursVal) && typeof hoursVal['after'] === 'string') {
    parts.push(`Giờ mở cửa: ${hoursVal['after'] || '(Trống)'}`);
  }

  const minsVal = changes['average_visit_minutes'];
  if (isPlainRecord(minsVal) && typeof minsVal['after'] === 'number') {
    parts.push(`Thời lượng: ${minsVal['after']} phút`);
  }

  if (isPlainRecord(changes['phone_number']) && typeof changes['phone_number']['after'] === 'string') {
    parts.push(`SĐT: ${changes['phone_number']['after'] || '(Trống)'}`);
  }

  if (isPlainRecord(changes['website_url']) && 'after' in changes['website_url']) {
    parts.push('Đã cập nhật website');
  }

  if (isPlainRecord(changes['is_local_business']) && 'after' in changes['is_local_business']) {
    parts.push(changes['is_local_business']['after'] ? 'Đánh dấu cơ sở địa phương' : 'Bỏ dấu cơ sở địa phương');
  }

  if (isPlainRecord(changes['image_url']) && 'after' in changes['image_url']) {
    parts.push('Đã đổi ảnh đại diện');
  }

  const costDiff = changes['estimated_cost'];
  if (isPlainRecord(costDiff) && 'after' in costDiff) {
    parts.push(`Chi phí: ${formatVndValue(costDiff['before'])} → ${formatVndValue(costDiff['after'])}`);
  } else if (typeof costDiff === 'number') {
    parts.push(`Chi phí: ${formatVndValue(costDiff)}`);
  }

  const greenDiff = changes['green_score'];
  if (isPlainRecord(greenDiff) && 'after' in greenDiff) {
    parts.push(`Điểm xanh: ${formatGreenPercentValue(greenDiff['before'])} → ${formatGreenPercentValue(greenDiff['after'])}`);
  } else if (typeof greenDiff === 'number') {
    parts.push(`Điểm xanh: ${formatGreenPercentValue(greenDiff)}`);
  }

  if (parts.length > 0) return parts;
  return ['Đã cập nhật dữ liệu địa điểm'];
}

export default function AdminDashboardPage({ adminUser }: AdminDashboardPageProps) {
  const navigate = useNavigate();
  const [adminSection, setAdminSection] = useState<'pois' | 'users'>('pois');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [pois, setPois] = useState<AdminPoiItem[]>([]);
  const [totalPois, setTotalPois] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<AdminPoiStatusFilter>('all');

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [totalUsers, setTotalUsers] = useState<number>(0);
  const [userPage, setUserPage] = useState<number>(1);
  const [userTotalPages, setUserTotalPages] = useState<number>(1);
  const [userSearchInput, setUserSearchInput] = useState<string>('');
  const [appliedUserSearch, setAppliedUserSearch] = useState<string>('');
  const [userStatusFilter, setUserStatusFilter] = useState<AdminUserStatusFilter>('all');
  const [isLoadingUsers, setIsLoadingUsers] = useState<boolean>(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [deletingPoi, setDeletingPoi] = useState<AdminPoiItem | null>(null);
  const [deletingUser, setDeletingUser] = useState<AdminUserItem | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyPoiId, setBusyPoiId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isToastPaused, setIsToastPaused] = useState<boolean>(false);
  const [editing, setEditing] = useState<EditingPoiState | null>(null);
  const [creating, setCreating] = useState<CreatingPoiState | null>(null);
  const [isCreatingPoi, setIsCreatingPoi] = useState<boolean>(false);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [overviewRes, poiListRes] = await Promise.all([
        getAdminOverview(),
        getAdminPois({
          q: appliedSearch,
          city: cityFilter,
          status_filter: statusFilter,
          page,
          limit: 12,
        }),
      ]);
      setOverview(overviewRes);
      setPois(poiListRes.items);
      setTotalPois(poiListRes.total);
      setTotalPages(Math.max(1, poiListRes.total_pages));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.');
    } finally {
      setIsLoading(false);
    }
  }, [appliedSearch, cityFilter, page, statusFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const loadUsers = useCallback(async () => {
    setIsLoadingUsers(true);
    setErrorMessage(null);
    try {
      const res = await getAdminUsers({
        q: appliedUserSearch,
        status_filter: userStatusFilter,
        page: userPage,
        limit: 15,
      });
      setUsers(res.items);
      setTotalUsers(res.total);
      setUserTotalPages(Math.max(1, res.total_pages));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể tải danh sách người dùng.');
    } finally {
      setIsLoadingUsers(false);
    }
  }, [appliedUserSearch, userPage, userStatusFilter]);

  useEffect(() => {
    if (adminSection === 'users') {
      void loadUsers();
    }
  }, [adminSection, loadUsers]);

  const handleConfirmDeletePoi = async () => {
    if (!deletingPoi) return;
    const target = deletingPoi;
    setBusyPoiId(target.poi_id);
    setErrorMessage(null);
    try {
      const res = await deleteAdminPoi(target.poi_id);
      clearAllPoisCache();
      setDeletingPoi(null);
      showToast(res.message);
      await loadDashboard();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể xóa địa điểm.');
    } finally {
      setBusyPoiId(null);
    }
  };

  const handleToggleUserLock = async (user: AdminUserItem) => {
    const nextStatus = user.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    setBusyUserId(user.user_id);
    setErrorMessage(null);
    try {
      const res = await updateAdminUserStatus(user.user_id, nextStatus);
      showToast(res.message);
      await Promise.all([loadUsers(), loadDashboard()]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái tài khoản.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;
    const target = deletingUser;
    setBusyUserId(target.user_id);
    setErrorMessage(null);
    try {
      const res = await deleteAdminUser(target.user_id);
      setDeletingUser(null);
      showToast(res.message);
      await Promise.all([loadUsers(), loadDashboard()]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể xóa tài khoản người dùng.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUserSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUserPage(1);
    setAppliedUserSearch(userSearchInput.trim());
  };

  useEffect(() => {
    if (!toastMessage || isToastPaused) return;
    const timer = window.setTimeout(() => {
      setToastMessage((prev) => (prev === toastMessage ? null : prev));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage, isToastPaused]);

  const showToast = (message: string) => {
    setIsToastPaused(false);
    setToastMessage(message);
  };

  const handleToggleActive = async (poi: AdminPoiItem) => {
    setBusyPoiId(poi.poi_id);
    setErrorMessage(null);
    try {
      const updated = await patchAdminPoi(poi.poi_id, { is_active: !poi.is_active });
      clearAllPoisCache();
      showToast(`${updated.message} (Mã audit: ${updated.audit_id.slice(0, 8)})`);
      await loadDashboard();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái địa điểm.');
    } finally {
      setBusyPoiId(null);
    }
  };

  const openCreateModal = () => {
    setCreating({
      nameInput: '',
      city: cityFilter === 'Huế' ? 'Huế' : 'Đà Nẵng',
      category: ADMIN_POI_CATEGORIES[0],
      addressInput: '',
      descriptionInput: '',
      openingHoursInput: '07:00 - 21:00',
      visitMinutesInput: '60',
      phoneInput: '',
      websiteInput: '',
      imageUrlInput: '',
      costInput: '0',
      greenPercentInput: '80',
      latitudeInput: '',
      longitudeInput: '',
      isLocalBusiness: false,
      isActive: true,
    });
  };

  const handleCreatePoi = async (e: FormEvent) => {
    e.preventDefault();
    if (!creating) return;

    const cleanName = creating.nameInput.trim();
    if (cleanName.length < 2) {
      setErrorMessage('Tên địa điểm cần có ít nhất 2 ký tự.');
      return;
    }

    const parsedCost = Number(creating.costInput.trim() || '0');
    const parsedGreenPct = Number(creating.greenPercentInput.trim() || '75');
    const parsedMins = Number(creating.visitMinutesInput.trim() || '60');
    if (Number.isNaN(parsedCost) || parsedCost < 0) {
      setErrorMessage('Chi phí ước tính phải là số không âm.');
      return;
    }
    if (Number.isNaN(parsedGreenPct) || parsedGreenPct < 0 || parsedGreenPct > 100) {
      setErrorMessage('Điểm xanh phải nằm trong khoảng 0 đến 100.');
      return;
    }
    if (!Number.isFinite(parsedMins) || parsedMins < 5 || parsedMins > 1440) {
      setErrorMessage('Thời gian tham quan phải từ 5 đến 1440 phút.');
      return;
    }

    const latRaw = creating.latitudeInput.trim();
    const lngRaw = creating.longitudeInput.trim();
    const parsedLat = latRaw ? Number(latRaw) : undefined;
    const parsedLng = lngRaw ? Number(lngRaw) : undefined;
    if ((parsedLat !== undefined && (Number.isNaN(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
        (parsedLng !== undefined && (Number.isNaN(parsedLng) || parsedLng < -180 || parsedLng > 180))) {
      setErrorMessage('Tọa độ vĩ độ/kinh độ không hợp lệ.');
      return;
    }

    setIsCreatingPoi(true);
    setErrorMessage(null);
    try {
      const res = await createAdminPoi({
        name: cleanName,
        city: creating.city,
        category: creating.category,
        address: creating.addressInput.trim() || undefined,
        description: creating.descriptionInput.trim() || undefined,
        opening_hours: creating.openingHoursInput.trim() || undefined,
        average_visit_minutes: Math.round(parsedMins),
        phone_number: creating.phoneInput.trim() || undefined,
        website_url: creating.websiteInput.trim() || undefined,
        image_url: creating.imageUrlInput.trim() || undefined,
        estimated_cost: parsedCost,
        green_score: Number((parsedGreenPct / 100).toFixed(2)),
        latitude: parsedLat,
        longitude: parsedLng,
        is_local_business: creating.isLocalBusiness,
        is_active: creating.isActive,
      });
      clearAllPoisCache();
      setCreating(null);
      showToast(res.message);
      await loadDashboard();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể thêm địa điểm mới.');
    } finally {
      setIsCreatingPoi(false);
    }
  };

  const openEditModal = (poi: AdminPoiItem) => {
    setEditing({
      poi,
      nameInput: poi.name,
      addressInput: poi.address ?? '',
      descriptionInput: poi.description ?? '',
      openingHoursInput: poi.opening_hours ?? '',
      visitMinutesInput: poi.average_visit_minutes !== null ? String(Math.round(poi.average_visit_minutes)) : '60',
      phoneInput: poi.phone_number ?? '',
      websiteInput: poi.website_url ?? '',
      imageUrlInput: poi.image_url ?? '',
      costInput: poi.estimated_cost !== null ? String(Math.round(poi.estimated_cost)) : '0',
      greenPercentInput:
        poi.green_score !== null
          ? String(Math.round(poi.green_score <= 1 ? poi.green_score * 100 : poi.green_score))
          : '80',
      isLocalBusiness: Boolean(poi.is_local_business),
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;

    const cleanName = editing.nameInput.trim();
    const cleanAddress = editing.addressInput.trim();
    const cleanDescription = editing.descriptionInput.trim();
    const cleanOpeningHours = editing.openingHoursInput.trim();
    const cleanPhone = editing.phoneInput.trim();
    const cleanWebsite = editing.websiteInput.trim();
    const cleanImageUrl = editing.imageUrlInput.trim();
    const cost = Number(editing.costInput);
    const greenPercent = Number(editing.greenPercentInput);
    const visitMinutes = Number(editing.visitMinutesInput);
    if (cleanName.length < 2) {
      setErrorMessage('Tên địa điểm phải có ít nhất 2 ký tự.');
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setErrorMessage('Chi phí ước tính phải là số không âm.');
      return;
    }
    if (!Number.isFinite(greenPercent) || greenPercent < 0 || greenPercent > 100) {
      setErrorMessage('Điểm xanh phải nằm trong khoảng 0 đến 100%.');
      return;
    }
    if (!Number.isFinite(visitMinutes) || visitMinutes < 5 || visitMinutes > 1440) {
      setErrorMessage('Thời lượng tham quan phải từ 5 đến 1440 phút.');
      return;
    }

    setBusyPoiId(editing.poi.poi_id);
    setErrorMessage(null);
    try {
      const res = await patchAdminPoi(editing.poi.poi_id, {
        name: cleanName,
        address: cleanAddress,
        description: cleanDescription,
        opening_hours: cleanOpeningHours,
        average_visit_minutes: Math.round(visitMinutes),
        phone_number: cleanPhone,
        website_url: cleanWebsite,
        image_url: cleanImageUrl,
        is_local_business: editing.isLocalBusiness,
        estimated_cost: cost,
        green_score: Math.round(greenPercent) / 100,
      });
      clearAllPoisCache();
      setEditing(null);
      showToast(`${res.message} (Mã audit: ${res.audit_id.slice(0, 8)})`);
      await loadDashboard();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể lưu thay đổi địa điểm.');
    } finally {
      setBusyPoiId(null);
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput);
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      <header className="sticky top-0 z-20 bg-white/86 backdrop-blur-xl ring-1 ring-black/[0.05]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-700 text-white shadow-xs">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-[#1D1D1F]">Quản trị GreenTrip</h1>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  {adminUser.role}
                </span>
              </div>
              <p className="text-xs text-neutral-500">{adminUser.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AppPillButton
              variant="secondary"
              size="md"
              onClick={() => void loadDashboard()}
              icon={<RefreshCw size={14} aria-hidden="true" />}
            >
              Làm mới
            </AppPillButton>
            <Link
              to="/explore"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-neutral-800 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
            >
              <Compass size={14} aria-hidden="true" />
              Trang Khám phá
            </Link>
            <AppPillButton
              variant="secondary"
              size="md"
              onClick={() => {
                clearAuthSession();
                navigate('/login', { replace: true });
              }}
              icon={<LogOut size={14} aria-hidden="true" />}
            >
              Đăng xuất
            </AppPillButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 py-6">
        {toastMessage && (
          <div
            role="status"
            onMouseEnter={() => setIsToastPaused(true)}
            onMouseLeave={() => setIsToastPaused(false)}
            onFocus={() => setIsToastPaused(true)}
            onBlur={() => setIsToastPaused(false)}
            className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200/80"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Đóng thông báo"
              className="h-8 rounded-full px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              Đóng
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200/80"
          >
            <span>{errorMessage}</span>
            <AppPillButton variant="primary" size="sm" onClick={() => void loadDashboard()}>
              Thử lại
            </AppPillButton>
          </div>
        )}

        <section aria-label="Thống kê tổng quan" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-[22px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Tổng địa điểm</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-[#1D1D1F]">
              {overview ? overview.total_pois : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">Đà Nẵng &amp; Huế</p>
          </article>
          <article className="rounded-[22px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Đang hiển thị</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
              {overview ? overview.active_pois : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">Đang tạm ẩn: {overview ? overview.inactive_pois : 0}</p>
          </article>
          <article className="rounded-[22px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Tài khoản hệ thống</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-[#1D1D1F]">
              {overview ? overview.total_users : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">Quản trị viên: {overview ? overview.admin_users : 0}</p>
          </article>
          <article className="rounded-[22px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Lịch trình đã lưu</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-[#1D1D1F]">
              {overview ? overview.total_itineraries : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">Đồng bộ máy chủ</p>
          </article>
        </section>

        <div className="flex items-center justify-between gap-3">
          <AppSegmentedTrack<'pois' | 'users'>
            variant="elevated"
            fullWidth={false}
            size="md"
            ariaLabel="Chọn mục quản trị"
            value={adminSection}
            onChange={setAdminSection}
            options={[
              { id: 'pois', label: overview ? `Địa điểm (${overview.total_pois})` : 'Địa điểm' },
              { id: 'users', label: overview ? `Người dùng (${overview.total_users})` : 'Người dùng' },
            ]}
          />
        </div>

        {adminSection === 'pois' ? (
        <section
          aria-labelledby="admin-poi-heading"
          className="rounded-[24px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)] sm:p-6"
        >
          <div className="flex flex-col gap-4 pb-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 id="admin-poi-heading" className="text-base font-bold text-[#1D1D1F]">
                  Kho Địa điểm ({totalPois})
                </h2>
                <p className="text-xs text-neutral-500">
                  Lọc riêng điểm đang hiển thị hoặc tạm ẩn, chỉnh sửa thông tin chi tiết đồng bộ trực tiếp.
                </p>
              </div>

              <AppSegmentedTrack<AdminPoiStatusFilter>
                variant="elevated"
                fullWidth={false}
                size="sm"
                ariaLabel="Lọc trạng thái địa điểm"
                value={statusFilter}
                onChange={(val) => {
                  setPage(1);
                  setStatusFilter(val);
                }}
                options={[
                  { id: 'all', label: overview ? `Tất cả (${overview.total_pois})` : 'Tất cả' },
                  { id: 'active', label: overview ? `Đang hiển thị (${overview.active_pois})` : 'Đang hiển thị' },
                  { id: 'inactive', label: overview ? `Đang ẩn (${overview.inactive_pois})` : 'Đang ẩn' },
                ]}
              />
            </div>

            <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:min-w-[260px]">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm tên hoặc địa chỉ..."
                  aria-label="Tìm tên địa điểm hoặc địa chỉ"
                  className="h-10 w-full rounded-full border border-transparent bg-[#F3F4F6] pl-10 pr-4 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-300 focus:bg-white focus:outline-none transition"
                />
              </div>

              <select
                aria-label="Lọc theo thành phố"
                value={cityFilter}
                onChange={(e) => {
                  setPage(1);
                  setCityFilter(e.target.value);
                }}
                className="h-10 rounded-full bg-[#F3F4F6] px-4 text-xs font-semibold text-neutral-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
              >
                {ADMIN_CITY_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <AppPillButton type="submit" variant="brand" size="md" className="h-10 px-5">
                Tìm
              </AppPillButton>
              <AppPillButton
                type="button"
                variant="primary"
                size="md"
                onClick={openCreateModal}
                className="h-10 px-4 gap-1.5"
              >
                <Plus size={15} aria-hidden="true" />
                <span>Thêm địa điểm</span>
              </AppPillButton>
            </form>
          </div>

          {isLoading ? (
            <div className="space-y-3 py-6">
              {[0, 1, 2, 3].map((rowIdx) => (
                <div key={rowIdx} className="h-16 animate-pulse rounded-xl bg-neutral-100" />
              ))}
            </div>
          ) : pois.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-neutral-700">Không tìm thấy địa điểm nào khớp bộ lọc.</p>
              <AppPillButton
                variant="secondary"
                size="md"
                className="mt-3"
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setCityFilter('all');
                  setStatusFilter('all');
                  setPage(1);
                }}
              >
                Xóa bộ lọc
              </AppPillButton>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pois.map((poi) => {
                const greenPct =
                  poi.green_score !== null
                    ? Math.round(poi.green_score <= 1 ? poi.green_score * 100 : poi.green_score)
                    : 0;
                const isBusy = busyPoiId === poi.poi_id;
                return (
                  <div
                    key={poi.poi_id}
                    className="flex flex-col gap-3 rounded-2xl bg-[#F5F5F7]/70 px-3.5 py-3 transition hover:bg-[#F5F5F7] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <PoiImage
                        src={poi.image_url || undefined}
                        poiId={poi.poi_id}
                        poiName={poi.name}
                        category={normalizeCategory(poi.category)}
                        city={normalizeCity(poi.city)}
                        alt={poi.name}
                        className="h-14 w-14 shrink-0 rounded-[14px] object-cover bg-neutral-100"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-[#1D1D1F]">{poi.name}</h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              poi.is_active
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-neutral-200 text-neutral-700'
                            }`}
                          >
                            {poi.is_active ? 'Đang hiển thị' : 'Đang ẩn'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          {poi.city} • {poi.category} •{' '}
                          {poi.estimated_cost !== null
                            ? `${Math.round(poi.estimated_cost).toLocaleString('vi-VN')} ₫`
                            : 'Miễn phí'}{' '}
                          • Điểm xanh {greenPct}/100
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <AppPillButton
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => openEditModal(poi)}
                        icon={<Pencil size={13} aria-hidden="true" />}
                      >
                        Chỉnh sửa
                      </AppPillButton>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(poi)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                          poi.is_active
                            ? 'bg-white text-neutral-700 ring-1 ring-black/[0.08] hover:bg-neutral-100 hover:text-neutral-950'
                            : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 hover:bg-emerald-100'
                        }`}
                      >
                        {poi.is_active ? (
                          <EyeOff size={13} aria-hidden="true" />
                        ) : (
                          <Eye size={13} aria-hidden="true" />
                        )}
                        <span>{poi.is_active ? 'Tạm ẩn' : 'Hiển thị lại'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeletingPoi(poi)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-50 px-3 text-xs font-semibold text-rose-700 ring-1 ring-rose-200/80 transition hover:bg-rose-100 hover:text-rose-900 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                        title={`Xóa vĩnh viễn ${poi.name}`}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between pt-3 text-xs text-neutral-600">
              <span>
                Trang {page} / {totalPages}
              </span>
              <div className="flex gap-2">
                <AppPillButton
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Trước
                </AppPillButton>
                <AppPillButton
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Sau
                </AppPillButton>
              </div>
            </div>
          )}
        </section>
        ) : (
        <section
          aria-labelledby="admin-users-heading"
          className="rounded-[24px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)] sm:p-6"
        >
          <div className="flex flex-col gap-4 pb-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 id="admin-users-heading" className="text-base font-bold text-[#1D1D1F]">
                  Quản lý Người dùng ({totalUsers})
                </h2>
                <p className="text-xs text-neutral-500">
                  Khóa tạm thời hoặc xóa tài khoản người dùng; tài khoản quản trị viên được bảo vệ.
                </p>
              </div>

              <AppSegmentedTrack<AdminUserStatusFilter>
                variant="elevated"
                fullWidth={false}
                size="sm"
                ariaLabel="Lọc trạng thái người dùng"
                value={userStatusFilter}
                onChange={(val) => {
                  setUserPage(1);
                  setUserStatusFilter(val);
                }}
                options={[
                  { id: 'all', label: 'Tất cả' },
                  { id: 'ACTIVE', label: 'Hoạt động' },
                  { id: 'LOCKED', label: 'Đã khóa' },
                ]}
              />
            </div>

            <form onSubmit={handleUserSearchSubmit} className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={userSearchInput}
                  onChange={(e) => setUserSearchInput(e.target.value)}
                  placeholder="Tìm theo tên hoặc email người dùng..."
                  aria-label="Tìm người dùng"
                  className="h-9 w-full rounded-full border border-black/[0.08] bg-[#F5F5F7] pl-9 pr-4 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </div>
              <AppPillButton type="submit" variant="primary" size="sm">
                Tìm kiếm
              </AppPillButton>
            </form>
          </div>

          {isLoadingUsers ? (
            <div className="py-12 text-center text-sm text-neutral-500">Đang tải danh sách người dùng…</div>
          ) : users.length === 0 ? (
            <div className="rounded-2xl bg-[#F5F5F7]/70 py-12 text-center text-sm text-neutral-500">
              Không tìm thấy tài khoản nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.05]">
              {users.map((user) => {
                const isProtected = user.role === 'ADMIN' || user.user_id === adminUser.user_id;
                const isLocked = user.status !== 'ACTIVE';
                const isBusy = busyUserId === user.user_id;
                const initial = (user.full_name || user.email || 'U').trim().charAt(0).toUpperCase();
                return (
                  <div
                    key={user.user_id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1D1D1F] text-xs font-bold text-white">
                        {initial}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#1D1D1F]">
                            {user.full_name || 'Chưa đặt tên'}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                              user.role === 'ADMIN'
                                ? 'bg-[#1D1D1F] text-white'
                                : 'bg-neutral-100 text-neutral-700'
                            }`}
                          >
                            {user.role === 'ADMIN' ? 'Admin' : 'Người dùng'}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                              isLocked
                                ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80'
                                : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/70'
                            }`}
                          >
                            {isLocked ? 'Đã khóa' : 'Hoạt động'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-neutral-500">
                          {user.email}
                          {user.created_at ? ` · Tham gia ${formatAuditTimestamp(user.created_at)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isProtected ? (
                        <span className="inline-flex h-8 items-center rounded-full bg-[#F5F5F7] px-3 text-xs font-medium text-neutral-500">
                          {user.user_id === adminUser.user_id ? 'Tài khoản của bạn' : 'Quản trị viên'}
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleUserLock(user)}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                              isLocked
                                ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 hover:bg-amber-100'
                            }`}
                          >
                            {isLocked ? <Unlock size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
                            <span>{isLocked ? 'Mở khóa' : 'Khóa'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeletingUser(user)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-50 px-3 text-xs font-semibold text-rose-700 ring-1 ring-rose-200/80 transition hover:bg-rose-100 hover:text-rose-900 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                            title={`Xóa tài khoản ${user.email}`}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>Xóa</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {userTotalPages > 1 && (
            <div className="mt-4 flex items-center justify-between pt-3 text-xs text-neutral-600">
              <span>
                Trang {userPage} / {userTotalPages}
              </span>
              <div className="flex gap-2">
                <AppPillButton
                  variant="secondary"
                  size="sm"
                  disabled={userPage <= 1}
                  onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                >
                  Trước
                </AppPillButton>
                <AppPillButton
                  variant="secondary"
                  size="sm"
                  disabled={userPage >= userTotalPages}
                  onClick={() => setUserPage((p) => Math.min(userTotalPages, p + 1))}
                >
                  Sau
                </AppPillButton>
              </div>
            </div>
          )}
        </section>
        )}

        <section
          aria-labelledby="admin-audit-heading"
          className="rounded-[24px] bg-white p-5 ring-1 ring-black/[0.045] shadow-[0_6px_20px_rgba(0,0,0,0.03)] sm:p-6"
        >
          <div className="mb-3 flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 id="admin-audit-heading" className="text-base font-bold text-[#1D1D1F]">
              Nhật ký chỉnh sửa gần đây
            </h2>
          </div>

          {!overview || overview.recent_audit_logs.length === 0 ? (
            <p className="text-sm text-neutral-500">Chưa có thao tác chỉnh sửa nào được ghi nhận.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {overview.recent_audit_logs.map((log) => {
                const actionMeta = getAuditActionMeta(log.action, log.changes_json);
                const changeTags = extractAuditChangeTags(log.changes_json);
                const poiTitle = log.target_name || `Địa điểm #${log.target_id.slice(0, 8)}`;
                return (
                  <li key={log.audit_id} className="flex flex-col gap-2 rounded-2xl bg-[#F5F5F7]/70 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${actionMeta.badgeClass}`}>
                          {actionMeta.label}
                        </span>
                        <span className="font-semibold text-[#1D1D1F]">{poiTitle}</span>
                        <span className="text-neutral-400">•</span>
                        <span className="text-neutral-500">{log.admin_email || log.admin_user_id}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {changeTags.map((tag, idx) => (
                          <span
                            key={`${log.audit_id}-${idx}`}
                            className="inline-flex items-center rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 ring-1 ring-black/[0.06]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <time className="shrink-0 text-xs tabular-nums text-neutral-500 sm:pt-0.5">
                      {formatAuditTimestamp(log.created_at)}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      {creating && (
        <AppModalShell
          onClose={() => !isCreatingPoi && setCreating(null)}
          title="Thêm địa điểm mới"
          titleId="admin-create-poi-title"
          subtitle="Địa điểm mới sẽ được lưu vào cơ sở dữ liệu và ghi nhận vào nhật ký kiểm toán."
          maxWidthClass="max-w-xl"
          bodyClassName="max-h-[72vh] overflow-y-auto px-6 py-5"
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <AppPillButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setCreating(null)}
                disabled={isCreatingPoi}
              >
                Hủy
              </AppPillButton>
              <AppPillButton
                type="submit"
                form="admin-create-poi-form"
                variant="primary"
                size="md"
                disabled={isCreatingPoi}
              >
                {isCreatingPoi ? 'Đang thêm...' : 'Thêm địa điểm'}
              </AppPillButton>
            </div>
          }
        >
          <form id="admin-create-poi-form" onSubmit={handleCreatePoi} className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Tên địa điểm *</span>
                <input
                  type="text"
                  required
                  value={creating.nameInput}
                  onChange={(e) => setCreating({ ...creating, nameInput: e.target.value })}
                  placeholder="Ví dụ: Làng chiếu Cẩm Nê"
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Thành phố *</span>
                <select
                  value={creating.city}
                  onChange={(e) => setCreating({ ...creating, city: e.target.value === 'Huế' ? 'Huế' : 'Đà Nẵng' })}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="Đà Nẵng">Đà Nẵng</option>
                  <option value="Huế">Huế</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Danh mục *</span>
                <select
                  value={creating.category}
                  onChange={(e) => setCreating({ ...creating, category: e.target.value })}
                  className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                >
                  {ADMIN_POI_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Địa chỉ</span>
                <input
                  type="text"
                  value={creating.addressInput}
                  onChange={(e) => setCreating({ ...creating, addressInput: e.target.value })}
                  placeholder="Số nhà, đường, quận/huyện..."
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Chi phí (₫)</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={creating.costInput}
                  onChange={(e) => setCreating({ ...creating, costInput: e.target.value })}
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Điểm xanh (0–100)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={creating.greenPercentInput}
                  onChange={(e) => setCreating({ ...creating, greenPercentInput: e.target.value })}
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Thời lượng (phút)</span>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  step={5}
                  value={creating.visitMinutesInput}
                  onChange={(e) => setCreating({ ...creating, visitMinutesInput: e.target.value })}
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Giờ mở cửa</span>
                <input
                  type="text"
                  value={creating.openingHoursInput}
                  onChange={(e) => setCreating({ ...creating, openingHoursInput: e.target.value })}
                  placeholder="07:00 - 21:00"
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Vĩ độ (Latitude, tùy chọn)</span>
                <input
                  type="text"
                  value={creating.latitudeInput}
                  onChange={(e) => setCreating({ ...creating, latitudeInput: e.target.value })}
                  placeholder="16.0544"
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Kinh độ (Longitude, tùy chọn)</span>
                <input
                  type="text"
                  value={creating.longitudeInput}
                  onChange={(e) => setCreating({ ...creating, longitudeInput: e.target.value })}
                  placeholder="108.2022"
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Đường dẫn ảnh (URL)</span>
                <input
                  type="url"
                  value={creating.imageUrlInput}
                  onChange={(e) => setCreating({ ...creating, imageUrlInput: e.target.value })}
                  placeholder="https://..."
                  className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-neutral-700">Mô tả chi tiết</span>
                <textarea
                  rows={3}
                  value={creating.descriptionInput}
                  onChange={(e) => setCreating({ ...creating, descriptionInput: e.target.value })}
                  placeholder="Thông tin nổi bật, trải nghiệm xanh..."
                  className="w-full rounded-xl border border-neutral-200 p-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl bg-[#F5F5F7] px-3.5 py-2.5 text-xs font-medium text-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={creating.isLocalBusiness}
                onChange={(e) => setCreating({ ...creating, isLocalBusiness: e.target.checked })}
                className="h-4 w-4 rounded border-neutral-300 accent-emerald-700 cursor-pointer"
              />
              <span>Cơ sở / hộ kinh doanh địa phương</span>
            </label>
          </form>
        </AppModalShell>
      )}

      {editing && (
        <AppModalShell
          title={`Chỉnh sửa: ${editing.poi.name}`}
          titleId="edit-poi-title"
          subtitle={`${editing.poi.city} • ${editing.poi.category}`}
          maxWidthClass="max-w-2xl"
          onClose={() => setEditing(null)}
          footer={
            <>
              <AppPillButton variant="secondary" size="md" onClick={() => setEditing(null)}>
                Hủy
              </AppPillButton>
              <AppPillButton
                type="submit"
                form="admin-edit-poi-form"
                variant="brand"
                size="md"
                disabled={busyPoiId === editing.poi.poi_id}
              >
                Lưu thay đổi
              </AppPillButton>
            </>
          }
        >
          <form id="admin-edit-poi-form" onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700">
                Tên địa điểm
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={editing.nameInput}
                  onChange={(e) => setEditing({ ...editing, nameInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>

              <label className="block text-xs font-semibold text-neutral-700">
                Địa chỉ
                <input
                  type="text"
                  maxLength={240}
                  placeholder="VD: 123 Bạch Đằng, Hải Châu, Đà Nẵng"
                  value={editing.addressInput}
                  onChange={(e) => setEditing({ ...editing, addressInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-neutral-700">
              Mô tả chi tiết
              <textarea
                rows={3}
                maxLength={2000}
                placeholder="Giới thiệu trải nghiệm, không gian, điểm nổi bật của địa điểm..."
                value={editing.descriptionInput}
                onChange={(e) => setEditing({ ...editing, descriptionInput: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 py-2.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition resize-y"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-neutral-700">
                Chi phí ước tính (VNĐ)
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={editing.costInput}
                  onChange={(e) => setEditing({ ...editing, costInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>

              <label className="block text-xs font-semibold text-neutral-700">
                Điểm xanh (0 – 100%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editing.greenPercentInput}
                  onChange={(e) => setEditing({ ...editing, greenPercentInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>

              <label className="block text-xs font-semibold text-neutral-700">
                Thời lượng tham quan (phút)
                <input
                  type="number"
                  min={5}
                  max={1440}
                  step={5}
                  value={editing.visitMinutesInput}
                  onChange={(e) => setEditing({ ...editing, visitMinutesInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700">
                Giờ mở cửa
                <input
                  type="text"
                  maxLength={240}
                  placeholder="VD: 07:00 - 22:00"
                  value={editing.openingHoursInput}
                  onChange={(e) => setEditing({ ...editing, openingHoursInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>

              <label className="block text-xs font-semibold text-neutral-700">
                Số điện thoại liên hệ
                <input
                  type="text"
                  maxLength={60}
                  placeholder="VD: 0236 3888 999"
                  value={editing.phoneInput}
                  onChange={(e) => setEditing({ ...editing, phoneInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700">
                Website / Trang giới thiệu
                <input
                  type="url"
                  maxLength={500}
                  placeholder="https://..."
                  value={editing.websiteInput}
                  onChange={(e) => setEditing({ ...editing, websiteInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>

              <label className="block text-xs font-semibold text-neutral-700">
                Ảnh đại diện (URL)
                <input
                  type="url"
                  maxLength={500}
                  placeholder="https://..."
                  value={editing.imageUrlInput}
                  onChange={(e) => setEditing({ ...editing, imageUrlInput: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 text-sm font-normal text-neutral-900 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl bg-[#F5F5F7] px-3.5 py-2.5 text-xs font-medium text-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isLocalBusiness}
                onChange={(e) => setEditing({ ...editing, isLocalBusiness: e.target.checked })}
                className="h-4 w-4 rounded border-neutral-300 accent-emerald-700 cursor-pointer"
              />
              <span>Cơ sở / hộ kinh doanh địa phương (ưu tiên trong bộ lọc Du lịch xanh &amp; Địa phương)</span>
            </label>
          </form>
        </AppModalShell>
      )}

      {deletingPoi && (
        <ConfirmDeleteModal
          title={`Xóa địa điểm "${deletingPoi.name}"?`}
          description="Địa điểm sẽ bị xóa vĩnh viễn khỏi cơ sở dữ liệu và lịch sử thao tác sẽ được ghi vào nhật ký kiểm toán. Hành động này không thể hoàn tác."
          confirmLabel="Xóa vĩnh viễn"
          busy={busyPoiId === deletingPoi.poi_id}
          onCancel={() => setDeletingPoi(null)}
          onConfirm={() => void handleConfirmDeletePoi()}
        />
      )}

      {deletingUser && (
        <ConfirmDeleteModal
          title={`Xóa tài khoản ${deletingUser.email}?`}
          description="Tài khoản cùng lịch trình và địa điểm đã lưu của người dùng này sẽ bị xóa vĩnh viễn. Hành động này không thể hoàn tác."
          confirmLabel="Xóa tài khoản"
          busy={busyUserId === deletingUser.user_id}
          onCancel={() => setDeletingUser(null)}
          onConfirm={() => void handleConfirmDeleteUser()}
        />
      )}
    </div>
  );
}
