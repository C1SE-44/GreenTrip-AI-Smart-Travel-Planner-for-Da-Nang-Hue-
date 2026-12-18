import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';

export default function InfoDisclosure({ label, children, align = 'right', tone = 'neutral' }: {
  label: string;
  children: ReactNode;
  align?: 'left' | 'right';
  tone?: 'neutral' | 'warning';
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0, maxHeight: 288 });
  useLayoutEffect(() => {
    if (!open || !root.current || !note.current) return;
    const bounds = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    for (let parent = root.current.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const rect = parent.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
        bounds.left = Math.max(bounds.left, rect.left);
        bounds.right = Math.min(bounds.right, rect.right);
      }
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
        bounds.top = Math.max(bounds.top, rect.top);
        bounds.bottom = Math.min(bounds.bottom, rect.bottom);
      }
    }
    const rect = note.current.getBoundingClientRect();
    const maxHeight = Math.max(48, Math.min(288, bounds.bottom - bounds.top - 16));
    setPosition({
      x: Math.max(bounds.left + 8 - rect.left, Math.min(0, bounds.right - 8 - rect.right)),
      y: Math.max(bounds.top + 8 - rect.top, Math.min(0, bounds.bottom - 8 - rect.top - Math.min(rect.height, maxHeight))),
      maxHeight,
    });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <span ref={root} className="gt-info relative inline-flex shrink-0 align-middle" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); button.current?.focus(); }
  }}>
    <button ref={button} type="button" aria-label={label} title={label} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { setPosition({ x: 0, y: 0, maxHeight: 288 }); setOpen(value => !value); }}
      className={`gt-info-button inline-flex h-7 w-7 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${tone === 'warning' ? 'bg-amber-50 text-amber-800 hover:bg-amber-100' : 'bg-black/[0.045] text-neutral-600 hover:bg-black/[0.09]'}`}>
      <Info size={15} aria-hidden="true" />
    </button>
    {open && <span ref={note} id={id} role="note" style={{ transform: `translate(${position.x}px, ${position.y}px)`, maxHeight: position.maxHeight }} className={`absolute top-full z-[60] mt-2 block w-64 overflow-y-auto rounded-xl bg-white p-3 text-left text-xs font-normal leading-relaxed text-neutral-700 shadow-lg ring-1 ring-black/10 ${align === 'left' ? 'left-0' : 'right-0'}`}>{children}</span>}
  </span>;
}
