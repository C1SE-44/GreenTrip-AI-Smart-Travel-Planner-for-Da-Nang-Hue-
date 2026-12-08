export interface AppSegmentedOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface AppSegmentedTrackProps<T extends string> {
  options: ReadonlyArray<AppSegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
}

const TRACK_BUTTON_SIZE: Record<'sm' | 'md', string> = {
  sm: 'min-h-8 px-2.5 text-xs',
  md: 'min-h-9 px-3.5 text-xs sm:text-[13px]',
};

/** Compact Apple-style segmented pill switcher for 2-4 mutually exclusive choices. */
export default function AppSegmentedTrack<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  fullWidth = true,
  className = '',
}: AppSegmentedTrackProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex rounded-full bg-neutral-200/65 p-1 gap-1 ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            disabled={option.disabled}
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`${fullWidth ? 'flex-1' : ''} inline-flex items-center justify-center gap-1 rounded-full font-semibold transition-[background-color,color,box-shadow,transform] duration-150 cursor-pointer active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${TRACK_BUTTON_SIZE[size]} ${
              active
                ? 'bg-neutral-950 text-white shadow-xs'
                : 'text-neutral-700 hover:text-neutral-950'
            }`.trim()}
          >
            <span>{option.label}</span>
            {option.count !== undefined && (
              <span className="gt-tabular opacity-75">{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
