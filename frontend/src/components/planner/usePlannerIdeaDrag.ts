import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { dropIndexAt } from './plannerDayUtils';

interface DropTarget { dayNumber: number; insertIndex: number }

export function usePlannerIdeaDrag(options: {
  disabled: boolean;
  getScrollContainer?: () => HTMLElement | null;
  onDrop: (poiId: string, target: DropTarget) => void;
  onOpenDayPicker: () => void;
  onSelectDay: (day: number) => void;
}) {
  const [draggedIdeaId, setDraggedIdeaId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(null);
  const callbacks = useRef(options);
  callbacks.current = options;
  const cleanup = useRef(() => {});
  const suppressClick = useRef(false);
  useEffect(() => () => cleanup.current(), []);

  const startDrag = (event: ReactPointerEvent, poiId: string) => {
    suppressClick.current = false;
    if (options.disabled || event.button !== 0 || (event.target as Element).closest('[data-idea-quick-add]')) return;
    cleanup.current();
    const startX = event.clientX, startY = event.clientY, pointerId = event.pointerId;
    let active = false;
    let target: DropTarget | null = null;
    let frame = 0;
    let lastPointer: PointerEvent | null = null;
    const scroll = () => {
      const pane = callbacks.current.getScrollContainer?.();
      if (active && pane && lastPointer) {
        const rect = pane.getBoundingClientRect();
        const y = lastPointer.clientY;
        const speed = y > rect.bottom - 72 ? Math.min(18, (y - rect.bottom + 72) / 3) : y < rect.top + 72 ? -Math.min(18, (rect.top + 72 - y) / 3) : 0;
        if (speed) { pane.scrollTop += speed; move(lastPointer); }
      }
      frame = window.requestAnimationFrame(scroll);
    };
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      lastPointer = pointer;
      if (!active && Math.hypot(pointer.clientX - startX, pointer.clientY - startY) < 6) return;
      active = true; suppressClick.current = true;
      pointer.preventDefault();
      setDraggedIdeaId(poiId);
      setDragPoint({ x: pointer.clientX, y: pointer.clientY });
      const hit = document.elementFromPoint(pointer.clientX, pointer.clientY);
      if (hit?.closest('[data-planner-day-picker]')) callbacks.current.onOpenDayPicker();
      const option = hit?.closest<HTMLElement>('[data-planner-day-option]');
      if (option) callbacks.current.onSelectDay(Number(option.dataset.plannerDayOption));
      const day = hit?.closest<HTMLElement>('[data-planner-drop-day]');
      target = null;
      if (day) {
        const centers = [...day.querySelectorAll<HTMLElement>('[data-drop-index]')].map(row => {
          const parent = row.offsetParent as HTMLElement;
          const card = row.querySelector<HTMLElement>('.planner-stop-card');
          return parent.getBoundingClientRect().top + row.offsetTop + (card?.offsetHeight || row.offsetHeight) / 2;
        });
        target = { dayNumber: Number(day.dataset.plannerDropDay), insertIndex: dropIndexAt(pointer.clientY, centers) };
      }
      setDropTarget(previous => previous?.dayNumber === target?.dayNumber && previous?.insertIndex === target?.insertIndex ? previous : target);
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      cleanup.current();
      if (active && target && pointer.type === 'pointerup' && !callbacks.current.disabled) callbacks.current.onDrop(poiId, target);
      setDraggedIdeaId(null); setDropTarget(null); setDragPoint(null);
    };
    const escape = (key: KeyboardEvent) => {
      if (key.key !== 'Escape') return;
      key.preventDefault(); cleanup.current();
      setDraggedIdeaId(null); setDropTarget(null); setDragPoint(null);
    };
    const afterScroll = () => { if (active && lastPointer) move(lastPointer); };
    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', finish);
    document.addEventListener('keydown', escape);
    document.addEventListener('scroll', afterScroll, { capture: true, passive: true });
    if (typeof window !== 'undefined') frame = window.requestAnimationFrame(scroll);
    cleanup.current = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', finish);
      document.removeEventListener('pointercancel', finish);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('scroll', afterScroll, true);
      if (typeof window !== 'undefined') window.cancelAnimationFrame(frame);
    };
  };
  const stopClickAfterDrag = (event: ReactMouseEvent) => {
    if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation(); }
  };
  return { draggedIdeaId, dropTarget, dragPoint, startDrag, stopClickAfterDrag };
}
