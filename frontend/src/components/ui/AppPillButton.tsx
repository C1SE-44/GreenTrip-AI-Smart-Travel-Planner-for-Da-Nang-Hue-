import { type ButtonHTMLAttributes, type ReactNode } from 'react';

export type AppPillButtonVariant = 'primary' | 'brand' | 'secondary' | 'tinted' | 'ghost';
export type AppPillButtonSize = 'sm' | 'md';

export interface AppPillButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AppPillButtonVariant;
  size?: AppPillButtonSize;
  active?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<AppPillButtonVariant, string> = {
  primary: 'bg-neutral-950 text-white border border-neutral-950 hover:bg-neutral-800',
  brand: 'bg-emerald-700 text-white border border-emerald-700 hover:bg-emerald-800',
  secondary: 'bg-white text-neutral-900 border border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50',
  tinted: 'bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100/80',
  ghost: 'bg-transparent text-neutral-700 border border-transparent hover:bg-neutral-100 hover:text-neutral-950',
};

const SIZE_CLASSES: Record<AppPillButtonSize, string> = {
  sm: 'min-h-8 px-3 text-xs',
  md: 'min-h-9 px-3.5 text-xs',
};

/** Shared pill button matching Explore's neutral + emerald visual language and Apple press feedback. */
export default function AppPillButton({
  variant = 'secondary',
  size = 'md',
  active = false,
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: AppPillButtonProps) {
  const resolvedVariantClass =
    active && variant === 'secondary'
      ? 'bg-neutral-950 text-white border border-neutral-950 hover:bg-neutral-800'
      : VARIANT_CLASSES[variant];
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold cursor-pointer active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${resolvedVariantClass} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
