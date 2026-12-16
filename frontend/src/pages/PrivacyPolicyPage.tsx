import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

const POLICY_SECTIONS = [
  {
    title: '1. Thông tin chúng tôi thu thập',
    items: [
      'Thông tin tài khoản khi bạn đăng ký bằng email hoặc đăng nhập qua Google (địa chỉ email, tên hiển thị và ảnh đại diện nếu có).',
      'Dữ liệu du lịch do bạn tạo hoặc lưu trên nền tảng: chuyến đi, lịch trình theo ngày, địa điểm đã lưu và nội dung trao đổi với Trợ lý AI.',
      'Thông tin kỹ thuật cơ bản (token phiên đăng nhập, nhật ký lỗi hệ thống) nhằm duy trì bảo mật và ổn định dịch vụ.',
    ],
  },
  {
    title: '2. Mục đích sử dụng dữ liệu',
    items: [
      'Xác thực danh tính và bảo vệ tài khoản người dùng.',
      'Cá nhân hóa gợi ý địa điểm, tối ưu lộ trình và ước tính phát thải CO₂ cho hành trình tại Đà Nẵng và Huế.',
      'Gửi email xác thực tài khoản hoặc khôi phục mật khẩu khi bạn yêu cầu.',
    ],
  },
  {
    title: '3. Chia sẻ và xử lý với bên thứ ba',
    items: [
      'GreenTrip AI không bán, cho thuê hoặc trao đổi dữ liệu cá nhân của bạn cho bên thứ ba.',
      'Ứng dụng sử dụng dịch vụ Google Identity Services để xác thực đăng nhập và các dịch vụ AI/bản đồ (như Google Gemini, bản đồ chỉ đường) chỉ ở phạm vi cần thiết để xử lý yêu cầu lập lịch trình.',
    ],
  },
  {
    title: '4. Lưu trữ và quyền của bạn',
    items: [
      'Bạn có thể xem, chỉnh sửa thông tin cá nhân, quản lý địa điểm đã lưu hoặc xóa chuyến đi bất kỳ lúc nào trong tài khoản.',
      'Mọi thắc mắc hoặc yêu cầu xóa dữ liệu tài khoản, vui lòng liên hệ quản trị viên qua email: minhnguyenn786@gmail.com.',
    ],
  },
] as const;

export default function PrivacyPolicyPage() {
  useEffect(() => {
    document.title = 'Chính sách bảo mật — GreenTrip AI';
  }, []);

  return (
    <main className="min-h-screen bg-[#f8faf9] text-neutral-900 pt-24 pb-16 px-4 sm:px-6">
      <article className="mx-auto max-w-3xl rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-10 shadow-sm">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-emerald-800 hover:text-emerald-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-lg pr-2"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Về trang chủ</span>
        </Link>

        <header className="mt-4 pb-6 border-b border-neutral-200">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200/80">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>GreenTrip AI · Chính sách quyền riêng tư</span>
          </div>
          <h1 className="mt-3 font-heading text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950">
            Chính sách bảo mật
          </h1>
          <p className="mt-2 text-xs text-neutral-600">
            Cập nhật lần cuối: 16/12/2026 · Áp dụng cho website greentripai.id.vn
          </p>
        </header>

        <div className="mt-6 space-y-6 text-sm sm:text-base leading-relaxed text-neutral-700">
          <p>
            GreenTrip AI tôn trọng quyền riêng tư của người dùng. Tài liệu này mô tả cách chúng tôi
            thu thập, sử dụng và bảo vệ thông tin khi bạn sử dụng nền tảng lập lịch trình du lịch
            xanh Đà Nẵng &amp; Huế.
          </p>

          {POLICY_SECTIONS.map((section) => (
            <section key={section.title} className="space-y-2.5">
              <h2 className="font-heading text-lg font-semibold text-neutral-950">
                {section.title}
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-base text-neutral-700">
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </article>
    </main>
  );
}
