import { useRef } from 'react';
import { Check, MapPin, Plus, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { AppModalShell, AppPillButton, AppSegmentedTrack } from '@/components/ui';
import type { Poi } from '@/data/pois';

interface PlannerAddIdeasModalProps {
  title?: string;
  modalTab: 'search' | 'saved' | 'custom';
  onChangeTab: (tab: 'search' | 'saved' | 'custom') => void;
  modalCity: 'all' | 'Đà Nẵng' | 'Huế';
  onChangeCity: (city: 'all' | 'Đà Nẵng' | 'Huế') => void;
  modalSearch: string;
  onChangeSearch: (search: string) => void;
  modalCategory: string;
  onChangeCategory: (category: string) => void;
  categoryTabs: ReadonlyArray<{ id: string; label: string }>;
  filteredPois: Poi[];
  savedIdsSize: number;
  customIdeaInput: string;
  onChangeCustomIdeaInput: (value: string) => void;
  onClose: () => void;
  isPoiAdded: (poiId: string) => boolean;
  onTogglePoi: (poi: Poi) => void;
  onSelectPoi: (poiId: string) => void;
  onSubmitCustomIdea: () => void;
  onResetFilters: () => void;
}

export default function PlannerAddIdeasModal({
  title = 'Thêm vào chuyến đi',
  modalTab,
  onChangeTab,
  modalCity,
  onChangeCity,
  modalSearch,
  onChangeSearch,
  modalCategory,
  onChangeCategory,
  categoryTabs,
  filteredPois,
  savedIdsSize,
  customIdeaInput,
  onChangeCustomIdeaInput,
  onClose,
  isPoiAdded,
  onTogglePoi,
  onSelectPoi,
  onSubmitCustomIdea,
  onResetFilters,
}: PlannerAddIdeasModalProps) {
  const effectiveSavedCount = (() => {
    let count = savedIdsSize;
    try {
      const rawFav = localStorage.getItem('greentrip_favorites');
      if (rawFav) count = Math.max(count, (JSON.parse(rawFav) as string[]).length);
    } catch {
      // ignore
    }
    return count;
  })();

  const excludedOnOpenRef = useRef<Set<string> | null>(null);
  if (excludedOnOpenRef.current === null) {
    excludedOnOpenRef.current = new Set(filteredPois.filter((p) => isPoiAdded(p.id)).map((p) => p.id));
  }
  const visiblePois = filteredPois.filter((poi) => !excludedOnOpenRef.current!.has(poi.id));

  return (
    <AppModalShell
      title={title}
      titleId="planner-add-ideas-title"
      closeLabel="Đóng"
      onClose={onClose}
      maxWidthClass="max-w-[750px]"
      zIndexClass="z-[100]"
      bodyClassName="pb-8 select-none"
      headerExtra={
        <AppSegmentedTrack<'search' | 'saved' | 'custom'>
          variant="elevated" fullWidth={false} size="md"
          ariaLabel="Nguồn chọn địa điểm"
          options={[
            { id: 'search', label: 'Tìm kiếm' },
            { id: 'saved', label: effectiveSavedCount > 0 ? `Đã thích (${effectiveSavedCount})` : 'Đã thích' },
            { id: 'custom', label: 'Tùy chỉnh' },
          ]}
          value={modalTab}
          onChange={onChangeTab}
        />
      }
    >
      {modalTab !== 'custom' ? (
        <>
          {/* Bộ chọn khu vực */}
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
              onChange={onChangeCity}
            />
          </div>

          {/* Ô tìm kiếm & Nút đặt lại bộ lọc */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex-1 relative flex items-center min-w-0">
              <Search size={16} className="text-neutral-400 absolute left-4 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={modalSearch}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Tìm kiếm địa điểm, di tích, ẩm thực..."
                aria-label="Tìm kiếm địa điểm"
                className="w-full h-[42px] pl-10 pr-9 bg-white text-[13.5px] placeholder-neutral-400 text-neutral-900 rounded-full border border-neutral-300 focus:border-neutral-950 focus:outline-none shadow-2xs transition"
              />
              {modalSearch && (
                <button
                  type="button"
                  onClick={() => onChangeSearch('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-3.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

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

          {/* Hàng danh mục tabs */}
          <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar shrink-0">
            {categoryTabs.map((tab) => {
              const isActive = modalCategory === tab.id;
              return (
                <AppPillButton
                  key={tab.id}
                  variant="secondary"
                  size="sm"
                  active={isActive}
                  aria-pressed={isActive}
                  onClick={() => onChangeCategory(tab.id)}
                >
                  {tab.label}
                </AppPillButton>
              );
            })}
          </div>

          {/* Tiêu đề nhóm */}
          <div className="mt-4 shrink-0">
            <h4 className="font-bold text-[16px] text-neutral-950 tracking-tight">
              {modalTab === 'saved'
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

          {/* Lưới thẻ 3 cột */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-x-3.5 gap-y-5">
            {visiblePois.length === 0 ? (
              <div className="col-span-full py-16 text-center text-neutral-500 text-sm">
                {modalTab === 'saved'
                  ? savedIdsSize === 0
                    ? 'Bạn chưa thích địa điểm nào ở trang Khám phá. Hãy bấm thả tim ❤️ tại trang Explore để chọn nhanh vào Ý tưởng tại đây!'
                    : 'Không còn địa điểm đã thích mới phù hợp với bộ lọc hiện tại.'
                  : 'Không còn địa điểm mới phù hợp với bộ lọc hiện tại.'}
              </div>
            ) : (
              visiblePois.map((poi) => {
                const isAdded = isPoiAdded(poi.id);
                const ratingVal = (typeof poi.rating === 'number' ? poi.rating : Number(poi.rating || 4.5)).toFixed(1);

                return (
                  <div
                    key={poi.id}
                    onClick={() => onSelectPoi(poi.id)}
                    className="flex flex-col group cursor-pointer text-left select-none"
                  >
                    <div className="relative aspect-square w-full rounded-[16px] overflow-hidden bg-neutral-100 ring-1 ring-black/[0.045]">
                      <img
                        src={poi.image}
                        alt={poi.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        onError={(e) => {
                          e.currentTarget.src =
                            'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/52be8ea6-571d-47f9-a9a5-375270c73243.webp';
                        }}
                      />

                      {poi.isGreen && (
                        <div className="absolute top-2.5 left-2.5 z-10 bg-emerald-950/80 text-emerald-200 border border-emerald-400/40 text-[10.5px] font-bold px-2 py-0.5 rounded-full shadow-md backdrop-blur-md flex items-center gap-1 pointer-events-none">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>Địa điểm xanh</span>
                        </div>
                      )}

                      <AppPillButton
                        size="sm"
                        variant={isAdded ? 'brand' : 'photo'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePoi(poi);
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
                + Thêm vào ý tưởng
              </AppPillButton>
            </div>
          </div>
        </div>
      )}
    </AppModalShell>
  );
}
