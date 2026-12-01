import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ClipboardList,
  Eye,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import AdminPortalHeader from '@/components/admin/AdminPortalHeader';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import PoiImage from '@/components/ui/PoiImage';
import { normalizeCategory, normalizeCity } from '@/data/pois';
import {
  type AdminOverview,
  type AdminPoiDetail,
  type AdminPoiFormPayload,
  type AdminPoiItem,
  type AdminPoiOptions,
  type AdminPoiStatusFilter,
  createAdminPoi,
  deleteAdminPoi,
  getAdminPoi,
  getAdminPoiOptions,
  getAdminOverview,
  getAdminPois,
  patchAdminPoi,
  updateAdminPoi,
} from '@/services/adminService';
import type { AuthenticatedAdminUser } from '@/types/auth';

const ADMIN_STATUS_FILTERS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hiển thị' },
  { value: 'inactive', label: 'Đang tạm ẩn' },
] as const satisfies readonly { value: AdminPoiStatusFilter; label: string }[];

const ADMIN_CITY_FILTERS = [
  { value: 'all', label: 'Đà Nẵng & Huế' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
  { value: 'Huế', label: 'Huế' },
] as const satisfies readonly { value: string; label: string }[];

interface AdminDashboardPageProps {
  adminUser: AuthenticatedAdminUser;
}

interface DestinationFormState {
  name: string;
  city_id: string;
  category_id: string;
  address: string;
  description: string;
  latitude: string;
  longitude: string;
  averageVisitMinutes: string;
  estimated_cost: string;
  greenPercent: string;
  image_url: string;
  is_active: boolean;
}

type DestinationModalMode = 'create' | 'view' | 'edit';

interface DestinationModalState {
  mode: DestinationModalMode;
  poi: AdminPoiDetail | null;
  form: DestinationFormState;
}

const EMPTY_DESTINATION_FORM: DestinationFormState = {
  name: '', city_id: '', category_id: '', address: '', description: '',
  latitude: '', longitude: '', averageVisitMinutes: '90', estimated_cost: '', greenPercent: '85', image_url: '', is_active: true,
};

function formFromPoi(poi: AdminPoiDetail): DestinationFormState {
  return {
    name: poi.name,
    city_id: poi.city_id ?? '',
    category_id: poi.category_id ?? '',
    address: poi.address ?? '',
    description: poi.description ?? '',
    latitude: poi.latitude === null ? '' : String(poi.latitude),
    longitude: poi.longitude === null ? '' : String(poi.longitude),
    averageVisitMinutes: String(poi.average_visit_minutes),
    estimated_cost: poi.estimated_cost === null ? '' : String(poi.estimated_cost),
    greenPercent: poi.green_score === null ? '85' : String(Math.round((poi.green_score <= 1 ? poi.green_score : poi.green_score / 100) * 100)),
    image_url: poi.image_url ?? '',
    is_active: poi.is_active,
  };
}

export default function AdminDashboardPage({ adminUser }: AdminDashboardPageProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [pois, setPois] = useState<AdminPoiItem[]>([]);
  const [totalPois, setTotalPois] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<AdminPoiStatusFilter>('all');

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyPoiId, setBusyPoiId] = useState<string | null>(null);
  const [savingDestination, setSavingDestination] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [destinationOptions, setDestinationOptions] = useState<AdminPoiOptions>({ cities: [], categories: [] });
  const [destinationModal, setDestinationModal] = useState<DestinationModalState | null>(null);
  const [loadingDestination, setLoadingDestination] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminPoiItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingPoi, setDeletingPoi] = useState<boolean>(false);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [overviewRes, poiListRes, optionsRes] = await Promise.all([
        getAdminOverview(),
        getAdminPois({
          q: appliedSearch,
          city: cityFilter,
          status_filter: statusFilter,
          page,
          limit: 12,
        }),
        getAdminPoiOptions(),
      ]);
      setOverview(overviewRes);
      setPois(poiListRes.items);
      setTotalPois(poiListRes.total);
      setTotalPages(Math.max(1, poiListRes.total_pages));
      setDestinationOptions(optionsRes);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.');
    } finally {
      setIsLoading(false);
    }
  }, [appliedSearch, cityFilter, page, statusFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const showToast = (message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  const handleRestoreDestination = async (poi: AdminPoiItem) => {
    setBusyPoiId(poi.poi_id);
    setErrorMessage(null);
    try {
      const updated = await patchAdminPoi(poi.poi_id, { is_active: true });
      showToast(`${updated.message} (Mã audit: ${updated.audit_id.slice(0, 8)})`);
      await loadDashboard();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể khôi phục địa điểm.');
    } finally {
      setBusyPoiId(null);
    }
  };

  const openCreateModal = () => {
    setFormError(null);
    setDestinationModal({ mode: 'create', poi: null, form: { ...EMPTY_DESTINATION_FORM } });
  };

  const openDestinationModal = async (poi: AdminPoiItem, mode: 'view' | 'edit') => {
    setFormError(null);
    setLoadingDestination(true);
    try {
      const detail = await getAdminPoi(poi.poi_id);
      setDestinationModal({ mode, poi: detail, form: formFromPoi(detail) });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể tải chi tiết địa điểm.');
    } finally {
      setLoadingDestination(false);
    }
  };

  const handleSaveDestination = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!destinationModal || destinationModal.mode === 'view') return;
    const { form, mode, poi } = destinationModal;
    const latitude = form.latitude.trim() ? Number(form.latitude) : null;
    const longitude = form.longitude.trim() ? Number(form.longitude) : null;
    const averageVisitMinutes = Number(form.averageVisitMinutes.trim());
    const cost = form.estimated_cost.trim() ? Number(form.estimated_cost) : null;
    const greenPercent = form.greenPercent.trim() ? Number(form.greenPercent) : null;
    if (latitude === null || longitude === null) {
      setFormError('Vui lòng nhập cả vĩ độ và kinh độ để lưu vị trí điểm đến.');
      return;
    }
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setFormError('Tọa độ cần là số hợp lệ.');
      return;
    }
    if (!Number.isInteger(averageVisitMinutes) || averageVisitMinutes < 1 || averageVisitMinutes > 1440) {
      setFormError('Thời lượng tham quan cần là số nguyên từ 1 đến 1440 phút.');
      return;
    }
    if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
      setFormError('Chi phí ước tính cần là số không âm.');
      return;
    }
    if (greenPercent !== null && (!Number.isFinite(greenPercent) || greenPercent < 0 || greenPercent > 100)) {
      setFormError('Điểm xanh cần nằm trong khoảng 0 đến 100%.');
      return;
    }
    const payload: AdminPoiFormPayload = {
      name: form.name.trim(),
      city_id: form.city_id,
      category_id: form.category_id,
      address: form.address.trim() || null,
      description: form.description.trim() || null,
      latitude,
      longitude,
      average_visit_minutes: averageVisitMinutes,
      estimated_cost: cost,
      green_score: greenPercent === null ? null : greenPercent / 100,
      image_url: form.image_url.trim() || null,
      is_active: form.is_active,
    };
    setSavingDestination(true);
    setFormError(null);
    try {
      const res = mode === 'create'
        ? await createAdminPoi(payload)
        : await updateAdminPoi(poi!.poi_id, payload);
      setDestinationModal(null);
      showToast(`${res.message} (Mã audit: ${res.audit_id.slice(0, 8)})`);
      await loadDashboard();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu thay đổi địa điểm.');
    } finally {
      setSavingDestination(false);
    }
  };

  const handleDeleteDestination = async () => {
    if (!deleteTarget) return;
    setDeletingPoi(true);
    setDeleteError(null);
    try {
      const result = await deleteAdminPoi(deleteTarget.poi_id);
      setDeleteTarget(null);
      showToast(`${result.message} (Mã audit: ${result.audit_id.slice(0, 8)})`);
      await loadDashboard();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Không thể lưu trữ địa điểm.');
    } finally {
      setDeletingPoi(false);
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput);
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <AdminPortalHeader
        adminUser={adminUser}
        activePage="destinations"
        onRefresh={() => void loadDashboard()}
        refreshing={isLoading}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {toastMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>{toastMessage}</span>
          </div>
        )}

        {loadingDestination ? (
          <p role="status" className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-700">Đang tải chi tiết điểm đến…</p>
        ) : null}

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="min-h-[36px] rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
            >
              Thử lại
            </button>
          </div>
        )}

        <section aria-label="Thống kê tổng quan" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Tổng địa điểm</p>
            <p className="mt-2 text-2xl font-bold text-neutral-900">
              {overview ? overview.total_pois : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-600">Đà Nẵng & Huế trên Supabase</p>
          </article>
          <article className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Đang hiển thị</p>
            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {overview ? overview.active_pois : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-600">Đang tạm ẩn: {overview ? overview.inactive_pois : 0}</p>
          </article>
          <article className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Tài khoản hệ thống</p>
            <p className="mt-2 text-2xl font-bold text-neutral-900">
              {overview ? overview.total_users : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-600">Quản trị viên (ADMIN): {overview ? overview.admin_users : 0}</p>
          </article>
          <article className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Lịch trình đã lưu</p>
            <p className="mt-2 text-2xl font-bold text-neutral-900">
              {overview ? overview.total_itineraries : '—'}
            </p>
            <p className="mt-1 text-xs text-neutral-600">Đồng bộ bảng itineraries</p>
          </article>
        </section>

        <section
          aria-labelledby="admin-poi-heading"
          className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-6"
        >
          <div className="flex flex-col gap-4 border-b border-neutral-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 id="admin-poi-heading" className="text-base font-bold text-neutral-900">
                Điểm đến ({totalPois})
              </h2>
              <p className="text-xs text-neutral-600">
                Thêm, xem, chỉnh sửa hoặc lưu trữ điểm đến. Mọi thay đổi được ghi audit cùng transaction.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCreateModal}
                disabled={!destinationOptions.cities.length || !destinationOptions.categories.length}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm điểm đến
              </button>
              <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:min-w-[220px]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm tên địa điểm hoặc địa chỉ..."
                  aria-label="Tìm tên địa điểm hoặc địa chỉ"
                  className="min-h-[40px] w-full rounded-xl border border-neutral-300 bg-white pl-9 pr-3 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <select
                aria-label="Lọc theo thành phố"
                value={cityFilter}
                onChange={(e) => {
                  setPage(1);
                  setCityFilter(e.target.value);
                }}
                className="min-h-[40px] rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-900"
              >
                {ADMIN_CITY_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo trạng thái hiển thị"
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'all' || val === 'active' || val === 'inactive') {
                    setPage(1);
                    setStatusFilter(val);
                  }
                }}
                className="min-h-[40px] rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-900"
              >
                {ADMIN_STATUS_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                Tìm
              </button>
              </form>
            </div>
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
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setCityFilter('all');
                  setStatusFilter('all');
                  setPage(1);
                }}
                className="mt-3 min-h-[40px] rounded-xl border border-neutral-300 px-4 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
              >
                Xóa bộ lọc
              </button>
            </div>
          ) : (
            <div className="divide-y divide-neutral-200">
              {pois.map((poi) => {
                const greenPct =
                  poi.green_score !== null
                    ? Math.round(poi.green_score <= 1 ? poi.green_score * 100 : poi.green_score)
                    : 0;
                const isBusy = busyPoiId === poi.poi_id;
                return (
                  <div
                    key={poi.poi_id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <PoiImage
                        src={poi.image_url || undefined}
                        poiId={poi.poi_id}
                        poiName={poi.name}
                        category={normalizeCategory(poi.category)}
                        city={normalizeCity(poi.city)}
                        alt={poi.name}
                        className="h-14 w-16 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-neutral-900">{poi.name}</h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              poi.is_active
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-neutral-200 text-neutral-700'
                            }`}
                          >
                            {poi.is_active ? 'Đang hiển thị' : 'Đang ẩn'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-600">
                          {poi.city} • {poi.category} • Giá ~{' '}
                          {poi.estimated_cost !== null
                            ? `${Math.round(poi.estimated_cost).toLocaleString('vi-VN')} ₫`
                            : 'Miễn phí'}{' '}
                          • Điểm xanh {greenPct}/100
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || loadingDestination}
                        onClick={() => void openDestinationModal(poi, 'view')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Xem
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || loadingDestination}
                        onClick={() => void openDestinationModal(poi, 'edit')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Chỉnh sửa
                      </button>
                      {poi.is_active ? (
                        <button
                          type="button"
                          disabled={isBusy || deletingPoi}
                          onClick={() => { setDeleteError(null); setDeleteTarget(poi); }}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          Archive
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestoreDestination(poi)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-4 text-xs text-neutral-600">
              <span>
                Trang {page} / {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[36px] rounded-lg border border-neutral-300 px-3 font-medium text-neutral-800 disabled:opacity-40"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[36px] rounded-lg border border-neutral-300 px-3 font-medium text-neutral-800 disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </section>

        <section
          aria-labelledby="admin-audit-heading"
          className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-6"
        >
          <div className="mb-3 flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 id="admin-audit-heading" className="text-base font-bold text-neutral-900">
              Nhật ký Kiểm toán Gần đây (`admin_audit_logs`)
            </h2>
          </div>

          {!overview || overview.recent_audit_logs.length === 0 ? (
            <p className="text-sm text-neutral-600">Chưa có thao tác chỉnh sửa nào được ghi nhận.</p>
          ) : (
            <ul className="divide-y divide-neutral-200 text-xs">
              {overview.recent_audit_logs.map((log) => (
                <li key={log.audit_id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="font-semibold text-neutral-900">{log.action}</span>{' '}
                    <span className="text-neutral-600">
                      bởi {log.admin_email || log.admin_user_id} • {log.target_table} ({log.target_id.slice(0, 8)}...)
                    </span>
                    <p className="mt-0.5 font-mono text-xs text-neutral-600">
                      {JSON.stringify(log.changes_json)}
                    </p>
                  </div>
                  <time className="shrink-0 text-neutral-600">{log.created_at}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {destinationModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 px-4 py-6"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !savingDestination) setDestinationModal(null); }}
        >
          <form
            onSubmit={handleSaveDestination}
            role="dialog"
            aria-modal="true"
            aria-labelledby="destination-modal-title"
            className="my-auto max-h-[calc(100vh-3rem)] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="destination-modal-title" className="text-lg font-bold text-neutral-900">
                  {destinationModal.mode === 'create' ? 'Thêm điểm đến' : destinationModal.mode === 'view' ? 'Chi tiết điểm đến' : `Chỉnh sửa: ${destinationModal.poi?.name ?? ''}`}
                </h2>
                {destinationModal.mode === 'view' ? <p className="mt-1 text-sm text-neutral-600">Thông tin theo dữ liệu điểm đến hiện tại.</p> : null}
              </div>
              <button type="button" onClick={() => setDestinationModal(null)} disabled={savingDestination} aria-label="Đóng" className="min-h-[40px] rounded-lg px-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50">Đóng</button>
            </div>

            {formError ? <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{formError}</p> : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-neutral-800 sm:col-span-2">
                Tên điểm đến <span aria-hidden="true">*</span>
                <input required maxLength={255} value={destinationModal.form.name} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, name: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Thành phố <span aria-hidden="true">*</span>
                <select required value={destinationModal.form.city_id} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, city_id: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm disabled:bg-neutral-50">
                  <option value="" disabled>Chọn thành phố</option>
                  {destinationOptions.cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Danh mục <span aria-hidden="true">*</span>
                <select required value={destinationModal.form.category_id} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, category_id: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm disabled:bg-neutral-50">
                  <option value="" disabled>Chọn danh mục</option>
                  {destinationOptions.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-neutral-800 sm:col-span-2">
                Địa chỉ
                <input maxLength={1000} value={destinationModal.form.address} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, address: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800 sm:col-span-2">
                Mô tả
                <textarea rows={3} maxLength={10000} value={destinationModal.form.description} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, description: event.target.value } } : current)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Vĩ độ
                <input required type="number" min={-90} max={90} step="0.00000001" value={destinationModal.form.latitude} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, latitude: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Kinh độ
                <input required type="number" min={-180} max={180} step="0.00000001" value={destinationModal.form.longitude} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, longitude: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Thời lượng tham quan (phút) <span aria-hidden="true">*</span>
                <input required type="number" min={1} max={1440} step={1} value={destinationModal.form.averageVisitMinutes} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, averageVisitMinutes: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Chi phí ước tính (VNĐ)
                <input type="number" min={0} step={1000} value={destinationModal.form.estimated_cost} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, estimated_cost: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800">
                Điểm xanh (0–100%)
                <input type="number" min={0} max={100} step={1} value={destinationModal.form.greenPercent} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, greenPercent: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="block text-sm font-medium text-neutral-800 sm:col-span-2">
                URL ảnh
                <input type="url" maxLength={2000} value={destinationModal.form.image_url} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, image_url: event.target.value } } : current)} className="mt-1 min-h-[44px] w-full rounded-xl border border-neutral-300 px-3 text-sm disabled:bg-neutral-50" />
              </label>
              <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-neutral-800 sm:col-span-2">
                <input type="checkbox" checked={destinationModal.form.is_active} disabled={destinationModal.mode === 'view' || savingDestination} onChange={(event) => setDestinationModal((current) => current ? { ...current, form: { ...current.form, is_active: event.target.checked } } : current)} className="h-4 w-4 accent-emerald-700" />
                Hiển thị công khai
              </label>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-neutral-200 pt-4">
              {destinationModal.mode === 'view' ? (
                <button type="button" onClick={() => setDestinationModal((current) => current ? { ...current, mode: 'edit' } : current)} className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Chỉnh sửa</button>
              ) : (
                <>
                  <button type="button" onClick={() => setDestinationModal(null)} disabled={savingDestination} className="min-h-[44px] rounded-xl border border-neutral-300 px-4 text-sm font-medium text-neutral-800 disabled:opacity-50">Hủy</button>
                  <button type="submit" disabled={savingDestination} className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{savingDestination ? 'Đang lưu…' : destinationModal.mode === 'create' ? 'Thêm điểm đến' : 'Lưu thay đổi'}</button>
                </>
              )}
            </div>
          </form>
        </div>
      ) : null}

      {deleteTarget ? (
        <ConfirmDeleteModal
          title="Lưu trữ điểm đến?"
          description={`Bạn sắp lưu trữ “${deleteTarget.name}”. Điểm đến sẽ bị ẩn khỏi danh sách công khai; mục yêu thích và lịch trình đã lưu vẫn giữ liên kết.`}
          confirmLabel="Archive"
          confirmingLabel="Đang lưu trữ…"
          role="alertdialog"
          busy={deletingPoi}
          error={deleteError}
          onCancel={() => { if (!deletingPoi) setDeleteTarget(null); }}
          onConfirm={handleDeleteDestination}
        />
      ) : null}
    </div>
  );
}
