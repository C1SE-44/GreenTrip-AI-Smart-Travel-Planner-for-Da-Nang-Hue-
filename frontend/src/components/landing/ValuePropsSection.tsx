import { MapPin, Route, SlidersHorizontal } from 'lucide-react';

export function ValuePropsSection() {
  const steps = [
    { icon: MapPin, title: 'Chọn nơi muốn đến', text: 'Đà Nẵng, Huế hoặc cả hai. Bắt đầu từ số ngày bạn có.' },
    { icon: Route, title: 'Xem lịch và cung đường', text: 'Địa điểm, thời gian tham khảo và quãng đường trong cùng một kế hoạch.' },
    { icon: SlidersHorizontal, title: 'Chỉnh theo cách bạn đi', text: 'Đổi từng điểm, thêm khoảng nghỉ và so sánh lựa chọn di chuyển cùng CO₂ ước tính.' },
  ];
  return <section className="landing-steps section-width" aria-labelledby="steps-title">
    <div className="landing-section-heading"><div><p className="landing-eyebrow">TỪ Ý TƯỞNG ĐẾN LỊCH TRÌNH</p><h2 id="steps-title">Một kế hoạch dễ bắt đầu.<br />Vẫn là chuyến đi của bạn.</h2></div>
    </div>
    <div className="landing-step-grid">{steps.map((step, index) => <article key={step.title}><div className="landing-step-number"><step.icon size={20} aria-hidden="true" /><span>0{index + 1}</span></div><h3>{step.title}</h3><p>{step.text}</p></article>)}</div>
  </section>;
}
