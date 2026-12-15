interface WorkspaceLoadingStateProps {
  label?: string;
  fullScreen?: boolean;
  compact?: boolean;
}

export default function WorkspaceLoadingState({
  label = 'Đang tải…',
  fullScreen = false,
  compact = false,
}: WorkspaceLoadingStateProps) {
  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-full min-h-[120px] w-full items-center justify-center p-4"
      >
        <div className="inline-flex items-center gap-2.5 rounded-full bg-white/90 px-4 py-2 text-xs font-medium text-[#1D1D1F] shadow-[0_2px_10px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.06] backdrop-blur-md">
          <span
            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-neutral-200 border-t-[#1D1D1F]"
            aria-hidden="true"
          />
          <span>{label}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex w-full items-center justify-center bg-[#F5F5F7]/70 px-6 ${
        fullScreen ? 'min-h-screen' : 'h-full min-h-[280px]'
      }`}
    >
      <div className="flex flex-col items-center gap-3 rounded-[24px] bg-white/92 px-7 py-6 shadow-[0_12px_32px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.05] backdrop-blur-xl">
        <span
          className="h-6 w-6 animate-spin rounded-full border-[2.5px] border-neutral-200 border-t-emerald-700"
          aria-hidden="true"
        />
        <span className="text-[13px] font-medium tracking-tight text-[#1D1D1F]">{label}</span>
      </div>
    </div>
  );
}
