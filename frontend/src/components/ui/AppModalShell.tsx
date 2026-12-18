import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import '@/styles/workspace-surfaces.css';

export interface AppModalShellProps {
  title: string;
  titleId: string;
  eyebrow?: string;
  subtitle?: string;
  onClose: () => void;
  closeLabel?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
  ariaDescribedBy?: string;
  headerExtra?: ReactNode;
  bodyClassName?: string;
  footerClassName?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/** Shared accessible dialog shell following GreenTrip surfaces, Escape dismissal, and Apple spacing. */
export default function AppModalShell({
  title,
  titleId,
  eyebrow,
  subtitle,
  onClose,
  closeLabel = 'Đóng',
  maxWidthClass = 'max-w-3xl',
  zIndexClass = 'z-[1000]',
  ariaDescribedBy,
  headerExtra,
  bodyClassName = '',
  footerClassName = '',
  children,
  footer,
}: AppModalShellProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onGuideClose = () => onClose();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('greentrip:guide-close-modals', onGuideClose);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('greentrip:guide-close-modals', onGuideClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      className={`gt-modal-backdrop fixed inset-0 ${zIndexClass} flex items-center justify-center bg-neutral-950/40 backdrop-blur-md p-3 sm:p-6`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={ariaDescribedBy}
        className={`gt-modal-panel flex max-h-[calc(100dvh-1.5rem)] w-full ${maxWidthClass} flex-col overflow-hidden rounded-[28px] border-0 bg-white ring-1 ring-black/[0.06] shadow-[0_24px_64px_rgba(0,0,0,0.22)]`}
      >
        <header className="flex shrink-0 flex-col px-5 pt-5 pb-2 sm:px-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              {eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-[0.05em] text-emerald-800">
                  {eyebrow}
                </p>
              )}
              <h3
                id={titleId}
                className="mt-1 text-lg font-bold tracking-[-0.02em] text-neutral-950 sm:text-xl"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="mt-1 text-sm text-neutral-700 leading-relaxed">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-neutral-700 hover:bg-black/[0.09] active:scale-[0.97] motion-reduce:transform-none motion-reduce:transition-none transition-[background-color,transform] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {headerExtra && <div className="mt-3">{headerExtra}</div>}
        </header>

        <div className={`min-h-0 flex-1 overflow-y-auto auto-hide-scrollbar overscroll-contain px-5 py-5 sm:px-7 ${bodyClassName}`.trim()}>
          {children}
        </div>

        {footer && (
          <footer className={`flex shrink-0 flex-col-reverse gap-2 bg-white px-5 py-4 sm:flex-row sm:justify-end sm:px-7 ${footerClassName}`.trim()}>
            {footer}
          </footer>
        )}
      </section>
    </div>,
    document.body
  );
}
