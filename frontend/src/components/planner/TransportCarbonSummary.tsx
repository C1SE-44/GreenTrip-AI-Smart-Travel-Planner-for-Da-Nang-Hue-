import { useContext } from 'react';
import { TransportContext } from './transportContext';
import { formatCarbonAmount } from '@/services/itineraryService';
import { confirmedCarbonTotals } from './transportPresentation';

/** Confirmed options are group totals; falls back to route estimate when per-leg emissions are pending. */
export default function TransportCarbonSummary({ day, fallbackGrams }: { day?: number; fallbackGrams: number }) {
  const state = useContext(TransportContext);
  const totals = confirmedCarbonTotals(state?.response || null, state?.confirmed || {}, day);
  if (!totals.selected) return <span title="Dự báo theo phương tiện mặc định, mỗi khách">{formatCarbonAmount(fallbackGrams)} · dự báo/khách</span>;
  if (totals.known > 0) {
    return <span title={`Phát thải ước tính cho nhóm khách${totals.missing ? ` · ${totals.missing} chặng chưa đủ dữ liệu` : ''}`}>{formatCarbonAmount(totals.kg * 1000)} (nhóm){totals.missing > 0 && <span className="ml-1 text-amber-700" aria-label={`${totals.missing} chặng thiếu dữ liệu`}>*</span>}</span>;
  }
  return <span title="Ước tính phát thải theo tuyến đường">{formatCarbonAmount(fallbackGrams)} · ước tính</span>;
}
