import { type ButtonHTMLAttributes, useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface AppSegmentedOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export type AppSegmentedVariant = 'dark' | 'elevated';

export interface AppSegmentedTrackProps<T extends string> {
  options: ReadonlyArray<AppSegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  variant?: AppSegmentedVariant;
  fullWidth?: boolean;
  className?: string;
}

const TRACK_BUTTON_SIZE: Record<'sm' | 'md', Record<AppSegmentedVariant, string>> = {
  sm: {
    dark: 'min-h-8 px-2.5 text-xs',
    elevated: 'h-7 px-3 text-xs',
  },
  md: {
    dark: 'min-h-9 px-3.5 text-xs sm:text-[13px]',
    elevated: 'h-8 px-3.5 text-xs sm:text-[13px]',
  },
};

/** Compact Apple-style segmented pill switcher with smooth 240ms sliding indicator. */
export default function AppSegmentedTrack<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  variant = 'dark',
  fullWidth = true,
  className = '',
}: AppSegmentedTrackProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);

  const measureIndicator = useCallback(() => {
    if (variant !== 'elevated') {
      setIndicator(null);
      return;
    }
    const activeButton = buttonRefs.current[value];
    if (!activeButton) return;
    setIndicator({
      left: activeButton.offsetLeft,
      width: activeButton.offsetWidth,
    });
  }, [value, variant]);

  useLayoutEffect(() => {
    measureIndicator();
    if (variant !== 'elevated' || typeof ResizeObserver === 'undefined' || !trackRef.current) return;
    const observer = new ResizeObserver(() => measureIndicator());
    observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [measureIndicator, variant, options]);

  const trackStyle =
    variant === 'elevated'
      ? 'relative bg-black/[0.055] p-[3px] gap-0.5'
      : 'bg-neutral-200/65 p-1 gap-1';

  return (
    <div
      ref={trackRef}
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex rounded-full ${trackStyle} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
    >
      {variant === 'elevated' && indicator && indicator.width > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[3px] bottom-[3px] left-0 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.10),0_0.5px_1px_rgba(0,0,0,0.06)] transition-[transform,width] duration-[240ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
          style={{
            transform: `translateX(${indicator.left}px)`,
            width: `${indicator.width}px`,
          }}
        />
      )}
      {options.map((option) => {
        const active = option.id === value;
        const activeStyle =
          variant === 'elevated'
            ? active
              ? indicator
                ? 'text-neutral-950'
                : 'bg-white text-neutral-950 shadow-[0_1px_3px_rgba(0,0,0,0.10),0_0.5px_1px_rgba(0,0,0,0.06)]'
              : 'text-neutral-600 hover:text-neutral-950'
            : active
              ? 'bg-neutral-950 text-white shadow-xs'
              : 'text-neutral-700 hover:text-neutral-950';
        return (
          <button
            key={option.id}
            ref={(el) => {
              buttonRefs.current[option.id] = el;
            }}
            type={'button' satisfies NonNullable<ButtonHTMLAttributes<HTMLButtonElement>['type']>}
            disabled={option.disabled}
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`${fullWidth ? 'flex-1' : ''} relative z-[1] inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full font-semibold transition-[color,transform] duration-150 cursor-pointer active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${TRACK_BUTTON_SIZE[size][variant]} ${activeStyle}`.trim()}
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
