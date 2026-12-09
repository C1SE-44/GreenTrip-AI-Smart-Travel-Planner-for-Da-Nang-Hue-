import { useContext } from 'react';
import { TransportContext } from './transportContext';
import { formatCarbonAmount } from '@/services/itineraryService';
import { confirmedCarbonTotals } from './transportPresentation';

/** Confirmed options are group totals. Missing/unconfirmed legs stay explicit, never become zero. */
export default function TransportCarbonSummary({ day, fallbackGrams }: { day?: number; fallbackGrams: number }) {
  const state = useContext(TransportContext);
  const totals = confirmedCarbonTotals(state?.response || null, state?.confirmed || {}, day);
  if (!totals.selected) return <span title="Dự báo theo phương tiện mặc định, mỗi khách">{formatCarbonAmount(fallbackGrams)} · dự báo/khách</span>;
  return <span title="Cộng số liệu các chặng địa điểm đã xác nhận; mô hình ước tính cho nhóm khách">{totals.known ? formatCarbonAmount(totals.kg * 1000) + ' (nhóm)' : 'Chưa có CO₂'}{totals.missing > 0 ? ' · ' + totals.missing + ' chặng chưa đủ dữ liệu' : ''}</span>;
}
