import { CalendarDays, Compass, ListChecks, Plus, Route } from 'lucide-react';

export interface PlannerOutlineDay {
  dayNumber: number;
  title?: string;
  dateLabel?: string;
  stopsCount: number;
  roadKm: number;
  hasOutdoorStop: boolean;
}

export interface PlannerOutlineRailProps {
  activeTab: 'ideas' | 'itinerary';
  onNavigateToTab?: (tab: 'ideas' | 'itinerary' | 'calendar') => void;
  days: PlannerOutlineDay[];
  selectedDay: number | 'all';
  onSelectDay: (day: number | 'all') => void;
  onAddDay?: () => void;
  canAddDay?: boolean;
  ideasCount: number;
}

export default function PlannerOutlineRail({
  activeTab,
  onNavigateToTab,
  days,
  selectedDay,
  onSelectDay,
  onAddDay,
  canAddDay = true,
  ideasCount,
}: PlannerOutlineRailProps) {
  return (
    <aside
      className="no-print hidden lg:flex lg:w-[184px] xl:w-[212px] shrink-0 flex-col border-r border-neutral-200/80 bg-neutral-50/70 p-3 overflow-y-auto auto-hide-scrollbar select-none"
      aria-label="Mục lục chuyến đi"
    >
      <div className="space-y-5">
        <nav aria-label="Chế độ xem chuyến đi" className="space-y-1">
          <p className="px-2.5 pb-1 text-xs font-bold uppercase tracking-wider text-neutral-600">
            Chế độ xem
          </p>
          <button
            type="button"
            onClick={() => onNavigateToTab?.('ideas')}
            aria-current={activeTab === 'ideas' ? 'page' : undefined}
            className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-left text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
              activeTab === 'ideas'
                ? 'bg-neutral-950 text-white shadow-xs'
                : 'text-neutral-800 hover:bg-neutral-200/70 hover:text-neutral-950'
            }`}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Compass size={15} className="shrink-0" aria-hidden="true" />
              <span className="truncate">Gợi ý địa điểm</span>
            </span>
            {ideasCount > 0 && (
              <span
                className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold ${
                  activeTab === 'ideas'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-100 text-emerald-900'
                }`}
              >
                {ideasCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigateToTab?.('itinerary')}
            aria-current={activeTab === 'itinerary' ? 'page' : undefined}
            className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
              activeTab === 'itinerary'
                ? 'bg-neutral-950 text-white shadow-xs'
                : 'text-neutral-800 hover:bg-neutral-200/70 hover:text-neutral-950'
            }`}
          >
            <ListChecks size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Kế hoạch chi tiết</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToTab?.('calendar')}
            className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-semibold text-neutral-800 transition hover:bg-neutral-200/70 hover:text-neutral-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <CalendarDays size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Lịch</span>
          </button>
        </nav>

        {activeTab === 'itinerary' && (
          <div className="space-y-1.5" role="region" aria-label="Mục lục theo ngày">
            <div className="flex items-center justify-between px-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                Mục lục ngày
              </p>
              <span className="text-xs font-semibold text-neutral-600">{days.length}</span>
            </div>

            <button
              type="button"
              aria-pressed={selectedDay === 'all'}
              onClick={() => onSelectDay('all')}
              className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-left text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                selectedDay === 'all'
                  ? 'bg-emerald-900 text-white shadow-xs'
                  : 'text-neutral-800 hover:bg-neutral-200/70 hover:text-neutral-950'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Route size={14} className="shrink-0" aria-hidden="true" />
                <span>Tất cả ngày</span>
              </span>
            </button>

            <div className="space-y-1">
              {days.map((day) => {
                const active = selectedDay === day.dayNumber;
                return (
                  <button
                    key={day.dayNumber}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectDay(day.dayNumber)}
                    className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      active
                        ? 'bg-emerald-50 text-emerald-950 ring-1 ring-emerald-700/40 font-bold'
                        : 'text-neutral-800 hover:bg-neutral-200/60 font-medium'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        Ngày {day.dayNumber}
                        {day.dateLabel ? (
                          <span className="ml-1 font-normal text-neutral-600">· {day.dateLabel}</span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-neutral-600">
                        {day.stopsCount > 0 ? `${day.stopsCount} điểm` : 'Chưa có điểm'}
                        {day.roadKm > 0 ? ` · ${day.roadKm.toFixed(1)} km` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {onAddDay && (
              <button
                type="button"
                onClick={onAddDay}
                disabled={!canAddDay}
                className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-800 transition hover:border-neutral-900 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <Plus size={14} aria-hidden="true" />
                <span>Thêm ngày</span>
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
