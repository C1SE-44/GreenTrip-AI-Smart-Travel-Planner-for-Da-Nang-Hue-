import { useContext } from 'react';
import { resolveTransportLeg } from '@/services/transport';
import { TransportContext } from './transportContext';
import { confirmedLegSummary } from './transportPresentation';

export default function FocusedTransportSummary({ day, originId, destinationId }: { day: number; originId: string; destinationId: string }) {
  const state = useContext(TransportContext);
  if (!state) return null;
  const { option } = resolveTransportLeg(state.response, state.confirmed, day, originId, destinationId);
  return <span className="block text-[11px] font-normal text-neutral-600 tabular-nums">
    {confirmedLegSummary(option)}
    {option?.provider === 'GREENTRIP_MODEL' && <span className="block">Tuyến tham khảo; chưa xác minh lối đi hoặc tuyến buýt riêng.</span>}
    {option?.mode === 'TRAIN' && <span className="block">Map hiển thị đường bộ tham khảo, không phải đường ray.</span>}
  </span>;
}
