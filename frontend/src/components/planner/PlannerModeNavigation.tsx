import { AppSegmentedTrack } from '@/components/ui';

type PlannerMode = 'ideas' | 'itinerary' | 'calendar';
interface PlannerModeNavigationProps {
  activeMode: PlannerMode;
  onNavigate: (mode: 'itinerary' | 'calendar') => void;
}

const PLANNER_MODE_OPTIONS = [
  { id: 'itinerary', label: 'Danh sách' },
  { id: 'calendar', label: 'Lịch giờ' },
] as const;

/** Two-way schedule view switcher: Danh sách (itinerary) vs Lịch giờ (calendar). */
export default function PlannerModeNavigation({ activeMode, onNavigate }: PlannerModeNavigationProps) {
  const normalizedMode: 'itinerary' | 'calendar' = activeMode === 'calendar' ? 'calendar' : 'itinerary';
  return (
    <AppSegmentedTrack
      fullWidth={false}
      size="sm"
      variant="elevated"
      ariaLabel="Chế độ xem lịch trình"
      className="planner-mode-navigation"
      value={normalizedMode}
      onChange={onNavigate}
      options={PLANNER_MODE_OPTIONS}
    />
  );
}
