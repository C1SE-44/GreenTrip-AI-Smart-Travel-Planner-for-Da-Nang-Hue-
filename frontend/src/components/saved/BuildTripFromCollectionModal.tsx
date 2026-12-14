import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, Coffee, Compass, Leaf, Loader2, MapPin, Scale, Utensils, Zap } from 'lucide-react';
import { evaluateLocalAuthentic, normalizePoi, type Poi } from '@/data/pois';
import { AppModalShell, AppPillButton } from '@/components/ui';
import { useSavedPlaces } from '@/context/SavedPlacesContext';
import { getCollectionPlaces, type SavedPlaceCollection } from '@/services/savedPlaces';
import type { TripItinerary } from '@/services/itineraryService';
import { evaluateCentralVietnamAdvisories } from '@/utils/centralVietnamAdvisories';
import {
  applyOptionalMealGapsToPlan,
  buildItineraryFromSavedCollection,
  recommendDaysForSavedPois,
  type CollectionTripPacing,
} from '@/utils/savedCollectionScheduler';
import CentralVietnamAdvisoryBanner from '@/components/planner/CentralVietnamAdvisoryBanner';

export interface BuildTripFromCollectionResultPayload {
  title: string;
  destination: string;
  startDate: string;
  daysCount: number;
  peopleCount: number;
  hasExplicitWhen?: boolean;
  hasExplicitWho?: boolean;
  pacing: CollectionTripPacing;
  savedPoiIds: string[];
  itinerary: TripItinerary;
}

export interface BuildTripFromCollectionModalProps {
  isOpen: boolean;
  allPois: Poi[];
  initialCollectionId?: string | null;
  initialCollectionName?: string | null;
  initialCollectionPois?: Poi[] | null;
  onClose: () => void;
  onNavigateToExplore?: () => void;
  onConfirmBuild: (payload: BuildTripFromCollectionResultPayload) => Promise<void> | void;
}

function getVietnamTodayIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function BuildTripFromCollectionModal({
  isOpen,
  allPois,
  initialCollectionId = null,
  initialCollectionName = null,
  initialCollectionPois = null,
  onClose,
  onNavigateToExplore,
  onConfirmBuild,
}: BuildTripFromCollectionModalProps) {
  const { collections } = useSavedPlaces();

  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(
    initialCollectionId || collections[0]?.collection_id || ''
  );
  const [collectionPois, setCollectionPois] = useState<Poi[]>(initialCollectionPois ?? []);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState<string>('');
  const [daysCount, setDaysCount] = useState(2);
  const [daysTouched, setDaysTouched] = useState(false);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [pacing, setPacing] = useState<CollectionTripPacing>('Balanced');
  const [includeRestBreaks, setIncludeRestBreaks] = useState(true);
  const [preferLocalAuthentic, setPreferLocalAuthentic] = useState(true);
  const [acceptedGapIds, setAcceptedGapIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const initialized = useRef(false);
  const submission = useRef({ busy: false, tripId: '' });

  const activeCollection: SavedPlaceCollection | undefined = useMemo(
    () => collections.find((c) => c.collection_id === selectedCollectionId),
    [collections, selectedCollectionId]
  );

  const collectionName =
    activeCollection?.name || initialCollectionName || 'Bộ sưu tập đã lưu';

  useEffect(() => {
    if (!isOpen) { initialized.current = false; return; }
    if (initialized.current) return;
    if (!initialCollectionId && collections.length === 0 && !initialCollectionPois?.length) return;
    initialized.current = true;
    submission.current = { busy: false, tripId: '' };
    const defaultId = initialCollectionId || collections[0]?.collection_id || '';
    setSelectedCollectionId(defaultId);
    setStartDate('');
    setPeopleCount(null);
    setDaysTouched(false);
    setAcceptedGapIds([]);
    setLoadError(null);
    setTitle('');
    if (initialCollectionPois && initialCollectionPois.length > 0 && initialCollectionId === defaultId) {
      setCollectionPois(initialCollectionPois);
      const recDays = recommendDaysForSavedPois(initialCollectionPois);
      setDaysCount(recDays);
    }
  }, [isOpen, initialCollectionId, initialCollectionName, initialCollectionPois, collections, activeCollection?.name]);

  useEffect(() => {
    if (!isOpen) return;
    if (!selectedCollectionId) {
      setCollectionPois([]);
      return;
    }
    if (
      initialCollectionPois &&
      initialCollectionPois.length > 0 &&
      selectedCollectionId === initialCollectionId &&
      reloadKey === 0
    ) {
      setCollectionPois(initialCollectionPois);
      return;
    }

    let active = true;
    setCollectionPois([]);
    setLoadingPlaces(true);
    setLoadError(null);
    getCollectionPlaces(selectedCollectionId)
      .then((res) => {
        if (!active) return;
        const normalized = (res.items ?? [])
          .map((item) => normalizePoi(item, true))
          .filter((p): p is Poi => p !== null);
        setCollectionPois(normalized);
        if (!daysTouched) {
          setDaysCount(recommendDaysForSavedPois(normalized));
        }
      })
      .catch(() => {
        if (active) setLoadError('Chưa tải được danh sách địa điểm trong bộ sưu tập.');
      })
      .finally(() => {
        if (active) setLoadingPlaces(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, selectedCollectionId, initialCollectionId, initialCollectionPois, reloadKey, daysTouched]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const builtPreview = useMemo(
    () =>
      buildItineraryFromSavedCollection({
        collectionName,
        savedPois: collectionPois,
        allPois,
        daysCount,
        startDate,
        pacing,
        includeRestBreaks,
        preferLocalAuthentic,
      }),
    [
      collectionName,
      collectionPois,
      allPois,
      daysCount,
      startDate,
      pacing,
      includeRestBreaks,
      preferLocalAuthentic,
    ]
  );

  const advisories = useMemo(
    () =>
      evaluateCentralVietnamAdvisories(
        {
          destination: builtPreview.destinationSummary,
          startDate,
          daysCount,
        },
        builtPreview.itinerary,
        allPois
      ),
    [builtPreview, startDate, daysCount, allPois]
  );

  if (!isOpen) return null;

  const effectiveTitle =
    title.trim() || `Hành trình từ “${collectionName}”`;

  const toggleGapSuggestion = (id: string) => {
    setAcceptedGapIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = async () => {
    if (collectionPois.length === 0 || submitting || submission.current.busy) return;
    submission.current.busy = true;
    submission.current.tripId ||= `trip-col-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
    setSubmitting(true);
    setLoadError(null);
    try {
      const accepted = builtPreview.optionalMealGapSuggestions.filter((sug) =>
        acceptedGapIds.includes(sug.suggestionId)
      );
      const finalPlan = applyOptionalMealGapsToPlan(
        { ...builtPreview.itinerary, trip_id: submission.current.tripId, title: effectiveTitle },
        accepted
      );
      const savedPoiIds = Array.from(
        new Set([
          ...collectionPois.map((p) => p.id),
          ...accepted.map((a) => a.poi.id),
        ])
      );
      await onConfirmBuild({
        title: effectiveTitle,
        destination: builtPreview.destinationSummary,
        startDate,
        daysCount,
        peopleCount: peopleCount ?? 2,
        hasExplicitWhen: Boolean(startDate),
        hasExplicitWho: peopleCount !== null,
        pacing,
        savedPoiIds,
        itinerary: finalPlan,
      });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Chưa tạo được chuyến đi. Vui lòng thử lại.');
    } finally {
      submission.current.busy = false;
      setSubmitting(false);
    }
  };

  return (
    <AppModalShell
      title="Sắp xếp đúng các địa điểm bạn đã thích"
      titleId="build-from-collection-title"
      eyebrow="Xếp lịch từ Kho đã lưu"
      subtitle="Không tự bịa điểm tham quan ngoài bộ sưu tập · Tự gom cụm theo thành phố & quãng đường ngắn nhất"
      maxWidthClass="max-w-[700px]"
      closeLabel="Đóng hộp thoại xếp lịch từ bộ sưu tập"
      onClose={onClose}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <AppPillButton
            variant="secondary"
            size="md"
            onClick={onClose}
            className="min-h-[42px] px-4"
          >
            Hủy
          </AppPillButton>
          <AppPillButton
            variant="brand"
            size="md"
            disabled={submitting || loadingPlaces || collectionPois.length === 0}
            onClick={() => void handleConfirm()}
            className="min-h-[42px] px-5 font-bold"
            icon={submitting ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : undefined}
          >
            Tạo lịch trình từ bộ sưu tập
          </AppPillButton>
        </div>
      }
    >
      <div className="space-y-4">
          {collections.length === 0 && collectionPois.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-6 text-center space-y-3">
              <p className="text-sm font-bold text-neutral-900">
                Bạn chưa có bộ sưu tập nào được lưu
              </p>
              <p className="text-xs text-neutral-600">
                Hãy khám phá các điểm đến xanh tại Đà Nẵng &amp; Huế và bấm thả tim để gom vào bộ sưu tập trước nhé.
              </p>
              {onNavigateToExplore && (
                <div className="pt-1 flex justify-center">
                  <AppPillButton
                    variant="brand"
                    size="md"
                    onClick={onNavigateToExplore}
                    className="min-h-[42px] px-5"
                    icon={<Compass size={14} aria-hidden="true" />}
                  >
                    Đi tới trang Khám phá
                  </AppPillButton>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Bộ sưu tập + thông số cơ bản */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-neutral-800">Chọn bộ sưu tập</span>
                  <select
                    value={selectedCollectionId}
                    onChange={(e) => {
                      setSelectedCollectionId(e.target.value);
                      setDaysTouched(false);
                      setAcceptedGapIds([]);
                    }}
                    className="min-h-11 w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-950 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    {collections.map((c) => (
                      <option key={c.collection_id} value={c.collection_id}>
                        {c.name} ({c.place_count} điểm)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-neutral-800">Tên chuyến đi</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`Hành trình từ “${collectionName}”`}
                    className="min-h-11 w-full rounded-xl border border-neutral-300 px-3 text-sm text-neutral-950 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  />
                </label>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="build-collection-start-date"
                      className="text-xs font-bold text-neutral-800 flex items-center gap-1"
                    >
                      <Calendar size={13} aria-hidden="true" /> Ngày bắt đầu (tùy chọn)
                    </label>
                    {startDate && (
                      <button
                        type="button"
                        onClick={() => setStartDate('')}
                        className="text-xs font-semibold text-neutral-600 hover:text-neutral-900 underline cursor-pointer"
                      >
                        Xóa ngày
                      </button>
                    )}
                  </div>
                  <input
                    id="build-collection-start-date"
                    type="date"
                    min={getVietnamTodayIso()}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-neutral-300 px-3 text-sm text-neutral-950 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-neutral-800">Số ngày</span>
                    <input
                      type="number"
                      min={1}
                      max={14}
                      value={daysCount}
                      onChange={(e) => {
                        setDaysTouched(true);
                        setDaysCount(Math.max(1, Math.min(14, Number(e.target.value) || 1)));
                      }}
                      className="min-h-11 w-full rounded-xl border border-neutral-300 px-3 text-sm text-neutral-950 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-neutral-800">Số khách (tùy chọn)</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={peopleCount ?? ''}
                      placeholder="Chưa chọn"
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) {
                          setPeopleCount(null);
                          return;
                        }
                        setPeopleCount(Math.max(1, Math.min(20, Number(raw) || 1)));
                      }}
                      className="min-h-11 w-full rounded-xl border border-neutral-300 px-3 text-sm text-neutral-950 placeholder:text-neutral-400 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    />
                  </label>
                </div>
              </div>

              {/* Nhịp độ & Tùy chọn */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Nhịp chuyến đi">
                  {([
                    ['Relaxed', 'Thong thả', Leaf],
                    ['Balanced', 'Cân bằng', Scale],
                    ['Fast', 'Dày đặc', Zap],
                  ] as const).map(([key, label, PacingIcon]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={pacing === key}
                      onClick={() => setPacing(key)}
                      className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border text-xs font-bold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                        pacing === key
                          ? 'bg-neutral-900 border-neutral-900 text-white'
                          : 'bg-white border-neutral-300 text-neutral-800 hover:border-neutral-900'
                      }`}
                    >
                      <PacingIcon size={13} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={includeRestBreaks}
                    onClick={() => setIncludeRestBreaks(!includeRestBreaks)}
                    className={`min-h-[40px] px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      includeRestBreaks
                        ? 'bg-emerald-50 border-emerald-700 text-emerald-950'
                        : 'bg-white border-neutral-300 text-neutral-700'
                    }`}
                  >
                    <Coffee size={13} aria-hidden="true" />
                    <span>Chèn giờ nghỉ trưa</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={preferLocalAuthentic}
                    onClick={() => setPreferLocalAuthentic(!preferLocalAuthentic)}
                    className={`min-h-[40px] px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      preferLocalAuthentic
                        ? 'bg-emerald-50 border-emerald-700 text-emerald-950'
                        : 'bg-white border-neutral-300 text-neutral-700'
                    }`}
                  >
                    <Compass size={13} aria-hidden="true" />
                    <span>Ưu tiên quán bản địa ít đông</span>
                  </button>
                </div>
              </div>

              {/* Cảnh báo địa điểm thiếu tọa độ (T035) */}
              {builtPreview.missingCoordinatePois.length > 0 && (
                <div
                  role="status"
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
                >
                  <p className="font-bold">Lưu ý về tọa độ bản đồ</p>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {builtPreview.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Cảnh báo miền Trung tích hợp trực tiếp */}
              <CentralVietnamAdvisoryBanner
                advisories={advisories}
                onAddHueDay={() => {
                  setDaysTouched(true);
                  setDaysCount((d) => Math.min(14, d + 1));
                }}
              />

              {/* Trạng thái tải / lỗi / trống */}
              {loadingPlaces ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-neutral-700">
                  <Loader2 size={18} className="animate-spin" />
                  <span>Đang tải các địa điểm trong bộ sưu tập...</span>
                </div>
              ) : loadError ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 flex items-center justify-between gap-3">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={() => setReloadKey((k) => k + 1)}
                    className="min-h-[40px] px-3.5 rounded-full bg-white border border-red-300 font-bold text-red-900 cursor-pointer"
                  >
                    Thử lại
                  </button>
                </div>
              ) : collectionPois.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-5 text-center text-xs text-neutral-700">
                  Bộ sưu tập này hiện chưa có địa điểm nào. Hãy thêm vài nơi yêu thích trước khi xếp lịch.
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Lịch xem trước phân theo ngày */}
                  <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wide text-neutral-900">
                        Xem trước lịch trình ({builtPreview.scheduledSavedPois.length} điểm đã lưu)
                      </h3>
                      <span className="text-xs font-semibold text-emerald-800">
                        {builtPreview.destinationSummary} · {daysCount} ngày
                      </span>
                    </div>

                    <div className="space-y-2">
                      {builtPreview.itinerary.days.map((day) => (
                        <div
                          key={day.day_number}
                          className="rounded-xl border border-neutral-200 bg-white p-2.5 space-y-1"
                        >
                          <p className="text-xs font-bold text-neutral-900">{day.title}</p>
                          {day.stops.length === 0 ? (
                            <p className="text-xs text-neutral-500">Ngày trống · có thể bổ sung điểm sau</p>
                          ) : (
                            <ul className="space-y-1">
                              {day.stops.map((stop) => (
                                <li
                                  key={stop.stop_id}
                                  className="text-xs text-neutral-700 flex items-center justify-between gap-2"
                                >
                                  <span className="truncate">
                                    <span className="font-semibold text-neutral-900">
                                      {stop.start_time}
                                    </span>{' '}
                                    · {stop.title}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                                      stop.stop_type === 'rest'
                                        ? 'bg-neutral-100 text-neutral-700'
                                        : 'bg-emerald-50 text-emerald-800'
                                    }`}
                                  >
                                    {stop.stop_type === 'rest' ? 'Nghỉ trưa' : 'Từ bộ sưu tập'}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>

                    {builtPreview.recommendedStays.length > 0 && (
                      <p className="text-xs text-neutral-700 pt-1">
                        <span className="font-bold text-neutral-900">Lưu trú đã lưu ({builtPreview.recommendedStays.length}): </span>
                        {builtPreview.recommendedStays.map((s) => s.name).join(', ')} (giữ trong Ý tưởng làm nơi nghỉ chính).
                      </p>
                    )}

                    {builtPreview.overflowPois.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
                        <span className="font-bold">Còn {builtPreview.overflowPois.length} điểm chưa xếp vừa trong {daysCount} ngày: </span>
                        {builtPreview.overflowPois.map((p) => p.name).join(', ')}. Bạn vẫn có thể tăng số ngày hoặc lấy ra từ mục Ý tưởng.
                      </div>
                    )}
                  </div>

                  {/* Gợi ý quán ăn lấp bữa trống (opt-in) */}
                  {builtPreview.optionalMealGapSuggestions.length > 0 && (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/45 p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                        <Utensils size={14} className="text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Gợi ý chèn quán ăn vào khung giờ trống (không tự ép nếu bạn không chọn)</span>
                      </div>
                      <div className="space-y-1.5">
                        {builtPreview.optionalMealGapSuggestions.map((sug) => {
                          const checked = acceptedGapIds.includes(sug.suggestionId);
                          const auth = evaluateLocalAuthentic(sug.poi);
                          return (
                            <label
                              key={sug.suggestionId}
                              className={`min-h-[44px] flex items-center justify-between gap-2.5 rounded-xl border p-2.5 cursor-pointer transition ${
                                checked
                                  ? 'border-emerald-700 bg-white shadow-2xs'
                                  : 'border-neutral-200 bg-white/80 hover:border-neutral-400'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleGapSuggestion(sug.suggestionId)}
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-emerald-700 border-emerald-700 text-white'
                                      : 'bg-white border-neutral-400 text-transparent'
                                  }`}
                                >
                                  <Check size={13} strokeWidth={3} />
                                </span>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-neutral-950 truncate">
                                    Ngày {sug.dayNumber} ({sug.slotLabel} · {sug.suggestedStartTime}): {sug.poi.name}
                                  </p>
                                  <p className="text-xs text-neutral-600 truncate">
                                    {sug.reason}
                                    {auth.badgeLabel ? ` · ${auth.badgeLabel}` : ''}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">
                                <MapPin size={11} aria-hidden="true" />
                                Gợi ý lấp bữa trống
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
      </div>
    </AppModalShell>
  );
}
