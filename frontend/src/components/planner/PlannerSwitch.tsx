interface PlannerSwitchProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}
/** Keep the 44px hit area independent of the visual switch track. */
export default function PlannerSwitch({ label, checked, onToggle, disabled }: PlannerSwitchProps) {
  return <button type="button" role="switch" aria-label={label} aria-checked={checked}
    disabled={disabled} onClick={onToggle} className="planner-switch">
    <span className="planner-switch-track" aria-hidden="true"><span className="planner-switch-thumb" /></span>
  </button>;
}
