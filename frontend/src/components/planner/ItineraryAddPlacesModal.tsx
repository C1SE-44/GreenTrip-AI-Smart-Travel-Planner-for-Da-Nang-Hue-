import { useRef } from 'react';
import { Check, MapPin, Plus, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { AppModalShell, AppPillButton, AppSegmentedTrack } from '@/components/ui';
import type { Poi } from '@/data/pois';
import type { ItineraryDay } from '@/services/itineraryService';
import { MODAL_CATEGORY_TABS, getPoiImage } from './tripItineraryUtils';

interface ItineraryAddPlacesModalProps {
  activeDayAddModal: number | null;
  modalTab: 'search' | 'ideas' | 'saved' | 'custom';
  onChangeModalTab: (tab: 'search' | 'ideas' | 'saved' | 'custom') => void;
  ideaPoisCount: number;
  savedCount: number;
  modalCity: 'all' | 'Đà Nẵng' | 'Huế';
  allowedCityScope?: 'all' | 'Đà Nẵng' | 'Huế';
  onChangeModalCity: (city: 'all' | 'Đà Nẵng' | 'Huế') => void;
  modalSearch: string;
  onChangeModalSearch: (search: string) => void;
  modalCategory: string;
  onChangeModalCategory: (category: string) => void;
  filteredPois: Poi[];
  days: ItineraryDay[];
  tripIdeas: string[];
  customIdeaInput: string;
  onChangeCustomIdeaInput: (val: string) => void;
  onClose: () => void;
  onSelectPoi: (poiId: string) => void;
  onViewPoi: (poiId: string) => void;
  onSubmitSearch: (query: string) => void;
  onAddToDay: (dayNumber: number, poi: Poi) => void;
  onToggleIdeaInTrip: (poiId: string) => void;
  onSubmitCustomIdea: () => void;
  onResetFilters: () => void;
}

export default function ItineraryAddPlacesModal({
  activeDayAddModal,
  modalTab,
  onChangeModalTab,
  ideaPoisCount,
  savedCount,
  modalCity,
  allowedCityScope = 'all',
  onChangeModalCity,
  modalSearch,
  onChangeModalSearch,
  modalCategory,
  onChangeModalCategory,
  filteredPois,
  days,
  tripIdeas,
  customIdeaInput,
  onChangeCustomIdeaInput,
  onClose,
  onSelectPoi,
  onViewPoi,
  onSubmitSearch,
  onAddToDay,
  onToggleIdeaInTrip,
  onSubmitCustomIdea,
  onResetFilters,
}: ItineraryAddPlacesModalProps) {
  const excludedOnOpenRef = useRef<Set<string> | null>(null);
  if (excludedOnOpenRef.current === null) {
    const initial = new Set<string>();
    if (activeDayAddModal !== null) {
      const targetDay = days.find((d) => d.day_number === activeDayAddModal);
      targetDay?.stops.forEach((s) => {
        if (s.poi_id) initial.add(s.poi_id);
      });
    } else {
      tripIdeas.forEach((id) => initial.add(id));
      days.forEach((d) =>
        d.stops.forEach((s) => {
          if (s.poi_id) initial.add(s.poi_id);
        }),
      );
    }
    excludedOnOpenRef.current = initial;
  }

  const visiblePois =
    modalTab === 'ideas'
      ? filteredPois
      : filteredPois.filter((poi) => !excludedOnOpenRef.current!.has(poi.id));

  const modalTabOptions: Array<{ id: 'search' | 'ideas' | 'saved' | 'custom'; label: string }> = [
    { id: 'search', label: 'Tìm kiếm' },
    ...(activeDayAddModal !== null
      ? [{ id: 'ideas' as const, label: `Từ Ý tưởng (${ideaPoisCount})` }]
      : []),
    { id: 'saved', label: savedCount > 0 ? `Đã thích (${savedCount})` : 'Đã thích' },
    { id: 'custom', label: 'Tùy chỉnh' },
  ];

  return (
    <AppModalShell
      title={activeDayAddModal ? `Thêm vào Ngày ${activeDayAddModal}` : 'Thêm vào chuyến đi'}
      titleId="itinerary-add-places-title"
      closeLabel="Đóng"
      onClose={onClose}
      maxWidthClass="max-w-[820px] h-[min(680px,calc(100dvh-2rem))]"
      zIndexClass="z-[1000]"
      bodyClassName="pb-8"
      headerExtra={
        <AppSegmentedTrack
          variant="elevated" fullWidth={false} size="md"
          ariaLabel="Nguồn chọn địa điểm"
          options={modalTabOptions}
          value={modalTab}
          onChange={onChangeModalTab}
        />
      }
    >
      {modalTab !== 'custom' ? (
        <>
          {/* Bộ chọn khu vực (ẩn khi chuyến đi chỉ chọn 1 thành phố riêng biệt) */}
          {allowedCityScope === 'all' && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <AppSegmentedTrack<'all' | 'Đà Nẵng' | 'Huế'>
                ariaLabel="Chọn khu vực tìm kiếm"
                fullWidth={false}
                size="sm"
                options={[
                  { id: 'all', label: 'Đà Nẵng & Huế' },
                  { id: 'Đà Nẵng', label: 'Đà Nẵng' },
                  { id: 'Huế', label: 'Huế' },
                ]}
                value={modalCity}
                onChange={onChangeModalCity}
              />
            </div>
          )}

          {/* Ô tìm kiếm & Nút đặt lại bộ lọc */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex-1 relative flex items-center min-w-0">
              <Search size={16} className="text-neutral-400 absolute left-4 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={modalSearch}
                onChange={(e) => onChangeModalSearch(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onSubmitSearch(modalSearch);
                  }
                }}
                placeholder="Tìm kiếm địa điểm, di tích, ẩm thực..."
                aria-label="Tìm kiếm địa điểm trong chuyến đi"
                aria-describedby="trip-related-search-hint"
                className="w-full h-[42px] pl-10 pr-9 bg-white text-[13.5px] placeholder-neutral-400 text-neutral-900 rounded-full border border-neutral-300 focus:border-neutral-950 focus:outline-none shadow-2xs transition"
              />
              {modalSearch && (
                <button
                  type="button"
                  onClick={() => onChangeModalSearch('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-3.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
            <span id="trip-related-search-hint" className="sr-only">Nhấn Enter để dùng từ khóa này cho gợi ý liên quan của chuyến đi.</span>

            <AppPillButton
              variant="secondary"
              size="md"
              icon={<SlidersHorizontal size={15} aria-hidden="true" />}
              onClick={onResetFilters}
              className="h-[42px] px-4"
            >
              Đặt lại
            </AppPillButton>
          </div>

          {/* Hàng danh mục tabs (6 danh mục chuẩn) */}
          <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar shrink-0">
            {MODAL_CATEGORY_TABS.map((tab) => {
              const isActive = modalCategory === tab.id;
              return (
                <AppPillButton
                  key={tab.id}
                  variant="secondary"
                  size="sm"
                  active={isActive}
                  aria-pressed={isActive}
                  onClick={() => onChangeModalCategory(tab.id)}
                >
                  {tab.label}
                </AppPillButton>
              );
            })}
          </div>

          {/* Tiêu đề nhóm */}
          <div className="mt-4 shrink-0">
            <h4 className="font-bold text-[16px] text-neutral-950 tracking-tight">
              {modalTab === 'ideas'
                ? `Ý tưởng trong chuyến đi (${ideaPoisCount})`
                : modalTab === 'saved'
                ? 'Địa điểm đã thích ở trang Khám phá'
                : modalCategory === 'quan-an' || modalCategory === 'restaurants'
                ? 'Ẩm thực & Cafe'
                : modalCategory === 'di-tich' || modalCategory === 'experiences'
                ? 'Trải nghiệm'
                : modalCategory === 'canh-quan' || modalCategory === 'scenic'
                ? 'Địa điểm'
                : modalCategory === 'chua'
                ? 'Tâm linh'
                : modalCategory === 'luu-tru'
                ? 'Lưu trú xanh'
                : modalCategory === 'all'
                ? 'Tất cả địa điểm'
                : 'Trải nghiệm đề xuất'}
            </h4>
          </div>

          {/* Lưới thẻ 3 cột chuẩn 1:1 TripOverviewView */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-x-3.5 gap-y-5">
            {visiblePois.length === 0 ? (
              <div className="col-span-full py-16 text-center text-neutral-500 text-sm">
                {modalTab === 'ideas'
                  ? 'Kho Ý tưởng hiện chưa có địa điểm nào phù hợp với bộ lọc.'
                  : modalTab === 'saved'
                  ? savedCount === 0
                    ? 'Bạn chưa thích địa điểm nào ở trang Khám phá. Hãy bấm thả tim ❤️ tại trang Explore để chọn nhanh vào Ý tưởng tại đây!'
                    : 'Không còn địa điểm đã thích mới phù hợp với bộ lọc hiện tại.'
                  : 'Không còn địa điểm mới phù hợp với bộ lọc hiện tại.'}
              </div>
            ) : (
              visiblePois.map((poi) => {
                const isAddedToCurrentDay =
                  activeDayAddModal !== null
                    ? days.find((d) => d.day_number === activeDayAddModal)?.stops.some((s) => s.poi_id === poi.id)
                    : false;
                const isAddedToIdeas = tripIdeas.includes(poi.id);
                const isAdded = activeDayAddModal !== null ? isAddedToCurrentDay : isAddedToIdeas;
                const ratingVal = (typeof poi.rating === 'number' ? poi.rating : Number(poi.rating || 4.5)).toFixed(1);

                return (
                  <div
                    key={poi.id}
                    onClick={() => {
                      onViewPoi(poi.id);
                      onSelectPoi(poi.id);
                    }}
                    className="flex flex-col group cursor-pointer text-left select-none"
                  >
                    <div className="relative aspect-square w-full rounded-[16px] overflow-hidden bg-neutral-100 ring-1 ring-black/[0.045]">
                      <img
                        src={getPoiImage(poi)}
                        alt={poi.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        onError={(e) => {
                          e.currentTarget.src =
                            'https://ghozgxkbifaxybsrbyzw.supabase.co/storage/v1/object/public/poi-images/52be8ea6-571d-47f9-a9a5-375270c73243.webp';
                        }}
                      />

                      <AppPillButton
                        size="sm"
                        variant={isAdded ? 'brand' : 'photo'}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeDayAddModal !== null) {
                            onAddToDay(activeDayAddModal, poi);
                          } else {
                            onToggleIdeaInTrip(poi.id);
                          }
                        }}
                        icon={isAdded ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : <Plus size={13} strokeWidth={2.5} aria-hidden="true" />}
                        className="absolute top-2.5 right-2.5 h-7 min-h-0 px-2.5 shadow-xs z-10"
                      >
                        {isAdded ? 'Đã thêm' : 'Thêm'}
                      </AppPillButton>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-1.5 min-w-0">
                      <h4 className="font-bold text-[13px] text-neutral-950 truncate leading-snug group-hover:text-black" title={poi.name}>
                        {poi.name}
                      </h4>
                      {Number(poi.rating) > 0 && (
                        <span className="text-[12px] font-bold text-neutral-950 shrink-0 flex items-center gap-0.5 gt-tabular">
                          <Star size={11} className="fill-neutral-950 text-neutral-950" aria-hidden="true" />
                          <span>{ratingVal}</span>
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-neutral-500 font-normal">
                      <MapPin size={11} className="text-neutral-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {(() => {
                          const isCafe = Boolean(
                            poi.sub_category?.includes('cafe') ||
                              poi.sub_category?.includes('coffee') ||
                              /coffee|cafe|cà phê|tiệm trà|workspace/i.test(poi.name)
                          );
                          if (isCafe) return 'Quán cà phê';
                          if (poi.category === 'quan-an') return 'Ẩm thực';
                          if (poi.category === 'di-tich') return 'Di tích lịch sử';
                          if (poi.category === 'canh-quan') return 'Cảnh quan & Thắng cảnh';
                          if (poi.category === 'luu-tru') return 'Lưu trú';
                          return 'Chùa & Tâm linh';
                        })()}
                      </span>
                    </div>

                    <div className="mt-0.5 text-[11.5px] text-neutral-400 font-normal truncate">
                      {poi.address || `${poi.city}, Việt Nam`}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        /* Tab Tùy chỉnh (Custom) */
        <div className="pt-2 flex flex-col space-y-4 max-w-lg">
          <p className="text-[13.5px] text-neutral-700 leading-relaxed">
            Bạn có một địa điểm riêng muốn lưu vào chuyến đi này? Nhập tên bên dưới để thêm ngay vào Ý tưởng:
          </p>
          <div className="space-y-3">
            <input
              type="text"
              value={customIdeaInput}
              onChange={(e) => onChangeCustomIdeaInput(e.target.value)}
              placeholder="Ví dụ: Quán cà phê Yên, Tiệm bánh mì..."
              className="w-full h-[42px] px-4 rounded-xl border border-neutral-300 focus:border-neutral-950 focus:outline-none text-[13.5px] shadow-2xs"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && customIdeaInput.trim()) {
                  onSubmitCustomIdea();
                }
              }}
            />
            <div className="flex justify-end gap-2.5">
              <AppPillButton
                variant="secondary"
                onClick={() => {
                  onChangeCustomIdeaInput('');
                  onClose();
                }}
              >
                Hủy
              </AppPillButton>
              <AppPillButton
                variant="primary"
                onClick={onSubmitCustomIdea}
                disabled={!customIdeaInput.trim()}
              >
                {activeDayAddModal ? `+ Thêm vào Ngày ${activeDayAddModal}` : '+ Thêm vào ý tưởng'}
              </AppPillButton>
            </div>
          </div>
        </div>
      )}
    </AppModalShell>
  );
}
