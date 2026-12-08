import { SmoothSegmentedTabs } from '@/components/ui';

type PlannerMode = 'ideas' | 'itinerary' | 'calendar';
interface PlannerModeNavigationProps {
  activeMode: PlannerMode;
  onNavigate: (mode: PlannerMode) => void;
}

const PLANNER_MODE_OPTIONS = [
  { id: 'ideas', label: 'Gợi ý địa điểm' },
  { id: 'itinerary', label: 'Kế hoạch chi tiết' },
  { id: 'calendar', label: 'Lịch' },
] as const;

/** Three views of the same trip, sharing Explore's SmoothSegmentedTabs navigation. */
export default function PlannerModeNavigation({ activeMode, onNavigate }: PlannerModeNavigationProps) {
  return (
    <SmoothSegmentedTabs
      variant="underline"
      ariaLabel="Chế độ xem Planner"
      className="planner-mode-navigation"
      value={activeMode}
      onChange={onNavigate}
      options={PLANNER_MODE_OPTIONS}
    />
  );
}
