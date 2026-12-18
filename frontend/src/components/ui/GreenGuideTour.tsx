import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { findVisibleElement, type GuideStep } from './greenGuideSteps';

function clampPosition(value: number, viewport: number, size: number) {
  return Math.max(12, Math.min(value, viewport - size - 12));
}

interface Props {
  steps: GuideStep[];
  onDismiss: () => void;
  onShowTips: () => void;
}

export default function GreenGuideTour({ steps, onDismiss, onShowTips }: Props) {
  const card = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const hadExitCleanupRef = useRef(false);
  const exitedStepRef = useRef<GuideStep | null>(null);
  const [index, setIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [cardPosition, setCardPosition] = useState({ left: 12, top: 12 });
  const step = steps[index];
  const lastStep = index === steps.length - 1;

  const runCurrentExit = () => {
    if (exitedStepRef.current === step) return;
    exitedStepRef.current = step;
    step.afterExit?.();
  };

  const handleDismiss = () => {
    runCurrentExit();
    onDismiss();
  };

  const handleShowTips = () => {
    runCurrentExit();
    onShowTips();
  };

  const goToStep = (nextIndex: number) => {
    runCurrentExit();
    setIndex(nextIndex);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        runCurrentExit();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useLayoutEffect(() => {
    let cancelled = false;
    let activeObserver: ResizeObserver | null = null;
    let pendingFrame = 0;
    exitedStepRef.current = null;

    // Trigger interactive step UI (e.g. open modal/drawer) safely
    if (step.beforeEnter && step.target.isConnected) {
      step.beforeEnter(step.target);
    }

    const resolveTarget = (): HTMLElement => {
      if (step.highlightSelector) {
        const dynamicTarget = findVisibleElement(step.highlightSelector);
        if (dynamicTarget) return dynamicTarget;
      }
      return step.target;
    };

    const measure = () => {
      if (cancelled) return;
      const panel = card.current;
      const target = resolveTarget();
      if (!panel || !target.isConnected) return;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const { width, height } = panel.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const left = Math.max(0, rect.left - 5);
      const top = Math.max(0, rect.top - 5);
      const right = Math.min(viewportWidth, rect.right + 5);
      const bottom = Math.min(viewportHeight, rect.bottom + 5);
      const visible = rect.width > 0 && rect.height > 0 && right > left && bottom > top;
      setSpotlight(visible ? { left, top, width: right - left, height: bottom - top } : null);

      let cardLeft = visible ? left : (viewportWidth - width) / 2;
      let cardTop = (viewportHeight - height) / 2;
      if (visible) {
        if (bottom + height + 24 <= viewportHeight) cardTop = bottom + 12;
        else if (top >= height + 24) cardTop = top - height - 12;
        else if (right + width + 24 <= viewportWidth) { cardTop = top; cardLeft = right + 12; }
        else if (left >= width + 24) { cardTop = top; cardLeft = left - width - 12; }
        else cardTop = viewportHeight - bottom > top ? viewportHeight - height - 12 : 12;
      }
      setCardPosition({
        left: clampPosition(cardLeft, viewportWidth, width),
        top: clampPosition(cardTop, viewportHeight, height),
      });
    };

    const scheduleMeasure = () => {
      if (pendingFrame || cancelled) return;
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = 0;
        measure();
      });
    };

    const setupTracking = () => {
      if (cancelled) return;
      const target = resolveTarget();
      if (step.scrollToSelector) {
        const scrollNode = findVisibleElement(step.scrollToSelector);
        scrollNode?.scrollIntoView({ behavior: 'smooth', block: 'end', inline: 'nearest' });
      } else if (!step.beforeEnter) {
        target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      title.current?.focus({ preventScroll: true });
      measure();

      activeObserver = new ResizeObserver(scheduleMeasure);
      activeObserver.observe(target);
      if (card.current) activeObserver.observe(card.current);
      window.addEventListener('resize', scheduleMeasure);
      window.addEventListener('scroll', scheduleMeasure, true);
    };

    // Wait briefly when beforeEnter mounts a portal or previous step closed a modal, plus re-measure after smooth scroll
    const waitForDomSettle = Boolean(step.beforeEnter || hadExitCleanupRef.current);
    hadExitCleanupRef.current = Boolean(step.afterExit);
    const mountDelay = waitForDomSettle ? 180 : 0;
    const initTimer = window.setTimeout(setupTracking, mountDelay);
    const scrollFollowUpTimer = step.scrollToSelector
      ? window.setTimeout(measure, mountDelay + 360)
      : undefined;

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      if (scrollFollowUpTimer !== undefined) window.clearTimeout(scrollFollowUpTimer);
      window.cancelAnimationFrame(pendingFrame);
      activeObserver?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      if (exitedStepRef.current !== step) {
        exitedStepRef.current = step;
        step.afterExit?.();
      }
    };
  }, [step]);

  const tryStep = () => {
    const target = step.target;
    if (!spotlight || !target.isConnected || target.matches(':disabled, [aria-disabled="true"]')) return;
    handleDismiss();
    target.focus({ preventScroll: true });
    if (!(target instanceof HTMLInputElement)) target.click();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="green-tour-title"
      aria-describedby="green-tour-description"
      className="no-print fixed inset-0 z-[9999] overflow-hidden"
    >
      {spotlight ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl ring-2 ring-emerald-300 transition-[left,top,width,height] duration-200 ease-out"
          style={{ ...spotlight, boxShadow: '0 0 0 200vmax rgb(9 24 19 / 56%)' }}
        />
      ) : <div aria-hidden="true" className="fixed inset-0 bg-neutral-950/55" />}
      {step.preview && spotlight && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Thử ${step.title}`}
          onClick={tryStep}
          style={spotlight}
          className="fixed cursor-pointer rounded-xl bg-transparent"
        />
      )}
      <section
        ref={card}
        style={cardPosition}
        className="fixed w-[min(340px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-auto overscroll-contain rounded-2xl bg-white p-4 text-neutral-950 shadow-xl ring-1 ring-black/10 transition-[left,top] duration-200 ease-out"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-emerald-800">Bước {index + 1} / {steps.length}</p>
          <button type="button" onClick={handleDismiss} aria-label="Bỏ qua hướng dẫn" className="grid h-10 w-10 place-items-center rounded-full text-neutral-700 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <h2 ref={title} id="green-tour-title" tabIndex={-1} className="text-lg font-bold leading-tight focus:outline-none">{step.title}</h2>
        <p id="green-tour-description" className="mt-2 text-sm leading-relaxed text-neutral-700">{step.description}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleShowTips} className="min-h-10 rounded-lg px-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer">Mẹo</button>
          {step.preview && spotlight && <button type="button" onClick={tryStep} className="min-h-10 rounded-lg px-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer">Thử ngay</button>}
          <div className="ml-auto flex items-center gap-1">
            {index > 0 && <button type="button" aria-label="Bước trước" onClick={() => goToStep(index - 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer"><ArrowLeft size={16} aria-hidden="true" /></button>}
            <button type="button" onClick={() => lastStep ? handleDismiss() : goToStep(index + 1)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-emerald-800 px-3.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 cursor-pointer">
              {lastStep ? 'Xong' : 'Tiếp'}
              {!lastStep && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
