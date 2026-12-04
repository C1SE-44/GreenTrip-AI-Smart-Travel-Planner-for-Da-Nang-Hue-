// T080: safe async execution guard for confirming a Copilot itinerary proposal.
// Pure module (no external imports) so it can be unit-tested in isolation.

export interface CopilotApplyErrorLike {
  status?: number;
  message?: string;
}

export interface CopilotProposalLike<TPlan> {
  plan: TPlan | null;
  destination?: string;
  daysCount?: number;
}

export interface ApplyCopilotProposalParams<TPlan> {
  proposal: CopilotProposalLike<TPlan> | null;
  inFlightRef: { current: boolean };
  isCurrent: () => boolean;
  validatePlan?: (plan: TPlan) => string[];
  onApplyItineraryPlan?: (plan: TPlan) => Promise<void> | void;
  saveTripItinerary: (plan: TPlan) => Promise<unknown>;
  onInvalidPlan?: (invalidTitles: string[]) => void;
  onCommitted: () => void;
  onError: (message: string, error: unknown) => void;
  onPendingChange?: (pending: boolean) => void;
}

export type ApplyCopilotProposalOutcome =
  | 'noop'
  | 'busy'
  | 'invalid'
  | 'stale'
  | 'applied'
  | 'failed';

export function formatCopilotApplyError(error: unknown): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error && typeof (error as CopilotApplyErrorLike).status === 'number'
      ? (error as CopilotApplyErrorLike).status
      : undefined;
  const errMsg = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof (error as CopilotApplyErrorLike).message === 'string'
      ? String((error as CopilotApplyErrorLike).message)
      : '';

  if (status === 409) {
    return errMsg || 'Lịch trình đã thay đổi ở nơi khác (HTTP 409). Vui lòng tải lại trước khi áp dụng đề xuất.';
  }
  if (status === 401 || status === 403) {
    return errMsg || 'Phiên đăng nhập đã hết hạn hoặc không có quyền lưu. Vui lòng đăng nhập lại.';
  }
  if (errMsg.includes('quá khứ')) {
    return 'Lịch trình đang ở ngày quá khứ — hãy bấm "Dời sang hôm nay" để lưu thay đổi.';
  }
  return errMsg || 'Chưa thể áp dụng đề xuất. Lịch trình hiện tại được giữ nguyên.';
}

export async function applyCopilotProposalSafely<TPlan>({
  proposal,
  inFlightRef,
  isCurrent,
  validatePlan,
  onApplyItineraryPlan,
  saveTripItinerary,
  onInvalidPlan,
  onCommitted,
  onError,
  onPendingChange,
}: ApplyCopilotProposalParams<TPlan>): Promise<ApplyCopilotProposalOutcome> {
  if (!proposal) return 'noop';
  if (inFlightRef.current) return 'busy';

  inFlightRef.current = true;
  onPendingChange?.(true);
  try {
    if (proposal.plan) {
      const invalidStops = validatePlan ? validatePlan(proposal.plan) : [];
      if (invalidStops.length > 0) {
        if (!isCurrent()) return 'stale';
        onInvalidPlan?.(invalidStops);
        return 'invalid';
      }

      if (onApplyItineraryPlan) {
        await onApplyItineraryPlan(proposal.plan);
      } else {
        await saveTripItinerary(proposal.plan);
      }
    }

    if (!isCurrent()) return 'stale';
    onCommitted();
    return 'applied';
  } catch (error) {
    if (!isCurrent()) return 'stale';
    onError(formatCopilotApplyError(error), error);
    return 'failed';
  } finally {
    inFlightRef.current = false;
    onPendingChange?.(false);
  }
}
