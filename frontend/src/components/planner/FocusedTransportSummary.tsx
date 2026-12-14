import { useContext } from 'react';
import type { RouteTransportMode } from '@/services/itineraryService';
import { resolveTransportLeg, type TransportMode } from '@/services/transport';
import { TransportContext } from './transportContext';
import { confirmedLegSummary } from './transportPresentation';

const ROUTE_TO_TRANSPORT_MODE: Record<RouteTransportMode, TransportMode> = {
  motorcycle: 'MOTORCYCLE',
  driving: 'CAR',
  walking: 'WALKING',
  transit: 'BUS',
};

const ROUTE_MODE_LABEL: Record<RouteTransportMode, string> = {
  motorcycle: 'Xe máy',
  driving: 'Ô tô',
  walking: 'Đi bộ',
  transit: 'Xe buýt',
};

export default function FocusedTransportSummary({
  day,
  originId,
  destinationId,
  fallbackMode,
  fallbackDistanceMeters,
  fallbackDurationSeconds,
}: {
  day: number;
  originId: string;
  destinationId: string;
  fallbackMode?: RouteTransportMode;
  fallbackDistanceMeters?: number | null;
  fallbackDurationSeconds?: number | null;
}) {
  const state = useContext(TransportContext);
  const { leg, option } = state
    ? resolveTransportLeg(state.response, state.confirmed, day, originId, destinationId)
    : { leg: undefined, option: undefined };

  const fallbackOption = !option && leg && fallbackMode
    ? leg.options.find((item) => item.mode === ROUTE_TO_TRANSPORT_MODE[fallbackMode])
    : undefined;
  const resolvedOption = option || (fallbackOption && (fallbackOption.distance_meters != null || fallbackOption.duration_seconds != null) ? fallbackOption : undefined);

  if (resolvedOption) {
    return <span className="block text-[11px] font-normal text-neutral-600 tabular-nums">
      {confirmedLegSummary(resolvedOption)}
      {resolvedOption.provider === 'GREENTRIP_MODEL' && <span className="block">Tuyến tham khảo; chưa xác minh lối đi hoặc tuyến buýt riêng.</span>}
      {resolvedOption.mode === 'TRAIN' && <span className="block">Map hiển thị đường bộ tham khảo, không phải đường ray.</span>}
    </span>;
  }

  if (fallbackMode) {
    const parts = [ROUTE_MODE_LABEL[fallbackMode]];
    if (fallbackDistanceMeters != null && Number.isFinite(fallbackDistanceMeters) && fallbackDistanceMeters > 0) {
      parts.push(`${(fallbackDistanceMeters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`);
    }
    if (fallbackDurationSeconds != null && Number.isFinite(fallbackDurationSeconds) && fallbackDurationSeconds > 0) {
      parts.push(`${Math.max(1, Math.round(fallbackDurationSeconds / 60))} phút`);
    }
    return <span className="block text-[11px] font-normal text-neutral-600 tabular-nums">{parts.join(' · ')}</span>;
  }

  if (!state) return null;
  return <span className="block text-[11px] font-normal text-neutral-600 tabular-nums">{confirmedLegSummary(undefined)}</span>;
}
