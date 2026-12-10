import { Leaf } from 'lucide-react';
export function TravelerStoriesAndAboutSection() {
  return <section id="about-us" className="landing-about section-width" aria-labelledby="about-heading">
    <div><p className="landing-eyebrow"><Leaf size={16} aria-hidden="true" /> VỀ GREENTRIP</p><h2 id="about-heading">Đi có kế hoạch.<br />Gần hơn với bản địa.</h2></div>
    <div className="landing-about-copy"><p>GreenTrip giúp bạn khám phá Đà Nẵng và Huế qua địa điểm thực tế, lịch trình có thể chỉnh sửa và những lựa chọn di chuyển rõ ràng hơn.</p><p>Giá, giờ mở cửa và CO₂ là thông tin tham khảo. Bạn luôn có thể xem lại từng điểm và quyết định cách đi phù hợp với mình.</p></div>
  </section>;
}
