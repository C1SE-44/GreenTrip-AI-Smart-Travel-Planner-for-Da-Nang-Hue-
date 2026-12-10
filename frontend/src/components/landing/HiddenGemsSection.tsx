import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
const ROUTES = [
  { city: 'danang' as const, days: 2, name: 'Đà Nẵng', subtitle: 'Một chút biển, một chút nhịp sống bên sông.', image: 'han-river', label: 'Đà Nẵng bên dòng sông Hàn' },
  { city: 'hue' as const, days: 2, name: 'Huế', subtitle: 'Di sản, ẩm thực và những khoảng dừng yên tĩnh.', image: 'hue-citadel', label: 'Cửa thành Huế và lối cầu vào thành' },
  { city: 'danang_hue' as const, days: 3, name: 'Đà Nẵng & Huế', subtitle: 'Nối hai thành phố, dành thêm thời gian khám phá.', image: 'danang-coast', label: 'Cảnh biển và núi ở Đà Nẵng' },
];
export function HiddenGemsSection({ onOpenSampleForCity }: { onOpenSampleForCity: (city: 'danang' | 'hue' | 'danang_hue', days: number) => void }) {
  return <section className="landing-routes section-width" aria-labelledby="routes-title">
    <div className="landing-section-heading"><div><p className="landing-eyebrow">CHỌN MỘT HƯỚNG ĐI</p><h2 id="routes-title">Gần nhau trên bản đồ.<br />Khác nhau trong trải nghiệm.</h2></div><Link to="/home" className="landing-text-link">Xem tất cả địa điểm <ArrowUpRight size={16} /></Link></div>
    <div className="landing-route-grid">{ROUTES.map(route => <button type="button" key={route.city} className="landing-route-card" onClick={() => onOpenSampleForCity(route.city, route.days)} aria-label={`Xem lịch tham khảo ${route.name} ${route.days} ngày`}>
      <div className="landing-route-photo"><img src={`/images/landing/${route.image}-1280.webp`} srcSet={`/images/landing/${route.image}-640.webp 640w, /images/landing/${route.image}-1280.webp 1280w`} sizes="(max-width: 640px) 100vw, 33vw" width={1280} height={720} alt={route.label} loading="lazy" decoding="async" /></div>
      <div className="landing-route-copy"><h3>{route.name}</h3><ArrowUpRight size={20} aria-hidden="true" /><p>{route.subtitle}</p><span>Lịch tham khảo · {route.days} ngày</span></div>
    </button>)}</div>
  </section>;
}
