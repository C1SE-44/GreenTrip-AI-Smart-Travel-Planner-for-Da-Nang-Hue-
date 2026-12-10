import { type ReactNode } from 'react';

export interface AppSectionHeaderProps {
  as?: 'h1' | 'h2';
  titleId?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** Shared editorial section header ensuring consistent typography, hierarchy, and equal left/right edges. */
export default function AppSectionHeader({
  as: Heading = 'h2',
  titleId,
  eyebrow,
  title,
  subtitle,
  meta,
  actions,
  className = '',
}: AppSectionHeaderProps) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`.trim()}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-emerald-700">
            {eyebrow}
          </p>
        )}
        <Heading id={titleId} className="text-[20px] font-semibold tracking-[-0.025em] text-neutral-950 leading-[26px]">
          {title}
        </Heading>
        {subtitle && (
          <p className="mt-0.5 text-[13px] text-neutral-600 leading-[19px]">
            {subtitle}
          </p>
        )}
      </div>
      {(meta || actions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {meta}
          {actions}
        </div>
      )}
    </div>
  );
}
