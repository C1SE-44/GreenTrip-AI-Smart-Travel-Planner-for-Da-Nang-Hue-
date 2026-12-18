import { validPlannerPois } from './plannerMapScope';
import { dayDisplayLabel } from './plannerDayUtils';
import { PlannerMapControlProvider } from './PlannerMapControls';
import { lazy, memo, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Info, MapPin, Maximize2, Minimize2, Navigation } from 'lucide-react';
import PoiMap from '@/components/poi/PoiMap';
import WorkspaceLoadingState from '@/components/ui/WorkspaceLoadingState';
import type { FocusedRouteLeg } from './ItineraryRouteMap';
const ItineraryRouteMap = lazy(() => import('./ItineraryRouteMap'));
import type { Poi } from '@/data/pois';
import type { ItineraryDay, RouteSegment, RouteTransportMode, TransportPriorityProfile } from '@/services/itineraryService';

interface ItineraryMapPanelProps {
  mapPurpose?: 'ideas' | 'itinerary';
  embeddedInRightColumn?: boolean;
  isDetailOpen?: boolean;
  detailPanel?: ReactNode;
  tripId?: string;
  isMapExpanded: boolean;
  onToggleExpand: () => void;
  mapDayFilter: number | 'all';
  dayRouteRequest?: number;
  onChangeMapDayFilter: (filter: number | 'all') => void;
  days: ItineraryDay[];
  pois: Poi[];
  selectedMapPoiId: string | null;
  hoveredStopId: string | null;
  onSelectPoi: (id: string | null) => void;
  onOpenDetail?: (poiId: string) => void;
  onHoverPoi: (id: string | null) => void;
  savedIds: Set<string>;
  pendingIds: Set<string>;
  onToggleFavorite: (id: string, poi?: Poi) => void;
  tripIdeas: string[];
  onToggleAddTrip: (id: string) => void;
  routeCoordinates: [number, number][];
  numberedOrderMap: Map<string, number>;
  routeDurationText?: string;
  isVisible?: boolean;
  transportMode?: RouteTransportMode;
  priorityProfile?: TransportPriorityProfile;
  onDayRouteMetrics?: (dayNumber: number, metrics: { distanceKm: number; durationSec: number; stopsCount: number }) => void;
  onDayRouteSegments?: (dayNumber: number, segments: RouteSegment[]) => void;
  focusedLeg?: FocusedRouteLeg | null;
  onClearFocusedLeg?: () => void;
  routeOptimizeSuggestion?: { dayNumber: number; savedKm: number } | null;
  onOpenRouteOptimize?: () => void;
}

const ItineraryMapPanel = memo(function ItineraryMapPanel({
  mapPurpose = 'itinerary',
  embeddedInRightColumn = false,
  isDetailOpen = false,
  detailPanel,
  tripId,
  isMapExpanded,
  onToggleExpand,
  mapDayFilter,
  dayRouteRequest = 0,
  onChangeMapDayFilter,
  days,
  pois,
  selectedMapPoiId,
  hoveredStopId,
  onSelectPoi,
  onOpenDetail,
  onHoverPoi,
  savedIds,
  pendingIds,
  onToggleFavorite,
  tripIdeas,
  onToggleAddTrip,
  numberedOrderMap,
  routeDurationText,
  isVisible = true,
  transportMode,
  priorityProfile,
  onDayRouteMetrics,
  onDayRouteSegments,
  focusedLeg = null,
  onClearFocusedLeg,
  routeOptimizeSuggestion: _routeOptimizeSuggestion = null,
  onOpenRouteOptimize: _onOpenRouteOptimize,
}: ItineraryMapPanelProps) {
  const validPois = validPlannerPois(pois);
  const [panelViewMode, setPanelViewMode] = useState<'route' | 'pois'>('route');
  const [isScopeMenuOpen, setIsScopeMenuOpen] = useState(false);
  const scopeMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusedLeg) setPanelViewMode('route');
  }, [focusedLeg]);
  useEffect(() => {
    if (dayRouteRequest) setPanelViewMode('route');
  }, [dayRouteRequest]);
  useEffect(() => {
    if (!isScopeMenuOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (scopeMenuRef.current && !scopeMenuRef.current.contains(event.target as Node)) {
        setIsScopeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsScopeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isScopeMenuOpen]);
  const isOverviewAllDays = mapPurpose === 'itinerary' && mapDayFilter === 'all';
  const showPoiMap = mapPurpose === 'ideas' || panelViewMode === 'pois' || isOverviewAllDays;

  return (
    <PlannerMapControlProvider>
    <section
      className={`${isDetailOpen ? 'fixed inset-0 z-[80] block lg:relative lg:inset-auto lg:z-0' : isMapExpanded ? 'block' : embeddedInRightColumn ? 'block' : 'hidden lg:block'} isolate z-0 flex-1 h-full relative bg-[#F5F5F7] overflow-hidden`}
      data-purpose="right-panel-container" data-planner-map-shell={mapPurpose}
    >
      <div className={embeddedInRightColumn ? 'w-full h-full bg-white' : 'w-full h-full p-2 md:pl-3 md:pr-6 lg:pr-[36px] md:py-4 md:pb-6 bg-[#F5F5F7]'}>
        <div className={embeddedInRightColumn ? 'w-full h-full bg-white relative flex flex-col' : 'w-full h-full rounded-[20px] overflow-hidden border border-black/[0.06] shadow-[0_4px_20px_rgba(0,0,0,0.06)] bg-white relative flex flex-col'}>
          {mapPurpose === 'ideas' ? (
            <div className="planner-map-toolbar planner-ideas-map-heading">
              <MapPin size={15} aria-hidden="true" /><strong>Địa điểm & gợi ý</strong>
              <button type="button" className="planner-map-expand" aria-label={isMapExpanded ? 'Mở lại danh sách' : 'Mở rộng bản đồ'} onClick={onToggleExpand}>{isMapExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
            </div>
          ) : (
            <div className="planner-map-toolbar" role="toolbar" aria-label="Phạm vi và chế độ bản đồ">
              <div ref={scopeMenuRef} className="planner-map-scope">
                <button
                  type="button"
                  className="planner-map-scope-trigger"
                  aria-label="Phạm vi ngày trên bản đồ"
                  aria-haspopup="menu"
                  aria-expanded={isScopeMenuOpen}
                  onClick={() => setIsScopeMenuOpen((prev) => !prev)}
                >
                  <span>{mapDayFilter === 'all' ? 'Tất cả ngày' : `Ngày ${mapDayFilter}`}</span>
                  <ChevronDown
                    size={13}
                    className={`transition-transform duration-150 ${isScopeMenuOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {isScopeMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Chọn phạm vi ngày trên bản đồ"
                    className="planner-map-scope-menu auto-hide-scrollbar"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onChangeMapDayFilter('all');
                        setIsScopeMenuOpen(false);
                      }}
                      className={`planner-map-scope-option ${mapDayFilter === 'all' ? 'is-all-active' : ''}`}
                    >
                      <span>Tất cả ngày</span>
                    </button>
                    <div className="planner-map-scope-divider" />
                    {days.map((day) => {
                      const isDayActive = mapDayFilter === day.day_number;
                      return (
                        <button
                          key={day.day_number}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onChangeMapDayFilter(day.day_number);
                            setIsScopeMenuOpen(false);
                          }}
                          className={`planner-map-scope-option ${isDayActive ? 'is-day-active' : ''}`}
                        >
                          <span className="truncate">
                            {dayDisplayLabel(day)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="planner-map-view" role="group" aria-label="Cách xem bản đồ">
                {(() => {
                  const firstRouteDay = days.find((d) => d.stops.some((s) => s.stop_type !== 'rest')) ?? days[0];
                  return (
                    <button
                      type="button"
                      data-guide="day-route"
                      aria-pressed={!showPoiMap}
                      aria-label="Lộ trình"
                      disabled={!firstRouteDay}
                      onClick={() => {
                        if (isOverviewAllDays && firstRouteDay) {
                          onChangeMapDayFilter(firstRouteDay.day_number);
                        }
                        setPanelViewMode('route');
                      }}
                      title={
                        isOverviewAllDays && firstRouteDay
                          ? `Xem lộ trình mô phỏng Ngày ${firstRouteDay.day_number}`
                          : 'Xem lộ trình ngày đang chọn'
                      }
                    >
                      <Navigation size={12} aria-hidden="true" /><span>Lộ trình</span>
                    </button>
                  );
                })()}
                <button type="button" aria-pressed={showPoiMap} onClick={() => setPanelViewMode('pois')}
                  title={`Xem ${validPois.length} điểm có tọa độ trên bản đồ`}><MapPin size={12} aria-hidden="true" /><span>Điểm</span></button>
              </div>
              <details className="planner-map-info" onKeyDown={(event) => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
                <summary aria-label="Thông tin ước tính trên bản đồ" title="Thông tin ước tính"><Info size={16} aria-hidden="true" /></summary>
                <p>Map dùng mô hình đường bộ theo phương tiện mặc định trong phiên; chưa tổng hợp lựa chọn riêng từng chặng. Thời gian, quãng đường và CO₂ là số liệu ước tính.</p>
              </details>
              <button type="button" className="planner-map-expand" aria-label={isMapExpanded ? 'Mở lại danh sách' : 'Mở rộng bản đồ'}
                title={isMapExpanded ? 'Mở lại danh sách' : 'Mở rộng bản đồ'} onClick={onToggleExpand}>
                {isMapExpanded ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
              </button>
            </div>
          )}
          {mapPurpose === 'itinerary' && showPoiMap && (
            <div className="planner-map-overview-summary" role="status">
              {isOverviewAllDays
                ? `${days.length} ngày · ${validPois.length} điểm · Bấm "Lộ trình" xem từng ngày`
                : `Ngày ${mapDayFilter} · ${validPois.length} điểm`}
            </div>
          )}

          {showPoiMap ? (
            <div className="planner-map-canvas relative min-h-0 flex-1 w-full">
              <div className="relative h-full w-full">
                <PoiMap
                  pois={validPois}
                  selectedPoiId={selectedMapPoiId}
                  hoveredPoiId={hoveredStopId}
                  onSelectPoi={onSelectPoi}
                  onOpenDetails={onOpenDetail}
                  onHoverPoi={onHoverPoi}
                  showMapLoader={false}
                  isExpanded={isMapExpanded}
                  onToggleExpand={onToggleExpand}
                  favorites={savedIds}
                  pendingFavorites={pendingIds}
                  onToggleFavorite={(_id, poi) => {
                    if (poi) onToggleFavorite(String(poi.id), poi);
                  }}
                  addedTrips={new Set(tripIdeas)}
                  onToggleAddTrip={onToggleAddTrip}
                  routeCoordinates={[]}
                  numberedOrderMap={numberedOrderMap}
                  routeDurationText={routeDurationText}
                  fitAllPois
                  plannerControls
                  plannerOverview={isOverviewAllDays}
                  plannerScopeKey={`${tripId}:${mapPurpose}:${mapDayFilter}`}
                  isVisible={isVisible}
                />
              </div>
            </div>
          ) : (
            <div className="planner-map-canvas planner-route-canvas flex min-h-0 flex-1 flex-col w-full">
              <Suspense fallback={<WorkspaceLoadingState label="Đang tải bản đồ lộ trình…" />}>
                <ItineraryRouteMap
                  itineraryId={tripId}
                  days={days}
                  pois={validPois}
                  initialDay={mapDayFilter === 'all' ? 1 : mapDayFilter}
                  dayRouteRequest={dayRouteRequest}
                  totalDays={days.length > 0 ? days.length : 3}
                  selectedStopId={selectedMapPoiId}
                  onSelectStop={(stop) => onSelectPoi(stop?.poi_id || null)}
                  onOpenDetail={onOpenDetail}
                  onDayChange={(day) => onChangeMapDayFilter(day)}
                  showStopsList={false}
                  hideDayTabs={true}
                  plannerControls
                  isExpanded={isMapExpanded}
                  onToggleExpand={onToggleExpand}
                  isVisible={isVisible}
                  transportMode={transportMode}
                  priorityProfile={priorityProfile}
                  onDayRouteMetrics={onDayRouteMetrics}
                  onDayRouteSegments={onDayRouteSegments}
                  focusedLeg={focusedLeg}
                  onClearFocusedLeg={onClearFocusedLeg}
                  className="h-full w-full rounded-none border-0 shadow-none"
                />
              </Suspense>
            </div>
          )}
        </div>
      </div>
      {isDetailOpen && detailPanel && (
        <div
          className="absolute inset-0 z-[1300] flex flex-col overflow-hidden bg-white md:rounded-[22px]"
          data-purpose="planner-poi-detail-overlay"
        >
          {detailPanel}
        </div>
      )}
    </section>
    </PlannerMapControlProvider>
  );
});

export default ItineraryMapPanel;
